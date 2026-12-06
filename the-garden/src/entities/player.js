// Éowyn walking: movement relative to the camera, tap-to-go, collision with the
// ruins' blocks, tree trunks, deep water and the edge of the land; and the
// camera that follows her on a boom she can swing round and lengthen.

import * as THREE from 'three';
import { PLAYER } from '../config.js';
import { heightAt, waterDepth, slopeAt } from '../world/terrain.js';
import { inBounds, inPool } from '../world/layout.js';
import { makeEowyn } from './figure.js';

/** Solids (plan boxes with a top) and trunks (circles), bucketed for quick lookup. */
export class Collider {
  constructor(solids, trunks, cell = 4) {
    this.cell = cell; this.grid = new Map();
    const put = (o, r) => {
      for (let i = Math.floor((o.x - r) / cell); i <= Math.floor((o.x + r) / cell); i++) for (let j = Math.floor((o.z - r) / cell); j <= Math.floor((o.z + r) / cell); j++) {
        const k = i + ',' + j; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(o);
      }
    };
    for (const s of solids) { s.c = Math.cos(s.rot); s.s = Math.sin(s.rot); put(s, Math.hypot(s.hx, s.hz)); }
    for (const t of trunks) { t.circle = true; put(t, t.r); }
  }

  /** Whether a body of radius `rad` at (x, z), standing at height y, would be inside something. */
  blocked(x, z, rad, y) {
    const l = this.grid.get(Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell));
    if (!l) return false;
    for (const o of l) {
      if (o.circle) { if (Math.hypot(x - o.x, z - o.z) < o.r + rad) return true; continue; }
      if (o.top < y + PLAYER.stepHeight) continue;
      const dx = x - o.x, dz = z - o.z;
      // into the box's frame (rot about Y: local x along (cos, -sin))
      const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
      if (Math.abs(lx) < o.hx + rad && Math.abs(lz) < o.hz + rad) return true;
    }
    return false;
  }
}

const _dir = new THREE.Vector3(), _look = { x: 0, y: 0, zoom: 0 };

export class Player {
  constructor(scene, collider, surfaces) {
    this.fig = makeEowyn();
    scene.add(this.fig.root);
    this.collider = collider; this.surfaces = surfaces;
    this.pos = new THREE.Vector3();
    this.yaw = 0; this.speed = 0;
    this.goal = null;        // { x, z, near, then } walking somewhere by tap
    this.pose = null; this.poseUntil = 0;
  }

  groundY(x, z) {
    const s = this.surfaces(x, z), h = heightAt(x, z);
    return s != null ? Math.max(s, h) : h;
  }

  place(x, z, yaw) { this.pos.set(x, this.groundY(x, z), z); this.yaw = yaw; this.goal = null; }

  /** Walk to (x, z), stopping `near` short of it, then call `then()`. */
  goTo(x, z, near = 0.3, then = null) { this.goal = { x, z, near, then, t: 0 }; }

  /** Hold a working pose for `secs` (kneel, pull, reach). */
  work(pose, secs) { this.pose = pose; this.poseUntil = secs; this.goal = null; }

  free(x, z) {
    if (!inBounds(x, z, 1)) return false;
    if (inPool(x, z, 0.25)) return false;
    if (waterDepth(x, z) > 0.45) return false;
    const y = this.groundY(x, z);
    if (this.collider.blocked(x, z, PLAYER.radius, y)) return false;
    if (y - this.pos.y > PLAYER.stepHeight && slopeAt(x, z) > PLAYER.maxSlope) return false;
    return true;
  }

