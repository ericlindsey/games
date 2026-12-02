// The sky: a nebula and faint stars baked once into a cube map (the background
// and the environment light), plus things drawn live because they need to be
// crisp: bright stars, a ringed gas giant and the sun. The live parts sit in a
// group that follows the camera, so they are at infinity.
import * as THREE from 'three';
import { glowTexture } from './textures.js';

export const SUN_DIR = new THREE.Vector3(-0.8, 0.42, -0.3).normalize();
const PLANET_DIR = new THREE.Vector3(0.7, -0.22, -0.68).normalize();
const GALAXY_N = new THREE.Vector3(0.25, 0.92, 0.3).normalize();   // normal of the Milky-Way-like band
const CORE_DIR = new THREE.Vector3(0.2, 0.05, -1).normalize();     // brightest part of the band

const NOISE_GLSL = /* glsl */`
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec3 hash33(vec3 p3) { p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
float vnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

// ---------- baked cube map ----------

const bakeVert = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const bakeFrag = /* glsl */`
varying vec3 vDir;
uniform vec3 sunDir, galN, coreDir;
uniform float pixAngle;
${NOISE_GLSL}
float fbm(vec3 p, int oct) { float s = 0.0, a = 0.5; for (int i = 0; i < 9; i++) { if (i >= oct) break; s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }

vec3 starLayer(vec3 d, float scale, float density, float bright) {
  vec3 p = d * scale; vec3 c = floor(p);
  float sigma = 0.75 * pixAngle * scale;
  vec3 acc = vec3(0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 cell = c + vec3(x, y, z);
    float h = hash13(cell);
    if (h > density) continue;
    vec3 sp = normalize(cell + hash33(cell)) * scale;
    float dd = length(p - sp);
    float m = pow(hash13(cell + 7.1), 6.0) * 6.0 + 0.15;
    float t = hash13(cell + 3.3);
    vec3 col = mix(vec3(0.62, 0.72, 1.0), vec3(1.0, 0.82, 0.62), t);
    acc += col * m * exp(-dd * dd / (2.0 * sigma * sigma));
  }
  return acc * bright;
}

void main() {
  vec3 d = normalize(vDir);
  float g = dot(d, galN);
  float band = exp(-g * g / 0.09);
  float core = pow(max(dot(d, coreDir), 0.0), 6.0);
  vec3 q = d * 2.0;
  vec3 w = vec3(fbm(q + vec3(0.0, 3.0, 7.0), 6), fbm(q + vec3(5.2, 1.3, 2.8), 6), fbm(q + vec3(8.1, 4.4, 1.7), 6));
  float n = fbm(q * 1.4 + w * 2.0, 8);
  float n2 = fbm(q * 3.1 + w * 2.6 + 10.0, 8);
  float lane = smoothstep(0.48, 0.72, fbm(q * 2.6 + w * 1.4 + 20.0, 8));

  vec3 blue = vec3(0.012, 0.040, 0.12);
  vec3 violet = vec3(0.080, 0.020, 0.13);
  vec3 rose = vec3(0.26, 0.05, 0.10);
  vec3 gold = vec3(0.30, 0.17, 0.08);

  float neb = smoothstep(0.38, 0.85, n);
  vec3 col = mix(blue, violet, smoothstep(0.35, 0.65, w.x)) * neb * neb * (0.35 + 1.6 * band);
  col += rose * pow(smoothstep(0.52, 0.9, n2), 2.5) * (0.25 + 1.4 * band);
  // diffuse unresolved starlight along the band, brightest at the core
  col += vec3(0.026, 0.026, 0.036) * band * (0.3 + n) + gold * core * band * n * 0.35;
  col *= 1.0 - 0.8 * lane * smoothstep(0.1, 0.6, band + core);

  // stars: denser in the band, dimmed by its dust lanes
  float dens = 0.35 + 0.65 * band;
  vec3 st = starLayer(d, 340.0, 0.018 * dens, 0.12) + starLayer(d, 130.0, 0.025 * dens, 0.25);
  col += st * (1.0 - 0.7 * lane * band);

  // the sun's halo (its disc is a sprite)
  float sd = max(dot(d, sunDir), 0.0);
  col += vec3(1.0, 0.85, 0.65) * (pow(sd, 60.0) * 0.35 + pow(sd, 8.0) * 0.03);

  gl_FragColor = vec4(col, 1.0);
}`;

function bakeSky(renderer, size) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    vertexShader: bakeVert, fragmentShader: bakeFrag, side: THREE.BackSide, depthWrite: false,
    uniforms: {
      sunDir: { value: SUN_DIR }, galN: { value: GALAXY_N }, coreDir: { value: CORE_DIR },
      pixAngle: { value: (Math.PI / 2) / size },
    },
  });
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat));
  const cam = new THREE.CubeCamera(0.1, 10, rt);
  cam.update(renderer, scene);
  mat.dispose();
  return rt;
}

// ---------- bright stars ----------

function brightStars(count, seed = 3) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    // half the stars crowd toward the galactic band
    do {
      v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
    } while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
    v.normalize();
    if (i % 2 === 0) { v.addScaledVector(GALAXY_N, -v.dot(GALAXY_N) * 0.8).normalize(); }
    v.multiplyScalar(9000).toArray(pos, i * 3);
    const m = Math.pow(rnd(), 3);
    const t = rnd();
    const c = new THREE.Color().setRGB(0.7 + 0.3 * t, 0.78 + 0.1 * t, 1.0 - 0.35 * t);
    const b = 0.5 + 2.5 * m;
    col[i * 3] = c.r * b; col[i * 3 + 1] = c.g * b; col[i * 3 + 2] = c.b * b;
    size[i] = 1.4 + 2.6 * m;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { pr: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float size; attribute vec3 color; varying vec3 vCol; uniform float pr;
      void main() { vCol = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * pr; }`,
    fragmentShader: /* glsl */`
      varying vec3 vCol;
      void main() { vec2 c = gl_PointCoord - 0.5; float a = exp(-dot(c, c) * 18.0); gl_FragColor = vec4(vCol * a, 1.0); }`,
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.renderOrder = -10;
  pts.frustumCulled = false;
  return pts;
}

