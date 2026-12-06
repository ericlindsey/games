// What grows where outside the garden, and the overgrowth inside it. Every
// plant is placed from the seed and its position, so the land is the same on
// every device and a saved game need only name a plant by its index. Pure.

import { rng, hash2, fbm, smoothstep, clamp } from '../util/noise.js';
import { SEED } from '../config.js';
import { SPECIES } from '../data/species.js';

const STAGES_YOUNG = [0.06, 0.2]; // the first two growth stages (systems/growth.js STAGES)
import { heightAt, slopeAt, waterDepth } from './terrain.js';
import {
  GARDEN, POOL, COURT, AVENUE, LANDMARKS, PATHS, HOLLOW, BOUNDS, GATE, SOUTH_GAP, WEST_STEPS,
  inGarden, onCourt, pathDist, waterDist, inBounds, lineDist, STREAM_IN,
} from './layout.js';

// ---------------------------------------------------------------- outcrops

/** Rocky outcrops: [x, z, radius]. Mostly up the eastern slope and round the hollow. */
export const OUTCROPS = (() => {
  const r = rng(SEED + 31), out = [];
  const fixed = [[-60, 2, 4], [-49, 15, 3], [-61, 15, 3.5], [36, -18, 4], [44, 16, 5], [58, -30, 5], [30, 40, 3.5], [-38, -8, 3], [70, 12, 6]];
  out.push(...fixed);
  for (let i = 0; i < 26; i++) {
    const x = -100 + r() * 210, z = -105 + r() * 210, rad = 2 + r() * 4;
    if (!inBounds(x, z, 6)) continue;
    if (Math.max(Math.abs(x) - GARDEN.hx, Math.abs(z) - GARDEN.hz) < 10) continue;
    if (pathDist(x, z) < rad + 3 || waterDist(x, z) < rad + 2) continue;
    if (x < -30 && r() < 0.6) continue; // the meadows west are mostly open
    out.push([x, z, rad]);
  }
  return out;
})();

/** The nearest outcrop's edge distance (negative inside). */
export function outcropDist(x, z) {
  let d = 1e9;
  for (const [ox, oz, or] of OUTCROPS) d = Math.min(d, Math.hypot(x - ox, z - oz) - or);
  return d;
}

// ---------------------------------------------------------------- kinds of country

/**
 * Habitat weights at (x, z): how much it is wood, filbert brake, thicket,
 * sunny slope, meadow (glade), stones, water. Each 0..1.
 */
export function habitat(x, z) {
  const n1 = fbm(x * 0.022, z * 0.022, 3, SEED + 40), n2 = fbm(x * 0.05, z * 0.05, 2, SEED + 41);
  const north = smoothstep(-22, -48, z), south = smoothstep(18, 34, z), east = smoothstep(24, 44, x), west = smoothstep(-22, -40, x);
  const avenue = Math.abs(x - AVENUE.x) < AVENUE.half + 2 && z > AVENUE.z0 - 4 && z < AVENUE.z1 + 6;
  let wood = clamp(north * (0.75 + 0.5 * n1) + clamp(n1 - 0.25, 0, 1) * 1.2 * (1 - west * 0.6), 0, 1);
  // glades: openings in the wood
  const glade = clamp((0.05 - n2) * 4, 0, 1) * wood;
  wood *= 1 - glade;
  const brake = clamp(south * (0.6 + 0.6 * n2) * (avenue ? 0.1 : 1) * (1 - wood * 0.7), 0, 1);
  const thicket = clamp(east * (0.5 + 0.7 * n1) * (1 - wood * 0.5), 0, 1);
  const stones = clamp(1 - outcropDist(x, z) / 3, 0, 1);
  const water = clamp(1 - waterDist(x, z) / 5, 0, 1);
  const meadow = clamp(Math.max(west * (1 - wood), glade, 0.2) * (1 - brake * 0.7) * (1 - thicket * 0.7) - stones * 0.5, 0, 1);
  const slope = clamp((smoothstep(0.15, 0.5, slopeAt(x, z)) * 0.7 + (z > 0 && x < -18 ? 0.4 : 0) + (east ? 0.3 : 0)) * (1 - wood), 0, 1);
  return { wood, brake, thicket, slope, meadow, glade: Math.max(glade, meadow * 0.5), stones, water };
}

