// The simulation's checks. Run: node --test tests/unit.test.mjs
//
// The most important: the JavaScript engine and both WebAssembly builds give
// the same world, byte for byte, year after year, through planting, slag
// breaking, channels, fires and switches from one engine to another.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as model from '../sim/model.js';
import { makeWorld, installWorld } from '../sim/world.js';
import { createJsEngine } from '../sim/engine-js.js';
import { createWasmEngine, simdSupported } from '../sim/engine-wasm.js';

const file = (p) => new URL('../' + p, import.meta.url);
const mods = {
  wasm: await WebAssembly.compile(await readFile(file('sim/sim.wasm'))),
  simd: await WebAssembly.compile(await readFile(file('sim/sim-simd.wasm'))),
};
const make = (kind, n) => (kind === 'js' ? createJsEngine(model, n) : createWasmEngine(model, mods[kind], n, kind));
const KINDS = ['js', 'wasm', 'simd'];

function sameState(a, b, msg) {
  for (const fd of model.FIELDS) {
    if (!fd.state) continue;
    const x = a.f[fd.name], y = b.f[fd.name];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) assert.fail(`${msg}: ${fd.name}[${i}] ${a.kind} ${x[i]} vs ${b.kind} ${y[i]}`);
  }
  for (let i = 0; i < model.HASHED_GLOBALS; i++) if (a.g[i] !== b.g[i]) assert.fail(`${msg}: globals[${i}] ${a.kind} ${a.g[i]} vs ${b.kind} ${b.g[i]}`);
}

test('this Node has WebAssembly SIMD (else the SIMD build cannot be checked)', () => {
  assert.ok(simdSupported());
});

test('the committed .wasm files were built from the current sim.c', async () => {
  const src = await readFile(file('sim/sim.c'));
  const stamp = (await readFile(file('sim/sim.stamp'), 'utf8')).trim();
  assert.equal(createHash('sha256').update(src).digest('hex'), stamp, 'sim.c changed: run sim/build.sh');
});

for (const [seed, n, years] of [[1, 256, 160], [7, 128, 120], [42, 128, 120]]) {
  test(`all three engines agree byte for byte for ${years} years (seed ${seed}, ${n} cells a side), with the Ents at work`, () => {
    const world = makeWorld(model, n, seed);
    const es = KINDS.map((k) => { const e = make(k, n); installWorld(model, e, world); return e; });
    let fires = 0;
    for (let y = 0; y < years; y++) {
      for (const e of es) model.entsPlan(e.f, e.g);
      if (y === 5) for (const e of es) { model.sow(e.f, e.g, 30, 20, 5); model.channel(e.f, e.g, 10, 30, 60, 60); model.cleanse(e.f, e.g, 90, 100); }
      for (const e of es) e.step();
      fires += es[0].g[model.G.burned];
      if (y % 10 === 9) { sameState(es[0], es[1], `year ${y + 1}`); sameState(es[0], es[2], `year ${y + 1}`); }
    }
    const h = es.map((e) => model.stateHash(e.f, e.g));
    assert.equal(h[1], h[0]); assert.equal(h[2], h[0]);
    assert.ok(es[0].g[model.G.plants] > 500, 'something grew');
    if (seed === 1) assert.ok(fires > 0, 'a fire happened, so the fire code was compared too');
  });
}

test('switching engines mid-run carries on the same world', () => {
  const n = 128, world = makeWorld(model, n, 3);
  const ref = make('js', n); installWorld(model, ref, world);
  const live = { e: make('simd', n) }; installWorld(model, live.e, world);
  const spare = { js: make('js', n), wasm: make('wasm', n), simd: live.e };
  const order = ['simd', 'js', 'wasm', 'js', 'simd', 'wasm'];
  for (let y = 0; y < 90; y++) {
    if (y % 15 === 0) { const next = spare[order[y / 15]]; if (next !== live.e) { model.copyState(live.e, next); live.e = next; } }
    model.entsPlan(ref.f, ref.g); model.entsPlan(live.e.f, live.e.g);
    ref.step(); live.e.step();
  }
  sameState(ref, live.e, 'after switching');
});

test('the same seed gives the same land; another seed another', () => {
  const a = makeWorld(model, 128, 5), b = makeWorld(model, 128, 5), c = makeWorld(model, 128, 6);
  const h = (w) => createHash('sha1').update(Buffer.concat(Object.values(w.fields).map((x) => Buffer.from(x.buffer)))).digest('hex');
  assert.equal(h(a), h(b));
  assert.notEqual(h(a), h(c));
});

