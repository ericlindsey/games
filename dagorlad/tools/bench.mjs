// Races the three engines in Node and checks they agree bit for bit.
//
//   node tools/bench.mjs [--size 512] [--years 50] [--warm 200] [--seed 1]
//
// Builds the world, runs `warm` years in one engine with the Ents planning for
// themselves (entsPlan) so there is a forest to work on, copies that state into each engine, times `years` more in each,
// and compares the state hashes. Exits non-zero if any engine disagrees.

import { readFile } from 'node:fs/promises';
import * as model from '../sim/model.js';
import { makeWorld, installWorld } from '../sim/world.js';
import { createJsEngine } from '../sim/engine-js.js';
import { createWasmEngine } from '../sim/engine-wasm.js';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const n = arg('size', 512), years = arg('years', 50), warm = arg('warm', 200), seed = arg('seed', 1);
const url = (f) => new URL('../sim/' + f, import.meta.url);
const mods = {
  wasm: await WebAssembly.compile(await readFile(url('sim.wasm'))),
  simd: await WebAssembly.compile(await readFile(url('sim-simd.wasm'))),
};
const make = (kind) => (kind === 'js' ? createJsEngine(model, n) : createWasmEngine(model, mods[kind], n, kind));

let t = performance.now();
const world = makeWorld(model, n, seed);
console.log(`world ${n}x${n} (${(n * model.CELL / 1000).toFixed(0)} km) built in ${(performance.now() - t).toFixed(0)} ms`);
const base = make('simd');
installWorld(model, base, world);
for (let i = 0; i < warm; i++) { model.entsPlan(base.f, base.g); base.step(); }
console.log(`after ${warm} years: ${JSON.stringify(model.summary(base.g), (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v))}`);

// The engines run side by side, taking turns year by year (the order rotating),
// so a busy moment on the machine falls on all of them alike.
const kinds = ['js', 'wasm', 'simd'];
const engines = kinds.map((k) => { const e = make(k); model.copyState(base, e); return e; });
for (let i = 0; i < 3; i++) for (const e of engines) e.step(); // warm the JIT
for (const e of engines) model.copyState(base, e);
const times = kinds.map(() => []);
let disagree = 0;
for (let y = 0; y < years; y++) {
  for (const e of engines) model.entsPlan(e.f, e.g);
  for (let j = 0; j < 3; j++) {
    const k = (j + y) % 3, t0 = performance.now();
    engines[k].step();
    times[k].push(performance.now() - t0);
  }
  if (y % 10 === 9 || y === years - 1) {
    const hs = engines.map((e) => model.stateHash(e.f, e.g));
    if (hs.some((h) => h !== hs[0])) disagree++;
  }
}
const results = kinds.map((kind, k) => {
  const ms = times[k].slice().sort((a, b) => a - b);
  return { kind, mean: ms.reduce((a, b) => a + b, 0) / ms.length, median: ms[ms.length >> 1], worst: ms[ms.length - 1], hash: model.stateHash(engines[k].f, engines[k].g) };
});
const js = results[0].mean;
for (const r of results) console.log(`${r.kind.padEnd(5)} ${r.mean.toFixed(2).padStart(7)} ms/year (median ${r.median.toFixed(2)}, worst ${r.worst.toFixed(2)})  ${(js / r.mean).toFixed(2)}x  hash ${r.hash}`);
const same = !disagree && results.every((r) => r.hash === results[0].hash);
console.log(same ? 'all engines agree' : 'ENGINES DISAGREE');
process.exit(same ? 0 : 1);
