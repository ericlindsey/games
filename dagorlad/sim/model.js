// The model shared by every engine: the state's fields, the globals, the
// species table, the hash, the Ents' actions and the state hash. Pure: no
// imports, no DOM, no three.js, so it runs on the page, in the worker and in Node.
//
// The rules of a year live twice, in sim.c (compiled to WebAssembly) and in
// engine-js.js, and must give the same state bit for bit. Everything here is
// integer arithmetic for that reason: integer maths is exact in both languages,
// so the two can be compared byte for byte (tests/unit.test.mjs does).

export const CELL = 4;                 // metres per cell
export const SIZES = [256, 512, 1024]; // cells a side: 1, 2 and 4 km

// Every per-cell array, in the order the engines allocate them. `state` ones
// carry over from year to year (hashed, copied when switching engine); the rest
// are scratch rebuilt each year. `bytes` per cell.
export const FIELDS = [
  { name: 'elev', bytes: 2, state: true },    // ground height, decimetres (never changes)
  { name: 'wet', bytes: 1, state: true },     // standing wetness: marsh, springs, the Ents' channels
  { name: 'species', bytes: 1, state: true }, // 0 none, else SPECIES index
  { name: 'size', bytes: 2, state: true },    // plant height, cm
  { name: 'age', bytes: 2, state: true },     // years
  { name: 'vigor', bytes: 1, state: true },   // health 0..255; dies at 0
  { name: 'water', bytes: 1, state: true },   // moisture this year after the plants drink
  { name: 'soil', bytes: 1, state: true },    // humus 0..255
  { name: 'blight', bytes: 1, state: true },  // the poison of the plain 0..255
  { name: 'cover', bytes: 1, state: true },   // grass, heather, moss 0..255
  { name: 'burn', bytes: 1, state: true },    // years since a fire went through, counting down
  { name: 'canopy', bytes: 2 },               // plant height in dm, for the shade blur
  { name: 'hsum', bytes: 2 },                 // horizontal 7-cell sums of canopy
  { name: 'shade', bytes: 2 },                // mean canopy height over 7x7 cells (28 m), dm
  { name: 'ctmp', bytes: 1 },                 // last year's cover, read by neighbours
  { name: 'fire', bytes: 1 },                 // fire state within a year
  { name: 'view0', bytes: 4 },                // packed for drawing: species, height, vigour, burn
  { name: 'view1', bytes: 4 },                // packed for drawing: cover, blight, water, soil
];
export const FIELD_INDEX = Object.fromEntries(FIELDS.map((f, i) => [f.name, i]));
export const arrayType = (bytes) => (bytes === 2 ? Uint16Array : Uint8Array);
export const fieldLength = (f, n) => n * n * (f.bytes === 4 ? 4 : 1);

// Globals: one Int32Array of 64, part of the state.
export const G = {
  n: 0, seed: 1, year: 2, rain: 3,
  living: 4, wood: 5, blightSum: 6, burned: 7, strikes: 8, plants: 9,
  mature: 10,   // 10..15, by species
  seeds: 16,    // 16..21, the Ents' seed stock by species
  labour: 22,   // Ent-days left this year
  burnedTotal: 23,
  labourRate: 24, // Ent-days gained a year (scaled with the land's area)
};
export const GLOBALS = 64;
export const HASHED_GLOBALS = 32;

