// Screenshots of the station for checking visual changes, and a console-error check.
//
//   node tools/shoot.mjs [--out dir] [--size 1200x750] [--only name,name] [--wait ms] [--views views.json]
//
// Serves this folder, opens each view below in headless Chromium (software
// WebGL), waits, saves <name>.png, and exits non-zero if the page logged an
// error or a shader failed to compile. Shots go to --out (default: the system
// temp dir, station-shots/).
//
// A view is a URL hash (the same one the page writes as you move sliders) plus
// optional `eval` run in the page (window.station is the console handle).

import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const SUNNY = "station.spin = station.spinForHighest('sun') - 0.6";
export const VIEWS = [
  { name: 'default', hash: '#warp=0', eval: SUNNY },
  { name: 'moon', hash: '#warp=0', eval: "station.spin = station.spinForHighest('moon'); station.aim('moon')" },
  { name: 'earth', hash: '#warp=0', eval: "station.spin = station.spinForHighest('earth') - 0.35; station.aim('earth'); station.params.fov = 10" },
  { name: 'outside', hash: '#view=outside&warp=0', eval: 'station.spin = 1' },
  { name: 'big-ring', hash: '#diameter=1800&width=120&deck=25&warp=0', eval: SUNNY + '; station.look(-30, 20)' },
  { name: 'small-ring', hash: '#diameter=40&width=10&deck=4&gravity=0.3&warp=0', eval: SUNNY },
  { name: 'town', hash: '#warp=0', eval: "station.goTo('town'); " + SUNNY },
  { name: 'lift', hash: '#warp=0', eval: "station.goTo('lift'); " + SUNNY },
  { name: 'ride', hash: '#warp=0', eval: "station.goTo('ride'); " + SUNNY },
  { name: 'hub', hash: '#warp=0', eval: "station.goTo('hub'); station.holdJump(); " + SUNNY },
  { name: 'hub-out', hash: '#warp=0', eval: "station.goTo('hub'); station.player.e[1] = 6; station.player.surf = { type: 'hub' }; station.look(180, 15); " + SUNNY },
  { name: 'town-outside', hash: '#view=outside&diameter=300&width=60&deck=15&warp=0', eval: "station.spin = 0; station.outside.zoom = 0.3; station.outside.yaw = 0.3; station.outside.pitch = 1.15" },
  { name: 'plaza-window', hash: '#warp=0', eval: "station.goTo('lift'); station.player.surf = { type: 'floor' }; station.player.e[2] = 40; station.look(0, 12); station.spin = station.spinForHighest('sun') - 0.6" },
  { name: 'float', hash: '#warp=0', eval: "station.goTo('float'); " + SUNNY },
  { name: 'garden', hash: '#warp=0', eval: "station.goTo('hub'); station.player.surf = { type: 'hub' }; const a = Math.PI / 12; const r = station.layout.hubR - 1.6; station.player.e = [r * Math.cos(a - 0.08), r * Math.sin(a - 0.08), 5]; station.look(20, -20); station.spin = station.spinForHighest('sun') - 0.6" },
];

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
const out = resolve(args.out ?? join(tmpdir(), 'station-shots'));
const [width, height] = String(args.size ?? '1200x750').split('x').map(Number);
const wait = Number(args.wait ?? 2500);
let views = args.views ? JSON.parse(await readFile(resolve(String(args.views)), 'utf8')) : VIEWS;
if (args.only) { const only = new Set(String(args.only).split(',')); views = views.filter((v) => only.has(v.name)); }
await mkdir(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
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
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('console', (m) => { if (m.type() === 'error' || /error|warning/i.test(m.text()) && /shader|webgl|program/i.test(m.text())) errors.push(`${v.name}: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`${v.name}: ${e.message}`));
    await page.goto(base + 'index.html' + v.hash);
    await page.waitForFunction(() => window.station, null, { timeout: 120000 });
    await page.evaluate(() => document.getElementById('panel').classList.remove('open'));   // see the view, not the sliders
    if (v.eval) await page.evaluate(v.eval);
    await page.waitForTimeout(wait);
    await page.screenshot({ path: join(out, `${v.name}.png`), timeout: 240000 });
    console.log(`${v.name}.png`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`shots in ${out}`);
if (errors.length) { console.error('ERRORS:\n' + errors.join('\n')); process.exit(1); }
