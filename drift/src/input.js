// Input from touch, mouse + keyboard, and gamepads, merged into one intent:
//   { pitch, yaw, roll: −1..1 (stick up = nose up, right = turn right, roll right),
//     tx, ty, tz: −1..1 (strafe right, up, forward), brake, fire }
//
// Touch: a floating stick anywhere on the open screen steers; on the right a
// throttle lever (stays where you leave it, a little reverse at the bottom),
// a FIRE button and a BRAKE button.
// Mouse: click to capture the pointer; moving it deflects a virtual stick that
// eases back to centre. Left button fires, right button brakes.
// Touch COAST (or key C) sets the throttle to zero: thrusters off, you drift.
// Keys: W/S thrust, A/D strafe, R/F up/down, Q/E roll, arrows pitch/yaw,
// Space fire, X or Shift brake.

const JOY_R = 60;           // px: full deflection of the touch stick
const MOUSE_R = 220;        // px of mouse travel for full deflection
const THROTTLE_MIN = -0.3;

function curve(v) { return v * (0.35 + 0.65 * Math.abs(v)); }   // finer near the centre

export class Input {
  constructor(canvas, els) {
    this.canvas = canvas;
    this.els = els;
    this.joy = null;                 // { id, x0, y0, x, y } in CSS px
    this.stick = { x: 0, y: 0 };
    this.mouse = { x: 0, y: 0, locked: false, fire: false, brake: false };
    this.keys = new Set();
    this.throttle = 0;
    this.throttleId = null;
    this.fireTouch = 0;
    this.brakeTouch = 0;
    this.touchMode = matchMedia('(pointer: coarse)').matches;
    this.enabled = true;

    canvas.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.mouse.locked = document.pointerLockElement === canvas;
      if (!this.mouse.locked) { this.mouse.fire = false; this.mouse.brake = false; }
    });
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      this.keys.add(e.code);
      if (e.code === 'KeyC') this.setThrottle(0);
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.fire = false; });

    const hold = (el, prop) => {
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); this[prop]++; this.setTouch(true); el.classList.add('on'); el.setPointerCapture?.(e.pointerId); });
      const release = () => { this[prop] = 0; el.classList.remove('on'); };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('lostpointercapture', release);
    };
    hold(els.fire, 'fireTouch');
    hold(els.brake, 'brakeTouch');
    els.coast.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.setTouch(true);
      this.setThrottle(0);
      els.coast.classList.add('on');
      setTimeout(() => els.coast.classList.remove('on'), 150);
    });

    // the lever: grab near the knob and drag (relative), or touch elsewhere in its zone to jump there
    const t = els.throttleZone;
    t.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.setTouch(true);
      this.throttleId = e.pointerId;
      t.setPointerCapture?.(e.pointerId);
      const k = this.els.throttleKnob.getBoundingClientRect();
      const ky = (k.top + k.bottom) / 2;
      this.throttleGrab = Math.abs(e.clientY - ky) < 48 ? { y0: e.clientY, v0: this.throttle } : null;
      if (!this.throttleGrab) this.throttleFrom(e);
    });
    t.addEventListener('pointermove', (e) => { if (e.pointerId === this.throttleId) this.throttleFrom(e); });
    const tUp = (e) => {
      if (e.pointerId !== this.throttleId) return;
      this.throttleId = null;
      if (Math.abs(this.throttle) < 0.07) this.setThrottle(0);
    };
    t.addEventListener('pointerup', tUp);
    t.addEventListener('pointercancel', tUp);
    t.addEventListener('dblclick', () => this.setThrottle(0));
    this.setThrottle(0);
    this.setTouch(this.touchMode);
  }

  setTouch(on) {
    this.touchMode = on;
    document.body.classList.toggle('touch', on);
  }

  throttleFrom(e) {
    const r = this.els.throttle.getBoundingClientRect();
    if (this.throttleGrab) {
      const dv = ((this.throttleGrab.y0 - e.clientY) / r.height) * (1 - THROTTLE_MIN);
      this.setThrottle(this.throttleGrab.v0 + dv);
      return;
    }
    const f = 1 - (e.clientY - r.top) / r.height;          // 0 at the bottom, 1 at the top
    this.setThrottle(THROTTLE_MIN + Math.max(0, Math.min(1, f)) * (1 - THROTTLE_MIN));
  }

  setThrottle(v) {
    this.throttle = Math.max(THROTTLE_MIN, Math.min(1, v));
    const f = (this.throttle - THROTTLE_MIN) / (1 - THROTTLE_MIN);
    const z = -THROTTLE_MIN / (1 - THROTTLE_MIN);
    this.els.throttleKnob.style.bottom = `${f * 100}%`;
    this.els.throttleFill.style.bottom = `${Math.min(f, z) * 100}%`;
    this.els.throttleFill.style.height = `${Math.abs(f - z) * 100}%`;
    this.els.throttleFill.classList.toggle('rev', this.throttle < 0);
    this.els.throttleLabel.textContent = `${Math.round(this.throttle * 100)}%`;
  }

  down(e) {
    e.preventDefault();
    if (!this.enabled) return;
    if (e.pointerType === 'mouse') {
      this.setTouch(false);
      if (!this.mouse.locked && this.canvas.requestPointerLock) {
        try { const r = this.canvas.requestPointerLock(); r?.catch?.(() => {}); } catch { /* not allowed here */ }
      }
      if (e.button === 0) this.mouse.fire = true;
      if (e.button === 2) this.mouse.brake = true;
      return;
    }
    this.setTouch(true);
    if (!this.joy) {
      this.joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* gone already */ }
      this.updateStick();
    }
  }

  move(e) {
    if (this.joy && e.pointerId === this.joy.id) {
      this.joy.x = e.clientX; this.joy.y = e.clientY;
      this.updateStick();
    } else if (e.pointerType === 'mouse' && this.mouse.locked) {
      let x = this.mouse.x + e.movementX / MOUSE_R, y = this.mouse.y - e.movementY / MOUSE_R;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      this.mouse.x = x; this.mouse.y = y;
    }
  }

  up(e) {
    if (this.joy && e.pointerId === this.joy.id) {
      this.joy = null;
      this.stick = { x: 0, y: 0 };
    }
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.mouse.fire = false;
      if (e.button === 2) this.mouse.brake = false;
    }
  }

  updateStick() {
    let dx = this.joy.x - this.joy.x0, dy = this.joy.y - this.joy.y0;
    const len = Math.hypot(dx, dy);
    // drag the base along if the thumb runs past the rim
    if (len > JOY_R) {
      const k = (len - JOY_R) / len;
      this.joy.x0 += dx * k; this.joy.y0 += dy * k;
      dx = this.joy.x - this.joy.x0; dy = this.joy.y - this.joy.y0;
    }
    this.stick = { x: dx / JOY_R, y: -dy / JOY_R };
  }

  /** Release everything (pause, panel open). */
  reset() {
    this.joy = null;
    this.stick = { x: 0, y: 0 };
    this.mouse.fire = false; this.mouse.brake = false;
    this.fireTouch = 0; this.brakeTouch = 0;
    this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  intent(dt) {
    const k = this.keys;
    const key = (a, b) => (k.has(a) || (b && k.has(b)) ? 1 : 0);
    // mouse stick eases back to centre
    const ease = Math.exp(-1.6 * dt);
    this.mouse.x *= ease; this.mouse.y *= ease;

    let pitch = curve(this.stick.y) + curve(this.mouse.y) + key('ArrowUp') - key('ArrowDown');
    let yaw = curve(this.stick.x) + curve(this.mouse.x) + key('ArrowRight') - key('ArrowLeft');
    let roll = key('KeyE') - key('KeyQ');
    let tx = key('KeyD') - key('KeyA');
    let ty = key('KeyR') - key('KeyF');
    let tz = this.throttle + key('KeyW') - key('KeyS');
    let brake = !!(this.brakeTouch || this.mouse.brake || key('KeyX', 'ShiftLeft') || key('ShiftRight'));
    let fire = !!(this.fireTouch || this.mouse.fire || key('Space'));

    for (const gp of navigator.getGamepads?.() ?? []) {
      if (!gp || !gp.connected) continue;
      const ax = (i) => { const v = gp.axes[i] ?? 0; return Math.abs(v) < 0.12 ? 0 : v; };
      const bt = (i) => gp.buttons[i]?.value ?? 0;
      yaw += curve(ax(0));
      pitch += curve(-ax(1));
      roll += ax(2);
      ty += -ax(3);
      tz += bt(7) - bt(6);
      if (bt(1) > 0.5) brake = true;
      if (bt(0) > 0.5 || bt(5) > 0.5) fire = true;
    }
    const c = (v) => Math.max(-1, Math.min(1, v));
    return { pitch: c(pitch), yaw: c(yaw), roll: c(roll), tx: c(tx), ty: c(ty), tz: c(tz), brake, fire };
  }
}
