// Pure logic: node --test tests/unit.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SPECIES, plantable } from '../src/data/species.js';
import { GIFTS, giftDue } from '../src/data/gifts.js';
import { STAGES, stageOf, growthAt, weedGrowth } from '../src/systems/growth.js';
import * as G from '../src/systems/garden.js';
import { wildPlants, overgrowth, SURVIVORS, YOUNG_BASE } from '../src/world/wild.js';
import { heightAt, streamAt, waterDepth } from '../src/world/terrain.js';
import { START, inGarden, inPool, POOL, GARDEN, NURSERY, inNursery } from '../src/world/layout.js';
import { VERSION } from '../src/config.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('every species is complete', () => {
  const FORMS = ['rosette', 'herb', 'bulb', 'lily', 'iris', 'mat', 'cushion', 'fern', 'grass', 'ivy', 'bramble', 'waterlily', 'shrub', 'tree', 'conifer'];
  for (const [id, s] of Object.entries(SPECIES)) {
    assert.ok(s.name, id + ' name');
    assert.ok(FORMS.includes(s.form), id + ' form ' + s.form);
    assert.ok(s.grow > 0, id + ' grow');
    assert.equal(s.size.length, 2, id + ' size');
    if (s.kind !== 'weed') assert.ok(s.note && s.note.length > 20, id + ' note');
    if (s.kind === 'weed') assert.ok(s.clear >= 1, id + ' clear');
    if (s.prune) assert.ok(SPECIES[s.prune], id + ' prunes to a species');
  }
});

test('gifts are species, in rising order, each with a letter', () => {
  let last = 0;
  for (const g of GIFTS) {
    assert.ok(SPECIES[g.id]?.gift, g.id);
    assert.ok(g.letter.length > 80 && g.from);
    if (g.at != null) { assert.ok(g.at > last, g.id + ' order'); last = g.at; }
  }
  const s = G.newState();
  assert.equal(giftDue(s, 0, 0), null);
  assert.equal(giftDue(s, 9, 0).id, 'kingsfoil');
  s.gifts.push('kingsfoil');
  assert.equal(giftDue(s, 9, 1).id, 'waterLily');
});

test('growth and stages', () => {
  assert.equal(stageOf(0), 0);
  assert.equal(stageOf(1), 5);
  for (let i = 0; i < STAGES.length; i++) assert.equal(stageOf(STAGES[i]), i);
  const sp = SPECIES.thyme;
  assert.equal(growthAt('thyme', 0), 0);
  assert.equal(growthAt('thyme', sp.grow), 1);
  assert.ok(Math.abs(growthAt('thyme', sp.grow / 2, 0.2) - 0.7) < 1e-9);
  assert.equal(weedGrowth(0, 3), 1);
  assert.equal(weedGrowth(3, 3), 0);
  assert.ok(weedGrowth(1, 3) < 1 && weedGrowth(1, 3) > 0);
});

test('the garden: pulling, pruning, the pool, basket, planting, worth', () => {
  const s = G.newState(), weeds = overgrowth();
  const nettle = weeds.find((w) => w.id === 'nettle'), bramble = weeds.find((w) => w.id === 'bramble'), rose = weeds.find((w) => w.id === 'oldRose');
  assert.equal(G.pullWeed(s, nettle), 'cleared');
  assert.equal(G.weedLeft(s, nettle), 0);
  assert.equal(G.pullWeed(s, bramble), 'pulled');
  assert.ok(G.weedLeft(s, bramble) > 0);
  for (let i = 0; i < SPECIES.oldRose.clear - 1; i++) G.pullWeed(s, rose);
  assert.equal(G.pullWeed(s, rose), 'pruned');
  assert.equal(G.weedLeft(s, rose), 0);
  for (let i = 0; i < G.POOL_PULLS; i++) s.pool++;
  assert.equal(G.poolClear(s), 1);
  // basket limits
  for (let i = 0; i < 8; i++) assert.ok(G.addToBasket(s, { id: 'thyme', what: 'plant', g: 1 }));
  assert.equal(G.addToBasket(s, { id: 'thyme', what: 'plant', g: 1 }), false);
  assert.ok(G.addToBasket(s, { id: 'thyme', what: 'seed', g: 0 }));
  const b = s.basket[0];
  assert.equal(G.takeFromBasket(s, b.n).n, b.n);
  // planting and growth
  const p = G.plantAt(s, 'thyme', 1, 1, 0, 0, 0);
  assert.equal(G.growthOf(s, p), 0);
  s.t += SPECIES.thyme.grow;
  assert.equal(G.growthOf(s, p), 1);
  assert.deepEqual(G.checkFlowered(s), ['thyme']);
  assert.deepEqual(G.checkFlowered(s), []);
  assert.ok(G.worth(s, weeds) > 5);
});

