// Boot, wiring and the frame loop.

import * as THREE from 'three';
import { PARAMS, BY_KEY, defaults, fromHash, toHash } from './params.js';
import { derive, moonlightRatio, EYE, EARTH_DIST } from './physics.js';
import { computeLayout, makeUniforms, applyLayout, buildStation, disposeGroup, placeCars } from './station.js';
import { makePlayer, placeOnFloor, makeCars, stepCars, stepPlayer, predictPath, surfaceUp, carAtTop, carAtBottom } from './motion.js';
import { Sky } from './sky.js';
import { Controls } from './controls.js';
import { buildPanel, readoutHTML } from './ui.js';
import { makeTextures } from './textures.js';
import { Post } from './post.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const SUN_I = 3.0;            // sunlight, in the shader's units (white surface facing the sun = 3)

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
renderer.autoClear = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setClearColor(0x000000, 1);
const start = fromHash(location.hash);
const params = start.params;
// phones start at medium quality unless the link says otherwise
if (!/quality=/.test(location.hash) && matchMedia('(pointer: coarse)').matches) params.quality = 1;
const maxRatio = () => Math.min(window.devicePixelRatio || 1, [1, 1.5, 2][params.quality]);
let pixelRatio = maxRatio();

const textures = makeTextures(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const post = new Post(renderer);
const bufferSize = new THREE.Vector2();
let mode = start.view.mode === 'outside' ? 'outside' : 'inside';

const uniforms = makeUniforms();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(params.fov, 1, 0.05, 20000);
const sky = new Sky();
const glassScene = new THREE.Scene();       // lift glass, drawn after the sky
let layout = null;
let stationGroup = null;
let cars = [];
let P = null;                               // the walker (see motion.js)

// "You are here" marker for the outside view
const marker = new THREE.Mesh(
  new THREE.SphereGeometry(1, 16, 8),
  new THREE.MeshBasicMaterial({ color: 0xff7a1a, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp }),
);
scene.add(marker);

// Where a push-off will carry you (shown in near-weightlessness), and where it ends
const AIM_N = 600;
const aimLine = new THREE.Line(
  new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(AIM_N * 3), 3)),
  new THREE.LineBasicMaterial({ color: 0xffa040, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp }),
);
aimLine.frustumCulled = false;
aimLine.visible = false;
scene.add(aimLine);
const aimEnd = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 6), marker.material);
aimEnd.visible = false;
scene.add(aimEnd);

// The camera's orientation in the station frame. On a floor it turns with you
// as you walk round the ring and is kept level; in flight it holds still
// against the stars, so the station turns round you.
const qCam = new THREE.Quaternion();
const outside = { yaw: 35 * DEG, pitch: 30 * DEG, zoom: 1 };
let spin = 0;
let earthSpin = 0;

/** Window sizes live only in the layout's uniforms: recompute them, keep the meshes. */
function relayout() {
  layout = computeLayout(params);
  applyLayout(uniforms, layout);
}

// How far flight has turned the view about the spin axis (−ω per second, holding
// it still against the stars). Back on firm ground it is turned back over about
// half a second, so you face where you were looking along the ring before the jump.
let viewDebt = 0;

function rebuild() {
  layout = computeLayout(params);
  applyLayout(uniforms, layout);
  if (stationGroup) { scene.remove(stationGroup); glassScene.remove(stationGroup.userData.glass); disposeGroup(stationGroup); disposeGroup(stationGroup.userData.glass); }
  stationGroup = buildStation(layout, uniforms, textures, params.quality);
  sky.setQuality(params.quality);
  const r = maxRatio();
  if (pixelRatio > r) { pixelRatio = r; resize(); }
  scene.add(stationGroup);
  glassScene.add(stationGroup.userData.glass);
  cars = makeCars(layout);
  viewDebt = 0;
  // a new station: stand on its deck where you were (or, at the start, midway
  // between two spokes, where the skylight is open overhead)
  const theta = P ? Math.atan2(P.e[1], P.e[0]) : -Math.PI / 2 + (layout.spokeN ? Math.PI / layout.spokeN : 0);
  const z = P && P.surf.type === 'floor' ? P.e[2] : 0;
  if (!P) P = makePlayer(layout, theta, z);
  else placeOnFloor(layout, P, theta, Math.max(-layout.HW + 0.4, Math.min(layout.HW - 0.4, z)));
  placeCars(layout, stationGroup, cars);
}
rebuild();

