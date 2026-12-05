// Impostors: each tree and shrub, as built near, photographed at load from
// eight directions (lit by the same sun) into one atlas; far away it is drawn
// as a card turned to the camera, showing the photograph taken nearest the way
// it is seen from. Thousands cost one draw call.

import * as THREE from 'three';
import { plantGeometry, mergePlants } from './library.js';
import { plantMeshes, plantUniforms } from './materials.js';

export const ANGLES = 8;

const vert = /* glsl */`
attribute vec3 iPos;
attribute vec2 iSize;     // width, height (metres)
attribute float iFrame;   // the first of this kind's frames
uniform float uCols;
uniform float uFrame;     // a frame's size as a fraction of the atlas
uniform float uTime;
varying vec2 vUv;
varying float vShade;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec3 toCam = cameraPosition - iPos;
  float az = atan( toCam.x, toCam.z );
  float k = mod( floor( az / ( 6.2831853 / ${ANGLES}.0 ) + 0.5 ), ${ANGLES}.0 );
  float f = iFrame + k;
  vec2 cell = vec2( mod( f, uCols ), floor( f / uCols ) );
  vUv = ( cell + vec2( position.x + 0.5, position.y ) ) * uFrame;
  vec3 right = normalize( vec3( toCam.z, 0.0, -toCam.x ) );
  float sway = sin( uTime * 1.05 + dot( iPos.xz, vec2( 0.21, 0.17 ) ) ) * 0.004 * position.y * position.y * iSize.y;
  vec3 wp = iPos + right * ( position.x * iSize.x + sway ) + vec3( 0.0, position.y * iSize.y, 0.0 );
  // lean the card back a little toward the camera for views from above
  vec4 mvPosition = viewMatrix * vec4( wp, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  vShade = 1.0;
  #include <fog_vertex>
}`;
const frag = /* glsl */`
uniform sampler2D uAtlas;
varying vec2 vUv;
varying float vShade;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec4 c = texture2D( uAtlas, vUv );
  if ( c.a < 0.5 ) discard;
  gl_FragColor = vec4( c.rgb / max( c.a, 0.001 ) * vShade, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/**
 * Photograph each kind ({ id, variant }) from ANGLES directions. Returns
 * { frameOf(id, variant), size(id, variant) -> [w, h], material, atlas }.
 */
export function bakeImpostors(renderer, kinds, mats, lights, { atlasSize = 4096, frame = 192 } = {}) {
  const cols = Math.floor(atlasSize / frame), need = kinds.length * ANGLES;
  const rows = Math.ceil(need / cols);
  const H = Math.min(atlasSize, THREE.MathUtils.ceilPowerOfTwo(rows * frame));
  const rt = new THREE.WebGLRenderTarget(atlasSize, H, { samples: 4, type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const scene = new THREE.Scene();
  for (const l of lights) scene.add(l);
  scene.environment = lights.env ?? null;
  scene.environmentIntensity = lights.envIntensity ?? 0.5;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const info = new Map();
  const prevTarget = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  const prevTime = plantUniforms.uTime.value, prevGust = plantUniforms.uGust.value;
  plantUniforms.uTime.value = 0; plantUniforms.uGust.value = 0;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.setScissorTest(true);
  let slot = 0;
  for (const { id, variant } of kinds) {
    const geo = plantGeometry(id, variant, 5, true);
    const merged = mergePlants([{ geo, x: 0, y: 0, z: 0 }]);
    const meshes = plantMeshes(merged, mats, false);
    for (const m of meshes) scene.add(m);
    const box = new THREE.Box3();
    for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
    const rad = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z));
    const h = box.max.y, half = Math.max(rad, h / 2) * 1.02;
    // the card is square: `half` each side of the axis, from the ground up to 2 * half
    info.set(id + '|' + variant, { frame: slot, w: half * 2, h: half * 2 });
    for (let k = 0; k < ANGLES; k++) {
      const a = k / ANGLES * Math.PI * 2;
      cam.left = -half; cam.right = half; cam.top = half * 2; cam.bottom = 0;
      cam.position.set(Math.sin(a) * 200, 0, Math.cos(a) * 200);
      cam.lookAt(0, 0, 0);
      cam.updateProjectionMatrix();
      const f = slot + k, x = (f % cols) * frame, y = Math.floor(f / cols) * frame;
      renderer.setViewport(x, y, frame, frame);
      renderer.setScissor(x, y, frame, frame);
      renderer.render(scene, cam);
    }
    for (const m of meshes) { scene.remove(m); m.geometry.dispose(); }
    slot += ANGLES;
  }
  renderer.setScissorTest(false);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  plantUniforms.uTime.value = prevTime; plantUniforms.uGust.value = prevGust;
  for (const l of lights) scene.remove(l);

  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uAtlas: { value: null }, uCols: { value: cols }, uFrame: { value: 0 }, uTime: plantUniforms.uTime }]),
    vertexShader: vert, fragmentShader: frag, fog: true,
  });
  material.uniforms.uAtlas.value = rt.texture;
  material.uniforms.uTime = plantUniforms.uTime;
  material.uniforms.uFrame.value = frame / atlasSize;
  material.uniforms.uFrameV = { value: frame / H };
  // frames are square in pixels; the atlas may be shorter than wide
  material.vertexShader = material.vertexShader.replace('vUv = ( cell + vec2( position.x + 0.5, position.y ) ) * uFrame;', 'vUv = ( cell + vec2( position.x + 0.5, position.y ) ) * vec2( uFrame, uFrameV );').replace('uniform float uFrame;', 'uniform float uFrame;\nuniform float uFrameV;');
  return { info, material, atlas: rt.texture, rt };
}

/** A set of impostor cards, refilled whenever what is far changes. */
export class ImpostorSet {
  constructor(scene, baked, max = 8000) {
    this.baked = baked;
    const quad = new THREE.PlaneGeometry(1, 1, 1, 1);
    quad.translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    this.pos = new Float32Array(max * 3); this.size = new Float32Array(max * 2); this.frame = new Float32Array(max);
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iSize', new THREE.InstancedBufferAttribute(this.size, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iFrame', new THREE.InstancedBufferAttribute(this.frame, 1).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    this.max = max;
    this.mesh = new THREE.Mesh(g, baked.material);
    this.mesh.frustumCulled = false;
    this.geo = g;
    scene.add(this.mesh);
  }

  /** items: [{ id, variant, x, y, z, scale }] */
  set(items) {
    let n = 0;
    for (const it of items) {
      const inf = this.baked.info.get(it.id + '|' + it.variant);
      if (!inf || n >= this.max) continue;
      const s = it.scale ?? 1;
      this.pos[n * 3] = it.x; this.pos[n * 3 + 1] = it.y - 0.1 * s; this.pos[n * 3 + 2] = it.z;
      this.size[n * 2] = inf.w * s; this.size[n * 2 + 1] = inf.h * s;
      this.frame[n] = inf.frame;
      n++;
    }
    this.geo.instanceCount = n;
    for (const k of ['iPos', 'iSize', 'iFrame']) this.geo.attributes[k].needsUpdate = true;
  }
}
