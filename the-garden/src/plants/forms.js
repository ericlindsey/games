// The growth forms: one generator per way of growing, driven by the species'
// parameters (data/species.js). Each takes a Builder, the species, and growth g
// (0 seedling .. 1 full grown); flowers open from g = 0.85, buds show from 0.6.
// For weeds being cleared, g is what is left of them.

import { v3, lin, mixc, scalec, stemPath, pathAt } from './builder.js';
import { FLOWER, bud } from './flowers.js';
import { BARK } from './atlas.js';

const UP = [0, 1, 0];
const GOLD = 2.39996;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Size from growth: seedlings are small but not nothing. */
const sizeOf = (g) => 0.18 + 0.82 * sstep(0, 1, g);
const dirFrom = (tilt, az) => [Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az)];
const horiz = (d) => { const s = v3.cross(UP, d); return v3.len(s) < 1e-4 ? [1, 0, 0] : v3.norm(s); };

function leafCols(P, b) {
  const c = lin(P.leaf);
  return { base: scalec(c, 0.75), tip: mixc(c, P.leaf2 ? lin(P.leaf2) : c, 0.6) };
}

// ---------------------------------------------------------------- flowers on stems

/**
 * Put a bloom of kind P.bloom at `tip`, facing `dir`. `open` 0..1: below 0.5 a bud.
 * `scape` (optional) is the stem path, for kinds that hang flowers all along it.
 */
function bloomAt(b, sp, tip, dir, open, scape) {
  const P = sp.p, size = (P.bloomSize ?? 0.03) * (0.9 + b.j(0.1));
  const pick = P.colours ? P.colours[Math.floor(b.rand() * P.colours.length)] : P.flower;
  const c0 = lin(pick), c1 = lin(pick === P.flower ? (P.flower2 ?? P.flower) : pick), eye = P.eye !== undefined ? lin(P.eye) : null;
  const flex = 0.04;
  if (open < 0.5 && !['seedspike', 'umbel', 'heads'].includes(P.bloom)) {
    bud(b, tip, dir, size * 0.45, mixc(lin(P.leaf ?? 0x557733), c0, 0.4), flex);
    return;
  }
  switch (P.bloom) {
    case 'star': FLOWER.star(b, tip, P.nod ? v3.norm(v3.add(dir, [0, -P.nod, 0])) : dir, size, { petals: P.petals, cell: P.petalCell, c0, c1, open: P.open ?? 1.2, cup: P.cup ?? 0.25, centreCell: P.eyeCell ?? 'stamens', centreColor: eye ?? lin(0xe8c860), centreSize: P.centreSize ? 0.3 * P.centreSize : (P.eyeCell === 'disc' ? 0.32 : 0.3), flex }); break;
    case 'daisy': FLOWER.daisy(b, tip, dir, size, { petals: P.petals, c0, c1, flex }); break;
    case 'rose': FLOWER.rose(b, tip, dir, size, { c0, c1, double: P.double, flex }); break;
    case 'umbel': FLOWER.umbel(b, tip, dir, size, { c0, flex, rays: 10 }); break;
    case 'heads': FLOWER.head(b, tip, dir, size, { c0, c1, flex }); break;
    case 'tiny': FLOWER.tiny(b, tip, dir, size, { c0, c1, flex }); break;
    case 'lipped': FLOWER.lipped(b, tip, dir, size, { c0, c1, flex }); break;
    case 'catkin': { // hanging catkins
      const s = horiz(dir);
      b.card(tip, [b.j(0.15), -1, b.j(0.15)], s, size, size * 0.3, { cell: 'catkin', out: s, color: c0, flex: 0.06, flutter: 0.01 });
      break;
    }
    case 'swept': { // cyclamen: the flower hangs, its petals sweep straight up
      const down = v3.norm([dir[0] * 0.3, -1, dir[2] * 0.3]);
      FLOWER.star(b, tip, down, size * 1.4, { petals: P.petals, cell: 'p_point', c0: c1, c1: c0, open: 2.85, cup: 0.3, curl: 0.2, centre: false, flex, len: 1, wid: 0.45 });
      break;
    }
    case 'nodding': { // a single flower hanging from the bent tip of its stalk
      const down = v3.norm([dir[0] * 0.5, -0.9, dir[2] * 0.5]);
      if (P.bell) FLOWER.bell(b, tip, down, size, { petals: P.petals, cell: P.petalCell, c0, c1, open: 0.45, flare: 0.7, flex });
      else FLOWER.star(b, tip, down, size, { petals: P.petals, cell: P.petalCell, c0, c1, open: 0.75, cup: 0.3, curl: -0.4, centreColor: lin(0xe8d070), centreSize: 0.25, flex });
      break;
    }
    case 'thistle': { // a purple brush on a spiny green bulb
      const g = lin(0x6a8a50);
      bud(b, tip, dir, size * 0.9, g, flex);
      FLOWER.head(b, v3.add(tip, v3.mul(dir, size * 0.55)), dir, size * 0.9, { cell: 'stamens', c0, flex });
      break;
    }
    case 'trumpets': { // a loose cluster of pale trumpets (pipe-weed)
      for (let i = 0; i < 7; i++) {
        const d = v3.norm(v3.add(dir, [b.j(0.8), b.r(-0.2, 0.4), b.j(0.8)]));
        const p = v3.add(tip, v3.mul(d, size * 1.4));
        b.tube([{ p: tip, r: 0.003, flex }, { p, r: 0.004, flex }], { group: 'leaf', cell: 'stem', color: lin(0x8aa060), sides: 3 });
        FLOWER.bell(b, p, d, size, { petals: 5, cell: 'p_round', c0, c1, open: 0.5, flare: 1.4, flex, len: 1.1, wid: 0.5 });
      }
      break;
    }
    case 'whorls': case 'spike': case 'bells': case 'raceme': case 'grape': case 'seedspike':
      if (scape) alongScape(b, sp, scape, open, c0, c1);
      break;
    default: FLOWER.tiny(b, tip, dir, size, { c0, c1, flex });
  }
}

/** Flowers hung along the top of a stem: whorls, spikes, racemes, bells. */
function alongScape(b, sp, pts, open, c0, c1) {
  const P = sp.p, size = P.bloomSize ?? P.floret ?? 0.02;
  if (P.bloom === 'spike') { // lavender: a dense spike at the end of a bare stalk
    const e = pathAt(pts, 0.999), L = P.spikeLen ?? 0.06;
    FLOWER.spikeCard(b, v3.sub(e.p, v3.mul(e.d, L * 0.15)), e.d, L, { c0, c1, flex: e.flex, wid: 0.35 });
    return;
  }
  if (P.bloom === 'whorls') { // sage: rings of hooded florets up the last part of the stem
    const n = P.whorls ?? 5, zone = Math.min(0.55, (P.spikeLen ?? 0.2) / Math.max(0.1, pts.length * 0.05));
    for (let i = 0; i < n; i++) {
      const t = 1 - zone + zone * (i / n), at = pathAt(pts, t), shown = i / n < open * 1.2 - 0.1;
      const k = 1 - i / n * 0.35, m = 5;
      for (let j = 0; j < m; j++) {
        const az = j / m * Math.PI * 2 + i * 0.6, out = v3.norm(v3.add(v3.mul(dirFrom(Math.PI / 2, az), 0.9), v3.mul(at.d, 0.5)));
        const p = v3.add(at.p, v3.mul(out, size * 0.4));
        if (shown) FLOWER.lipped(b, p, out, (P.floret ?? 0.015) * k, { c0, c1, flex: at.flex, ref: at.d });
        else bud(b, p, out, (P.floret ?? 0.015) * 0.5, mixc(lin(0x6a7a50), c0, 0.5), at.flex);
      }
    }
    return;
  }
  const n = P.florets ?? 12;
  const zone = P.bloom === 'grape' ? 0.4 : 0.5;
  for (let i = 0; i < n; i++) {
    const t = 1 - zone + zone * (i / n) * 0.97, at = pathAt(pts, t);
    const az = P.bloom === 'bells' ? b.j(0.8) + 0.6 : i * GOLD;
    const radial = dirFrom(Math.PI / 2, az);
    const opened = i / n < open * 1.15 - 0.15; // lower flowers open first
    if (P.bloom === 'bells') { // foxglove: pedicels then nodding tubes, all on one side
      const p = v3.add(at.p, v3.mul(radial, 0.012));
      const d = v3.norm(v3.add(radial, [0, -0.65, 0]));
      const s = size * (1 - i / n * 0.45);
      if (opened) FLOWER.bell(b, p, d, s, { petals: 5, cell: 'p_lily', c0, c1, open: 0.36, flare: 0.8, flex: at.flex, len: 1.2, wid: 0.55 });
      else bud(b, p, d, s * 0.5, mixc(lin(0x7a8a60), c0, 0.4), at.flex);
    } else if (P.bloom === 'grape') { // grape hyacinth: tiny urns packed close, pointing down
      const p = v3.add(at.p, v3.mul(radial, size * 0.7));
      const d = v3.norm(v3.add(radial, [0, -0.8, 0]));
      const col = i / n > 0.8 ? mixc(c1, [1, 1, 1], 0.2) : c0;
      FLOWER.bell(b, p, d, size * 1.6 * (1 - i / n * 0.4), { petals: 4, cell: 'p_round', c0: col, c1: mixc(col, [0.9, 0.9, 1], 0.5), open: 0.18, flare: -0.15, flex: at.flex, len: 0.9, wid: 0.9 });
    } else if (P.bloom === 'seedspike') { // dock: rusty clusters of seed
      const p = v3.add(at.p, v3.mul(radial, 0.02));
      FLOWER.head(b, p, at.d, 0.03 * (1 - i / n * 0.4), { cell: 'floret', c0: mixc(c0, [0.4, 0.2, 0.1], b.rand() * 0.4), flex: at.flex });
    } else { // raceme of stars on short pedicels (asphodel)
      const p = v3.add(at.p, v3.mul(radial, 0.015));
      const d = v3.norm(v3.add(radial, [0, 0.6, 0]));
      b.tube([{ p: at.p, r: 0.0015, flex: at.flex }, { p, r: 0.0012, flex: at.flex }], { group: 'leaf', cell: 'stem', color: lin(0x7a9050), sides: 3 });
      if (opened) FLOWER.star(b, p, d, size * (1 - i / n * 0.3), { petals: P.petals ?? 6, cell: P.petalCell, c0, c1, open: P.open ?? 1.3, cup: 0.2, centreColor: lin(0xe8a040), centreSize: 0.22, flex: at.flex });
      else bud(b, p, d, size * 0.3, mixc(lin(0x8a8a60), c0, 0.35), at.flex);
    }
  }
}