// Species. Index 0 is "none". Numbers are in the units the engines use:
// heights in cm, rates per year, 0..255 for tolerances and chances.
//   maxH     full height (cm)          growth   cm a year in full light and water
//   maxAge   years                     shadeTol light it can live on under others (0..255)
//   drought  how well it bears dry years (0..255)
//   need     moisture it wants (0..255) soilNeed humus it needs to take root
//   blightTol most poison it can bear  seedAge  years before it bears seed
//   reach    how far its seed goes (cells; birch on the wind, alder on water, oak with the jays)
//   fecund   chance a seed that lands takes (0..255)
//   flam     how readily it burns      fireRes  height (cm) above which it lives through a fire, 0 never
//   litter   humus it adds a year at full size, 64ths   cleanse  poison its roots draw out a year, 64ths
export const SPECIES = [
  null,
  { id: 'broom', name: 'Broom', maxH: 250, growth: 35, maxAge: 30, shadeTol: 30, drought: 200, need: 25, soilNeed: 0, blightTol: 150, seedAge: 3, reach: 3, fecund: 150, flam: 220, fireRes: 0, litter: 80, cleanse: 80,
    colour: [0.58, 0.58, 0.24], note: 'First on bare ground. Bears drought and poison, and its roots feed the soil.' },
  { id: 'birch', name: 'Birch', maxH: 2000, growth: 60, maxAge: 90, shadeTol: 40, drought: 110, need: 60, soilNeed: 15, blightTol: 110, seedAge: 10, reach: 12, fecund: 190, flam: 150, fireRes: 0, litter: 30, cleanse: 60,
    colour: [0.55, 0.68, 0.30], note: 'Quick and short-lived. Its seed rides the wind far across open ground.' },
  { id: 'pine', name: 'Pine', maxH: 2500, growth: 40, maxAge: 260, shadeTol: 70, drought: 220, need: 40, soilNeed: 8, blightTol: 120, seedAge: 18, reach: 8, fecund: 120, flam: 235, fireRes: 1100, litter: 14, cleanse: 40,
    colour: [0.20, 0.34, 0.22], note: 'Bears dry stony ground. Burns hot, but a tall one lives through a fire.' },
  { id: 'alder', name: 'Alder', maxH: 1800, growth: 50, maxAge: 120, shadeTol: 90, drought: 20, need: 150, soilNeed: 20, blightTol: 90, seedAge: 12, reach: 7, fecund: 140, flam: 50, fireRes: 0, litter: 60, cleanse: 90,
    colour: [0.26, 0.45, 0.24], note: 'Wants wet feet: by the marsh and along channels. Feeds the soil.' },
  { id: 'oak', name: 'Oak', maxH: 2800, growth: 30, maxAge: 600, shadeTol: 200, drought: 120, need: 90, soilNeed: 60, blightTol: 80, seedAge: 40, reach: 5, fecund: 70, flam: 60, fireRes: 900, litter: 50, cleanse: 128,
    colour: [0.30, 0.42, 0.17], note: 'Slow, and needs good soil, but grows up in the shade of others and outlives them all.' },
];
export const NSPECIES = SPECIES.length; // including "none"
export const PARAM_STRIDE = 16;
export const PARAM_KEYS = ['maxH', 'growth', 'maxAge', 'shadeTol', 'drought', 'need', 'soilNeed', 'blightTol', 'seedAge', 'reach', 'fecund', 'flam', 'fireRes', 'litter', 'cleanse'];

/** The species table as the Int32Array the engines read. */
export function paramTable() {
  const p = new Int32Array(8 * PARAM_STRIDE);
  SPECIES.forEach((s, i) => { if (s) PARAM_KEYS.forEach((k, j) => { p[i * PARAM_STRIDE + j] = s[k]; }); });
  return p;
}

// What the Ents bring from Fangorn, and how much work they can do in a year.
export const START_SEEDS = [0, 800, 600, 500, 400, 250];
/** Ent-days a year for an n x n land: 900 on the 2 km plain, in proportion to area. */
export const labourRate = (n) => Math.round(900 * (n / 512) ** 2);
export const LABOUR_YEARS = 3; // unspent work keeps for up to three years
export const SEEDS_MAX = 99999;
export const SAPLING = 40; // cm: what the Ents plant

// The goal: the plain counts as healed when all three hold.
export const GOAL = { living: 0.75, wood: 0.4, blight: 60 };

/** 32-bit hash of three integers; the same in C (sim.c: hash3). */
export function hash3(a, b, c) {
  let h = Math.imul(a, 0x9E3779B1 | 0) ^ Math.imul(b, 0x85EBCA77 | 0) ^ Math.imul(c, 0xC2B2AE3D | 0);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D);
  h ^= h >>> 12; h = Math.imul(h, 0x297A2D39);
  h ^= h >>> 15;
  return h >>> 0;
}

// ---- Actions. Applied between years to whichever engine holds the state, by
// writing its arrays, so every engine sees the same change.

