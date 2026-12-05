// Boot, wiring and the frame loop.

import * as THREE from 'three';
import { QUALITY } from './config.js';
import { makeSky, SUN_DIR } from './world/sky.js';
import { makeBackdrop } from './world/backdrop.js';
import { makeGround } from './world/ground.js';
import { wildPlants } from './world/wild.js';
import { plantMaterials, plantUniforms } from './plants/materials.js';
import { setDetail } from './plants/library.js';
import { PlantLayer } from './plants/field.js';

export async function start(canvas, opts = {}) {
  const qName = opts.quality ?? 'medium';
  const q = QUALITY[qName];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(q.pixelRatio, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 6000);

  const sky = makeSky(scene, renderer, q);
  makeBackdrop(scene);
  const ground = makeGround(scene);

  setDetail(q.detail);
  const mats = plantMaterials({ atlasCell: q.atlas, anisotropy: 8, alphaToCoverage: q.antialias });
  const wild = wildPlants();
  const trees = new PlantLayer(scene, mats, { cell: 40, near: q.treeNear + 60, name: 'trees' });
  trees.setItems(wild.trees.map((p) => ({ ...p, wild: true })));
  const shrubs = new PlantLayer(scene, mats, { cell: 24, near: 70, name: 'shrubs' });
  shrubs.setItems(wild.shrubs.map((p) => ({ ...p, wild: true })));
  const herbs = new PlantLayer(scene, mats, { cell: 16, near: 38, shadows: false, name: 'herbs' });
  herbs.setItems(wild.herbs.map((p) => ({ ...p, wild: true })));
  const layers = [trees, shrubs, herbs];

  const view = { pos: new THREE.Vector3(14, 1.7, 2), look: new THREE.Vector3(0, 0.5, 0) };
  const look = (x, y, z, tx, ty, tz) => { view.pos.set(x, y, z); view.look.set(tx, ty, tz); for (const l of layers) l.update(x, z, Infinity); };
  look(view.pos.x, view.pos.y, view.pos.z, view.look.x, view.look.y, view.look.z);

  const clock = new THREE.Clock();
  const sunView = new THREE.Vector3();
  let t = 0;
  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    t += dt;
    camera.position.copy(view.pos);
    camera.lookAt(view.look);
    for (const l of layers) l.update(camera.position.x, camera.position.z, 4);
    sky.follow(camera.position);
    plantUniforms.uTime.value = t;
    sky.uniforms.uTime.value = t;
    camera.updateMatrixWorld();
    sunView.copy(SUN_DIR).transformDirection(camera.matrixWorldInverse);
    plantUniforms.uSunView.value.copy(sunView);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame();
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
  window.garden = {
    ready: true, look, scene, camera, renderer, layers,
    info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, layers: layers.map((l) => [l.name, l.stats()]) }),
  };
}