/** A flowering stalk rising from near `base`; returns its path. */
function scapeFrom(b, sp, base, lean, len, open) {
  const P = sp.p, az = b.r(0, Math.PI * 2);
  const d = v3.norm([Math.cos(az) * lean, 1, Math.sin(az) * lean]);
  const nodding = P.bloom === 'nodding';
  const pts = stemPath(b, base, d, len, 7, { r0: Math.max(0.0015, len * 0.012), r1: Math.max(0.001, len * 0.006), up: nodding ? 0 : 0.8, droop: nodding ? 2.5 / Math.max(0.1, len) : 0, wobble: 0.03, flex0: 0.002, flex1: len * 0.06 });
  b.tube(pts, { group: 'leaf', cell: 'stem', color: lin(P.stemColor ?? 0x6a8a44), color2: lin(P.stemColor ?? 0x7a9a50), sides: len > 0.3 ? 4 : 3 });
  const end = pathAt(pts, 0.999);
  bloomAt(b, sp, end.p, end.d, open, pts);
  return pts;
}

// ---------------------------------------------------------------- herbaceous forms

/** Leaves from the crown in a spiral, outer ones lying flatter, with stalks of flowers. */
function rosette(b, sp, g) {
  const P = sp.p, k = sizeOf(g), n = Math.max(3, Math.round(P.leaves * (0.3 + 0.7 * g) * b.dense)), col = leafCols(P, b);
  b.ao = (x, y, z) => 0.62 + 0.38 * Math.min(1, Math.hypot(x, z) / (sp.size[1] * 0.4 * k) + y / Math.max(0.05, sp.size[0] * k));
  for (let i = 0; i < n; i++) {
    const outer = 1 - i / n, az = i * GOLD + b.j(0.2);
    const tilt = Math.min(1.5, P.tilt * (0.55 + 0.6 * outer) + b.j(0.1));
    const len = P.leafLen * k * (0.6 + 0.4 * outer) * (1 + b.j(0.1));
    let base = [0, 0.005, 0], dir = dirFrom(tilt, az);
    if (P.petiole) { // a stalk first, the blade at its end
      const pl = P.petiole * k * (0.7 + 0.3 * outer);
      const pts = stemPath(b, base, dirFrom(tilt * 0.7, az), pl, 3, { r0: 0.0025 * Math.max(0.5, k), r1: 0.0018, droop: 0.4, flex1: 0.01 });
      b.tube(pts, { group: 'leaf', cell: 'stem', color: col.base, sides: 3 });
      const e = pathAt(pts, 0.999); base = e.p; dir = v3.norm(v3.add(e.d, [0, -0.2, 0]));
    }
    b.leafStrip(base, dir, horiz(dir), len, len * (P.leafWid / P.leafLen), {
      cell: P.leafCell, curl: (P.curl ?? 0.4) * (0.5 + 0.8 * outer) + b.j(0.15), fold: 0.18, segs: 4, out: UP, color: col.base, tip: col.tip, flex: 0.002, flutter: len * 0.08,
    });
  }
  if (P.bloom && g >= 0.6) {
    const open = sstep(0.6, 0.95, g), sc = Math.max(1, Math.round((P.scapes ?? 1) * (0.5 + 0.5 * open)));
    for (let i = 0; i < sc; i++) scapeFrom(b, sp, [b.j(0.02), 0, b.j(0.02)], P.scapes > 1 ? 0.25 + b.r(0, 0.35) : 0.03, (P.scape ?? 0.2) * (0.8 + 0.2 * k) * (1 + b.j(0.12)), open);
  }
}

/** Upright leafy stems: sages, marjoram, nettle, poppy, anemones. */
function herb(b, sp, g) {
  const P = sp.p;
  if (P.mound) return mound(b, sp, g);
  const k = sizeOf(g), col = leafCols(P, b), H = (P.stemLen ?? sp.size[0]) * k;
  const stems = Math.max(1, Math.round(P.stems * (0.35 + 0.65 * g) * b.dense));
  b.ao = (x, y, z) => 0.55 + 0.45 * Math.min(1, y / Math.max(0.05, H) * 1.3 + Math.hypot(x, z) / Math.max(0.05, sp.size[1] * k * 0.6) * 0.4);
  if (P.basal) { // a ring of leaves at the foot
    const n = Math.round(P.basal * (0.4 + 0.6 * g) * b.dense);
    for (let i = 0; i < n; i++) {
      const az = i * GOLD, dir = dirFrom(1.1 + b.j(0.2), az), len = P.leafLen * 1.3 * k;
      const pts = stemPath(b, [0, 0, 0], dirFrom(0.7, az), len * 0.6, 2, { r0: 0.002, r1: 0.0015, droop: 0.3, flex1: 0.01 });
      b.tube(pts, { group: 'leaf', cell: 'stem', color: col.base, sides: 3 });
      b.leafStrip(pathAt(pts, 0.999).p, dir, horiz(dir), len, len * (P.leafWid / P.leafLen), { cell: P.leafCell, curl: 0.5, fold: 0.15, out: UP, color: col.base, tip: col.tip, flex: 0.004, flutter: 0.006 });
    }
  }
  const open = P.bloom ? sstep(0.6, 0.95, g) : 0;
  for (let s = 0; s < stems; s++) {
    const az = s * GOLD + b.j(0.3), lean = (P.spread ?? 0.4) * (stems > 1 ? b.r(0.4, 1.1) : 0.1);
    const base = [Math.cos(az) * 0.01 * stems * k, 0, Math.sin(az) * 0.01 * stems * k];
    const len = H * (stems > 1 ? b.r(0.75, 1.05) : 1);
    const r0 = Math.max(0.0015, len * 0.005);
    const pts = stemPath(b, base, [Math.cos(az) * lean, 1, Math.sin(az) * lean], len, 7, { r0, r1: r0 * 0.5, up: 1.2, wobble: 0.04, flex0: 0.001, flex1: len * 0.08 });
    const stemCol = mixc(lin(P.leaf), [0.25, 0.3, 0.12], 0.3);
    b.tube(pts, { group: 'leaf', cell: 'stem', color: stemCol, color2: lin(P.leaf), sides: len > 0.4 ? 4 : 3 });
    const nodes = P.pairs ? Math.max(1, Math.round(P.pairs * (0.4 + 0.6 * g))) : (P.alt ? Math.round(P.alt * (0.4 + 0.6 * g)) : 0);
    leafNodes(b, P, pts, nodes, 0.06, 0.85, az, Math.max(0.5, k), col, 0.55);
    if (P.whorl) { // a ruff of leaves just below the flower (anemones)
      const at = pathAt(pts, 0.7);
      for (let j = 0; j < P.whorl; j++) {
        const d = v3.norm(v3.add(dirFrom(Math.PI / 2, az + j / P.whorl * Math.PI * 2), [0, 0.3, 0]));
        b.leafStrip(at.p, d, horiz(d), P.leafLen * k, P.leafWid * k, { cell: P.leafCell, curl: 0.5, fold: 0.1, out: UP, color: col.base, tip: col.tip, flex: at.flex });
      }
    }
    if (P.bloom && g >= 0.6) { const e = pathAt(pts, 0.999); bloomAt(b, sp, e.p, e.d, open, pts); }
  }
}

/** Leaves at nodes along a stem, opposite (P.pairs) or alternate, shrinking upward. */
function leafNodes(b, P, pts, nodes, t0, t1, az, k, col, shrinkBy) {
  for (let i = 0; i < nodes; i++) {
    const t = t0 + (t1 - t0) * (i + 0.5) / nodes, at = pathAt(pts, t);
    const len = P.leafLen * k * (1 - shrinkBy * (i / nodes)) * (1 + b.j(0.1));
    const per = P.pairs ? 2 : 1;
    for (let j = 0; j < per; j++) {
      const a2 = P.pairs ? (i % 2) * Math.PI / 2 + j * Math.PI + az : i * GOLD + az;
      const d = v3.norm(v3.add(dirFrom(Math.PI / 2, a2), v3.mul(at.d, 0.55 + b.r(0, 0.3))));
      b.leafStrip(at.p, d, horiz(d), len, len * (P.leafWid / P.leafLen), { cell: P.leafCell, curl: 0.55 + b.j(0.25), fold: 0.25, segs: 3, out: UP, color: col.base, tip: col.tip, flex: at.flex, flutter: len * 0.12 });
    }
  }
}