const disc = (n, cx, cy, r, fn) => {
  for (let y = Math.max(0, cy - r); y <= Math.min(n - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(n - 1, cx + r); x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r * r) fn(y * n + x, dx * dx + dy * dy);
    }
  }
};

// The costs, in Ent-days.
export const COST = { sow: 1, cleanse: 3, channel: 2 };
export const RADIUS = { sow: 4, cleanse: 4 };

/** Plant saplings of species `sp` in the empty cells of a disc. Returns the number planted. */
export function sow(f, g, cx, cy, sp, r = RADIUS.sow) {
  const n = g[G.n];
  let planted = 0;
  disc(n, cx, cy, r, (c) => {
    if (f.species[c] || g[G.seeds + sp] <= 0 || g[G.labour] < COST.sow) return;
    f.species[c] = sp; f.size[c] = SAPLING; f.age[c] = 0; f.vigor[c] = 200;
    g[G.seeds + sp]--; g[G.labour] -= COST.sow; planted++;
  });
  g[G.plants] += planted; // the count shows at once, not only after the next year
  return planted;
}

/** Break up the slag and bury the ash: blight falls by up to 70 in a disc. Returns cells worked. */
export function cleanse(f, g, cx, cy, r = RADIUS.cleanse) {
  const n = g[G.n];
  let worked = 0;
  disc(n, cx, cy, r, (c, d2) => {
    if (f.blight[c] === 0 || g[G.labour] < COST.cleanse) return;
    const amount = 70 - ((d2 * 30) / (r * r) | 0);
    f.blight[c] = Math.max(0, f.blight[c] - amount);
    g[G.labour] -= COST.cleanse; worked++;
  });
  return worked;
}

/** Most water a channel from (x, y) can carry: the wetness there, or 0 if it is too dry to start from. */
export function channelSource(f, g, x, y) {
  const n = g[G.n];
  let best = 0;
  disc(n, x, y, 2, (c) => { best = Math.max(best, f.wet[c]); });
  return best >= 120 ? best : 0;
}

/** Dig a channel from (x0, y0) to (x1, y1), carrying water from the start. Returns cells dug. */
export function channel(f, g, x0, y0, x1, y1) {
  const n = g[G.n];
  const src = channelSource(f, g, x0, y0);
  if (!src) return 0;
  const len = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  let dug = 0;
  for (let i = 0; i <= len; i++) {
    if (g[G.labour] < COST.channel) break;
    const x = x0 + (len ? Math.round(((x1 - x0) * i) / len) : 0);
    const y = y0 + (len ? Math.round(((y1 - y0) * i) / len) : 0);
    const w = Math.max(0, src - ((i * 3) >> 2) - 20); // loses a little along the way
    if (w <= 0) break;
    disc(n, x, y, 2, (c, d2) => {
      const v = w - d2 * 18;
      if (v > f.wet[c]) f.wet[c] = v;
    });
    g[G.labour] -= COST.channel; dug++;
  }
  return dug;
}

// ---- Whole-state helpers.

/** FNV-1a over every state field and the first globals: equal hashes, equal worlds. */
export function stateHash(f, g) {
  let h = 0x811c9dc5;
  const mix = (bytes) => {
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619);
  };
  for (const fd of FIELDS) if (fd.state) mix(new Uint8Array(f[fd.name].buffer, f[fd.name].byteOffset, f[fd.name].byteLength));
  mix(new Uint8Array(g.buffer, g.byteOffset, HASHED_GLOBALS * 4));
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Copy the state (fields marked state, the globals and the species table) from one engine to another. */
export function copyState(from, to) {
  for (const fd of FIELDS) if (fd.state) to.f[fd.name].set(from.f[fd.name]);
  to.g.set(from.g);
  to.p.set(from.p);
}

/** For a world that has not stepped yet: the moisture of a fair year (as a step
 *  works it out, without shade), and the headline numbers the engines keep in the
 *  globals. So year 0 shows, and plans, like any other. */
