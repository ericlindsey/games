// The HUD: year and goals, the WebAssembly lab (engine switch, live speed
// chart, fingerprint, race), the bottom bar (time, tools, layers, the Ents'
// labour, species to plant), the cell readout and the messages.

import { SPECIES, NSPECIES, GOAL, CELL } from '../sim/model.js';

const $ = (id) => document.getElementById(id);
const KIND_NAME = { js: 'JavaScript', wasm: 'Wasm', simd: 'Wasm SIMD' };
const KIND_COL = { js: '#e0b341', wasm: '#6fa8dc', simd: '#9be07a' };
const pct = (v) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
const hex = (c) => '#' + c.map((x) => Math.round(Math.min(1, x * 1.25) * 255).toString(16).padStart(2, '0')).join('');

export function weatherWord(rain) {
  if (rain < 90) return 'a year of drought';
  if (rain < 110) return 'a dry year';
  if (rain > 195) return 'a wet year';
  return 'a fair year';
}

export class UI {
  constructor(h) {
    this.h = h;
    this.sp = 1;
    // goals
    $('goals').innerHTML = [
      ['living', 'Living ground', `${pct(GOAL.living)} to heal`],
      ['wood', 'Woodland', `${pct(GOAL.wood)} to heal`],
      ['poison', 'Poison', `${GOAL.blight} or less to heal`],
    ].map(([k, label, tip]) => `<span title="${tip}" id="g-${k}-l">${label}</span><div class="bar ${k}" title="${tip}"><i id="g-${k}"></i><s id="g-${k}-mark"></s></div><span class="v" id="g-${k}-v"></span>`).join('');
    $('g-living-mark').style.left = pct(GOAL.living);
    $('g-wood-mark').style.left = pct(GOAL.wood);
    $('g-poison-mark').style.left = `${(GOAL.blight / 255) * 100}%`;

    // buttons
    for (const b of document.querySelectorAll('#time button')) b.onclick = () => h.onSpeed(Number(b.dataset.yps));
    for (const b of document.querySelectorAll('#tools button')) b.onclick = () => h.onTool(b.dataset.tool);
    for (const b of document.querySelectorAll('#layers button')) b.onclick = () => h.onMode(Number(b.dataset.mode));
    for (const b of document.querySelectorAll('#engines button')) b.onclick = () => h.onEngine(b.dataset.k);
    $('auto').onchange = () => h.onAuto($('auto').checked);
    $('race').onclick = () => h.onRace();
    $('size').onchange = () => h.onSize(Number($('size').value));
    $('lab-close').onclick = () => this.lab(false);
    $('lab-open').onclick = () => this.lab($('lab').classList.contains('hidden'));

    // species chips
    $('species').innerHTML = SPECIES.slice(1).map((s, i) => `<button data-sp="${i + 1}" title="${s.note}"><i style="background:${hex(s.colour)}"></i>${s.name} <small id="seeds-${i + 1}"></small></button>`).join('') + '<div class="note" id="sp-note"></div>';
    for (const b of document.querySelectorAll('#species button')) b.onclick = () => h.onSpecies(Number(b.dataset.sp));
  }

  lab(open) {
    $('lab').classList.toggle('hidden', !open);
    document.body.classList.toggle('lab-hidden', !open);
  }

  setSimd(ok) {
    const b = document.querySelector('#engines button[data-k="simd"]');
    b.disabled = !ok;
    if (!ok) b.title = 'This browser has no WebAssembly SIMD';
  }

  setSize(n) { $('size').value = String(n); }

  setSpeed(yps) {
    for (const b of document.querySelectorAll('#time button')) b.classList.toggle('on', Number(b.dataset.yps) === yps);
  }

  setTool(tool) {
    for (const b of document.querySelectorAll('#tools button')) b.classList.toggle('on', b.dataset.tool === tool);
    $('species').classList.toggle('on', tool === 'sow');
  }

  setSpecies(sp) {
    this.sp = sp;
    for (const b of document.querySelectorAll('#species button')) b.classList.toggle('on', Number(b.dataset.sp) === sp);
    const s = SPECIES[sp];
    $('sp-note').textContent = `${s.name}: ${s.note} Green ground will take it.`;
  }

