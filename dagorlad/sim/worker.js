// The simulation's thread. Holds the world in one engine at a time (JS, Wasm
// or Wasm SIMD), steps years as fast as asked, applies the Ents' work between
// years, and sends the page a packed picture of the land to draw.
//
// Loaded as a module worker with the page's ?v= on its URL; it passes the same
// ?v= to everything it imports (workers cannot use the page's import map).
//
// Page -> worker:  init {n, seed, engine}, speed {yps}, engine {kind}, act {act},
//                  plan {on}, frame {v0, v1} (buffers handed back), race {years},
//                  until {year} (run flat out to a year, then pause), state
// Worker -> page:  ready, frame, acted, race, error

const V = new URL(import.meta.url).search;
const model = await import('./model.js' + V);
const { makeWorld, installWorld, ENT_START, GATE } = await import('./world.js' + V);
const { createJsEngine } = await import('./engine-js.js' + V);
const { createWasmEngine, simdSupported } = await import('./engine-wasm.js' + V);

const SIMD = simdSupported();
const modules = {}; // compiled once, instantiated per world
async function compiled(kind) {
  if (!modules[kind]) {
    const url = new URL(kind === 'simd' ? './sim-simd.wasm' : './sim.wasm', import.meta.url);
    url.search = V;
    modules[kind] = WebAssembly.compileStreaming ? WebAssembly.compileStreaming(fetch(url)) : fetch(url).then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b));
  }
  return modules[kind];
}

let n = 0, world = null;
let engines = {};       // kind -> engine for this world
let engine = null;      // the one holding the live state
let speed = 0;          // years a second; Infinity: as fast as it goes
let plan = false;       // the Ents choose for themselves
let clockStart = 0, clockYears = 0;
let pool = [];          // [v0, v1] buffer pairs free to fill and send
let lastFrame = 0, dirty = true, lastHash = '', lastHashAt = 0;
let recent = [];        // [kind, ms] for the last years
let planned = [];       // spots the planner chose lately, for the Ents to walk to
let lastHealed = false;
let until = 0;          // pause on reaching this year (for tests), 0 for never
const log = [];         // every action with its year: enough, with the seed, to replay a world

async function engineFor(kind) {
  if (!engines[kind]) engines[kind] = kind === 'js' ? createJsEngine(model, n) : createWasmEngine(model, await compiled(kind), n, kind);
  return engines[kind];
}

async function init(msg) {
  n = msg.n;
  engines = {};
  recent = [];
  log.length = 0;
  const t0 = performance.now();
  world = makeWorld(model, n, msg.seed);
  const kind = msg.engine === 'simd' && !SIMD ? 'wasm' : msg.engine;
  engine = await engineFor(kind);
  installWorld(model, engine, world);
  pool = [0, 1].map(() => [new Uint8Array(n * n * 4), new Uint8Array(n * n * 4)]);
  const elev = new Float32Array(n * n);
  for (let i = 0; i < elev.length; i++) elev[i] = engine.f.elev[i] / 10;
  clockStart = performance.now(); clockYears = 0;
  dirty = true; lastHealed = false;
  postMessage({ type: 'ready', n, seed: msg.seed, engine: kind, simd: SIMD, elev, features: world.features, start: ENT_START, gate: GATE, buildMs: performance.now() - t0 }, [elev.buffer]);
}

function stepYear() {
  if (plan) {
    const worked = model.entsPlan(engine.f, engine.g);
    if (worked.length) planned = worked.slice(0, 3); // a few places worked, for the figures to walk to
  }
  const t0 = performance.now();
  engine.step();
  if (until && engine.g[model.G.year] >= until) { speed = 0; until = 0; }
  const ms = performance.now() - t0;
  recent.push([engine.kind, ms]);
  if (recent.length > 240) recent.splice(0, recent.length - 240);
  dirty = true;
}

function sendFrame(now) {
  if (!pool.length || !dirty) return;
  const [v0, v1] = pool.pop();
  engine.pack();
  v0.set(engine.f.view0);
  v1.set(engine.f.view1);
  if (now - lastHashAt > 400) { lastHash = model.stateHash(engine.f, engine.g); lastHashAt = now; }
  const s = model.summary(engine.g);
  const healed = model.healed(s);
  const events = [];
  if (healed && !lastHealed) events.push({ kind: 'healed', year: s.year });
  lastHealed = healed;
  postMessage({
    type: 'frame', v0, v1, summary: s, engine: engine.kind, hash: lastHash,
    recent: recent.slice(-120), planned: plan ? planned : [], events,
  }, [v0.buffer, v1.buffer]);
  dirty = false;
  lastFrame = now;
}