// --- UI -------------------------------------------------------------------
const panelBody = document.getElementById('panel-body');
let rebuildTimer = 0;
let hashTimer = 0;
const panel = buildPanel(panelBody, params, (key, v) => {
  params[key] = v;
  if (BY_KEY[key].rebuild) { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, 60); }
  else if (BY_KEY[key].relayout) relayout();
  saveHash();
});
function saveHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => history.replaceState(null, '', location.pathname + location.search + toHash(params, mode)), 300);
}
document.getElementById('reset').addEventListener('click', () => {
  Object.assign(params, defaults());
  panel.setAll(params);
  rebuild();
  saveHash();
});
document.getElementById('copy').addEventListener('click', async (e) => {
  history.replaceState(null, '', location.pathname + location.search + toHash(params, mode));
  try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Link copied'; }
  catch { e.target.textContent = 'Copy from the address bar'; }
  setTimeout(() => { e.target.textContent = 'Copy link to this design'; }, 1800);
});
const panelEl = document.getElementById('panel');
document.getElementById('toggle').addEventListener('click', () => panelEl.classList.toggle('open'));
document.getElementById('close').addEventListener('click', () => panelEl.classList.remove('open'));
if (window.innerWidth >= 760) panelEl.classList.add('open');
const viewBtn = document.getElementById('view');
function setMode(m) {
  mode = m;
  viewBtn.textContent = mode === 'inside' ? 'Outside view' : 'Inside view';
  saveHash();
}
viewBtn.addEventListener('click', () => setMode(mode === 'inside' ? 'outside' : 'inside'));
setMode(mode);
for (const b of document.querySelectorAll('#aim button')) b.addEventListener('click', () => aim(b.dataset.target));
const readout = document.getElementById('readout');
const readoutTitle = document.getElementById('readout-toggle');
if (window.innerWidth < 600) readout.classList.add('collapsed');
document.getElementById('readout-toggle').addEventListener('click', () => readout.classList.toggle('collapsed'));

const controls = new Controls(canvas, document.getElementById('joy'), document.getElementById('knob'));
const jumpBtn = document.getElementById('jump');
const rideBtn = document.getElementById('ride');
const promptEl = document.getElementById('prompt');
rideBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); controls.pressUse(); });
// Jump / Push off: hold to aim (in the hub the orange line shows), release to go
jumpBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault(); e.stopPropagation();
  try { jumpBtn.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
  controls.holdJump();
});
jumpBtn.addEventListener('pointerup', (e) => { e.preventDefault(); controls.releaseJump(); });
jumpBtn.addEventListener('pointercancel', () => controls.cancelJump());
for (const b of [jumpBtn, rideBtn]) b.addEventListener('click', (e) => e.preventDefault());

// --- Frame -----------------------------------------------------------------
const qAtt = new THREE.Quaternion();
const qSpin = new THREE.Quaternion();
const qStation = new THREE.Quaternion();
const qInv = new THREE.Quaternion();
const qTmp = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const stationPos = new THREE.Vector3();
const sunS = new THREE.Vector3(), moonS = new THREE.Vector3();
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const live = { sunElev: 0, moonElev: 0 };
const earthS = new THREE.Vector3();

/** Station attitude, and the sun, moon and earth directions in the station frame, for a spin angle. */
function orient(spinAngle, orbitRadius) {
  attitude(params.tilt, params.roll);
  qSpin.setFromAxisAngle(Z, spinAngle);
  qStation.copy(qAtt).multiply(qSpin);
  qInv.copy(qStation).invert();
  const phi = params.orbit * DEG;
  stationPos.set(0, orbitRadius * Math.cos(phi), -orbitRadius * Math.sin(phi));
  sunS.copy(X).applyQuaternion(qInv);
  moonS.copy(stationPos).negate().normalize().applyQuaternion(qInv);
  earthS.set(0, 0, -EARTH_DIST).sub(stationPos).normalize().applyQuaternion(qInv);
}

