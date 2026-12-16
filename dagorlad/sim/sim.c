// One year of the Dagorlad forest, compiled to WebAssembly twice by build.sh:
//
//   clang --target=wasm32 -O3              -> sim.wasm       (scalar)
//   clang --target=wasm32 -O3 -msimd128    -> sim-simd.wasm  (128-bit SIMD)
//
// engine-js.js holds the same rules in JavaScript. The three must give the same
// state bit for bit, so everything is integer arithmetic (exact in both
// languages), and every division, shift and clamp is written the same way in
// both files. Change one, change the other, and run the tests.
//
// No libc: memory is laid out by init() above __heap_base and grown once.

#include <stdint.h>
#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif

typedef uint8_t u8;
typedef uint16_t u16;
typedef uint32_t u32;
typedef int32_t i32;

#define EXPORT(name) __attribute__((export_name(name)))

extern unsigned char __heap_base;

// The per-cell arrays, in model.js FIELDS order.
enum { F_ELEV, F_WET, F_SPECIES, F_SIZE, F_AGE, F_VIGOR, F_WATER, F_SOIL, F_BLIGHT, F_COVER, F_BURN,
       F_CANOPY, F_HSUM, F_SHADE, F_CTMP, F_FIRE, F_VIEW0, F_VIEW1, NFIELDS };
static const u8 FIELD_BYTES[NFIELDS] = { 2, 1, 1, 2, 2, 1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 4, 4 };

// Globals (model.js G).
enum { G_N = 0, G_SEED = 1, G_YEAR = 2, G_RAIN = 3, G_LIVING = 4, G_WOOD = 5, G_BLIGHTSUM = 6,
       G_BURNED = 7, G_STRIKES = 8, G_PLANTS = 9, G_MATURE = 10, G_SEEDS = 16, G_LABOUR = 22,
       G_BURNEDTOTAL = 23, G_LABOURRATE = 24 };
// Species parameters (model.js PARAM_KEYS), 16 to a species.
enum { P_MAXH, P_GROWTH, P_MAXAGE, P_SHADETOL, P_DROUGHT, P_NEED, P_SOILNEED, P_BLIGHTTOL,
       P_SEEDAGE, P_REACH, P_FECUND, P_FLAM, P_FIRERES, P_LITTER, P_CLEANSE };

#define LABOUR_YEARS 3
#define SEEDS_MAX 99999

static void *fields[NFIELDS];
static i32 *G;
static i32 *P;
static u16 *rowpad; // one row of canopy with 8 zeros either side, for the blur
// One row's worth of scratch for the main pass: the hashes, moisture and new cover
// of every cell in the row, worked out in loops simple enough for the compiler to
// turn into SIMD, before the branchy per-plant work reads them.
static u32 *RH1, *RH2, *RS0, *RS1, *RS2;
static i32 *RW, *RCV;
static u8 *ZROW; // a row of zeros: the cover beyond the north and south edges
static u32 N;

EXPORT("init") u32 init(u32 n) {
  N = n;
  u32 p = ((u32)&__heap_base + 15) & ~15u;
  G = (i32 *)p; p += 64 * 4;
  P = (i32 *)p; p += 8 * 16 * 4;
  rowpad = (u16 *)p; p += (n + 16) * 2; p = (p + 15) & ~15u;
  RH1 = (u32 *)p; p += n * 4; RH2 = (u32 *)p; p += n * 4;
  RS0 = (u32 *)p; p += n * 4; RS1 = (u32 *)p; p += n * 4; RS2 = (u32 *)p; p += n * 4;
  RW = (i32 *)p; p += n * 4; RCV = (i32 *)p; p += n * 4;
  ZROW = (u8 *)p; p += n + 32; p = (p + 15) & ~15u;
  for (int i = 0; i < NFIELDS; i++) {
    fields[i] = (void *)p;
    p += n * n * FIELD_BYTES[i];
    p = (p + 15) & ~15u;
  }
  u32 have = (u32)__builtin_wasm_memory_size(0) * 65536u;
  if (p > have && __builtin_wasm_memory_grow(0, (p - have + 65535u) / 65536u) == (__SIZE_TYPE__)-1) return 0;
  return 1; // fresh memory is zero: rowpad's margins stay zero for good
}

EXPORT("field") u32 field(u32 i) { return (u32)fields[i]; }
EXPORT("globals") u32 globals(void) { return (u32)G; }
EXPORT("params") u32 params(void) { return (u32)P; }