  setMode(m) { for (const b of document.querySelectorAll('#layers button')) b.classList.toggle('on', Number(b.dataset.mode) === m); }
  setAuto(on) { $('auto').checked = on; }

  setEngine(kind) {
    for (const b of document.querySelectorAll('#engines button')) b.classList.toggle('on', b.dataset.k === kind);
  }

  /** Everything that follows the simulation, each frame it sends. */
  update(s, engine, hash, recent, yps) {
    $('year').textContent = `Year ${s.year}`;
    $('weather').textContent = s.year ? weatherWord(s.rain) : 'the war is over';
    const set = (k, v, met, text) => {
      $(`g-${k}`).style.width = `${Math.min(100, v * 100)}%`;
      $(`g-${k}-v`).textContent = text;
      $(`g-${k}-v`).classList.toggle('met', met);
    };
    set('living', s.living, s.living >= GOAL.living, pct(s.living));
    set('wood', s.wood, s.wood >= GOAL.wood, pct(s.wood));
    set('poison', s.blight / 255, s.blight <= GOAL.blight, s.blight.toFixed(0));
    $('labour').textContent = `Ent-days ${s.labour}`;
    for (let sp = 1; sp < NSPECIES; sp++) $(`seeds-${sp}`).textContent = s.seeds[sp] >= 99999 ? 'plenty' : s.seeds[sp].toLocaleString();

    this.setEngine(engine);
    $('hash').textContent = hash || '–';
    const mine = recent.filter((r) => r[0] === engine).slice(-30);
    if (mine.length) {
      const ms = mine.reduce((a, r) => a + r[1], 0) / mine.length;
      $('ms').textContent = ms < 10 ? ms.toFixed(2) : ms.toFixed(1);
    }
    $('yps').textContent = yps > 0 ? `${yps < 10 ? yps.toFixed(1) : Math.round(yps)} years/s` : 'paused';
    this.spark(recent);
  }

  spark(recent) {
    const cv = $('spark'), g = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    if (!recent.length) return;
    const max = Math.max(1, ...recent.map((r) => r[1])) * 1.15;
    const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((v) => v >= max) || max;
    const bw = W / 120;
    recent.forEach(([k, ms], i) => {
      const h = (ms / nice) * (H - 18);
      g.fillStyle = KIND_COL[k];
      g.fillRect(W - (recent.length - i) * bw, H - h, Math.max(1, bw - 1), h);
    });
    g.fillStyle = 'rgba(239,230,204,0.6)';
    g.font = '20px Georgia, serif';
    g.fillText(`${nice} ms`, 6, 20);
    g.fillText('each bar: one year', W - 190, 20);
  }

  racing(on) {
    $('race').disabled = on;
    $('race').textContent = on ? 'Racing…' : 'Race the engines from here';
  }

  race(r) {
    const slow = Math.max(...r.results.map((x) => x.mean));
    const js = r.results.find((x) => x.kind === 'js');
    $('raceout').innerHTML = r.results.map((x) => `<div class="r"><span>${KIND_NAME[x.kind]}</span><i style="width:${(x.mean / slow) * 100}%;background:${KIND_COL[x.kind]}"></i><span>${x.mean.toFixed(x.mean < 10 ? 2 : 1)} ms</span></div>`).join('')
      + `<div class="verdict">${r.years} years each on ${(r.n * CELL / 1000).toFixed(0)} km. `
      + r.results.filter((x) => x.kind !== 'js').map((x) => `${KIND_NAME[x.kind]} ${(js.mean / x.mean).toFixed(1)}× as fast`).join(', ') + '. '
      + (r.same ? `<b>Every engine ended on the same world</b> (${r.results[0].hash}).` : `<b class="bad">The engines disagree!</b> ${r.results.map((x) => x.hash).join(' / ')}`)
      + '</div>';
  }

  info(html) {
    $('info').innerHTML = html || '';
    $('info').classList.toggle('on', !!html);
  }

  toast(text, secs = 5) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('on'), secs * 1000);
  }
}
