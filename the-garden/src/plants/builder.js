// Geometry for one plant, built part by part: tubes for stems and wood, bent
// strips for leaves and petals. Two groups come out: `wood` (bark material,
// tiling bark textures) and `leaf` (the foliage atlas, alpha-tested, two-sided).
//
// Every vertex carries a colour (hue times ambient occlusion) and `wind`
// (sway in metres for a steady breeze, leaf flutter in metres, bark layer).
// Plant-local coordinates: base at the origin, y up, metres.

import * as THREE from 'three';
import { rng } from '../util/noise.js';
import { cellUV } from './atlas.js';

// ---- tiny vector helpers on arrays (no allocation churn from Vector3 in hot loops)
export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  /** Rotate v about unit axis k by angle a (Rodrigues). */
  rot: (v, k, a) => {
    const c = Math.cos(a), s = Math.sin(a), d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c);
    return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d,
      v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d,
      v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d];
  },
  /** Any unit vector perpendicular to unit d. */
  perp: (d) => { const a = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; return v3.norm(v3.cross(d, a)); },
};
const UP = [0, 1, 0];

const _c = new THREE.Color();
/** sRGB hex to linear [r, g, b]. */
export function lin(hex) { _c.set(hex); return [_c.r, _c.g, _c.b]; }
/** Mix two linear colours. */
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scalec = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

function group() { return { pos: [], nrm: [], uv: [], col: [], wind: [], idx: [] }; }

export class Builder {
  constructor(seed, quality = 1) {
    this.rand = rng(seed);
    this.q = quality; // detail: 1 full, lower thins small parts
    // her own plants are grown fuller than the wild: leaves and flowers larger
    // (leafK, flowerK), leaves and shoots more (dense, used by the forms' counts)
    this.leafK = 1; this.flowerK = 1; this.dense = 1;
    this.blooming = false; // drawing a flower: its petals are not scaled as leaves
    this.wood = group();
    this.leaf = group();
    this.ao = null;     // (x, y, z) -> occlusion factor, applied at the end
    this.crown = null;  // { c: [x, y, z], k } bends leaf normals outward from c
  }

  r(a = 0, b = 1) { return a + (b - a) * this.rand(); }
  /** Symmetric jitter: -s..s */
  j(s) { return (this.rand() * 2 - 1) * s; }

