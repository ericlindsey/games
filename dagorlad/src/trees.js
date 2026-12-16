// Trees, drawn straight from the simulation's packed image. Two instanced
// draws (broadleaf and conifer), one instance per cell of a window round the
// camera; the vertex shader reads the cell's species and height from the
// texture and folds empty cells (and cells of the other kind) to nothing.
// So the page does no per-tree work at all: a year's new forest costs one
// texture upload, however many trees it holds.

import * as THREE from 'three';
import { CELL, SPECIES } from '../sim/model.js';
import { COMMON } from './land.js';

function icosahedron() {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    .map((p) => { const l = Math.hypot(...p); return p.map((x) => x / l); });
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  return { v, f };
}

/** Parts in "unit tree" space: crowns span x, z in [-1, 1] and y in [0, 1]; trunks the same. */
function buildParts(kind) {
  const pos = [], nrm = [], part = [], idx = [];
  const add = (p, n, k) => { pos.push(...p); nrm.push(...n); part.push(k); return pos.length / 3 - 1; };
  const prism = (sides, k) => { // trunk: radius 1, y 0..1
    const base = pos.length / 3;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      add([c, 0, s], [c, 0, s], k); add([c, 1, s], [c, 0, s], k);
    }
    for (let i = 0; i < sides; i++) {
      const a = base + i * 2, b = base + ((i + 1) % sides) * 2;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  };
  const fix = (a, b, c) => { // wind each face outward
    const P = (i) => pos.slice(i * 3, i * 3 + 3);
    const [pa, pb, pc] = [P(a), P(b), P(c)];
    const u = pb.map((x, i) => x - pa[i]), w = pc.map((x, i) => x - pa[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const cen = [0, 1, 2].map((i) => (pa[i] + pb[i] + pc[i]) / 3 - (i === 1 ? 0.5 : 0));
    return n[0] * cen[0] + n[1] * cen[1] + n[2] * cen[2] < 0 ? [a, c, b] : [a, b, c];
  };
  prism(kind === 'conifer' ? 4 : 5, 0);
  if (kind === 'broadleaf') {
    const { v, f } = icosahedron();
    const base = pos.length / 3;
    for (const p of v) add([p[0], (p[1] + 1) / 2, p[2]], p, 1);
    for (const [a, b, c] of f) idx.push(...fix(base + a, base + b, base + c));
  } else {
    // two tiers of cone
    for (const [y0, y1, r] of [[0, 0.68, 1], [0.38, 1, 0.66]]) {
      const base = pos.length / 3, sides = 7, slope = r / (y1 - y0);
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const l = Math.hypot(1, slope);
        add([c * r, y0, s * r], [c / l, slope / l * 0.9, s / l], 1);
      }
      const apex = add([0, y1, 0], [0, 1, 0], 1);
      const under = add([0, y0 + 0.05, 0], [0, -1, 0], 1);
      for (let i = 0; i < sides; i++) {
        const a = base + i, b = base + ((i + 1) % sides);
        idx.push(...fix(a, apex, b), ...fix(a, b, under));
      }
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  geo.setIndex(idx);
  return geo;
}

const glslVec3 = (a) => `vec3(${a.map((x) => x.toFixed(3)).join(', ')})`;

const TREE_VS = /* glsl */`
${COMMON}
uniform sampler2D tA;
uniform sampler2D tE;
uniform float uN;
uniform float uHalf;
uniform vec4 uWin;
uniform int uW;
uniform float uKind; // 0 broadleaf, 1 conifer
attribute float part;
varying vec3 vCol;
varying vec3 vNrm;
varying vec3 vWorld;
varying float vAO;
const vec3 COL[6] = vec3[6](vec3(0.0), ${SPECIES.slice(1).map((s) => glslVec3(s.colour)).join(', ')});
// crown radius per metre of height, crown base per metre of height, trunk radius per metre
const vec3 SHAPE[6] = vec3[6](vec3(0.0), vec3(0.62, 0.0, 0.0), vec3(0.14, 0.42, 0.012), vec3(0.16, 0.3, 0.016), vec3(0.17, 0.32, 0.015), vec3(0.24, 0.36, 0.02));
float elevAt(vec2 c) {
  vec2 u = clamp(c - 0.5, vec2(0.0), vec2(uN - 1.001));
  ivec2 i = ivec2(floor(u)); vec2 f = u - vec2(i);
  float a = texelFetch(tE, i, 0).r, b = texelFetch(tE, i + ivec2(1, 0), 0).r;
  float cc = texelFetch(tE, i + ivec2(0, 1), 0).r, d = texelFetch(tE, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(cc, d, f.x), f.y);
}
void main() {
  int id = gl_InstanceID;
  ivec2 cell = ivec2(int(uWin.x) + id % uW, int(uWin.y) + id / uW);
  vec4 A = texelFetch(tA, cell, 0);
  int sp = int(A.r * 255.0 + 0.5);
  bool mine = uKind < 0.5 ? (sp > 0 && sp != 3) : sp == 3;
  float h = A.g * 255.0 * 0.12;
  if (!mine || h < 0.3 || cell.x >= int(uWin.z) || cell.y >= int(uWin.w)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float r1 = hash12(vec2(cell)), r2 = hash12(vec2(cell) + 17.31);
  vec2 cc = vec2(cell) + 0.5 + (vec2(r1, r2) - 0.5) * 0.7;
  vec3 base = vec3(cc.x * ${CELL.toFixed(1)} - uHalf, elevAt(cc) - 0.2, cc.y * ${CELL.toFixed(1)} - uHalf);
  vec3 S = SHAPE[sp];
  // one tree to a 4 m cell: crowns stay within about a cell and a half, whatever the species would grow alone
  float crR = clamp(S.x * h, 0.3, sp == 3 ? 2.1 : 2.9) * (0.8 + 0.4 * r2);
  float crB = S.y * h;
  vec3 p = position, nn = normal;
  if (part < 0.5) {
    float tr = max(S.z * h, 0.04);
    p = vec3(p.x * tr, p.y * (crB + (h - crB) * 0.35), p.z * tr);
  } else {
    p = vec3(p.x * crR, crB + p.y * (h - crB), p.z * crR);
    nn = normalize(vec3(nn.x / crR, nn.y / max(h - crB, 0.2), nn.z / crR));
  }
  float ang = r1 * 6.2832;
  mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  p.xz = rot * p.xz; nn.xz = rot * nn.xz;
  vec3 world = base + p;
  vWorld = world; vNrm = nn;
  vec3 c;
  if (part < 0.5) c = sp == 2 ? vec3(0.78, 0.76, 0.70) : vec3(0.24, 0.18, 0.12);
  else {
    c = COL[sp] * (0.8 + 0.4 * r2);
    c = mix(vec3(0.52, 0.42, 0.18), c, smoothstep(0.08, 0.5, A.b)); // a sick tree yellows
  }
  c *= 1.0 - 0.75 * A.a; // scorched
  vCol = pow(c, vec3(2.2)); // colours are picked in sRGB
  vAO = part < 0.5 ? 0.55 : 0.5 + 0.5 * position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const TREE_FS = /* glsl */`
${COMMON}
varying vec3 vCol;
varying vec3 vNrm;
varying vec3 vWorld;
varying float vAO;
void main() {
  vec3 N = normalize(vNrm);
  float sun = max(dot(N, uSun), 0.0);
  vec3 c = vCol * (0.32 + 0.95 * sun) * vAO + vCol * 0.12 * max(N.y, 0.0);
  gl_FragColor = vec4(haze(c, length(vWorld - cameraPosition)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Both tree meshes, sharing uniforms. `setWindow(x0, y0)` moves the window (cells). */
export function buildTrees(n, tex, quality, shared) {
  const W = Math.min(n, quality.treeWindow);
  const uniforms = {
    tA: { value: tex.tA }, tE: { value: tex.tE }, uN: { value: n }, uHalf: { value: (n * CELL) / 2 },
    uWin: { value: new THREE.Vector4(0, 0, W, W) }, uW: { value: W },
    uSun: shared.uSun, uFogCol: shared.uFogCol, uFogD: shared.uFogD,
  };
  const make = (kind, k) => {
    const geo = buildParts(kind);
    geo.instanceCount = W * W;
    const mat = new THREE.ShaderMaterial({ vertexShader: TREE_VS, fragmentShader: TREE_FS, uniforms: { ...uniforms, uKind: { value: k } } });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    return m;
  };
  const group = new THREE.Group();
  group.add(make('broadleaf', 0), make('conifer', 1));
  return {
    group, W,
    setWindow(x0, y0) {
      const x = Math.max(0, Math.min(n - W, x0)), y = Math.max(0, Math.min(n - W, y0));
      uniforms.uWin.value.set(x, y, x + W, y + W);
      return uniforms.uWin.value;
    },
  };
}
