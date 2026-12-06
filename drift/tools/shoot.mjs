// Screenshots of the game for checking visual changes, and a console-error check.
//
//   node tools/shoot.mjs [--out dir] [--only name,name] [--wait ms]
//
// Serves this folder, opens each view below in headless Chromium (software
// WebGL), runs its `eval` (window.drift is the console handle), waits, saves
// <name>.png, and exits non-zero if the page logged an error or a shader
// failed to compile. Shots go to --out (default: the system temp dir, drift-shots/).

import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const DEMO = 'drift.start(); drift.demo(3)';
export const VIEWS = [
  { name: 'start', hash: '', eval: '' },
  { name: 'default', hash: '', eval: DEMO + '; drift.input.setThrottle(0.4)' },
  // drifting sideways fast with no drag: dust streaks, the velocity marker off to the side
  { name: 'newtonian', hash: '#drag=0&sideDrag=0&turnLag=0.25', eval: "drift.start(); drift.freeze(); drift.game.player.vel.set(90, 20, -60)", wait: 1500 },
  { name: 'firing', hash: '', eval: DEMO + '; drift.game.drones[1].pos.x += 40; drift.hold(); drift.step(26, { fire: true, yaw: 0.3 })', wait: 800 },
  { name: 'drone-close', hash: '', eval: DEMO + "; { const d = drift.game.drones[0]; d.pos.set(-6, -2, -24); d.mesh.position.copy(d.pos); d.mesh.rotation.set(0.3, 2.2, 0.2); }" },
  { name: 'explosion', hash: '', eval: DEMO + '; setTimeout(() => drift.game.killDrone(drift.game.drones[0], true), 1200)', wait: 1500 },
  { name: 'panel', hash: '', eval: 'drift.start(); drift.setPanel(true)' },
  // the stationary targets, a healing ring and the open gate
  { name: 'relay', hash: '', eval: "drift.start(); drift.freeze(); { const t = drift.game.level.targets[0]; drift.view([t.pos.x + 50, t.pos.y + 25, t.pos.z + 90], t.pos.toArray()); }" },
  { name: 'depot', hash: '', eval: "drift.start(); drift.sector(2); drift.freeze(); { const t = drift.game.level.targets[0]; drift.view([t.pos.x - 120, t.pos.y + 40, t.pos.z + 170], t.pos.toArray()); }" },
  { name: 'ring', hash: '', eval: "drift.start(); drift.freeze(); { const r = drift.game.level.rings[0]; drift.view([r.pos.x + 25, r.pos.y + 8, r.pos.z + 70], r.pos.toArray()); drift.game.player.shields = 40; }" },
  { name: 'gate-open', hash: '', eval: "drift.start(); drift.freeze(); drift.game.clearDrones(); for (const t of drift.game.level.targets) drift.game.destroyTarget(t); drift.game.cleared = true; drift.game.level.setGateOpen(true); drift.view([30, 15, -260], [0, 0, 0])", wait: 3500 },
  // sector 4 from above and behind the gate: the rings spread out, markers sized by distance
  { name: 'overview', hash: '', eval: "drift.start(); drift.sector(4); drift.freeze(); drift.game.player.shields = 40; drift.view([0, 700, 300], [0, 0, -1100])", wait: 1500 },
  // off-screen drones near and far: edge arrows sized by distance
  { name: 'arrows', hash: '', eval: DEMO + "; { const g = drift.game, P = g.player.pos; [[120, 0, 40], [-1600, 200, 300], [500, -500, 200]].forEach(([x, y, z], i) => { const d = g.drones[i]; d.pos.set(P.x + x, P.y + y, P.z + z); d.mesh.position.copy(d.pos); }); }" },
  // velocity, ring and gate all off screen: their edge arrows must read apart
  { name: 'edge-kinds', hash: '#drag=0&sideDrag=0&turnLag=0.25', eval: "drift.start(); drift.freeze(); drift.game.clearDrones(); for (const t of drift.game.level.targets) drift.game.destroyTarget(t); drift.game.cleared = true; drift.game.level.setGateOpen(true); drift.view([0, 0, -700], [400, 300, -900]); drift.game.player.shields = 30; drift.game.player.vel.set(-60, -10, 40)", wait: 1500 },
  // sector start, full shields, looking sideways: faint ring arrows, the grey (shut) gate arrow, sleeping guards' arrows
  { name: 'edge-start', hash: '', eval: "drift.start(); drift.freeze(); drift.view([0, 0, -70], [600, 0, -40])", wait: 1500 },
  { name: 'phone-portrait', device: 'iPhone 13', hash: '', eval: DEMO },
  // the long sector-clear message must wrap, not run off a narrow screen
  { name: 'phone-clear', device: 'iPhone 13', hash: '', eval: "drift.start(); drift.freeze(); drift.game.say('Sector clear: fly back out through the gate', 4); drift.hold()" },
  { name: 'phone-landscape', device: 'iPhone 13 landscape', hash: '', eval: DEMO },
  { name: 'phone-start', device: 'iPhone 13', hash: '', eval: '' },
  { name: 'phone-panel', device: 'iPhone 13', hash: '', eval: 'drift.start(); drift.setPanel(true)' },
];

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
const out = resolve(args.out ?? join(tmpdir(), 'drift-shots'));
const wait = Number(args.wait ?? 2000);
let views = VIEWS;
if (args.only) { const only = new Set(String(args.only).split(',')); views = views.filter((v) => only.has(v.name)); }
await mkdir(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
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
    const opts = v.device ? { ...devices[v.device], deviceScaleFactor: 1 } : { viewport: { width: 1200, height: 750 } };
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' || /error|warning/i.test(m.text()) && /shader|webgl|program/i.test(m.text())) errors.push(`${v.name}: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`${v.name}: ${e.message}`));
    await page.goto(base + 'index.html' + v.hash);
    await page.waitForFunction(() => window.drift, null, { timeout: 120000 });
    if (v.eval) await page.evaluate(v.eval);
    for (const k of v.keys ?? []) await page.keyboard.down(k);
    await page.waitForTimeout(v.wait ?? wait);
    await page.screenshot({ path: join(out, `${v.name}.png`), timeout: 120000 });
    for (const k of v.keys ?? []) await page.keyboard.up(k);
    const ms = await page.evaluate(() => window.drift.frameMs.toFixed(0));
    console.log(`${v.name}.png  (frame ${ms} ms in software WebGL)`);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`shots in ${out}`);
if (errors.length) { console.error('ERRORS:\n' + errors.join('\n')); process.exit(1); }