/**
 * A mound of leafy shoots from a woody crown, with flower stalks rising out of
 * it (sages, marjoram, lavender, nettle).
 */
function mound(b, sp, g) {
  const P = sp.p, k = sizeOf(g), col = leafCols(P, b), H = sp.size[0] * k, W = sp.size[1] * k;
  const shoots = Math.max(2, Math.round(P.stems * (0.3 + 0.7 * g) * b.dense));
  const leafyH = H * (P.leafy ?? 0.5);
  b.ao = (x, y, z) => {
    const d = Math.hypot(x / Math.max(0.03, W * 0.5), (y - leafyH * 0.4) / Math.max(0.03, leafyH * 0.7), z / Math.max(0.03, W * 0.5));
    return 0.45 + 0.55 * Math.min(1, Math.pow(d, 1.3));
  };
  b.crown = { c: [0, leafyH * 0.2, 0], k: 0.3 };
  const open = P.bloom ? sstep(0.6, 0.95, g) : 0;
  const woody = mixc(lin(0x7a6a50), lin(P.leaf), 0.25);
  for (let s = 0; s < shoots; s++) {
    const az = s * GOLD + b.j(0.3), outer = Math.sqrt((s + 0.5) / shoots);
    const lean = 0.25 + outer * (P.spread ?? 0.6) * 1.1;
    const base = [Math.cos(az) * W * 0.06, 0, Math.sin(az) * W * 0.06];
    const len = Math.max(0.03, leafyH * b.r(0.75, 1.15) / Math.cos(Math.min(1.2, lean * 0.8)));
    const r0 = Math.max(0.0015, len * 0.012);
    const pts = stemPath(b, base, [Math.cos(az) * Math.sin(lean), Math.cos(lean), Math.sin(az) * Math.sin(lean)], len, 5, { r0, r1: r0 * 0.5, up: 2.2, wobble: 0.05, flex0: 0.001, flex1: len * 0.06 });
    b.tube(pts, { group: 'leaf', cell: 'stem', color: P.woody ? woody : scalec(lin(P.leaf), 0.8), color2: lin(P.leaf), sides: 3 });
    if (P.sprig) { // dense needle-leaves: sprig cards along the shoot
      const n = Math.max(2, Math.round((P.pairs ?? 6) * 0.6));
      for (let i = 0; i < n; i++) {
        const at = pathAt(pts, 0.15 + 0.85 * i / n), d = v3.norm(v3.add(at.d, v3.mul(dirFrom(Math.PI / 2, az + i * GOLD), 0.6)));
        const L = P.sprigLen * Math.max(0.6, k) * b.r(0.8, 1.15);
        b.card(at.p, d, horiz(d), L, L * 0.45, { cell: P.sprig, out: v3.norm([d[0], 0.6, d[2]]), color: col.base, tip: col.tip, flex: at.flex, flutter: 0.004, jitter: 0.1 });
      }
    } else {
      const nodes = Math.max(2, Math.round((P.pairs ?? 6) * (0.5 + 0.5 * g)));
      leafNodes(b, P, pts, nodes, 0.12, 1.0, az, Math.max(0.6, k), col, 0.35);
    }
    // a flowering stalk from this shoot's tip, on some shoots
    if (P.bloom && g >= 0.6 && (s % (P.flowerEvery ?? 3) === 0)) {
      const e = pathAt(pts, 0.999);
      const slen = (P.stalk ?? (H - e.p[1])) * b.r(0.85, 1.1) * (P.stalk ? k : 1);
      if (slen < 0.03) continue;
      const st = stemPath(b, e.p, v3.norm(v3.add(e.d, [0, 1.5, 0])), slen, 6, { r0: r0 * 0.6, r1: r0 * 0.35, up: 1.0, wobble: 0.03, flex0: e.flex, flex1: e.flex + slen * 0.12 });
      b.tube(st, { group: 'leaf', cell: 'stem', color: scalec(lin(P.leaf), 0.85), sides: 3 });
      if (P.bloom !== 'spike') leafNodes(b, { ...P, leafLen: P.leafLen * 0.55, leafWid: P.leafWid * 0.55 }, st, 2, 0.05, 0.3, az + 0.8, k, col, 0.3);
      const end = pathAt(st, 0.999);
      bloomAt(b, sp, end.p, end.d, open, st);
      if (P.bloom === 'heads') for (let j = 0; j < 2; j++) { // marjoram: a loose cluster of heads
        const at = pathAt(st, 0.75 + j * 0.1), d = v3.norm(v3.add(dirFrom(Math.PI / 2, az + j * 2.5), [0, 1.2, 0]));
        const tip = v3.add(at.p, v3.mul(d, 0.04 * k));
        b.tube([{ p: at.p, r: r0 * 0.3, flex: at.flex }, { p: tip, r: r0 * 0.25, flex: at.flex }], { group: 'leaf', cell: 'stem', color: scalec(lin(P.leaf), 0.85), sides: 3 });
        bloomAt(b, sp, tip, d, open);
      }
    }
  }
}

/** Strap leaves arching from a bulb, and stalks of flowers. */
function bulb(b, sp, g) {
  const P = sp.p, k = sizeOf(g), col = leafCols(P, b), n = Math.max(2, Math.round(P.leaves * (0.4 + 0.6 * g) * b.dense));
  b.ao = (x, y, z) => 0.6 + 0.4 * Math.min(1, y / Math.max(0.05, P.leafLen * k * 0.6));
  for (let i = 0; i < n; i++) {
    const az = i * GOLD + b.j(0.3), tilt = 0.15 + b.r(0, 0.45), len = P.leafLen * k * b.r(0.7, 1.1);
    const d = dirFrom(tilt, az);
    b.leafStrip([b.j(0.01), 0, b.j(0.01)], d, horiz(d), len, P.leafWid * Math.max(0.6, k), { cell: P.leafCell, curl: (P.arch ?? 1) * b.r(0.6, 1.3), fold: 0.3, segs: 6, across: 2, out: UP, color: col.base, tip: col.tip, flex: 0.002, flutter: len * 0.05, twist: b.j(0.4) });
  }
  if (P.bloom && g >= 0.6) {
    const open = sstep(0.6, 0.95, g), sc = Math.max(1, Math.round((P.scapes ?? 1) * (0.5 + 0.5 * open)));
    for (let i = 0; i < sc; i++) {
      const pts = scapeFrom(b, sp, [b.j(0.015), 0, b.j(0.015)], 0.08 + b.r(0, 0.2), (P.scape ?? 0.3) * (0.75 + 0.25 * k) * (1 + b.j(0.1)), open);
      if (P.branchy && P.bloom === 'raceme') { // asphodel: side branches of the spike
        for (let j = 0; j < 2; j++) {
          const at = pathAt(pts, 0.55 + j * 0.1), d = v3.norm(v3.add(dirFrom(0.6, b.r(0, 6.28)), [0, 0.4, 0]));
          const side = stemPath(b, at.p, d, (P.scape ?? 0.5) * 0.35, 4, { r0: 0.002, r1: 0.0015, up: 1.2, flex0: at.flex, flex1: at.flex + 0.03 });
          b.tube(side, { group: 'leaf', cell: 'stem', color: lin(0x6a8a44), sides: 3 });
          alongScape(b, { p: { ...P, florets: Math.round((P.florets ?? 12) * 0.45) } }, side, open, lin(P.flower), lin(P.flower2 ?? P.flower));
        }
      }
    }
  }
}

/** A lily: one tall leafy stem with trumpets at the top. */
function lily(b, sp, g) {
  const P = sp.p, k = sizeOf(g), col = leafCols(P, b), H = P.stemLen * k;
  b.ao = (x, y) => 0.6 + 0.4 * Math.min(1, y / Math.max(0.05, H * 0.5));
  const pts = stemPath(b, [0, 0, 0], [b.j(0.08), 1, b.j(0.08)], H, 8, { r0: 0.005 * Math.max(0.6, k), r1: 0.003, up: 0.6, wobble: 0.02, flex1: H * 0.06 });
  b.tube(pts, { group: 'leaf', cell: 'stem', color: col.base, color2: col.tip, sides: 4 });
  const n = Math.round((P.whorled ? 5 : 22) * (0.4 + 0.6 * g) * b.dense);
  for (let i = 0; i < n; i++) {
    const t = 0.05 + 0.7 * i / n, at = pathAt(pts, t);
    const per = P.whorled ? 6 : 1;
    for (let j = 0; j < per; j++) {
      const az = P.whorled ? j / per * Math.PI * 2 + i : i * GOLD, d = v3.norm(v3.add(dirFrom(Math.PI / 2, az), v3.mul(at.d, P.whorled ? 0.3 : 1.1)));
      const len = P.leafLen * Math.max(0.5, k) * (1 - 0.4 * t);
      b.leafStrip(at.p, d, horiz(d), len, P.leafWid * Math.max(0.6, k), { cell: 'lanceolate', curl: 0.5, fold: 0.25, out: UP, color: col.base, tip: col.tip, flex: at.flex, flutter: 0.004 });
    }
  }
  if (g >= 0.6) {
    const open = sstep(0.6, 0.95, g), nf = Math.max(1, Math.round(P.flowers * (0.4 + 0.6 * open)));
    const c0 = lin(P.flower), c1 = lin(P.flower2 ?? P.flower);
    for (let i = 0; i < nf; i++) {
      const at = pathAt(pts, 0.82 + 0.17 * i / nf), az = i * GOLD;
      const pd = v3.norm(v3.add(dirFrom(Math.PI / 2, az), [0, P.nod ? -0.2 : 0.5, 0]));
      const pl = P.nod ? 0.07 : 0.05, tip = v3.add(at.p, v3.mul(pd, pl));
      b.tube([{ p: at.p, r: 0.002, flex: at.flex }, { p: tip, r: 0.0018, flex: at.flex }], { group: 'leaf', cell: 'stem', color: col.tip, sides: 3 });
      const face = P.nod ? v3.norm([pd[0] * 0.3, -1, pd[2] * 0.3]) : v3.norm(v3.add(pd, [0, 0.1, 0]));
      if (open * nf > i) FLOWER.trumpet(b, tip, face, P.bloomSize, { cell: P.cell, c0, c1, recurve: P.recurve, flex: at.flex });
      else bud(b, tip, face, P.bloomSize * 0.5, mixc(col.tip, c0, 0.5), at.flex);
    }
  }
}

