// Boot, the scene, the worker, the tools and the frame loop.
//
// The simulation runs in a worker (sim/worker.js) and sends a packed picture of
// the land a few dozen times a second; this thread only uploads it as two
// textures and draws. So whichever engine runs the years, the page costs the
// same, and the lab's numbers are the engine's alone.

import * as THREE from 'three';
import { VERSION, QUALITY, pickQuality, SUN, SKY } from './config.js';
import { CELL, SPECIES, RADIUS, COST, GOAL } from '../sim/model.js';
import { makeTextures, buildGround, buildSky, buildSurroundings } from './land.js';
import { buildTrees } from './trees.js';
import { Ents } from './ents.js';
import { MapCamera } from './camera.js';
import { UI } from './ui.js';

const params = new URLSearchParams(location.search);
const qname = pickQuality(location.search);
const quality = QUALITY[qname];
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.68; // three's ACES multiplies by exposure / 0.6 first
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 2, 40000);
scene.add(new THREE.HemisphereLight(0xc8c0b0, 0x40382c, 1.4));
const sunLight = new THREE.DirectionalLight(0xfff0d8, 2.2);
sunLight.position.set(SUN[0], SUN[1], SUN[2]).multiplyScalar(1000);
scene.add(sunLight);
scene.fog = new THREE.FogExp2(0x888888, 0.0004);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

const shared = { uSun: { value: new THREE.Vector3(...SUN) }, uFogCol: { value: new THREE.Color() }, uFogD: { value: 0.0005 } };

// ---- state
let world = null;   // { n, half, S, elev, heightAt, tex, ground, trees, ents, cam, ... }
let speed = 0, tool = 'look', species = 1, mode = 0, auto = false;
let engineKind = params.get('engine') || 'simd';
let summary = null, hash = '', recent = [], held = null;
let chanStart = null, hoverCell = null;
let lastYear = 0, ypsYears = [], frames = 0;
const notified = new Set();

const worker = new Worker(new URL(`../sim/worker.js?v=${VERSION}`, import.meta.url), { type: 'module' });

const ui = new UI({
  onSpeed: (y) => setSpeed(y),
  onTool: (t) => setTool(t),
  onSpecies: (sp) => { species = sp; ui.setSpecies(sp); suitUniform(); },
  onMode: (m) => { mode = m; ui.setMode(m); if (world) world.ground.material.uniforms.uMode.value = m; },
  onAuto: (on) => { auto = on; worker.postMessage({ type: 'plan', on }); if (on && speed === 0) setSpeed(16); },
  onEngine: (k) => { engineKind = k; worker.postMessage({ type: 'engine', kind: k }); ui.setEngine(k); },
  onRace: () => { ui.racing(true); worker.postMessage({ type: 'race', years: raceYears() }); },
  onSize: (n) => start(n),
});
ui.setSpecies(1); ui.setTool('look'); ui.setMode(0); ui.setSpeed(0);
if (matchMedia('(max-width: 760px)').matches) ui.lab(false); // on a phone the lab opens over the land when asked

function raceYears() { return world && world.n >= 1024 ? 12 : world && world.n >= 512 ? 30 : 60; }

function setSpeed(y) {
  speed = y;
  worker.postMessage({ type: 'speed', yps: y });
  ui.setSpeed(y);
}

function setTool(t) {
  tool = t;
  chanStart = null;
  ui.setTool(t);
  suitUniform();
  if (world) world.ground.material.uniforms.uChanOn.value = 0;
  const tips = {
    sow: `Tap the land to plant ${RADIUS.sow * CELL * 2} m of saplings (an Ent-day each). The tint shows where the chosen tree will take.`,
    cleanse: `Tap to break up the slag and bury the ash over ${RADIUS.cleanse * CELL * 2} m (${COST.cleanse} Ent-days a cell): the poison falls.`,
    channel: 'Tap wet ground (the marsh, the brook) to start a channel, then tap where it should run.',
  };
  if (tips[t]) ui.toast(tips[t], 6);
}