/** Elevation (deg) of a body above the local floor at the player's position, for a spin angle. */
function elevationAt(target, spinAngle) {
  orient(spinAngle, derive(params).orbit.radius);
  const dir = target === 'sun' ? sunS : target === 'moon' ? moonS : earthS;
  const th = Math.atan2(P.e[1], P.e[0]);
  return Math.asin(-(dir.x * Math.cos(th) + dir.y * Math.sin(th))) / DEG;
}

const vUp = () => new THREE.Vector3(...surfaceUp(P));
/** Point the camera along `dir` (station frame), level with the local floor. */
function lookAlong(dir) {
  const up = vUp();
  const eye = new THREE.Vector3(...P.e);
  const m = new THREE.Matrix4().lookAt(eye, eye.clone().add(dir), Math.abs(dir.clone().normalize().dot(up)) > 0.999 ? new THREE.Vector3(0, 0, 1) : up);
  qCam.setFromRotationMatrix(m);
}
/** Look `yawDeg` round from spinward (toward +z positive) and `pitchDeg` up, relative to the local floor. */
function setView(yawDeg, pitchDeg) {
  const th = Math.atan2(P.e[1], P.e[0]);
  const t = new THREE.Vector3(-Math.sin(th), Math.cos(th), 0), up = vUp();
  const y = yawDeg * DEG, pch = pitchDeg * DEG;
  const fH = t.multiplyScalar(Math.cos(y)).addScaledVector(Z, Math.sin(y));
  lookAlong(fH.multiplyScalar(Math.cos(pch)).addScaledVector(up, Math.sin(pch)));
}

/** The view as [yaw, pitch] in degrees relative to the local floor (the inverse of setView). */
function getView() {
  const th = Math.atan2(P.e[1], P.e[0]);
  const t = new THREE.Vector3(-Math.sin(th), Math.cos(th), 0), up = vUp();
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(qCam);
  return [Math.atan2(f.dot(Z), f.dot(t)) / DEG, Math.asin(Math.max(-1, Math.min(1, f.dot(up)))) / DEG];
}