/** Iris: fans of flat swords, and flowering stems. */
function iris(b, sp, g) {
  const P = sp.p, k = sizeOf(g), col = leafCols(P, b), fans = Math.max(1, Math.round(P.fans * (0.4 + 0.6 * g) * b.dense));
  b.ao = (x, y) => 0.62 + 0.38 * Math.min(1, y / Math.max(0.05, P.leafLen * k * 0.5));
  for (let f = 0; f < fans; f++) {
    const az = f * GOLD, base = [Math.cos(az) * 0.05 * (f ? 1 : 0), 0, Math.sin(az) * 0.05 * (f ? 1 : 0)];
    const plane = dirFrom(Math.PI / 2, az + Math.PI / 2); // the fan's plane holds `plane` and up
    const n = 6;
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * 2 - 1, d = v3.norm(v3.add([0, 1, 0], v3.mul(plane, s * 0.35)));
      const len = P.leafLen * k * (1 - Math.abs(s) * 0.35) * (1 + b.j(0.08));
      const side = v3.norm(v3.cross(d, v3.cross(plane, [0, 1, 0]))); // the blade faces sideways out of the fan
      b.leafStrip(base, d, plane, len, P.leafWid * Math.max(0.6, k), { cell: 'linear', curl: Math.abs(s) * 0.5 + b.r(0, 0.25), fold: 0.08, segs: 5, out: side, color: col.base, tip: col.tip, flex: 0.002, flutter: len * 0.04 });
    }
  }
  if (g >= 0.6) {
    const open = sstep(0.6, 0.95, g), c0 = lin(P.flower), c1 = lin(P.flower2 ?? P.flower);
    for (let i = 0; i < Math.max(1, Math.round(P.flowers * open)); i++) {
      const pts = stemPath(b, [b.j(0.04), 0, b.j(0.04)], [b.j(0.15), 1, b.j(0.15)], P.leafLen * k * 0.95, 5, { r0: 0.005, r1: 0.004, up: 0.5, flex1: 0.03 });
      b.tube(pts, { group: 'leaf', cell: 'stem', color: col.base, sides: 4 });
      const e = pathAt(pts, 0.999);
      if (open > 0.5) FLOWER.iris(b, e.p, e.d, P.bloomSize, { c0, c1, flex: e.flex });
      else bud(b, e.p, e.d, P.bloomSize * 0.4, mixc(col.tip, c0, 0.4), e.flex);
    }
  }
}

/** A creeping mat of sprigs (thyme, stonecrop). */
function mat(b, sp, g) {
  const P = sp.p, k = sizeOf(g), col = leafCols(P, b), R = sp.size[1] / 2 * k;
  const n = Math.max(6, Math.round(P.sprigs * (0.3 + 0.7 * g) * b.q * b.dense));
  b.ao = (x, y, z) => 0.6 + 0.4 * Math.min(1, y / Math.max(0.02, sp.size[0] * k) * 1.2);
  if (P.carpet !== false) { // a low woven carpet under the sprigs, so the mat reads close
    for (let i = 0; i < 5; i++) {
      const az = i * GOLD, d0 = i ? R * 0.45 : 0, c = [Math.cos(az) * d0, 0.006 + i * 0.002, Math.sin(az) * d0], s0 = R * (i ? 1.1 : 1.5), a = b.r(0, 6.28), d = [Math.cos(a), 0, Math.sin(a)];
      b.card(v3.sub(c, v3.mul(d, s0 / 2)), d, horiz(d), s0, s0, { cell: 'moss', out: UP, color: scalec(col.base, 0.8), tip: col.tip, flex: 0, flutter: 0, jitter: 0.1 });
    }
  }
  for (let i = 0; i < n; i++) {
    const az = i * GOLD + b.j(0.2), d0 = Math.sqrt((i + 0.5) / n) * R;
    const base = [Math.cos(az) * d0, 0, Math.sin(az) * d0];
    const tilt = (P.upright ?? 0.5) * (1.2 - d0 / Math.max(0.01, R) * 0.5) + b.j(0.2);
    const d = v3.norm([Math.cos(az + b.j(0.6)) * (1 - tilt * 0.6), 0.25 + tilt, Math.sin(az + b.j(0.6)) * (1 - tilt * 0.6)]);
    const len = P.sprigLen * Math.max(0.6, k) * b.r(0.8, 1.2);
    b.card(base, d, horiz(d), len, len * 0.6, { cell: P.cell, out: UP, color: col.base, tip: col.tip, flex: 0.001, flutter: 0.002, jitter: 0.12 });
  }
  if (P.bloom && g >= 0.6) {
    const open = sstep(0.6, 0.95, g), nb = Math.round(P.blooms * open * (0.5 + 0.5 * k));
    for (let i = 0; i < nb; i++) {
      const az = i * GOLD * 1.3, d0 = Math.sqrt(b.rand()) * R * 0.9, h = sp.size[0] * k * (0.6 + b.r(0, 0.6)) * (1 - d0 / R * 0.5);
      bloomAt(b, sp, [Math.cos(az) * d0, h, Math.sin(az) * d0], v3.norm([b.j(0.3), 1, b.j(0.3)]), open);
    }
  }
}

/** Saxifrage: tight rosettes in a cushion, and fine stalks of tiny stars. */
function cushion(b, sp, g) {
  const P = sp.p, k = sizeOf(g), col = leafCols(P, b), R = sp.size[1] / 2 * k;
  const nr = Math.max(1, Math.round(P.rosettes * (0.3 + 0.7 * g) * b.dense));
  b.ao = (x, y) => 0.65 + 0.35 * Math.min(1, y / 0.03);
  for (let r = 0; r < nr; r++) {
    const az = r * GOLD, d0 = r ? Math.sqrt(r / nr) * R * 0.8 : 0, c = [Math.cos(az) * d0, 0.01 * (1 - d0 / Math.max(0.01, R)), Math.sin(az) * d0];
    for (let i = 0; i < 14; i++) {
      const a = i * GOLD, d = dirFrom(0.5 + (i / 14) * 0.8, a), len = 0.03 * Math.max(0.6, k) * (0.6 + 0.4 * i / 14);
      b.leafStrip(c, d, horiz(d), len, len * 0.35, { cell: 'myrtle', curl: -0.3, fold: 0.3, segs: 2, out: UP, color: col.base, tip: col.tip, flex: 0, flutter: 0.001 });
    }
  }
  if (g >= 0.6) {
    const open = sstep(0.6, 0.95, g), c0 = lin(P.flower);
    for (let i = 0; i < Math.round(P.stalks * open); i++) {
      const az = i * GOLD, base = [Math.cos(az) * R * 0.4, 0.01, Math.sin(az) * R * 0.4];
      const pts = stemPath(b, base, [Math.cos(az) * 0.25, 1, Math.sin(az) * 0.25], sp.size[0] * b.r(0.7, 1), 4, { r0: 0.0012, r1: 0.0008, up: 0.5, flex1: 0.02 });
      b.tube(pts, { group: 'leaf', cell: 'stem', color: lin(0x8a7a50), sides: 3 });
      for (let j = 0; j < 5; j++) {
        const at = pathAt(pts, 0.65 + j * 0.07), d = v3.norm(v3.add(dirFrom(1.2, az + j * 2.1), [0, 0.6, 0]));
        const p = v3.add(at.p, v3.mul(d, 0.012));
        FLOWER.star(b, p, v3.norm(v3.add(d, [0, 0.6, 0])), 0.011, { petals: 5, cell: 'p_round', c0, open: 1.4, cup: 0.1, centreColor: lin(0xf0d070), centreSize: 0.25, flex: at.flex });
      }
    }
  }
}

