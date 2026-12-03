// Enemy drones: the mesh, and an AI that flies with the same flight model as
// the player (thrust in any direction, the same drag unless told otherwise).
//
// The AI picks a velocity it wants relative to the player (close to a preferred
// range, circle, break away when too close, keep clear of rocks and each other),
// then thrusts toward it with feed-forward against drag. With no drag that is
// itself a "flight assist", so drones cope with any setting; but their top
// speed, like yours, is thrust ÷ drag.
//
// So they are not sitting ducks: when a drone starts its attack it first swings
// wide, approaching on a curve from one side for a few seconds, and in a fight
// it jinks (a sideways dodge that changes every second or so), harder while
// you are pointing at it.
import * as THREE from 'three';
import { glowTexture } from './textures.js';
import { stepVelocity, dragAccel, interceptTime, forwardOf, upOf } from './flight.js';

export const DRONE_RADIUS = 4.2;
export const AGGRO = 1000;      // m: a guard wakes when you come this close
const LEASH = 2600;             // m: a guard gives up and goes home beyond this
export const ARCADE = { drag: 1, sideDrag: 1, dragModel: 'linear', speedCap: 0 };

let parts = null;
function shared() {
  if (parts) return parts;
  const body = new THREE.OctahedronGeometry(1, 0);
  body.scale(1.3, 0.8, 3.0);
  const wing = new THREE.BoxGeometry(4.2, 0.18, 2.0);
  const fin = new THREE.BoxGeometry(0.18, 2.2, 1.6);
  const pod = new THREE.CylinderGeometry(0.55, 0.75, 1.6, 10).rotateX(Math.PI / 2);
  const eye = new THREE.SphereGeometry(0.45, 12, 8);
  parts = {
    body, wing, fin, pod, eye,
    dark: new THREE.MeshStandardMaterial({ color: 0x4a525e, metalness: 0.3, roughness: 0.55 }),
    eyeMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.6, 0.25) }),
    glow: glowTexture(64, 0.2),
  };
  return parts;
}

function buildMesh() {
  const p = shared();
  const hull = new THREE.MeshStandardMaterial({ color: 0xb8c0ca, metalness: 0.25, roughness: 0.45, emissive: 0xffffff, emissiveIntensity: 0 });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(p.body, hull));
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(p.wing, p.dark);
    w.position.set(s * 2.9, 0, 0.6);
    w.rotation.z = s * 0.28;
    const f = new THREE.Mesh(p.fin, hull);
    f.position.set(s * 4.9, 0.55 + 0.2, 0.9);
    f.rotation.z = s * 0.28;
    const pod = new THREE.Mesh(p.pod, hull);
    pod.position.set(s * 1.2, -0.1, 1.9);
    g.add(w, f, pod);
  }
  const eye = new THREE.Mesh(p.eye, p.eyeMat);
  eye.position.set(0, 0.25, -2.2);
  eye.scale.set(1, 0.6, 1);
  g.add(eye);
  const engines = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: p.glow, color: new THREE.Color(3, 1.0, 0.35), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    e.position.set(s * 1.2, -0.1, 2.9);
    e.scale.setScalar(2.2);
    g.add(e);
    engines.push(e);
  }
  // a dim beacon so a drone reads at range as more than a pixel
  const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: p.glow, color: new THREE.Color(1.2, 0.25, 0.12), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  beacon.scale.setScalar(9);
  g.add(beacon);
  return { group: g, hull, engines, beacon };
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _o = new THREE.Vector3(), _j = new THREE.Vector3();
const rndUnit = (v) => v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();

export class Drone {
  /** opts.home (a point to patrol round, making this a dormant guard), opts.group (its target's index). */
  constructor(scene, pos, vel, opts = {}) {
    const m = buildMesh();
    this.mesh = m.group;
    this.hull = m.hull;
    this.engines = m.engines;
    this.beacon = m.beacon;
    scene.add(this.mesh);
    this.pos = pos.clone();
    this.vel = vel.clone();
    this.quat = new THREE.Quaternion();
    this.angVel = new THREE.Vector3();
    this.hp = 3;
    this.flash = 0;
    this.fireCd = 2 + Math.random() * 1.5;
    this.mode = 'attack';
    this.modeT = 0;
    this.range = 140 + Math.random() * 120;
    this.orbit = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    this.breakDir = new THREE.Vector3();
    this.aimPhase = Math.random() * 10;
    this.thrustLevel = 0;
    this.home = opts.home ? opts.home.clone() : null;
    this.group = opts.group ?? -1;
    this.patrolR = opts.patrolR ?? 80;
    this.active = !this.home;
    this.flank = new THREE.Vector3();
    this.approachT = 0;
    this.jink = new THREE.Vector3();
    this.jinkT = 0;
    if (this.active) this.wake();
  }