// The same as hash3 in model.js.
static inline u32 hash3(u32 a, u32 b, u32 c) {
  u32 h = a * 0x9E3779B1u ^ b * 0x85EBCA77u ^ c * 0xC2B2AE3Du;
  h ^= h >> 15; h *= 0x2C1B3C6Du;
  h ^= h >> 12; h *= 0x297A2D39u;
  h ^= h >> 15;
  return h;
}

// Shade: the mean canopy height (dm) over the 7x7 cells round each cell, the
// ground beyond the edge counting as bare. Two separable passes of 7-cell sums.
// This is the part written out in SIMD by hand: eight cells per instruction.
static void shade_blur(void) {
  const u32 n = N;
  const u16 *canopy = fields[F_CANOPY];
  u16 *hsum = fields[F_HSUM], *shade = fields[F_SHADE];
  u16 *pad = rowpad + 8;

  for (u32 y = 0; y < n; y++) {
    const u16 *row = canopy + y * n;
    u16 *out = hsum + y * n;
    for (u32 x = 0; x < n; x++) pad[x] = row[x];
#ifdef __wasm_simd128__
    for (u32 x = 0; x < n; x += 8) {
      const u16 *q = pad + x - 3;
      v128_t s = wasm_i16x8_add(wasm_v128_load(q), wasm_v128_load(q + 1));
      s = wasm_i16x8_add(s, wasm_i16x8_add(wasm_v128_load(q + 2), wasm_v128_load(q + 3)));
      s = wasm_i16x8_add(s, wasm_i16x8_add(wasm_v128_load(q + 4), wasm_v128_load(q + 5)));
      s = wasm_i16x8_add(s, wasm_v128_load(q + 6));
      wasm_v128_store(out + x, s);
    }
#else
    for (u32 x = 0; x < n; x++) {
      const u16 *q = pad + x - 3;
      out[x] = (u16)(q[0] + q[1] + q[2] + q[3] + q[4] + q[5] + q[6]);
    }
#endif
  }

  for (u32 y = 0; y < n; y++) {
    const u32 r0 = y >= 3 ? y - 3 : 0, r1 = y + 3 < n ? y + 3 : n - 1;
    u16 *out = shade + y * n;
#ifdef __wasm_simd128__
    const v128_t k = wasm_i16x8_splat(1337);
    for (u32 x = 0; x < n; x += 8) {
      v128_t s = wasm_v128_load(hsum + r0 * n + x);
      for (u32 r = r0 + 1; r <= r1; r++) s = wasm_i16x8_add(s, wasm_v128_load(hsum + r * n + x));
      // mean = sum * 1337 >> 16 (1337/65536 is 1/49), widened to 32 bits for the product
      v128_t lo = wasm_u32x4_shr(wasm_u32x4_extmul_low_u16x8(s, k), 16);
      v128_t hi = wasm_u32x4_shr(wasm_u32x4_extmul_high_u16x8(s, k), 16);
      wasm_v128_store(out + x, wasm_u16x8_narrow_i32x4(lo, hi));
    }
#else
    for (u32 x = 0; x < n; x++) pad[x] = hsum[r0 * n + x];
    for (u32 r = r0 + 1; r <= r1; r++) {
      const u16 *row = hsum + r * n;
      for (u32 x = 0; x < n; x++) pad[x] = (u16)(pad[x] + row[x]);
    }
    for (u32 x = 0; x < n; x++) out[x] = (u16)(((u32)pad[x] * 1337u) >> 16);
#endif
  }
}

static inline i32 fuel(u32 c) {
  const u8 *species = fields[F_SPECIES], *cover = fields[F_COVER];
  const u16 *size = fields[F_SIZE];
  i32 f = cover[c] >> 1;
  i32 s = species[c];
  if (s) {
    i32 h = size[c] > 1000 ? 1000 : size[c];
    f += (P[s * 16 + P_FLAM] * h) >> 10;
  }
  return f;
}

