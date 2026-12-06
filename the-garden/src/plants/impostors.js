// Impostors: each tree and shrub, as built near, photographed at load from
// eight directions (lit by the same sun) into one atlas; far away it is drawn
// as a card turned to the camera, showing the photograph taken nearest the way
// it is seen from. Thousands cost one draw call.

import * as THREE from 'three';
import { plantGeometry, mergePlants } from './library.js';
import { plantMeshes, plantUniforms } from './materials.js';
import { SUN_DIR, SUN_COLOR } from '../world/sky.js';

export const ANGLES = 8;

const vert = /* glsl */`
attribute vec3 iPos;
attribute vec2 iSize;     // width, height (metres)
attribute float iFrame;   // the first of this kind's frames
uniform float uCols;
uniform vec2 uFrame;      // a frame's size as a fraction of the atlas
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
  if ( c.a < 0.45 ) discard;
  gl_FragColor = vec4( c.rgb / c.a * vShade, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/**
 * Photograph each kind ({ id, variant }) from ANGLES directions, lit by the sun
 * and sky (with its own shadows, so crowns are dark within). Returns
 * { info: Map(id|variant -> { frame, w, h }), material, atlas }.
 */
export function bakeImpostors(renderer, kinds, mats, { env = null, frame = 192, atlasSize = 4096 } = {}) {
  const cols = Math.floor(atlasSize / frame), need = kinds.length * ANGLES;
  const rows = Math.ceil(need / cols);
  const H = Math.min(atlasSize, THREE.MathUtils.ceilPowerOfTwo(rows * frame));
  // the atlas is plain (no multisampling: at 4096 square that alone would be a
  // quarter of a gigabyte, too much for a phone); each photograph is taken in a
  // small multisampled target, then copied into its place
  const rt = new THREE.WebGLRenderTarget(atlasSize, H, { generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const shot = new THREE.WebGLRenderTarget(frame, frame, { samples: 4, generateMipmaps: false });
  shot.texture.colorSpace = THREE.SRGBColorSpace;
  const copyScene = new THREE.Scene(), copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const copyMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: shot.texture } },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: 'uniform sampler2D map;\nvarying vec2 vUv;\nvoid main() { gl_FragColor = texture2D( map, vUv ); }',
    blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const copyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat);
  copyQuad.frustumCulled = false; copyScene.add(copyQuad);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(SUN_COLOR, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xbcd2ec, 0x6a6a48, 0.9));
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const info = new Map();
  const prevViewport = renderer.getViewport(new THREE.Vector4()), prevScissor = renderer.getScissor(new THREE.Vector4());
  const prevTarget = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  const prevTime = plantUniforms.uTime.value, prevGust = plantUniforms.uGust.value, prevSun = plantUniforms.uSunView.value.clone();
  const prevA2C = mats.leaf.alphaToCoverage;
  mats.leaf.alphaToCoverage = false; mats.leaf.needsUpdate = true; // write full alpha, so the photograph's edges are clean
  plantUniforms.uTime.value = 0; plantUniforms.uGust.value = 0;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  rt.scissorTest = true;
  let slot = 0;
  for (let ki = 0; ki < kinds.length; ki++) {
    const { id, variant } = kinds[ki];
    const geo = plantGeometry(id, variant, 5, true);
    const merged = mergePlants([{ geo, x: 0, y: 0, z: 0 }]);
    const meshes = plantMeshes(merged, mats, true);
    for (const m of meshes) scene.add(m);
    const box = new THREE.Box3();
    for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
    const rad = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z));
    const half = Math.max(rad, box.max.y / 2) * 1.03;
    // the card is square: `half` each side of the axis, from the ground up to 2 * half
    info.set(id + '|' + variant, { frame: slot, w: half * 2, h: half * 2 });
    const sc = sun.shadow.camera, sr = half * 1.5;
    Object.assign(sc, { left: -sr, right: sr, top: sr, bottom: -sr, near: 1, far: 200 + sr * 2 });
    sc.updateProjectionMatrix();
    sun.target.position.set(0, half, 0);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 100 + sr);
    renderer.shadowMap.needsUpdate = true;
    for (let k = 0; k < ANGLES; k++) {
      const a = k / ANGLES * Math.PI * 2;
      cam.left = -half; cam.right = half; cam.top = half * 2; cam.bottom = 0;
      cam.position.set(Math.sin(a) * 200, 0, Math.cos(a) * 200);
      cam.lookAt(0, 0, 0);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      plantUniforms.uSunView.value.copy(SUN_DIR).transformDirection(cam.matrixWorldInverse);
      const f = slot + k, x = (f % cols) * frame, y = Math.floor(f / cols) * frame;
      renderer.setRenderTarget(shot);
      renderer.setClearColor(0x000000, 0);
      renderer.render(scene, cam);
      // into its place: on the target itself, not the renderer (the renderer's
      // viewport is reset when a target is bound, and scaled by pixel ratio)
      rt.viewport.set(x, y, frame, frame); rt.scissor.set(x, y, frame, frame);
      renderer.setRenderTarget(rt);
      if (ki === kinds.length - 1 && k === ANGLES - 1) rt.texture.generateMipmaps = true; // build the mips once, on the last copy
      renderer.render(copyScene, copyCam);
    }
    for (const m of meshes) { scene.remove(m); m.geometry.dispose(); }
    slot += ANGLES;
  }
  rt.scissorTest = false; rt.viewport.set(0, 0, atlasSize, H); rt.scissor.set(0, 0, atlasSize, H);
  renderer.setRenderTarget(prevTarget);
  renderer.setViewport(prevViewport); renderer.setScissor(prevScissor);
  renderer.setClearColor(prevClear, prevAlpha);
  plantUniforms.uTime.value = prevTime; plantUniforms.uGust.value = prevGust; plantUniforms.uSunView.value.copy(prevSun);
  mats.leaf.alphaToCoverage = prevA2C; mats.leaf.needsUpdate = true;
  sun.shadow.dispose();
  shot.dispose(); copyMat.dispose(); copyQuad.geometry.dispose();

  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uAtlas: { value: null }, uCols: { value: cols }, uFrame: { value: new THREE.Vector2(frame / atlasSize, frame / H) } }]),
    vertexShader: vert, fragmentShader: frag, fog: true,
  });
  material.uniforms.uAtlas.value = rt.texture;
  material.uniforms.uTime = plantUniforms.uTime;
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