export function computeStats(f, g) {
  const n = g[G.n], nn = n * n, rain = 140;
  let living = 0, wood = 0, plants = 0, blightSum = 0;
  const mature = new Array(NSPECIES).fill(0);
  for (let c = 0; c < nn; c++) {
    const s = f.species[c];
    const wt = Math.min(255, f.wet[c] + ((rain * (48 + (f.soil[c] >> 1) + (f.cover[c] >> 2))) >> 8));
    f.water[c] = Math.max(0, wt - ((s ? (f.size[c] >> 5) : 0) + (f.cover[c] >> 4)));
    if (s) {
      plants++;
      if (f.size[c] >= 500) wood++;
      if (f.age[c] >= SPECIES[s].seedAge) mature[s]++;
    }
    if (f.cover[c] >= 64 || s) living++;
    blightSum += f.blight[c];
  }
  g[G.living] = living; g[G.wood] = wood; g[G.plants] = plants; g[G.blightSum] = blightSum;
  for (let s = 1; s < NSPECIES; s++) g[G.mature + s] = mature[s];
}

/** The headline numbers from the globals. */
export function summary(g) {
  const cells = g[G.n] * g[G.n];
  return {
    year: g[G.year],
    rain: g[G.rain],
    living: g[G.living] / cells,
    wood: g[G.wood] / cells,
    blight: g[G.blightSum] / cells,
    plants: g[G.plants],
    burned: g[G.burned],
    strikes: g[G.strikes],
    seeds: Array.from({ length: NSPECIES }, (_, s) => (s ? g[G.seeds + s] : 0)),
    mature: Array.from({ length: NSPECIES }, (_, s) => (s ? g[G.mature + s] : 0)),
    labour: g[G.labour],
  };
}

export const healed = (s) => s.living >= GOAL.living && s.wood >= GOAL.wood && s.blight <= GOAL.blight;

// ---- The Ents' own judgement: what they do in a year when left to plan for
// themselves (the demo, the benchmark, the tests). Deterministic: spots come
// from the hash of the year, so every engine gets the same plan.

/** How well species sp would take at cell c, 0 if not at all. */
export function suitability(f, sp, c) {
  const s = SPECIES[sp];
  const w = f.water[c], so = f.soil[c], bl = f.blight[c];
  if (f.species[c] || w * 4 < s.need * 3 || so < s.soilNeed || bl > s.blightTol - 8) return 0;
  return 1 + Math.min(w, s.need) / s.need + (s.blightTol - bl) / 255;
}

const PREFER = [0, 1, 2, 2.5, 3, 4]; // broom < birch < pine < alder < oak

/** Is there life (a plant, or good cover) within about 25 m of (x, y)? The edge of the living land. */
function nearLife(f, n, x, y) {
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, px = x + Math.round(6 * Math.cos(a)), py = y + Math.round(6 * Math.sin(a));
    if (px < 0 || py < 0 || px >= n || py >= n) continue;
    const c = py * n + px;
    if (f.species[c] || f.cover[c] >= 40) return true;
  }
  return false;
}

/** Spend the year's labour: sow where something will take, break slag beside the living.
 *  Returns the spots worked, [x, y, what] (what: a species index, or 0 for slag broken). */
export function entsPlan(f, g, tries = 400) {
  const n = g[G.n], year = g[G.year], seed = g[G.seed];
  const worked = [];
  for (let i = 0; i < tries && g[G.labour] >= COST.sow; i++) {
    const h = hash3(year, i, seed ^ 0x454e5453);
    const x = ((h & 0xffff) * n) >>> 16, y = (((h >>> 16) & 0xffff) * n) >>> 16;
    const c = y * n + x;
    let best = 0, bestScore = 0;
    for (let sp = 1; sp < NSPECIES; sp++) {
      if (g[G.seeds + sp] < 20) continue;
      const v = suitability(f, sp, c) * PREFER[sp];
      if (v > bestScore) { bestScore = v; best = sp; }
    }
    if (best) { if (sow(f, g, x, y, best)) worked.push([x, y, best]); }
    else if (f.blight[c] > 135 && g[G.labour] >= 150 && nearLife(f, n, x, y)) { if (cleanse(f, g, x, y)) worked.push([x, y, 0]); }
  }
  return worked;
}