  /** Start an attack: approach on a curve from a random side for a few seconds. */
  wake() {
    this.active = true;
    this.mode = 'attack';
    rndUnit(this.flank);
    this.approachT = 4 + Math.random() * 4;
  }

  remove(scene) {
    scene.remove(this.mesh);
    this.hull.dispose();
    for (const e of this.engines) e.material.dispose();
    this.beacon.material.dispose();
  }

  /** One AI + physics step. `g` is the game (player, drones, field, params). Returns a shot {pos, vel} or null. */
  update(g, dt) {
    const p = g.params;
    const P = g.player;
    const fp = p.enemyDrag ? p : ARCADE;
    const flight = { drag: fp.drag, sideDrag: fp.sideDrag, dragModel: fp.dragModel, speedCap: fp.speedCap, thrust: p.enemyThrust };
    const rel = _v.copy(P.pos).sub(this.pos);
    const dist = rel.length();
    const dir = rel.multiplyScalar(1 / Math.max(dist, 1e-3));

    // ---- wake (or give up) ----
    if (!this.active && P.alive && (dist < AGGRO || g.alerted(this.group))) this.wake();
    else if (this.active && this.home && (dist > LEASH || !P.alive)) this.active = false;

    // ---- what velocity do we want, relative to the player ----
    this.modeT -= dt;
    this.approachT -= dt;
    if (this.mode === 'attack' && dist < 60) {
      this.mode = 'break';
      this.modeT = 1.6 + Math.random();
      this.breakDir.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).cross(dir).normalize().addScaledVector(dir, -0.7).normalize();
    } else if (this.mode === 'break' && this.modeT <= 0) {
      this.mode = 'attack';
      this.range = 140 + Math.random() * 120;
    }
    const want = _w;
    if (!this.active && this.home) {
      // patrol: circle the home point (a world velocity, not relative to the player)
      _a.copy(this.pos).sub(this.home);
      const hl = Math.max(_a.length(), 1e-3);
      _o.copy(this.orbit).cross(_a).normalize();
      want.copy(_o).multiplyScalar(28).addScaledVector(_a, -Math.max(-40, Math.min(60, (hl - this.patrolR) * 0.5)) / hl);
    } else if (!P.alive) {
      want.copy(dir).multiplyScalar(-30);
    } else if (this.mode === 'break') {
      want.copy(this.breakDir).multiplyScalar(110);
    } else {
      const closing = Math.max(-50, Math.min(110, (dist - this.range) * 0.7));
      _o.copy(this.orbit).cross(dir);
      if (_o.lengthSq() < 1e-4) _o.set(1, 0, 0).cross(dir);
      _o.normalize();
      want.copy(dir).multiplyScalar(closing).addScaledVector(_o, 45);
      if (this.approachT > 0 && dist > this.range + 150) {
        // swing wide: a strong sideways component, so the approach is a curve, not a line
        _j.copy(this.flank).addScaledVector(dir, -this.flank.dot(dir));
        if (_j.lengthSq() < 1e-3) _j.copy(_o);
        want.addScaledVector(_j.normalize(), 80);
      }
    }
    // jink: a sideways dodge, re-picked every 0.6–1.4 s; harder while the player points this way
    if (this.active && P.alive && dist < p.boltRange * 1.2) {
      this.jinkT -= dt;
      if (this.jinkT <= 0) {
        this.jinkT = 0.6 + Math.random() * 0.8;
        rndUnit(this.jink);
      }
      forwardOf(P, _f);
      const aimedAt = -_f.dot(dir) > Math.cos(8 * Math.PI / 180);   // dir points drone → player
      _j.copy(this.jink).addScaledVector(dir, -this.jink.dot(dir));
      want.addScaledVector(_j, aimedAt ? 60 : 25);
    }
    // keep apart from other drones
    for (const o of g.drones) {
      if (o === this) continue;
      _a.copy(this.pos).sub(o.pos);
      const d = _a.length();
      if (d < 50 && d > 1e-3) want.addScaledVector(_a, ((50 - d) * 2.5) / d);
    }
    // and from rocks
    g.field.near(this.pos, 45, (i, x, y, z, d, R) => {
      const gap = d - R;
      const push = (45 - gap) * 3.5 / Math.max(d, 1e-3);
      want.x += x * push; want.y += y * push; want.z += z * push;
    });
    // and from stations, gates and rings
    g.level?.near(this.pos, 40, (nx, ny, nz, gap) => {
      const push = (40 - gap) * 3.5;
      want.x += nx * push; want.y += ny * push; want.z += nz * push;
    });
    if (this.active && P.alive) want.add(P.vel);

