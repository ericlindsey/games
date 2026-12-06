// WHERE THINGS ARE. Every fixed position in the world is defined here, once.
// Pure. 1 unit = 1 m; +X east, +Z south, Y up. The garden's pool is at the origin.
//
// The garden lies on a terrace on the western slopes of Emyn Arnen: hills rise
// to the east, the land falls away west toward the vale of the Anduin.

import { segDist } from '../util/noise.js';

/** The marble pool: a rectangle along X. Water surface and the coping's top, in y. */
export const POOL = { x: 0, z: 0, hx: 5, hz: 2.5, coping: 0.55, top: 0.18, water: -0.32, floor: -0.95 };

/** The marble court round the pool. */
export const COURT = { hx: 9.5, hz: 6.5 };

/** The garden: walled on three sides (N, E, S), open to the west over a broken balustrade. */
export const GARDEN = { hx: 17, hz: 14, wallT: 0.7 };

/**
 * Wall runs: [x0, z0, x1, z1, height]. Gaps are the gate (east), the south gap and breaches.
 * Heights are what is left standing (they vary along each run in ruins.js).
 */
export const WALLS = [
  // north wall, west to east, with a breach
  [-17, -14, -6.5, -14, 2.0], [-3.5, -14, 17, -14, 2.3],
  // east wall, north to south, the gate between
  [17, -14, 17, -2, 2.2], [17, 2, 17, 14, 1.8],
  // south wall, east to west, the south gap
  [17, 14, 4, 14, 1.6], [0.5, 14, -9, 14, 1.2],
  // the west balustrade: low, broken
  [-17, -14, -17, -5, 0.9], [-17, 5, -17, 14, 0.9],
];
/** Gaps: the east gate (posts stand either side) and the south gap, and the west steps. */
export const GATE = { x: 17, z: 0, half: 2 };
export const SOUTH_GAP = { x: 2.2, z: 14, half: 1.7 };
export const WEST_STEPS = { x: -17, z: 0, half: 5 };

/** The stream: comes down from the hills in the north-east, through the wall into the pool's east end. */
export const STREAM_IN = [
  [95, -95], [78, -76], [62, -62], [48, -50], [36, -36], [26, -24], [19, -16], [14.5, -12], [8, -3], [5.6, 0],
];
/** The overflow: from the pool's west end, over the terrace's edge, down to a hollow pool and on. */
export const STREAM_OUT = [
  [-5.6, 0], [-12, 0.8], [-17.5, 1.2], [-24, 3], [-34, 5.5], [-46, 7.5], [-55, 9],
  [-64, 12], [-76, 17], [-92, 24], [-112, 30], [-140, 38],
];
/** The hollow pool where the falling stream halts. */
export const HOLLOW = { x: -55, z: 9, r: 6.5 };

/** The old path: in at the east gate from the hills, and out of the south gap along the cypress avenue. */
export const PATHS = [
  [[17, 0], [26, 1], [38, -2], [52, -6], [70, -8], [95, -14]],
  [[2.2, 14], [2.5, 24], [3, 40], [3.5, 58], [4, 80]],
];
/** The avenue: two rows of old cypresses either side of the south path. */
export const AVENUE = { x: 3, z0: 22, z1: 78, half: 4.2, step: 7 };

/** Great trees placed by hand, as landmarks. [species, x, z, scale] */
export const LANDMARKS = [
  ['cedar', -30, -26, 1.1],
  ['oldOlive', 11.5, 9.5, 1.0],
  ['pine', -26, 22, 1.0],
  ['cypress', 21, -4.5, 0.95],
  ['cypress', 21, 4.5, 1.0],
  ['ilex', 30, 24, 1.0],
  ['fir', -18, -40, 1.05],
];

/** Where she wakes on a new day: just inside the gate, looking west over the pool. */
export const START = { x: 10.5, z: 1.2, yaw: -Math.PI / 2 };

/**
 * The nursery: a small bed of turned earth just outside the gate, south of the
 * path, where plants she is not ready to place can wait. They stay small there.
 */
export const NURSERY = { x: 20.3, z: 8.2, hx: 1.8, hz: 1.3 };
export function inNursery(x, z, margin = 0) {
  return Math.abs(x - NURSERY.x) < NURSERY.hx - margin && Math.abs(z - NURSERY.z) < NURSERY.hz - margin;
}

/** The edge of what she can walk: an ellipse round the garden, a little longer east-west. */
export const BOUNDS = { rx: 125, rz: 115, cx: -5, cz: 0 };

/** Whether a point is inside the garden's walls. */
export function inGarden(x, z, margin = 0) {
  return Math.abs(x) < GARDEN.hx - margin && Math.abs(z) < GARDEN.hz - margin;
}
/** Whether a point is on the marble court (or in the pool). */
export function onCourt(x, z, margin = 0) {
  return Math.abs(x - POOL.x) < COURT.hx + margin && Math.abs(z - POOL.z) < COURT.hz + margin;
}
export function inPool(x, z, margin = 0) {
  return Math.abs(x - POOL.x) < POOL.hx + margin && Math.abs(z - POOL.z) < POOL.hz + margin;
}

/** Distance to a polyline, with how far along it (0..1 overall). */
export function lineDist(pts, x, z) {
  let best = 1e9, along = 0, total = 0, at = 0;
  const lens = [];
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); lens.push(l); total += l; }
  for (let i = 0; i < pts.length - 1; i++) {
    const r = segDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (r.d < best) { best = r.d; along = at + r.t * lens[i]; }
    at += lens[i];
  }
  return { d: best, t: total ? along / total : 0 };
}

export function pathDist(x, z) {
  let d = 1e9;
  for (const p of PATHS) d = Math.min(d, lineDist(p, x, z).d);
  return d;
}

/** Distance to running water (either stream), or the hollow pool's edge. */
export function waterDist(x, z) {
  let d = Math.min(lineDist(STREAM_IN, x, z).d, lineDist(STREAM_OUT, x, z).d);
  d = Math.min(d, Math.hypot(x - HOLLOW.x, z - HOLLOW.z) - HOLLOW.r);
  return d;
}

/** Inside the walkable land? */
export function inBounds(x, z, margin = 0) {
  const ex = (x - BOUNDS.cx) / (BOUNDS.rx - margin), ez = (z - BOUNDS.cz) / (BOUNDS.rz - margin);
  return ex * ex + ez * ez < 1;
}
