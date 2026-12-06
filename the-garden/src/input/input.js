// Keyboard, mouse and touch, all written into one input state that the game
// reads; nothing here touches the player.
//
// Desktop: WASD or arrows to walk (Shift to stroll), drag to look round, wheel
// to come closer or stand back, click the ground to walk there, click a plant to
// go to it and tend it, E to act on what is in reach, B for the basket, J for
// the herbal. Touch: a thumb-stick on the left half, drag elsewhere to look,
// pinch to zoom, tap to go or tend.

export class Input {
  constructor(surface) {
    this.surface = surface;
    this.move = { x: 0, y: 0 };     // x: right, y: forward; length <= 1
    this.lookX = 0; this.lookY = 0; this.zoom = 0;
    this.slow = false;
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.enabled = false;
    this.onAction = () => {};       // 'act' | 'basket' | 'herbal' | 'menu' | 'next' | 'prev' | 'debug'
    this.onTap = () => {};          // (clientX, clientY): a click or tap that did not drag
    this.keys = new Set();
    this.stick = null;
    this.pointers = new Map();      // id -> { x, y, x0, y0, t0, moved }
    this.pinch = 0;

    addEventListener('keydown', (e) => this.key(e, true));
    addEventListener('keyup', (e) => this.key(e, false));
    addEventListener('blur', () => { this.keys.clear(); this.stick = null; this.pointers.clear(); this.showStick(); });
    surface.addEventListener('pointerdown', (e) => this.down(e));
    addEventListener('pointermove', (e) => this.moveP(e));
    addEventListener('pointerup', (e) => this.up(e, true));
    addEventListener('pointercancel', (e) => this.up(e, false));
    surface.addEventListener('wheel', (e) => { this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    this.stickEl = document.getElementById('stick');
    this.knobEl = document.getElementById('stick-knob');
    document.body.classList.toggle('touch', this.touch);
  }

  key(e, down) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.code;
    if (down && !e.repeat) {
      if (k === 'KeyE' || k === 'Enter' || k === 'Space') this.onAction('act');
      else if (k === 'KeyB' || k === 'Tab' || k === 'KeyI') { this.onAction('basket'); e.preventDefault(); }
      else if (k === 'KeyJ' || k === 'KeyH') this.onAction('herbal');
      else if (k === 'Escape') this.onAction('menu');
      else if (k === 'KeyQ' || k === 'BracketLeft') this.onAction('prev');
      else if (k === 'KeyR' || k === 'BracketRight') this.onAction('next');
      else if (k === 'Backquote') this.onAction('debug');
      else if (k === 'ShiftLeft' || k === 'ShiftRight') this.slow = !this.slow;
    }
    if (k.startsWith('Arrow') || k === 'Space') e.preventDefault();
    if (down) this.keys.add(k); else this.keys.delete(k);
  }

  down(e) {
    if (!this.enabled) return;
    if (e.pointerType === 'touch' && !this.touch) { this.touch = true; document.body.classList.add('touch'); }
    if (e.pointerType === 'touch' && !this.stick && e.clientX < innerWidth * 0.4 && e.clientY > innerHeight * 0.45) {
      this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 };
      this.showStick();
      return;
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: false });
    this.pinch = 0;
  }

  moveP(e) {
    if (this.stick && e.pointerId === this.stick.id) {
      this.stick.dx = e.clientX - this.stick.x0; this.stick.dy = e.clientY - this.stick.y0;
      this.showStick();
      return;
    }
    const p = this.pointers.get(e.pointerId);
    if (!p || !this.enabled) return;
    if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 8) p.moved = true;
    if (this.pointers.size >= 2) {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...this.pointers.values()];
      a.moved = b.moved = true;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch) this.zoom += (this.pinch - d) / 40;
      this.pinch = d;
      return;
    }
    const s = e.pointerType === 'touch' ? 1.4 : 1;
    this.lookX += (e.clientX - p.x) * s; this.lookY += (e.clientY - p.y) * s;
    p.x = e.clientX; p.y = e.clientY;
  }

  up(e, ok) {
    if (this.stick && e.pointerId === this.stick.id) { this.stick = null; this.showStick(); return; }
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    this.pinch = 0;
    if (ok && p && !p.moved && this.enabled && performance.now() - p.t0 < 600 && e.button !== 2) this.onTap(e.clientX, e.clientY);
  }

  showStick() {
    if (!this.stickEl) return;
    const s = this.stick;
    this.stickEl.style.display = s ? 'block' : 'none';
    if (!s) return;
    const R = 56, len = Math.hypot(s.dx, s.dy), k = len > R ? R / len : 1;
    this.stickEl.style.transform = `translate(${s.x0 - 70}px, ${s.y0 - 70}px)`;
    this.knobEl.style.transform = `translate(${s.dx * k}px, ${s.dy * k}px)`;
  }

  /** Refresh the movement vector; once a frame. */
  update() {
    let x = 0, y = 0;
    const k = this.keys;
    if (this.enabled) {
      if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
      if (this.stick) { x += Math.max(-1, Math.min(1, this.stick.dx / 56)); y -= Math.max(-1, Math.min(1, this.stick.dy / 56)); }
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    this.move.x = x; this.move.y = y;
  }

  consumeLook(out) {
    out.x = this.lookX; out.y = this.lookY; out.zoom = this.zoom;
    this.lookX = this.lookY = this.zoom = 0;
    return out;
  }
}