/** Ferns: arching fronds round young fiddleheads. */
function fern(b, sp, g) {
  const P = sp.p, k = sizeOf(g), col = leafCols(P, b), n = Math.max(2, Math.round(P.fronds * (0.3 + 0.7 * g) * b.dense));
  b.ao = (x, y, z) => 0.5 + 0.5 * Math.min(1, Math.hypot(x, z) / Math.max(0.05, P.len * k * 0.6) + y / Math.max(0.05, P.len * k));
  for (let i = 0; i < n; i++) {
    const az = i * GOLD + b.j(0.2), tilt = 0.35 + b.r(0, 0.45), d = dirFrom(tilt, az), len = P.len * k * b.r(0.75, 1.1);
    b.leafStrip([b.j(0.02), 0, b.j(0.02)], d, horiz(d), len, P.wid * k * b.r(0.85, 1.1), { cell: 'fern', curl: 1.0 + b.r(0, 0.5), fold: 0.12, cup: -0.1, segs: 6, across: 2, out: UP, color: col.base, tip: col.tip, flex: 0.003, flutter: len * 0.05 });
  }
  const young = Math.round((P.young ?? 3) * (g > 0.3 ? 1 : 0.4));
  for (let i = 0; i < young; i++) { // fiddleheads, still coiled
    const az = i * GOLD * 1.7, d = v3.norm([Math.cos(az) * 0.15, 1, Math.sin(az) * 0.15]), len = P.len * 0.35 * k;
    b.card([b.j(0.02), 0, b.j(0.02)], d, horiz(d), len, len * 0.6, { cell: 'fern_young', out: dirFrom(Math.PI / 2, az), color: mixc(col.tip, [0.35, 0.4, 0.15], 0.3), flex: 0.003, flutter: 0.004 });
  }
}

/** A tussock of coarse blades with nodding seed heads. */
function grass(b, sp, g) {
  const P = sp.p, k = sizeOf(g), col = leafCols(P, b), n = Math.max(4, Math.round(P.blades * (0.3 + 0.7 * g) * b.dense));
  b.ao = (x, y) => 0.55 + 0.45 * Math.min(1, y / Math.max(0.05, P.len * k * 0.7));
  for (let i = 0; i < n; i++) {
    const az = i * GOLD, d = dirFrom(0.1 + b.r(0, 0.5), az), len = P.len * k * b.r(0.6, 1.1);
    b.leafStrip([b.j(0.04 * k), 0, b.j(0.04 * k)], d, horiz(d), len, 0.012, { cell: 'grass', curl: b.r(0.4, 1.4), fold: 0.3, segs: 4, across: 1, out: UP, color: col.base, tip: mixc(col.tip, [0.5, 0.45, 0.25], 0.3), flex: 0.002, flutter: len * 0.06, twist: b.j(0.6) });
  }
  if (g > 0.5) for (let i = 0; i < Math.round(P.heads * g); i++) {
    const az = i * GOLD * 1.3, pts = stemPath(b, [b.j(0.03), 0, b.j(0.03)], [Math.cos(az) * 0.2, 1, Math.sin(az) * 0.2], P.len * k * 1.15, 5, { r0: 0.0015, r1: 0.001, droop: 0.4, flex1: 0.06 });
    b.tube(pts, { group: 'leaf', cell: 'stem', color: lin(0x8a9a5a), sides: 3 });
    const e = pathAt(pts, 0.98);
    b.card(e.p, v3.norm(v3.add(e.d, [0, -0.3, 0])), horiz(e.d), 0.16 * k, 0.06, { cell: 'grass_head', out: dirFrom(Math.PI / 2, az), color: lin(0xb0a878), flex: e.flex, flutter: 0.01 });
  }
}

/** Ivy over the ground: runners with leaves turned up to the light. */
function ivy(b, sp, g) {
  const P = sp.p, col = leafCols(P, b), R = sp.size[1] / 2 * (0.3 + 0.7 * g), n = Math.max(3, Math.round(P.runners * (0.3 + 0.7 * g) * b.dense));
  b.ao = (x, y, z) => 0.6 + 0.4 * Math.min(1, y / 0.15);
  for (let i = 0; i < n; i++) {
    const az = i * GOLD, len = R * b.r(0.6, 1.1);
    const pts = stemPath(b, [0, 0.01, 0], [Math.cos(az), 0.02, Math.sin(az)], len, 6, { r0: 0.004, r1: 0.002, wobble: 0.15, flex1: 0.005 });
    pts.forEach((q) => { q.p = [q.p[0], 0.015, q.p[2]]; });
    b.tube(pts, { group: 'leaf', cell: 'stem', color: lin(0x5a4a34), sides: 3 });
    const m = Math.round(len * 22);
    for (let j = 0; j < m; j++) {
      const at = pathAt(pts, (j + 0.5) / m), a = az + (j % 2 ? 1.3 : -1.3) + b.j(0.5);
      const pd = dirFrom(0.9, a), base = v3.add(at.p, v3.mul(pd, 0.03));
      const d = v3.norm([Math.cos(a) * 0.5, 0.75 + b.j(0.2), Math.sin(a) * 0.5]), L = b.r(0.045, 0.075);
      b.tube([{ p: at.p, r: 0.0015 }, { p: base, r: 0.0012 }], { group: 'leaf', cell: 'stem', color: lin(0x4a5a30), sides: 3 });
      b.leafStrip(base, d, horiz(d), L, L * 0.95, { cell: 'ivy', curl: 0.5, fold: 0.1, segs: 2, out: UP, color: col.base, tip: mixc(col.tip, [0.1, 0.2, 0.05], 0.2), flex: 0.002, flutter: 0.004, jitter: 0.15 });
    }
  }
}

/** Bramble: arching canes that root at the tips, trifoliate leaves, a few flowers. */
function bramble(b, sp, g) {
  const P = sp.p, col = leafCols(P, b), k = 0.3 + 0.7 * g, n = Math.max(2, Math.round(P.canes * k));
  const H = sp.size[0] * (0.5 + 0.5 * g), R = sp.size[1] / 2 * (0.4 + 0.6 * g);
  b.ao = (x, y, z) => 0.45 + 0.55 * Math.min(1, y / Math.max(0.1, H) * 0.8 + Math.hypot(x, z) / R * 0.4);
  for (let i = 0; i < n; i++) {
    const az = i * GOLD + b.j(0.4), reach = R * b.r(0.6, 1.15), rise = H * b.r(0.6, 1.1);
    const pts = [];
    for (let s = 0; s <= 10; s++) { // a lopsided arch from the crown out to where it touches down
      const t = s / 10, x = reach * t, y = rise * Math.sin(Math.PI * Math.pow(t, 0.75)) - 0.05 * t;
      pts.push({ p: [Math.cos(az) * x + b.j(0.03), Math.max(0.01, y), Math.sin(az) * x + b.j(0.03)], r: 0.009 * (1 - t * 0.6) * (0.7 + 0.3 * k), flex: 0.002 + 0.06 * Math.sin(Math.PI * t) });
    }
    b.tube(pts, { group: 'leaf', cell: 'stem', color: lin(0x6a3a3a), color2: lin(0x5a4a30), sides: 4 });
    for (let j = 0; j < 9; j++) {
      const at = pathAt(pts, 0.12 + j / 9 * 0.85), a = az + (j % 2 ? 1.5 : -1.5);
      const d = v3.norm([Math.cos(a) * 0.6 + at.d[0] * 0.4, 0.6, Math.sin(a) * 0.6 + at.d[2] * 0.4]);
      const L = b.r(0.11, 0.16);
      b.leafStrip(at.p, d, horiz(d), L, L * 0.95, { cell: 'bramble', curl: 0.6, fold: 0.15, out: UP, color: col.base, tip: col.tip, flex: at.flex, flutter: 0.008, jitter: 0.12 });
    }
    if (g > 0.6 && b.rand() < 0.5) {
      const at = pathAt(pts, 0.5);
      FLOWER.star(b, v3.add(at.p, [0, 0.03, 0]), [0, 1, 0], 0.03, { petals: 5, cell: 'p_round', c0: lin(P.flower), open: 1.3, cup: 0.15, centreColor: lin(0xd8d0a0), flex: at.flex });
    }
  }
}

/** Water lily: pads flat on the water, flowers sitting among them. */
function waterlily(b, sp, g) {
  const P = sp.p, k = sizeOf(g), n = Math.max(2, Math.round(P.pads * (0.3 + 0.7 * g))), col = lin(0x3e6a2a);
  for (let i = 0; i < n; i++) {
    const az = i * GOLD, d0 = Math.sqrt((i + 0.5) / n) * 0.5 * k, s = 0.13 * Math.max(0.6, k) * b.r(0.8, 1.2);
    const c = [Math.cos(az) * d0, 0.005, Math.sin(az) * d0], a = b.r(0, 6.28), d = [Math.cos(a), 0, Math.sin(a)];
    b.leafStrip(v3.sub(c, v3.mul(d, s / 2)), d, horiz(d), s, s, { cell: 'round', segs: 2, across: 2, cup: -0.02, out: UP, color: scalec(col, 0.8), tip: col, flex: 0, flutter: 0.002, jitter: 0.12 });
  }
  if (g >= 0.6) {
    const open = sstep(0.6, 0.95, g);
    for (let i = 0; i < Math.max(1, Math.round(P.flowers * open)); i++) {
      const az = i * GOLD * 2 + 1, d0 = 0.2 * k, c = [Math.cos(az) * d0, 0.02, Math.sin(az) * d0];
      FLOWER.star(b, c, [0, 1, 0], P.bloomSize, { petals: 12, rings: 2, cell: 'p_point', c0: lin(P.flower), c1: lin(P.flower2), open: 1.1, cup: 0.3, curl: 0.1, centreCell: 'stamens', centreColor: lin(0xf0d040), centreSize: 0.3, flex: 0 });
    }
  }
}

// ---------------------------------------------------------------- woody forms

/**
 * A branching woody plant. Returns the twig tips and twig paths for leaves.
 * `o`: { stems, height, lean, r0, levels: [children per branch at each level],
 *        angle, up, droop, arch, wobble, bark, barkColor, lobe }
 */
