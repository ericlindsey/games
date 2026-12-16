// One year of the Dagorlad forest in JavaScript: the same rules as sim.c, line
// for line, so the two give the same state bit for bit. Written as fast JS is
// written: typed arrays, integer maths, no objects in the loops. That makes the
// race against WebAssembly a fair one.
//
// No imports: the worker passes the model in (so every module can carry the
// page's ?v= without an import map, which workers cannot use).

/** An engine holding an n x n world: { kind, f (fields), g (globals), p (params), step(), pack() }. */
export function createJsEngine(model, n) {
  const { FIELDS, GLOBALS, arrayType, fieldLength } = model;
  const f = {};
  for (const fd of FIELDS) f[fd.name] = new (arrayType(fd.bytes))(fieldLength(fd, n));
  const g = new Int32Array(GLOBALS);
  const p = new Int32Array(8 * 16);
  const rowpad = new Uint16Array(n + 16); // margins stay zero
  g[0] = n;

  const hash3 = (a, b, c) => {
    let h = Math.imul(a, 0x9E3779B1 | 0) ^ Math.imul(b, 0x85EBCA77 | 0) ^ Math.imul(c, 0xC2B2AE3D | 0);
    h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D);
    h ^= h >>> 12; h = Math.imul(h, 0x297A2D39);
    h ^= h >>> 15;
    return h >>> 0;
  };

  function shadeBlur() {
    const { canopy, hsum, shade } = f;
    const PAD = 8;
    for (let y = 0; y < n; y++) {
      const row = y * n;
      for (let x = 0; x < n; x++) rowpad[PAD + x] = canopy[row + x];
      for (let x = 0; x < n; x++) {
        const q = PAD + x - 3;
        hsum[row + x] = rowpad[q] + rowpad[q + 1] + rowpad[q + 2] + rowpad[q + 3] + rowpad[q + 4] + rowpad[q + 5] + rowpad[q + 6];
      }
    }
    for (let y = 0; y < n; y++) {
      const r0 = y >= 3 ? y - 3 : 0, r1 = y + 3 < n ? y + 3 : n - 1;
      const out = y * n;
      for (let x = 0; x < n; x++) rowpad[PAD + x] = hsum[r0 * n + x];
      for (let r = r0 + 1; r <= r1; r++) {
        const row = r * n;
        for (let x = 0; x < n; x++) rowpad[PAD + x] += hsum[row + x];
      }
      for (let x = 0; x < n; x++) shade[out + x] = (rowpad[PAD + x] * 1337) >>> 16;
    }
  }

  function fuel(c) {
    let fu = f.cover[c] >> 1;
    const s = f.species[c];
    if (s) {
      const h = f.size[c] > 1000 ? 1000 : f.size[c];
      fu += (p[s * 16 + 11] * h) >> 10;
    }
    return fu;
  }

  function step() {
    const nn = n * n;
    const { size, age, canopy, shade, wet, species, vigor, water, soil, blight, cover, burn, ctmp, fire } = f;

    const seed = g[1] >>> 0;
    const year = (g[2] + 1) >>> 0;
    g[2] = year;

    const hr = hash3(seed, year, 0x7261696e);
    const rain = 64 + (hr & 63) + ((hr >>> 6) & 63) + ((hr >>> 12) & 31);
    g[3] = rain;

    for (let c = 0; c < nn; c++) { canopy[c] = (size[c] / 10) | 0; ctmp[c] = cover[c]; }

    shadeBlur();

    let living = 0, wood = 0, plants = 0, blightSum = 0;
    const mature = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const c = y * n + x;
        const s = species[c];
        let cv = cover[c], bl = blight[c], so = soil[c];
        const m = shade[c];
        const h1 = hash3(c, year, seed);
        const h2 = hash3(c, year, (seed ^ 0xA5A5A5A5) >>> 0);

        let wt = wet[c] + ((rain * (48 + (so >> 1) + (cv >> 2))) >> 8) + (m >> 2);
        if (wt > 255) wt = 255;
        let w = wt - ((s ? (size[c] >> 5) : 0) + (cv >> 4));
        if (w < 0) w = 0;
        water[c] = w;

        let nb = 0;
        if (x > 0 && ctmp[c - 1] > nb) nb = ctmp[c - 1];
        if (x < n - 1 && ctmp[c + 1] > nb) nb = ctmp[c + 1];
        if (y > 0 && ctmp[c - n] > nb) nb = ctmp[c - n];
        if (y < n - 1 && ctmp[c + n] > nb) nb = ctmp[c + n];
        let cap = w * 2;
        if (cap > 255) cap = 255;
        cap -= bl + (m >> 2);
        if (cap < 0) cap = 0;
        if (cv < cap) {
          if (cv === 0) {
            if ((nb >= 64 && (h1 & 255) < 60) || ((h1 >>> 8) & 4095) < 3) cv = 8;
          } else {
            cv += 3 + (cv >> 4);
            if (cv > cap) cv = cap;
          }
        } else {
          cv -= (cv - cap + 3) >> 2;
        }

        let lit = cv >> 3;
        let cln = (cv >> 3) + (m >> 4);
        if (burn[c]) burn[c]--;

        if (s) {
          const o = s * 16;
          let h = size[c];
          const hd = canopy[c];
          const L = hd >= m ? 255 : 255 - (((m - hd) * (255 - p[o + 3])) / m | 0);
          const need = p[o + 5];
          const W = w >= need ? 255 : ((w * 255) / need) | 0;
          let st = 0;
          if (w * 2 < need) st += ((need - w * 2) * (255 - p[o + 4])) >> 8;
          if (bl > p[o + 7]) st += (bl - p[o + 7]) >> 1;
          if (L < 80) st += 80 - L;
          let vg = vigor[c] + 6 - st;
          if (vg < 0) vg = 0;
          if (vg > 255) vg = 255;
          const age1 = age[c] + 1;
          const maxAge = p[o + 2] + ((((h2 >>> 8) & 31) * p[o + 2]) >> 7);
          if (vg === 0 || age1 > maxAge) {
            so += (h * p[o + 13]) >> 12;
            species[c] = 0; size[c] = 0; age[c] = 0; vigor[c] = 0;
          } else {
            let room = p[o] - h;
            if (room < 0) room = 0;
            let gr = (p[o + 1] * L) >> 8;
            gr = (gr * W) >> 8;
            gr = (gr * vg) >> 8;
            gr = ((gr * 256 * room) / p[o]) | 0;
            h += (gr + (h2 & 255)) >> 8;
            size[c] = h; age[c] = age1; vigor[c] = vg;
            const frac = ((h << 8) / p[o]) | 0;
            lit += (p[o + 13] * frac) >> 8;
            cln += (p[o + 14] * frac) >> 8;
            plants++;
            if (h >= 500) wood++;
            if (age1 >= p[o + 8]) mature[s]++;
          }
        } else {
          for (let t = 0; t < 3; t++) {
            const hs = hash3(c, year, (seed + 0x1000 + t) >>> 0);
            const R = t === 0 ? 3 : 12, span = 2 * R + 1;
            const dx = (((hs & 0xffff) * span) >>> 16) - R;
            const dy = ((((hs >>> 16) & 0xff) * span) >>> 8) - R;
            const px = x + dx, py = y + dy;
            if (px < 0 || py < 0 || px >= n || py >= n) continue;
            const pc = py * n + px;
            const ps = species[pc];
            if (!ps) continue;
            const o = ps * 16;
            if (age[pc] < p[o + 8]) continue;
            const adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
            if (adx > p[o + 9] || ady > p[o + 9]) continue;
            if (((hs >>> 24) & 255) >= p[o + 10]) continue;
            if (w * 4 < p[o + 5] * 3 || so < p[o + 6] || bl > p[o + 7]) continue;
            const mm = m > 100 ? 100 : m;
            if (255 - ((mm * (255 - p[o + 3])) / 100 | 0) < 80) continue;
            if (cv > 160 && ((h2 >>> 13) & 255) < (cv - 160) * 2) continue;
            species[c] = ps; size[c] = 10; age[c] = 0; vigor[c] = 128;
            plants++;
            break;
          }
        }

        so += (lit + ((h1 >>> 20) & 63)) >> 6;
        bl -= (cln + ((h1 >>> 26) & 63)) >> 6;
        if (so > 255) so = 255;
        if (bl < 0) bl = 0;
        soil[c] = so; blight[c] = bl; cover[c] = cv;
        if (cv >= 64 || species[c]) living++;
        blightSum += bl;
      }
    }

    let burned = 0, strikes = 0;
    if (rain < 110) {
      const want = (110 - rain) * nn;
      const k = Math.floor(want / 1048576) + ((hash3(seed, year, 0x626f6c74) & 0xfffff) < want % 1048576 ? 1 : 0);
      const dry = 120 - rain;
      let x0 = n, y0 = n, x1 = -1, y1 = -1;
      for (let i = 0; i < k; i++) {
        const hs = hash3(seed, year, (0x66697265 + i) >>> 0);
        const x = ((hs & 0xffff) * n) >>> 16, y = ((hs >>> 16) * n) >>> 16;
        const c = y * n + x;
        if (fuel(c) < 60) continue;
        fire[c] = 1; strikes++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      if (strikes) {
        for (let sweep = 0; sweep < 64; sweep++) {
          if (x0 > 0) x0--;
          if (y0 > 0) y0--;
          if (x1 < n - 1) x1++;
          if (y1 < n - 1) y1++;
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              const c = y * n + x;
              if (fire[c] !== 1) continue;
              for (let d = 0; d < 4; d++) {
                let nx = x, ny = y;
                if (d === 0) nx--; else if (d === 1) nx++; else if (d === 2) ny--; else ny++;
                if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
                const nc = ny * n + nx;
                if (fire[nc]) continue;
                const pr = (fuel(nc) * dry) >> 6;
                if ((hash3(nc, (year * 64 + sweep) >>> 0, (seed + d) >>> 0) & 255) < pr) fire[nc] = 3;
              }
            }
          }
          let active = 0;
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              const c = y * n + x;
              if (fire[c] === 1) fire[c] = 2;
              else if (fire[c] === 3) { fire[c] = 1; active++; }
            }
          }
          if (!active) break;
        }
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const c = y * n + x;
            if (!fire[c]) continue;
            fire[c] = 0;
            burned++;
            const s = species[c];
            if (s) {
              const res = p[s * 16 + 12];
              if (res && size[c] >= res) vigor[c] = vigor[c] >> 1;
              else { species[c] = 0; size[c] = 0; age[c] = 0; vigor[c] = 0; }
            }
            cover[c] = 0;
            burn[c] = 60;
          }
        }
      }
    }

    g[4] = living; g[5] = wood; g[6] = blightSum | 0; g[9] = plants;
    g[7] = burned; g[8] = strikes; g[23] += burned;
    for (let s = 1; s < 6; s++) {
      g[10 + s] = mature[s];
      const v = g[16 + s] + (mature[s] >> 2);
      g[16 + s] = v > 99999 ? 99999 : v;
    }
    const lab = g[22] + g[24];
    g[22] = lab > g[24] * 3 ? g[24] * 3 : lab;
  }

  function pack() {
    const nn = n * n;
    const { size, species, vigor, burn, cover, blight, water, soil, view0: v0, view1: v1 } = f;
    for (let c = 0; c < nn; c++) {
      const h = (size[c] / 12) | 0, b = burn[c] * 4;
      v0[4 * c] = species[c]; v0[4 * c + 1] = h > 255 ? 255 : h;
      v0[4 * c + 2] = vigor[c]; v0[4 * c + 3] = b > 255 ? 255 : b;
      v1[4 * c] = cover[c]; v1[4 * c + 1] = blight[c]; v1[4 * c + 2] = water[c]; v1[4 * c + 3] = soil[c];
    }
  }

  return { kind: 'js', n, f, g, p, step, pack };
}