/** How dense the canopy is at a point (for the ground's litter and shade). */
export function canopy(x, z) {
  const h = habitat(x, z);
  return clamp(h.wood + h.brake * 0.6 + h.thicket * 0.3, 0, 1);
}

// ---------------------------------------------------------------- placing

const TREE_MIX = {
  wood: [['fir', 4], ['cedar', 1.4], ['larch', 1.6], ['cypress', 1], ['ilex', 1.6]],
  brake: [['larch', 1], ['ilex', 0.6], ['cypress', 0.3]],
  thicket: [['ilex', 1.2], ['pine', 1], ['cypress', 0.5]],
  meadow: [['pine', 1], ['cypress', 0.6], ['cedar', 0.3], ['ilex', 0.3]],
};
const SHRUB_MIX = {
  wood: [['filbert', 0.4], ['bay', 0.6], ['juniper', 0.2], ['fern', 2.5]],
  brake: [['filbert', 4], ['wildRose', 0.6], ['bay', 0.4]],
  thicket: [['olive', 1.5], ['terebinth', 1.5], ['bay', 1.2], ['myrtle', 1.6], ['juniper', 1], ['broom', 0.8], ['tamarisk', 0.4]],
  slope: [['rosemary', 1], ['broom', 0.8], ['juniper', 0.6], ['myrtle', 0.6], ['olive', 0.5]],
  meadow: [['broom', 0.4], ['wildRose', 0.3], ['olive', 0.2]],
  water: [['tamarisk', 1.2], ['fern', 1]],
  stones: [['juniper', 1], ['rosemary', 0.6]],
};

/** Every wild species, by home, with its weight there. */
function herbMix() {
  const mix = {};
  for (const [id, sp] of Object.entries(SPECIES)) {
    if (sp.kind === 'tree' || sp.kind === 'shrub' || sp.kind === 'weed' || sp.gift || !sp.home.length) continue;
    if (id === 'rosemary') continue;
    for (const h of sp.home) (mix[h] ??= []).push([id, sp.kind === 'fern' ? 0.8 : 1]);
  }
  return mix;
}
const HERB_MIX = herbMix();

function pick(list, u) {
  let tot = 0;
  for (const [, w] of list) tot += w;
  let a = u * tot;
  for (const [id, w] of list) { a -= w; if (a <= 0) return id; }
  return list[list.length - 1][0];
}

/** Choose a habitat from weights, by a uniform u. */
function chooseHome(h, keys, u) {
  let tot = 0;
  for (const k of keys) tot += h[k];
  if (tot <= 0) return null;
  let a = u * tot;
  for (const k of keys) { a -= h[k]; if (a <= 0) return k; }
  return keys[keys.length - 1];
}

/** Ground that cannot hold a plant: water, paths, the garden's walls and court. */
function blocked(x, z, pathClear = 1.6) {
  if (!inBounds(x, z, 2)) return true;
  if (waterDepth(x, z) > 0.05 || waterDist(x, z) < 0.8) return true;
  if (pathDist(x, z) < pathClear) return true;
  if (Math.max(Math.abs(x) - GARDEN.hx, Math.abs(z) - GARDEN.hz) < 1.5) return true; // the garden and its walls
  if (outcropDist(x, z) < -0.5) return true;
  return false;
}

const variantOf = (x, z, k) => Math.floor(hash2(Math.round(x * 10), Math.round(z * 10), SEED + k) * 4);