function branching(b, o) {
  const tips = [], twigs = [];
  const H = o.height;
  const flexAt = (p) => o.sway * Math.pow(Math.max(0, p[1]) / H, 1.6);
  const grow = (level, start, dir, len, r, parentFlex) => {
    const n = Math.max(3, Math.round(len / (o.seg ?? 0.3) * (level ? 0.7 : 1)) + 1);
    const pts = [];
    let p = start, d = dir;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const rr = r * (1 - t * (level === 0 ? 0.65 : 0.8));
      pts.push({ p, r: Math.max(0.002, rr), flex: flexAt(p), lobe: level === 0 ? o.lobe : null });
      const w = (o.wobble ?? 0.15) * (level ? 1.3 : 1);
      const archPull = o.arch ? -o.arch * t * (level ? 1.4 : 1) : 0;
      d = v3.norm([d[0] + b.j(w), d[1] + (o.up ?? 0.2) * (level ? 0.6 : 1) - (o.droop ?? 0) * t * level + archPull, d[2] + b.j(w)]);
      p = v3.add(p, v3.mul(d, len / n));
    }
    const sides = Math.max(3, Math.min(level ? 6 : 10, Math.round(r * 120 + 3)));
    if (r > (o.minR ?? 0.003)) b.tube(pts, { bark: BARK[o.bark ?? 'smooth'], color: o.barkCol, color2: o.barkCol2 ?? o.barkCol, sides });
    else b.tube(pts, { group: 'leaf', cell: 'stem', color: o.barkCol2 ?? o.barkCol, sides: 3 });
    const kids = o.levels[level] ?? 0;
    if (!kids) { twigs.push(pts); tips.push(pathAt(pts, 0.999)); return; }
    twigs.push(pts);
    for (let i = 0; i < kids; i++) {
      const t = (o.from ?? 0.3) + (1 - (o.from ?? 0.3)) * (i + b.r(0.2, 0.8)) / kids;
      const at = pathAt(pts, t);
      const az = i * GOLD * (o.opposite ? 1 : 1) + b.r(0, 0.5);
      const perp = v3.rot(v3.perp(at.d), at.d, az);
      const ang = (o.angle ?? 0.7) * b.r(0.75, 1.25);
      const cd = v3.norm(v3.add(v3.mul(at.d, Math.cos(ang)), v3.mul(perp, Math.sin(ang))));
      const shape = o.shape ? o.shape(t, level) : (1 - t * 0.5);
      const clen = len * (o.ratio ?? 0.55) * shape * b.r(0.8, 1.15);
      if (clen < 0.02) continue;
      grow(level + 1, at.p, cd, clen, Math.max(0.0015, at.r * (o.rRatio ?? 0.6)), at.flex);
    }
  };
  for (let s = 0; s < o.stems; s++) {
    const az = s * GOLD + b.r(0, 1), lean = (o.lean ?? 0.3) * (o.stems > 1 ? b.r(0.6, 1.2) : b.r(0, 0.5));
    const base = o.stems > 1 ? [Math.cos(az) * (o.baseR ?? 0.03), 0, Math.sin(az) * (o.baseR ?? 0.03)] : [0, 0, 0];
    grow(0, [base[0], -0.05, base[2]], v3.norm([Math.cos(az) * lean, 1, Math.sin(az) * lean]), o.stemLen * (o.stems > 1 ? b.r(0.75, 1.05) : 1), o.r0 * (o.stems > 1 ? b.r(0.7, 1) : 1), 0);
  }
  return { tips, twigs };
}

/** Shrubs: many stems, branching twice, leaves single or as sprays. */
function shrub(b, sp, g) {
  const P = sp.p, k = sizeOf(g), H = P.height * k, W = P.spread * k;
  const stems = Math.max(1, Math.round(P.stems * (0.35 + 0.65 * g)));
  const up = P.upright ?? 0.5;
  b.ao = (x, y, z) => {
    const d = Math.hypot(x / Math.max(0.1, W * 0.5), (y - H * 0.55) / Math.max(0.1, H * 0.55), z / Math.max(0.1, W * 0.5));
    return 0.42 + 0.58 * Math.min(1, Math.pow(d, 1.4)) * (0.8 + 0.2 * Math.min(1, y / H));
  };
  b.crown = { c: [0, H * 0.4, 0], k: 0.35 };
  const levels = g < 0.25 ? [Math.max(2, Math.round(P.levels[0] * 0.5)), 0] : g < 0.5 ? [P.levels[0], Math.round(P.levels[1] * 0.5)] : P.levels;
  const { tips, twigs } = branching(b, {
    stems, height: H, stemLen: H * (P.twiggy ? 1.0 : 0.95), r0: Math.max(0.004, 0.012 * Math.pow(H, 0.9) * (P.twiggy ? 0.5 : 1)), lean: (1 - up) * 0.9 + 0.15,
    levels: P.twiggy ? [P.levels[0], 0] : levels, angle: P.twiggy ? 0.35 : 0.85, ratio: P.twiggy ? 0.6 : 0.55, up: P.twiggy ? up * 0.3 : up * 0.12, arch: P.arch, droop: P.droop ?? 0.2, wobble: 0.16,
    bark: P.bark, barkCol: scalec(lin(P.barkColor), 1.1), barkCol2: scalec(lin(P.barkColor), 1.25), sway: 0.03 + H * 0.02, seg: Math.max(0.08, H / 10), from: 0.25, baseR: 0.04 * W,
  });
  if (P.core) b.core([0, H * 0.5, 0], W * 0.32, H * 0.38, W * 0.32, scalec(lin(P.core), 1));
  // leaves
  const col = leafCols(P, b), dead = P.dead ?? 0;
  for (const tw of twigs) {
    const L = tw.reduce((s, q, i) => i ? s + v3.len(v3.sub(q.p, tw[i - 1].p)) : 0, 0);
    if (tw[0].r > 0.02 * Math.max(1, H / 3)) continue; // not on the thick stems
    const nL = Math.round(L * P.leafDensity * (0.5 + 0.5 * g) * b.q * b.dense);
    for (let i = 0; i < nL; i++) {
      const t0 = P.leafMode === 'card' ? 0.3 : 0.15, t = t0 + (1 - t0) * (i + b.rand()) / nL, at = pathAt(tw, t);
      if (dead && b.rand() < dead * (1 - at.p[1] / H)) continue; // the old rose: bare, dead wood inside
      const az = i * GOLD + b.r(0, 1), perp = v3.rot(v3.perp(at.d), at.d, az);
      const d = v3.norm(v3.add(v3.add(v3.mul(perp, 0.9), v3.mul(at.d, 0.5)), [0, 0.25, 0]));
      const len = P.leafLen * (0.65 + 0.35 * Math.max(k, 0.4)) * b.r(0.8, 1.15);
      const c = P.leaf2 && b.rand() < 0.5 * (at.p[1] / H) ? mixc(col.tip, lin(P.leaf2), 0.7) : col.tip;
      const out = v3.norm(v3.add([at.p[0], 0.5, at.p[2]], [0, 0.6, 0]));
      if (P.leafMode === 'card') b.card(at.p, d, horiz(d), len, P.leafWid * (0.65 + 0.35 * Math.max(k, 0.4)), { cell: P.leafCell, out, color: col.base, tip: c, flex: at.flex, flutter: 0.012, jitter: 0.12, segs: 2, curl: 0.3 });
      else b.leafStrip(at.p, d, horiz(d), len, P.leafWid * (0.65 + 0.35 * Math.max(k, 0.4)), { cell: P.leafCell, out, curl: 0.5, fold: 0.2, segs: 2, color: col.base, tip: c, flex: at.flex, flutter: len * 0.12, jitter: 0.12 });
    }
  }
  if (P.flowerTint) { // tamarisk: the plumes blush pink at the tips
    for (const t of tips) if (b.rand() < 0.7) b.card(t.p, v3.norm(v3.add(t.d, [0, -0.2, 0])), horiz(t.d), P.leafLen * 0.8, P.leafWid * 0.6, { cell: 'tamarisk', out: UP, color: lin(P.flowerTint), tip: scalec(lin(P.flowerTint), 1.1), flex: t.flex, flutter: 0.015 });
  }
  if (P.bloom && g >= 0.6) {
    const open = sstep(0.6, 0.95, g), nb = Math.round((P.blooms ?? 10) * (0.3 + 0.7 * open));
    for (let i = 0; i < nb; i++) {
      if (P.twiggy || P.bloom === 'tiny') { // flowers along the twigs, not only at the tips (broom, rosemary)
        const tw = twigs[Math.floor(b.rand() * twigs.length)], at = pathAt(tw, b.r(0.3, 1));
        const d = v3.norm(v3.add(v3.rot(v3.perp(at.d), at.d, b.r(0, 6.28)), [0, 0.4, 0]));
        bloomAt(b, sp, v3.add(at.p, v3.mul(d, 0.01)), d, open);
      } else {
        const t = tips[Math.floor(b.rand() * tips.length)];
        if (!t) break;
        const d = v3.norm(v3.add(t.d, [b.j(0.5), 0.5, b.j(0.5)]));
        bloomAt(b, sp, v3.add(t.p, v3.mul(d, 0.01)), d, open);
      }
    }
  }
}

/** Size of a tree grown from seed in the garden (it stays young), or a wild one. */
function treeScale(sp, g) { return sp.kind === 'tree' && g < 0.999 ? Math.max(0.05, g * 0.9 + 0.03) : sizeOf(g); }