function suitUniform() {
  if (!world) return;
  const u = world.ground.material.uniforms.uSuit.value, s = SPECIES[species];
  if (tool === 'sow') u.set(s.need, s.soilNeed, s.blightTol, 1); else u.set(0, 0, 0, 0);
}

// ---- boot
const begin = document.getElementById('begin');
worker.onmessage = (ev) => {
  const m = ev.data;
  if (m.type === 'loaded') {
    ui.setSimd(m.simd);
    if (!m.simd) { document.querySelector('#start-engine option[value="simd"]').disabled = true; document.getElementById('start-engine').value = 'wasm'; if (engineKind === 'simd') engineKind = 'wasm'; }
    document.getElementById('start-engine').value = m.simd ? engineKind : (engineKind === 'simd' ? 'wasm' : engineKind);
    begin.disabled = false; begin.textContent = 'Begin';
    if (params.has('autostart')) begin.click();
  } else if (m.type === 'ready') onReady(m);
  else if (m.type === 'frame') onFrame(m);
  else if (m.type === 'acted') onActed(m);
  else if (m.type === 'race') { ui.racing(false); ui.race(m); window.dag.lastRace = m; }
  else if (m.type === 'state') { window.dag._state && window.dag._state(m); }
  else if (m.type === 'error') { console.error('worker: ' + m.message); ui.toast('Something went wrong in the simulation: ' + m.message.split('\n')[0], 10); }
};
worker.onerror = (e) => console.error('worker failed: ' + (e.message || e));

begin.onclick = () => {
  engineKind = document.getElementById('start-engine').value;
  start(Number(params.get('size') || document.getElementById('start-size').value));
  document.getElementById('start').classList.add('gone');
  document.getElementById('hud').classList.add('on');
};

function start(n) {
  ui.setSize(n);
  setSpeed(0);
  ui.toast('Laying out the land…', 30);
  auto = params.has('auto');
  ui.setAuto(auto);
  worker.postMessage({ type: 'init', n, seed: Number(params.get('seed') || 1), engine: engineKind });
  worker.postMessage({ type: 'plan', on: auto });
}

function disposeWorld() {
  if (!world) return;
  for (const o of [world.ground.mesh, world.trees.group, world.mountains, world.sky.mesh]) scene.remove(o);
  for (const e of world.ents.list) scene.remove(e.root);
  world.ground.mesh.geometry.dispose(); world.ground.material.dispose();
  world.trees.group.children.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  Object.values(world.tex).forEach((t) => t.dispose());
  document.getElementById('labels').innerHTML = '';
  world = null;
}

function onReady(m) {
  disposeWorld();
  const n = m.n, S = n * CELL, half = S / 2;
  const tex = makeTextures(n, m.elev);
  const ground = buildGround(n, m.elev, tex, quality);
  Object.assign(ground.material.uniforms, { uSun: shared.uSun, uFogCol: shared.uFogCol, uFogD: shared.uFogD });
  ground.material.uniforms.uSpecies.value = [new THREE.Vector3(), ...SPECIES.slice(1).map((s) => new THREE.Vector3(...s.colour))];
  ground.material.uniforms.uMode.value = mode;
  const trees = buildTrees(n, tex, quality, shared);
  const sky = buildSky();
  sky.mesh.scale.setScalar(S * 4);
  const mountains = buildSurroundings(n, ground.heightAt);
  scene.add(sky.mesh, ground.mesh, trees.group, mountains);
  const cellToWorld = (cx, cy) => [cx * CELL - half, cy * CELL - half];
  const ents = new Ents(scene, ground.heightAt, cellToWorld, half, CELL);
  const startCell = [m.start[0] * n, m.start[1] * n];
  ents.place(startCell[0], startCell[1]);
  const labels = ents.list.map((e) => { const d = document.createElement('div'); d.textContent = e.name; document.getElementById('labels').appendChild(d); return d; });
  world = { n, S, half, elev: m.elev, tex, ground, trees, sky, mountains, ents, labels, startCell };
  held = null;
  if (!camCtl) {
    camCtl = new MapCamera(camera, canvas, { size: S, cell: CELL, half, heightAt: ground.heightAt, onTap, onHover });
  } else {
    Object.assign(camCtl.o, { size: S, half, heightAt: ground.heightAt });
  }
  // from the north-west, over the Ents, looking south-east toward the Gate
  const [sx, sz] = cellToWorld(startCell[0], startCell[1]);
  camCtl.look(sx + S * 0.12, sz + S * 0.12, Math.min(S * 0.42, 900), 2.45, 0.5);
  suitUniform();
  lastYear = 0; ypsYears = []; recent = []; notified.clear(); summary = null;
  ui.toast(`Year 0. The Ents have come to Dagorlad from the north-west, between the marsh and the brook. The plain is ${(S / 1000).toFixed(0)} km across.`, 7);
  if (auto && !params.has('hold')) setSpeed(16);
  window.dag.world = world;
}

