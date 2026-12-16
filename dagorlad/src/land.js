// The land as drawn: the terrain mesh, the ground shader that paints the
// simulation's state onto it, the sky dome, and the mountains round the plain.
//
// Coordinates: 1 unit = 1 m. x east, z south, y up; the plain is centred on the
// origin. Cell (i, j) spans x in [i, i+1) * CELL - half, z likewise with j.

import * as THREE from 'three';
import { CELL } from '../sim/model.js';
import { SUN } from './config.js';

// Shared by the ground and the trees: haze, and the sim's packed images.
export const COMMON = /* glsl */`
uniform vec3 uSun;
uniform vec3 uFogCol;
uniform float uFogD;
vec3 haze(vec3 c, float dist) { float f = 1.0 - exp(-dist * dist * uFogD * uFogD); return mix(c, uFogCol, f); }
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
`;

/** Height (m) at continuous cell coordinates (cx, cy), bilinear between cell centres. */
export function makeHeightAt(elev, n) {
  return (cx, cy) => {
    const u = Math.min(n - 1.001, Math.max(0, cx - 0.5)), v = Math.min(n - 1.001, Math.max(0, cy - 0.5));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const a = elev[j * n + i], b = elev[j * n + i + 1], c = elev[(j + 1) * n + i], d = elev[(j + 1) * n + i + 1];
    return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
  };
}

export function makeTextures(n, elev) {
  const mk = (data, filter) => {
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.magFilter = filter; t.minFilter = filter; t.generateMipmaps = false; t.flipY = false;
    t.needsUpdate = true;
    return t;
  };
  const tA = mk(new Uint8Array(n * n * 4), THREE.NearestFilter); // species, height, vigour, burn
  const tB = mk(new Uint8Array(n * n * 4), THREE.LinearFilter);  // cover, blight, water, soil
  const tE = new THREE.DataTexture(elev, n, n, THREE.RedFormat, THREE.FloatType);
  tE.magFilter = tE.minFilter = THREE.NearestFilter; tE.generateMipmaps = false; tE.needsUpdate = true;
  return { tA, tB, tE };
}

const GROUND_VS = /* glsl */`
uniform float uHalf;
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vCell;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normal;
  vCell = (w.xz + uHalf) / ${CELL.toFixed(1)};
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const GROUND_FS = /* glsl */`
${COMMON}
uniform sampler2D tA;
uniform sampler2D tB;
uniform float uN;
uniform int uMode;          // 0 land, 1 poison, 2 water, 3 soil
uniform vec4 uWin;          // trees are drawn one by one in cells [x0, x1) x [y0, y1)
uniform vec3 uHover;        // tool cursor: cell x, cell y, radius in cells (0: none)
uniform vec4 uSuit;         // planting: need, soil need, blight tolerance (0..255), on
uniform vec4 uChan;         // channel being dug: from (x, y) to (z, w), in cells
uniform float uChanOn;
uniform vec3 uSpecies[6];
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vCell;