/** Broad-leaved trees: olive (gnarled, silver) and holm oak (dense, dark). */
function broadTree(b, sp, g) {
  const P = sp.p, sc = treeScale(sp, g);
  const H = P.height * sc, W = P.spread * sc, olive = P.tree === 'olive';
  const r0 = P.trunkR * sc * (olive ? 1.2 : 1);
  const cy = H * (olive ? 0.6 : 0.62);
  b.ao = (x, y, z, part) => {
    const d = Math.hypot(x / (W * 0.5), (y - cy) / (H * 0.4), z / (W * 0.5));
    if (part === 'wood') return 0.78 + 0.22 * Math.min(1, d);
    return 0.4 + 0.6 * Math.min(1, Math.pow(d, 1.6)) * (0.78 + 0.22 * Math.min(1, y / H));
  };
  b.crown = { c: [0, cy - H * 0.1, 0], k: 0.6, sy: 1.3 };
  const ph = b.r(0, 6.28);
  const lobe = olive ? (a) => 1 + 0.35 * Math.pow(Math.abs(Math.sin(a * 2 + ph)), 2) + 0.14 * Math.sin(a * 5 + ph) : (a) => 1 + 0.07 * Math.sin(a * 4 + ph);
  const big = H > 4;
  const { twigs } = branching(b, {
    stems: olive ? (P.old ? 3 : (big ? 2 : 1)) : 1, height: H, baseR: r0 * 0.6,
    stemLen: H * (olive ? 0.42 : 0.45), r0, lean: olive ? 0.5 : 0.06,
    levels: big ? [olive ? 5 : 6, 5, 4] : [5, 4], angle: olive ? 0.9 : 0.85, ratio: olive ? 1.15 : 1.05, rRatio: 0.6, up: olive ? 0.12 : 0.22,
    wobble: olive ? 0.3 : 0.16, droop: 0.12, bark: olive ? 'smooth' : 'furrowed', barkCol: lin(olive ? 0x8a8478 : 0x6a625a), barkCol2: lin(olive ? 0x9a9488 : 0x7a7268),
    sway: 0.08 + H * 0.012, seg: Math.max(0.25, H / 14), from: olive ? 0.4 : 0.5, lobe,
    shape: (t, level) => level === 0 ? 1.0 - t * 0.3 : 1 - t * 0.5,
  });
  const cl = olive ? 'cl_olive' : 'cl_bay', col = lin(olive ? 0x7a8a68 : 0x34502a), col2 = lin(olive ? 0xa0aa90 : 0x4a6a34);
  const cardL = Math.max(0.35, Math.min(1.7, H / 9));
  // cards along the outer part of every branch beyond the trunk, facing out of the crown
  for (const tw of twigs) {
    if (tw[0].r > r0 * 0.35) continue;
    const L = tw.reduce((s, q, i) => i ? s + v3.len(v3.sub(q.p, tw[i - 1].p)) : 0, 0);
    const n = Math.max(1, Math.round(L / (cardL * 0.42) * b.q * b.dense));
    for (let i = 0; i < n; i++) {
      const at = pathAt(tw, 0.35 + 0.65 * (i + b.rand()) / n);
      const out = v3.norm([at.p[0], (at.p[1] - cy) * 0.8, at.p[2]]);
      const d = v3.norm(v3.add(v3.add(at.d, v3.mul(out, 0.8)), [b.j(0.6), 0.2 + b.j(0.4), b.j(0.6)]));
      const p = v3.add(at.p, v3.mul(out, cardL * 0.15));
      const shade = 0.85 + b.r(0, 0.3);
      b.card(p, d, horiz(d), cardL * b.r(0.85, 1.25), cardL * b.r(0.8, 1.1), { cell: cl, out, color: scalec(col, shade * 0.8), tip: scalec(col2, shade), flex: at.flex, flutter: 0.03, curl: 0.4, jitter: 0.1 });
    }
  }
  if (big && !olive) b.core([0, cy, 0], W * 0.36, H * 0.24, W * 0.36, scalec(col, 0.45));
}