let _wild = null;
/**
 * All the wild plants: { trees, shrubs, herbs }, each a list of
 * { i, id, x, y, z, rot, scale, variant, stage }. `i` is a stable index over all.
 */
export function wildPlants() {
  if (_wild) return _wild;
  const trees = [], shrubs = [], herbs = [];
  const r = rng(SEED + 7);
  // landmarks and the avenue first
  for (const [id, x, z, s] of LANDMARKS) trees.push({ id, x, z, scale: s, landmark: true });
  for (let z = AVENUE.z0; z <= AVENUE.z1; z += AVENUE.step) {
    for (const side of [-1, 1]) {
      if (hash2(z, side, SEED + 3) < 0.15) continue; // a few have fallen
      trees.push({ id: 'cypress', x: AVENUE.x + side * AVENUE.half + (r() - 0.5) * 0.6, z: z + (r() - 0.5) * 0.8, scale: 0.85 + r() * 0.25 });
    }
  }
  const nearTree = (x, z, d) => trees.some((t) => Math.abs(t.x - x) < d && Math.abs(t.z - z) < d && Math.hypot(t.x - x, t.z - z) < d);
  // trees on a jittered grid
  for (let gx = -130; gx <= 130; gx += 8) for (let gz = -120; gz <= 120; gz += 8) {
    const x = gx + (r() - 0.5) * 7, z = gz + (r() - 0.5) * 7, u = r(), v = r(), s = r();
    if (blocked(x, z, 4) || Math.max(Math.abs(x) - GARDEN.hx, Math.abs(z) - GARDEN.hz) < 7) continue;
    if (Math.abs(x - AVENUE.x) < AVENUE.half + 3 && z > AVENUE.z0 - 6 && z < AVENUE.z1 + 4) continue;
    if (outcropDist(x, z) < 1.5) continue;
    const h = habitat(x, z);
    const p = h.wood * 0.85 + h.brake * 0.2 + h.thicket * 0.22 + h.meadow * 0.05;
    if (u > p) continue;
    const home = chooseHome(h, ['wood', 'brake', 'thicket', 'meadow'], v);
    if (!home) continue;
    const id = pick(TREE_MIX[home], s);
    const gap = SPECIES[id].size[1] * 0.42;
    if (nearTree(x, z, gap)) continue;
    trees.push({ id, x, z, scale: 0.7 + r() * 0.4 });
  }
  // shrubs and ferns
  for (let gx = -130; gx <= 130; gx += 3.4) for (let gz = -120; gz <= 120; gz += 3.4) {
    const x = gx + (r() - 0.5) * 3, z = gz + (r() - 0.5) * 3, u = r(), v = r(), s = r();
    if (blocked(x, z, 1.8)) continue;
    const h = habitat(x, z);
    const p = h.wood * 0.25 + h.brake * 0.6 + h.thicket * 0.6 + h.slope * 0.25 + h.meadow * 0.04 + h.water * 0.3 + h.stones * 0.2;
    if (u > p) continue;
    const home = chooseHome(h, ['wood', 'brake', 'thicket', 'slope', 'meadow', 'water', 'stones'], v);
    if (!home || !SHRUB_MIX[home]) continue;
    const id = pick(SHRUB_MIX[home], s);
    if (nearTree(x, z, 1.2)) continue;
    shrubs.push({ id, x, z, scale: 0.75 + r() * 0.4 });
  }
  // herbs and flowers, in drifts: a species tends to repeat near itself
  for (let gx = -128; gx <= 128; gx += 2.0) for (let gz = -118; gz <= 118; gz += 2.0) {
    const x = gx + (r() - 0.5) * 1.9, z = gz + (r() - 0.5) * 1.9, u = r(), s = r();
    if (blocked(x, z, 1.0)) continue;
    const h = habitat(x, z);
    const p = 0.12 + h.meadow * 0.25 + h.brake * 0.3 + h.stones * 0.5 + h.water * 0.35 + h.slope * 0.25 + h.wood * 0.08;
    if (u > p) continue;
    // drifts: the choice of home and species follows smooth noise, so like grows by like
    const dv = (fbm(x * 0.09, z * 0.09, 2, SEED + 60) + 1) / 2, ds = (fbm(x * 0.13, z * 0.13, 2, SEED + 61) + 1) / 2;
    const home = chooseHome(h, ['wood', 'brake', 'thicket', 'slope', 'meadow', 'glade', 'stones', 'water'], clamp(dv * 0.7 + r() * 0.3, 0, 0.999));
    const list = home && HERB_MIX[home];
    if (!list) continue;
    const id = pick(list, clamp(ds * 0.75 + s * 0.25, 0, 0.999));
    herbs.push({ id, x, z, scale: 0.8 + r() * 0.35 });
  }
  let i = 0;
  for (const list of [trees, shrubs, herbs]) for (const p of list) {
    p.i = i++;
    p.y = heightAt(p.x, p.z);
    p.rot = list === trees ? 0 : hash2(Math.round(p.x * 7), Math.round(p.z * 7), SEED + 2) * Math.PI * 2;
    p.variant = variantOf(p.x, p.z, 1);
    p.stage = list === herbs && hash2(Math.round(p.x * 5), Math.round(p.z * 5), SEED + 4) < 0.2 ? 4 : 5;
  }
  const young = seedlings(trees, shrubs);
  _wild = { trees, shrubs, herbs, young, all: [...trees, ...shrubs, ...herbs, ...young] };
  return _wild;
}

