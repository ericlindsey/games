// Space dust: faint motes fixed in the world, wrapped round the camera, drawn as
// streaks along your motion through them. With no nearby rock this is the only
// thing that shows your velocity, which is exactly why games add it.
import * as THREE from 'three';

export class Dust {
  constructor(scene, count = 900, size = 120) {
    this.count = count;
    this.L = size;
    this.base = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) this.base[i] = (Math.random() - 0.5) * size;
    this.tint = new Float32Array(count);
    for (let i = 0; i < count; i++) this.tint[i] = 0.4 + Math.random() * 0.6;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    this.mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /** `vel` is the camera's velocity through the world (m/s). */
  update(cam, vel) {
    const { L, count } = this;
    const half = L / 2;
    const P = this.posAttr.array, C = this.colAttr.array;
    // streak = how far a mote seems to travel in 1/25 s, clamped
    const sp = vel.length();
    const k = sp > 0 ? Math.min(0.04, 18 / sp) : 0;
    let sx = vel.x * k, sy = vel.y * k, sz = vel.z * k;
    if (sp * k < 0.12) { const m = 0.12 / Math.max(sp, 1e-6); sx = sp > 1e-3 ? vel.x * m : 0; sy = sp > 1e-3 ? vel.y * m : 0.12; sz = sp > 1e-3 ? vel.z * m : 0; }
    const bright = Math.min(1, 0.35 + sp / 60);
    for (let i = 0; i < count; i++) {
      let x = this.base[i * 3] - cam.x, y = this.base[i * 3 + 1] - cam.y, z = this.base[i * 3 + 2] - cam.z;
      x -= L * Math.round(x / L); y -= L * Math.round(y / L); z -= L * Math.round(z / L);
      const d = Math.hypot(x, y, z);
      let f = 1 - d / half;
      f = f <= 0 ? 0 : f * f;
      if (d < 3) f *= d / 3;
      const c = f * this.tint[i] * bright;
      const j = i * 6;
      P[j] = cam.x + x; P[j + 1] = cam.y + y; P[j + 2] = cam.z + z;
      P[j + 3] = P[j] + sx; P[j + 4] = P[j + 1] + sy; P[j + 5] = P[j + 2] + sz;
      C[j] = c * 0.8; C[j + 1] = c * 0.88; C[j + 2] = c;
      C[j + 3] = 0; C[j + 4] = 0; C[j + 5] = 0;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }
}