let pendingAim = null;
/** Turn the inside camera toward the Moon, Earth or Sun (on the next frame, once their directions are current). */
function aim(target) {
  if (mode !== 'inside') setMode('inside');
  pendingAim = target;
}
function applyAim(target) {
  lookAlong((target === 'sun' ? sunS : target === 'moon' ? moonS : earthS).clone());
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

/** Station attitude from the two orientation sliders. Tilt 0 = spin axis at the sun. */
function attitude(tiltDeg, rollDeg) {
  qAtt.setFromAxisAngle(Y, Math.PI / 2);                               // axis +Z → +X (sunward)
  qAtt.premultiply(qTmp.setFromAxisAngle(Z, tiltDeg * DEG));           // tip it away from the sun
  qAtt.premultiply(qTmp.setFromAxisAngle(X, rollDeg * DEG));           // swing it round the sun line
  return qAtt;
}

let last = performance.now();
let readoutT = 0, sliderT = 0;
let slowFrames = 0, fastFrames = 0;
let frameMs = 16;
let booted = false;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  frameMs = frameMs * 0.95 + (dt * 1000) * 0.05;
  const d = derive(params);
  const w = params.warp;

  spin = (spin + d.omega * dt * w) % TAU;
  earthSpin = (earthSpin + (TAU / 86164) * dt * w) % TAU;
  if (w > 0) {
    params.orbit = (params.orbit + (360 * dt * w) / d.orbit.period) % 360;
    if (now - sliderT > 250) { panel.set('orbit', params.orbit); sliderT = now; }
  }

  // Attitude and where the sun and moon are, in the station's (rotating) frame
  orient(spin, d.orbit.radius);

  if (pendingAim) { applyAim(pendingAim); pendingAim = null; }

  // Walk, look, jump, ride: the walker moves in the station's rotating frame at
  // the real spin rate (the time-rate slider is for the sky; you stay real-time)
  const look = controls.takeLook();
  const it = controls.intent();
  const L = layout;
  const om = d.omega;
  const jumpNow = controls.takeJump(), useNow = controls.takeUse();
  const fwd = v1.set(0, 0, -1).applyQuaternion(qCam);
  const camUp = v2.set(0, 1, 0).applyQuaternion(qCam);
  const right = v3.crossVectors(fwd, camUp).normalize();
  const sUp = vUp();
  const firm = !P.air && P.felt.g > 0.15 && P.surf.type !== 'cap';
  const walk = [0, 0, 0];
  const inside = mode === 'inside';
  if (inside) {
    // look: on firm ground yaw turns about the local up and pitch stops short of straight up/down
    const yawAxis = firm ? sUp : camUp;
    qCam.premultiply(qTmp.setFromAxisAngle(yawAxis, -look.dx * 0.0042));
    fwd.set(0, 0, -1).applyQuaternion(qCam);
    right.crossVectors(fwd, camUp.set(0, 1, 0).applyQuaternion(qCam)).normalize();
    let dp = -look.dy * 0.0042;
    if (firm) {
      const pitch = Math.asin(Math.max(-1, Math.min(1, fwd.dot(sUp))));
      dp = Math.max(-89 * DEG, Math.min(89 * DEG, pitch + dp)) - pitch;
    }
    qCam.premultiply(qTmp.setFromAxisAngle(right, dp));
    // walk along the surface toward where you look
    fwd.set(0, 0, -1).applyQuaternion(qCam);
    camUp.set(0, 1, 0).applyQuaternion(qCam);
    const fH = fwd.clone().addScaledVector(sUp, -fwd.dot(sUp));
    if (fH.lengthSq() < 1e-4) fH.copy(camUp).addScaledVector(sUp, -camUp.dot(sUp)).multiplyScalar(-Math.sign(fwd.dot(sUp)));
    fH.normalize();
    const rH = new THREE.Vector3().crossVectors(fH, sUp);
    const speed = params.walk * (it.run ? 4 : 1);
    for (let i = 0; i < 3; i++) walk[i] = (fH.getComponent(i) * it.f + rH.getComponent(i) * it.r) * speed;
  } else {
    outside.yaw -= look.dx * 0.005;
    outside.pitch = Math.max(-89 * DEG, Math.min(89 * DEG, outside.pitch + look.dy * 0.005));
    outside.zoom *= Math.exp(-it.f * dt * 1.2 + controls.takeWheel() * 0.1);
    outside.zoom = Math.max(0.15, Math.min(6, outside.zoom));
  }
  const ang0 = Math.atan2(P.e[1], P.e[0]);
  stepCars(L, cars, dt);
  stepPlayer(L, cars, P, om, {
    walk,
    jump: inside && jumpNow ? [fwd.x, fwd.y, fwd.z] : null,
    ride: inside && useNow,
    run: it.run,
  }, dt);
  placeCars(L, stationGroup, cars);
  // turn the view with you round the ring, or hold it still against the stars in flight
  let dAng = Math.atan2(P.e[1], P.e[0]) - ang0;
  dAng = ((dAng + Math.PI) % TAU + TAU) % TAU - Math.PI;
  if (P.air) { qCam.premultiply(qTmp.setFromAxisAngle(Z, -om * dt)); viewDebt += om * dt; }
  else if (P.surf.type !== 'cap') qCam.premultiply(qTmp.setFromAxisAngle(Z, dAng));
  if (!P.air) {
    if (P.felt.g > 0.15 && P.surf.type !== 'cap') {
      // landed: ease the view back. Turning about Z is pitch when you face along
      // the ring and roll when you face along the axis; the roll is level()'s job.
      const step = viewDebt * (1 - Math.exp(-dt / 0.35));
      const fz = v1.set(0, 0, -1).applyQuaternion(qCam).z;
      qCam.premultiply(qTmp.setFromAxisAngle(Z, step * (1 - fz * fz)));
      viewDebt -= step;
    } else viewDebt = 0;                                // near weightless you keep the view you have
  }
  // stand up straight: roll the view level with the floor, quickly where gravity is firm, slowly near zero g
  if (!P.air) level(vUp(), 6 * Math.max(0.1, Math.min(1, P.felt.g / 0.25)), dt);
  qCam.normalize();

  const head = v4.set(...P.e);
  camera.fov = params.fov;
  if (inside) {
    camera.position.copy(head);
    camera.quaternion.copy(qCam);
    camera.near = 0.05;
    camera.far = Math.max(2000, params.diameter * 1.6);
    marker.visible = false;
  } else {
    // orbit the station in its non-spinning frame, so you watch it turn
    const dist = (L.R * 2.6 + 40) * outside.zoom;
    const cp = Math.cos(outside.pitch);
    camera.position.set(dist * cp * Math.cos(outside.yaw), dist * cp * Math.sin(outside.yaw), dist * Math.sin(outside.pitch));
    camera.up.set(0, 0, 1);
    camera.lookAt(0, 0, 0);
    qTmp.copy(qSpin).invert();
    camera.position.applyQuaternion(qTmp);
    camera.quaternion.premultiply(qTmp);
    camera.near = Math.max(0.5, dist * 0.004);
    camera.far = dist * 4;
    marker.visible = true;
    marker.position.copy(head);
    marker.scale.setScalar(Math.max(0.6, dist * 0.006));
  }
  updateAim(inside, om, fwd);
  updateHud(inside);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  // Lighting uniforms
  uniforms.uSunDir.value.copy(sunS);
  uniforms.uSunCol.value.set(1.0, 0.98, 0.95).multiplyScalar(SUN_I);
  uniforms.uMoonDir.value.copy(moonS);
  uniforms.uMoonCol.value.set(0.92, 0.94, 1.0).multiplyScalar(SUN_I * moonlightRatio(params.moonSize));
  uniforms.uCabin.value = (params.cabin / 100) * 0.6;
  renderer.getDrawingBufferSize(bufferSize);
  uniforms.uPxAngle.value = (2 * Math.tan((camera.fov * DEG) / 2)) / Math.max(1, bufferSize.y);
  // Rough bounce light from sun coming in through the glass near you
  const up = vUp();
  const inCeil = Math.max(0, sunS.dot(up)) * L.glassArea.ceil;
  const inSide = Math.abs(sunS.z) * L.glassArea.side * (L.H / (2 * L.HW));
  uniforms.uBounce.value = Math.min(1, inCeil + inSide) * SUN_I * 0.08;
  renderer.toneMappingExposure = params.exposure;

  live.sunElev = Math.asin(Math.max(-1, Math.min(1, sunS.dot(up)))) / DEG;
  live.moonElev = Math.asin(Math.max(-1, Math.min(1, moonS.dot(up)))) / DEG;

  sky.update({ stationPos, invAttitude: qInv, sunI: SUN_I, pixelRatio, earthSpin });
  sky.syncCamera(camera);

  // High and medium: HDR with bloom (high also multisampled). Low: straight to screen.
  const hdr = params.quality > 0;
  if (hdr) {
    renderer.getDrawingBufferSize(bufferSize);
    post.setSize(bufferSize.x, bufferSize.y, params.quality > 1 ? 4 : 0);
    post.begin();
  } else renderer.setRenderTarget(null);
  renderer.clear(true, true, true);
  renderer.render(scene, camera);
  renderer.clearDepth();
  renderer.render(sky.scene, sky.camera);
  renderer.render(glassScene, camera);
  if (hdr) post.end(0.045);
  if (!booted) { booted = true; document.getElementById('loading').classList.add('done'); }

  if (now - readoutT > 250) {
    live.you = youNow();
    document.getElementById('readout-body').innerHTML = readoutHTML(d, params, live, layout);
    readoutTitle.textContent = `Ring Station · ${d.rpm.toFixed(2)} rpm · ${params.gravity.toFixed(2)} g`;
    readoutT = now;
  }

  // Keep a phone smooth: step the pixel ratio down while frames are slow
  if (frameMs > 26) { slowFrames++; fastFrames = 0; } else if (frameMs < 14) { fastFrames++; slowFrames = 0; }
  if (slowFrames > 90 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); resize(); slowFrames = 0; }
  if (fastFrames > 300 && pixelRatio < maxRatio()) { pixelRatio = Math.min(maxRatio(), pixelRatio + 0.25); resize(); fastFrames = 0; }

  requestAnimationFrame(frame);
}
// Open on a moment with sunlight streaming in through the skylight
setView(-30, 14);
spin = (((elevationAtHighest('sun') - 0.6) % TAU) + TAU) % TAU;
requestAnimationFrame(frame);