EXPORT("step") void step(void) {
  const u32 n = N, nn = n * n;
  u16 *size = fields[F_SIZE], *age = fields[F_AGE], *canopy = fields[F_CANOPY], *shade = fields[F_SHADE];
  u8 *wet = fields[F_WET], *species = fields[F_SPECIES], *vigor = fields[F_VIGOR], *water = fields[F_WATER];
  u8 *soil = fields[F_SOIL], *blight = fields[F_BLIGHT], *cover = fields[F_COVER], *burn = fields[F_BURN];
  u8 *ctmp = fields[F_CTMP], *fire = fields[F_FIRE];

  const u32 seed = (u32)G[G_SEED];
  const u32 year = (u32)G[G_YEAR] + 1;
  G[G_YEAR] = (i32)year;

  // The year's rain: a sum of three draws, so most years are middling. 128 is fair.
  const u32 hr = hash3(seed, year, 0x7261696eu);
  const i32 rain = 64 + (i32)(hr & 63) + (i32)((hr >> 6) & 63) + (i32)((hr >> 12) & 31);
  G[G_RAIN] = rain;

  // 1. canopy height in dm, and last year's cover for the neighbours to read.
  for (u32 c = 0; c < nn; c++) { canopy[c] = (u16)(size[c] / 10); ctmp[c] = cover[c]; }

  // 2. shade.
  shade_blur();

  // 3. every cell: moisture, cover, the plant (or seed landing), humus, poison.
  i32 living = 0, wood = 0, plants = 0;
  u32 blightSum = 0;
  i32 mature[8] = { 0 };
  for (u32 y = 0; y < n; y++) {
    const u32 row = y * n;
    // 3a. this row's hashes, in a loop the SIMD build vectorises
    for (u32 x = 0; x < n; x++) {
      const u32 c = row + x;
      RH1[x] = hash3(c, year, seed);
      RH2[x] = hash3(c, year, seed ^ 0xA5A5A5A5u);
#ifdef __wasm_simd128__
      // four lanes at a time, hashing every cell is cheaper than branching to skip the planted ones
      RS0[x] = hash3(c, year, seed + 0x1000u);
      RS1[x] = hash3(c, year, seed + 0x1001u);
      RS2[x] = hash3(c, year, seed + 0x1002u);
#endif
    }
    // 3b. moisture and ground cover, branch-free, for the whole row
    {
      const u8 *up = y > 0 ? ctmp + row - n : ZROW, *dn = y < n - 1 ? ctmp + row + n : ZROW, *mid = ctmp + row;
      const u8 *wetr = wet + row, *spr = species + row, *blr = blight + row, *sor = soil + row;
      const u16 *szr = size + row, *shr = shade + row;
      for (u32 x = 0; x < n; x++) {
        const i32 cv = mid[x], so = sor[x], m = shr[x], bl = blr[x];
        i32 wt = wetr[x] + ((rain * (48 + (so >> 1) + (cv >> 2))) >> 8) + (m >> 2);
        wt = wt > 255 ? 255 : wt;
        const i32 dem = (spr[x] ? (szr[x] >> 5) : 0) + (cv >> 4);
        const i32 w = wt - dem < 0 ? 0 : wt - dem;
        const i32 l = x > 0 ? mid[x - 1] : 0, r = x < n - 1 ? mid[x + 1] : 0;
        i32 nb = l > r ? l : r;
        nb = up[x] > nb ? up[x] : nb;
        nb = dn[x] > nb ? dn[x] : nb;
        i32 cap = w * 2 > 255 ? 255 : w * 2;
        cap = cap - bl - (m >> 2);
        cap = cap < 0 ? 0 : cap;
        const u32 h1 = RH1[x];
        const i32 est = (nb >= 64 && (i32)(h1 & 255) < 60) || (i32)((h1 >> 8) & 4095) < 3;
        const i32 grown = cv + 3 + (cv >> 4);
        const i32 up1 = cv == 0 ? (est ? 8 : 0) : (grown > cap ? cap : grown);
        RCV[x] = cv < cap ? up1 : cv - ((cv - cap + 3) >> 2);
        RW[x] = w;
      }
    }
    // 3c. the plants, seed, humus and poison: branchy, one cell at a time
    for (u32 x = 0; x < n; x++) {
      const u32 c = row + x;
      const i32 s = species[c];
      i32 bl = blight[c], so = soil[c];
      const i32 m = shade[c];
      const u32 h1 = RH1[x], h2 = RH2[x];
      const i32 w = RW[x], cv = RCV[x];
      water[c] = (u8)w;

      i32 lit = cv >> 3; // humus from the cover, 64ths a year
      i32 cln = (cv >> 3) + (m >> 4); // poison drawn out by the cover and the roots of trees round about, 64ths a year
      if (burn[c]) burn[c]--;

      if (s) {
        const i32 *p = P + s * 16;
        i32 h = size[c];
        const i32 hd = canopy[c];
        const i32 L = hd >= m ? 255 : 255 - ((m - hd) * (255 - p[P_SHADETOL])) / m;
        const i32 need = p[P_NEED];
        const i32 W = w >= need ? 255 : (w * 255) / need;
        i32 st = 0;
        if (w * 2 < need) st += ((need - w * 2) * (255 - p[P_DROUGHT])) >> 8;
        if (bl > p[P_BLIGHTTOL]) st += (bl - p[P_BLIGHTTOL]) >> 1;
        if (L < 80) st += 80 - L;
        i32 vg = vigor[c] + 6 - st;
        if (vg < 0) vg = 0;
        if (vg > 255) vg = 255;
        const i32 age1 = age[c] + 1;
        const i32 maxAge = p[P_MAXAGE] + (((i32)((h2 >> 8) & 31) * p[P_MAXAGE]) >> 7);
        if (vg == 0 || age1 > maxAge) {
          so += (h * p[P_LITTER]) >> 12; // it falls, and its wood becomes humus
          species[c] = 0; size[c] = 0; age[c] = 0; vigor[c] = 0;
        } else {
          i32 room = p[P_MAXH] - h;
          if (room < 0) room = 0;
          i32 g = (p[P_GROWTH] * L) >> 8;
          g = (g * W) >> 8;
          g = (g * vg) >> 8;
          g = (g * 256 * room) / p[P_MAXH]; // 256ths of a cm
          h += (g + (i32)(h2 & 255)) >> 8;
          size[c] = (u16)h; age[c] = (u16)age1; vigor[c] = (u8)vg;
          const i32 frac = (h << 8) / p[P_MAXH];
          lit += (p[P_LITTER] * frac) >> 8;
          cln += (p[P_CLEANSE] * frac) >> 8;
          plants++;
          if (h >= 500) wood++;
          if (age1 >= p[P_SEEDAGE]) mature[s]++;
        }
      } else {
        // three seeds may land: one from close by, two from farther
        for (u32 t = 0; t < 3; t++) {
#ifdef __wasm_simd128__
          const u32 hs = t == 0 ? RS0[x] : t == 1 ? RS1[x] : RS2[x];
#else
          const u32 hs = hash3(c, year, seed + 0x1000u + t); // one at a time, only for empty cells
#endif
          const i32 R = t == 0 ? 3 : 12, span = 2 * R + 1;
          const i32 dx = (i32)(((hs & 0xffff) * (u32)span) >> 16) - R;
          const i32 dy = (i32)((((hs >> 16) & 0xff) * (u32)span) >> 8) - R;
          const i32 px = (i32)x + dx, py = (i32)y + dy;
          if (px < 0 || py < 0 || px >= (i32)n || py >= (i32)n) continue;
          const u32 pc = (u32)py * n + (u32)px;
          const i32 ps = species[pc];
          if (!ps) continue;
          const i32 *p = P + ps * 16;
          if (age[pc] < p[P_SEEDAGE]) continue;
          const i32 adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
          if (adx > p[P_REACH] || ady > p[P_REACH]) continue;
          if ((i32)((hs >> 24) & 255) >= p[P_FECUND]) continue;
          if (w * 4 < p[P_NEED] * 3 || so < p[P_SOILNEED] || bl > p[P_BLIGHTTOL]) continue;
          const i32 mm = m > 100 ? 100 : m;
          if (255 - (mm * (255 - p[P_SHADETOL])) / 100 < 80) continue;
          if (cv > 160 && (i32)((h2 >> 13) & 255) < (cv - 160) * 2) continue;
          species[c] = (u8)ps; size[c] = 10; age[c] = 0; vigor[c] = 128;
          plants++;
          break;
        }
      }

      so += (lit + (i32)((h1 >> 20) & 63)) >> 6;
      bl -= (cln + (i32)((h1 >> 26) & 63)) >> 6;
      if (so > 255) so = 255;
      if (bl < 0) bl = 0;
      soil[c] = (u8)so; blight[c] = (u8)bl; cover[c] = (u8)cv;
      if (cv >= 64 || species[c]) living++;
      blightSum += (u32)bl;
    }
  }

  // 4. fire, in dry years: lightning, then the fire spreads in sweeps until it dies.
  i32 burned = 0, strikes = 0;
  if (rain < 110) {
    // strikes: (110 - rain) for every 2^20 cells, the fraction left over being a chance of one more
    const u32 want = (u32)(110 - rain) * nn;
    const i32 k = (i32)(want >> 20) + ((hash3(seed, year, 0x626f6c74u) & 0xfffffu) < (want & 0xfffffu) ? 1 : 0);
    const i32 dry = 120 - rain;
    i32 x0 = (i32)n, y0 = (i32)n, x1 = -1, y1 = -1;
    for (i32 i = 0; i < k; i++) {
      const u32 hs = hash3(seed, year, 0x66697265u + (u32)i);
      const i32 x = (i32)(((hs & 0xffff) * n) >> 16), y = (i32)(((hs >> 16) * n) >> 16);
      const u32 c = (u32)y * n + (u32)x;
      if (fuel(c) < 60) continue;
      fire[c] = 1; strikes++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (strikes) {
      for (u32 sweep = 0; sweep < 64; sweep++) {
        if (x0 > 0) x0--;
        if (y0 > 0) y0--;
        if (x1 < (i32)n - 1) x1++;
        if (y1 < (i32)n - 1) y1++;
        for (i32 y = y0; y <= y1; y++) {
          for (i32 x = x0; x <= x1; x++) {
            const u32 c = (u32)y * n + (u32)x;
            if (fire[c] != 1) continue;
            for (u32 d = 0; d < 4; d++) {
              i32 nx = x, ny = y;
              if (d == 0) nx--; else if (d == 1) nx++; else if (d == 2) ny--; else ny++;
              if (nx < 0 || ny < 0 || nx >= (i32)n || ny >= (i32)n) continue;
              const u32 nc = (u32)ny * n + (u32)nx;
              if (fire[nc]) continue;
              const i32 pr = (fuel(nc) * dry) >> 6;
              if ((i32)(hash3(nc, year * 64u + sweep, seed + d) & 255) < pr) fire[nc] = 3;
            }
          }
        }
        i32 active = 0;
        for (i32 y = y0; y <= y1; y++) {
          for (i32 x = x0; x <= x1; x++) {
            const u32 c = (u32)y * n + (u32)x;
            if (fire[c] == 1) fire[c] = 2;
            else if (fire[c] == 3) { fire[c] = 1; active++; }
          }
        }
        if (!active) break;
      }
      for (i32 y = y0; y <= y1; y++) {
        for (i32 x = x0; x <= x1; x++) {
          const u32 c = (u32)y * n + (u32)x;
          if (!fire[c]) continue;
          fire[c] = 0;
          burned++;
          const i32 s = species[c];
          if (s) {
            const i32 res = P[s * 16 + P_FIRERES];
            if (res && size[c] >= res) vigor[c] = (u8)(vigor[c] >> 1);
            else { species[c] = 0; size[c] = 0; age[c] = 0; vigor[c] = 0; }
          }
          cover[c] = 0;
          burn[c] = 60;
        }
      }
    }
  }

  // 5. the year's numbers, and what the Ents gain: seed from grown trees, a year's work.
  G[G_LIVING] = living; G[G_WOOD] = wood; G[G_BLIGHTSUM] = (i32)blightSum; G[G_PLANTS] = plants;
  G[G_BURNED] = burned; G[G_STRIKES] = strikes; G[G_BURNEDTOTAL] += burned;
  for (int s = 1; s < 6; s++) {
    G[G_MATURE + s] = mature[s];
    i32 v = G[G_SEEDS + s] + (mature[s] >> 2);
    G[G_SEEDS + s] = v > SEEDS_MAX ? SEEDS_MAX : v;
  }
  i32 lab = G[G_LABOUR] + G[G_LABOURRATE];
  G[G_LABOUR] = lab > G[G_LABOURRATE] * LABOUR_YEARS ? G[G_LABOURRATE] * LABOUR_YEARS : lab;
}

// Pack what the page draws into two RGBA8 images.
EXPORT("pack") void pack(void) {
  const u32 nn = N * N;
  const u16 *size = fields[F_SIZE];
  const u8 *species = fields[F_SPECIES], *vigor = fields[F_VIGOR], *burn = fields[F_BURN];
  const u8 *cover = fields[F_COVER], *blight = fields[F_BLIGHT], *water = fields[F_WATER], *soil = fields[F_SOIL];
  u8 *v0 = fields[F_VIEW0], *v1 = fields[F_VIEW1];
  for (u32 c = 0; c < nn; c++) {
    const u32 h = size[c] / 12u, b = burn[c] * 4u;
    v0[4 * c] = species[c]; v0[4 * c + 1] = (u8)(h > 255 ? 255 : h);
    v0[4 * c + 2] = vigor[c]; v0[4 * c + 3] = (u8)(b > 255 ? 255 : b);
    v1[4 * c] = cover[c]; v1[4 * c + 1] = blight[c]; v1[4 * c + 2] = water[c]; v1[4 * c + 3] = soil[c];
  }
}