function onFrame(m) {
  frames++;
  if (!world) { worker.postMessage({ type: 'frame', v0: m.v0, v1: m.v1 }, [m.v0.buffer, m.v1.buffer]); return; }
  const { tA, tB } = world.tex;
  const old = held;
  tA.image.data = m.v0; tA.needsUpdate = true;
  tB.image.data = m.v1; tB.needsUpdate = true;
  held = [m.v0, m.v1];
  if (old && old[0].byteLength) worker.postMessage({ type: 'frame', v0: old[0], v1: old[1] }, [old[0].buffer, old[1].buffer]);
  summary = m.summary; hash = m.hash; recent = m.recent; engineKind = m.engine;
  const now = performance.now();
  ypsYears.push([now, summary.year]);
  while (ypsYears.length > 2 && now - ypsYears[0][0] > 1500) ypsYears.shift();
  const span = ypsYears.length > 1 ? (ypsYears[ypsYears.length - 1][0] - ypsYears[0][0]) / 1000 : 0;
  const yps = span > 0.2 ? (ypsYears[ypsYears.length - 1][1] - ypsYears[0][1]) / span : 0;
  ui.update(summary, engineKind, hash, recent, speed === 0 ? 0 : yps);
  if (auto) world.ents.follow(m.planned);
  narrate(summary, m.events);
  if (hoverCell) showCell(hoverCell[0], hoverCell[1]);
  lastYear = summary.year;
}

// What Treebeard says as things happen. All text our own.
function narrate(s, events) {
  const once = (key, text, secs = 7) => { if (!notified.has(key)) { notified.add(key); ui.toast(text, secs); } };
  if (s.burned > 400 && s.year !== lastYear) ui.toast(`Year ${s.year}, ${weather(s.rain)}: lightning, and fire across the plain. ${(s.burned * CELL * CELL / 10000).toFixed(0)} hectares burned. Broom and pine burn hot; alder and oak hardly at all.`, 7);
  if (s.mature[1] > 50) once('broom', 'The first broom is in seed. It will spread on its own now, and feed the soil where it grows.');
  if (s.wood > 0.02) once('wood2', 'There is shade on Dagorlad again, here and there. Hoom. It is a beginning.');
  if (s.mature[5] > 20) once('oak', 'Oaks bearing acorns on the battle plain. The jays will carry them where we never could.');
  if (s.living > 0.5) once('half', 'Half the plain is alive. The poison retreats from the roots.');
  if (s.wood > 0.25) once('wood25', 'A quarter of the plain is woodland. Birds have come back, and the wind sounds different.');
  for (const e of events || []) if (e.kind === 'healed') once('healed', `Year ${e.year}: Dagorlad is healed. Living ground ${(s.living * 100).toFixed(0)}%, woodland ${(s.wood * 100).toFixed(0)}%, the poison down to ${s.blight.toFixed(0)}. It is not the Entwives' gardens, but it is a forest.`, 14);
}
const weather = (r) => (r < 90 ? 'a year of drought' : 'a dry year');

