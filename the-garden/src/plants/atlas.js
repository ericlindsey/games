// The foliage atlas: every leaf, petal, needle spray and flower part drawn in code
// on a canvas at load, one square cell each, and the bark textures (a texture
// array, so each bark tiles on its own). Nothing is downloaded.
//
// Leaves are painted near-white with their veins, grain and edges; the plant's
// vertex colours give the hue, so one leaf shape serves many species.
// Every cell is painted with its midrib (or long axis) running from the bottom
// edge (base, v = 0) to the top (tip, v = 1), filling the cell's width at its
// widest: the geometry sets the real proportions.

import * as THREE from 'three';
import { rng } from '../util/noise.js';

export const GRID = 8; // cells per side

/** Cell names, in atlas order. */
const NAMES = [
  'ovate', 'elliptic', 'lanceolate', 'linear', 'obovate', 'heart', 'round', 'serrate',
  'ivy', 'palmate', 'pinnate', 'fern', 'grass', 'sage', 'nettle', 'bramble',
  'rose', 'myrtle', 'olive', 'bay', 'cl_broad', 'cl_olive', 'cl_hazel', 'cl_bay',
  'fir', 'cypress', 'cedar', 'pine', 'larch', 'juniper', 'tamarisk', 'thyme',
  'rosemary', 'parsley', 'sedum', 'saxifrage', 'p_round', 'p_point', 'p_notch', 'p_ray',
  'p_lily', 'p_rose', 'p_tepal', 'p_poppy', 'p_iris', 'disc', 'stamens', 'floret',
  'umbel', 'spike', 'catkin', 'stem', 'grass_head', 'dock', 'thistle', 'cyclamen',
  'moss', 'p_lip', 'cl_terebinth', 'cl_oak', 'violet', 'fern_young', 'p_star', 'reed',
];
export const CELL = Object.fromEntries(NAMES.map((n, i) => [n, i]));

/** UV rectangle of a cell: [u0, v0, u1, v1] (v up, base at v0). */
export function cellUV(name) {
  const i = typeof name === 'number' ? name : CELL[name];
  if (i === undefined) throw new Error('no atlas cell ' + name);
  const cx = i % GRID, cy = Math.floor(i / GRID);
  const pad = 1 / (GRID * 64); // keep off the neighbouring cell when mipmapped
  const u0 = cx / GRID + pad, u1 = (cx + 1) / GRID - pad;
  // canvas row 0 is the top of the image; with flipY off, v = 0 is canvas row 0,
  // so a cell painted base-down has its base at the larger v
  const v0 = (cy + 1) / GRID - pad, v1 = cy / GRID + pad;
  return [u0, v0, u1, v1];
}

// ---------------------------------------------------------------- painting helpers

const TAU = Math.PI * 2;

/** Leaf width profiles: half-width (0..1) at t from base (0) to tip (1). */
const PROFILE = {
  ovate: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.85),
  elliptic: (t) => Math.pow(Math.sin(Math.PI * t), 0.75),
  lanceolate: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 1.1),
  linear: (t) => Math.min(1, t * 12, Math.pow(1 - t, 0.6) * 1.6),
  obovate: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 1.45)), 0.7),
  round: (t) => Math.pow(Math.sin(Math.PI * t), 0.55),
  petalRound: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 1.25)), 0.6) * (0.35 + 0.65 * Math.min(1, t * 2.5)),
  petalPoint: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.9),
  ray: (t) => Math.min(1, t * 6) * Math.pow(1 - t, 0.25),
};

function tooth(s) { // a saw tooth, 0 in the notch, 1 at the point
  return s < 0.7 ? s / 0.7 : (1 - s) / 0.3;
}

/**
 * Paint one leaf (or petal). Base at (x, y), pointing at `ang` (0 = up),
 * `len` long and `w` wide at its widest (pixels).
 */