void main() {
  ivec2 ci = clamp(ivec2(floor(vCell)), ivec2(0), ivec2(int(uN) - 1));
  vec4 A = texelFetch(tA, ci, 0);
  vec4 B = texture(tB, vCell / uN);
  vec4 Bx = texelFetch(tB, ci, 0);
  float cover = B.r, blight = B.g, water = B.b, soil = B.a;
  float sp = floor(A.r * 255.0 + 0.5);
  float treeH = A.g * 255.0 * 0.12; // metres

  float n1 = vnoise(vWorld.xz * 0.11), n2 = vnoise(vWorld.xz * 0.9), n3 = vnoise(vWorld.xz * 0.025);
  // the palette is picked in sRGB and turned linear here
  vec3 ash = mix(vec3(0.17, 0.16, 0.15), vec3(0.30, 0.28, 0.26), n1 * 0.7 + n3 * 0.3);
  vec3 earth = mix(vec3(0.38, 0.30, 0.21), vec3(0.20, 0.14, 0.09), clamp(soil * 2.2, 0.0, 1.0));
  earth *= 0.9 + 0.2 * n2;
  vec3 col = mix(earth, ash, smoothstep(0.30, 0.78, blight));
  col *= mix(1.0, 0.72, smoothstep(0.45, 0.85, water));
  vec3 grass = mix(vec3(0.30, 0.40, 0.15), vec3(0.42, 0.46, 0.21), n2);
  grass = mix(grass, vec3(0.43, 0.38, 0.22), smoothstep(0.2, 0.55, blight));
  col = mix(col, grass, smoothstep(0.03, 0.55, cover));
  float pool = smoothstep(0.86, 0.95, water) * (1.0 - smoothstep(0.2, 0.6, cover));
  col = mix(col, vec3(0.10, 0.14, 0.14) + 0.04 * n1, pool);
  col = pow(col, vec3(2.2));

  // tree cover and char, blended between the four nearest cells (the image itself is read unfiltered)
  vec2 g = vCell - 0.5;
  ivec2 g0 = ivec2(floor(g));
  vec2 gf = g - vec2(g0);
  float has = 0.0, chr = 0.0;
  for (int k = 0; k < 4; k++) {
    ivec2 o = ivec2(k & 1, k >> 1);
    ivec2 q = clamp(g0 + o, ivec2(0), ivec2(int(uN) - 1));
    vec4 Aq = texelFetch(tA, q, 0);
    float wq = (o.x == 1 ? gf.x : 1.0 - gf.x) * (o.y == 1 ? gf.y : 1.0 - gf.y);
    has += wq * smoothstep(0.0, 0.03, Aq.g);
    chr += wq * Aq.a;
  }
  col = mix(col, vec3(0.0055, 0.005, 0.0045), clamp(chr * 1.3, 0.0, 1.0)); // char after a fire

  bool inWin = vCell.x >= uWin.x && vCell.x < uWin.z && vCell.y >= uWin.y && vCell.y < uWin.w;
  if (inWin) col *= 1.0 - 0.3 * has; // the ground under trees drawn above it
  if (sp > 0.5) {
    if (!inWin) {
      vec3 canopy = pow(uSpecies[int(sp)] * (0.85 + 0.3 * hash12(vec2(ci))), vec3(2.2)) * 0.8;
      col = mix(col, canopy, smoothstep(0.0, 3.0, treeH));
    }
  }

  // shadows of trees toward the sun
  vec2 sd = normalize(uSun.xz);
  float tanE = uSun.y / length(uSun.xz);
  float shadow = 0.0;
  for (int k = 1; k <= 5; k++) {
    vec2 c2 = vCell + sd * float(k) * 1.15;
    ivec2 cj = ivec2(floor(c2));
    if (cj.x < 0 || cj.y < 0 || cj.x >= int(uN) || cj.y >= int(uN)) continue;
    float h = texelFetch(tA, cj, 0).g * 255.0 * 0.12;
    shadow = max(shadow, smoothstep(0.0, 1.5, h - float(k) * 1.15 * ${CELL.toFixed(1)} * tanE));
  }

  vec3 N = normalize(vN);
  float sun = max(dot(N, uSun), 0.0) * (1.0 - 0.55 * shadow);
  vec3 lit = col * (0.42 + 0.95 * sun) + col * 0.12 * N.y;

  if (uMode == 1) lit = mix(lit * 0.35, mix(vec3(0.25, 0.55, 0.25), mix(vec3(0.75, 0.62, 0.25), vec3(0.62, 0.16, 0.35), smoothstep(0.45, 1.0, blight)), smoothstep(0.0, 0.5, blight)), 0.75);
  else if (uMode == 2) lit = mix(lit * 0.35, mix(vec3(0.45, 0.36, 0.22), vec3(0.15, 0.40, 0.85), smoothstep(0.05, 0.75, water)), 0.75);
  else if (uMode == 3) lit = mix(lit * 0.35, mix(vec3(0.62, 0.55, 0.42), vec3(0.20, 0.12, 0.05), smoothstep(0.0, 0.5, soil)), 0.75);

  if (uSuit.w > 0.5) {
    float w = Bx.b * 255.0, so = Bx.a * 255.0, bl = Bx.g * 255.0;
    bool ok = sp < 0.5 && w * 4.0 >= uSuit.x * 3.0 && so >= uSuit.y && bl <= uSuit.z - 8.0;
    // strong round the cursor, faint farther off, so the land stays readable
    float near = uHover.z > 0.0 ? 1.0 - smoothstep(20.0, 70.0, length(vCell - uHover.xy)) : 0.0;
    lit = mix(lit, ok ? vec3(0.30, 0.80, 0.22) : vec3(0.55, 0.16, 0.13), (ok ? 0.12 : 0.06) + near * (ok ? 0.3 : 0.18));
  }
  if (uHover.z > 0.0) {
    float d = length(vCell - uHover.xy);
    float ring = smoothstep(0.6, 0.0, abs(d - uHover.z)) ;
    lit = mix(lit, vec3(1.0, 0.95, 0.75), ring * 0.85);
    lit *= d < uHover.z ? 1.12 : 1.0;
  }
  if (uChanOn > 0.5) {
    vec2 a = uChan.xy, b = uChan.zw, pa = vCell - a, ba = b - a;
    float t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
    float d = length(pa - ba * t);
    lit = mix(lit, vec3(0.35, 0.65, 1.0), smoothstep(1.6, 0.6, d) * 0.8);
  }

  gl_FragColor = vec4(haze(lit, length(vWorld - cameraPosition)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The terrain mesh and its material. Returns { mesh, material, heightAt }. */
export function buildGround(n, elev, tex, quality) {
  const half = (n * CELL) / 2;
  const R = Math.min(n, quality.terrain);
  const heightAt = makeHeightAt(elev, n);
  const count = (R + 1) * (R + 1);
  const pos = new Float32Array(count * 3);
  for (let j = 0; j <= R; j++) {
    for (let i = 0; i <= R; i++) {
      const cx = (i / R) * n, cy = (j / R) * n, k = (j * (R + 1) + i) * 3;
      pos[k] = cx * CELL - half; pos[k + 1] = heightAt(cx, cy); pos[k + 2] = cy * CELL - half;
    }
  }
  const idx = new Uint32Array(R * R * 6);
  let t = 0;
  for (let j = 0; j < R; j++) {
    for (let i = 0; i < R; i++) {
      const a = j * (R + 1) + i, b = a + 1, c = a + R + 1, d = c + 1;
      idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const material = new THREE.ShaderMaterial({
    vertexShader: GROUND_VS,
    fragmentShader: GROUND_FS,
    uniforms: {
      tA: { value: tex.tA }, tB: { value: tex.tB }, uN: { value: n }, uHalf: { value: half }, uMode: { value: 0 },
      uWin: { value: new THREE.Vector4(0, 0, n, n) }, uHover: { value: new THREE.Vector3() },
      uSuit: { value: new THREE.Vector4() }, uChan: { value: new THREE.Vector4() }, uChanOn: { value: 0 },
      uSpecies: { value: [] },
      uSun: { value: new THREE.Vector3(...SUN) }, uFogCol: { value: new THREE.Color() }, uFogD: { value: 0 },
    },
  });
  const mesh = new THREE.Mesh(geo, material);
  return { mesh, material, heightAt };
}

/** A dome with a gradient from horizon to zenith and a glow round the sun. */
export function buildSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(...SUN) } },
    vertexShader: /* glsl */`varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`uniform vec3 uZen, uHor, uSun; varying vec3 vDir;
      void main() { float h = max(vDir.y, 0.0); vec3 c = mix(uHor, uZen, pow(h, 0.6));
        float s = max(dot(normalize(vDir), uSun), 0.0); c += vec3(1.0, 0.85, 0.6) * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, material };
}

/** The land round the plain: the Ash Mountains east, the Mountains of Shadow
 *  south, with a gap at the corner where the Gate stood; low ground west (the
 *  marshes) and north (the Brown Lands). One heightfield; the plain itself is
 *  drawn over its middle by the ground mesh. */
export function buildSurroundings(n, heightAt) {
  const S = n * CELL, half = S / 2, R = 200, ext = S * 1.6;
  const rnd = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
  const vn = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = rnd(i, j), b = rnd(i + 1, j), c = rnd(i, j + 1), d = rnd(i + 1, j + 1);
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
  };
  const ridged = (x, y) => { let s = 0, a = 0.5; for (let o = 0; o < 5; o++) { s += a * (1 - Math.abs(vn(x, y) * 2 - 1)); x *= 2.1; y *= 2.1; a *= 0.5; } return s; };
  const pos = new Float32Array((R + 1) * (R + 1) * 3), col = new Float32Array((R + 1) * (R + 1) * 3);
  const edge = (v) => Math.min(half - 1, Math.max(-half + 1, v));
  for (let j = 0; j <= R; j++) {
    for (let i = 0; i <= R; i++) {
      const x = -ext + (2 * ext * i) / R, z = -ext + (2 * ext * j) / R, k = (j * (R + 1) + i) * 3;
      // height where the plain's edge meets this spot, so the two join
      const base = heightAt((edge(x) + half) / CELL, (edge(z) + half) / CELL);
      const ox = Math.max(0, x - half), oz = Math.max(0, z - half); // beyond the east, south edges
      const wx = Math.max(0, -half - x), wz = Math.max(0, -half - z); // beyond the west, north edges
      const gate = Math.hypot(x - half * 1.02, z - half * 1.02) / (S * 0.06); // the broken Gate, at the corner
      const gap = Math.min(1, Math.max(0.04, (gate - 0.6) / 1.4));
      const rise = (d, far, hgt) => hgt * Math.min(1, Math.max(0, (d - far * 0.08) / far)) ** 1.4;
      let h = base;
      h += (rise(ox, S * 0.22, S * 0.32) + rise(oz, S * 0.2, S * 0.36)) * (0.45 + 0.75 * ridged(x / (S * 0.18), z / (S * 0.18))) * gap;
      h += (rise(wx, S * 0.6, 22) + rise(wz, S * 0.5, 45)) * (0.6 + 0.6 * vn(x / 300, z / 300));
      const inside = Math.abs(x) < half && Math.abs(z) < half;
      pos[k] = x; pos[k + 1] = inside ? h - 3 : h; pos[k + 2] = z;
      // colours in sRGB, made linear below: ash and dark rock toward the mountains, brown low ground elsewhere
      const up = Math.min(1, (h - base) / (S * 0.2)), v = vn(x / 90, z / 90);
      let c = [0.30 + 0.05 * v, 0.25 + 0.04 * v, 0.19 + 0.03 * v];
      const rock = [0.20 + 0.06 * v, 0.19 + 0.05 * v, 0.19 + 0.05 * v];
      c = c.map((a, q) => a + (rock[q] - a) * Math.min(1, up * 3 + (ox > 0 || oz > 0 ? 0.6 : 0)));
      if ((wx > 0 || wz > 0) && !(ox > 0 || oz > 0)) c = [0.31 + 0.05 * v, 0.28 + 0.04 * v, 0.18 + 0.03 * v];
      col[k] = c[0] ** 2.2; col[k + 1] = c[1] ** 2.2; col[k + 2] = c[2] ** 2.2;
    }
  }
  const idx = new Uint32Array(R * R * 6);
  let t = 0;
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const a = j * (R + 1) + i, b = a + 1, c = a + R + 1, d = c + 1; idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
}
