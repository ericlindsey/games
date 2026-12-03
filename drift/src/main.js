// Boot, wiring and the frame loop. window.drift is a console handle (see CLAUDE.md).
import * as THREE from 'three';
import { fromHash, toHash, BY_KEY, matchingPreset } from './params.js';
import { createSky } from './sky.js';
import { AsteroidField } from './asteroids.js';
import { Dust } from './dust.js';
import { Particles } from './fx.js';
import { Game } from './game.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Audio } from './audio.js';
import { Panel } from './ui.js';

const $ = (s) => document.querySelector(s);
const params = fromHash(location.hash);
const coarse = matchMedia('(pointer: coarse)').matches;
const quality = params.quality === 'auto' ? (coarse ? 'medium' : 'high') : params.quality;

const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, { low: 1, medium: 1.5, high: 2 }[quality]));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 12000);
scene.add(camera);

const sky = createSky(renderer, scene, quality);
const field = new AsteroidField(scene, quality);
const dust = new Dust(scene, quality === 'low' ? 500 : 900);
const fx = new Particles(scene, quality === 'low' ? 1500 : 2500);
const audio = new Audio();
audio.enabled = params.sound;
const game = new Game(scene, params, field, fx, audio);
const input = new Input(canvas, {
  fire: $('#b-fire'), brake: $('#b-brake'), coast: $('#b-coast'),
  throttleZone: $('#throttle-zone'), throttle: $('#throttle'), throttleKnob: $('#throttle-knob'), throttleFill: $('#throttle-fill'), throttleLabel: $('#throttle-label'),
});
const hud = new Hud($('#hud'), camera);

// ---- settings ----
let statsNote = 0;
function onParamsChange(keys) {
  history.replaceState(null, '', location.pathname + location.search + toHash(params));
  if (keys.some((k) => BY_KEY[k]?.flight)) { game.resetStats(); statsNote = 2.5; }
  if (keys.includes('fov')) resize();
  if (keys.includes('sound')) audio.setEnabled(params.sound);
  if (keys.includes('dust')) dust.mesh.visible = params.dust;
  if (keys.some((k) => BY_KEY[k]?.reload)) location.reload();
  $('#toast').textContent = 'Stats reset: flight model changed';
}
const panel = new Panel($('#panel'), params, onParamsChange);
dust.mesh.visible = params.dust;

let panelOpen = false;
function setPanel(open) {
  panelOpen = open;
  document.body.classList.toggle('panel-open', open);
  input.reset();
}
$('#settings').addEventListener('click', () => setPanel(!panelOpen));
$('#close').addEventListener('click', () => setPanel(false));
$('#copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(location.href); $('#copy').textContent = 'Copied'; }
  catch { $('#copy').textContent = 'Copy failed: use the address bar'; }
  setTimeout(() => { $('#copy').textContent = 'Copy link to these settings'; }, 1800);
});
$('#reset').addEventListener('click', () => { location.hash = ''; location.reload(); });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (started) { setPanel(!panelOpen); e.preventDefault(); }
  }
});

// ---- start screen ----
let started = false;
function start() {
  if (started) return;
  started = true;
  document.body.classList.add('started');
  audio.start();
}
$('#fly').addEventListener('click', () => {
  start();
  if (coarse) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {});
});
window.addEventListener('pointerdown', () => audio.start(), { once: false, passive: true });

// ---- layout ----
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // the fov slider is the angle across the screen's short side
  const short = params.fov * Math.PI / 180;
  camera.fov = w >= h ? params.fov : (2 * Math.atan(Math.tan(short / 2) / camera.aspect)) * 180 / Math.PI;
  camera.updateProjectionMatrix();
  hud.resize(w, h, Math.min(window.devicePixelRatio || 1, 2));
  fx.setScale(h * renderer.getPixelRatio(), camera.fov);
}
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
resize();

