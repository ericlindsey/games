// Little pictures of each plant for the basket, the herbal and the letters:
// the plant itself, full grown, drawn once with the game's own renderer into a
// small target, read back and kept as an image. One is drawn a frame, so
// opening the herbal for the first time costs a second of small hitches, not
// one long one. Until a picture is ready its place shows the plant's colour.

import * as THREE from 'three';
import { SPECIES } from '../data/species.js';
import { buildPlant } from './library.js';
import { plantMeshes, plantUniforms } from './materials.js';

const SIZE = 96, DRAW = SIZE * 2; // drawn at twice the size and shrunk: smooth edges without multisampling
const urls = new Map(), queued = new Set(), queue = [];
let ctx = null;

/** A plant's colour while its picture is not ready: its flower, else its leaf. */
export function swatch(id) {
  const p = SPECIES[id]?.p ?? {};
  const c = p.flower ?? p.bloom2 ?? p.leaf ?? p.needle ?? 0x6a8a4a;
  return '#' + (typeof c === 'number' ? c : 0x6a8a4a).toString(16).padStart(6, '0');
}

/** An <img> for a species' picture (HTML text); asks for the picture if it is not made yet. */
export function iconHTML(id, cls = 'ic') {
  const url = urls.get(id);
  if (!url && !queued.has(id)) { queued.add(id); queue.push(id); }
  return url ? `<img class="${cls}" src="${url}" alt="">`
    : `<img class="${cls} wait" data-icon="${id}" alt="" style="background:${swatch(id)}">`;
}

/** Ready the drawing: the renderer, the plant materials, and the sky's light (env map) if any. */
export function initIcons(renderer, mats, env = null) {
  const rt = new THREE.WebGLRenderTarget(DRAW, DRAW, { generateMipmaps: false });
  rt.texture.colorSpace = THREE.SRGBColorSpace; // stored as sRGB, so the bytes read back are ready to show
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff2dc, 1.9);
  sun.position.set(-3, 6, 5);
  scene.add(sun, new THREE.HemisphereLight(0xdfe8f0, 0x8a7a5a, 0.75));
  scene.environment = env; scene.environmentIntensity = 0.25;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = DRAW;
  const out = document.createElement('canvas'); out.width = out.height = SIZE;
  ctx = { renderer, mats, rt, scene, sun, cam, canvas, out, pixels: new Uint8Array(DRAW * DRAW * 4) };
}

/** Draw the next picture asked for, if any (call once a frame, before the scene is drawn). */
export function updateIcons() {
  if (!ctx || !queue.length) return;
  const id = queue.shift();
  let url = '';
  try { url = draw(id); } catch (e) { console.warn('icon', id, e); }
  if (!url) return;
  urls.set(id, url);
  for (const img of document.querySelectorAll(`img[data-icon="${id}"]`)) { img.src = url; img.classList.remove('wait'); img.style.background = ''; }
}

const _box = new THREE.Box3(), _v = new THREE.Vector3();

function draw(id) {
  const { renderer, mats, rt, scene, sun, cam, canvas, out, pixels } = ctx;
  const sp = SPECIES[id];
  const geo = buildPlant(id, 0, 5, true);
  const meshes = plantMeshes(geo, mats, false);
  for (const m of meshes) scene.add(m);
  // seen from a little above, three-quarters on, framed square round its bounds
  _box.makeEmpty();
  for (const m of meshes) { m.geometry.computeBoundingBox(); _box.union(m.geometry.boundingBox); }
  const pitch = sp.kind === 'tree' ? 0.12 : 0.42; // trees from nearly level, small plants more from above
  cam.position.set(Math.sin(0.5) * Math.cos(pitch), Math.sin(pitch), Math.cos(0.5) * Math.cos(pitch)).multiplyScalar(100);
  cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < 8; k++) {
    _v.set(k & 1 ? _box.max.x : _box.min.x, k & 2 ? _box.max.y : _box.min.y, k & 4 ? _box.max.z : _box.min.z).applyMatrix4(cam.matrixWorldInverse);
    x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y);
  }
  // a tall, slender herb is shown by its top, where the flowers are, so they are
  // not lost in a thin stalk; trees and shrubs whole. The corners of the box
  // overstate a round crown: trim a little.
  const w = x1 - x0, H = y1 - y0, woody = sp.kind === 'tree' || sp.kind === 'shrub';
  const h = woody ? H : Math.min(H, Math.max(H * 0.55, w * 0.85));
  const half = (woody ? Math.max(w, h) : Math.max(w * 0.85, h)) * 0.48, cx = (x0 + x1) / 2, cy = y1 - half * 1.02;
  Object.assign(cam, { left: cx - half, right: cx + half, bottom: cy - half, top: cy + half });
  cam.updateProjectionMatrix();

  // draw it still and without the sun shining through it from the game's camera
  const keep = { time: plantUniforms.uTime.value, gust: plantUniforms.uGust.value, trans: plantUniforms.uTrans.value, sun: plantUniforms.uSunView.value.clone() };
  plantUniforms.uTime.value = 0; plantUniforms.uGust.value = 0; plantUniforms.uTrans.value = 0.25;
  plantUniforms.uSunView.value.copy(sun.position).normalize().transformDirection(cam.matrixWorldInverse);
  const prevTarget = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, cam);
  renderer.readRenderTargetPixels(rt, 0, 0, DRAW, DRAW, pixels);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  plantUniforms.uTime.value = keep.time; plantUniforms.uGust.value = keep.gust; plantUniforms.uTrans.value = keep.trans; plantUniforms.uSunView.value.copy(keep.sun);
  for (const m of meshes) scene.remove(m);
  for (const part of [geo.wood, geo.leaf]) part?.dispose();

  // rows come back bottom first
  const c2 = canvas.getContext('2d'), img = c2.createImageData(DRAW, DRAW), row = DRAW * 4;
  for (let y = 0; y < DRAW; y++) img.data.set(pixels.subarray((DRAW - 1 - y) * row, (DRAW - y) * row), y * row);
  c2.putImageData(img, 0, 0);
  const o2 = out.getContext('2d');
  o2.clearRect(0, 0, SIZE, SIZE);
  o2.imageSmoothingQuality = 'high';
  o2.drawImage(canvas, 0, 0, SIZE, SIZE);
  return out.toDataURL('image/png');
}