// The loop: run the years due (or as many as fit in ~14 ms when flat out),
// send a frame at most every 30 ms, and yield so messages get through.
const ch = new MessageChannel();
let scheduled = false;
const schedule = (delay = 0) => {
  if (scheduled) return;
  scheduled = true;
  if (delay) setTimeout(() => { scheduled = false; tick(); }, delay);
  else ch.port2.postMessage(0);
};
ch.port1.onmessage = () => { scheduled = false; tick(); };

function tick() {
  if (!engine) return;
  const now = performance.now();
  if (speed === Infinity) {
    const stop = now + 14;
    do stepYear(); while (speed === Infinity && performance.now() < stop);
  } else if (speed > 0) {
    const due = Math.floor(((now - clockStart) * speed) / 1000) - clockYears;
    const run = Math.min(due, Math.max(1, Math.ceil(speed / 30)));
    for (let i = 0; i < run; i++) { stepYear(); clockYears++; }
    if (due > run + speed) { clockStart = now; clockYears = 0; } // fell behind: don't try to catch up
  }
  if (now - lastFrame > 30) sendFrame(performance.now());
  if (speed === Infinity) schedule();
  else schedule(speed > 0 || dirty ? 8 : 50);
}

async function race(years) {
  // A fresh copy of the live state in each engine, years run turn about, timed.
  const kinds = SIMD ? ['js', 'wasm', 'simd'] : ['js', 'wasm'];
  const racers = [];
  for (const k of kinds) {
    const e = k === 'js' ? createJsEngine(model, n) : createWasmEngine(model, await compiled(k), n, k);
    model.copyState(engine, e);
    racers.push(e);
  }
  for (const e of racers) e.step(); // warm up
  for (const e of racers) model.copyState(engine, e);
  const times = racers.map(() => []);
  for (let y = 0; y < years; y++) {
    for (let j = 0; j < racers.length; j++) {
      const k = (j + y) % racers.length, t0 = performance.now();
      racers[k].step();
      times[k].push(performance.now() - t0);
    }
  }
  const results = racers.map((e, k) => {
    const ms = times[k].slice().sort((a, b) => a - b);
    return { kind: e.kind, mean: ms.reduce((a, b) => a + b, 0) / ms.length, worst: ms[ms.length - 1], hash: model.stateHash(e.f, e.g) };
  });
  postMessage({ type: 'race', years, n, results, same: results.every((r) => r.hash === results[0].hash) });
}

onmessage = async (ev) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'init': await init(msg); break;
      case 'speed':
        speed = msg.yps; clockStart = performance.now(); clockYears = 0;
        break;
      case 'plan': plan = msg.on; break;
      case 'until': until = msg.year; speed = Infinity; break; // run flat out to a year, then pause
      case 'engine': {
        const kind = msg.kind === 'simd' && !SIMD ? 'wasm' : msg.kind;
        const next = await engineFor(kind);
        if (next !== engine) { model.copyState(engine, next); engine = next; }
        dirty = true; lastHashAt = 0;
        break;
      }
      case 'act': {
        const a = msg.act, f = engine.f, g = engine.g;
        let done = 0;
        if (a.kind === 'sow') done = model.sow(f, g, a.x, a.y, a.sp);
        else if (a.kind === 'cleanse') done = model.cleanse(f, g, a.x, a.y);
        else if (a.kind === 'channel') done = model.channel(f, g, a.x0, a.y0, a.x1, a.y1);
        if (done) log.push({ year: g[model.G.year], ...a });
        postMessage({ type: 'acted', act: a, done, labour: g[model.G.labour] });
        dirty = true; lastHashAt = 0;
        break;
      }
      case 'frame': if (msg.v0.length === n * n * 4) pool.push([msg.v0, msg.v1]); break; // a pair from an older world is dropped
      case 'race': await race(msg.years); break;
      case 'state': // for tests and the console: the summary and hash now
        postMessage({ type: 'state', summary: model.summary(engine.g), hash: model.stateHash(engine.f, engine.g), log });
        break;
    }
  } catch (e) {
    postMessage({ type: 'error', message: String(e && e.stack || e) });
  }
  schedule();
};
postMessage({ type: 'loaded', simd: SIMD });
