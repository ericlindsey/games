// The nursery bed outside the gate: a low kerb of rough stones round a patch of
// dark turned earth in furrows, where plants she is not ready to place can wait.

import * as THREE from 'three';
import { NURSERY } from './layout.js';
import { heightAt } from './terrain.js';
import { rng, fbm } from '../util/noise.js';
import { SEED } from '../config.js';

const lin = (hex) => new THREE.Color(hex); // hex is sRGB; Color converts to the working (linear) space itself
const EARTH = lin(0x4a3a28), EARTH_LIGHT = lin(0x6a5640), KERB = lin(0x9a9284), MOSS = lin(0x6a7448);

export function makeNursery(scene) {
  const pos = [], col = [], idx = [];
  const { x: cx, z: cz, hx, hz } = NURSERY;
  // the earth: a grid a little raised and mounded in furrows running east-west
  const step = 0.12, nx = Math.ceil(hx * 2 / step), nz = Math.ceil(hz * 2 / step), c = new THREE.Color();
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = cx - hx + i * hx * 2 / nx, z = cz - hz + j * hz * 2 / nz;
    const edge = Math.min(i, nx - i, j, nz - j) * step;          // distance in from the kerb
    const furrow = 0.5 + 0.5 * Math.cos((z - cz) * Math.PI * 2 / 0.45);
    const n = fbm(x * 1.7, z * 1.7, 2, SEED + 701);
    const y = heightAt(x, z) + Math.min(1, edge / 0.15) * (0.06 + furrow * 0.035 + n * 0.015);
    pos.push(x, y, z);
    c.copy(EARTH).lerp(EARTH_LIGHT, furrow * 0.35 + n * 0.3);
    col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i;
    idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
  }
  // the kerb: rough stones laid end to end round the edge
  const r = rng(SEED + 702), box = new THREE.BoxGeometry(1, 1, 1, 2, 1, 2), P = box.attributes.position;
  const addStone = (x, z, len, ry) => {
    const w = 0.16 + r() * 0.05, h = 0.12 + r() * 0.06, base = pos.length / 3;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) + h * 0.3, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.12, ry + (r() - 0.5) * 0.15, (r() - 0.5) * 0.12)), new THREE.Vector3(len, h, w));
    const v = new THREE.Vector3(), tone = 0.85 + r() * 0.25;
    for (let k = 0; k < P.count; k++) {
      v.fromBufferAttribute(P, k);
      v.x *= 1 - (Math.abs(v.y) > 0.4 ? 0.12 : 0) + (r() - 0.5) * 0.08; v.z *= 1 + (r() - 0.5) * 0.15; // rounded, uneven
      v.applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      c.copy(KERB).multiplyScalar(tone).lerp(MOSS, P.getY(k) > 0 ? r() * 0.35 : 0.5);
      col.push(c.r, c.g, c.b);
    }
    for (let k = 0; k < box.index.count; k++) idx.push(box.index.getX(k) + base);
  };
  for (const [x0, z0, x1, z1] of [[cx - hx, cz - hz, cx + hx, cz - hz], [cx + hx, cz - hz, cx + hx, cz + hz], [cx + hx, cz + hz, cx - hx, cz + hz], [cx - hx, cz + hz, cx - hx, cz - hz]]) {
    const L = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0);
    for (let d = 0; d < L - 0.05;) {
      const len = Math.min(L - d, 0.28 + r() * 0.16), t = (d + len / 2) / L;
      addStone(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, len - 0.02, ry);
      d += len;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'nursery';
  scene.add(mesh);
  return mesh;
}