// ---------- the gas giant ----------

const planetVert = /* glsl */`
varying vec3 vN; varying vec3 vP; varying vec3 vWorld;
void main() {
  vP = position;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const planetFrag = /* glsl */`
varying vec3 vN; varying vec3 vP; varying vec3 vWorld;
uniform vec3 sunDir; uniform vec3 ringN; uniform vec3 center; uniform float radius;
${NOISE_GLSL}
float fbm4(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.07 + 3.1; a *= 0.5; } return s; }
void main() {
  vec3 n = normalize(vN);
  float lat = vP.y;
  float t = fbm4(vP * vec3(2.5, 9.0, 2.5));
  float b = lat * 7.5 + (t - 0.5) * 1.3;
  vec3 cream = vec3(0.78, 0.70, 0.56), tan = vec3(0.62, 0.45, 0.30), rust = vec3(0.45, 0.25, 0.16), pale = vec3(0.70, 0.72, 0.72);
  vec3 c = mix(cream, tan, 0.5 + 0.5 * sin(b * 3.1));
  c = mix(c, rust, smoothstep(0.55, 0.95, sin(b * 1.7 + 0.8)) * 0.7);
  c = mix(c, pale, smoothstep(0.75, 0.98, abs(lat)));
  c *= 0.85 + 0.3 * fbm4(vP * 14.0);

  float ndl = dot(n, sunDir);
  float light = smoothstep(-0.08, 0.5, ndl) * (0.4 + 0.6 * max(ndl, 0.0));
  // the rings' shadow: where the ray toward the sun crosses the ring plane inside the rings
  float dn = dot(sunDir, ringN);
  if (abs(dn) > 1e-3) {
    float tt = dot(center - vWorld, ringN) / dn;
    if (tt > 0.0) {
      float r = length(vWorld + sunDir * tt - center) / radius;
      float ring = smoothstep(1.4, 1.5, r) * (1.0 - smoothstep(2.15, 2.3, r)) * (0.55 + 0.35 * sin(r * 40.0));
      light *= 1.0 - 0.75 * ring;
    }
  }
  vec3 view = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - max(dot(n, view), 0.0), 3.0);
  vec3 col = c * light * 1.25 + vec3(0.45, 0.6, 0.9) * fres * smoothstep(-0.25, 0.4, ndl) * 0.9;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ringFrag = /* glsl */`
varying vec3 vP; varying vec3 vWorld;
uniform vec3 sunDir; uniform vec3 ringN; uniform vec3 center; uniform float radius;
float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float r = length(vP.xy);
  float dens = 0.5 * n1(r * 30.0) + 0.3 * n1(r * 85.0) + 0.2 * n1(r * 210.0);
  dens *= smoothstep(1.4, 1.5, r) * (1.0 - smoothstep(2.15, 2.3, r));
  dens *= 1.0 - 0.85 * smoothstep(0.02, 0.0, abs(r - 1.86) - 0.03);   // a gap
  // the planet's shadow
  vec3 oc = center - vWorld;
  float t = dot(oc, sunDir);
  float miss = length(vWorld + sunDir * t - center) / radius;
  float shadow = t > 0.0 ? smoothstep(0.97, 1.03, miss) : 1.0;
  float lit = 0.25 + 0.75 * abs(dot(ringN, sunDir));
  vec3 col = mix(vec3(0.70, 0.62, 0.50), vec3(0.85, 0.80, 0.72), n1(r * 12.0)) * lit * shadow * 1.6;
  gl_FragColor = vec4(col, dens * 0.85);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function planet() {
  const group = new THREE.Group();
  const R = 1250, dist = 7000;
  group.position.copy(PLANET_DIR).multiplyScalar(dist);
  group.rotation.set(0.42, 0.3, -0.35);
  group.updateMatrixWorld();
  const ringN = new THREE.Vector3(0, 1, 0).applyQuaternion(group.quaternion);
  const uniforms = {
    sunDir: { value: SUN_DIR }, ringN: { value: ringN },
    center: { value: new THREE.Vector3() }, radius: { value: R },
  };
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64),
    new THREE.ShaderMaterial({ vertexShader: planetVert, fragmentShader: planetFrag, uniforms }));
  body.scale.setScalar(R);
  body.renderOrder = -5;
  group.add(body);

  const ringGeo = new THREE.RingGeometry(1.4, 2.3, 160, 1);
  const ring = new THREE.Mesh(ringGeo, new THREE.ShaderMaterial({
    vertexShader: planetVert.replace('vN = normalize(mat3(modelMatrix) * normal);', ''),
    fragmentShader: ringFrag, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  ring.rotation.x = -Math.PI / 2;
  ring.scale.setScalar(R);
  ring.renderOrder = -4;
  group.add(ring);
  return { group, uniforms };
}

// ---------- assembly ----------

export function createSky(renderer, scene, quality) {
  const size = { low: 512, medium: 1024, high: 2048 }[quality] ?? 1024;
  const rt = bakeSky(renderer, size);
  scene.background = rt.texture;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromCubemap(rt.texture).texture;
  pmrem.dispose();

  const group = new THREE.Group();
  const stars = brightStars(quality === 'low' ? 700 : 1400);
  stars.material.uniforms.pr.value = renderer.getPixelRatio();
  group.add(stars);

  const pl = planet();
  group.add(pl.group);

  const sunTex = glowTexture(256, 0.06);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, color: new THREE.Color(1.0, 0.75, 0.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  halo.position.copy(SUN_DIR).multiplyScalar(9000);
  halo.scale.setScalar(2600);
  const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, color: new THREE.Color(4, 3.6, 3.0), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  disc.position.copy(halo.position);
  disc.scale.setScalar(420);
  group.add(halo, disc);
  scene.add(group);

  const light = new THREE.DirectionalLight(0xfff1dd, 3.2);
  light.position.copy(SUN_DIR).multiplyScalar(100);
  scene.add(light, light.target);
  scene.add(new THREE.HemisphereLight(0x3a4870, 0x22152a, 0.6));
  // light reflected off the gas giant: a weak warm fill from its side
  const fill = new THREE.DirectionalLight(0xffd9b0, 0.45);
  fill.position.copy(PLANET_DIR).multiplyScalar(100);
  scene.add(fill, fill.target);

  return {
    group,
    update(camPos) {
      group.position.copy(camPos);
      group.updateMatrixWorld();
      pl.group.getWorldPosition(pl.uniforms.center.value);
      light.position.copy(camPos).addScaledVector(SUN_DIR, 100);
      light.target.position.copy(camPos);
      fill.position.copy(camPos).addScaledVector(PLANET_DIR, 100);
      fill.target.position.copy(camPos);
    },
  };
}
