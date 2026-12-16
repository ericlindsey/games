// The land at the start: Dagorlad, the battle plain north of the Black Gate,
// after the fall of the Dark Lord. Pure; no imports (the model is passed in).
//
//   north-west  the edge of the Dead Marshes: wet, foul, low
//   north       the Brown Lands, where the Entwives' gardens were: a little soil left
//   a brook     a sluggish stream from the north, losing itself in the marsh
//   south-east  toward the Gate: slag heaps and the worst of the poison
//
// Coordinates: x east, y south, in cells (CELL metres each). Regions are laid out
// on the unit square so every world size has the same geography; heaps and pits
// keep their size in metres, so bigger worlds have more of them.
//
// Floats here use only + - * / and Math.sqrt, which are exact in every browser,
// so the same seed gives the same land everywhere. The result is copied into
// every engine, so the engines start from identical bytes whatever this does.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function noise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s), c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
  return (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * 2 - 1;
}
function fbm(x, y, s, oct = 4) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < oct; i++) { sum += noise(x, y, s + i * 31) * amp; norm += amp; x *= 2.02; y *= 2.02; amp *= 0.5; }
  return sum / norm;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The brook, on the unit square: from the north edge, wandering south-west into the marsh.
const BROOK = [[0.58, -0.02], [0.55, 0.08], [0.50, 0.16], [0.44, 0.22], [0.36, 0.27], [0.27, 0.30], [0.18, 0.31]];
// Where the Ents come in: the north-west, between the brook and the marsh.
export const ENT_START = [0.30, 0.14];
// The Gate lies beyond the south-east corner.
export const GATE = [1.06, 1.04];

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  const ex = px - ax - dx * t, ey = py - ay - dy * t;
  return Math.sqrt(ex * ex + ey * ey);
}
function brookDist(u, v) {
  let d = 1e9;
  for (let i = 0; i < BROOK.length - 1; i++) d = Math.min(d, segDist(u, v, BROOK[i][0], BROOK[i][1], BROOK[i + 1][0], BROOK[i + 1][1]));
  return d;
}