// ---- tools
function onTap(cx, cy) {
  const x = Math.floor(cx), y = Math.floor(cy);
  if (tool === 'look') { showCell(cx, cy, true); return; }
  if (!summary) return;
  if (tool === 'sow') {
    if (summary.labour < COST.sow) return ui.toast('The Ents have done all they can this year. Let some time pass.');
    if (summary.seeds[species] <= 0) return ui.toast(`No ${SPECIES[species].name.toLowerCase()} left to plant. Grown trees bear seed: wait, or plant another kind.`);
    world.ents.send(x, y, () => worker.postMessage({ type: 'act', act: { kind: 'sow', x, y, sp: species } }));
  } else if (tool === 'cleanse') {
    if (summary.labour < COST.cleanse) return ui.toast('The Ents have done all they can this year. Let some time pass.');
    world.ents.send(x, y, () => worker.postMessage({ type: 'act', act: { kind: 'cleanse', x, y } }));
  } else if (tool === 'channel') {
    if (!chanStart) {
      chanStart = [x, y];
      const u = world.ground.material.uniforms;
      u.uChan.value.set(x + 0.5, y + 0.5, x + 0.5, y + 0.5); u.uChanOn.value = 1;
      ui.toast('Now tap where the channel should run to.', 4);
    } else {
      const [x0, y0] = chanStart;
      chanStart = null;
      world.ground.material.uniforms.uChanOn.value = 0;
      world.ents.send(x0, y0, () => worker.postMessage({ type: 'act', act: { kind: 'channel', x0, y0, x1: x, y1: y } }));
    }
  }
}

function onActed(m) {
  const a = m.act;
  if (m.done) return;
  if (a.kind === 'sow') ui.toast(m.labour < COST.sow ? 'The Ents have done all they can this year.' : 'Nothing planted: there is no empty ground there.');
  else if (a.kind === 'cleanse') ui.toast(m.labour < COST.cleanse ? 'The Ents have done all they can this year.' : 'There is no poison there to break up.');
  else if (a.kind === 'channel') ui.toast(m.labour < COST.channel ? 'The Ents have done all they can this year.' : 'Too dry to start a channel there. Begin in the marsh, at the brook, or at the end of another channel.');
}

function onHover(cx, cy) {
  hoverCell = cx == null ? null : [cx, cy];
  if (!world) return;
  const u = world.ground.material.uniforms;
  if (cx == null) { u.uHover.value.z = 0; if (tool === 'look') ui.info(''); return; }
  const r = tool === 'sow' ? RADIUS.sow : tool === 'cleanse' ? RADIUS.cleanse : tool === 'channel' ? 2 : 0;
  u.uHover.value.set(Math.floor(cx) + 0.5, Math.floor(cy) + 0.5, r + (r ? 0.5 : 0));
  if (tool === 'channel' && chanStart) u.uChan.value.set(chanStart[0] + 0.5, chanStart[1] + 0.5, Math.floor(cx) + 0.5, Math.floor(cy) + 0.5);
  showCell(cx, cy);
}

function showCell(cx, cy, tapped = false) {
  if (!world || !held) return;
  const n = world.n, c = (Math.floor(cy) * n + Math.floor(cx)) * 4;
  const [a, b] = world.tex.tA.image.data.length ? [world.tex.tA.image.data, world.tex.tB.image.data] : held;
  if (c < 0 || c >= a.length) return;
  const sp = a[c], h = a[c + 1] * 0.12, vig = a[c + 2], burn = a[c + 3];
  const what = sp ? `<b>${SPECIES[sp].name}</b>, ${h < 1 ? `${(h * 100).toFixed(0)} cm` : `${h.toFixed(1)} m`}${vig < 60 ? ', ailing' : vig < 140 ? '' : ', thriving'}` : `<b>${b[c] > 64 ? 'Grass and heather' : b[c + 1] > 170 ? 'Slag and ash' : 'Bare ground'}</b>`;
  ui.info(`${what}${burn ? ' · burned lately' : ''}<br>Poison ${b[c + 1]} · water ${b[c + 2]} · soil ${b[c + 3]} · cover ${b[c]}`);
  if (tapped && tool === 'look') { clearTimeout(showCell.t); showCell.t = setTimeout(() => ui.info(''), 4000); }
}

addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input,select')) return;
  if (e.code === 'Space') { e.preventDefault(); setSpeed(speed ? 0 : (setSpeed.last || 4)); }
  if (speed) setSpeed.last = speed;
  const tools = { Digit1: 'look', Digit2: 'sow', Digit3: 'cleanse', Digit4: 'channel' };
  if (tools[e.code]) setTool(tools[e.code]);
  if (e.code === 'Escape') { chanStart = null; if (world) world.ground.material.uniforms.uChanOn.value = 0; }
});

// ---- frame loop
let camCtl = null;
let last = performance.now();
const tmp = new THREE.Vector3();
const lerp3 = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(1, (now - last) / 1000);
  const dt = Math.min(0.1, real);
  last = now;
  if (!world || !camCtl) { renderer.render(scene, camera); return; }
  camCtl.update(dt);
  world.ents.update(real); // errands take their time in seconds, however slowly frames come

  // the tree window follows the camera's target
  const W = world.trees.W, tcx = (camCtl.target.x + world.half) / CELL, tcy = (camCtl.target.z + world.half) / CELL;
  const win = world.trees.setWindow(Math.round((tcx - W / 2) / 16) * 16, Math.round((tcy - W / 2) / 16) * 16);
  world.ground.material.uniforms.uWin.value.copy(win);

  // the sky clears as the poison falls
  const heal = summary ? Math.min(1, Math.max(0, (165 - summary.blight) / (165 - GOAL.blight))) : 0;
  const zen = lerp3(SKY.ashen.zenith, SKY.clear.zenith, heal), hor = lerp3(SKY.ashen.horizon, SKY.clear.horizon, heal), fog = lerp3(SKY.ashen.fog, SKY.clear.fog, heal);
  world.sky.material.uniforms.uZen.value.setRGB(...zen, THREE.SRGBColorSpace);
  world.sky.material.uniforms.uHor.value.setRGB(...hor, THREE.SRGBColorSpace);
  shared.uFogCol.value.setRGB(...fog, THREE.SRGBColorSpace);
  shared.uFogD.value = 1 / (Math.max(world.S, 1600) * (1.7 + heal * 1.3));
  scene.fog.color.setRGB(...fog, THREE.SRGBColorSpace);
  scene.fog.density = shared.uFogD.value;
  world.sky.mesh.position.copy(camera.position);

  // name labels over the Ents
  world.ents.list.forEach((e, i) => {
    tmp.copy(e.root.position); tmp.y += e.height + 1;
    tmp.project(camera);
    const d = world.labels[i];
    if (tmp.z > 1) { d.style.display = 'none'; return; }
    d.style.display = '';
    d.style.left = `${((tmp.x + 1) / 2) * innerWidth}px`;
    d.style.top = `${((1 - tmp.y) / 2) * innerHeight}px`;
  });
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// ---- console and test handle
window.dag = {
  VERSION, quality: qname, worker,
  get summary() { return summary; }, get hash() { return hash; }, get recent() { return recent; }, get frames() { return frames; },
  get camera() { return camCtl; },
  speed: setSpeed, until: (year) => { worker.postMessage({ type: 'until', year }); speed = 0; ui.setSpeed(0); }, tool: setTool, engine: (k) => ui.h.onEngine(k), race: () => ui.h.onRace(), auto: (on) => ui.h.onAuto(on), mode: (m) => ui.h.onMode(m),
  species: (sp) => ui.h.onSpecies(sp), start, tap: onTap, hover: onHover,
  look: (x, z, dist, yaw, pitch) => camCtl.look(x, z, dist, yaw, pitch),
  /** Ask the worker for its summary, hash and action log. */
  state: () => new Promise((res) => { window.dag._state = res; worker.postMessage({ type: 'state' }); }),
  info: () => renderer.info.render,
};
