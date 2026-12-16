// The game in headless Chromium: it loads, the Ents plant, dig and break slag,
// years pass, the engine can be switched mid-run without the world changing,
// the race finds every engine on the same world, and nothing logs an error.
//
//   node tests/smoke.mjs
//
// Software WebGL draws slowly; this proves the game works, not how fast.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    const body = await readFile(join(ROOT, p.endsWith('/') ? p + 'index.html' : p));
    res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const step = (s) => console.log('  ' + s);
try {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html?autostart&size=256&hold`);
  await page.waitForFunction(() => window.dag && dag.world && dag.frames > 0, null, { timeout: 120000 });
  const state = () => page.evaluate(() => dag.state());
  const until = async (y) => { await page.evaluate((y) => dag.until(y), y); await page.waitForFunction((y) => dag.summary && dag.summary.year >= y, y, { timeout: 120000, polling: 200 }); await page.waitForTimeout(300); };
  step('loaded: ' + JSON.stringify(await page.evaluate(() => ({ quality: dag.quality, year: dag.summary.year }))));

  // plant broom where the Ents start, dig a channel from the marsh, break slag near the Gate
  const s0 = await state();
  const logged = async (k) => { // the Ents' errands are done when the worker has logged k actions
    for (let i = 0; i < 120; i++) { if ((await state()).log.length >= k) return; await page.waitForTimeout(500); }
    throw new Error(`action ${k} never happened`);
  };
  await page.evaluate(() => { dag.tool('sow'); dag.species(1); const [x, y] = dag.world.startCell; dag.tap(x + 6, y + 6); });
  await logged(1); // the Ent walks there and works
  const s1 = await state();
  assert.ok(s1.summary.plants > s0.summary.plants + 20, `planted: ${s0.summary.plants} -> ${s1.summary.plants}`);
  assert.ok(s1.summary.labour < s0.summary.labour, 'labour spent');
  step(`planted ${s1.summary.plants - s0.summary.plants} broom`);
  await page.evaluate(() => { dag.tool('channel'); dag.tap(8, 75); dag.tap(60, 110); });
  await logged(2);
  await page.evaluate(() => { dag.tool('cleanse'); dag.tap(230, 230); });
  await logged(3);
  const s2 = await state();
  assert.deepEqual(s2.log.map((a) => a.kind), ['sow', 'channel', 'cleanse'], 'every action took: ' + JSON.stringify(s2.log));
  step('dug a channel and broke slag');

  // run, switching engines; the world's fingerprint must not change at a switch
  await page.evaluate(() => dag.auto(true));
  await page.evaluate(() => dag.speed(0));
  for (const [kind, year] of [['simd', 20], ['js', 35], ['wasm', 50], ['simd', 60]]) {
    const before = await state();
    await page.evaluate((k) => dag.engine(k), kind);
    await page.waitForTimeout(400);
    const after = await state();
    assert.equal(after.hash, before.hash, `switching to ${kind} kept the world`);
    await until(year);
    step(`${kind}: to year ${year}, fingerprint ${(await state()).hash}`);
  }
  const ms = await page.evaluate(() => dag.recent.slice(-20));
  assert.ok(ms.length > 5 && ms.every((r) => r[1] > 0), 'the lab got timings');

  await page.evaluate(() => dag.race());
  await page.waitForFunction(() => dag.lastRace, null, { timeout: 120000 });
  const race = await page.evaluate(() => dag.lastRace);
  assert.ok(race.same, 'the race ended on the same world: ' + JSON.stringify(race.results));
  step('race: ' + race.results.map((r) => `${r.kind} ${r.mean.toFixed(2)} ms`).join(', ') + ', same world');

  // a new land at another size
  await page.evaluate(() => dag.start(512));
  await page.waitForFunction(() => dag.world && dag.world.n === 512 && dag.summary && dag.summary.year === 0, null, { timeout: 120000 });
  await until(3);
  step('rebuilt at 2 km and ran');
} finally {
  await browser.close();
  server.close();
}
if (errors.length) { console.error('ERRORS:\n' + errors.join('\n')); process.exit(1); }
console.log('smoke: ok');