function safeInsets() {
  const cs = getComputedStyle($('#safe'));   // an empty element padded by env(safe-area-inset-*)
  return { safeTop: parseFloat(cs.paddingTop) || 0, safeLeft: parseFloat(cs.paddingLeft) || 0, safeRight: parseFloat(cs.paddingRight) || 0 };
}
let insets = safeInsets();
window.addEventListener('resize', () => { insets = safeInsets(); });

// ---- loop ----
let last = performance.now();
let simT = 0;
let held = false;      // tests: stop the clock but keep drawing
let frameMs = 16;
const shakeQ = new THREE.Quaternion(), shakeE = new THREE.Euler();
const idle = { pitch: 0, yaw: 0, roll: 0, tx: 0, ty: 0, tz: 0, brake: false, fire: false };

function frame(now) {
  const raw = (now - last) / 1000;
  last = now;
  frameMs += (raw * 1000 - frameMs) * 0.05;
  const dt = Math.min(0.05, Math.max(0, raw));
  const paused = !started || panelOpen || held || document.hidden;
  const intent = paused ? idle : input.intent(dt);

  if (!paused) {
    simT += dt;
    field.update(simT, game.player.pos);
    game.update(dt, intent);
    fx.update(dt);
    statsNote -= dt;
  } else if (simT === 0) {
    field.update(0, game.player.pos);
  }
  const P = game.player;
  camera.position.copy(P.pos);
  camera.quaternion.copy(P.quat);
  if (game.shake > 0) {
    const k = game.shake * game.shake * 0.02;
    shakeQ.setFromEuler(shakeE.set((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k));
    camera.quaternion.multiply(shakeQ);
  }
  camera.updateMatrixWorld();
  sky.update(camera.position);
  if (params.dust) dust.update(camera.position, P.vel);
  audio.thrust(paused ? 0 : P.thrustLevel);

  renderer.render(scene, camera);
  if (started) {
    const m = matchingPreset(params);
    hud.draw(game, input, {
      ...insets,
      flightLabel: `${m ? m.name : 'custom'} · drag ${params.drag}/${params.sideDrag}${params.dragModel === 'quadratic' ? ' v²' : ''}`,
    });
  }
  document.body.classList.toggle('toast', statsNote > 0);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
$('#loading').remove();

// ---- console handle ----
window.drift = {
  game, params, camera, renderer, input, panel,
  get frameMs() { return frameMs; },
  start,
  set(key, value) { params[key] = value; panel.refresh(); onParamsChange([key]); },
  setPanel,
  /** Stop (or restart) the clock; the view keeps drawing. */
  hold(on = true) { held = on; },
  /** Run n steps of 1/60 s with the given intent (e.g. { fire: true }), for tests. */
  step(n = 1, intent = {}) {
    for (let i = 0; i < n; i++) {
      simT += 1 / 60;
      field.update(simT, game.player.pos);
      game.update(1 / 60, { ...idle, ...intent });
      fx.update(1 / 60);
    }
  },
  /** Put the player at a point (at rest), looking at another (for screenshots). */
  view(from, at) {
    const P = game.player;
    P.pos.set(...from); P.vel.set(0, 0, 0); P.angVel.set(0, 0, 0);
    const m = new THREE.Matrix4().lookAt(P.pos, new THREE.Vector3(...at), new THREE.Vector3(0, 1, 0));
    P.quat.setFromRotationMatrix(m);
  },
  /** Jump straight to sector n. */
  sector(n) { game.startSector(n); },
  /** Freeze the drones and the sector's objectives (for screenshots). */
  freeze(on = true) { game.frozen = on; },
  /** Put n drones in front of the player, frozen, for a picture. */
  demo(n = 3) {
    game.clearDrones();
    game.frozen = true;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(P0());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(P0());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(P0());
    for (let i = 0; i < n; i++) {
      const pos = game.player.pos.clone().addScaledVector(fwd, 60 + i * 70).addScaledVector(right, (i - 1) * 25).addScaledVector(up, (i % 2) * 10 - 4);
      const d = game.spawnDrone(pos, game.player.vel);
      d.vel.addScaledVector(right, 20);
    }
  },
};
function P0() { return game.player.quat; }