  update(dt, input, camYaw, time) {
    let mx = 0, mz = 0, want = 0;
    if (this.poseUntil > 0) { this.poseUntil -= dt; if (this.poseUntil <= 0) this.pose = null; }
    const stick = Math.hypot(input.move.x, input.move.y);
    if (stick > 0.05 && this.poseUntil <= 0) {
      this.goal = null;
      // forward is away from the camera
      const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = -fz, rz = fx;
      mx = fx * input.move.y + rx * input.move.x; mz = fz * input.move.y + rz * input.move.x;
      const l = Math.hypot(mx, mz); mx /= l; mz /= l;
      want = (input.slow ? PLAYER.walk : PLAYER.run * 0.72) * Math.min(1, stick);
    } else if (this.goal && this.poseUntil <= 0) {
      const g = this.goal, dx = g.x - this.pos.x, dz = g.z - this.pos.z, d = Math.hypot(dx, dz);
      g.t += dt;
      if (d <= g.near + 0.05 || g.t > 30) {
        const then = d <= g.near + 0.4 ? g.then : null;
        this.goal = null;
        if (then) { this.yaw = Math.atan2(dx, dz); then(); }
      } else {
        mx = dx / d; mz = dz / d;
        want = Math.min(PLAYER.run * 0.72, 0.6 + (d - g.near) * 1.8);
      }
    }
    this.speed += (want - this.speed) * Math.min(1, dt * 8);
    if (this.speed > 0.02 && (mx || mz)) {
      const turnTo = Math.atan2(mx, mz);
      let dy = turnTo - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.yaw += dy * Math.min(1, dt * PLAYER.turn);
      const step = this.speed * dt, nx = this.pos.x + mx * step, nz = this.pos.z + mz * step;
      // slide along what blocks: try the whole step, then each axis
      let moved = true;
      if (this.free(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
      else if (this.free(nx, this.pos.z)) this.pos.x = nx;
      else if (this.free(this.pos.x, nz)) this.pos.z = nz;
      else { moved = false; this.speed *= 0.5; if (this.goal && this.goal.t > 1.5) this.goal.t += dt * 6; }
      if (!moved) this.speed = Math.min(this.speed, 0.3);
    }
    const gy = this.groundY(this.pos.x, this.pos.z);
    this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 14);
    const r = this.fig.root;
    r.position.copy(this.pos);
    r.rotation.y = this.yaw;
    this.fig.update(dt, this.speed, this.pose, time);
  }
}

/** The camera: on a boom from her head, swung by dragging, lengthened by wheel or pinch. */
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = Math.PI / 2;  // the camera's bearing from her (yaw of the boom's direction back toward the camera)
    this.pitch = 0.32;       // the boom's rise
    this.dist = 6.5; this.want = 6.5;
    this.held = null;
  }

  update(dt, input, player) {
    input.consumeLook(_look);
    const cam = this.camera;
    if (this.held) { const h = this.held; cam.position.set(...h.from); cam.lookAt(...h.at); return; }
    this.yaw -= _look.x * 0.005;
    this.pitch = THREE.MathUtils.clamp(this.pitch + _look.y * 0.004, -0.1, 1.35);
    if (_look.zoom) this.want = THREE.MathUtils.clamp(this.want * (1 + 0.12 * _look.zoom), 2.2, 22);
    if (input.touch && input.pointers.size === 0) this.yaw -= input.move.x * dt * 1.1;
    const p = player.pos, cp = Math.cos(this.pitch);
    _dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const tx = p.x, ty = p.y + 1.35 - Math.min(0.5, this.dist * 0.03), tz = p.z;
    // shorten the boom where a wall or a trunk stands between her and the camera
    let free = this.want;
    for (let d = 0.6; d < this.want; d += 0.3) {
      const bx = tx + _dir.x * d, by = ty + _dir.y * d, bz = tz + _dir.z * d;
      if (player.collider.blocked(bx, bz, 0.15, by - PLAYER.stepHeight - 0.2)) { free = Math.max(1.2, d - 0.4); break; }
    }
    this.dist = free < this.dist ? free : this.dist + (free - this.dist) * Math.min(1, dt * 3);
    let x = tx + _dir.x * this.dist, y = ty + _dir.y * this.dist, z = tz + _dir.z * this.dist;
    const floor = heightAt(x, z) + 0.35;
    if (y < floor) y = floor;
    cam.position.set(x, y, z);
    cam.lookAt(tx, ty, tz);
  }
}