  /**
   * A tapered tube through `pts` ([{ p, r, flex }]). `o.group` 'wood' (default) or
   * 'leaf' (then mapped into atlas cell o.cell, usually 'stem').
   */
  tube(pts, o = {}) {
    if (pts.length < 2) return;
    const G = o.group === 'leaf' ? this.leaf : this.wood;
    // wood colours tint a bark texture that is itself mid-dark, so they are lifted
    const lift = o.group === 'leaf' ? 1 : 2.2;
    const sides = Math.max(3, o.sides ?? 6), col = scalec(o.color ?? [0.3, 0.25, 0.2], lift), col2 = scalec(o.color2 ?? o.color ?? [0.3, 0.25, 0.2], lift);
    const bark = o.bark ?? 0, uvAround = o.uvAround ?? Math.max(1, Math.round(pts[0].r * 2 * Math.PI / 0.35));
    const cell = o.group === 'leaf' ? cellUV(o.cell ?? 'stem') : null;
    // parallel-transport frames
    const tang = pts.map((q, i) => v3.norm(v3.sub(pts[Math.min(i + 1, pts.length - 1)].p, pts[Math.max(i - 1, 0)].p)));
    let nrm = v3.perp(tang[0]);
    let vlen = 0;
    const base = G.pos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) {
        const t0 = tang[i - 1], t1 = tang[i], ax = v3.cross(t0, t1), s = v3.len(ax);
        if (s > 1e-6) nrm = v3.rot(nrm, v3.mul(ax, 1 / s), Math.asin(Math.min(1, s)));
        vlen += v3.len(v3.sub(pts[i].p, pts[i - 1].p));
      }
      const bin = v3.cross(tang[i], nrm), q = pts[i], t = i / (pts.length - 1);
      const c = mixc(col, col2, t);
      for (let k = 0; k <= sides; k++) {
        const a = k / sides * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const n = [nrm[0] * ca + bin[0] * sa, nrm[1] * ca + bin[1] * sa, nrm[2] * ca + bin[2] * sa];
        const rr = q.r * (q.lobe ? q.lobe(a) : 1);
        G.pos.push(q.p[0] + n[0] * rr, q.p[1] + n[1] * rr, q.p[2] + n[2] * rr);
        G.nrm.push(n[0], n[1], n[2]);
        if (cell) G.uv.push(cell[0] + (cell[2] - cell[0]) * (k / sides), cell[1] + (cell[3] - cell[1]) * t);
        else G.uv.push(k / sides * uvAround, vlen / 0.35 / Math.max(1, uvAround / 3));
        const shade = 1 + (q.shade ?? 0);
        G.col.push(c[0] * shade, c[1] * shade, c[2] * shade);
        G.wind.push(q.flex ?? 0, 0, bark);
      }
    }
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sides; k++) {
      const a = base + i * (sides + 1) + k, b2 = a + sides + 1;
      G.idx.push(a, b2, a + 1, a + 1, b2, b2 + 1);
    }
  }

  /**
   * A leaf or petal: a strip from `base` along unit `dir`, `len` long and `wid`
   * wide, lying across unit `side`. Options:
   *  cell        atlas cell name
   *  curl        radians the midrib bends over its length, toward -normal (droop, +)
   *              or toward +normal (cup, -)
   *  fold        V-fold along the midrib: rise of the edges as a fraction of the width
   *  cup         rise of the edges by curvature across (rounded, not a V)
   *  out         hint for which way the face looks (the lit side faces it)
   *  color, tip  linear colours at base and tip; jitter
   *  flex, flutter  wind at the base; flutter at the tip
   *  segs, across   grid resolution
   */
  leafStrip(base, dir, side, len, wid, o = {}) {
    const G = this.leaf;
    if (this.leafK !== 1 && !this.blooming && o.cell !== 'stem' && o.cell !== 'moss') { len *= Math.pow(this.leafK, 0.6); wid *= this.leafK; }
    const cell = cellUV(o.cell ?? 'ovate');
    const segs = Math.max(1, Math.round((o.segs ?? 3) * (this.q < 1 && len < 0.1 ? 0.5 : 1))), across = o.across ?? 2;
    let normal = v3.norm(v3.cross(side, dir));
    const out = o.out ?? UP;
    if (v3.dot(normal, out) < 0) { normal = v3.mul(normal, -1); side = v3.mul(side, -1); }
    const curl = o.curl ?? 0, fold = o.fold ?? 0, cup = o.cup ?? 0, twist = o.twist ?? 0;
    const jit = o.jitter ?? 0.08, jr = 1 + this.j(jit), jg = 1 + this.j(jit), jb = 1 + this.j(jit * 0.6);
    const c0 = o.color ?? [0.1, 0.2, 0.05], c1 = o.tip ?? c0;
    const flex = o.flex ?? 0, flut = o.flutter ?? 0.01;
    // walk the midrib
    const mid = [], dirs = [], sides = [], nrms = [];
    let p = base, d = dir, s = side, n = normal;
    for (let i = 0; i <= segs; i++) {
      mid.push(p); dirs.push(d); sides.push(s); nrms.push(n);
      const step = len / segs, ang = curl / segs, tw = twist / segs;
      p = v3.add(p, v3.mul(d, step));
      // bend about the side axis: positive curl turns d toward -n
      d = v3.rot(d, s, -ang); n = v3.rot(n, s, -ang);
      if (tw) { s = v3.rot(s, d, tw); n = v3.rot(n, d, tw); }
    }
    const start = G.pos.length / 3, cols = across + 1;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, m = mid[i], sd = sides[i], nn = nrms[i];
      const c = mixc(c0, c1, t);
      for (let k = 0; k <= across; k++) {
        const f = k / across * 2 - 1; // -1..1 across
        const rise = (Math.abs(f) * fold + f * f * cup) * wid * 0.5;
        const pp = [m[0] + sd[0] * f * wid / 2 + nn[0] * rise, m[1] + sd[1] * f * wid / 2 + nn[1] * rise, m[2] + sd[2] * f * wid / 2 + nn[2] * rise];
        // the normal tilts across the fold
        const tilt = -(Math.sign(f) * fold + f * cup) * 1.2;
        let vn = v3.norm(v3.add(nn, v3.mul(sd, tilt)));
        G.pos.push(pp[0], pp[1], pp[2]);
        G.nrm.push(vn[0], vn[1], vn[2]);
        G.uv.push(cell[0] + (cell[2] - cell[0]) * (k / across), cell[1] + (cell[3] - cell[1]) * t);
        G.col.push(c[0] * jr, c[1] * jg, c[2] * jb);
        G.wind.push(flex, flut * t, 0);
      }
    }
    for (let i = 0; i < segs; i++) for (let k = 0; k < across; k++) {
      const a = start + i * cols + k, b = a + cols;
      G.idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  /** A flat card (cluster of leaves, needle spray, flower head) centred on its base. */
  card(base, dir, side, len, wid, o = {}) {
    this.leafStrip(base, dir, side, len, wid, { segs: 2, across: 1, ...o });
  }

  /** A dark inner mass (an ellipsoid) behind leaf cards, so dense crowns read solid. */
  core(c, rx, ry, rz, color, o = {}) {
    const G = this.leaf, cell = cellUV(o.cell ?? 'moss'), w = 8, h = 6, start = G.pos.length / 3;
    const um = (cell[0] + cell[2]) / 2, vm = (cell[1] + cell[3]) / 2;
    for (let i = 0; i <= h; i++) for (let k = 0; k <= w; k++) {
      const th = i / h * Math.PI, ph = k / w * Math.PI * 2;
      const wob = 1 + this.j(0.12);
      const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      G.pos.push(c[0] + n[0] * rx * wob, c[1] + n[1] * ry * wob, c[2] + n[2] * rz * wob);
      G.nrm.push(n[0], n[1], n[2]);
      G.uv.push(um + (cell[2] - cell[0]) * 0.3 * Math.cos(ph) * Math.sin(th), vm + (cell[3] - cell[1]) * 0.3 * Math.sin(ph) * Math.sin(th));
      G.col.push(color[0], color[1], color[2]);
      G.wind.push(o.flex ?? 0, 0, 0);
    }
    for (let i = 0; i < h; i++) for (let k = 0; k < w; k++) {
      const a = start + i * (w + 1) + k, b = a + w + 1;
      G.idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  /** Finish: occlusion, outward normals, typed geometry. */
  build() {
    const out = {};
    for (const name of ['wood', 'leaf']) {
      const G = this[name];
      if (!G.idx.length) { out[name] = null; continue; }
      const n = G.pos.length / 3;
      if (this.ao || (name === 'leaf' && this.crown)) {
        for (let i = 0; i < n; i++) {
          const x = G.pos[i * 3], y = G.pos[i * 3 + 1], z = G.pos[i * 3 + 2];
          if (this.ao) { const a = this.ao(x, y, z, name); G.col[i * 3] *= a; G.col[i * 3 + 1] *= a; G.col[i * 3 + 2] *= a; }
          if (name === 'leaf' && this.crown) {
            const { c, k } = this.crown;
            const o = v3.norm([x - c[0], (y - c[1]) * (this.crown.sy ?? 1), z - c[2]]);
            const m = v3.norm([G.nrm[i * 3] * (1 - k) + o[0] * k, G.nrm[i * 3 + 1] * (1 - k) + o[1] * k, G.nrm[i * 3 + 2] * (1 - k) + o[2] * k]);
            G.nrm[i * 3] = m[0]; G.nrm[i * 3 + 1] = m[1]; G.nrm[i * 3 + 2] = m[2];
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(G.nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(G.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(G.col, 3));
      g.setAttribute('wind', new THREE.Float32BufferAttribute(G.wind, 3));
      g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(G.idx, 1) : new THREE.Uint16BufferAttribute(G.idx, 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      out[name] = g;
    }
    return out;
  }
}

/**
 * A path for a stem: from `start` along `dir`, `len` long in `n` steps, bending
 * toward the light (`up`, per metre) or under its weight (`droop`), wandering by `wobble`.
 */
export function stemPath(b, start, dir, len, n, o = {}) {
  const pts = [];
  let p = start, d = v3.norm(dir);
  const step = len / n, r0 = o.r0 ?? 0.003, r1 = o.r1 ?? r0 * 0.5;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push({ p, r: r0 + (r1 - r0) * t, flex: (o.flex0 ?? 0) + ((o.flex1 ?? 0.05) - (o.flex0 ?? 0)) * t * t, d });
    const w = o.wobble ?? 0;
    d = v3.norm([d[0] + b.j(w) + (o.lean?.[0] ?? 0) * step, d[1] + (o.up ?? 0) * step - (o.droop ?? 0) * step * (0.3 + t), d[2] + b.j(w) + (o.lean?.[2] ?? 0) * step]);
    p = v3.add(p, v3.mul(d, step));
  }
  return pts;
}

/** Point, direction and radius at fraction t along a path. */
export function pathAt(pts, t) {
  const f = Math.max(0, Math.min(0.9999, t)) * (pts.length - 1), i = Math.floor(f), u = f - i;
  const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)];
  return { p: v3.lerp(a.p, b.p, u), d: v3.norm(v3.sub(b.p, a.p)), r: a.r + (b.r - a.r) * u, flex: (a.flex ?? 0) + ((b.flex ?? 0) - (a.flex ?? 0)) * u };
}