test('the land: marsh in the north-west, poison worst toward the Gate, a little soil in the north', () => {
  const n = 128, w = makeWorld(model, n, 1).fields;
  const avg = (arr, x0, y0, x1, y1) => { let s = 0, k = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += arr[y * n + x]; k++; } return s / k; };
  assert.ok(avg(w.wet, 0, 20, 20, 40) > 120, 'the marsh is wet');
  assert.ok(avg(w.blight, 100, 100, 128, 128) > avg(w.blight, 30, 0, 70, 20) + 60, 'poison worse at the Gate than in the north');
  assert.ok(avg(w.soil, 30, 0, 70, 15) > avg(w.soil, 90, 90, 128, 128) + 10, 'more soil in the north');
});

test('planting: saplings in the empty cells of a disc, paid for in seed and labour', () => {
  const n = 128, e = make('js', n); installWorld(model, e, makeWorld(model, n, 1));
  const seeds = e.g[model.G.seeds + 5], labour = e.g[model.G.labour];
  const planted = model.sow(e.f, e.g, 60, 60, 5);
  assert.ok(planted > 30 && planted <= 49, `planted ${planted}`);
  assert.equal(e.g[model.G.seeds + 5], seeds - planted);
  assert.equal(e.g[model.G.labour], labour - planted * model.COST.sow);
  assert.equal(e.f.species[60 * n + 60], 5);
  assert.equal(model.sow(e.f, e.g, 60, 60, 5), 0, 'nowhere left to plant there');
});

test('a channel needs wet ground to start from, and carries water along its line', () => {
  const n = 128, e = make('js', n); installWorld(model, e, makeWorld(model, n, 1));
  assert.equal(model.channel(e.f, e.g, 100, 100, 110, 110), 0, 'too dry by the Gate');
  const before = e.f.wet[60 * n + 40];
  assert.ok(model.channel(e.f, e.g, 8, 32, 40, 60) > 20);
  assert.ok(e.f.wet[44 * n + 22] > 120, 'wet along the line'); // step 14 of 32: (8 + 14, 32 + 12)
  assert.ok(e.f.wet[60 * n + 40] >= before);
});

test('breaking slag lowers the poison, and costs labour', () => {
  const n = 128, e = make('js', n); installWorld(model, e, makeWorld(model, n, 1));
  e.g[model.G.labour] = 1000;
  const c = 110 * n + 110, b = e.f.blight[c], labour = e.g[model.G.labour];
  assert.ok(model.cleanse(e.f, e.g, 110, 110) > 0);
  assert.equal(e.f.blight[c], Math.max(0, b - 70));
  assert.ok(e.g[model.G.labour] < labour);
});

test('left alone the north greens a little but the plain never heals; with the Ents it does', () => {
  const n = 256, world = makeWorld(model, n, 1);
  const idle = make('simd', n), busy = make('simd', n);
  installWorld(model, idle, world); installWorld(model, busy, world);
  let healedAt = 0;
  for (let y = 0; y < 900 && !healedAt; y++) {
    model.entsPlan(busy.f, busy.g);
    idle.step(); busy.step();
    if (model.healed(model.summary(busy.g))) healedAt = busy.g[model.G.year];
  }
  const s = model.summary(idle.g);
  assert.ok(!model.healed(s) && s.living < 0.6 && s.blight > model.GOAL.blight + 30, `left alone: living ${s.living}, woodland ${s.wood}, poison ${s.blight}`);
  assert.ok(healedAt > 300 && healedAt < 900, `the Ents' own plan healed it in year ${healedAt || 'never'}`);
});

test('every module is in the import map with the current version, and the worker gets it too', async () => {
  const html = await readFile(file('index.html'), 'utf8');
  const { VERSION } = await import('../src/config.js');
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const fs = await import('node:fs');
  for (const f of fs.readdirSync(file('src'))) {
    assert.equal(map[`./src/${f}`], `./src/${f}?v=${VERSION}`, `src/${f} in the import map at ${VERSION}`);
  }
  assert.equal(map['./sim/model.js'], `./sim/model.js?v=${VERSION}`);
  assert.ok(html.includes(`css/style.css?v=${VERSION}`), 'stylesheet version');
  const main = await readFile(file('src/main.js'), 'utf8');
  assert.ok(main.includes('../sim/worker.js?v=${VERSION}'), 'the worker is loaded with ?v=');
  const worker = await readFile(file('sim/worker.js'), 'utf8');
  assert.ok(!/^import /m.test(worker), 'the worker imports only dynamically, passing ?v= on');
});