/** Index of the first seedling: after every other wild plant, so theirs never move. */
export const YOUNG_BASE = 100000;

/**
 * Young plants self-sown round their parents, just beyond the spread of the
 * crown: the way to take a shrub or a tree home, since the grown ones are far
 * too big to lift. Knee-high or less. Placed after (and apart from) everything
 * else, with their own random stream and indices from YOUNG_BASE, so adding them
 * moved no other plant. [{ i, id, x, y, z, rot, variant, stage, want (height, m), young, garden }]
 */
function seedlings(trees, shrubs) {
  const out = [], r = rng(SEED + 909);
  const parents = [];
  for (const t of trees) {
    if (t.id === 'oldOlive') parents.push([t, 'olive', 0.7]);
    else if (SPECIES[t.id].take.includes('seed')) parents.push([t, t.id, 0.6]);
  }
  for (const s of shrubs) if (SPECIES[s.id].kind === 'shrub' && SPECIES[s.id].take.includes('plant')) parents.push([s, s.id, 0.5]);
  for (const [p, id, chance] of parents) {
    const sp = SPECIES[id], tree = sp.kind === 'tree';
    let n = r() < chance ? 1 : 0;
    if (n && r() < 0.3) n = 2;
    const spread = SPECIES[p.id].size[1] * (p.scale ?? 1) * 0.5;
    for (let k = 0; k < n; k++) {
      const a = r() * Math.PI * 2, d = spread + 0.3 + r() * 1.4;
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, want = 0.22 + r() * 0.38;
      if (blocked(x, z, 1.0) || outcropDist(x, z) < 0.8) continue;
      // trees are drawn as a sapling is in the garden (a garden tree's first stage);
      // shrubs at their first or second stage; main scales each to `want` metres
      const stage = tree ? 0 : sp.size[0] * STAGES_YOUNG[1] <= 0.75 ? 1 : 0;
      out.push({ i: YOUNG_BASE + out.length, id, x, z, y: heightAt(x, z), rot: r() * Math.PI * 2, variant: Math.floor(r() * 4), stage, want, young: true, garden: tree });
    }
  }
  return out;
}

/**
 * Trees beyond the walkable land, for the backdrop: [{ id, x, y, z, scale, variant }].
 * Thick woods on the hills east and north, scattered groves west and down the slope.
 */
