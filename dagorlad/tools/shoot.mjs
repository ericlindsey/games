// Screenshots of the game for checking visual changes, and a console-error check.
//
//   node tools/shoot.mjs [--out dir] [--only name,name] [--wait ms]
//
// Serves this folder, opens each view in headless Chromium (software WebGL, so
// a frame takes a second or more: this proves it works, not how fast), runs its
// steps (window.dag is the console handle), saves <name>.png, and exits non-zero
// if the page or the worker logged an error or a shader failed to compile.

import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Each view: query string (`hold` keeps the Ents' own planning from starting the clock), then steps run in the page in order. A step is code
// (awaited if it returns a promise) or { wait: ms } or { years: n } (run the
// world flat out until n years have passed).
export const VIEWS = [
  { name: 'start', q: '', steps: [] },
  { name: 'year0', q: '?autostart&size=512', steps: [{ wait: 1500 }] },
  { name: 'overview', q: '?autostart&size=512', steps: [(n) => `dag.look(0, 0, ${n * 4 * 1.25}, 2.45, 0.62)`, { wait: 1200 }] },
  { name: 'plant-tool', q: '?autostart&size=512', steps: ["dag.tool('sow'); dag.species(1)", { wait: 500 }, (n) => `dag.hover(${n * 0.3}, ${n * 0.16})`, { wait: 800 }] },
  // the Ents choose for a century and a half at full speed, then a look over the plain and down into the wood
  { name: 'century', q: '?autostart&size=512&auto&hold', steps: [{ years: 150 }, 'dag.speed(0)', { wait: 600 }] },
  { name: 'century-near', q: '?autostart&size=512&auto&hold', steps: [{ years: 150 }, 'dag.speed(0)', (n) => `dag.look(${-n * 4 * 0.2}, ${-n * 4 * 0.32}, 160, 2.2, 0.42)`, { wait: 800 }] },
  { name: 'poison', q: '?autostart&size=512&auto&hold', steps: [{ years: 60 }, 'dag.speed(0); dag.mode(1)', { wait: 600 }] },
  { name: 'race', q: '?autostart&size=256&auto&hold', steps: [{ years: 40 }, 'dag.speed(0); dag.race()', 'new Promise((r) => { const t = setInterval(() => { if (dag.lastRace) { clearInterval(t); r(); } }, 200); })', { wait: 400 }] },
  { name: 'phone', device: 'iPhone 13', q: '?autostart&size=256&auto&hold', steps: [{ years: 60 }, 'dag.speed(0)', { wait: 600 }] },
  { name: 'phone-lab', device: 'iPhone 13', q: '?autostart&size=256', steps: ["document.getElementById('lab-open').click()", { wait: 600 }] },
];

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
const out = resolve(args.out ?? join(tmpdir(), 'dagorlad-shots'));
let views = VIEWS;
if (args.only) { const only = new Set(String(args.only).split(',')); views = views.filter((v) => only.has(v.name)); }
await mkdir(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
try {
  for (const v of views) {
    const opts = v.device ? { ...devices[v.device], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 780 } };
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const bad = (t) => /error|warning/i.test(t) && /shader|webgl|program|worker|uncaught/i.test(t);
    page.on('console', (m) => { if (m.type() === 'error' || bad(m.text())) errors.push(`${v.name}: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`${v.name}: ${e.message}`));
    page.on('worker', (w) => w.on('console', (m) => { if (m.type() === 'error') errors.push(`${v.name} (worker): ${m.text()}`); }));
    const t0 = Date.now();
    await page.goto(base + 'index.html' + v.q);
    if (v.q.includes('autostart')) await page.waitForFunction(() => window.dag && window.dag.world && window.dag.frames > 0, null, { timeout: 120000 });
    else await page.waitForTimeout(1500);
    const n = await page.evaluate(() => (window.dag && window.dag.world ? window.dag.world.n : 0));
    for (const s of v.steps) {
      if (s.wait) await page.waitForTimeout(s.wait);
      else if (s.years) {
        await page.evaluate((y) => dag.until(y), s.years);
        await page.waitForFunction((y) => dag.summary && dag.summary.year >= y, s.years, { timeout: 300000, polling: 250 });
      } else await page.evaluate(typeof s === 'function' ? s(n) : s);
    }
    await page.screenshot({ path: join(out, `${v.name}.png`), timeout: 120000 });
    const st = await page.evaluate(() => window.dag && window.dag.summary ? `year ${dag.summary.year}, living ${(dag.summary.living * 100).toFixed(0)}%, wood ${(dag.summary.wood * 100).toFixed(0)}%` : '');
    console.log(`${v.name}.png  ${st}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`shots in ${out}`);
if (errors.length) { console.error('ERRORS:\n' + errors.join('\n')); process.exit(1); }