function elevationAtHighest(target) {
  let best = 0, bestE = -1e9;
  for (let i = 0; i < 360; i++) { const a = (i * TAU) / 360, e = elevationAt(target, a); if (e > bestE) { bestE = e; best = a; } }
  return best;
}

/** Roll the camera about its forward axis toward level with `up`, at `rate` per second. */
function level(up, rate, dt) {
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(qCam);
  const cu = new THREE.Vector3(0, 1, 0).applyQuaternion(qCam);
  const r = new THREE.Vector3().crossVectors(f, up);
  if (r.lengthSq() < 0.0025) return;
  const want = r.normalize().cross(f).normalize();
  const angle = Math.atan2(new THREE.Vector3().crossVectors(cu, want).dot(f), cu.dot(want));
  qCam.premultiply(qTmp.setFromAxisAngle(f, angle * Math.min(1, rate * dt)));
}

/** In the hub (or a car at the top of its shaft), not out in the ring however low its gravity. */
const inHub = () => Math.hypot(P.e[0], P.e[1]) < layout.hubR + layout.carH && Math.abs(P.e[2]) < layout.hubHalfL;

let aimT = 0, aimLanded = false;
/** While Push off is held in the hub, show where releasing it would carry you. */
function updateAim(inside, om, fwd) {
  const show = inside && !P.air && P.felt.g < 0.1 && inHub() && controls.jumpHeld;
  aimLine.visible = show;
  aimEnd.visible = show && aimLanded;
  if (!show) { aimT = 0; aimLine.geometry.setDrawRange(0, 0); return; }
  if (performance.now() - aimT < 80) return;
  aimT = performance.now();
  const path = predictPath(layout, cars, P, om, [fwd.x, fwd.y, fwd.z], 60, 0.1);
  const pos = aimLine.geometry.attributes.position;
  const n = Math.min(AIM_N, path.pts.length);
  for (let i = 0; i < n; i++) pos.setXYZ(i, ...path.pts[i]);
  pos.needsUpdate = true;
  aimLine.geometry.setDrawRange(1, Math.max(0, n - 1));
  aimEnd.position.set(...path.pts[n - 1]);
  aimEnd.visible = aimLanded = path.landed;
}