/** Conifers: fir, cedar, cypress, larch, stone pine. */
function conifer(b, sp, g) {
  const P = sp.p, sc = treeScale(sp, g);
  const H = P.height * sc, W = P.spread * sc * (g < 0.999 ? 0.8 : 1), r0 = P.trunkR * sc;
  const col = lin(P.leaf), lite = mixc(col, lin(0x7a9a50), 0.3);
  const type = P.type;
  const barkName = type === 'cypress' ? 'stringy' : type === 'pine' ? 'plated' : 'furrowed';
  const barkCol = lin(type === 'pine' ? 0x907868 : type === 'cypress' ? 0x7e7068 : type === 'larch' ? 0x7e6e64 : 0x8e8a84);
  const sway = 0.1 + H * 0.012;
  const flexAt = (y) => sway * Math.pow(Math.max(0, y) / H, 1.6);
  const cardK = Math.max(0.35, Math.min(1, sc * 1.3)); // foliage masses shrink less than the tree
  b.ao = (x, y, z, part) => {
    const rr = Math.hypot(x, z);
    const reach = type === 'cypress' ? W * 0.5 : type === 'pine' ? W * 0.5 : type === 'cedar' ? W * 0.5 * (1 - y / H * 0.6) : W * 0.5 * Math.max(0.15, 1 - y / H);
    const f = Math.min(1, Math.pow(rr / Math.max(0.3, reach), 1.2));
    if (part === 'wood') return 0.75 + 0.25 * f;
    return 0.42 + 0.58 * f * (0.75 + 0.25 * y / H);
  };
  // the trunk, all the way up (pine and cedar: fork part way)
  const trunkTop = type === 'pine' ? 0.62 : type === 'cedar' ? 0.8 : 0.98;
  const lean = [b.j(0.03), 0, b.j(0.03)];
  const tpts = [];
  const nT = Math.max(4, Math.round(H * trunkTop / 1.2));
  const ph = b.r(0, 6.28);
  for (let i = 0; i <= nT; i++) {
    const t = i / nT, y = H * trunkTop * t;
    const r = r0 * (1 - t * (type === 'pine' ? 0.45 : 0.9)) * (1 + 0.55 * Math.exp(-y / Math.max(0.2, r0 * 2)));
    tpts.push({ p: [lean[0] * y + b.j(0.03) * sc, y - 0.15, lean[2] * y + b.j(0.03) * sc], r: Math.max(0.01, r), flex: flexAt(y), lobe: (a) => 1 + 0.2 * Math.exp(-y / Math.max(0.2, r0 * 1.5)) * Math.pow(Math.abs(Math.cos(a * 3 + ph)), 3) });
  }
  b.tube(tpts, { bark: BARK[barkName], color: scalec(barkCol, 0.85), color2: barkCol, sides: Math.max(5, Math.min(14, Math.round(r0 * 24 + 5))) });
  const atY = (y) => pathAt(tpts, Math.min(0.999, y / (H * trunkTop)));
  /** A bough: out from `start`, sagging (`droop`), the tip turning up (`upturn`). */
  const bough = (start, dir, len, r, droop, upturn, draw = true) => {
    const n = Math.max(3, Math.round(len / 0.8)), pts = [];
    let p = start, d = dir;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push({ p, r: Math.max(0.006, r * (1 - t * 0.85)), flex: flexAt(p[1]) + 0.03 * t * len });
      d = v3.norm([d[0] + b.j(0.06), d[1] - droop * (1 - t) / n * 2 + upturn * t / n * 2, d[2] + b.j(0.06)]);
      p = v3.add(p, v3.mul(d, len / n));
    }
    if (draw && r > 0.012) b.tube(pts, { bark: BARK[barkName], color: scalec(barkCol, 0.85), color2: barkCol, sides: r > 0.05 ? 6 : 4 });
    return pts;
  };
  const spray = (at, d, L, Wd, out, c, cell, curl = 0.25) => b.card(at, d, horiz(d), L, Wd, { cell, out, color: scalec(c, 0.75), tip: c, flex: flexAt(at[1]) + 0.04, flutter: 0.03, curl, jitter: 0.1 });

  if (type === 'fir' || type === 'larch') {
    const clear = H * (g < 0.999 ? 0.03 : (type === 'larch' ? 0.28 : 0.2)), step = (type === 'larch' ? 0.75 : 0.7) * Math.max(0.4, sc);
    if (type === 'fir') b.core([0, clear + (H - clear) * 0.36, 0], W * 0.3, (H - clear) * 0.42, W * 0.3, scalec(col, 0.5));
    let whorl = 0;
    for (let y = clear; y < H * 0.96; y += step * b.r(0.8, 1.2), whorl++) {
      const t = (y - clear) / (H - clear), reach = W * 0.5 * Math.pow(1 - t, 0.9) * (0.9 + 0.2 * Math.sin(t * 3.14)) + 0.3 * sc;
      const nb = type === 'larch' ? 6 : 6, at = atY(y);
      for (let i = 0; i < nb; i++) {
        const az = whorl * 0.9 + i / nb * Math.PI * 2 + b.j(0.3);
        const pitch = type === 'larch' ? 0.05 - 0.15 * (1 - t) : 0.12 - 0.3 * (1 - t);
        const len = reach * b.r(0.8, 1.15);
        const pts = bough(at.p, v3.norm([Math.cos(az), pitch, Math.sin(az)]), len, Math.max(0.01, r0 * 0.2 * Math.pow(1 - t, 0.6)), type === 'larch' ? 0.35 : 0.25, 0.35);
        const n = Math.max(2, Math.round(len * (type === 'larch' ? 3.0 : 2.4) * b.q * b.dense));
        for (let j = 0; j < n; j++) {
          const f = 0.15 + 0.85 * (j + 0.5) / n, q = pathAt(pts, f), sd = horiz(q.d), side = j % 2 ? 1 : -1;
          if (type === 'fir') { // flat sprays fanning off the bough, overlapping
            const L = Math.min(2.2, 0.8 + len * 0.35) * cardK * (1.05 - f * 0.35);
            const dd = v3.norm([q.d[0] * 0.7 + sd[0] * side * 0.7, -0.08, q.d[2] * 0.7 + sd[2] * side * 0.7]);
            spray(v3.add(q.p, [0, 0.05, 0]), dd, L, L * 0.85, UP, mixc(col, lite, b.rand() * 0.25 + f * 0.3), 'fir', 0.3);
          } else { // larch: soft drooping branchlets fanning out and down along the bough
            const L = Math.min(1.5, 0.6 + len * 0.22) * cardK * (1.1 - f * 0.3);
            const dd = v3.norm([q.d[0] * 0.6 + sd[0] * side * 0.75, -0.45 - f * 0.25, q.d[2] * 0.6 + sd[2] * side * 0.75]);
            spray(v3.add(q.p, [0, 0.04, 0]), dd, L, L * 0.8, v3.norm([dd[0] * -0.3, 1, dd[2] * -0.3]), mixc(col, lite, b.rand() * 0.35 + f * 0.2), 'larch', -0.25);
            if (j % 3 === 1) spray(q.p, v3.norm([q.d[0], -0.1, q.d[2]]), L * 0.8, L * 0.75, UP, mixc(col, lite, 0.25), 'larch', -0.15);
          }
        }
        const e = pathAt(pts, 0.999);
        spray(e.p, v3.norm([e.d[0], 0.2, e.d[2]]), 1.1 * cardK, 0.8 * cardK, UP, mixc(col, lite, 0.5), type === 'fir' ? 'fir' : 'larch');
      }
    }
    const top = tpts[tpts.length - 1].p;
    for (let i = 0; i < 3; i++) spray([top[0], H * 0.94, top[2]], v3.norm([b.j(0.3), 1, b.j(0.3)]), H * 0.05 + 0.5, 0.6, dirFrom(Math.PI / 2, i * 2.1), lite, type === 'fir' ? 'fir' : 'larch');
  } else if (type === 'cypress') { // a narrow flame: steep branches and dense scale-leaved sprays on the surface
    const prof = (t) => W * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.9)), 0.7) * (t < 0.55 ? 1 : 1 - (t - 0.55) * 0.9);
    const clear = H * 0.04;
    b.core([0, H * 0.48, 0], W * 0.4, H * 0.47, W * 0.4, scalec(col, 0.55));
    for (let y = clear; y < H * 0.95; y += 0.9 * Math.max(0.3, sc)) {
      const t = y / H, at = atY(y);
      for (let i = 0; i < 2; i++) {
        const az = y * 2.3 + i * 3.1;
        bough(at.p, v3.norm([Math.cos(az) * 0.35, 1, Math.sin(az) * 0.35]), prof(t) * 1.8 + 0.3, r0 * 0.15 * (1 - t), 0, 0.2, false);
      }
    }
    const n = Math.round(H * W * 15 * b.q * b.dense);
    for (let i = 0; i < n; i++) {
      const t = Math.pow(b.rand(), 0.85) * 0.98, y = clear + t * (H - clear), az = b.r(0, 6.28), rr = prof(t) * b.r(0.7, 1.05);
      const p = [Math.cos(az) * rr, y, Math.sin(az) * rr], out = v3.norm([Math.cos(az), 0.3, Math.sin(az)]);
      const d = v3.norm([Math.cos(az) * 0.35 + b.j(0.2), 1, Math.sin(az) * 0.35 + b.j(0.2)]), L = 0.78 * cardK * b.r(0.8, 1.2);
      spray(v3.sub(p, v3.mul(d, L * 0.45)), d, L, L * 0.75, out, mixc(col, lite, b.rand() * 0.35 + t * 0.15), 'cypress', 0.15);
    }
  } else if (type === 'cedar') { // great level tiers of flat foliage pads on long limbs
    const tiers = Math.max(3, Math.round(9 * Math.min(1, sc * 1.5))), base = H * 0.16;
    for (let k = 0; k < tiers; k++) {
      const t = k / tiers, y = base + t * (H * 0.93 - base), reach = W * 0.5 * (1 - t * 0.6) * (k === 0 ? 0.95 : 1) + 0.6;
      const at = atY(Math.min(y, H * trunkTop * 0.99));
      const nl = k < 3 ? 4 : 3;
      for (let i = 0; i < nl; i++) {
        const az = k * 1.7 + i / nl * Math.PI * 2 + b.j(0.4), len = reach * b.r(0.8, 1.1);
        const rise = y > H * trunkTop ? 0.35 : 0.18 - t * 0.1;
        const pts = bough(at.p, v3.norm([Math.cos(az), rise, Math.sin(az)]), len, Math.max(0.02, r0 * 0.38 * (1 - t * 0.6)), 0.15, -0.05);
        // side limbs fanning out level, so each tier is a broad plate
        const limbs = [pts];
        for (let j = 0; j < 3; j++) {
          const q = pathAt(pts, 0.35 + j * 0.2), sd = horiz(q.d), side = j % 2 ? 1 : -1;
          limbs.push(bough(q.p, v3.norm([q.d[0] * 0.6 + sd[0] * side, 0.05, q.d[2] * 0.6 + sd[2] * side]), len * 0.45, Math.max(0.012, r0 * 0.12), 0.05, 0.05));
        }
        for (const lb of limbs) {
          const ll = lb.reduce((s2, q, m) => m ? s2 + v3.len(v3.sub(q.p, lb[m - 1].p)) : 0, 0);
          const pads = Math.max(2, Math.round(ll * 2.6 * b.q * b.dense));
          for (let j = 0; j < pads; j++) {
            const f = 0.25 + 0.75 * (j + b.rand()) / pads, q = pathAt(lb, f), sd = horiz(q.d);
            const p = v3.add(q.p, v3.add(v3.mul(sd, b.j(1.1)), [0, 0.15 + b.r(0, 0.9) * cardK, 0]));
            const L = b.r(2.0, 3.0) * cardK, dd = v3.norm([q.d[0] + b.j(0.8), b.j(0.18), q.d[2] + b.j(0.8)]);
            spray(v3.sub(p, v3.mul(dd, L * 0.5)), dd, L, L * 0.85, UP, mixc(col, lite, b.rand() * 0.25 + 0.05 + t * 0.15), 'cedar', 0.1);
          }
        }
        const mq = pathAt(pts, 0.6);
        b.core([mq.p[0], mq.p[1] + 0.35 * cardK, mq.p[2]], len * 0.4, 0.75 * cardK, len * 0.4, scalec(col, 0.45));
      }
    }
  } else if (type === 'pine') { // a parasol: the trunk forks into rising limbs under a flat crown of needle tufts
    const fork = tpts[tpts.length - 1].p, nl = g < 0.999 ? 3 : 5;
    const crownY = H * 0.86;
    for (let i = 0; i < nl; i++) {
      const az = i / nl * Math.PI * 2 + b.j(0.4), out = W * 0.3 * b.r(0.8, 1.1);
      const tip = [fork[0] + Math.cos(az) * out, crownY - b.r(0, 0.8), fork[2] + Math.sin(az) * out];
      const d = v3.norm(v3.sub(tip, fork)), len = v3.len(v3.sub(tip, fork));
      const limb = bough(fork, d, len, r0 * 0.45, 0, 0.1);
      for (let j = 0; j < 5; j++) { // branches spreading level under the canopy
        const a2 = az + (j - 2) * 0.6, d2 = v3.norm([Math.cos(a2), 0.18, Math.sin(a2)]);
        const br = bough(pathAt(limb, 0.75 + j * 0.05).p, d2, W * 0.3 * b.r(0.7, 1.1), r0 * 0.12, 0, 0.15);
        const n = Math.round(6 * b.q * b.dense);
        for (let m = 0; m < n; m++) {
          const q = pathAt(br, 0.25 + 0.75 * m / n), L = b.r(1.6, 2.4) * cardK;
          const dd = v3.norm([b.j(1), 0.45 + b.r(0, 0.4), b.j(1)]);
          spray(v3.add(q.p, [b.j(0.4), b.r(0.1, 0.4), b.j(0.4)]), dd, L, L * 0.85, UP, mixc(col, lite, b.rand() * 0.3), 'pine', 0.3);
        }
      }
      for (let m = 0; m < 5; m++) spray(v3.add(pathAt(limb, 0.999).p, [b.j(1.2), b.r(0, 0.5), b.j(1.2)]), v3.norm([b.j(0.6), 1, b.j(0.6)]), 1.8 * cardK, 1.5 * cardK, UP, mixc(col, lite, 0.3), 'pine');
    }
    b.core([0, crownY + 0.5, 0], W * 0.42, 1.1 * cardK, W * 0.42, scalec(col, 0.45));
  }
}

export const FORMS = { rosette, herb, bulb, lily, iris, mat, cushion, fern, grass, ivy, bramble, waterlily, shrub, tree: broadTree, conifer };
