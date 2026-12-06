// The ruins: the marble pool and its broken coping, the court's paving (slabs
// lifted, cracked or gone to turf), the garden's walls fallen to different
// heights with their blocks lying where they fell, the broken balustrade on the
// west and the steps down beside the overflow, the gate posts, a toppled urn
// and old column drums. All stone is built from jittered blocks, merged into a
// mesh per material, and every block that stands in her way is returned as a
// box she cannot walk through.

import * as THREE from 'three';
import { rng, fbm, hash2, smoothstep, clamp, lerp } from '../util/noise.js';
import { SEED } from '../config.js';
import { POOL, COURT, GARDEN, WALLS, GATE, WEST_STEPS, STREAM_IN, lineDist } from './layout.js';
import { heightAt, streamAt } from './terrain.js';
import { marbleTextures, stoneTextures } from './surface.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Matrix3();

/** Accumulates blocks into one geometry: positions, normals, uv (metres / 1.6), colours. */
class Mason {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }

  /** Add a geometry (local), transformed, coloured `c` with a darkening toward its foot. */
  add(geo, m, c, o = {}) {
    const P = geo.attributes.position, N = geo.attributes.normal, base = this.pos.length / 3;
    _n.getNormalMatrix(m);
    const box = geo.boundingBox ?? (geo.computeBoundingBox(), geo.boundingBox);
    const h0 = box.min.y, hs = Math.max(0.01, box.max.y - box.min.y);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i);
      const ly = (_v.y - h0) / hs;
      _v.applyMatrix4(m);
      this.pos.push(_v.x, _v.y, _v.z);
      const wx = _v.x, wy = _v.y, wz = _v.z;
      _v.fromBufferAttribute(N, i).applyMatrix3(_n).normalize();
      this.nor.push(_v.x, _v.y, _v.z);
      // world-projected uv by the face's main axis, so texture scale is the same everywhere
      const ax = Math.abs(_v.x), ay = Math.abs(_v.y), az = Math.abs(_v.z);
      const k = 1 / 1.6;
      if (ay >= ax && ay >= az) this.uv.push(wx * k, wz * k); else if (ax >= az) this.uv.push(wz * k, wy * k); else this.uv.push(wx * k, wy * k);
      // age: darker and greener toward the foot and on upward faces in the damp
      const moss = clamp((o.moss ?? 0.3) * (1 - ly) + (_v.y > 0.7 ? (o.mossTop ?? 0) : 0) + (fbm(wx * 0.7, wz * 0.7 + wy, 2, SEED + 40) - 0.45) * 0.6, 0, 1);
      const dark = 1 - (o.foot ?? 0.25) * (1 - ly);
      this.col.push(lerp(c[0], 0.36, moss * 0.5) * dark, lerp(c[1], 0.42, moss * 0.5) * dark, lerp(c[2], 0.22, moss * 0.5) * dark);
    }
    const I = geo.index;
    for (let i = 0; i < I.count; i++) this.idx.push(I.getX(i) + base);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** A box with its corners nudged (weathered), flat-shaded per face. Centre at origin. */