const touch = matchMedia('(pointer: coarse)').matches;
/** Buttons and the hint line for where you are. */
function updateHud(inside) {
  const s = P.surf;
  const car = s.type === 'car' && !P.air ? cars[s.c] : null;
  rideBtn.hidden = !(inside && car);
  if (car) rideBtn.textContent = car.v !== 0 ? (car.boost ? 'Normal speed' : 'Express ⏫') : car.d > layout.liftTravel / 2 ? 'Ride down ▼' : 'Ride up ▲';
  jumpBtn.hidden = !inside || !!(car && car.v !== 0);   // no jumping in a moving car
  jumpBtn.textContent = !P.air && P.felt.g < 0.1 ? 'Push off' : 'Jump';
  const r = Math.hypot(P.e[0], P.e[1]);
  let text = '';
  const k = (key) => (touch ? '' : ` (${key})`);
  if (!inside) text = '';
  else if (car && car.v !== 0) text = `Lift ${liftName(car)}: ${Math.abs(car.v).toFixed(1)} m/s ${car.v > 0 ? 'up' : 'down'}${car.express ? ' (express)' : ''}${touch ? '' : ' · E or Shift: express'}`;
  else if (car && carAtBottom(car)) text = `A glass lift to the hub · Ride ▲${k('E')} to go up; its twin comes down`;
  else if (controls.jumpHeld && aimLine.visible) text = 'Aiming: let go to push off along the orange line';
  else if (car && carAtTop(layout, car)) text = `At the hub, nearly weightless · walk out through the doors, or hold Push off${k('Space')} to aim`;
  else if (P.air && r < layout.hubR) text = 'Floating: you hold still against the stars while the hub turns round you';
  else if (!P.air && P.felt.g < 0.1 && inHub()) text = `Hold Push off${k('Space')} to aim where you look, let go to fly · walk into a lift to ride down`;
  promptEl.textContent = text;
  promptEl.hidden = !text;
}

