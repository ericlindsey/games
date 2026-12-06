// Boot, wiring and the frame loop: the world is built, the garden drawn from
// the saved state, and what she does (pull, dig, gather, plant) is applied to
// the state and shown.

import * as THREE from 'three';
import { QUALITY, PLAYER, TIME, VERSION } from './config.js';
import { makeSky, SUN_DIR } from './world/sky.js';
import { makeBackdrop } from './world/backdrop.js';
import { makeGround } from './world/ground.js';
import { makeRuins } from './world/ruins.js';
import { makeNursery } from './world/nursery.js';
import { makeWater } from './world/water.js';
import { Grass } from './world/grass.js';
import { wildPlants, farTrees, overgrowth, SURVIVORS } from './world/wild.js';
import { streamAt, waterDepth, slopeAt } from './world/terrain.js';
import { POOL, START, inGarden, inPool, inNursery, inBounds, pathDist, waterDist } from './world/layout.js';
import { plantMaterials, plantUniforms } from './plants/materials.js';
import { setDetail, plantHeight } from './plants/library.js';
import { PlantLayer } from './plants/field.js';
import { bakeImpostors, ImpostorSet } from './plants/impostors.js';
import { initIcons, updateIcons } from './plants/icons.js';
import { SPECIES, SAPLING_CAP } from './data/species.js';
import { giftDue } from './data/gifts.js';
import { STAGES, stageOf } from './systems/growth.js';
import * as G from './systems/garden.js';
import { load, save, wipe, loadPrefs, savePrefs } from './systems/save.js';
import { Input } from './input/input.js';
import { Player, CameraRig, Collider } from './entities/player.js';
import { Hud } from './ui/hud.js';
import { Sound } from './audio/sound.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

/** On the title: the quality loading now, and links to load at another. */
function qualityLinks(qName, stepped) {
  const el = document.getElementById('quality-note');
  if (!el) return;
  const others = ['low', 'medium', 'high'].filter((k) => k !== qName).map((k) => `<a href="?quality=${k}">${k}</a>`).join(' or ');
  el.innerHTML = (stepped ? `The last visit did not finish loading at ${stepped} quality, so this one is at ${qName}. ` : `Loading at ${qName} quality. `) + `Load at ${others} instead.`;
}
const TRUNK = { fir: 0.45, cedar: 0.7, pine: 0.4, cypress: 0.35, ilex: 0.5, larch: 0.4, oldOlive: 0.55 };