export function farTrees() {
  const out = [], r = rng(SEED + 70);
  for (let gx = -420; gx <= 420; gx += 9) for (let gz = -420; gz <= 420; gz += 9) {
    const x = gx + (r() - 0.5) * 8, z = gz + (r() - 0.5) * 8, u = r(), s = r();
    if (inBounds(x, z, -6)) continue;
    const n = fbm(x * 0.008, z * 0.008, 3, SEED + 71);
    const dense = x > 60 ? 0.75 : z < -60 ? 0.65 : x < -150 ? 0.18 : 0.35;
    if (u > dense * (0.55 + n)) continue;
    const id = x > 50 ? (s < 0.5 ? 'fir' : s < 0.7 ? 'cedar' : s < 0.85 ? 'ilex' : 'larch') : x < -100 ? (s < 0.4 ? 'cypress' : s < 0.7 ? 'pine' : 'ilex') : (s < 0.35 ? 'fir' : s < 0.55 ? 'cypress' : s < 0.75 ? 'ilex' : s < 0.88 ? 'cedar' : 'pine');
    out.push({ id, x, y: heightAt(x, z), z, scale: 0.75 + r() * 0.4, variant: Math.floor(r() * 4) });
  }
  return out;
}

// ---------------------------------------------------------------- the garden as she finds it

/**
 * The overgrowth: weeds, an old rose run wild, ivy over the court, self-sown elder,
 * and a few good plants that survived. [{ i, id, x, z, rot, variant }]. Indices are
 * stable (the save records what has been cleared by them).
 */
export function overgrowth() {
  const r = rng(SEED + 90), out = [];
  const put = (id, x, z) => out.push({ i: out.length, id, x, z, rot: r() * Math.PI * 2, variant: Math.floor(r() * 4), scale: 0.95 + r() * 0.35 });
  // brambles in the corners and along the walls
  for (const [x, z] of [[-13, -10], [13.5, -11], [-12, 10.5], [6, -11.5], [-4, 11.8], [15, 11], [-15, -1.5]]) put('bramble', x + (r() - 0.5), z + (r() - 0.5));
  // the old roses against the north wall
  put('oldRose', -9, -12.4); put('oldRose', 9.5, -12.6);
  // elder pushing up the paving
  put('elder', 7.8, -5.2); put('elder', -8.5, 5.6);
  // ivy over the court and the beds
  for (const [x, z] of [[-6.5, -5.2], [4, 5.4], [-2, -5.8], [8.5, 1.5], [-12, -6], [12, 6], [-10, 12], [0, -11]]) put('ivy', x, z);
  // nettles, docks, thistles and rank grass in drifts through the beds
  const weeds = ['nettle', 'nettle', 'dock', 'thistle', 'rankGrass', 'rankGrass', 'rankGrass'];
  for (let i = 0; i < 320; i++) {
    const x = (r() * 2 - 1) * (GARDEN.hx - 1.2), z = (r() * 2 - 1) * (GARDEN.hz - 1.2);
    if (onCourt(x, z, -1.5) && r() < 0.7) continue; // fewer on the paving
    if (inPool(x, z)) continue;
    if (Math.abs(z) < 1.4 && x > 10) continue; // the way in from the gate stays passable
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 0.8)) continue;
    put(weeds[Math.floor(r() * weeds.length)], x, z);
  }
  return out;
}

function inPool(x, z) { return Math.abs(x - POOL.x) < POOL.hx + 0.6 && Math.abs(z - POOL.z) < POOL.hz + 0.6; }

/** Plants that survived in the garden and are hers from the start (not weeds): [id, x, z, growth]. */
export const SURVIVORS = [
  ['flag', -4.2, 2.1, 1], ['flag', 3.5, -2.2, 1], // yellow flag growing in the pool's corners
  ['bay', -14.6, 11.6, 1],
  ['lavender', 6.5, 12.2, 1],
];
