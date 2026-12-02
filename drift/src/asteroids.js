// An endless asteroid field: a few hundred rocks, each in its own cube that
// wraps round the camera, so flying any distance at any speed you stay among
// them. A rock's cube grows with its size (110 radii across, at least 1900 m),
// so big rocks are seen from 1.5–3.6 km and small ones only near: each shrinks to
// nothing as it nears the edge of its own wrap sphere, at an angular size of
// about 1° or less, instead of popping in.
//
// Rock shapes are generated once (displaced icosahedra with craters, smooth
// normals, vertex colours) and drawn instanced: big rocks finely tessellated,
// small ones coarse.
import * as THREE from 'three';
import { mulberry32, makeNoise3, fbm } from './noise.js';

function smoothNormals(geo) {
  const pos = geo.attributes.position.array;
  const n = pos.length / 3;
  const acc = new Map();
  const key = (i) => `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`;
  const keys = new Array(n);
  for (let i = 0; i < n; i++) keys[i] = key(i);
  for (let f = 0; f < n; f += 3) {
    const ax = pos[f * 3], ay = pos[f * 3 + 1], az = pos[f * 3 + 2];
    const ux = pos[f * 3 + 3] - ax, uy = pos[f * 3 + 4] - ay, uz = pos[f * 3 + 5] - az;
    const vx = pos[f * 3 + 6] - ax, vy = pos[f * 3 + 7] - ay, vz = pos[f * 3 + 8] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) {
      const a = acc.get(keys[f + k]);
      if (a) { a[0] += nx; a[1] += ny; a[2] += nz; } else acc.set(keys[f + k], [nx, ny, nz]);
    }
  }
  const nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = acc.get(keys[i]);
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    nor[i * 3] = a[0] / l; nor[i * 3 + 1] = a[1] / l; nor[i * 3 + 2] = a[2] / l;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
}

function rockGeometry(detail, seed) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const noise = makeNoise3(seed);
  const rnd = mulberry32(seed * 7 + 3);
  const craters = [];
  const nc = 5 + Math.floor(rnd() * 8);
  for (let i = 0; i < nc; i++) {
    const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
    craters.push({ v, r: 0.15 + rnd() * 0.4, depth: 0.04 + rnd() * 0.1 });
  }
  const stretch = new THREE.Vector3(1, 0.7 + rnd() * 0.3, 0.55 + rnd() * 0.35);
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const o = rnd() * 100;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let h = 0.3 * fbm(noise, v.x * 1.2 + o, v.y * 1.2, v.z * 1.2, 3);
    const ridge = 1 - Math.abs(noise(v.x * 3.3, v.y * 3.3 + o, v.z * 3.3));
    h += 0.08 * ridge * ridge;
    h += 0.035 * fbm(noise, v.x * 9 + o, v.y * 9, v.z * 9, 2);
    let cr = 0;
    for (const c of craters) {
      const d = Math.acos(Math.max(-1, Math.min(1, v.dot(c.v)))) / c.r;
      if (d < 1) { cr += c.depth * (d * d - 1 + 0.3 * d * d * d * d); }
      else if (d < 1.4) { const e = 1 - (d - 1) / 0.4; cr += c.depth * 0.3 * e * e; }
    }
    h += cr;
    const r = 1 + h;
    pos.setXYZ(i, v.x * r * stretch.x, v.y * r * stretch.y, v.z * r * stretch.z);
    // colour: grey-brown, darker in crater floors, lighter on ridges, mottled
    const m = 0.5 + 0.5 * noise(v.x * 5 + 11, v.y * 5, v.z * 5 + o);
    const shade = 0.22 + 0.12 * m + 0.25 * Math.max(0, h) + Math.min(0, cr) * 1.2;
    const warm = 0.5 + 0.5 * noise(v.x * 2 + 40, v.y * 2, v.z * 2);
    colors[i * 3] = shade * (1.0 + 0.12 * warm);
    colors[i * 3 + 1] = shade * (0.95 + 0.03 * warm);
    colors[i * 3 + 2] = shade * (0.9 - 0.08 * warm);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  smoothNormals(geo);
  geo.computeBoundingSphere();
  // the collision radius: the mean extent of the stretched shape
  geo.userData.extent = (stretch.x + stretch.y + stretch.z) / 3;
  return geo;
}