export async function start(canvas, opts = {}) {
  const prefs = loadPrefs();
  const touch = matchMedia('(pointer: coarse)').matches;
  const loading = document.getElementById('loading');
  // A quality the device cannot carry crashes the tab, and the saved choice would
  // crash it again on every visit. So a load marks itself in the preferences and
  // clears the mark once the garden has run a while; a mark left over means the
  // last load died, and this one steps down a quality. A quality in the URL is
  // kept as the choice (?quality=low is the way back by hand).
  const LOWER = { high: 'medium', medium: 'low', low: 'low' };
  let stepped = null;
  if (QUALITY[opts.quality]) prefs.quality = opts.quality;
  else if (prefs.booting && QUALITY[prefs.booting]) { stepped = prefs.booting; prefs.quality = LOWER[prefs.booting]; }
  const qName = QUALITY[prefs.quality] ? prefs.quality : (touch ? 'low' : 'medium');
  const q = QUALITY[qName];
  prefs.booting = qName; savePrefs(prefs);
  qualityLinks(qName, stepped);
  const status = async (s) => { if (loading) loading.textContent = s; await tick(); };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(q.pixelRatio, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 6000);
  const T0 = performance.now(), times = {};
  const lap = (what) => { times[what] = Math.round(performance.now() - T0); console.log('[load] ' + what + ' ' + times[what] + ' ms'); };

  await status('Raising the hills…');
  const sky = makeSky(scene, renderer, q);
  makeBackdrop(scene);
  makeGround(scene);
  lap('land');
  await status('Laying the old stones…');
  const ruins = makeRuins(scene);
  makeNursery(scene);
  const water = makeWater(scene);
  lap('ruins');

  await status('Growing the woods…');
  setDetail(q.detail);
  const mats = plantMaterials({ atlasCell: q.atlas, anisotropy: 8, alphaToCoverage: q.antialias });
  const wild = wildPlants();
  const far = farTrees();
  lap('wild');
  const kindsOf = (list) => [...new Map(list.map((p) => [p.id + '|' + p.variant, { id: p.id, variant: p.variant }])).values()];
  const treeBake = bakeImpostors(renderer, kindsOf([...wild.trees, ...far]), mats, { env: sky.env, frame: q.impostor });
  lap('tree impostors');
  await tick();
  const shrubBake = bakeImpostors(renderer, kindsOf(wild.shrubs), mats, { env: sky.env, frame: q.impostor / 2 });
  initIcons(renderer, mats, sky.env);
  new ImpostorSet(scene, treeBake, far.length).set(far);
  lap('shrub impostors');
  const trees = new PlantLayer(scene, mats, { cell: 40, near: q.treeNear, name: 'trees', imp: new ImpostorSet(scene, treeBake, 400), far: 1e4 });
  trees.setItems(wild.trees.map((p) => ({ ...p, wild: true })));
  const shrubs = new PlantLayer(scene, mats, { cell: 16, near: q.shrubNear, name: 'shrubs', imp: new ImpostorSet(scene, shrubBake, 2000), far: 1e4 });
  shrubs.setItems(wild.shrubs.filter((p) => !inNursery(p.x, p.z, -1)).map((p) => ({ ...p, wild: true })));
  const herbs = new PlantLayer(scene, mats, { cell: 12, near: q.herbNear, shadows: false, name: 'herbs' });
  // seedlings go with the herbs (small, near); a tree's is drawn as one grown in the
  // garden. The growth forms keep a least size, so each is scaled to its height
  const clearOfBed = (p) => !inNursery(p.x, p.z, -0.4); // nothing wild grows in the nursery bed
  herbs.setItems([...wild.herbs.filter(clearOfBed).map((p) => ({ ...p, wild: true })), ...wild.young.filter(clearOfBed).map((p) => ({ ...p, wild: !p.garden, scale: Math.min(1.2, p.want / plantHeight(p.id, p.variant, p.stage, !p.garden)) }))]);
  const garden = new PlantLayer(scene, mats, { cell: 8, near: 90, name: 'garden' });
  const layers = [trees, shrubs, herbs, garden];
  const wildItems = new Map();
  for (const l of [trees, shrubs, herbs]) for (const c of l.cells.values()) for (const it of c.items) wildItems.set(it.i, { it, layer: l });

  // ---- the saved garden
  const loaded = opts.fresh ? { state: G.newState(), fresh: true } : load();
  const state = loaded.state, fresh = loaded.fresh;
  if (fresh) for (const [id, x, z, g] of SURVIVORS) state.plants.push({ n: state.nextId++, id, x, z, rot: (x * 7 + z * 3) % 6.28, variant: Math.abs(Math.round(x * 3 + z)) % 4, t0: 0, from: g, survivor: true });
  if (fresh) for (const [id] of SURVIVORS) G.note(state, id, 'seen');
  const credited = G.creditAway(state, Date.now());
  const weeds = overgrowth();

  // ---- her, the camera, the controls
  const trunks = wild.trees.map((t) => ({ x: t.x, z: t.z, r: (TRUNK[t.id] ?? 0.4) * (t.scale ?? 1) }));
  const collider = new Collider(ruins.solids, trunks);
  const player = new Player(scene, collider, ruins.surfaces);
  const grass = new Grass(scene, q, ruins.surfaces, (x, z) => collider.blocked(x, z, 0.05, 0) || inNursery(x, z, -0.2));
  const sp0 = state.pos ?? START;
  player.place(sp0.x, sp0.z, sp0.yaw);
  const rig = new CameraRig(camera);
  rig.yaw = player.yaw + Math.PI;
  const input = new Input(canvas);
  const hud = new Hud();
  const sound = new Sound();
  sound.on = prefs.sound !== false;
  const soundBtn = document.getElementById('sound');
  const showSound = () => { soundBtn.textContent = 'Sound: ' + (sound.on ? 'on' : 'off'); };
  showSound();
  soundBtn.addEventListener('click', () => { sound.setOn(!sound.on); prefs.sound = sound.on; savePrefs(prefs); showSound(); sound.start(); });
  addEventListener('pointerdown', () => sound.start(), { once: true });
  addEventListener('keydown', () => sound.start(), { once: true });

  // ---- the garden layer, kept in step with the state
  const gItems = new Map();
  const groundY = (x, z) => player.groundY(x, z);
  /**
   * A young shrub or tree of hers is drawn no taller than its growth says (size
   * times growth, a tree held to a sapling's size): the forms keep a least size
   * at their first stages, which would make a seedling waist-high. Grown, 1.
   */
  const youngScale = (id, variant, stage, g) => {
    const sp = SPECIES[id];
    if (sp.kind !== 'tree' && sp.kind !== 'shrub') return 1;
    const target = sp.size[0] * g * (sp.kind === 'tree' ? SAPLING_CAP : 1);
    const s = Math.min(1, target / plantHeight(id, variant, stage, false));
    const k = Math.min(1, Math.max(0, (g - 0.3) / 0.3));
    return s + (1 - s) * k * k * (3 - 2 * k);
  };
  const plantY = (id, x, z) => (SPECIES[id].water || inPool(x, z) ? POOL.water - 0.03 : groundY(x, z) - 0.02 + (inNursery(x, z) ? 0.07 : 0));
  function syncGarden() {
    const want = new Map();
    for (const w of weeds) {
      if (state.pruned[w.i] != null) {
        const g = Math.min(1, 0.45 + (state.t - state.pruned[w.i]) / SPECIES.gardenRose.grow);
        want.set('w' + w.i, { id: 'gardenRose', x: w.x, z: w.z, rot: w.rot, variant: w.variant, stage: stageOf(g), wild: true, weed: w, rose: true, g });
        continue;
      }
      const left = G.weedLeft(state, w);
      if (left > 0) want.set('w' + w.i, { id: w.id, x: w.x, z: w.z, rot: w.rot, variant: w.variant, stage: stageOf(left), wild: true, weed: w, g: left });
    }
    for (const p of state.plants) {
      const g = G.growthOf(state, p);
      // each of hers grown from its own seed (16 shapes a kind, not the wild's four)
      const v = (p.variant ?? 0) + 4 * (((p.n * 2654435761) >>> 0) % 4);
      want.set('p' + p.n, { id: p.id, x: p.x, z: p.z, rot: p.rot, variant: v, stage: stageOf(g), wild: false, plant: p, g, scale: youngScale(p.id, v, stageOf(g), g) });
    }
    for (const [k, it] of gItems) if (!want.has(k)) { garden.remove(it); gItems.delete(k); }
    for (const [k, w] of want) {
      const it = gItems.get(k);
      if (!it) { const n = { ...w, y: plantY(w.id, w.x, w.z), scale: w.weed && !w.rose ? w.weed.scale ?? 1 : w.scale ?? 1 }; gItems.set(k, n); garden.add(n); continue; }
      it.g = w.g;
      const sc = w.weed && !w.rose ? it.scale : w.scale ?? 1;
      if (it.stage !== w.stage || it.id !== w.id || Math.abs(sc - it.scale) > 0.04 * it.scale) { it.stage = w.stage; it.id = w.id; it.scale = sc; garden.touch(it); }
    }
  }
  const hiddenNow = new Set();
  function syncWild() {
    for (const i of [...hiddenNow]) if (!G.wildHidden(state, i)) { hiddenNow.delete(i); const w = wildItems.get(i); if (w) { w.it.hidden = false; w.layer.touch(w.it); } }
    for (const k of Object.keys(state.wild)) {
      const i = Number(k);
      if (G.wildHidden(state, i) && !hiddenNow.has(i)) { hiddenNow.add(i); const w = wildItems.get(i); if (w) { w.it.hidden = true; w.layer.touch(w.it); } }
    }
  }
  syncGarden(); syncWild();
  water.setClear(G.poolClear(state));

  // ---- what is in reach, and what she can do with it
  const plantSize = (id) => SPECIES[id].size;
  /** Things she might work on near (x, z): [{ kind, it, x, z, d }]. */
  function candidates(x, z, r) {
    const out = [];
    for (const it of garden.near_(x, z, r + 0.6)) out.push({ kind: it.weed && !it.rose ? 'weed' : 'mine', it, x: it.x, z: it.z });
    for (const it of herbs.near_(x, z, r)) out.push({ kind: 'wild', it, x: it.x, z: it.z });
    for (const it of shrubs.near_(x, z, r + 0.6)) out.push({ kind: 'wild', it, x: it.x, z: it.z });
    for (const it of trees.near_(x, z, r + 2)) out.push({ kind: 'tree', it, x: it.x, z: it.z });
    for (const c of out) {
      const sz = plantSize(c.it.id)[1] * (c.it.scale ?? 1);
      c.d = Math.max(0, Math.hypot(c.x - x, c.z - z) - (c.kind === 'tree' ? (TRUNK[c.it.id] ?? 0.4) + 0.6 : Math.min(0.6, sz * 0.3)));
    }
    // the pool's edge
    const dx = Math.max(0, Math.abs(x - POOL.x) - POOL.hx), dz = Math.max(0, Math.abs(z - POOL.z) - POOL.hz);
    if (G.poolClear(state) < 1) out.push({ kind: 'pool', x: Math.max(-POOL.hx, Math.min(POOL.hx, x)), z: Math.max(-POOL.hz, Math.min(POOL.hz, z)), d: Math.max(0, Math.hypot(dx, dz) - 0.5) });
    return out.filter((c) => c.d <= r);
  }
  /** The actions on a candidate: [{ label, pose, secs, run }]. */
  function actionsOf(c) {
    const acts = [];
    if (!c) return acts;
    const sp = SPECIES[c.it?.id] ?? null, name = sp?.name.toLowerCase();
    if (c.kind === 'weed') {
      const w = c.it.weed, left = SPECIES[w.id].clear - (state.weeds[w.i] ?? 0);
      if (SPECIES[w.id].prune) acts.push({ label: left > 1 ? 'Cut back the old rose' : 'Prune the rose into shape', pose: 'reach', secs: 1.6, run: () => doPull(c) });
      else acts.push({ label: left > 1 ? `Pull at the ${name}` : `Pull up the ${name}`, pose: 'pull', secs: 1.4, run: () => doPull(c) });
    } else if (c.kind === 'mine') {
      if (sp.take.includes('seed') && c.it.g >= 0.85) acts.push({ label: `Take seed from the ${name}`, pose: 'kneel', secs: 1.0, run: () => doSeed(c) });
      // her trees root for good, except in the nursery bed, where things wait to be moved
      if (!c.it.rose && (sp.kind !== 'tree' || inNursery(c.it.x, c.it.z))) acts.push({ label: `Dig up the ${name}`, pose: 'kneel', secs: 1.8, run: () => doDig(c) });
    } else if (c.kind === 'wild') {
      if (c.it.young) acts.push({ label: sp.kind === 'tree' ? `Dig up the ${name} seedling` : `Dig up the young ${name}`, pose: 'kneel', secs: 1.8, run: () => doDig(c) });
      // a grown shrub is far too big to lift: its seedlings round about are the way to take it home
      else if (sp.take.includes('plant') && sp.kind !== 'shrub') acts.push({ label: `Dig up the ${name}`, pose: 'kneel', secs: 1.8, run: () => doDig(c) });
      if (!c.it.young && sp.take.includes('seed') && G.wildHasSeed(state, c.it.i)) acts.push({ label: `Gather ${name} seed`, pose: sp.kind === 'shrub' ? 'reach' : 'kneel', secs: 1.0, run: () => doSeed(c) });
    } else if (c.kind === 'tree') {
      if (sp.take.includes('seed') && G.wildHasSeed(state, c.it.i)) acts.push({ label: `Gather ${name} seed`, pose: 'kneel', secs: 1.2, run: () => doSeed(c) });
    } else if (c.kind === 'pool') {
      acts.push({ label: G.poolClear(state) < 0.5 ? 'Clear duckweed from the pool' : 'Clear the last of the duckweed', pose: 'kneel', secs: 1.6, run: doPool });
    }
    return acts;
  }
  /** By a grown shrub with nothing to do: say where its young are. */
  function tooBig() {
    const p = player.pos;
    for (const it of shrubs.near_(p.x, p.z, PLAYER.reach + 0.6)) {
      const sp = SPECIES[it.id];
      if (sp.kind === 'shrub' && sp.take.includes('plant') && !it.hidden) return `The ${sp.name.toLowerCase()} is too big to lift. Look round it for a young one.`;
    }
    return '';
  }
  /** The best thing in reach: nearest, favouring what she faces. */
  function target() {
    const p = player.pos, fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
    let best = null, bs = 1e9;
    for (const c of candidates(p.x, p.z, PLAYER.reach)) {
      if (!actionsOf(c).length) continue;
      const dx = c.x - p.x, dz = c.z - p.z, l = Math.hypot(dx, dz) || 1;
      const s = c.d + (1 - (dx * fx + dz * fz) / l) * 0.5 + (c.kind === 'tree' ? 0.8 : 0) + (c.kind === 'pool' ? -0.3 : 0);
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }

  // ---- doing things
  let busy = null; // { until, run }
  const labelOf = (id) => SPECIES[id].name;
  function act(c, which) {
    if (busy) return;
    const a = actionsOf(c)[which];
    if (!a) return;
    player.yaw = Math.atan2(c.x - player.pos.x, c.z - player.pos.z);
    player.work(a.pose, a.secs);
    busy = { until: a.secs, run: a.run };
  }
  function doPull(c) {
    const w = c.it.weed, res = G.pullWeed(state, w);
    if (res === 'cleared') hud.toast(`The ${labelOf(w.id).toLowerCase()} is gone`, 'One more corner of the garden to call your own.');
    else if (res === 'pruned') hud.toast('The old rose is tamed', 'Cut back to its good wood, it will flower again.', 'great');
    syncGarden();
  }
  function doDig(c) {
    if (!G.basketRoom(state, 'plant')) { hud.toast('Your basket is full', 'Plant something first.'); return; }
    const sp = SPECIES[c.it.id];
    if (c.kind === 'wild') {
      // a seedling's growth is its height over the grown size (for a tree, the sapling's)
      const g = c.it.young ? Math.max(0.02, Math.min(0.2, c.it.want / (sp.size[0] * (sp.kind === 'tree' ? SAPLING_CAP : 1)))) : STAGES[c.it.stage];
      const first = !state.herbal[c.it.id]?.gathered;
      G.addToBasket(state, { id: c.it.id, what: 'plant', g, variant: c.it.variant });
      G.digWild(state, c.it.i);
      syncWild();
      hud.toast(`${c.it.young ? 'A young ' + sp.name.toLowerCase() : sp.name} in your basket`, first ? sp.note : '');
    } else {
      const p = c.it.plant;
      G.addToBasket(state, { id: p.id, what: 'plant', g: G.growthOf(state, p), variant: p.variant });
      G.removePlant(state, p);
      syncGarden();
      hud.toast(`The ${sp.name.toLowerCase()} is in your basket`, 'Lifted with its earth round its roots.');
    }
    refreshBasket();
  }
  function doSeed(c) {
    if (!G.basketRoom(state, 'seed')) { hud.toast('You have all the seed you can carry'); return; }
    const sp = SPECIES[c.it.id], first = !state.herbal[c.it.id]?.gathered;
    G.addToBasket(state, { id: c.it.id, what: 'seed', g: 0, variant: (c.it.variant + 1) % 4 });
    if (c.kind !== 'mine') G.seedWild(state, c.it.i);
    hud.toast(`${sp.name} seed gathered`, first ? sp.note : '');
    refreshBasket();
  }
  function doPool() {
    state.pool++;
    water.setClear(G.poolClear(state));
    if (G.poolClear(state) >= 1) hud.toast('The pool is clear', 'The sky lies in it again.', 'great');
  }

  // ---- planting
  let inHand = null; // basket n
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2e6b0, transparent: true, opacity: 0.85, depthWrite: false }));
  marker.visible = false; marker.renderOrder = 2;
  scene.add(marker);
  /**
   * Why she cannot plant `id` at (x, z), or '' if she can. Inside the walls, the
   * nursery bed, or out in the land round about: not on paths, paving or stone,
   * not in water, not on steep ground, not crowding anything else that grows.
   */
  function canPlant(id, x, z) {
    const sp = SPECIES[id];
    if (sp.water) return inPool(x, z, -0.35) ? '' : 'It wants to stand in water: plant it in the pool.';
    if (inPool(x, z, 0.3)) return 'Not in the pool.';
    const inside = inGarden(x, z, 0.75), bed = inNursery(x, z, 0.12);
    if (!inside && !bed) {
      if (inGarden(x, z, -0.6)) return 'Not in the wall.';
      if (!inBounds(x, z, 4)) return 'That is too far out.';
      if (inNursery(x, z, -0.3)) return 'Inside the nursery bed, or clear of it.';
      if (pathDist(x, z) < 1.0) return 'Not on the path.';
      if (waterDepth(x, z) > 0.02 || waterDist(x, z) < 0.5) return 'Not in the water.';
      if (slopeAt(x, z) > 0.9) return 'The ground is too steep here.';
    }
    if (ruins.surfaces(x, z) != null) return 'Not on the paving (though the cracks will do).';
    if (collider.blocked(x, z, 0.2, 0)) return inside ? 'There is stone in the way.' : 'Too close to the tree.';
    if (streamAt(x, z).d < 0.6) return 'Not in the runnel.';
    const me = sp.size[1] * (bed ? 0.3 : 1); // in the bed they stay small, so can stand close
    for (const it of garden.near_(x, z, 3)) {
      const gap = bed ? 0.3 : Math.max(0.22, (me + plantSize(it.id)[1] * (it.scale ?? 1)) * 0.28);
      if (Math.hypot(it.x - x, it.z - z) < gap) return it.weed && !it.rose ? 'Clear the weeds here first.' : 'Too close to the ' + SPECIES[it.id].name.toLowerCase() + '.';
    }
    if (!inside && !bed) {
      for (const it of [...shrubs.near_(x, z, 3), ...herbs.near_(x, z, 1.5)]) {
        const gap = Math.max(0.3, (me + plantSize(it.id)[1] * (it.scale ?? 1)) * 0.3);
        if (Math.hypot(it.x - x, it.z - z) < gap) return 'Too close to the ' + SPECIES[it.id].name.toLowerCase() + '.';
      }
      for (const it of trees.near_(x, z, 6)) if (Math.hypot(it.x - x, it.z - z) < (TRUNK[it.id] ?? 0.4) * (it.scale ?? 1) + 0.5 + me * 0.2) return 'Too close to the ' + SPECIES[it.id].name.toLowerCase() + '.';
    }
    return '';
  }
  function plantHere(x, z) {
    const b = state.basket.find((i) => i.n === inHand);
    if (!b || busy) return;
    const why = canPlant(b.id, x, z);
    if (why) { hud.toast(why); return; }
    player.yaw = Math.atan2(x - player.pos.x, z - player.pos.z);
    player.work('kneel', 1.6);
    busy = {
      until: 1.6, run: () => {
        G.takeFromBasket(state, b.n);
        G.plantAt(state, b.id, x, z, b.what === 'seed' ? 0 : b.g, b.variant ?? 0, ((x * 13.7 + z * 7.1) % 6.28 + 6.28) % 6.28);
        if (inNursery(x, z)) hud.toast(`${labelOf(b.id)} in the nursery bed`, 'It will wait here, small, until you find it a place.');
        else hud.toast(b.what === 'seed' ? `${labelOf(b.id)} sown` : `${labelOf(b.id)} planted`, b.what === 'seed' ? 'Give it time.' : '');
        // keep the same kind in hand (seed after seed), else nothing
        inHand = state.basket.find((i) => i.id === b.id && i.what === b.what)?.n ?? null;
        syncGarden(); refreshBasket();
      },
    };
  }
  function markerSpot() {
    const p = player.pos;
    return [p.x + Math.sin(player.yaw) * 0.85, p.z + Math.cos(player.yaw) * 0.85];
  }
  function refreshBasket() {
    if (inHand != null && !state.basket.some((b) => b.n === inHand)) inHand = null;
    hud.setBasket(state.basket, inHand);
  }
  hud.onPick = (n) => { inHand = inHand === n ? null : n; refreshBasket(); };

  // ---- input wiring
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const surfaceY = (x, z) => (inPool(x, z) ? POOL.water : groundY(x, z));
  /** Where a tap lands on the ground (marching along the ray), or null. */
  function groundHit(cx, cy) {
    ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    let prev = 0;
    for (let t = 0.5; t < 160; t += t < 20 ? 0.15 : 0.6) {
      if (o.y + d.y * t < surfaceY(o.x + d.x * t, o.z + d.z * t)) {
        let a = prev, b = t;
        for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (o.y + d.y * m < surfaceY(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
        return { x: o.x + d.x * b, z: o.z + d.z * b };
      }
      prev = t;
    }
    return null;
  }
  let current = null;
  input.onTap = (cx, cy) => {
    if (hud.basketEl.classList.contains('open')) { hud.showBasketList(false); return; }
    if (hud.openPanel || busy) return;
    const h = groundHit(cx, cy);
    if (!h) return;
    if (inHand != null) {
      const b = state.basket.find((i) => i.n === inHand);
      const why = b && canPlant(b.id, h.x, h.z);
      if (why) { hud.toast(why); return; }
      player.goTo(h.x, h.z, 0.8, () => plantHere(h.x, h.z));
      return;
    }
    // a plant near where she tapped: go to it and do the first thing it offers
    let best = null, bd = 1e9;
    for (const c of candidates(h.x, h.z, 0.9)) {
      if (c.kind === 'pool' || !actionsOf(c).length) continue;
      if (c.d < bd) { bd = c.d; best = c; }
    }
    if (best) {
      const near = best.kind === 'tree' ? (TRUNK[best.it.id] ?? 0.4) + 0.9 : Math.min(1.2, 0.5 + plantSize(best.it.id)[1] * 0.3);
      player.goTo(best.x, best.z, near, () => act(best, 0));
    } else player.goTo(h.x, h.z, 0.15);
  };
  input.onAction = (a) => {
    if (a === 'menu') { if (hud.openPanel) closePanel(); else if (hud.basketEl.classList.contains('open')) hud.showBasketList(false); else if (inHand != null) { inHand = null; refreshBasket(); } else openPanel('menu'); return; }
    if (a === 'herbal') { if (hud.openPanel === 'herbal') closePanel(); else openPanel('herbal'); return; }
    if (hud.openPanel) { if (a === 'act') closePanel(); return; }
    if (a === 'basket') hud.showBasketList();
    else if (a === 'next') cycleHand(1);
    else if (a === 'prev') cycleHand(-1);
    else if (a === 'act' || a === 'act2') {
      if (inHand != null && a === 'act') { const [x, z] = markerSpot(); plantHere(x, z); }
      else if (current) act(current, a === 'act' ? 0 : 1);
    }
  };
  addEventListener('keydown', (e) => { if (e.code === 'KeyF' && !e.repeat && input.enabled) input.onAction('act2'); });
  hud.onAct = (which) => {
    if (inHand != null && which === 0) { const [x, z] = markerSpot(); plantHere(x, z); return; }
    if (current) act(current, which);
  };
  function cycleHand(dir) {
    const list = [];
    for (const b of state.basket) if (!(b.what === 'seed' && list.some((x) => x.what === 'seed' && x.id === b.id))) list.push(b);
    if (!list.length) return;
    const i = list.findIndex((b) => b.n === inHand);
    const j = i < 0 ? (dir > 0 ? 0 : list.length - 1) : i + dir;
    inHand = j < 0 || j >= list.length ? null : list[j].n;
    refreshBasket();
  }
  function openPanel(id) {
    hud.showBasketList(false);
    if (id === 'herbal') hud.showHerbal(state, [...gItems.values()].filter((i) => i.plant));
    else hud.open(id);
  }
  function closePanel() {
    const after = hud.openPanel === 'letter' ? hud.afterLetter : null;
    hud.close();
    if (after) { hud.afterLetter = null; after(); }
  }
  hud.onPanel = (id) => openPanel(id);
  hud.onClose = closePanel;
  for (const b of document.querySelectorAll('[data-quality]')) {
    if (b.dataset.quality === qName) b.style.borderColor = '#b08a3a';
    b.addEventListener('click', () => { savePrefs({ ...prefs, quality: b.dataset.quality, booting: null }); persist(); location.search = ''; });
  }
  document.getElementById('newgame').addEventListener('click', () => {
    if (!confirm('Start a new garden? The one you have made will be lost.')) return;
    wipe(); location.search = '?fresh';
  });

  // ---- gifts
  let giftShown = false;
  function checkGifts() {
    if (giftShown || hud.openPanel) return;
    const g = giftDue(state, G.worth(state, weeds), G.poolClear(state));
    if (!g) return;
    state.gifts.push(g.id);
    state.basket.push({ id: g.id, what: 'plant', g: 0.6, variant: 0, n: state.nextId++ });
    G.note(state, g.id, 'gathered');
    giftShown = true;
    hud.showLetter(g.id, () => { giftShown = false; refreshBasket(); });
    refreshBasket();
  }

  function persist() { state.pos = { x: player.pos.x, z: player.pos.z, yaw: player.yaw }; G.tidyWild(state); save(state); }
  addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persist(); });

  // ---- first view: the title over the garden
  const view = (x, y, z, tx, ty, tz) => { rig.held = { from: [x, y, z], at: [tx, ty, tz] }; for (const l of layers) l.update(x, z, Infinity); grass.update(x, z, true); };
  rig.held = { from: [19, 4.2, 9], at: [-2, 0.4, -1] };
  for (const l of layers) l.update(player.pos.x, player.pos.z, Infinity);
  grass.update(19, 9, true);
  lap('ready');
  await status('');
  const titleEl = document.getElementById('title'), hudEl = document.getElementById('hud'), begin = document.getElementById('begin');
  let playing = false;
  const play = () => {
    if (playing) return;
    playing = true;
    titleEl.style.display = 'none'; hudEl.classList.add('on');
    sound.start();
    rig.held = null; input.enabled = true;
    refreshBasket();
    if (fresh) setTimeout(() => hud.toast('The garden, as you found it', 'Weeds to pull, a pool to clear. Gather plants in the woods round about.'), 800);
    else if (credited > 60) setTimeout(() => hud.toast('While you were away', 'The garden has grown a little.'), 800);
  };
  begin.disabled = false;
  begin.addEventListener('click', play);
  if (opts.autostart) play();

  // ---- the loop
  const clock = new THREE.Clock();
  const sunView = new THREE.Vector3();
  let t = 0, slow = 0, saveT = 0, frames = 0;
  const settleAt = performance.now() + 12000;
  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    t += dt;
    // running fine a while at this quality: clear the mark (see the top of start)
    if (prefs.booting && ++frames > 60 && performance.now() > settleAt) { const p = loadPrefs(); delete p.booting; savePrefs(p); prefs.booting = null; }
    if (playing) state.t += dt;
    input.update();
    if (busy) { busy.until -= dt; if (busy.until <= 0) { const f = busy.run; busy = null; f(); } }
    player.update(dt, input, rig.yaw, t);
    rig.update(dt, input, player);
    const cp = camera.position;
    for (const l of layers) l.update(cp.x, cp.z, l === garden ? 6 : 3);
    sky.follow(player.pos);
    if (rig.held) grass.update(rig.held.from[0], rig.held.from[2]); else grass.update(player.pos.x, player.pos.z);
    plantUniforms.uTime.value = t;
    plantUniforms.uGust.value = Math.max(0, Math.sin(t * 0.13) * Math.sin(t * 0.31 + 1)) * 0.8;
    sky.uniforms.uTime.value = t;
    water.update(t);
    sound.update(dt, player.pos.x, player.pos.z, plantUniforms.uGust.value);
    camera.updateMatrixWorld();
    sunView.copy(SUN_DIR).transformDirection(camera.matrixWorldInverse);
    plantUniforms.uSunView.value.copy(sunView);
    if (playing) {
      current = busy || player.goal ? current : target();
      if (inHand != null) {
        const b = state.basket.find((i) => i.n === inHand);
        const [x, z] = markerSpot(), why = b ? canPlant(b.id, x, z) : 'x';
        marker.visible = !!b && !busy;
        marker.position.set(x, (b && SPECIES[b.id].water && inPool(x, z) ? POOL.water : groundY(x, z)) + 0.03, z);
        marker.material.color.set(why ? 0xd08060 : 0xf2e6b0);
        hud.setPrompt(b && !why && !busy ? [{ label: (b.what === 'seed' ? 'Sow ' : 'Plant ') + SPECIES[b.id].name.toLowerCase() + (inNursery(x, z) ? ' in the nursery bed' : ' here') }] : [], b && !busy ? (why || (touch ? 'or tap a place to plant it' : 'or click a place to plant it')) : '');
      } else {
        marker.visible = false;
        hud.setPrompt(busy ? [] : actionsOf(current).slice(0, 2), current || busy ? '' : tooBig());
      }
      slow += dt;
      if (slow > 2) {
        slow = 0;
        syncGarden(); syncWild();
        for (const id of G.checkFlowered(state)) {
          const sp = SPECIES[id], blooms = sp.kind === 'flower' || sp.p?.flower;
          hud.toast(blooms ? `The ${sp.name.toLowerCase()} is in flower` : `The ${sp.name.toLowerCase()} is full grown`, '', 'great');
        }
        checkGifts();
      }
      saveT += dt;
      if (saveT > TIME.saveEvery) { saveT = 0; persist(); }
    }
    updateIcons();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame();
  // the GPU gave up (out of memory, most likely on a phone): next time, a step lower
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    const p = loadPrefs(); p.quality = LOWER[qName]; delete p.booting; savePrefs(p);
    if (loading) loading.textContent = '';
    hud.toast('The device ran out of room for the garden', qName === 'low' ? 'Try reloading the page.' : `Reload the page to come back at ${LOWER[qName]} quality.`);
  });
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

  window.garden = {
    ready: true, version: VERSION, quality: qName, times, scene, camera, renderer, layers, ruins, water, player, rig, G, play,
    state: () => state,
    /** Hold the camera at a point looking at another (no arguments gives it back). */
    look: (x, y, z, tx, ty, tz) => (x == null ? (rig.held = null) : view(x, y, z, tx, ty, tz)),
    teleport: (x, z, yaw = player.yaw) => { player.place(x, z, yaw); rig.yaw = yaw + Math.PI; for (const l of layers) l.update(x, z, Infinity); grass.update(x, z, true); },
    target: () => { const c = target(); return c && { kind: c.kind, id: c.it?.id, acts: actionsOf(c).map((a) => a.label) }; },
    act: (which = 0) => { const c = target(); if (c) act(c, which); return !!c; },
    hand: (n) => { inHand = n; refreshBasket(); },
    plant: (x, z) => plantHere(x, z),
    canPlant: (id, x, z) => canPlant(id, x, z),
    worth: () => G.worth(state, weeds),
    advance: (secs) => { state.t += secs; syncGarden(); syncWild(); },
    info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, layers: layers.map((l) => [l.name, l.stats()]) }),
  };
}
