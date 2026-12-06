// The plant gallery (?gallery): every species laid out on a lawn, or one
// species at every stage (?gallery=thyme), for judging the generator by eye.
// ?gallery=trees shows the great trees. window.gallery.look(x, y, z, tx, ty, tz) aims the camera.

import * as THREE from 'three';
import { SPECIES, SPECIES_IDS } from './data/species.js';
import { STAGES } from './systems/growth.js';
import { plantMaterials, plantMeshes, plantUniforms } from './plants/materials.js';
import { plantGeometry, mergePlants } from './plants/library.js';

export function startGallery(canvas, which) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb8c8d8);
  scene.fog = new THREE.Fog(0xb8c8d8, 60, 400);
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 1000);
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.0);
  sun.position.set(30, 40, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 150 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(0xc8dcf0, 0x5a5a3a, 1.1));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x5a6a3a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const mats = plantMaterials({ atlasCell: 256, anisotropy: 8, alphaToCoverage: true });
  const items = [], wild = !new URLSearchParams(location.search).has('garden'); // &garden: as she grows them
  let look = [0, 2, 6, 0, 0.4, 0];
  if (which === 'trees') {
    const trees = SPECIES_IDS.filter((id) => SPECIES[id].kind === 'tree');
    trees.forEach((id, i) => items.push({ geo: plantGeometry(id, 0, 5), x: (i - (trees.length - 1) / 2) * 24, y: 0, z: 0 }));
    look = [0, 14, 110, 0, 12, 0];
    sun.shadow.camera.left = -120; sun.shadow.camera.right = 120; sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
    sun.position.set(60, 80, 50);
  } else if (which && SPECIES[which]) {
    STAGES.forEach((g, s) => items.push({ geo: plantGeometry(which, 0, s, wild), x: (s - 2.5) * Math.max(0.5, SPECIES[which].size[1] * 1.1), y: 0, z: 0 }));
    for (let v = 1; v < 4; v++) items.push({ geo: plantGeometry(which, v, 5, wild), x: (v - 2) * Math.max(0.5, SPECIES[which].size[1] * 1.1), y: 0, z: -Math.max(0.6, SPECIES[which].size[1] * 1.3) });
    const s = Math.max(0.4, SPECIES[which].size[0], SPECIES[which].size[1]);
    look = [0, s * 0.9, s * 3.2, 0, s * 0.35, 0];
  } else {
    const ids = SPECIES_IDS.filter((id) => SPECIES[id].kind !== 'tree' && SPECIES[id].form !== 'waterlily' && (!which || which === 'all' || SPECIES[id].kind === which));
    const cols = 8;
    ids.forEach((id, i) => items.push({ geo: plantGeometry(id, 0, 5, wild), x: (i % cols - (cols - 1) / 2) * 1.6, y: 0, z: Math.floor(i / cols) * -1.8 }));
    look = [0, 4.5, 7, 0, 0, -4];
  }
  const merged = mergePlants(items);
  for (const m of plantMeshes(merged, mats)) scene.add(m);
  const tris = (merged.leaf?.index.count ?? 0) / 3 + (merged.wood?.index.count ?? 0) / 3;
  const setLook = (x, y, z, tx, ty, tz) => { camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); };
  setLook(...look);
  const clock = new THREE.Clock();
  const sunView = new THREE.Vector3();
  function frame() {
    plantUniforms.uTime.value = clock.getElapsedTime();
    sunView.copy(sun.position).normalize().transformDirection(camera.matrixWorldInverse);
    plantUniforms.uSunView.value.copy(sunView);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame();
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
  window.gallery = { look: setLook, tris, scene, camera, renderer, ready: true };
}