function leaf(ctx, r, x, y, len, w, ang, o = {}) {
  const prof = typeof o.profile === 'function' ? o.profile : PROFILE[o.profile ?? 'ovate'];
  const serr = o.serr ?? 0, serrD = o.serrD ?? 0.12, steps = 64, pet = o.petiole ?? 0;
  const tint = o.fill ?? [228, 234, 214];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  const L = len * (1 - pet), y0 = -len * pet; // petiole runs from 0 up to y0
  const half = (t) => {
    let h = prof(t) * w / 2;
    if (serr) h *= 1 - serrD * (1 - tooth((t * serr) % 1)) * Math.min(1, t * 4) * Math.min(1, (1 - t) * 6);
    if (o.wave) h *= 1 + o.wave * Math.sin(t * o.waveN * TAU);
    return Math.max(0, h);
  };
  const bend = o.bend ?? 0; // midrib curving sideways
  const mid = (t) => bend * Math.sin(t * Math.PI) * len * 0.12;
  ctx.beginPath();
  ctx.moveTo(mid(0), y0);
  for (let i = 0; i <= steps; i++) { const t = i / steps; ctx.lineTo(mid(t) + half(t), y0 - t * L); }
  for (let i = steps; i >= 0; i--) { const t = i / steps; ctx.lineTo(mid(t) - half(t) * (o.asym ?? 1), y0 - t * L); }
  ctx.closePath();
  const g = ctx.createLinearGradient(0, y0, 0, y0 - L);
  const [cr, cg, cb] = tint, base = o.baseShade ?? 0.88, tip = o.tipShade ?? 1.0;
  g.addColorStop(0, `rgb(${cr * base | 0},${cg * base | 0},${cb * base | 0})`);
  g.addColorStop(1, `rgb(${Math.min(255, cr * tip) | 0},${Math.min(255, cg * tip) | 0},${Math.min(255, cb * tip) | 0})`);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // grain: a light mottle
  const grain = o.grain ?? 0.06, dots = Math.round(len * w / 30);
  for (let i = 0; i < dots; i++) {
    const v = r() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v * 0.9 | 0},${grain * r()})`;
    const s = 0.6 + r() * Math.max(1, w / 40);
    ctx.fillRect((r() - 0.5) * w, y0 - r() * L, s, s);
  }
  if (o.blotch) { // a dark mark at the base (poppy)
    const bg = ctx.createRadialGradient(0, y0, 0, 0, y0, L * o.blotch);
    bg.addColorStop(0, 'rgba(20,12,16,0.95)'); bg.addColorStop(0.75, 'rgba(20,12,16,0.85)'); bg.addColorStop(1, 'rgba(20,12,16,0)');
    ctx.fillStyle = bg; ctx.fillRect(-w, y0 - L, w * 2, L * 2);
  }
  if (o.spots) { // freckles near the throat (lily)
    for (let i = 0; i < o.spots; i++) {
      const t = 0.08 + r() * 0.45, s = (r() - 0.5) * 1.4 * half(t);
      ctx.fillStyle = `rgba(90,30,40,${0.5 + r() * 0.4})`;
      ctx.beginPath(); ctx.arc(mid(t) + s, y0 - t * L, 1 + r() * w * 0.025, 0, TAU); ctx.fill();
    }
  }
  // veins
  const veins = o.veins ?? 7, vw = Math.max(1, w * (o.veinW ?? 0.03));
  if (o.midrib !== false) {
    ctx.strokeStyle = `rgba(255,255,236,${o.midribA ?? 0.45})`;
    ctx.lineWidth = vw * 1.4;
    ctx.beginPath(); ctx.moveTo(mid(0), y0);
    for (let i = 1; i <= 16; i++) { const t = i / 16 * 0.97; ctx.lineTo(mid(t), y0 - t * L); }
    ctx.stroke();
  }
  if (o.radial) { // petals: fine lines fanning from the base
    ctx.lineWidth = Math.max(0.6, vw * 0.5);
    for (let i = 0; i < o.radial; i++) {
      const f = (i + 0.5) / o.radial * 2 - 1;
      ctx.strokeStyle = `rgba(${o.radialDark ? '120,90,110' : '255,255,245'},${0.16 + r() * 0.14})`;
      ctx.beginPath(); ctx.moveTo(mid(0), y0);
      for (let k = 1; k <= 10; k++) { const t = k / 10 * 0.95; ctx.lineTo(mid(t) + f * half(t) * 0.92, y0 - t * L); }
      ctx.stroke();
    }
  } else if (veins) {
    ctx.strokeStyle = `rgba(255,255,230,${o.veinA ?? 0.28})`;
    ctx.lineWidth = vw * 0.7;
    const va = o.veinAng ?? 0.9;
    for (let i = 0; i < veins; i++) {
      const t = 0.08 + 0.82 * (i + 0.5) / veins;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(mid(t), y0 - t * L);
        const ex = half(Math.min(1, t + 0.12)) * 0.92 * side, ey = y0 - Math.min(1, t + va * 0.18) * L;
        ctx.quadraticCurveTo(mid(t) + ex * 0.5, y0 - (t + va * 0.05) * L, mid(t) + ex, ey);
        ctx.stroke();
      }
    }
  }
  if (o.rugose) { // the pebbled surface of a sage leaf
    for (let i = 0; i < len * w / 60; i++) {
      const t = r(), s = (r() - 0.5) * 2 * half(t);
      ctx.fillStyle = `rgba(70,80,60,${0.08 + r() * 0.1})`;
      ctx.beginPath(); ctx.arc(mid(t) + s, y0 - t * L, 1 + r() * w * 0.03, 0, TAU); ctx.fill();
    }
  }
  if (o.marble) { // a pale pattern through the middle (cyclamen)
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = w * 0.08;
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) { const t = 0.15 + i / 24 * 0.7; const s = Math.sin(t * 14) * 0.25 + 0.55; ctx.lineTo(mid(t) + half(t) * s, y0 - t * L); }
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) { const t = 0.15 + i / 24 * 0.7; const s = Math.sin(t * 14) * 0.25 + 0.55; ctx.lineTo(mid(t) - half(t) * s, y0 - t * L); }
    ctx.stroke();
  }
  ctx.restore();
  // edge: a little darker
  ctx.strokeStyle = `rgba(40,50,30,${o.edgeA ?? 0.3})`;
  ctx.lineWidth = Math.max(1, w * 0.012);
  ctx.stroke();
  if (pet > 0) {
    ctx.strokeStyle = `rgb(${tint[0] * 0.8 | 0},${tint[1] * 0.85 | 0},${tint[2] * 0.7 | 0})`;
    ctx.lineWidth = Math.max(1.5, w * 0.04);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(mid(0), y0); ctx.stroke();
  }
  ctx.restore();
}

/** A stem or twig: a tapered stroke from (x0, y0) to (x1, y1), with a gentle curve. */
function twig(ctx, x0, y0, x1, y1, w0, w1, col = 'rgb(150,140,110)', curve = 0) {
  const n = 12, mx = (x0 + x1) / 2 + (y1 - y0) * curve, my = (y0 + y1) / 2 - (x1 - x0) * curve;
  ctx.fillStyle = col;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
    const x = a * x0 + b * mx + c * x1, y = a * y0 + b * my + c * y1;
    ctx.beginPath(); ctx.arc(x, y, (w0 + (w1 - w0) * t) / 2, 0, TAU); ctx.fill();
  }
}

/** Points along a quadratic curve, for laying things on a twig. */
function along(x0, y0, x1, y1, curve, t) {
  const mx = (x0 + x1) / 2 + (y1 - y0) * curve, my = (y0 + y1) / 2 - (x1 - x0) * curve;
  const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
  const x = a * x0 + b * mx + c * x1, y = a * y0 + b * my + c * y1;
  const dx = 2 * (1 - t) * (mx - x0) + 2 * t * (x1 - mx), dy = 2 * (1 - t) * (my - y0) + 2 * t * (y1 - my);
  return { x, y, ang: Math.atan2(dx, -dy) };
}

/** A spray of needles along a twig (fir, rosemary, larch tufts...). */
function needles(ctx, r, x0, y0, x1, y1, o) {
  const n = o.n, curve = o.curve ?? 0;
  twig(ctx, x0, y0, x1, y1, o.tw0 ?? 3, o.tw1 ?? 1, o.twigCol ?? 'rgb(170,160,120)', curve);
  for (let i = 0; i < n; i++) {
    const t = (o.t0 ?? 0.05) + (1 - (o.t0 ?? 0.05)) * i / n;
    const p = along(x0, y0, x1, y1, curve, t);
    const L = o.len * (o.taper ? (1 - t * 0.45) : 1) * (0.85 + r() * 0.3);
    for (const side of o.sides ?? [-1, 1]) {
      const a = p.ang + side * (o.ang ?? 1.0) + (r() - 0.5) * 0.2;
      const v = 215 + r() * 40 | 0;
      ctx.strokeStyle = `rgb(${v},${v + 8 > 255 ? 255 : v + 8},${v - 20})`;
      ctx.lineWidth = o.w ?? 2;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.sin(a) * L, p.y - Math.cos(a) * L); ctx.stroke();
    }
  }
}

/** A star-shaped tuft of needles radiating from a point (cedar, larch short shoots). */
function tuft(ctx, r, x, y, R, n, w = 1.5, light = 1) {
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, L = R * (0.6 + r() * 0.4);
    const v = (200 + r() * 55) * light | 0;
    ctx.strokeStyle = `rgb(${Math.min(255, v)},${Math.min(255, v + 10)},${Math.min(255, v - 25)})`;
    ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); ctx.stroke();
  }
}

/** A soft-edged solid mass under a spray, so needles read as foliage, not wire. */
function blob(c, r, x, y, rx, ry, col, rough = 0.25) {
  const ph = [r() * TAU, r() * TAU, r() * TAU];
  c.fillStyle = col;
  c.beginPath();
  for (let i = 0; i <= 64; i++) {
    const a = i / 64 * TAU, k = 1 - rough * (0.5 + 0.25 * Math.sin(a * 3 + ph[0]) + 0.15 * Math.sin(a * 7 + ph[1]) + 0.1 * Math.sin(a * 13 + ph[2]));
    c.lineTo(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k);
  }
  c.closePath(); c.fill();
}

// ---------------------------------------------------------------- the cells

/** Painters: (ctx, S, r) with the cell's top-left at the origin and S its size. */
const PAINT = {
  ovate: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.96, 0, { profile: 'ovate', veins: 7 }),
  elliptic: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.96, 0, { profile: 'elliptic', veins: 9, veinA: 0.18 }),
  lanceolate: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.96, 0, { profile: 'lanceolate', veins: 8, veinAng: 1.3, veinA: 0.2 }),
  linear: (c, S, r) => leaf(c, r, S / 2, S, S * 0.99, S * 0.94, 0, { profile: 'linear', veins: 0, radial: 5, midribA: 0.3 }),
  obovate: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.96, 0, { profile: 'obovate', veins: 8, wave: 0.03, waveN: 9, rugose: true }),
  heart: (c, S, r) => leaf(c, r, S / 2, S, S * 0.97, S * 0.96, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.55)), 0.8) * (1 + 0.35 * Math.pow(1 - t, 6)), veins: 6, serr: 22, serrD: 0.05 }),
  round: (c, S, r) => leaf(c, r, S / 2, S, S * 0.97, S * 0.97, 0, { profile: 'round', veins: 6, petiole: 0.05 }),
  serrate: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.94, 0, { profile: 'ovate', veins: 9, serr: 26, serrD: 0.12 }),
  ivy: (c, S, r) => { // five-lobed, by a polar outline
    c.save(); c.translate(S / 2, S * 0.62);
    c.beginPath();
    for (let i = 0; i <= 200; i++) {
      const a = i / 200 * TAU, lobe = Math.pow(Math.abs(Math.cos(a * 2.5)), 0.6);
      const up = 0.75 + 0.25 * Math.cos(a - Math.PI / 2 * 3) ; // longest lobe toward the tip
      const rad = S * 0.36 * (0.55 + 0.45 * lobe) * up * (a > 1.25 && a < 1.89 ? 0.5 + Math.abs(a - 1.57) * 1.6 : 1);
      c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad * 1.05 - S * 0.04);
    }
    c.closePath(); c.fillStyle = 'rgb(222,232,210)'; c.fill();
    c.save(); c.clip();
    c.strokeStyle = 'rgba(255,255,240,0.55)'; c.lineWidth = S * 0.012;
    for (const a of [-Math.PI / 2, -0.35, -2.8, 0.6, 2.55]) { c.beginPath(); c.moveTo(0, S * 0.02); c.lineTo(Math.cos(a) * S * 0.36, Math.sin(a) * S * 0.36); c.stroke(); }
    c.restore();
    c.strokeStyle = 'rgba(40,50,30,0.35)'; c.lineWidth = 2; c.stroke();
    c.restore();
    twig(c, S / 2, S, S / 2, S * 0.64, S * 0.035, S * 0.025, 'rgb(200,200,170)');
  },
  palmate: (c, S, r) => { // deeply cut, three-parted (anemone, buttercup kin)
    for (const [a, l] of [[0, 0.62], [-0.85, 0.5], [0.85, 0.5], [-1.5, 0.34], [1.5, 0.34]]) {
      leaf(c, r, S / 2, S * 0.62, S * l, S * l * 0.55, a, { profile: (t) => Math.pow(Math.sin(Math.PI * t), 0.9), serr: 5, serrD: 0.45, veins: 3, petiole: 0.15 });
    }
    twig(c, S / 2, S, S / 2, S * 0.62, S * 0.035, S * 0.025, 'rgb(210,215,180)');
  },
  pinnate: (c, S, r) => { // a compound leaf: leaflets in pairs along a rachis
    twig(c, S / 2, S, S / 2, S * 0.08, S * 0.025, S * 0.012, 'rgb(205,210,175)');
    for (let i = 0; i < 4; i++) {
      const y = S * (0.78 - i * 0.19), l = S * (0.36 - i * 0.03);
      leaf(c, r, S / 2, y, l, l * 0.42, -1.15, { profile: 'elliptic', veins: 5 });
      leaf(c, r, S / 2, y, l, l * 0.42, 1.15, { profile: 'elliptic', veins: 5 });
    }
    leaf(c, r, S / 2, S * 0.2, S * 0.2, S * 0.09, 0, { profile: 'elliptic', veins: 4 });
  },
  fern: (c, S, r) => { // a frond: pinnae of rounded pinnules, tapering
    twig(c, S / 2, S, S / 2, S * 0.02, S * 0.022, S * 0.006, 'rgb(190,200,150)', 0.02);
    const n = 15;
    for (let i = 0; i < n; i++) {
      const t = 0.08 + i / n * 0.9, y = S - t * S * 0.98, L = S * 0.46 * Math.pow(Math.sin(Math.PI * (0.18 + t * 0.82)), 0.7) * (1 - t * 0.2);
      for (const side of [-1, 1]) {
        const a = side * (1.25 - t * 0.35), m = Math.max(3, Math.round(L / (S * 0.04)));
        for (let k = 0; k < m; k++) {
          const f = k / m, px = S / 2 + Math.sin(a) * L * f, py = y - Math.cos(a) * L * f;
          const ll = L * 0.22 * (1 - f * 0.6);
          leaf(c, r, px, py, ll, ll * 0.7, a + 1.3, { profile: 'round', veins: 0, midrib: false, edgeA: 0.15 });
          leaf(c, r, px, py, ll, ll * 0.7, a - 1.3, { profile: 'round', veins: 0, midrib: false, edgeA: 0.15 });
        }
        twig(c, S / 2, y, S / 2 + Math.sin(a) * L, y - Math.cos(a) * L, 2, 1, 'rgb(200,210,160)');
      }
    }
  },
  grass: (c, S, r) => leaf(c, r, S / 2, S, S * 0.995, S * 0.9, 0, { profile: (t) => Math.min(1, t * 20) * Math.pow(1 - t, 0.75), veins: 0, radial: 6, midribA: 0.25, grain: 0.04 }),
  sage: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.94, 0, { profile: 'elliptic', veins: 9, veinA: 0.35, rugose: true, serr: 30, serrD: 0.04, fill: [236, 240, 230] }),
  nettle: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.94, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.6)), 0.8) * (1 + 0.2 * Math.pow(1 - t, 4)), serr: 14, serrD: 0.22, veins: 6 }),
  bramble: (c, S, r) => { // three serrated leaflets
    twig(c, S / 2, S, S / 2, S * 0.55, S * 0.03, S * 0.02, 'rgb(190,170,150)');
    leaf(c, r, S / 2, S * 0.55, S * 0.52, S * 0.4, 0, { profile: 'ovate', serr: 16, serrD: 0.14, veins: 7 });
    leaf(c, r, S / 2, S * 0.58, S * 0.42, S * 0.32, -1.0, { profile: 'ovate', serr: 14, serrD: 0.14, veins: 6 });
    leaf(c, r, S / 2, S * 0.58, S * 0.42, S * 0.32, 1.0, { profile: 'ovate', serr: 14, serrD: 0.14, veins: 6 });
  },
  rose: (c, S, r) => { // five leaflets
    twig(c, S / 2, S, S / 2, S * 0.22, S * 0.022, S * 0.014, 'rgb(200,190,160)');
    for (const [y, a, l] of [[0.7, -1.2, 0.3], [0.7, 1.2, 0.3], [0.46, -1.1, 0.32], [0.46, 1.1, 0.32]]) leaf(c, r, S / 2, S * y, S * l, S * l * 0.62, a, { profile: 'ovate', serr: 14, serrD: 0.1, veins: 5 });
    leaf(c, r, S / 2, S * 0.24, S * 0.24, S * 0.16, 0, { profile: 'ovate', serr: 12, serrD: 0.1, veins: 5 });
  },
  myrtle: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.92, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 1.05), veins: 0, midribA: 0.35, petiole: 0.04 }),
  olive: (c, S, r) => leaf(c, r, S / 2, S, S * 0.99, S * 0.9, 0, { profile: 'lanceolate', veins: 0, midribA: 0.4, fill: [240, 244, 236], grain: 0.1 }),
  bay: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.94, 0, { profile: 'elliptic', veins: 10, veinA: 0.15, wave: 0.02, waveN: 6, petiole: 0.05 }),
  // clusters: a twig of many small leaves on one card, for great trees
  cl_broad: (c, S, r) => cluster(c, S, r, { n: 11, len: 0.3, w: 0.15, profile: 'ovate', serr: 10, serrD: 0.08 }),
  cl_olive: (c, S, r) => cluster(c, S, r, { n: 16, len: 0.3, w: 0.07, profile: 'lanceolate', veins: 0, fill: [240, 244, 236], spread: 0.95 }),
  cl_hazel: (c, S, r) => cluster(c, S, r, { n: 8, len: 0.33, w: 0.27, profile: 'round', serr: 16, serrD: 0.07 }),
  cl_bay: (c, S, r) => cluster(c, S, r, { n: 12, len: 0.32, w: 0.12, profile: 'elliptic', veins: 6 }),
  cl_terebinth: (c, S, r) => { // pinnate leaves fanning from a twig
    twig(c, S / 2, S, S / 2, S * 0.4, S * 0.03, S * 0.015, 'rgb(170,150,130)', 0.05);
    for (const a of [-1.2, -0.6, 0, 0.6, 1.2]) {
      const bx = S / 2, by = S * 0.5 + Math.abs(a) * S * 0.08, L = S * 0.42;
      twig(c, bx, by, bx + Math.sin(a) * L, by - Math.cos(a) * L, 2.5, 1, 'rgb(200,190,160)');
      for (let k = 1; k <= 4; k++) {
        const f = k / 4.6, px = bx + Math.sin(a) * L * f, py = by - Math.cos(a) * L * f, l = S * 0.1;
        leaf(c, r, px, py, l, l * 0.42, a - 1.0, { profile: 'elliptic', veins: 3 });
        leaf(c, r, px, py, l, l * 0.42, a + 1.0, { profile: 'elliptic', veins: 3 });
      }
      leaf(c, r, bx + Math.sin(a) * L * 0.95, by - Math.cos(a) * L * 0.95, S * 0.1, S * 0.042, a, { profile: 'elliptic', veins: 3 });
    }
  },
  cl_oak: (c, S, r) => cluster(c, S, r, { n: 9, len: 0.3, w: 0.16, profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.9) * (1 - 0.25 * (1 - tooth((t * 5) % 1))), veins: 5 }),
  fir: (c, S, r) => { // a flat spray: twig, side shoots fanning, needles dense in two ranks
    blob(c, r, S * 0.5, S * 0.55, S * 0.36, S * 0.42, 'rgb(150,165,130)', 0.25);
    needles(c, r, S / 2, S, S / 2, S * 0.02, { n: 46, len: S * 0.08, w: S * 0.02, ang: 1.15, tw0: S * 0.025, tw1: S * 0.008, taper: true });
    for (const [t, side] of [[0.18, -1], [0.26, 1], [0.36, -1], [0.44, 1], [0.54, -1], [0.62, 1], [0.72, -1], [0.8, 1]]) {
      const y = S - t * S, L = S * 0.44 * (1 - t * 0.55), a = side * (0.95 - t * 0.3);
      needles(c, r, S / 2, y, S / 2 + Math.sin(a) * L, y - Math.cos(a) * L, { n: 20, len: S * 0.065, w: S * 0.018, ang: 1.15, tw0: S * 0.014, tw1: S * 0.005, taper: true });
    }
  },
  cypress: (c, S, r) => { // scale-leaved sprays, branching like coral, densely packed
    blob(c, r, S * 0.5, S * 0.5, S * 0.4, S * 0.46, 'rgb(150,170,130)', 0.3);
    const branch = (x, y, a, L, d) => {
      const x1 = x + Math.sin(a) * L, y1 = y - Math.cos(a) * L;
      twig(c, x, y, x1, y1, Math.max(3, S * 0.05 * (1 - d * 0.22)), Math.max(2.5, S * 0.035 * (1 - d * 0.25)), `rgb(${215 + r() * 30 | 0},${228 + r() * 25 | 0},${190 + r() * 20 | 0})`);
      if (d < 3) for (let k = 1; k <= 3; k++) { const f = k / 3.4; branch(x + (x1 - x) * f, y + (y1 - y) * f, a + (k % 2 ? 0.75 : -0.75) * (0.7 + r() * 0.5), L * 0.55, d + 1); }
    };
    branch(S / 2, S, 0, S * 0.55, 0);
    branch(S * 0.35, S * 0.95, -0.5, S * 0.42, 1);
    branch(S * 0.65, S * 0.95, 0.5, S * 0.42, 1);
  },
  cedar: (c, S, r) => { // a pad of needle tufts seen from above, over a dense dark mat
    blob(c, r, S * 0.5, S * 0.5, S * 0.44, S * 0.4, 'rgb(130,150,120)', 0.3);
    for (let i = 0; i < 150; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * S * 0.42;
      tuft(c, r, S / 2 + Math.cos(a) * d, S * 0.5 + Math.sin(a) * d * 0.92, S * 0.06, 16, Math.max(1.5, S * 0.01));
    }
  },
  pine: (c, S, r) => { // long needles in dense bundles round a shoot's end
    blob(c, r, S * 0.5, S * 0.5, S * 0.36, S * 0.4, 'rgb(150,165,125)', 0.3);
    twig(c, S / 2, S, S / 2, S * 0.55, S * 0.05, S * 0.035, 'rgb(180,150,110)');
    for (let i = 0; i < 220; i++) {
      const cx = S / 2 + (r() - 0.5) * S * 0.3, cy = S * (0.5 + r() * 0.3), a = r() * TAU, L = S * (0.22 + r() * 0.18);
      const v = 200 + r() * 55 | 0;
      c.strokeStyle = `rgb(${v},${Math.min(255, v + 10)},${v - 30})`; c.lineWidth = Math.max(1.5, S * 0.01); c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx, cy); c.quadraticCurveTo(cx + Math.cos(a) * L * 0.5, cy + Math.sin(a) * L * 0.5 - S * 0.03, cx + Math.cos(a) * L, cy + Math.sin(a) * L * 0.9); c.stroke();
    }
  },
  larch: (c, S, r) => { // a hanging twig thick with bright short tufts
    blob(c, r, S * 0.5, S * 0.5, S * 0.22, S * 0.46, 'rgb(170,200,130)', 0.3);
    twig(c, S * 0.5, S, S * 0.48, S * 0.04, S * 0.02, S * 0.008, 'rgb(175,150,120)', 0.06);
    for (let i = 0; i < 26; i++) { const p = along(S * 0.5, S, S * 0.48, S * 0.04, 0.06, 0.04 + i / 26 * 0.94); tuft(c, r, p.x + (r() - 0.5) * S * 0.2, p.y, S * 0.11 * (1 - i / 50), 26, Math.max(1.5, S * 0.009), 1.04); }
  },
  juniper: (c, S, r) => {
    blob(c, r, S * 0.5, S * 0.5, S * 0.34, S * 0.44, 'rgb(150,170,150)', 0.3);
    needles(c, r, S / 2, S, S / 2, S * 0.05, { n: 30, len: S * 0.09, w: S * 0.018, ang: 0.6, tw0: S * 0.025, tw1: S * 0.008, sides: [-1, 0, 1] });
    for (const [t, a] of [[0.3, -0.7], [0.42, 0.75], [0.55, -0.6], [0.68, 0.6]]) { const y = S - t * S; needles(c, r, S / 2, y, S / 2 + Math.sin(a) * S * 0.32, y - Math.cos(a) * S * 0.32, { n: 12, len: S * 0.08, w: S * 0.016, ang: 0.6, sides: [-1, 0, 1] }); }
  },
  tamarisk: (c, S, r) => { // feathery plumes of tiny scale-leaves
    const shoot = (x, y, a, L, d) => {
      const x1 = x + Math.sin(a) * L, y1 = y - Math.cos(a) * L;
      c.strokeStyle = 'rgba(225,235,210,0.95)'; c.lineWidth = Math.max(1, S * 0.008 * (3 - d)); c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.stroke();
      if (d < 3) for (let k = 1; k < 6; k++) { const f = k / 6; shoot(x + (x1 - x) * f, y + (y1 - y) * f, a + (k % 2 ? 0.55 : -0.55), L * 0.42 * (1.1 - f * 0.5), d + 1); }
    };
    shoot(S / 2, S, 0, S * 0.95, 0);
  },
  thyme: (c, S, r) => { // three sprigs of tiny paired leaves, fanning
    for (const [ex, ey, cv] of [[0.25, 0.08, -0.05], [0.5, 0.02, 0.03], [0.76, 0.1, 0.06]]) {
      const x1 = S * ex, y1 = S * ey;
      twig(c, S / 2, S, x1, y1, S * 0.025, S * 0.01, 'rgb(170,140,120)', cv);
      for (let i = 0; i < 12; i++) {
        const p = along(S / 2, S, x1, y1, cv, 0.1 + i / 12 * 0.88), l = S * 0.11 * (1 - i / 20);
        leaf(c, r, p.x, p.y, l, l * 0.6, p.ang - 0.9, { profile: 'elliptic', veins: 0, midribA: 0.2 });
        leaf(c, r, p.x, p.y, l, l * 0.6, p.ang + 0.9, { profile: 'elliptic', veins: 0, midribA: 0.2 });
      }
    }
  },
  rosemary: (c, S, r) => needles(c, r, S / 2, S, S / 2, S * 0.03, { n: 22, len: S * 0.2, w: S * 0.022, ang: 0.75, tw0: S * 0.03, tw1: S * 0.01, taper: true }),
  parsley: (c, S, r) => { // flat-leaved, three times divided
    twig(c, S / 2, S, S / 2, S * 0.45, S * 0.025, S * 0.015, 'rgb(210,225,180)');
    for (const a of [-0.9, 0, 0.9]) {
      const bx = S / 2 + Math.sin(a) * S * 0.18, by = S * 0.45 - Math.cos(a) * S * 0.18;
      twig(c, S / 2, S * 0.45, bx, by, 3, 2, 'rgb(210,225,180)');
      for (const b of [-0.7, 0, 0.7]) leaf(c, r, bx, by, S * 0.22, S * 0.2, a + b, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.7), serr: 4, serrD: 0.4, veins: 3 });
    }
  },
  sedum: (c, S, r) => { // stonecrop shoots: plump overlapping leaves
    for (const [bx, ex, h] of [[0.3, 0.22, 0.75], [0.5, 0.52, 0.85], [0.7, 0.8, 0.7]]) {
      twig(c, S * bx, S, S * ex, S * (1 - h), S * 0.04, S * 0.025, 'rgb(200,190,160)');
      for (let i = 0; i < 14; i++) {
        const t = i / 14, x = S * (bx + (ex - bx) * t), y = S * (1 - h * (0.1 + t * 0.9)), l = S * (0.13 - t * 0.05), a = (i % 2 ? 1 : -1) * (0.8 - t * 0.5) + (r() - 0.5) * 0.3;
        leaf(c, r, x, y, l, l * 0.55, a, { profile: (u) => Math.pow(Math.sin(Math.PI * u), 0.5), veins: 0, midrib: false, edgeA: 0.2, tipShade: 1.05 });
      }
    }
  },
  saxifrage: (c, S, r) => { // a mossy cushion rosette from above
    for (let ring = 3; ring >= 0; ring--) {
      const n = 6 + ring * 3, R = S * (0.12 + ring * 0.1);
      for (let i = 0; i < n; i++) { const a = i / n * TAU + ring; leaf(c, r, S / 2, S / 2, R, R * 0.4, a, { profile: 'elliptic', veins: 0, midribA: 0.2, edgeA: 0.35 }); }
    }
  },
  // petals
  p_round: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.96, 0, { profile: 'petalRound', veins: 0, radial: 9, midrib: false, fill: [250, 250, 248], edgeA: 0.08 }),
  p_point: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.96, 0, { profile: 'petalPoint', veins: 0, radial: 7, midribA: 0.15, fill: [250, 250, 248], edgeA: 0.08 }),
  p_notch: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.96, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 1.3)), 0.5) * Math.min(1, t * 3) * (t > 0.82 ? 1 - Math.max(0, 1 - Math.abs((t - 1) * 8)) * 0.0 : 1), veins: 0, radial: 9, midrib: false, fill: [252, 250, 240], edgeA: 0.08 }),
  p_ray: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.92, 0, { profile: 'ray', veins: 0, radial: 4, midrib: false, fill: [252, 252, 250], edgeA: 0.06 }),
  p_lily: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.94, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.9), veins: 0, radial: 6, midribA: 0.4, spots: 26, fill: [252, 250, 246], edgeA: 0.08 }),
  p_rose: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.98, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.45) * (0.3 + 0.7 * Math.min(1, t * 2)), wave: 0.04, waveN: 3, veins: 0, radial: 12, midrib: false, fill: [252, 248, 248], edgeA: 0.06 }),
  p_tepal: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.92, 0, { profile: 'petalPoint', veins: 0, radial: 3, midribA: 0.0, fill: [252, 252, 250], edgeA: 0.06, after: 'stripe' }),
  p_poppy: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.98, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.4), wave: 0.05, waveN: 4, veins: 0, radial: 14, midrib: false, blotch: 0.24, fill: [252, 250, 250], edgeA: 0.05 }),
  p_iris: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.94, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 1.1)), 0.65) * Math.min(1, 0.25 + t * 1.8), veins: 0, radial: 10, radialDark: true, midribA: 0.5, fill: [252, 252, 250], edgeA: 0.08, wave: 0.03, waveN: 3 }),
  p_lip: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.96, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.6) * (1 - 0.3 * Math.max(0, 1 - Math.abs(t - 0.95) * 12)), veins: 0, radial: 6, midrib: false, fill: [252, 252, 252], edgeA: 0.06 }),
  p_star: (c, S, r) => { // a whole small star flower, for tiny blooms seen whole (saxifrage, stonecrop, thyme)
    for (let i = 0; i < 5; i++) leaf(c, r, S / 2, S / 2, S * 0.48, S * 0.26, i / 5 * TAU, { profile: 'petalPoint', veins: 0, radial: 3, midrib: false, fill: [252, 252, 248], edgeA: 0.1 });
    c.fillStyle = 'rgb(240,210,120)'; c.beginPath(); c.arc(S / 2, S / 2, S * 0.07, 0, TAU); c.fill();
  },
  disc: (c, S, r) => { // a flower's centre: florets in a golden spiral
    c.fillStyle = 'rgb(235,225,190)'; c.beginPath(); c.arc(S / 2, S / 2, S * 0.48, 0, TAU); c.fill();
    for (let i = 0; i < 400; i++) {
      const d = Math.sqrt(i / 400) * S * 0.46, a = i * 2.39996;
      c.fillStyle = `rgba(${150 + r() * 80 | 0},${120 + r() * 60 | 0},60,0.6)`;
      c.beginPath(); c.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, S * 0.012, 0, TAU); c.fill();
    }
  },
  stamens: (c, S, r) => { // filaments with anthers radiating from the centre (rose, myrtle, anemone)
    for (let i = 0; i < 70; i++) {
      const a = r() * TAU, L = S * (0.22 + r() * 0.24);
      c.strokeStyle = 'rgba(250,245,220,0.95)'; c.lineWidth = Math.max(1, S * 0.006);
      c.beginPath(); c.moveTo(S / 2, S / 2); c.lineTo(S / 2 + Math.cos(a) * L, S / 2 + Math.sin(a) * L); c.stroke();
      c.fillStyle = 'rgb(250,225,120)'; c.beginPath(); c.arc(S / 2 + Math.cos(a) * L, S / 2 + Math.sin(a) * L, S * 0.016, 0, TAU); c.fill();
    }
    c.fillStyle = 'rgb(230,220,150)'; c.beginPath(); c.arc(S / 2, S / 2, S * 0.08, 0, TAU); c.fill();
  },
  floret: (c, S, r) => { // a dense head of tiny four-petalled florets (marjoram, thyme)
    for (let i = 0; i < 26; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * S * 0.34, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, R = S * 0.08;
      for (let k = 0; k < 4; k++) { const b = k / 4 * TAU + a; c.fillStyle = `rgba(252,250,252,0.95)`; c.beginPath(); c.ellipse(x + Math.cos(b) * R * 0.5, y + Math.sin(b) * R * 0.5, R * 0.5, R * 0.32, b, 0, TAU); c.fill(); }
      c.fillStyle = 'rgba(200,170,200,0.9)'; c.beginPath(); c.arc(x, y, R * 0.18, 0, TAU); c.fill();
    }
  },
  umbel: (c, S, r) => { // an umbel seen from the side: rays to tiny flower clusters
    for (let i = 0; i < 16; i++) {
      const a = (i / 15 - 0.5) * 2.4, L = S * 0.55, x = S / 2 + Math.sin(a) * L, y = S * 0.95 - Math.cos(a) * L * 0.9;
      c.strokeStyle = 'rgba(215,230,190,0.95)'; c.lineWidth = Math.max(1, S * 0.008); c.beginPath(); c.moveTo(S / 2, S * 0.95); c.lineTo(x, y); c.stroke();
      for (let k = 0; k < 9; k++) { c.fillStyle = 'rgba(252,252,245,0.95)'; c.beginPath(); c.arc(x + (r() - 0.5) * S * 0.09, y + (r() - 0.5) * S * 0.06, S * 0.018, 0, TAU); c.fill(); }
    }
  },
  spike: (c, S, r) => { // a spike of whorled florets (lavender, sage's flowering tip seen whole)
    twig(c, S / 2, S, S / 2, S * 0.02, S * 0.02, S * 0.012, 'rgb(200,210,180)');
    for (let i = 0; i < 9; i++) {
      const y = S * (0.92 - i * 0.1), R = S * 0.14 * (1 - i * 0.06);
      for (let k = 0; k < 9; k++) { const a = (k / 9 - 0.5) * 2.6; c.fillStyle = `rgba(250,250,252,${0.8 + r() * 0.2})`; c.beginPath(); c.ellipse(S / 2 + Math.sin(a) * R, y - Math.cos(a) * R * 0.3, R * 0.32, R * 0.22, a, 0, TAU); c.fill(); }
    }
  },
  catkin: (c, S, r) => { // a hanging hazel catkin
    for (let i = 0; i < 40; i++) { const t = i / 40, y = S * (0.04 + t * 0.92), w = S * 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.2 + 0.1)); c.fillStyle = `rgba(${235 + r() * 20 | 0},${225 + r() * 25 | 0},${150 + r() * 40 | 0},0.95)`; c.beginPath(); c.ellipse(S / 2 + (r() - 0.5) * w * 0.6, y, w, S * 0.025, 0, 0, TAU); c.fill(); }
  },
  stem: (c, S, r) => { // plain stem surface: faint lengthwise striation
    c.fillStyle = 'rgb(225,232,212)'; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 24; i++) { c.fillStyle = `rgba(255,255,240,${0.06 + r() * 0.08})`; c.fillRect(r() * S, 0, Math.max(1, S * 0.01), S); }
  },
  grass_head: (c, S, r) => { // a grass in flower: spikelets on a nodding panicle
    twig(c, S / 2, S, S * 0.55, S * 0.02, S * 0.012, S * 0.006, 'rgb(225,225,190)', 0.08);
    for (let i = 0; i < 26; i++) { const p = along(S / 2, S, S * 0.55, S * 0.02, 0.08, 0.3 + i / 26 * 0.7); const a = p.ang + (i % 2 ? 0.6 : -0.6); const L = S * 0.12 * (1 - i / 40); c.strokeStyle = 'rgba(235,230,200,0.9)'; c.lineWidth = Math.max(1, S * 0.005); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + Math.sin(a) * L, p.y - Math.cos(a) * L); c.stroke(); c.fillStyle = 'rgba(245,240,210,0.95)'; c.beginPath(); c.ellipse(p.x + Math.sin(a) * L, p.y - Math.cos(a) * L, S * 0.012, S * 0.03, a, 0, TAU); c.fill(); }
  },
  dock: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.9, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.6), wave: 0.06, waveN: 7, veins: 12, veinAng: 1.2, petiole: 0.06 }),
  thistle: (c, S, r) => leaf(c, r, S / 2, S, S * 0.98, S * 0.96, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.8) * (0.45 + 0.55 * tooth((t * 6) % 1)), veins: 6, veinAng: 1.4, fill: [230, 236, 225], marble: true }),
  cyclamen: (c, S, r) => leaf(c, r, S / 2, S, S * 0.97, S * 0.96, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.5)), 0.7) * (1 + 0.4 * Math.pow(1 - t, 5)), veins: 5, marble: true, petiole: 0.03 }),
  violet: (c, S, r) => leaf(c, r, S / 2, S, S * 0.97, S * 0.96, 0, { profile: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.48)), 0.75) * (1 + 0.5 * Math.pow(1 - t, 5)), veins: 6, serr: 18, serrD: 0.04, petiole: 0.03 }),
  moss: (c, S, r) => { // a patch of moss from above
    for (let i = 0; i < 900; i++) { const a = r() * TAU, d = Math.sqrt(r()) * S * 0.48; const v = 190 + r() * 65 | 0; c.fillStyle = `rgba(${v},${Math.min(255, v + 15)},${v - 40},0.9)`; c.beginPath(); c.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, S * (0.006 + r() * 0.01), 0, TAU); c.fill(); }
  },
  fern_young: (c, S, r) => { // a fiddlehead: the frond's tip still coiled
    c.strokeStyle = 'rgb(220,228,190)'; c.lineCap = 'round';
    c.lineWidth = S * 0.05; c.beginPath(); c.moveTo(S / 2, S);
    c.quadraticCurveTo(S * 0.5, S * 0.4, S * 0.6, S * 0.28); c.stroke();
    for (let i = 0; i < 60; i++) { const t = i / 60, a = t * 9, R = S * 0.16 * (1 - t); c.fillStyle = `rgba(230,236,200,0.95)`; c.beginPath(); c.arc(S * 0.52 + Math.cos(a) * R, S * 0.24 + Math.sin(a) * R, S * 0.035 * (1 - t * 0.6), 0, TAU); c.fill(); }
  },
  reed: (c, S, r) => leaf(c, r, S / 2, S, S * 0.995, S * 0.9, 0, { profile: (t) => Math.min(1, t * 30) * Math.pow(1 - t, 0.4), veins: 0, radial: 4, midribA: 0.35, grain: 0.03 }),
};

/** A twig carrying many small leaves on one card. */
function cluster(c, S, r, o) {
  const x0 = S * 0.5, y0 = S, x1 = S * (0.45 + r() * 0.1), y1 = S * 0.12, curve = (r() - 0.5) * 0.12;
  twig(c, x0, y0, x1, y1, S * 0.025, S * 0.008, 'rgb(170,150,120)', curve);
  // side twigs
  const sides = [];
  for (let i = 0; i < 3; i++) {
    const p = along(x0, y0, x1, y1, curve, 0.3 + i * 0.2), a = p.ang + (i % 2 ? 0.8 : -0.8);
    const L = S * 0.3 * (1 - i * 0.15);
    sides.push([p.x, p.y, p.x + Math.sin(a) * L, p.y - Math.cos(a) * L]);
    twig(c, p.x, p.y, p.x + Math.sin(a) * L, p.y - Math.cos(a) * L, S * 0.012, S * 0.005, 'rgb(170,150,120)');
  }
  const put = (x, y, a, k) => leaf(c, r, x, y, S * o.len * k, S * o.w * k, a, { profile: o.profile, serr: o.serr, serrD: o.serrD, veins: o.veins ?? 5, fill: o.fill, petiole: 0.06 });
  for (let i = 0; i < o.n; i++) {
    const t = 0.2 + 0.8 * i / o.n, p = along(x0, y0, x1, y1, curve, t), side = i % 2 ? 1 : -1;
    put(p.x, p.y, p.ang + side * (o.spread ?? 0.75) + (r() - 0.5) * 0.3, 0.8 + r() * 0.3);
  }
  put(x1, y1, along(x0, y0, x1, y1, curve, 1).ang, 1.0);
  for (const [sx, sy, ex, ey] of sides) {
    for (let k = 0; k < 3; k++) { const f = 0.4 + k * 0.3, x = sx + (ex - sx) * f, y = sy + (ey - sy) * f, a = Math.atan2(ex - sx, -(ey - sy)); put(x, y, a + (k % 2 ? 0.7 : -0.7), 0.7 + r() * 0.25); }
    put(ex, ey, Math.atan2(ex - sx, -(ey - sy)), 0.85);
  }
}

// ---------------------------------------------------------------- building the textures

/**
 * Paint the atlas. Fully transparent pixels take their cell's mean colour so
 * that mipmaps do not darken leaf edges. Returns a DataTexture.
 */
export function makeAtlas(cell = 256, anisotropy = 4) {
  const N = cell * GRID;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  NAMES.forEach((name, i) => {
    const r = rng(1000 + i * 7919);
    ctx.save();
    ctx.translate((i % GRID) * cell, Math.floor(i / GRID) * cell);
    ctx.beginPath(); ctx.rect(0, 0, cell, cell); ctx.clip();
    PAINT[name](ctx, cell, r);
    if (name === 'p_tepal') { // a green-brown stripe down the middle of each tepal (asphodel)
      ctx.strokeStyle = 'rgba(150,110,90,0.55)'; ctx.lineWidth = cell * 0.04;
      ctx.beginPath(); ctx.moveTo(cell / 2, cell); ctx.lineTo(cell / 2, cell * 0.08); ctx.stroke();
    }
    ctx.restore();
  });
  const img = ctx.getImageData(0, 0, N, N), d = img.data;
  for (let cy = 0; cy < GRID; cy++) for (let cx = 0; cx < GRID; cx++) {
    let sr = 0, sg = 0, sb = 0, n = 0;
    for (let y = cy * cell; y < (cy + 1) * cell; y += 2) for (let x = cx * cell; x < (cx + 1) * cell; x += 2) {
      const k = (y * N + x) * 4;
      if (d[k + 3] > 200) { sr += d[k]; sg += d[k + 1]; sb += d[k + 2]; n++; }
    }
    if (!n) continue;
    sr /= n; sg /= n; sb /= n;
    for (let y = cy * cell; y < (cy + 1) * cell; y++) for (let x = cx * cell; x < (cx + 1) * cell; x++) {
      const k = (y * N + x) * 4, a = d[k + 3];
      if (a < 250) { const f = a / 255; d[k] = d[k] * f + sr * (1 - f); d[k + 1] = d[k + 1] * f + sg * (1 - f); d[k + 2] = d[k + 2] * f + sb * (1 - f); }
    }
  }
  const tex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  tex.mipmaps = coverageMips(d, N, cell);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Mipmaps that keep each cell's alpha-tested coverage: fine needles and twigs
 * would otherwise fade below the alpha threshold and vanish with distance.
 * Each level is a box filter of the last, then each cell's alpha is scaled so
 * the share of its pixels over half matches the full-size cell.
 */
function coverageMips(d0, N, cell) {
  const levels = [{ data: d0, width: N, height: N }];
  const cover0 = [];
  const cellCover = (d, n, cs) => {
    const out = [];
    for (let cy = 0; cy < GRID; cy++) for (let cx = 0; cx < GRID; cx++) {
      let k = 0;
      for (let y = cy * cs; y < (cy + 1) * cs; y++) for (let x = cx * cs; x < (cx + 1) * cs; x++) if (d[(y * n + x) * 4 + 3] > 127) k++;
      out.push(k / (cs * cs));
    }
    return out;
  };
  cover0.push(...cellCover(d0, N, cell));
  let prev = d0, n = N, cs = cell;
  while (n > 1) {
    const m = n >> 1, d = new Uint8Array(m * m * 4);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
      for (let c = 0; c < 4; c++) {
        const i0 = ((y * 2) * n + x * 2) * 4 + c;
        d[(y * m + x) * 4 + c] = (prev[i0] + prev[i0 + 4] + prev[i0 + n * 4] + prev[i0 + n * 4 + 4] + 2) >> 2;
      }
    }
    cs >>= 1;
    if (cs >= 2) { // rescale alpha cell by cell
      for (let cy = 0; cy < GRID; cy++) for (let cx = 0; cx < GRID; cx++) {
        const target = cover0[cy * GRID + cx];
        if (target <= 0) continue;
        const hist = new Uint32Array(256);
        for (let y = cy * cs; y < (cy + 1) * cs; y++) for (let x = cx * cs; x < (cx + 1) * cs; x++) hist[d[(y * m + x) * 4 + 3]]++;
        const total = cs * cs, cov = (sc) => { let k = 0; const th = 127.5 / sc; for (let a = Math.ceil(th); a < 256; a++) k += hist[a]; return k / total; };
        let lo = 1, hi = 6;
        if (cov(1) >= target) continue;
        for (let it = 0; it < 14; it++) { const mid = (lo + hi) / 2; if (cov(mid) < target) lo = mid; else hi = mid; }
        const sc = hi;
        for (let y = cy * cs; y < (cy + 1) * cs; y++) for (let x = cx * cs; x < (cx + 1) * cs; x++) { const k = (y * m + x) * 4 + 3; d[k] = Math.min(255, d[k] * sc); }
      }
    }
    levels.push({ data: d, width: m, height: m });
    prev = d; n = m;
  }
  return levels;
}

// ---------------------------------------------------------------- bark

export const BARK = { furrowed: 0, plated: 1, smooth: 2, stringy: 3, green: 4 };
const BARK_NAMES = Object.keys(BARK);

/** Height field for a bark (0..1), tiling in both directions. */
function barkHeight(kind, S, r) {
  const h = new Float32Array(S * S);
  // tiling value noise
  const tileNoise = (fx, fy, px, py, seed) => {
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const g = (a, b) => { const k = ((a % px + px) % px) * 7919 + ((b % py + py) % py) * 104729 + seed * 31337; let x = Math.sin(k) * 43758.5453; return x - Math.floor(x); };
    const ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
    return (g(ix, iy) * (1 - ux) + g(ix + 1, iy) * ux) * (1 - uy) + (g(ix, iy + 1) * (1 - ux) + g(ix + 1, iy + 1) * ux) * uy;
  };
  const fb = (x, y, px, py, oct, seed) => { let s = 0, a = 0.5, n = 0; for (let o = 0; o < oct; o++) { s += tileNoise(x, y, px, py, seed + o) * a; n += a; x *= 2; y *= 2; px *= 2; py *= 2; a *= 0.5; } return s / n; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    let val;
    if (kind === 'furrowed') { // long ridges with deep fissures between, wandering
      const w = fb(u * 4, v * 2, 4, 2, 3, 1) * 1.6;
      const ridge = Math.abs(Math.sin((u * 7 + w) * Math.PI));
      val = Math.pow(ridge, 0.45) * 0.75 + fb(u * 16, v * 8, 16, 8, 3, 2) * 0.25;
      val *= 0.75 + 0.25 * fb(u * 3, v * 12, 3, 12, 2, 3);
    } else if (kind === 'plated') { // scaly plates (pine, old fir)
      const w1 = fb(u * 6, v * 3, 6, 3, 2, 4);
      const cx = u * 5 + w1 * 0.8, cy = v * 3 + w1 * 0.5;
      const fx = cx - Math.floor(cx), fy = cy - Math.floor(cy);
      const edge = Math.min(fx, 1 - fx, fy * 1.4, (1 - fy) * 1.4);
      val = Math.min(1, edge * 5) * (0.7 + 0.3 * tileNoise(Math.floor(cx), Math.floor(cy), 5, 3, 9)) * 0.85 + fb(u * 20, v * 20, 20, 20, 2, 5) * 0.15;
    } else if (kind === 'smooth') { // smooth grey with lenticels and old wrinkles (olive, bay, hazel)
      val = 0.6 + fb(u * 3, v * 3, 3, 3, 4, 6) * 0.3 - Math.pow(Math.abs(Math.sin((v * 9 + fb(u * 4, v * 4, 4, 4, 2, 7) * 2) * Math.PI)), 12) * 0.25;
      val += (fb(u * 24, v * 48, 24, 48, 2, 8) > 0.72 ? -0.15 : 0);
    } else if (kind === 'stringy') { // fibrous strips, lengthwise (cypress, juniper)
      const w = fb(u * 3, v * 1, 3, 1, 3, 10) * 2.5;
      val = 0.5 + 0.5 * Math.sin((u * 18 + w) * Math.PI) * 0.6 + fb(u * 30, v * 4, 30, 4, 3, 11) * 0.4 - 0.2;
    } else { // young green stem
      val = 0.7 + fb(u * 8, v * 2, 8, 2, 3, 12) * 0.3;
    }
    h[y * S + x] = Math.max(0, Math.min(1, val));
  }
  return h;
}

const BARK_COL = { // base colour, crevice colour (sRGB 0..255): near-neutral, tinted by vertex colour
  furrowed: [[200, 190, 180], [70, 58, 50]],
  plated: [[205, 185, 170], [80, 60, 50]],
  smooth: [[215, 212, 205], [120, 115, 105]],
  stringy: [[205, 180, 160], [95, 75, 60]],
  green: [[220, 230, 200], [160, 180, 130]],
};

/** The barks as two texture arrays: colour and normal, one layer each. */
export function makeBark(S = 256) {
  const n = BARK_NAMES.length, col = new Uint8Array(S * S * 4 * n), nor = new Uint8Array(S * S * 4 * n);
  BARK_NAMES.forEach((name, layer) => {
    const r = rng(77 + layer), h = barkHeight(name, S, r), [hi, lo] = BARK_COL[name];
    const o = layer * S * S * 4, strength = name === 'smooth' || name === 'green' ? 2 : 5;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, v = h[i], k = o + i * 4;
      const grain = 0.92 + r() * 0.16;
      for (let c = 0; c < 3; c++) col[k + c] = Math.max(0, Math.min(255, (lo[c] + (hi[c] - lo[c]) * v) * grain));
      col[k + 3] = 255;
      const hx = h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S], hy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
      let nx = -hx * strength, ny = -hy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      nor[k] = (nx * 0.5 + 0.5) * 255; nor[k + 1] = (ny * 0.5 + 0.5) * 255; nor[k + 2] = (nz * 0.5 + 0.5) * 255; nor[k + 3] = 255;
    }
  });
  const mk = (data, srgb) => {
    const t = new THREE.DataArrayTexture(data, S, S, n);
    t.format = THREE.RGBAFormat;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { color: mk(col, true), normal: mk(nor, false) };
}
