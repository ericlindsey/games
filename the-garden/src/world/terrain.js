// The shape of the land: heightAt(x, z) is the one truth about the ground, used
// by the ground mesh, placement and walking alike. Pure.

import { fbm, noise2, smoothstep, lerp, clamp } from '../util/noise.js';
import { SEED } from '../config.js';
import { GARDEN, STREAM_IN, STREAM_OUT, HOLLOW, POOL, lineDist, pathDist } from './layout.js';

/** Distance outside the garden's rectangle (0 inside). */
function outside(x, z) {
  const dx = Math.max(0, Math.abs(x) - GARDEN.hx), dz = Math.max(0, Math.abs(z) - GARDEN.hz);
  return Math.hypot(dx, dz);
}

/** The land before any water has cut it. */
export function naturalHeight(x, z) {
  // east the hills rise; west the slope falls away, steepening; far off both level out
  let h;
  if (x > 120) h = 26.16 + 0.326 * 250 * (1 - Math.exp(-(x - 120) / 250));
  else if (x > 0) h = 0.11 * x + 0.0009 * x * x;
  else if (x > -120) h = 0.13 * x - 0.0012 * x * x;
  else h = -32.88 - 0.418 * 300 * (1 - Math.exp((x + 120) / 300));
  const d = outside(x, z);
  const far = smoothstep(4, 60, d);
  h += 2.2 * Math.sin(z * 0.032 + 1.3) * far;
  h += fbm(x * 0.012, z * 0.012, 4, SEED) * 7 * far;
  h += fbm(x * 0.05, z * 0.05, 3, SEED + 5) * 0.9 * smoothstep(2, 20, d);
  // the terrace: the garden is level; outside it the land returns to its slope,
  // steeply on the west (a bank under the balustrade), gently elsewhere
  const west = x < -GARDEN.hx ? smoothstep(-GARDEN.hx + 1, -GARDEN.hx - 1, x) * smoothstep(GARDEN.hz + 6, GARDEN.hz - 2, Math.abs(z)) : 0;
  const t = smoothstep(1.5, lerp(16, 6, west), d);
  // a little unevenness in the garden, none under the court's paving
  const court = Math.max(Math.abs(x) - 10, Math.abs(z) - 7);
  const level = noise2(x * 0.15, z * 0.15, SEED + 9) * 0.06 * smoothstep(0, 2, court);
  h = lerp(level, h, t);
  return h;
}

// ---- the beds of the streams: they only ever fall downstream
function bedProfile(pts, startY, depth, fixedStart) {
  const beds = [];
  let prev = startY;
  pts.forEach(([x, z], i) => {
    let b = naturalHeight(x, z) - depth;
    if (i === 0 && fixedStart) b = startY;
    if (i > 0) b = Math.min(b, prev - 0.03);
    beds.push(b); prev = b;
  });
  return beds;
}
// in: from the hills down to the spout; computed from the garden end upward, then checked downward
const IN_BEDS = (() => {
  const rev = STREAM_IN.slice().reverse();
  const up = [];
  let prev = -0.12;
  rev.forEach(([x, z], i) => {
    const b = i < 2 ? -0.12 - 0.02 * (1 - i) : Math.max(prev + 0.02, naturalHeight(x, z) - 0.55);
    up.push(b); prev = b;
  });
  return up.reverse();
})();
const OUT_BEDS = bedProfile(STREAM_OUT, POOL.water - 0.12, 0.45, true);

function bedAt(pts, beds, t) {
  // t is the fraction of the line's length; walk the segments
  let total = 0; const lens = [];
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); lens.push(l); total += l; }
  let at = t * total;
  for (let i = 0; i < lens.length; i++) {
    if (at <= lens[i] || i === lens.length - 1) return lerp(beds[i], beds[i + 1], clamp(at / lens[i], 0, 1));
    at -= lens[i];
  }
  return beds[beds.length - 1];
}

/** The hollow pool's water level. */
export const HOLLOW_LEVEL = (() => bedAt(STREAM_OUT, OUT_BEDS, lineDist(STREAM_OUT, HOLLOW.x, HOLLOW.z).t) + 0.25)();

/** The water surface over a stream at (x, z), and how far from its line. */
export function streamAt(x, z) {
  const a = lineDist(STREAM_IN, x, z), b = lineDist(STREAM_OUT, x, z);
  if (a.d < b.d) return { d: a.d, y: bedAt(STREAM_IN, IN_BEDS, a.t) + 0.14, t: a.t, which: 'in' };
  return { d: b.d, y: bedAt(STREAM_OUT, OUT_BEDS, b.t) + 0.14, t: b.t, which: 'out' };
}

/** Height of the ground at (x, z). */
export function heightAt(x, z) {
  let h = naturalHeight(x, z);
  // stream beds: a channel with soft banks (in the garden a narrow stone runnel)
  const s = streamAt(x, z);
  const inside = Math.abs(x) < GARDEN.hx + 0.5 && Math.abs(z) < GARDEN.hz + 0.5;
  const half = inside ? 0.35 : 0.9, bank = inside ? 0.2 : 3.2;
  if (s.d < half + bank) {
    const bed = s.y - 0.14 - (inside ? 0 : 0.1);
    const k = smoothstep(half + bank, half, s.d);
    if (bed < h) h = lerp(h, bed, k);
  }
  // the hollow pool
  const dh = Math.hypot(x - HOLLOW.x, z - HOLLOW.z);
  if (dh < HOLLOW.r + 4) {
    const bowl = HOLLOW_LEVEL - 1.1 * Math.max(0, 1 - (dh / HOLLOW.r) ** 2) - 0.05;
    const rim = HOLLOW_LEVEL + 0.25;
    const target = dh < HOLLOW.r ? bowl : lerp(rim, h, smoothstep(HOLLOW.r, HOLLOW.r + 4, dh));
    h = dh < HOLLOW.r ? Math.min(h, bowl) : Math.min(h, Math.max(target, Math.min(h, rim)));
  }
  return h;
}

/** Slope (rise over run) at (x, z). */
export function slopeAt(x, z) {
  const e = 0.5;
  const dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

/** Whether (x, z) is under water (streams, the hollow pool, the marble pool). */
export function waterDepth(x, z) {
  if (Math.abs(x - POOL.x) < POOL.hx && Math.abs(z - POOL.z) < POOL.hz) return POOL.water - POOL.floor;
  const dh = Math.hypot(x - HOLLOW.x, z - HOLLOW.z);
  if (dh < HOLLOW.r) return Math.max(0, HOLLOW_LEVEL - heightAt(x, z));
  const s = streamAt(x, z);
  if (s.d < 1.0) return Math.max(0, s.y - heightAt(x, z));
  return 0;
}

export { pathDist };
