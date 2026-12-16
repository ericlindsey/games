// A map camera: orbit round a point on the ground. Drag to pan, right-drag
// (or two fingers) to turn and tilt, wheel or pinch to zoom; a tap or click
// without moving is passed on as a tap on the land.

import * as THREE from 'three';

export class MapCamera {
  /**
   * @param camera   THREE.PerspectiveCamera
   * @param dom      the canvas
   * @param o        { size (m), heightAt(cx, cy), cell, half, onTap(cx, cy, ev), onHover(cx, cy | null) }
   */
  constructor(camera, dom, o) {
    this.camera = camera; this.dom = dom; this.o = o;
    this.target = new THREE.Vector3();
    this.dist = o.size * 0.5;
    this.yaw = 0.4;       // radians: 0 looks north
    this.pitch = 0.75;    // radians above the horizon
    this.pointers = new Map();
    this.ray = new THREE.Raycaster();
    this.keys = new Set();
    const on = (t, f, opt) => dom.addEventListener(t, f, opt);
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.pointers.delete(e.pointerId));
    on('pointerleave', () => this.o.onHover && this.o.onHover(null));
    on('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
    on('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => { if (!e.target.closest || !e.target.closest('input,select')) this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  zoom(k) { this.dist = Math.min(this.o.size * 1.4, Math.max(25, this.dist * k)); }

  /** Look at a point (metres) from a distance, yaw and pitch. */
  look(x, z, dist, yaw = this.yaw, pitch = this.pitch) {
    this.target.set(x, 0, z); this.dist = dist; this.yaw = yaw; this.pitch = pitch;
    this.update(0);
  }

  pan(dx, dy) { // screen pixels
    const k = (this.dist / this.dom.clientHeight) * 1.1;
    // forward on the ground is (sin yaw, -cos yaw), right is (cos yaw, sin yaw):
    // dragging right moves the land right (the target left), dragging down moves it toward you
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    this.target.x += (-c * dx + s * dy) * k;
    this.target.z += (-s * dx - c * dy) * k;
    const h = this.o.size / 2;
    this.target.x = Math.max(-h, Math.min(h, this.target.x));
    this.target.z = Math.max(-h, Math.min(h, this.target.z));
  }

  down(e) {
    this.dom.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), button: e.button, mod: e.shiftKey || e.ctrlKey || e.altKey });
    if (this.pointers.size === 2) this.pinch = this.pinchState();
  }

  pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }

  move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (this.o.onHover && e.pointerType === 'mouse') { const c = this.pick(e.clientX, e.clientY); this.o.onHover(c ? c[0] : null, c ? c[1] : null); }
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (this.pointers.size === 2) {
      const s = this.pinchState(), o = this.pinch;
      this.zoom(o.d / Math.max(s.d, 1));
      this.yaw -= s.ang - o.ang;
      this.pan(s.mx - o.mx, 0);
      this.pitch = Math.max(0.18, Math.min(1.45, this.pitch + (s.my - o.my) * 0.004));
      this.pinch = s;
      return;
    }
    if (p.button === 2 || p.mod) {
      this.yaw -= dx * 0.005;
      this.pitch = Math.max(0.18, Math.min(1.45, this.pitch + dy * 0.004));
    } else {
      this.pan(dx, dy);
    }
    if (this.o.onHover && e.pointerType === 'mouse') { const c = this.pick(e.clientX, e.clientY); this.o.onHover(c ? c[0] : null, c ? c[1] : null); }
  }

  up(e) {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!p || this.pointers.size) return;
    const moved = Math.hypot(e.clientX - p.x0, e.clientY - p.y0);
    if (moved < 7 && performance.now() - p.t0 < 600 && p.button === 0) {
      const c = this.pick(e.clientX, e.clientY);
      if (c && this.o.onTap) this.o.onTap(c[0], c[1], e);
    }
  }

  /** The cell under a screen point, by marching the view ray over the heightfield. */
  pick(sx, sy) {
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const { origin, direction } = this.ray.ray;
    const { cell, half, heightAt } = this.o;
    const step = Math.max(1, this.dist / 600);
    let prev = 0;
    for (let t = 0, i = 0; i < 6000; t += step, i++) {
      const x = origin.x + direction.x * t, y = origin.y + direction.y * t, z = origin.z + direction.z * t;
      const cx = (x + half) / cell, cy = (z + half) / cell;
      const above = y - heightAt(cx, cy);
      if (above < 0) {
        // refine between the last two steps
        let a = prev, b = t;
        for (let k = 0; k < 12; k++) {
          const m = (a + b) / 2;
          const yy = origin.y + direction.y * m, mx = (origin.x + direction.x * m + half) / cell, mz = (origin.z + direction.z * m + half) / cell;
          if (yy - heightAt(mx, mz) < 0) b = m; else a = m;
        }
        const fx = (origin.x + direction.x * b + half) / cell, fz = (origin.z + direction.z * b + half) / cell;
        const n = (half * 2) / cell;
        if (fx < 0 || fz < 0 || fx >= n || fz >= n) return null;
        return [fx, fz];
      }
      prev = t;
      if (y < -200) break;
    }
    return null;
  }

  update(dt) {
    const k = this.keys, sp = 600 * dt;
    if (k.has('KeyW') || k.has('ArrowUp')) this.pan(0, sp);
    if (k.has('KeyS') || k.has('ArrowDown')) this.pan(0, -sp);
    if (k.has('KeyA') || k.has('ArrowLeft')) this.pan(sp, 0);
    if (k.has('KeyD') || k.has('ArrowRight')) this.pan(-sp, 0);
    if (k.has('KeyQ')) this.yaw += dt * 1.2;
    if (k.has('KeyE')) this.yaw -= dt * 1.2;
    if (k.has('Equal') || k.has('NumpadAdd')) this.zoom(Math.exp(-dt * 1.5));
    if (k.has('Minus') || k.has('NumpadSubtract')) this.zoom(Math.exp(dt * 1.5));
    const { cell, half, heightAt } = this.o;
    this.target.y = heightAt((this.target.x + half) / cell, (this.target.z + half) / cell);
    const cp = Math.cos(this.pitch);
    const off = new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).multiplyScalar(this.dist);
    this.camera.position.copy(this.target).add(off);
    const ground = heightAt((this.camera.position.x + half) / cell, (this.camera.position.z + half) / cell);
    if (this.camera.position.y < ground + 6) this.camera.position.y = ground + 6;
    this.camera.lookAt(this.target);
  }
}
