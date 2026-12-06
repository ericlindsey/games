// The HUD and panels: HTML over the canvas. The prompt for what is in reach
// (and its buttons, for touch), the basket at the lower right, notices, the
// letter that comes with a gift, the herbal, and the menu.

import { SPECIES } from '../data/species.js';
import { GIFT } from '../data/gifts.js';
import { stageName } from '../systems/growth.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** A small swatch for a species: its flower colour, else its leaf. */
export function swatch(id) {
  const p = SPECIES[id]?.p ?? {};
  const c = p.flower ?? p.bloom2 ?? p.leaf ?? p.needle ?? 0x6a8a4a;
  return '#' + (typeof c === 'number' ? c : 0x6a8a4a).toString(16).padStart(6, '0');
}

export class Hud {
  constructor() {
    this.prompt = $('prompt'); this.basketEl = $('basket'); this.notices = $('notices');
    this.basketList = $('basket-list'); this.basketBtn = $('basket-btn');
    this.basketBtn.addEventListener('click', (e) => { e.stopPropagation(); this.showBasketList(); });
    this.onAct = () => {}; this.onPick = () => {}; this.onPanel = () => {};
    $('act1').addEventListener('click', () => this.onAct(0));
    $('act2').addEventListener('click', () => this.onAct(1));
    for (const b of document.querySelectorAll('[data-panel]')) b.addEventListener('click', () => this.onPanel(b.dataset.panel));
    for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => (this.onClose ? this.onClose() : this.close()));
    this.openPanel = null;
  }

  /** What is in reach: [{ label, key }] (up to two), or a hint. */
  setPrompt(acts, hint = '') {
    const key = JSON.stringify([acts.map((a) => a.label), hint]);
    if (key === this.lastPrompt) return;
    this.lastPrompt = key;
    this.prompt.style.display = acts.length || hint ? 'flex' : 'none';
    $('act1').style.display = acts[0] ? 'inline-block' : 'none';
    $('act2').style.display = acts[1] ? 'inline-block' : 'none';
    if (acts[0]) $('act1').innerHTML = `<kbd>E</kbd> ${esc(acts[0].label)}`;
    if (acts[1]) $('act2').innerHTML = `<kbd>F</kbd> ${esc(acts[1].label)}`;
    $('hint').textContent = hint;
  }

  /**
   * The basket: a button showing what is in hand (or how much is in the basket),
   * which opens a short scrolling list to choose from; choosing closes it.
   */
  setBasket(basket, inHand) {
    const key = JSON.stringify([basket.map((b) => b.n), inHand]);
    if (key === this.lastBasket) return;
    this.lastBasket = key;
    this.basketList.innerHTML = '';
    const held = basket.find((x) => x.n === inHand);
    // group seeds of a kind into one line
    const seen = new Map();
    for (const b of basket) {
      const k = b.what === 'seed' ? 'seed:' + b.id : 'n:' + b.n;
      if (seen.has(k)) { seen.get(k).count++; continue; }
      seen.set(k, { b, count: 1 });
    }
    const label = (b, count) => `<span class="sw" style="background:${swatch(b.id)}"></span><span class="what">${esc(SPECIES[b.id].name)}${b.what === 'seed' ? ` <i>seed${count > 1 ? ' ×' + count : ''}</i>` : ''}</span>`;
    if (held) {
      const el = document.createElement('button');
      el.className = 'chip away'; el.textContent = 'Put it back in the basket';
      el.addEventListener('click', (e) => { e.stopPropagation(); this.onPick(inHand); this.showBasketList(false); });
      this.basketList.appendChild(el);
    }
    for (const { b, count } of seen.values()) {
      const el = document.createElement('button');
      const isHeld = held && (held.n === b.n || (b.what === 'seed' && held.what === 'seed' && held.id === b.id));
      el.className = 'chip' + (isHeld ? ' hand' : '');
      el.innerHTML = label(b, count);
      el.addEventListener('click', (e) => { e.stopPropagation(); if (!isHeld) this.onPick(b.n); this.showBasketList(false); });
      this.basketList.appendChild(el);
    }
    const seeds = basket.filter((b) => b.what === 'seed').length, plants = basket.length - seeds;
    const count = [plants && `${plants} plant${plants > 1 ? 's' : ''}`, seeds && `${seeds} seed`].filter(Boolean).join(', ');
    if (held) {
      const n = held.what === 'seed' ? basket.filter((x) => x.what === 'seed' && x.id === held.id).length : 1;
      this.basketBtn.innerHTML = `${label(held, n)}<span class="count">in hand</span>`;
    } else this.basketBtn.innerHTML = `<span class="what">Basket</span><span class="count">${esc(count)}</span>`;
    this.basketBtn.classList.toggle('hand', !!held);
    this.basketEl.style.display = basket.length ? 'flex' : 'none';
    if (!basket.length) this.showBasketList(false);
  }

  /** Open or close the basket's list (toggle without an argument). */
  showBasketList(open = !this.basketEl.classList.contains('open')) {
    this.basketEl.classList.toggle('open', open);
    if (open) this.basketList.querySelector('.hand')?.scrollIntoView({ block: 'nearest' });
  }

  toast(text, small = '', kind = '') {
    const el = document.createElement('div');
    el.className = 'notice ' + kind;
    el.innerHTML = `<b>${esc(text)}</b>${small ? `<span>${esc(small)}</span>` : ''}`;
    this.notices.appendChild(el);
    while (this.notices.children.length > 5) this.notices.firstChild.remove();
    setTimeout(() => el.classList.add('fade'), 4200);
    setTimeout(() => el.remove(), 5200);
  }

  open(id) {
    this.close();
    $(id).style.display = 'flex';
    this.openPanel = id;
  }
  close() {
    if (this.openPanel) $(this.openPanel).style.display = 'none';
    this.openPanel = null;
  }

  showLetter(giftId, then) {
    const g = GIFT[giftId], sp = SPECIES[giftId];
    $('letter-body').innerHTML = `<p>${esc(g.letter)}</p><p class="from">— ${esc(g.from)}</p><p class="gift"><span class="sw" style="background:${swatch(giftId)}"></span>With it: <b>${esc(sp.name)}</b>, put in your basket.</p>`;
    this.open('letter');
    this.afterLetter = then;
  }

  /** The herbal: every species she has met, what she has done with it, its note. */
  showHerbal(state, plantsNow) {
    const rows = [];
    const order = ['flower', 'herb', 'fern', 'shrub', 'tree'];
    const ids = Object.keys(SPECIES).filter((id) => SPECIES[id].kind !== 'weed' || state.herbal[id]);
    ids.sort((a, b) => order.indexOf(SPECIES[a].kind) - order.indexOf(SPECIES[b].kind) || SPECIES[a].name.localeCompare(SPECIES[b].name));
    let known = 0, total = 0, gifts = 0, unfound = 0;
    for (const id of ids) {
      const sp = SPECIES[id], h = state.herbal[id];
      if (sp.kind === 'weed') continue;
      total++;
      if (!h) { if (sp.gift) gifts++; else unfound++; continue; }
      known++;
      const marks = [h.gathered && 'gathered', h.planted && 'planted', h.flowered && (sp.kind === 'tree' || sp.kind === 'fern' ? 'grown' : 'flowered')].filter(Boolean).join(' · ');
      const mine = plantsNow.filter((p) => p.id === id);
      const grow = mine.length ? ` — ${mine.length} in the garden, ${stageName(Math.max(...mine.map((p) => p.g)))}` : '';
      rows.push(`<div class="hb"><span class="sw" style="background:${swatch(id)}"></span><b>${esc(sp.name)}</b> <i>${esc(marks)}${esc(grow)}</i><p>${esc(sp.note ?? '')}</p></div>`);
    }
    const rest = [unfound && `${unfound} more to find in the country round about`, gifts && `${gifts} that do not grow here, which may yet come as gifts`].filter(Boolean).join('; ');
    $('herbal-body').innerHTML = `<p class="count">${known} of ${total} known</p>` + rows.join('') + (rest ? `<p class="count" style="margin-top:12px">${rest}.</p>` : '');
    this.open('herbal');
  }
}
