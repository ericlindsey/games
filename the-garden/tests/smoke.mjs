// The game in headless Chromium (software WebGL): it loads, she can pull a
// weed, dig a wild plant, plant it in the garden, clear the pool, receive a
// gift, and the save survives a reload; then it loads on a phone. Fails on any
// console error or failed request.
//
//   node tests/smoke.mjs [dir-for-screenshots]
//
// Slow: software rendering draws a frame in a second or more, so game time
// crawls. It drives the game through window.garden rather than by waiting.

import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from '../tools/shoot.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
if (out) await mkdir(out, { recursive: true });
const srv = await serve();
const base = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
const T0 = Date.now();
const stamp = () => { const s = Math.round((Date.now() - T0) / 1000); return `[${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}]`; };
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${stamp()} ${what}`); if (!ok) failed++; };

async function open(ctxOpts, query) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.setDefaultTimeout(300000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => errors.push('request failed: ' + r.url()));
  await page.goto(base + '?' + query);
  await page.waitForFunction(() => window.garden?.ready, null, { timeout: 300000 });
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (out) await page.screenshot({ path: join(out, name + '.png') }); };
/** Wait (in game frames) until fn() in the page is truthy. */
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 300000, polling: 500 });

// ---- desktop
{
  const { ctx, page, errors } = await open({ viewport: { width: 1280, height: 800 } }, 'autostart&fresh&quality=low');
  check(true, 'loads: ' + JSON.stringify(await page.evaluate(() => garden.times)));
  await shot(page, 'start');

  // pull a weed: go to the nearest nettle or grass and pull until it is gone
  const w = await page.evaluate(() => {
    const st = garden.state(), g = garden.layers.find((l) => l.name === 'garden');
    const it = [...g.cells.values()].flatMap((c) => c.items).find((i) => i.weed && (i.id === 'nettle' || i.id === 'rankGrass'));
    garden.teleport(it.x + 0.9, it.z, -Math.PI / 2);
    return { id: it.id, i: it.weed.i };
  });
  const t1 = await page.evaluate(() => garden.target());
  check(t1 && t1.kind === 'weed', 'a weed in reach: ' + JSON.stringify(t1));
  await page.evaluate(() => garden.act(0));
  await until(page, (i) => garden.state().weeds[i] >= 1, w.i);
  check(true, 'pulled the ' + w.id);

  // dig up a wild herb in the meadow south of the garden
  const h = await page.evaluate(() => {
    const herbs = garden.layers.find((l) => l.name === 'herbs');
    const near = herbs.near_(4, 30, 25).find((i) => ['primerole', 'daisy', 'poppy', 'crownAnemone', 'violet', 'marjoram', 'blueSage', 'thyme', 'asphodel'].includes(i.id));
    garden.teleport(near.x + 0.7, near.z, -Math.PI / 2);
    return { id: near.id, i: near.i };
  });
  const t2 = await page.evaluate(() => garden.target());
  check(t2 && t2.kind === 'wild', 'a wild plant in reach: ' + JSON.stringify(t2));
  await page.evaluate(() => garden.act(0));
  await until(page, (id) => garden.state().basket.some((i) => i.id === id), h.id);
  const b = await page.evaluate((id) => garden.state().basket.find((i) => i.id === id), h.id);
  check(b.what === 'plant' || b.what === 'seed', 'in the basket: ' + JSON.stringify(b));
  check(await page.evaluate((i) => garden.state().wild[i] != null, h.i), 'the wild plant is marked taken');
  await shot(page, 'gathered');

  // plant it in a clear bed in the garden
  const spot = await page.evaluate((n) => {
    const b = garden.state().basket.find((i) => i.n === n);
    for (let x = -14; x < -6; x += 0.5) for (let z = -4; z < 4; z += 0.5) {
      if (!garden.canPlant(b.id, x, z) && garden.player.free(x - 0.85, z)) {
        garden.teleport(x - 0.85, z, Math.PI / 2);
        garden.hand(n);
        garden.plant(x, z);
        return [x, z];
      }
    }
    return null;
  }, b.n);
  check(!!spot, 'found a place to plant: ' + JSON.stringify(spot));
  await until(page, () => garden.state().plants.length > 4);
  check(true, 'planted: ' + JSON.stringify(await page.evaluate(() => garden.state().plants.at(-1))));
  // it grows
  await page.evaluate(() => garden.advance(5000));
  const g = await page.evaluate(() => { const st = garden.state(), p = st.plants.at(-1); return garden.G.growthOf(st, p); });
  check(g === 1, 'it grows to full: ' + g);

  // clear the pool and receive the water lily (and the first gift by worth)
  await page.evaluate(() => { const st = garden.state(); st.pool = garden.G.POOL_PULLS - 1; garden.teleport(0.4, 3.3, Math.PI); });
  const t3 = await page.evaluate(() => garden.target());
  check(t3 && t3.kind === 'pool', 'the pool in reach: ' + JSON.stringify(t3));
  await page.evaluate(() => garden.act(0));
  await until(page, () => garden.G.poolClear(garden.state()) >= 1);
  await until(page, () => document.getElementById('letter').style.display === 'flex');
  check(true, 'a gift came with a letter: ' + await page.evaluate(() => garden.state().gifts.join(',')));
  await shot(page, 'letter');
  await page.click('#letter [data-close]');
  check(await page.evaluate(() => document.getElementById('letter').style.display !== 'flex'), 'the letter closes');

  // the herbal opens
  await page.click('[data-panel="herbal"]');
  // it lists what she knows (a row each) and sums up the rest
  const hb = await page.evaluate(() => ({ open: document.getElementById('herbal').style.display === 'flex', rows: document.querySelectorAll('#herbal .hb').length, known: Object.keys(garden.state().herbal).length, rest: /more to find/.test(document.getElementById('herbal').textContent) }));
  check(hb.open && hb.rows > 0 && hb.rows === hb.known && hb.rest, 'the herbal lists the plants she knows: ' + JSON.stringify(hb));
  await shot(page, 'herbal');
  await page.click('#herbal [data-close]');

  // walking by keys moves her
  const p0 = await page.evaluate(() => { garden.teleport(13.5, 1.5, -Math.PI / 2); return [garden.player.pos.x, garden.player.pos.z]; });
  await page.keyboard.down('KeyW');
  await until(page, (p) => Math.hypot(garden.player.pos.x - p[0], garden.player.pos.z - p[1]) > 0.5, p0);
  await page.keyboard.up('KeyW');
  check(true, 'walks with W');
  await shot(page, 'walking');

  // the save survives a reload
  const before = await page.evaluate(() => { const st = garden.state(); window.dispatchEvent(new Event('pagehide')); return { plants: st.plants.length, gifts: st.gifts.length }; });
  await page.goto(base + '?autostart&quality=low');
  await page.waitForFunction(() => window.garden?.ready, null, { timeout: 300000 });
  const after = await page.evaluate(() => { const st = garden.state(); return { plants: st.plants.length, gifts: st.gifts.length }; });
  check(after.plants === before.plants && after.gifts === before.gifts, `the save survives a reload: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  check(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''));
  await ctx.close();
}

// ---- a phone
{
  const { ctx, page, errors } = await open({ ...devices['iPhone 13'] }, 'autostart&fresh');
  check(await page.evaluate(() => document.body.classList.contains('touch') && garden.quality === 'low'), 'a phone: touch controls, low quality');
  await shot(page, 'phone');
  check(errors.length === 0, 'no console errors on a phone' + (errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''));
  await ctx.close();
}

await browser.close();
srv.close();
console.log(failed ? `${failed} FAILED ${stamp()}` : `all passed ${stamp()}`);
process.exit(failed ? 1 : 0);
