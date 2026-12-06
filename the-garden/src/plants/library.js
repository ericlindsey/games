// Plant geometry by species, variant and growth stage, built on first use and
// kept; and merging many placed plants into one pair of meshes.

import * as THREE from 'three';
import { SPECIES, SAPLING_CAP } from '../data/species.js';
import { STAGES } from '../systems/growth.js';
import { hashStr } from '../util/noise.js';
import { Builder } from './builder.js';
import { FORMS } from './forms.js';

export const VARIANTS = 4;
const cache = new Map();
let detail = 1;
export function setDetail(q) { if (q !== detail) { detail = q; cache.clear(); } }

/**
 * Geometry for one plant: { wood, leaf } (either may be null), in plant-local
 * space. `g` overrides the stage's growth (weeds part-cleared use their own).
 */
export function plantGeometry(id, variant, stage, wild = true) {
  const key = id + '|' + variant + '|' + stage + '|' + (wild ? 1 : 0);
  let geo = cache.get(key);
  if (geo) return geo;
  geo = buildPlant(id, variant, stage, wild);
  cache.set(key, geo);
  return geo;
}

/** The same, built fresh and not kept (for a one-off use such as an icon). */
export function buildPlant(id, variant, stage, wild = true) {
  const sp = SPECIES[id];
  if (!sp) throw new Error('no species ' + id);
  let g = STAGES[stage];
  if (sp.kind === 'tree' && !wild) g *= SAPLING_CAP; // a tree grown in the garden stays young in this life
  const b = new Builder(hashStr(id) + variant * 1013 + stage * 7, detail);
  if (!wild) { b.leafK = 1.25; b.flowerK = 1.3; b.dense = 1.35; } // hers, tended: fuller than the wild
  else if (sp.kind !== 'tree') { b.leafK = 1.1; b.flowerK = 1.15; }
  FORMS[sp.form](b, sp, g);
  return b.build();
}

const heights = new Map();
/** How tall a plant's geometry stands (metres), cached. */
export function plantHeight(id, variant, stage, wild = true) {
  const key = id + '|' + variant + '|' + stage + '|' + (wild ? 1 : 0);
  let h = heights.get(key);
  if (h == null) {
    const geo = plantGeometry(id, variant, stage, wild);
    h = 0.05;
    for (const part of [geo.wood, geo.leaf]) if (part) { const P = part.attributes.position.array; for (let i = 1; i < P.length; i += 3) if (P[i] > h) h = P[i]; }
    heights.set(key, h);
  }
  return h;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Matrix3(), _v = new THREE.Vector3();

/**
 * Merge placed plants into geometries. `items`: [{ geo: { wood, leaf }, x, y, z, rot, scale, stretch }]
 * (`stretch` scales the height alone).
 * Positions become world space (so wind phases differ plant to plant).
 */
export function mergePlants(items) {
  const out = {};
  for (const part of ['wood', 'leaf']) {
    let nv = 0, ni = 0;
    for (const it of items) { const g = it.geo[part]; if (g) { nv += g.attributes.position.count; ni += g.index.count; } }
    if (!nv) { out[part] = null; continue; }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), wind = new Float32Array(nv * 3);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let ov = 0, oi = 0;
    for (const it of items) {
      const g = it.geo[part];
      if (!g) continue;
      _q.setFromAxisAngle(_y, it.rot ?? 0);
      const s = it.scale ?? 1;
      _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(s, s * (it.stretch ?? 1), s));
      _n.getNormalMatrix(_m);
      const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array, C = g.attributes.color.array, W = g.attributes.wind.array, I = g.index.array;
      const n = g.attributes.position.count, tint = it.tint;
      for (let i = 0; i < n; i++) {
        _v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(_m);
        pos[(ov + i) * 3] = _v.x; pos[(ov + i) * 3 + 1] = _v.y; pos[(ov + i) * 3 + 2] = _v.z;
        _v.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyMatrix3(_n).normalize();
        nrm[(ov + i) * 3] = _v.x; nrm[(ov + i) * 3 + 1] = _v.y; nrm[(ov + i) * 3 + 2] = _v.z;
        uv[(ov + i) * 2] = U[i * 2]; uv[(ov + i) * 2 + 1] = U[i * 2 + 1];
        if (tint) { col[(ov + i) * 3] = C[i * 3] * tint[0]; col[(ov + i) * 3 + 1] = C[i * 3 + 1] * tint[1]; col[(ov + i) * 3 + 2] = C[i * 3 + 2] * tint[2]; }
        else { col[(ov + i) * 3] = C[i * 3]; col[(ov + i) * 3 + 1] = C[i * 3 + 1]; col[(ov + i) * 3 + 2] = C[i * 3 + 2]; }
        wind[(ov + i) * 3] = W[i * 3] * s; wind[(ov + i) * 3 + 1] = W[i * 3 + 1] * s; wind[(ov + i) * 3 + 2] = W[i * 3 + 2];
      }
      for (let i = 0; i < I.length; i++) idx[oi + i] = I[i] + ov;
      ov += n; oi += I.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // normals in bytes: a quarter the memory, no visible difference
    const n8 = new Int8Array(nrm.length);
    for (let i = 0; i < nrm.length; i++) n8[i] = Math.round(nrm[i] * 127);
    g.setAttribute('normal', new THREE.BufferAttribute(n8, 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('wind', new THREE.BufferAttribute(wind, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    out[part] = g;
  }
  return out;
}