test('the nursery bed: outside the walls, holds plants small, adds nothing to worth', () => {
  assert.ok(inNursery(NURSERY.x, NURSERY.z));
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) assert.ok(!inGarden(NURSERY.x + dx * NURSERY.hx, NURSERY.z + dz * NURSERY.hz), 'corner outside the walls');
  const s = G.newState();
  const bed = G.plantAt(s, 'thyme', NURSERY.x, NURSERY.z, 0, 0, 0);
  const big = G.plantAt(s, 'cypress', NURSERY.x + 0.5, NURSERY.z, 0.5, 0, 0); // came in bigger than the cap: kept as it came
  const w0 = G.worth(s, []);
  s.t += 1e6;
  assert.equal(G.growthOf(s, bed), G.NURSERY_CAP);
  assert.equal(G.growthOf(s, big), 0.5);
  assert.equal(G.worth(s, []), w0);
  const out = G.plantAt(s, 'thyme', 1, 1, 0, 0, 0);
  s.t += 1e6;
  assert.equal(G.growthOf(s, out), 1);
});

test('wild plants: dug ones grow back, seed comes again', () => {
  const s = G.newState();
  G.digWild(s, 42);
  assert.ok(G.wildHidden(s, 42));
  s.t += G.REGROW + 1;
  assert.ok(!G.wildHidden(s, 42));
  G.seedWild(s, 7);
  assert.ok(!G.wildHasSeed(s, 7));
  s.t += G.RESEED + 1;
  assert.ok(G.wildHasSeed(s, 7));
  G.tidyWild(s);
  assert.deepEqual(s.wild, {});
});

test('saves: migrate and time away', () => {
  assert.equal(G.migrate(null), null);
  assert.equal(G.migrate({ version: 99 }), null);
  const m = G.migrate({ version: 1, plants: [{ id: 'nope' }, { id: 'thyme', n: 1 }], basket: [] });
  assert.equal(m.plants.length, 1);
  assert.ok(m.herbal && m.gifts);
  const s = G.newState();
  s.saved = 1000;
  const c = G.creditAway(s, 1000 + 4 * 3600 * 1000);
  assert.equal(c, 30 * 60);
});

test('the wild is deterministic and keeps out of the garden', () => {
  const a = wildPlants();
  assert.ok(a.trees.length > 100 && a.shrubs.length > 500 && a.herbs.length > 2000);
  for (const p of a.all) {
    assert.ok(Number.isFinite(p.y), 'height');
    if (!p.landmark) assert.ok(!inGarden(p.x, p.z, -0.5), `${p.id} at ${p.x.toFixed(1)},${p.z.toFixed(1)} is in the garden`);
  }
  const ids = new Set(a.all.map((p) => p.id));
  for (const id of ids) assert.ok(SPECIES[id], id);
  // indices are stable and unique
  assert.equal(new Set(a.all.map((p) => p.i)).size, a.all.length);
});

test('seedlings: by their parents, knee-high, indexed after everything else', () => {
  const a = wildPlants();
  assert.ok(a.young.length > 200);
  for (const p of [...a.trees, ...a.shrubs, ...a.herbs]) assert.ok(p.i < YOUNG_BASE);
  for (const y of a.young) {
    assert.ok(y.i >= YOUNG_BASE && y.young);
    const sp = SPECIES[y.id];
    assert.ok(sp.kind === 'tree' || sp.kind === 'shrub', y.id);
    assert.ok(y.want > 0.15 && y.want < 0.7, `${y.id} seedling ${y.want.toFixed(2)} m`);
    assert.ok(!inGarden(y.x, y.z, -0.5));
  }
});

test('the garden as found: weeds inside, survivors placed', () => {
  for (const w of overgrowth()) { assert.ok(inGarden(w.x, w.z), w.id); assert.ok(!inPool(w.x, w.z), w.id + ' in the pool'); }
  for (const [id] of SURVIVORS) assert.ok(SPECIES[id] && plantable(id));
});

test('the land: the garden level, water running downhill, the start dry', () => {
  for (let x = -GARDEN.hx + 1; x < GARDEN.hx; x += 2) for (let z = -GARDEN.hz + 1; z < GARDEN.hz; z += 2) {
    if (streamAt(x, z).d < 1) continue;
    assert.ok(Math.abs(heightAt(x, z)) < 0.2, `garden not level at ${x},${z}: ${heightAt(x, z)}`);
  }
  assert.ok(waterDepth(START.x, START.z) === 0);
  assert.ok(waterDepth(POOL.x, POOL.z) > 0.3);
  // the outflow falls all the way
  let prev = Infinity;
  for (let x = -6; x > -130; x -= 4) {
    const s = streamAt(x, 1 + (x < -20 ? (x + 20) * -0.25 : 0));
    if (s.which !== 'out' || s.d > 3) continue;
    assert.ok(s.y <= prev + 0.05, `stream rises at ${x}`);
    prev = s.y;
  }
});

test('the import map lists every module with the release', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; });
  for (const f of walk(join(ROOT, 'src'))) {
    const key = './' + relative(ROOT, f).split('\\').join('/');
    assert.equal(map[key], key + '?v=' + VERSION, 'import map: ' + key);
  }
  assert.equal(map.three, './vendor/three.module.min.js?v=' + VERSION);
  assert.ok(html.includes('css/style.css?v=' + VERSION));
});