export class AsteroidField {
  constructor(scene, quality, seed = 11) {
    const nBig = { low: 50, medium: 80, high: 120 }[quality] ?? 80;
    const count = nBig + ({ low: 144, medium: 234, high: 324 }[quality] ?? 234);
    this.count = count;
    const rnd = mulberry32(seed);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0.0, envMapIntensity: 1.0 });
    // IcosahedronGeometry(1, d) has 20·(d+1)² triangles
    const bigDetail = { low: 8, medium: 12, high: 16 }[quality] ?? 12;
    const smallDetail = quality === 'low' ? 4 : 6;
    const kinds = [
      { geo: rockGeometry(bigDetail, 101), big: true },
      { geo: rockGeometry(bigDetail, 202), big: true },
      { geo: rockGeometry(smallDetail, 303) },
      { geo: rockGeometry(smallDetail, 404) },
      { geo: rockGeometry(smallDetail - 1, 505) },
      { geo: rockGeometry(smallDetail - 2, 606) },
    ];
    this.L = new Float32Array(count);          // each rock's wrap cube edge (m)
    this.base = new Float32Array(count * 3);
    this.drift = new Float32Array(count * 3);
    this.radius = new Float32Array(count);     // full-size collision radius
    this.pos = new Float32Array(count * 3);    // current world position
    this.rad = new Float32Array(count);        // current (faded) collision radius
    this.scl = [];
    this.rot = [];
    this.spinAxis = [];
    this.spinRate = new Float32Array(count);
    this.kind = new Uint8Array(count);
    this.slot = new Uint16Array(count);
    const perKind = kinds.map(() => 0);
    for (let i = 0; i < count; i++) {
      const big = i < nBig;
      const k = big ? Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 4);
      const r = big ? 28 + rnd() * 60 : 2.5 * Math.pow(22 / 2.5, Math.pow(rnd(), 1.8));
      const L = this.L[i] = Math.min(9000, Math.max(1900, r * 110));
      let x, y, z;
      do {
        x = (rnd() - 0.5) * L; y = (rnd() - 0.5) * L; z = (rnd() - 0.5) * L;
      } while (Math.hypot(x, y, z) < 90 + r);
      this.base.set([x, y, z], i * 3);
      const ds = rnd() * 3;
      const dv = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(ds);
      this.drift.set([dv.x, dv.y, dv.z], i * 3);
      this.radius[i] = r * kinds[k].geo.userData.extent;
      this.scl.push(new THREE.Vector3(r, r * (0.8 + rnd() * 0.4), r * (0.8 + rnd() * 0.4)));
      this.rot.push(new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3)));
      this.spinAxis.push(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize());
      this.spinRate[i] = (0.05 + rnd() * 0.3) / Math.sqrt(r / 5);
      this.kind[i] = k;
      this.slot[i] = perKind[k]++;
    }
    this.meshes = kinds.map((kd, k) => {
      const m = new THREE.InstancedMesh(kd.geo, material, Math.max(1, perKind[k]));
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const c = new THREE.Color();
      for (let s = 0; s < perKind[k]; s++) {
        const t = rnd();
        c.setRGB(0.85 + 0.3 * t, 0.85 + 0.2 * t, 0.85 + 0.1 * (1 - t));
        m.setColorAt(s, c);
      }
      scene.add(m);
      return m;
    });
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this.keepOut = [];     // [{ c: Vector3, r }]: no rock within r (+ its own radius) of c
  }

  update(t, cam) {
    const { _m, _q, _p, _s } = this;
    for (let i = 0; i < this.count; i++) {
      const L = this.L[i], R = L / 2, fade0 = R * 0.8;
      let x = this.base[i * 3] + this.drift[i * 3] * t - cam.x;
      let y = this.base[i * 3 + 1] + this.drift[i * 3 + 1] * t - cam.y;
      let z = this.base[i * 3 + 2] + this.drift[i * 3 + 2] * t - cam.z;
      x -= L * Math.round(x / L); y -= L * Math.round(y / L); z -= L * Math.round(z / L);
      const d = Math.hypot(x, y, z);
      let f = d <= fade0 ? 1 : d >= R ? 0 : 1 - (d - fade0) / (R - fade0);
      this.pos[i * 3] = cam.x + x; this.pos[i * 3 + 1] = cam.y + y; this.pos[i * 3 + 2] = cam.z + z;
      // shrink away from the sector's structures (gate, rings, targets)
      for (const k of this.keepOut) {
        const gap = Math.hypot(this.pos[i * 3] - k.c.x, this.pos[i * 3 + 1] - k.c.y, this.pos[i * 3 + 2] - k.c.z) - k.r - this.radius[i];
        if (gap < 80) f *= Math.max(0, gap / 80);
      }
      f = f * f * (3 - 2 * f);
      this.rad[i] = this.radius[i] * f;
      _p.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
      _q.setFromAxisAngle(this.spinAxis[i], this.spinRate[i] * t).multiply(this.rot[i]);
      _s.copy(this.scl[i]).multiplyScalar(Math.max(f, 1e-4));
      _m.compose(_p, _q, _s);
      this.meshes[this.kind[i]].setMatrixAt(this.slot[i], _m);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  /**
   * First rock the segment a→b passes within `pad` of (radius + pad), or null.
   * Returns { i, t (0..1 along the segment), point }.
   */
  segmentHit(a, b, pad = 0) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len2 = dx * dx + dy * dy + dz * dz;
    let best = null, bestT = Infinity;
    for (let i = 0; i < this.count; i++) {
      const r = this.rad[i] + pad;
      if (r <= pad) continue;
      const cx = this.pos[i * 3] - a.x, cy = this.pos[i * 3 + 1] - a.y, cz = this.pos[i * 3 + 2] - a.z;
      // quick reject
      const proj = len2 > 0 ? (cx * dx + cy * dy + cz * dz) / len2 : 0;
      const tc = Math.max(0, Math.min(1, proj));
      const ex = cx - dx * tc, ey = cy - dy * tc, ez = cz - dz * tc;
      if (ex * ex + ey * ey + ez * ez > r * r) continue;
      // entry point along the segment
      const c2 = cx * cx + cy * cy + cz * cz - r * r;
      let tHit;
      if (c2 <= 0) tHit = 0;
      else {
        const bq = cx * dx + cy * dy + cz * dz;
        const disc = bq * bq - len2 * c2;
        tHit = disc > 0 ? (bq - Math.sqrt(disc)) / len2 : tc;
      }
      if (tHit < bestT) { bestT = tHit; best = i; }
    }
    if (best === null) return null;
    return { i: best, t: bestT, point: { x: a.x + dx * bestT, y: a.y + dy * bestT, z: a.z + dz * bestT } };
  }

  /** Deepest rock overlapping a sphere: { i, nx, ny, nz (outward), depth } or null. */
  sphereContact(p, r) {
    let best = null;
    for (let i = 0; i < this.count; i++) {
      const R = this.rad[i];
      if (R <= 0) continue;
      const x = p.x - this.pos[i * 3], y = p.y - this.pos[i * 3 + 1], z = p.z - this.pos[i * 3 + 2];
      const d2 = x * x + y * y + z * z;
      const rr = R + r;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 1e-6;
      const depth = rr - d;
      if (!best || depth > best.depth) best = { i, nx: x / d, ny: y / d, nz: z / d, depth };
    }
    return best;
  }

  /** Rocks within `range` of their surface: calls fn(i, dx, dy, dz, dist, radius) with d = p − rock. */
  near(p, range, fn) {
    for (let i = 0; i < this.count; i++) {
      const R = this.rad[i];
      if (R <= 0) continue;
      const x = p.x - this.pos[i * 3], y = p.y - this.pos[i * 3 + 1], z = p.z - this.pos[i * 3 + 2];
      const d = Math.hypot(x, y, z);
      if (d - R < range) fn(i, x, y, z, d, R);
    }
  }
}
