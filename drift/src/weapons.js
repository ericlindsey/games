// Laser bolts: a pool per side, drawn instanced as glowing capsules stretched
// along their motion as the viewer sees it. Each is a quad turned to face the
// camera about its own axis, and at least as long as it is wide, so a bolt seen
// head-on (your own, from behind; theirs, coming at you) is a round glow, not
// an edge-on sliver.
import * as THREE from 'three';

const vert = /* glsl */`
varying float vU, vT, vLs, vW, vNear;
void main() {
  vec3 head = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 axis = mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0);
  float L = length(axis);
  vec3 back = axis / max(L, 1e-5);
  float w = length(mat3(instanceMatrix) * vec3(1.0, 0.0, 0.0));
  float dist = length(cameraPosition - head);
  w = max(w, dist * 0.004);                       // never thinner than ~3 px
  vNear = smoothstep(1.5, 7.0, dist);             // no blinding disc right at the muzzle
  vec3 toCam = (cameraPosition - head) / max(dist, 1e-4);
  vec3 b2 = back - toCam * dot(back, toCam);       // the tail direction as seen on screen
  float s = length(b2);
  vec3 side;
  if (s > 1e-3) { b2 /= s; side = cross(b2, toCam); }
  else { side = normalize(cross(abs(toCam.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), toCam)); b2 = cross(toCam, side); }
  float Ls = L * s;
  float along = mix(-0.5 * w, Ls + 0.5 * w, position.y);
  vU = position.x * w; vT = along; vLs = Ls; vW = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(head + b2 * along + side * position.x * w, 1.0);
}`;

const frag = /* glsl */`
uniform vec3 color;
varying float vU, vT, vLs, vW, vNear;
void main() {
  float t = clamp(vT, 0.0, vLs);
  float d = length(vec2(vU, vT - t)) / (0.5 * vW);
  if (d >= 1.0) discard;
  float fade = 1.0 - 0.75 * (vLs > 0.0 ? t / vLs : 0.0);
  float glow = exp(-d * d * 3.0) * (1.0 - d);
  float core = exp(-d * d * 16.0);
  gl_FragColor = vec4((color * glow + vec3(core) * 1.2) * fade * vNear, 1.0);
}`;

function quad() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  return geo;
}

let sharedGeo = null;

export class Bolts {
  constructor(scene, color, width, max = 200) {
    sharedGeo ??= quad();
    this.width = width;
    this.max = max;
    this.list = [];
    this.mesh = new THREE.InstancedMesh(sharedGeo, new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, uniforms: { color: { value: color } },
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }), max);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._z = new THREE.Vector3(0, 0, -1);
  }

  spawn(pos, vel, life, extra = {}) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ pos: pos.clone(), prev: pos.clone(), vel: vel.clone(), life, age: 0, ...extra });
  }

  clear() { this.list.length = 0; this.mesh.count = 0; }

  /**
   * Move every bolt; `hit(bolt)` tests bolt.prev→bolt.pos and returns true if it
   * struck something (the bolt is then removed). `viewVel` is the camera's velocity.
   */
  update(dt, viewVel, hit) {
    const keep = [];
    for (const b of this.list) {
      b.prev.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.age += dt;
      if (b.age > b.life) continue;
      if (hit(b)) continue;
      keep.push(b);
    }
    this.list = keep;
    const { _m, _q, _v, _s, _z } = this;
    let n = 0;
    for (const b of this.list) {
      _v.copy(b.vel).sub(viewVel);
      const sp = _v.length();
      if (sp < 1e-3) _v.set(0, 0, -1); else _v.multiplyScalar(1 / sp);
      // streak length ≈ distance moved (relative to the viewer) in 1/45 s, but never longer than the bolt has flown
      const len = Math.min(Math.max(sp / 45, 2.5), 16, Math.max(b.age * sp, 0.5));
      _q.setFromUnitVectors(_z, _v);
      _s.set(this.width, this.width, len);
      _m.compose(b.pos, _q, _s);
      this.mesh.setMatrixAt(n++, _m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
