// A crude bot pilot, for checking gameplay changes without hands: it turns
// toward the HUD's current target, fires when lined up, and once the sector is
// clear flies back out through the gate. Runs in headless Chromium in
// simulated time (drift.step), so a few minutes of play take a minute or so.
//
//   node tools/bot.mjs [--hash '#drag=0&sideDrag=0'] [--seconds 180] [--die-at 100]
//
// Prints a table every 20 simulated seconds and at each jump; exits non-zero
// on a page error. --die-at kills the player at that second, to check restarts.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
const seconds = Number(args.seconds ?? 180), dieAt = Number(args['die-at'] ?? -10);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html${args.hash ?? ''}`);
  await page.waitForFunction(() => window.drift, null, { timeout: 120000 });
  const rows = await page.evaluate(([secs, dieAt]) => {
    drift.start(); drift.hold();
    const out = [];
    const g = drift.game, P = g.player;
    const log = (sec, ev) => out.push({ sec, ev, sector: g.sector, cleared: g.cleared, drones: g.drones.length,
      awake: g.drones.filter((d) => d.active).length, targets: g.level.targetsLeft, kills: g.stats.kills,
      hits: g.stats.hits, shots: g.stats.shots, deaths: g.stats.deaths, score: g.score, shields: Math.round(P.shields),
      speed: Math.round(P.vel.length()), fromGate: Math.round(P.pos.length()) });
    let sector = g.sector;
    for (let sec = 0; sec < secs; sec++) {
      for (let f = 0; f < 60; f++) {
        const intent = { tz: 0.6 };
        let goal = null;
        if (g.cleared) goal = g.level.gate.pos.clone().setZ(P.pos.z < 0 ? 40 : -40);
        else if (g.target) goal = g.target.pos;
        if (goal) {
          const rel = goal.clone().sub(P.pos).applyQuaternion(P.quat.clone().invert());
          intent.yaw = Math.max(-1, Math.min(1, rel.x / 20));
          intent.pitch = Math.max(-1, Math.min(1, rel.y / 20));
          intent.fire = !g.cleared && (g.locked || Math.hypot(rel.x, rel.y) < Math.abs(rel.z) * 0.05);
          if (!g.cleared && g.target.pos.distanceTo(P.pos) < 120) intent.tz = -0.3;
        }
        drift.step(1, intent);
        if (g.sector !== sector) { log(sec, 'jumped'); sector = g.sector; }
      }
      if (sec === dieAt) { g.damagePlayer(1000); log(sec, 'killed'); }
      if (sec % 20 === 19) log(sec + 1, '');
    }
    return out;
  }, [seconds, dieAt]);
  console.table(rows);
} finally {
  await browser.close();
  server.close();
}
if (errors.length) { console.error('ERRORS:\n' + errors.join('\n')); process.exit(1); }
