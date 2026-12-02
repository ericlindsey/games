// Particles: explosions, impact sparks, muzzle flashes. One pooled Points
// object, additive, sized in metres. Each particle keeps the velocity of what
// spawned it (so a wreck's debris keeps its momentum) plus a spread velocity
// that dies away.
import * as THREE from 'three';

export class Particles {
  constructor(scene, max = 2500) {
    this.max = max;
    this.next = 0;
    this.pos = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3);
    this.spread = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.damp = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('col', this.aCol);
    geo.setAttribute('size', this.aSize);
    this.material = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 500 } },
      vertexShader: /* glsl */`
        attribute float size; attribute vec4 col; varying vec4 vCol; uniform float scale;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          vCol = col;
          gl_PointSize = col.a <= 0.0 ? 0.0 : clamp(size * scale / max(-mv.z, 0.1), 1.5, 512.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec4 vCol;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r2 = dot(c, c) * 4.0;
          float a = exp(-r2 * 3.5) * (1.0 - r2);
          if (a <= 0.0) discard;
          gl_FragColor = vec4(vCol.rgb * vCol.a * a, 1.0);
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  /** Pixels per metre at 1 m distance; call on resize. */
  setScale(heightPx, fovDeg) {
    this.material.uniforms.scale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  emit({ x, y, z }, base, sx, sy, sz, life, size, grow, c0, c1, damp = 2) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.base[i * 3] = base ? base.x : 0; this.base[i * 3 + 1] = base ? base.y : 0; this.base[i * 3 + 2] = base ? base.z : 0;
    this.spread[i * 3] = sx; this.spread[i * 3 + 1] = sy; this.spread[i * 3 + 2] = sz;
    this.life[i] = life; this.age[i] = 0;
    this.size0[i] = size; this.grow[i] = grow;
    this.c0.set(c0, i * 3); this.c1.set(c1, i * 3);
    this.damp[i] = damp;
  }

  burst(p, base, n, speed, life, size, grow, c0, c1, damp) {
    for (let k = 0; k < n; k++) {
      // random direction, speed biased toward the top
      let x, y, z, l;
      do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; l = x * x + y * y + z * z; } while (l > 1 || l < 0.01);
      l = Math.sqrt(l);
      const s = speed * (0.3 + 0.7 * Math.random());
      this.emit(p, base, (x / l) * s, (y / l) * s, (z / l) * s, life * (0.6 + 0.8 * Math.random()), size * (0.6 + 0.8 * Math.random()), grow, c0, c1, damp);
    }
  }

  explosion(p, base, scale = 1) {
    this.emit(p, base, 0, 0, 0, 0.16, 26 * scale, 1.2, [4, 3.2, 2.4], [2, 1, 0.3]);
    this.burst(p, base, 18, 26 * scale, 0.9, 6 * scale, 2.0, [1.5, 0.6, 0.15], [0.35, 0.07, 0.03], 2.5);
    this.burst(p, base, 50, 130 * scale, 0.8, 1.4 * scale, 0, [3.5, 2.6, 1.4], [1.2, 0.3, 0.05], 1.2);
    this.burst(p, base, 14, 14 * scale, 2.6, 2.6 * scale, 0.4, [1.4, 0.5, 0.15], [0.15, 0.03, 0.01], 0.3);
  }

  sparks(p, base, color = [3, 2.2, 1.2]) {
    this.emit(p, base, 0, 0, 0, 0.08, 6, 0, color, color);
    this.burst(p, base, 8, 60, 0.35, 0.7, 0, color, [0.6, 0.15, 0.03], 3);
  }

  flash(p, base, color, size = 2.2) {
    this.emit(p, base, 0, 0, 0, 0.05, size, 0, color, color);
  }

  update(dt) {
    const col = this.aCol.array, sz = this.aSize.array;
    for (let i = 0; i < this.max; i++) {
      if (this.age[i] >= this.life[i]) { if (col[i * 4 + 3] !== 0) col[i * 4 + 3] = 0; continue; }
      this.age[i] += dt;
      const t = Math.min(1, this.age[i] / this.life[i]);
      const d = Math.exp(-this.damp[i] * dt);
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        this.spread[j] *= d;
        this.pos[j] += (this.base[j] + this.spread[j]) * dt;
        col[i * 4 + k] = this.c0[j] + (this.c1[j] - this.c0[j]) * t;
      }
      col[i * 4 + 3] = t >= 1 ? 0 : (1 - t) * (1 - t);
      sz[i] = this.size0[i] * (1 + this.grow[i] * t);
    }
    this.aPos.needsUpdate = true;
    this.aCol.needsUpdate = true;
    this.aSize.needsUpdate = true;
  }
}
