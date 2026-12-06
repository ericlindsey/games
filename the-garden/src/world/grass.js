// Grass: clumps of blades round her, out to a quality's range, thick in the
// meadows and by water, thin under the trees, short and fine in the garden,
// none on paving or in water. One instanced mesh, refilled as she moves; each
// clump shrinks away toward the edge of the range so there is no line.

import * as THREE from 'three';
import { hash2, fbm, clamp } from '../util/noise.js';
import { SEED } from '../config.js';
import { heightAt, waterDepth, slopeAt } from './terrain.js';
import { habitat } from './wild.js';
import { inPool, inGarden, pathDist } from './layout.js';
import { groundColor } from './ground.js';
import { plantUniforms } from '../plants/materials.js';

const STEP = 0.42;

function clumpGeometry() {
  const pos = [], col = [], idx = [];
  const blades = 14;
  for (let b = 0; b < blades; b++) {
    const a = b / blades * Math.PI * 2 + b * 0.7, r = 0.03 + (b % 4) * 0.045;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r, h = 0.5 + ((b * 37) % 10) / 10 * 0.6, w = 0.014;
    const lean = 0.12 + ((b * 13) % 7) / 7 * 0.25, la = a + 0.4;
    const base = pos.length / 3;
    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, y = t * h, off = lean * t * t * h, ww = w * (1 - t * 0.85);
      const cx = bx + Math.cos(la) * off, cz = bz + Math.sin(la) * off;
      const px = -Math.sin(a) * ww, pz = Math.cos(a) * ww;
      pos.push(cx - px, y, cz - pz, cx + px, y, cz + pz);
      const k = 0.62 + 0.45 * t;
      col.push(k, k, k * 0.95, k, k, k * 0.95);
    }
    for (let s = 0; s < segs; s++) { const i = base + s * 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nrm = new Float32Array(pos.length); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1; // lit like the ground
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

export class Grass {
  constructor(scene, q, surfaces, blocked) {
    this.range = q.grassRange; this.density = q.grass; this.surfaces = surfaces; this.blocked = blocked;
    const side = Math.ceil((this.range * 2) / STEP);
    this.max = Math.ceil(side * side * 0.8 * this.density);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: plantUniforms.uTime, uWindDir: plantUniforms.uWindDir, uGust: plantUniforms.uGust });
      s.vertexShader = 'uniform float uTime;\nuniform vec2 uWindDir;\nuniform float uGust;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 ip = vec3( instanceMatrix[3][0], 0.0, instanceMatrix[3][2] );
          float ph = dot( ip.xz, vec2( 0.31, 0.23 ) );
          float sw = sin( uTime * 1.6 + ph ) * 0.6 + sin( uTime * 2.7 + ph * 1.7 ) * 0.25 + uGust * 1.2;
          float k = position.y * position.y * 0.35;
          transformed.xz += ( inverse( mat3( instanceMatrix ) ) * vec3( uWindDir.x, 0.0, uWindDir.y ) ).xz * sw * k;
        }`);
    };
    mat.customProgramCacheKey = () => 'grass';
    this.mesh = new THREE.InstancedMesh(clumpGeometry(), mat, this.max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.cx = 1e9; this.cz = 1e9;
    this.cache = new Map(); // grid cell -> { x, y, z, h, rot, r, g, b } or null
  }

  /** What grows at grid cell (i, j), cached: null for none. */
  cell(i, j) {
    const k = i * 100003 + j;
    let c = this.cache.get(k);
    if (c !== undefined) return c;
    c = null;
    const x = (i + hash2(i, j, SEED + 501)) * STEP, z = (j + hash2(i, j, SEED + 502)) * STEP;
    const h = habitat(x, z), garden = inGarden(x, z, -0.3);
    let d = 0.25 + h.meadow * 0.75 + h.glade * 0.6 + h.water * 0.9 + h.slope * 0.3 - h.wood * 0.55 - h.stones * 0.4 - h.thicket * 0.2;
    if (garden) d = 0.7;
    d *= clamp(fbm(x * 0.15, z * 0.15, 2, SEED + 503) * 0.8 + 0.7, 0, 1.3);
    if (hash2(i, j, SEED + 504) < d * this.density && !inPool(x, z, 0.6) && waterDepth(x, z) < 0.05 && this.surfaces(x, z) == null && pathDist(x, z) > 0.7 && slopeAt(x, z) < 1.1 && !this.blocked(x, z)) {
      const col = groundColor(x, z, new THREE.Color());
      const lush = 1.05 + h.water * 0.25 + h.meadow * 0.1;
      const tall = garden ? 0.45 : 0.55 + h.meadow * 0.5 + h.water * 0.6 - h.slope * 0.2;
      c = { x, y: heightAt(x, z) - 0.02, z, h: tall * (0.7 + hash2(i, j, SEED + 505) * 0.6), rot: hash2(i, j, SEED + 506) * 6.28, r: col.r * lush * 0.95, g: col.g * lush * 1.08, b: col.b * lush * 0.8 };
    }
    if (this.cache.size > 200000) this.cache.clear();
    this.cache.set(k, c);
    return c;
  }

  /** Refill round (px, pz) when she has moved far enough. */
  update(px, pz, force = false) {
    if (!force && Math.hypot(px - this.cx, pz - this.cz) < this.range * 0.15) return;
    this.cx = px; this.cz = pz;
    const R = this.range, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    const ic = this.mesh.instanceColor.array;
    let n = 0;
    for (let i = Math.floor((px - R) / STEP); i <= Math.floor((px + R) / STEP); i++) for (let j = Math.floor((pz - R) / STEP); j <= Math.floor((pz + R) / STEP); j++) {
      const c = this.cell(i, j);
      if (!c) continue;
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d > R) continue;
      const fade = clamp((R - d) / (R * 0.3), 0, 1);
      if (fade <= 0.05 || n >= this.max) continue;
      const k = c.h * fade;
      m.compose(p.set(c.x, c.y, c.z), q.setFromAxisAngle(Y, c.rot), s.set(0.9 + fade * 0.3, k, 0.9 + fade * 0.3));
      this.mesh.setMatrixAt(n, m);
      ic[n * 3] = c.r; ic[n * 3 + 1] = c.g; ic[n * 3 + 2] = c.b;
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}