/** The starting land for an n x n world: per-cell arrays plus the features the page labels. */
export function makeWorld(model, n, seed) {
  const { CELL } = model;
  const nn = n * n;
  const elev = new Uint16Array(nn), wet = new Uint8Array(nn), soil = new Uint8Array(nn), blight = new Uint8Array(nn);
  const cover = new Uint8Array(nn), species = new Uint8Array(nn), size = new Uint16Array(nn), age = new Uint16Array(nn), vigor = new Uint8Array(nn);
  const metres = n * CELL;
  const rand = rng(seed * 7919 + 17);

  // Slag heaps and shell pits, by area: about 9 heaps and 14 pits a square km.
  const km2 = (metres / 1000) ** 2;
  const heaps = [], pits = [];
  for (let i = 0; i < Math.round(9 * km2); i++) {
    // more of them toward the Gate
    let u, v;
    do { u = rand(); v = rand(); } while (rand() > 0.15 + 0.85 * smooth(0.3, 1.3, u + v));
    heaps.push({ u, v, r: (25 + rand() * 55) / metres, h: 4 + rand() * 11 });
  }
  for (let i = 0; i < Math.round(14 * km2); i++) {
    pits.push({ u: rand(), v: rand(), r: (8 + rand() * 18) / metres, d: 1.5 + rand() * 2.5 });
  }

  // Stamp the heaps and pits: height change, and how far into each the cell lies.
  const dh = new Float32Array(nn), heapT = new Float32Array(nn), pitT = new Float32Array(nn);
  const box = (k, grow, fn) => {
    const R = k.r * n * grow;
    for (let y = Math.max(0, Math.floor(k.v * n - R)); y <= Math.min(n - 1, Math.ceil(k.v * n + R)); y++) {
      for (let x = Math.max(0, Math.floor(k.u * n - R)); x <= Math.min(n - 1, Math.ceil(k.u * n + R)); x++) {
        const du = ((x + 0.5) / n - k.u) / k.r, dv = ((y + 0.5) / n - k.v) / k.r;
        fn(y * n + x, du * du + dv * dv);
      }
    }
  };
  for (const k of heaps) box(k, 1, (c, d2) => {
    if (d2 >= 1) return;
    const t = 1 - d2;
    dh[c] += k.h * t * t; heapT[c] = Math.max(heapT[c], t);
  });
  for (const k of pits) box(k, 1.3, (c, d2) => {
    if (d2 >= 1.6) return;
    const t = d2 < 1 ? 1 - d2 : 0;
    dh[c] -= k.d * t * t;
    if (d2 > 0.8) dh[c] += 0.6 * (1 - Math.abs(d2 - 1.2) / 0.4); // a lip of thrown earth
    pitT[c] = Math.max(pitT[c], t);
  });

  const s1 = seed * 13 + 1, s2 = seed * 13 + 2, s3 = seed * 13 + 3, s4 = seed * 13 + 4, s5 = seed * 13 + 5;
  const F = metres / 1000; // noise features about a km across stay that size
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const c = y * n + x;
      const u = (x + 0.5) / n, v = (y + 0.5) / n;

      // the marsh: round the north-west, ragged edged
      const mx = u + 0.04, my = v - 0.22;
      const marsh = smooth(0.42, 0.18, Math.sqrt(mx * mx * 1.3 + my * my) + 0.12 * fbm(u * 6 * F, v * 6 * F, s1));
      const brook = brookDist(u, v) * metres; // metres from the brook's line
      const north = smooth(0.30, 0.02, v);
      const gu = GATE[0] - u, gv = GATE[1] - v;
      const toGate = Math.sqrt(gu * gu + gv * gv); // ~0.06 at the corner, ~1.5 at the far one

      // height (metres): a plain rising gently toward the mountains, low in the marsh
      let h = 60 + 22 * smooth(0.2, 1.6, u + v) + 2.2 * fbm(u * 4 * F, v * 4 * F, s2) + 0.6 * fbm(u * 30 * F, v * 30 * F, s3) - 3.2 * marsh;
      h -= 1.4 * smooth(14, 2, brook);
      const heap = heapT[c], pit = pitT[c];
      h += dh[c];
      elev[c] = clamp(Math.round(h * 10), 0, 65535);

      // wetness: the marsh (pools in it), the brook, foul water in the pits
      const pools = fbm(u * 18 * F, v * 18 * F, s4);
      let w = 18 + 10 * fbm(u * 8 * F, v * 8 * F, s5);
      w = Math.max(w, marsh * (150 + 60 * pools) + (marsh > 0.75 && pools > 0.25 ? 120 : 0));
      w = Math.max(w, 175 * smooth(16, 3, brook));
      w = Math.max(w, 150 * smooth(0.2, 0.6, pit));
      wet[c] = clamp(Math.round(w), 0, 255);

      // poison: worst toward the Gate and on the heaps, least in the north
      let b = 245 - 125 * smooth(0.1, 1.25, toGate) - 30 * north + 18 * fbm(u * 10 * F, v * 10 * F, s3 + 9);
      b = Math.max(b, 255 * smooth(0, 0.3, heap));
      b = Math.max(b, 200 * smooth(0.2, 0.7, pit));
      if (marsh > 0.3) b = Math.max(b, 95 + 20 * pools); // the marsh water is foul too
      blight[c] = clamp(Math.round(b), 0, 255);

      // humus: almost none, a little left of the old gardens in the north, peat in the marsh
      let so = 3 + 4 * fbm(u * 12 * F, v * 12 * F, s4 + 5) + 34 * north * (0.6 + 0.4 * fbm(u * 9 * F, v * 9 * F, s1 + 3)) + 45 * marsh;
      so = Math.max(so, 25 * smooth(18, 4, brook));
      soil[c] = clamp(Math.round(so), 0, 255);

      // a little grass and heather where the poison is light
      const room = 125 - b;
      if (room > 0) {
        const patch = fbm(u * 20 * F, v * 20 * F, s5 + 7);
        cover[c] = clamp(Math.round(room * 1.4 * smooth(-0.1, 0.4, patch)), 0, 255);
      }
    }
  }

  // A few survivors: broom in the north, a scatter of birch at the marsh's edge.
  for (let c = 0; c < nn; c++) {
    const r = rand();
    if (blight[c] < 115 && wet[c] < 200 && r < 0.004) { species[c] = 1; size[c] = 60 + ((rand() * 120) | 0); age[c] = 4 + ((rand() * 10) | 0); vigor[c] = 120; }
    else if (blight[c] < 95 && wet[c] > 90 && wet[c] < 200 && soil[c] > 20 && r < 0.0055) { species[c] = 2; size[c] = 300 + ((rand() * 700) | 0); age[c] = 12 + ((rand() * 20) | 0); vigor[c] = 110; }
  }

  return {
    n, seed, metres,
    fields: { elev, wet, soil, blight, cover, species, size, age, vigor },
    features: { heaps: heaps.map((k) => ({ x: k.u * n, y: k.v * n, r: k.r * n, h: k.h })), brook: BROOK.map(([u, v]) => [u * n, v * n]) },
  };
}

/** Load a world into an engine: its arrays, the seed, the species table, the Ents' stores. */
export function installWorld(model, engine, world) {
  const { G, START_SEEDS, labourRate, paramTable, computeStats } = model;
  for (const [name, arr] of Object.entries(world.fields)) engine.f[name].set(arr);
  engine.g.fill(0);
  engine.g[G.n] = world.n;
  engine.g[G.seed] = world.seed;
  engine.g[G.labourRate] = labourRate(world.n);
  engine.g[G.labour] = engine.g[G.labourRate];
  START_SEEDS.forEach((v, s) => { if (s) engine.g[G.seeds + s] = v; });
  engine.p.set(paramTable());
  computeStats(engine.f, engine.g);
}