/** What the readout says about you. */
function youNow() {
  const s = P.surf;
  const r = Math.hypot(P.e[0], P.e[1]);
  let where;
  if (P.air) where = r < layout.hubR ? 'floating in the hub' : 'in the air';
  else if (s.type === 'car') {
    const c = cars[s.c];
    where = `in lift ${liftName(c)}` + (c.v ? `, ${Math.abs(c.v).toFixed(1)} m/s ${c.v > 0 ? 'up' : 'down'}` : carAtTop(layout, c) ? ', at the hub' : ', at the deck');
  }
  else where = { floor: 'on the deck', roof: 'on a roof', hub: 'on the hub wall', cap: "on the hub's end wall" }[s.type];
  return { where, felt: P.felt, air: P.air, jump: P.lastJump, car: s.type === 'car' && !P.air ? cars[s.c] : null };
}
/** Lifts are named by spoke and side: 1A, 1B, 2A, … (A is the −z car). */
const liftName = (c) => `${c.k + 1}${'AB'[c.j]}`;

/** Put the walker somewhere for testing: 'town' (in a town, facing its lift), 'lift' (in a car at the deck),
 *  'ride' (half way up), 'hub' (in a car at the hub, looking up), 'float' (pushed off into the hub). */
function goTo(where) {
  const L = layout;
  if (!L.spokeN) return;
  for (const c of cars) { c.d = c.dest = c.j ? L.liftTravel : 0; c.v = c.a = 0; c.boost = c.express = false; }
  viewDebt = 0;
  const om = derive(params).omega;
  if (where === 'town') { placeOnFloor(L, P, (L.zoneHalf * 0.85) / L.R, 3); setView(180, 6); }
  else if (where === 'lift') { placeOnFloor(L, P, 0, cars[0].zc); P.surf = { type: 'car', c: 0 }; setView(0, 25); }
  else {
    const top = where === 'hub' || where === 'float';
    const c0 = top ? cars[1] : cars[0];             // 1B waits at the hub, 1A at the deck
    if (where === 'ride') {
      c0.d = cars[1].d = L.liftTravel / 2;
      c0.dest = L.liftTravel; c0.v = 10;
      cars[1].dest = 0; cars[1].v = -10;
    }
    P.e = [L.R - c0.d - EYE, 0, c0.zc]; P.v = [0, 0, 0]; P.air = false; P.surf = { type: 'car', c: c0.i };
    setView(0, where === 'ride' ? -40 : 75);
    if (where === 'float') {
      stepPlayer(L, cars, P, om, { walk: [0, 0, 0], jump: [-0.94, 0.34, 0] }, 1 / 60);
      for (let i = 0; i < 150; i++) stepPlayer(L, cars, P, om, { walk: [0, 0, 0] }, 1 / 60);
      lookAlong(new THREE.Vector3(-1, 0.3, 0.1));
    }
  }
  placeCars(L, stationGroup, cars);
}

// Console handle for testing and poking at things
window.station = {
  params, outside, PARAMS,
  get player() { return P; },
  get cars() { return cars; },
  look: setView,
  get view() { return getView(); },
  get aimShown() { return aimLine.visible; },
  jump: () => controls.pressJump(),
  holdJump: () => controls.holdJump(),          // aim (in the hub the orange line shows) ...
  releaseJump: () => controls.releaseJump(),    // ... and go
  goTo,
  get layout() { return layout; },
  set(key, v) { params[key] = v; panel.set(key, v); if (BY_KEY[key]?.rebuild) rebuild(); else if (BY_KEY[key]?.relayout) relayout(); },
  setMode,
  aim,
  /** Spin angle (of 360 tries) at which `target` stands highest over the player. */
  spinForHighest: elevationAtHighest,
  get spin() { return spin; },
  get frameMs() { return frameMs; },
  set spin(v) { spin = v; },
  renderer,
};