function roughBox(w, h, d, r, j = 0.03) {
  const g = new THREE.BoxGeometry(w, h, d);
  const P = g.attributes.position, off = new Map();
  for (let i = 0; i < P.count; i++) {
    const key = Math.sign(P.getX(i)) + ',' + Math.sign(P.getY(i)) + ',' + Math.sign(P.getZ(i));
    if (!off.has(key)) off.set(key, [(r() - 0.5) * j * 2, (r() - 0.5) * j * (P.getY(i) > 0 ? 2.5 : 0.5), (r() - 0.5) * j * 2]);
    const o = off.get(key);
    // pull the corner in a little: edges worn round
    P.setXYZ(i, P.getX(i) * (1 - j * 0.6) + o[0], P.getY(i) + o[1], P.getZ(i) * (1 - j * 0.6) + o[2]);
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

function place(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) {
  _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
  return _m.compose(_v.set(x, y, z), _q, _s.set(s, s, s));
}

const MARBLE = [0.66, 0.63, 0.56], STONE = [0.62, 0.58, 0.5];
const PAVING = [0.56, 0.535, 0.47]; // walked on and rained on for years: duller than the coping
const tone = (c, r, v = 0.12) => { const k = 1 - v + r() * v * 2; return [c[0] * k, c[1] * k * (0.98 + r() * 0.04), c[2] * k * (0.96 + r() * 0.06)]; };

/** A turned profile (baluster, urn, column) for LatheGeometry: [[r, y], ...]. */
const BALUSTER = [[0, 0], [0.09, 0], [0.09, 0.06], [0.06, 0.1], [0.05, 0.16], [0.085, 0.3], [0.09, 0.38], [0.05, 0.52], [0.04, 0.56], [0.06, 0.6], [0.06, 0.64], [0, 0.64]];
const URN = [[0, 0], [0.22, 0], [0.22, 0.08], [0.1, 0.14], [0.08, 0.26], [0.18, 0.34], [0.3, 0.5], [0.33, 0.62], [0.3, 0.76], [0.22, 0.84], [0.26, 0.88], [0.27, 0.92], [0, 0.92]];
const lathe = (prof, seg = 12) => { const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg); g.computeBoundingBox(); return g; };

/**
 * Build the ruins. Returns { group, solids: [{ x, z, hx, hz, rot, top }], surfaces(x, z) -> y | null }.
 * `solids` are boxes in plan (centre, half sizes, rotation about Y), with their top height.
 */
export function makeRuins(scene) {
  const r = rng(SEED + 300);
  const marble = new Mason(), stone = new Mason();
  const solids = [];
  const solid = (x, z, hx, hz, rot, top) => solids.push({ x, z, hx, hz, rot, top });

  // ---- the pool: floor, inner walls, a lip on which the coping sits
  {
    const { hx, hz, floor, top } = POOL;
    // floor slabs, sunk and silted
    for (let x = -hx; x < hx - 0.01; x += 1.25) for (let z = -hz; z < hz - 0.01; z += 1.25) {
      marble.add(roughBox(1.22, 0.2, 1.22, r, 0.02), place(x + 0.625, floor - 0.1 + (r() - 0.5) * 0.04, z + 0.625, (r() - 0.5) * 0.03), tone([0.55, 0.56, 0.48], r), { moss: 0.9, foot: 0 });
    }
    // inner walls: courses of marble blocks from the floor to just below the coping
    const courses = 3, ch = (top - 0.22 - floor) / courses;
    for (let c = 0; c < courses; c++) {
      const y = floor + ch * (c + 0.5);
      for (const side of [-1, 1]) {
        for (let x = -hx - 0.5; x < hx + 0.5; x += 1.1) {
          const w = Math.min(1.08, hx + 0.5 - x);
          marble.add(roughBox(w, ch * 0.98, 0.5, r, 0.015), place(x + w / 2, y, side * (hz + 0.25)), tone(MARBLE, r), { moss: 0.7 - c * 0.15, foot: 0.3 });
        }
        for (let z = -hz; z < hz; z += 1.1) {
          const w = Math.min(1.08, hz - z);
          marble.add(roughBox(0.5, ch * 0.98, w, r, 0.015), place(side * (hx + 0.25), y, z + w / 2), tone(MARBLE, r), { moss: 0.7 - c * 0.15, foot: 0.3 });
        }
      }
    }
    // the coping: long blocks round the rim, some tilted, cracked, slid into the water or gone
    const cw = POOL.coping, ctop = top, chh = 0.24;
    const rim = [];
    for (let x = -hx - cw; x < hx + cw - 0.01; x += 1.3) for (const side of [-1, 1]) rim.push([x, side, 'x', Math.min(1.28, hx + cw - x)]);
    for (let z = -hz; z < hz - 0.01; z += 1.3) for (const side of [-1, 1]) rim.push([z, side, 'z', Math.min(1.28, hz - z)]);
    for (const [a, side, ax, len] of rim) {
      const cx = ax === 'x' ? a + len / 2 : side * (hx + cw / 2), cz = ax === 'x' ? side * (hz + cw / 2) : a + len / 2;
      if (Math.abs(cx - 5.4) < 0.7 && Math.abs(cz) < 0.5) { /* the inlet: a spout block instead */ continue; }
      const fate = r();
      const w = ax === 'x' ? len : cw, d = ax === 'x' ? cw : len;
      if (fate < 0.1) continue; // gone
      if (fate < 0.18) { // slid into the pool: lying aslant against the wall
        const ix = ax === 'x' ? cx : cx - side * 0.55, iz = ax === 'x' ? cz - side * 0.55 : cz;
        marble.add(roughBox(w * 0.98, chh, d, r, 0.03), place(ix, POOL.water - 0.1, iz, (r() - 0.5) * 0.4, ax === 'x' ? side * 0.6 : 0, ax === 'z' ? -side * 0.6 : 0), tone(MARBLE, r), { moss: 0.6 });
        continue;
      }
      const tilt = fate < 0.35 ? (r() - 0.5) * 0.14 : (r() - 0.5) * 0.02;
      const lift = fate < 0.35 ? r() * 0.06 : 0;
      if (fate > 0.85) { // cracked in two
        const k = 0.35 + r() * 0.3;
        for (const [p0, p1] of [[0, k], [k + 0.02, 1]]) {
          const l = (p1 - p0) * len, off = (p0 + p1) / 2 * len - len / 2;
          marble.add(roughBox(ax === 'x' ? l : cw, chh, ax === 'x' ? cw : l, r, 0.03), place(cx + (ax === 'x' ? off : 0), ctop - chh / 2 + lift, cz + (ax === 'z' ? off : 0), (r() - 0.5) * 0.06, tilt, tilt * 0.5), tone(MARBLE, r), { moss: 0.35, mossTop: 0.1 });
        }
      } else {
        marble.add(roughBox(w * 0.99, chh, d * 0.99, r, 0.03), place(cx, ctop - chh / 2 + lift, cz, (r() - 0.5) * 0.02, tilt, tilt * 0.5), tone(MARBLE, r), { moss: 0.35, mossTop: 0.1 });
      }
    }
    // the strip of masonry under the coping, filling to the paving's grid
    for (const side of [-1, 1]) {
      marble.add(roughBox(2 * hx + 2 * cw, 0.4, 0.55, r, 0.01), place(0, top - chh - 0.2, side * (hz + 0.3)), [0.6, 0.6, 0.52], { moss: 0.8 });
      marble.add(roughBox(0.6, 0.4, 2 * hz, r, 0.01), place(side * (hx + 0.3), top - chh - 0.2, 0), [0.6, 0.6, 0.52], { moss: 0.8 });
    }
    // the spout at the east end, where the runnel comes in
    marble.add(roughBox(0.7, 0.34, 0.6, r, 0.02), place(hx + 0.3, top - 0.1, 0), tone(MARBLE, r), { moss: 0.5 });
    marble.add(roughBox(0.4, 0.1, 0.22, r, 0.01), place(hx - 0.1, top - 0.16, 0), tone(MARBLE, r), { moss: 0.6 });
    // she cannot walk into the pool: its rim is a low wall to her
    solid(0, -hz - 0.05, hx + 0.1, 0.12, 0, 0.6); solid(0, hz + 0.05, hx + 0.1, 0.12, 0, 0.6);
    solid(-hx - 0.05, 0, 0.12, hz, 0, 0.6); solid(hx + 0.05, 0, 0.12, hz, 0, 0.6);
  }

  // ---- the court's paving: slabs in courses, some lifted or cracked, many gone to turf
  const slabAt = new Map();
  {
    const sw = 1.2, sd = 0.9;
    for (let z = -COURT.hz; z < COURT.hz - 0.01; z += sd) {
      const off = (Math.round((z + COURT.hz) / sd) % 2) * sw * 0.5;
      for (let x = -COURT.hx - off; x < COURT.hx - 0.01; x += sw) {
        const x0 = Math.max(-COURT.hx, x), x1 = Math.min(COURT.hx, x + sw), w = x1 - x0, cx = (x0 + x1) / 2, cz = z + sd / 2;
        if (w < 0.25) continue;
        if (Math.abs(cx) < POOL.hx + POOL.coping + w / 2 - 0.05 && Math.abs(cz) < POOL.hz + POOL.coping + sd / 2 - 0.05) continue;
        // the runnel crosses the court: no slab over it
        if (streamAt(cx, cz).d < 0.55 && streamAt(cx, cz).which === 'in') continue;
        const edge = Math.max(Math.abs(cx) / COURT.hx, Math.abs(cz) / COURT.hz);
        const n = fbm(cx * 0.25, cz * 0.25, 2, SEED + 301);
        const gone = r() < 0.06 + smoothstep(0.65, 1, edge) * 0.45 + (n - 0.5) * 0.4;
        if (gone) continue;
        const tilt = r() < 0.25 ? (r() - 0.5) * 0.08 : (r() - 0.5) * 0.015;
        const y = 0.02 + r() * 0.025 + (r() < 0.15 ? r() * 0.05 : 0);
        const c = tone(PAVING, r, 0.1);
        const opts = { moss: 0.15 + edge * 0.3, mossTop: 0.12 + (n - 0.4) * 0.35, foot: 0.4 };
        if (r() < 0.18) { // cracked across
          const k = 0.3 + r() * 0.4;
          marble.add(roughBox(w * k - 0.03, 0.1, sd - 0.03, r, 0.015), place(x0 + w * k / 2, y, cz, (r() - 0.5) * 0.04, tilt, tilt), c, opts);
          marble.add(roughBox(w * (1 - k) - 0.03, 0.1, sd - 0.03, r, 0.015), place(x0 + w * k + w * (1 - k) / 2, y + (r() - 0.5) * 0.03, cz, (r() - 0.5) * 0.04, -tilt, tilt * 0.5), c, opts);
        } else {
          marble.add(roughBox(w - 0.025, 0.1, sd - 0.025, r, 0.015), place(cx, y, cz, (r() - 0.5) * 0.015, tilt, tilt * 0.6), c, opts);
        }
        slabAt.set(Math.floor(cx / 0.3) + ',' + Math.floor(cz / 0.3), true);
        for (let i = Math.floor(x0 / 0.3); i <= Math.floor(x1 / 0.3); i++) for (let j = Math.floor(z / 0.3); j <= Math.floor((z + sd) / 0.3); j++) slabAt.set(i + ',' + j, y + 0.05);
      }
    }
  }

  // ---- the walls: courses of blocks, the top ragged, each run fallen to its own heights
  const wn = (seed) => (t) => fbm(t * 0.35, seed, 3, SEED + 310);
  WALLS.forEach(([x0, z0, x1, z1, h0], wi) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, rot = Math.atan2(-uz, ux);
    const bal = Math.abs(x0 + GARDEN.hx) < 0.01 && Math.abs(x1 + GARDEN.hx) < 0.01;
    const T = GARDEN.wallT, hn = wn(wi * 3.7);
    if (bal) { balustrade(x0, z0, x1, z1); return; }
    const course = 0.36;
    let row = 0;
    for (let y = 0; y < h0 + 0.5; y += course, row++) {
      let t = (row % 2) * 0.35;
      while (t < len - 0.05) {
        const bl = Math.min(0.55 + r() * 0.35, len - t);
        const tm = t + bl / 2;
        // the wall's standing height here: ragged, with breaks right down near the ends of runs
        const ends = smoothstep(0, 2.5, Math.min(tm, len - tm));
        const hHere = h0 * clamp(0.35 + hn(tm) * 1.1, 0.15, 1.05) * (0.45 + 0.55 * ends);
        if (y + course * 0.5 > hHere) { t += bl; continue; }
        const x = x0 + ux * tm, z = z0 + uz * tm, gy = Math.min(heightAt(x, z), 0.05) ;
        const out = (r() - 0.5) * 0.05 + (y > hHere - course * 1.5 ? (r() - 0.5) * 0.1 : 0);
        stone.add(roughBox(bl - 0.02, course - 0.015, T * (0.92 + r() * 0.1), r, 0.04),
          place(x - uz * out, gy + y + course / 2, z + ux * out, rot + (r() - 0.5) * 0.04, (r() - 0.5) * 0.02, (r() - 0.5) * 0.03),
          tone(STONE, r, 0.14), { moss: 0.35, mossTop: y + course > hHere - course ? 0.3 : 0, foot: 0.15 });
        t += bl;
      }
    }
    // solids, in pieces along the run, as high as the wall stands
    for (let t = 0; t < len; t += 1) {
      const tm = Math.min(len, t + 0.5), ends = smoothstep(0, 2.5, Math.min(tm, len - tm));
      const hHere = h0 * clamp(0.35 + hn(tm) * 1.1, 0.15, 1.05) * (0.45 + 0.55 * ends);
      solid(x0 + ux * tm, z0 + uz * tm, 0.55, T / 2 + 0.05, rot, hHere);
    }
    // fallen blocks on either side, more where the wall is low
    const nf = Math.round(len * 0.6);
    for (let i = 0; i < nf; i++) {
      const tm = r() * len, hHere = h0 * clamp(0.35 + hn(tm) * 1.1, 0.15, 1.05);
      if (r() > 1.2 - hHere / h0) continue;
      const side = r() < 0.5 ? -1 : 1, dist = 0.6 + r() * r() * 2.2;
      const x = x0 + ux * tm - uz * side * dist, z = z0 + uz * tm + ux * side * dist;
      if (Math.abs(x) < COURT.hx + 0.3 && Math.abs(z) < COURT.hz + 0.3) continue;
      const bl = 0.5 + r() * 0.35;
      stone.add(roughBox(bl, course, T * 0.9, r, 0.06), place(x, heightAt(x, z) + course * 0.35, z, r() * Math.PI, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5), tone(STONE, r, 0.16), { moss: 0.7, mossTop: 0.35 });
      if (r() < 0.4) solid(x, z, bl * 0.45, 0.3, r() * Math.PI, 0.35);
    }
  });

  // ---- the west balustrade: plinth, balusters, a rail; broken and gapped
  function balustrade(x0, z0, x1, z1) {
    const len = Math.abs(z1 - z0), dir = Math.sign(z1 - z0), x = x0 + 0.1;
    const bal = lathe(BALUSTER, 10);
    // plinth
    for (let t = 0; t < len; t += 1.2) {
      const l = Math.min(1.2, len - t), z = z0 + dir * (t + l / 2);
      marble.add(roughBox(0.5, 0.22, l - 0.02, r, 0.02), place(x, 0.11, z), tone(MARBLE, r), { moss: 0.5 });
    }
    // balusters and rail, in bays of about 2 m between square posts
    const bays = Math.round(len / 2.2), bl = len / bays;
    for (let b = 0; b < bays; b++) {
      const zb = z0 + dir * b * bl, broken = r();
      // posts
      marble.add(roughBox(0.34, 0.95, 0.34, r, 0.02), place(x, 0.22 + 0.47, zb + dir * 0.17), tone(MARBLE, r), { moss: 0.45 });
      if (broken < 0.25) { // the bay is gone: a baluster or two lying in the grass beyond
        for (let i = 0; i < 2; i++) {
          const fx = x - 0.6 - r() * 1.5, fz = zb + dir * r() * bl;
          marble.add(bal, place(fx, heightAt(fx, fz) + 0.07, fz, r() * Math.PI, Math.PI / 2, 0), tone(MARBLE, r), { moss: 0.6 });
        }
        continue;
      }
      const n = Math.floor((bl - 0.4) / 0.26);
      for (let i = 0; i < n; i++) {
        const z = zb + dir * (0.4 + (i + 0.5) * (bl - 0.4) / n);
        if (broken < 0.45 && r() < 0.35) continue;
        marble.add(bal, place(x, 0.22, z, r() * 6, (r() - 0.5) * 0.03, (r() - 0.5) * 0.03), tone(MARBLE, r), { moss: 0.4 });
      }
      if (broken > 0.45) marble.add(roughBox(0.42, 0.12, bl - 0.36, r, 0.02), place(x, 0.22 + 0.64 + 0.06, zb + dir * (bl / 2 + 0.17), 0, (r() - 0.5) * 0.02, 0), tone(MARBLE, r), { moss: 0.3, mossTop: 0.25, foot: 0.1 });
      solid(x, zb + dir * bl / 2, 0.3, bl / 2, 0, broken > 0.45 ? 0.95 : 0.85);
    }
    marble.add(roughBox(0.34, 0.95, 0.34, r, 0.02), place(x, 0.69, z1 - dir * 0.17), tone(MARBLE, r), { moss: 0.45 });
  }

  // ---- the steps down the bank, north of the overflow
  {
    const zc = WEST_STEPS.z - 3.1, half = 1.5;
    let prev = 0;
    for (let i = 0; i < 40; i++) {
      const x = -GARDEN.hx - 0.3 - i * 0.42;
      const want = Math.max(heightAt(x - 0.21, zc - half), heightAt(x - 0.21, zc + half), heightAt(x - 0.21, zc));
      const top = Math.min(prev - (i ? 0.08 : 0), want + 0.12);
      if (i > 0 && want > prev - 0.02) break;
      // two or three stones a step, one or two askew
      for (let k = 0; k < 3; k++) {
        const zz = zc - half + (k + 0.5) * (2 * half / 3);
        marble.add(roughBox(0.46, 0.5, 2 * half / 3 - 0.04, r, 0.03), place(x, top - 0.25 + (r() - 0.5) * 0.03, zz, (r() - 0.5) * 0.06, (r() - 0.5) * 0.04, (r() - 0.5) * 0.06), tone(MARBLE, r), { moss: 0.5, mossTop: 0.15 });
      }
      prev = top;
      if (prev < want - 0.3) break;
    }
    // cheeks either side
    for (const s of [-1, 1]) solid(-GARDEN.hx - 3, zc + s * (half + 0.15), 3.5, 0.12, 0, 0.0);
    solids.pop(); solids.pop(); // the cheeks are open: the bank is walkable beside the steps
  }

  // ---- the gate posts, one capstone fallen
  for (const s of [-1, 1]) {
    const z = GATE.z + s * (GATE.half + 0.35);
    for (let y = 0; y < 2.5; y += 0.42) stone.add(roughBox(0.8, 0.4, 0.8, r, 0.025), place(GATE.x, y + 0.2, z, (r() - 0.5) * 0.03), tone(STONE, r, 0.08), { moss: 0.3, foot: 0.15 });
    if (s < 0) stone.add(roughBox(1.0, 0.22, 1.0, r, 0.02), place(GATE.x, 2.63, z), tone(STONE, r), { moss: 0.2, mossTop: 0.3 });
    else stone.add(roughBox(1.0, 0.22, 1.0, r, 0.03), place(GATE.x + 1.1, heightAt(GATE.x + 1.1, z + 0.6) + 0.15, z + 0.6, 0.5, 0.25, 0.15), tone(STONE, r), { moss: 0.6, mossTop: 0.4 });
    solid(GATE.x, z, 0.42, 0.42, 0, 2.6);
  }

  // ---- column drums, an urn on its plinth and one toppled, a fallen statue's plinth
  {
    const col = new THREE.CylinderGeometry(0.34, 0.36, 0.8, 16, 1);
    col.computeBoundingBox();
    // a standing broken column at the court's north-west corner, its drums beside it
    const cx = -COURT.hx + 0.9, cz = -COURT.hz + 0.8;
    marble.add(roughBox(0.95, 0.3, 0.95, r, 0.02), place(cx, 0.15, cz), tone(MARBLE, r), { moss: 0.5 });
    marble.add(col, place(cx, 0.7, cz, 0.3), tone(MARBLE, r), { moss: 0.4 });
    marble.add(col, place(cx + 0.02, 1.5, cz, 1.1, 0.02, 0.03), tone(MARBLE, r), { moss: 0.3, mossTop: 0.3 });
    marble.add(col, place(cx + 1.5, 0.34, cz + 0.4, 0.6, 0, Math.PI / 2), tone(MARBLE, r), { moss: 0.7 });
    marble.add(col, place(cx + 1.2, 0.34, cz + 1.4, 2.2, 0, Math.PI / 2), tone(MARBLE, r), { moss: 0.7 });
    solid(cx, cz, 0.5, 0.5, 0, 1.9); solid(cx + 1.4, cz + 0.9, 0.5, 0.9, 0.9, 0.7);
    // its partner, broken off low, across the court
    const dx = COURT.hx - 0.9, dz = COURT.hz - 0.8;
    marble.add(roughBox(0.95, 0.3, 0.95, r, 0.02), place(dx, 0.15, dz), tone(MARBLE, r), { moss: 0.5 });
    marble.add(col, place(dx, 0.62, dz, 0.3, 0, 0, 0.8), tone(MARBLE, r), { moss: 0.4, mossTop: 0.4 });
    solid(dx, dz, 0.5, 0.5, 0, 1.0);
    // urns: one on a plinth at the court's south-west, one fallen at the north-east
    const urn = lathe(URN, 14);
    const ux = -COURT.hx + 0.8, uz = COURT.hz - 0.8;
    marble.add(roughBox(0.7, 0.6, 0.7, r, 0.02), place(ux, 0.3, uz), tone(MARBLE, r), { moss: 0.5 });
    marble.add(urn, place(ux, 0.6, uz, 0.4), tone(MARBLE, r), { moss: 0.35 });
    solid(ux, uz, 0.38, 0.38, 0, 1.5);
    const vx = COURT.hx - 0.8, vz = -COURT.hz + 0.8;
    marble.add(roughBox(0.7, 0.6, 0.7, r, 0.02), place(vx, 0.3, vz), tone(MARBLE, r), { moss: 0.5 });
    marble.add(urn, place(vx + 0.9, 0.3, vz + 0.3, 2.1, 0, Math.PI / 2 - 0.15), tone(MARBLE, r), { moss: 0.6 });
    solid(vx, vz, 0.38, 0.38, 0, 0.6);
  }

  // ---- the runnel: a stone channel carrying the stream from the wall to the spout
  {
    const pts = STREAM_IN.filter(([x, z]) => Math.abs(x) <= GARDEN.hx + 2 && Math.abs(z) <= GARDEN.hz + 2);
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, rot = Math.atan2(-uz, ux);
      for (let t = 0; t < l; t += 0.8) {
        const sl = Math.min(0.8, l - t), x = ax + ux * (t + sl / 2), z = az + uz * (t + sl / 2);
        if (Math.abs(x - POOL.hx - 0.3) < 0.4 && Math.abs(z) < 0.4) continue;
        const s = streamAt(x, z), bed = s.y - 0.14;
        for (const side of [-1, 1]) {
          stone.add(roughBox(sl - 0.02, 0.32, 0.18, r, 0.02), place(x - uz * side * 0.42, bed + 0.12, z + ux * side * 0.42, rot + (r() - 0.5) * 0.03), tone(STONE, r), { moss: 0.7, mossTop: 0.2 });
        }
        stone.add(roughBox(sl - 0.02, 0.06, 0.7, r, 0.01), place(x, bed - 0.03, z, rot), [0.45, 0.46, 0.38], { moss: 0.9, foot: 0 });
      }
    }
  }

  // ---- materials and meshes
  const mt = marbleTextures(512), st = stoneTextures(512);
  const mat = (t, rough) => new THREE.MeshStandardMaterial({ vertexColors: true, map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(1, 1), roughness: rough, metalness: 0 });
  const group = new THREE.Group();
  group.name = 'ruins';
  for (const [mason, m] of [[marble, mat(mt, 0.62)], [stone, mat(st, 0.9)]]) {
    const mesh = new THREE.Mesh(mason.build(), m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  scene.add(group);

  /** The height of paving (or a step) underfoot at (x, z), if any. */
  const surfaces = (x, z) => {
    const v = slabAt.get(Math.floor(x / 0.3) + ',' + Math.floor(z / 0.3));
    return typeof v === 'number' ? v : null;
  };
  return { group, solids, surfaces, tris: (marble.idx.length + stone.idx.length) / 3 };
}
