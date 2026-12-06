// Screenshots for checking how things look, and a console-error check.
//
//   node tools/shoot.mjs [--out dir] [--size 1280x800] [--wait ms] [--device "iPhone 13"] query [query...]
//
// Each query is a page query string (e.g. "gallery=thyme" or "autostart&view=pool").
// An optional eval follows a "|": "gallery=trees|gallery.look(0,20,90,0,10,0)".
// Serves this folder, opens each in headless Chromium (software WebGL), waits for
// window.ready (or the gallery), runs the eval, waits, saves a PNG named from the
// query, and exits non-zero if the page logged an error.

import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

export function serve(root = ROOT) {
  return new Promise((ok) => {
    const srv = createServer(async (req, res) => {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path.endsWith('/')) path += 'index.html';
      try {
        const body = await readFile(join(root, path));
        res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
        res.end(body);
      } catch { res.writeHead(404); res.end(); }
    }).listen(0, () => ok(srv));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2), opt = {}, queries = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i];
    else queries.push(argv[i]);
  }
  const out = resolve(opt.out ?? '/tmp/claude-0/s/591413074516/scratchpad/shots');
  await mkdir(out, { recursive: true });
  const [w, h] = (opt.size ?? '1280x800').split('x').map(Number);
  const srv = await serve();
  const port = srv.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  let failed = false;
  for (const q of queries) {
    const [query, code] = q.split('|');
    const ctx = await browser.newContext(opt.device ? { ...devices[opt.device] } : { viewport: { width: w, height: h }, deviceScaleFactor: Number(opt.scale ?? 1) });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) errors.push(m.type() + ': ' + m.text()); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    const t0 = Date.now();
    await page.goto(`http://localhost:${port}/?${query}`);
    await page.waitForFunction(() => window.gallery?.ready || window.garden?.ready, null, { timeout: 240000 }).catch((e) => errors.push('not ready: ' + e.message));
    if (code) await page.evaluate(code).catch((e) => errors.push('eval: ' + e.message));
    await page.waitForTimeout(Number(opt.wait ?? 1500));
    const name = (query + (code ? '_' + code : '')).replace(/[^a-z0-9=,._-]+/gi, '_').slice(0, 90);
    await page.screenshot({ path: join(out, name + '.png') });
    const info = await page.evaluate(() => ({ tris: window.gallery?.tris ?? window.garden?.info?.() })).catch(() => ({}));
    console.log(`${name}.png  ${((Date.now() - t0) / 1000).toFixed(1)}s  ${JSON.stringify(info)}`);
    for (const e of errors) { console.log('  ' + e); if (e.startsWith('pageerror') || e.startsWith('error')) failed = true; }
    await ctx.close();
  }
  await browser.close();
  srv.close();
  process.exit(failed ? 1 : 0);
}
