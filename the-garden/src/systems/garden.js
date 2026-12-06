// The garden's rules, on the saved state alone. Pure: no Three.js, no DOM.
//
// What is stored (see newState): game time; the wild plants she has dug up or
// taken seed from (by their stable index), and when; the weeds she has pulled at
// (by overgrowth index) and the roses she has pruned; how clear the pool is; her
// own plants (species, where, when planted and from what growth); her basket;
// what the herbal records; the gifts she has had. Everything else (what a plant
// looks like now, the garden's worth) is worked out from that.

import { SPECIES, SAPLING_CAP } from '../data/species.js';
import { growthAt, weedGrowth } from './growth.js';
import { BASKET, TIME } from '../config.js';
import { inNursery } from '../world/layout.js';

export const SAVE_VERSION = 1;
export const REGROW = 900;     // seconds before a wild plant dug up grows back
export const RESEED = 300;     // seconds before a wild plant has seed again
export const POOL_PULLS = 12;  // pulls of reed and duckweed to clear the pool
export const NURSERY_CAP = 0.3; // plants in the nursery bed grow no further than this (or what they came at)

export function newState() {
  return {
    version: SAVE_VERSION,
    t: 0,                 // game seconds
    saved: 0,             // wall-clock ms at the last save
    pos: null,            // { x, z, yaw }
    wild: {},             // i -> { dug?: t, seed?: t }
    weeds: {},            // overgrowth i -> pulls
    pruned: {},           // overgrowth i (old roses) -> t
    pool: 0,              // pulls taken from the pool
    plants: [],           // { n, id, x, z, rot, variant, t0, from }
    nextId: 1,
    basket: [],           // { id, what: 'plant' | 'seed', g, variant, n }
    herbal: {},           // id -> { seen?, gathered?, planted?, flowered? }
    gifts: [],            // gift ids received, in order
    letters: [],          // { gift, read }
    tutorial: 0,
  };
}

/** Bring an old or damaged save up to date; null if it cannot be used. */
export function migrate(s) {
  if (!s || typeof s !== 'object' || typeof s.version !== 'number') return null;
  if (s.version > SAVE_VERSION) return null;
  const base = newState();
  for (const k of Object.keys(base)) if (s[k] === undefined) s[k] = base[k];
  if (!Array.isArray(s.plants) || !Array.isArray(s.basket)) return null;
  s.plants = s.plants.filter((p) => SPECIES[p.id]);
  s.basket = s.basket.filter((b) => SPECIES[b.id]);
  s.version = SAVE_VERSION;
  return s;
}

/** Credit growth for time away (capped, at a reduced rate). Returns seconds credited. */
export function creditAway(s, nowMs) {
  if (!s.saved) return 0;
  const away = Math.max(0, (nowMs - s.saved) / 1000);
  const credit = Math.min(TIME.offlineCap, away * TIME.offlineRate);
  s.t += credit;
  return credit;
}

// ---- her plants

/**
 * Growth of one of her plants now. A tree grown in the garden stays young (the
 * library scales it); one in the nursery bed is held small (no smaller than it came).
 */
export function growthOf(s, p) {
  const g = growthAt(p.id, s.t - p.t0, p.from);
  return inNursery(p.x, p.z) ? Math.min(g, Math.max(p.from ?? 0, NURSERY_CAP)) : g;
}

export function plantAt(s, id, x, z, from, variant, rot) {
  const p = { n: s.nextId++, id, x, z, rot, variant, t0: s.t, from };
  s.plants.push(p);
  note(s, id, 'planted');
  return p;
}

export function removePlant(s, p) {
  const i = s.plants.indexOf(p);
  if (i >= 0) s.plants.splice(i, 1);
}

// ---- the wild

export function wildHidden(s, i) { const w = s.wild[i]; return !!(w && w.dug != null && s.t - w.dug < REGROW); }
export function wildHasSeed(s, i) { const w = s.wild[i]; return !(w && w.seed != null && s.t - w.seed < RESEED); }
export function digWild(s, i) { (s.wild[i] ??= {}).dug = s.t; }
export function seedWild(s, i) { (s.wild[i] ??= {}).seed = s.t; }
/** Let go of the record of wild plants long since grown back (keeps the save small). */
export function tidyWild(s) {
  for (const [i, w] of Object.entries(s.wild)) {
    if ((w.dug == null || s.t - w.dug > REGROW) && (w.seed == null || s.t - w.seed > RESEED)) delete s.wild[i];
  }
}

// ---- weeds and the old roses

export function weedLeft(s, w) {
  const sp = SPECIES[w.id];
  if (s.pruned[w.i] != null) return 0;
  return weedGrowth(s.weeds[w.i] ?? 0, sp.clear);
}
/** Pull at a weed once. Returns 'pulled' (some left), 'cleared', or 'pruned' (an old rose tamed). */
export function pullWeed(s, w) {
  const sp = SPECIES[w.id];
  const n = (s.weeds[w.i] ?? 0) + 1;
  s.weeds[w.i] = n;
  if (n >= sp.clear) {
    if (sp.prune) { s.pruned[w.i] = s.t; return 'pruned'; }
    return 'cleared';
  }
  return 'pulled';
}
export function poolClear(s) { return Math.min(1, s.pool / POOL_PULLS); }

// ---- the basket

export function basketCount(s, what) { return s.basket.filter((b) => b.what === what).length; }
export function basketRoom(s, what) { return basketCount(s, what) < (what === 'plant' ? BASKET.plants : BASKET.seeds); }
export function addToBasket(s, item) {
  if (!basketRoom(s, item.what)) return false;
  s.basket.push({ ...item, n: s.nextId++ });
  note(s, item.id, 'gathered');
  return true;
}
export function takeFromBasket(s, n) {
  const i = s.basket.findIndex((b) => b.n === n);
  return i >= 0 ? s.basket.splice(i, 1)[0] : null;
}

// ---- the herbal

export function note(s, id, what) { (s.herbal[id] ??= {})[what] = true; }

/** Mark flowers that have opened in her garden. Returns ids newly flowered. */
export function checkFlowered(s) {
  const out = [];
  for (const p of s.plants) {
    if (!p.survivor && growthOf(s, p) >= 0.85 && !s.herbal[p.id]?.flowered) { note(s, p.id, 'flowered'); out.push(p.id); }
  }
  return out;
}

// ---- how the garden has grown, for gifts

/**
 * The garden's worth: weeds cleared, the pool, her plants' growth, the number
 * of kinds she has grown, and those that have flowered.
 */
export function worth(s, weeds) {
  let w = 0;
  for (const o of weeds) if (weedLeft(s, o) === 0) w += 0.3;
  w += poolClear(s) * 6;
  const kinds = new Set();
  for (const p of s.plants) {
    if (p.survivor) continue; // what was there before her counts for nothing
    if (inNursery(p.x, p.z)) continue; // nor what is only waiting in the nursery
    const sp = SPECIES[p.id], g = growthOf(s, p);
    w += g * (sp.kind === 'tree' ? 1.5 : 1);
    if (g > 0.5) kinds.add(p.id);
  }
  w += kinds.size * 2;
  for (const id of Object.keys(s.herbal)) if (s.herbal[id].flowered) w += 1;
  return Math.round(w * 10) / 10;
}

export { SAPLING_CAP };