    // ---- thrust toward it, with feed-forward against drag ----
    forwardOf(this, _f);
    const acc = _a.copy(want).sub(this.vel).multiplyScalar(1.8);
    dragAccel(_u, want, _f, flight);
    acc.sub(_u);
    const am = acc.length();
    if (am > flight.thrust) acc.multiplyScalar(flight.thrust / am);
    this.thrustLevel = Math.min(1, am / flight.thrust);
    stepVelocity(this, acc, flight, dt);
    this.mesh.position.copy(this.pos);

    // ---- aim: lead the player when in range, else face where we're going ----
    let aimErr = 1;
    let shot = null;
    const aim = _o;
    if (this.active && P.alive && dist < 700) {
      const bs = p.boltSpeed * 0.55;
      const rx = P.pos.x - this.pos.x, ry = P.pos.y - this.pos.y, rz = P.pos.z - this.pos.z;
      const vx = P.vel.x - (p.inherit ? this.vel.x : 0), vy = P.vel.y - (p.inherit ? this.vel.y : 0), vz = P.vel.z - (p.inherit ? this.vel.z : 0);
      const t = interceptTime(rx, ry, rz, vx, vy, vz, bs) ?? dist / bs;
      aim.set(rx + vx * t, ry + vy * t, rz + vz * t).normalize();
      // a wandering aiming error, about 1.5°
      this.aimPhase += dt;
      upOf(this, _u);
      aim.addScaledVector(_u, Math.sin(this.aimPhase * 1.3) * 0.022).addScaledVector(_u.crossVectors(aim, _u), Math.sin(this.aimPhase * 0.9 + 2) * 0.022).normalize();
      aimErr = Math.acos(Math.max(-1, Math.min(1, aim.dot(_f))));
    } else if (this.vel.lengthSq() > 1) {
      aim.copy(this.vel); if (this.active) aim.sub(P.vel); aim.normalize();
      if (aim.lengthSq() < 0.5) aim.copy(dir);
    } else aim.copy(dir);
    upOf(this, _u);
    _m.lookAt(_a.set(0, 0, 0), aim, _u);
    _q.setFromRotationMatrix(_m);
    this.quat.rotateTowards(_q, 2.4 * dt);
    this.mesh.quaternion.copy(this.quat);

    // ---- shoot ----
    this.fireCd -= dt;
    if (p.enemyShoot && this.active && P.alive && dist < 550 && aimErr < 0.06 && this.fireCd <= 0) {
      this.fireCd = 0.9 + Math.random() * 1.1;
      forwardOf(this, _f);
      const bs = p.boltSpeed * 0.55;
      const vel = _f.clone().multiplyScalar(bs);
      if (p.inherit) vel.add(this.vel);
      shot = { pos: this.pos.clone().addScaledVector(_f, 3.4), vel };
    }

    // ---- looks ----
    this.flash = Math.max(0, this.flash - dt * 6);
    this.hull.emissiveIntensity = this.flash * 2;
    this.beacon.material.opacity = Math.min(1, Math.max(0, (dist - 80) / 200));
    const e = 1.4 + 1.6 * this.thrustLevel;
    for (const s of this.engines) s.scale.setScalar(e + Math.random() * 0.4);
    return shot;
  }
}
