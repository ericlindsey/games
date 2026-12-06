// The game: the player's ship, sectors (gate, targets, guards, healing rings),
// drones, bolts, hits, rocks, stats.
//
// A sector starts with you just inside its gate. Destroy every target and every
// drone, then fly back out through the gate to jump to the next sector. Die and
// the sector starts again from the gate, as it was.
import * as THREE from 'three';
import { rotateBody, thrustAccel, stepVelocity, interceptTime, forwardOf } from './flight.js';
import { Bolts } from './weapons.js';
import { Drone, DRONE_RADIUS } from './drones.js';
import { Level, START, KINDS } from './level.js';

const PLAYER_RADIUS = 3;
const DEG = Math.PI / 180;
const GUNS = [new THREE.Vector3(-1.5, -0.9, -1.5), new THREE.Vector3(1.5, -0.9, -1.5)];
const CONVERGE = 400;    // m: where the guns' fire meets with no target

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3();

function segSphere(a, b, c, r) {
  // does segment a→b pass within r of c?
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const cx = c.x - a.x, cy = c.y - a.y, cz = c.z - a.z;
  const l2 = dx * dx + dy * dy + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, (cx * dx + cy * dy + cz * dz) / l2)) : 0;
  const ex = cx - dx * t, ey = cy - dy * t, ez = cz - dz * t;
  return ex * ex + ey * ey + ez * ez <= r * r ? t : -1;
}

export class Game {
  constructor(scene, params, field, fx, audio) {
    this.scene = scene;
    this.params = params;
    this.field = field;
    this.fx = fx;
    this.audio = audio;
    this.player = {
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), angVel: new THREE.Vector3(),
      shields: 100, alive: true, deadT: 0, invuln: 0, fireCd: 0, gun: 0, sinceHit: 99, thrustLevel: 0,
    };
    this.drones = [];
    this.playerBolts = new Bolts(scene, new THREE.Color(0.5, 2.2, 1.6), 1.4, 240);
    this.enemyBolts = new Bolts(scene, new THREE.Color(2.6, 0.7, 0.25), 1.8, 200);
    this.sector = 0;
    this.level = null;
    this.cleared = false;
    this.sectorScore = 0;
    this.score = 0;
    this.jumpFlash = 0;
    this.lockedNote = 0;
    this.time = 0;
    this.stats = null;
    this.resetStats();
    // for the HUD
    this.target = null;
    this.lead = new THREE.Vector3();
    this.leadValid = false;
    this.locked = false;
    this.inRange = false;
    this.hitMarker = 0;
    this.damageFlash = 0;
    this.shake = 0;
    this.message = '';
    this.messageT = 0;
    this.healFlash = 0;
    this.frozen = false;     // tests: stop the drones and the sector's objectives
    this.startSector(1);
  }

  resetStats() {
    this.stats = { t: 0, shots: 0, hits: 0, kills: 0, deaths: 0, damage: 0, targets: 0, sectors: 0 };
  }

  say(text, t = 2) { this.message = text; this.messageT = t; }

  /** Build sector n (again, if it's the current one) and put the player at its gate. */
  startSector(n) {
    this.level?.dispose();
    this.clearDrones();
    this.playerBolts.clear();
    this.enemyBolts.clear();
    this.sector = n;
    this.level = new Level(this.scene, n, this.params.maxEnemies);
    this.field.keepOut = this.level.keepOut;
    this.cleared = false;
    this.sectorScore = this.score;
    const P = this.player;
    P.pos.copy(START); P.vel.set(0, 0, 0); P.quat.identity(); P.angVel.set(0, 0, 0);
    P.alive = true; P.shields = 100; P.invuln = 2; P.sinceHit = 99;
    const rnd = () => _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    for (const gi of this.level.layout.guards) {
      const t = this.level.targets[gi];
      const r = t.radius + 70;
      this.spawnDrone(t.pos.clone().addScaledVector(rnd(), r), _w.set(0, 0, 0), { home: t.pos, group: gi, patrolR: r });
    }
    // hunters come from beyond the farthest target
    const far = this.level.targets.reduce((a, t) => (t.pos.length() > a.length() ? t.pos : a), new THREE.Vector3(0, 0, -1000));
    for (let i = 0; i < this.level.layout.hunters; i++) {
      this.spawnDrone(far.clone().multiplyScalar(1.15).addScaledVector(rnd(), 120), _w.set(0, 0, 0));
    }
    this.say(`Sector ${n}`, 2.5);
  }

  /** Has the target this guard belongs to been disturbed? */
  alerted(group) { return group >= 0 && !!this.level?.targets[group]?.alerted; }

  spawnDrone(pos, vel = this.player.vel, opts) {
    const d = new Drone(this.scene, pos, vel, opts);
    // start facing the player
    const m = new THREE.Matrix4().lookAt(pos, this.player.pos, new THREE.Vector3(0, 1, 0));
    d.quat.setFromRotationMatrix(m);
    d.mesh.position.copy(pos);
    d.mesh.quaternion.copy(d.quat);
    this.drones.push(d);
    return d;
  }

  clearDrones() {
    for (const d of this.drones) d.remove(this.scene);
    this.drones = [];
  }

  /** intent: { pitch, yaw, roll (−1..1), tx, ty, tz, brake, fire } */
  update(dt, intent) {
    const p = this.params;
    const P = this.player;
    this.time += dt;
    this.messageT -= dt;
    this.hitMarker = Math.max(0, this.hitMarker - dt * 4);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.5);
    this.shake = Math.max(0, this.shake - dt * 3);
    this.jumpFlash = Math.max(0, this.jumpFlash - dt * 1.5);
    this.healFlash = Math.max(0, this.healFlash - dt * 2);
    this.lockedNote -= dt;
    this.level.update(dt);

    // ---- the player ----
    if (P.alive) {
      this.stats.t += dt;
      const R = p.turnRate * DEG;
      const inv = p.invertPitch ? -1 : 1;
      rotateBody(P, { x: intent.pitch * inv * R, y: -intent.yaw * R, z: -intent.roll * R * 1.3 }, p, dt);
      thrustAccel(_v, P, intent, p, dt);
      P.thrustLevel = _v.length() / p.thrust;
      const prev = _f.copy(P.pos);
      stepVelocity(P, _v, p, dt);
      if (this.level.ringsPassed(prev, P.pos).length) {
        P.shields = 100;
        this.healFlash = 1;
        this.audio.heal();
        this.say('Shields recharged', 1.2);
      }
      if (this.level.gatePassed(prev, P.pos)) {
        if (this.cleared) { this.jump(); return; }
        if (this.lockedNote <= 0) { this.say('Gate locked: clear the sector first', 2); this.lockedNote = 4; }
      }
      this.collidePlayer();
      P.sinceHit += dt;
      P.invuln = Math.max(0, P.invuln - dt);
      if (P.sinceHit > 3) P.shields = Math.min(100, P.shields + p.shieldRegen * dt);
      P.fireCd -= dt;
      if (intent.fire && P.fireCd <= 0) this.firePlayer();
    } else {
      P.thrustLevel = 0;
      stepVelocity(P, _v.set(0, 0, 0), p, dt);
      P.deadT -= dt;
      if (P.deadT <= 0) {
        this.score = this.sectorScore;
        this.startSector(this.sector);
        this.say(`Sector ${this.sector}: from the top`, 2.5);
      }
    }

    // ---- drones ----
    if (this.frozen) for (const d of this.drones) d.mesh.position.copy(d.pos);
    else {
      for (const d of this.drones) {
        const shot = d.update(this, dt);
        if (shot) {
          this.enemyBolts.spawn(shot.pos, shot.vel, 3);
          this.fx.flash(shot.pos, d.vel, [3, 1, 0.3], 3);
          this.audio.enemyShoot(shot.pos.distanceTo(P.pos));
        }
        // rocks and structures
        const c = this.field.sphereContact(d.pos, DRONE_RADIUS) ?? this.level.contact(d.pos, DRONE_RADIUS);
        if (c) this.bounce(d, c, 0.3);
        // ramming
        if (P.alive && d.pos.distanceTo(P.pos) < DRONE_RADIUS + PLAYER_RADIUS) {
          d.hp = 0;
          this.killDrone(d, false);
          this.damagePlayer(30);
        }
      }
      this.drones = this.drones.filter((d) => d.hp > 0);
      if (!this.cleared && P.alive && this.drones.length === 0 && this.level.targetsLeft === 0) {
        this.cleared = true;
        this.level.setGateOpen(true);
        this.say('Sector clear: fly back out through the gate', 4);
        this.audio.heal();
      }
    }

    // ---- bolts ----
    this.playerBolts.update(dt, P.vel, (b) => {
      for (const d of this.drones) {
        if (d.hp <= 0) continue;
        if (segSphere(b.prev, b.pos, d.pos, DRONE_RADIUS) >= 0) {
          this.stats.hits++;
          this.hitMarker = 1;
          d.hp--;
          d.flash = 1;
          d.active = true;
          if (d.group >= 0) this.level.targets[d.group].alerted = true;
          this.fx.sparks(b.pos, d.vel, [1.5, 3, 2.5]);
          this.audio.hit();
          if (d.hp <= 0) this.killDrone(d, true);
          return true;
        }
      }
      return this.boltVsStructure(b, true) || this.boltVsRock(b);
    });
    this.drones = this.drones.filter((d) => d.hp > 0);
    this.enemyBolts.update(dt, P.vel, (b) => {
      if (P.alive && segSphere(b.prev, b.pos, P.pos, PLAYER_RADIUS) >= 0) {
        if (P.invuln <= 0) this.damagePlayer(9);
        return true;
      }
      return this.boltVsStructure(b, false) || this.boltVsRock(b);
    });

    this.updateTarget();
  }

  boltVsStructure(b, byPlayer) {
    const hit = this.level.segmentHit(b.prev, b.pos);
    if (!hit) return false;
    const tg = hit.target;
    if (tg && byPlayer) {
      this.stats.hits++;
      this.hitMarker = 1;
      tg.hp--;
      tg.flash = 1;
      tg.alerted = true;
      this.fx.sparks(hit.point, null, [1.5, 3, 2.5]);
      this.audio.hit();
      if (tg.hp <= 0) this.destroyTarget(tg);
    } else this.fx.sparks(hit.point, null);
    return true;
  }

  destroyTarget(tg) {
    tg.alive = false;
    tg.group.visible = false;
    const s = tg.radius / 8;
    this.fx.explosion(tg.pos, null, Math.max(1, s));
    for (let i = 0; i < Math.round(s * 2); i++) {
      _w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(tg.radius * 1.2).add(tg.pos);
      this.fx.explosion(_w, null, 0.8 + Math.random() * 0.6);
    }
    this.audio.explode(tg.pos.distanceTo(this.player.pos) * 0.5);
    this.shake = Math.min(1, this.shake + s / (1 + tg.pos.distanceTo(this.player.pos) / 200));
    this.score += KINDS[tg.kind].score;
    this.stats.targets++;
  }

  /** Out through the open gate: on to the next sector. */
  jump() {
    this.stats.sectors++;
    this.jumpFlash = 1;
    this.audio.jump();
    this.startSector(this.sector + 1);
  }

  boltVsRock(b) {
    const hit = this.field.segmentHit(b.prev, b.pos);
    if (!hit) return false;
    _w.set(hit.point.x, hit.point.y, hit.point.z);
    this.fx.sparks(_w, null);
    return true;
  }

  firePlayer() {
    const p = this.params, P = this.player;
    P.fireCd = Math.max(P.fireCd, -0.05) + 1 / p.fireRate;
    const gun = GUNS[P.gun];
    P.gun = 1 - P.gun;
    const origin = gun.clone().applyQuaternion(P.quat).add(P.pos);
    forwardOf(P, _f);
    // aim at the lead point when locked, else where the guns converge
    const aimPoint = this.locked ? this.lead : _w.copy(P.pos).addScaledVector(_f, CONVERGE);
    const dir = aimPoint.clone().sub(origin).normalize();
    const vel = dir.multiplyScalar(p.boltSpeed);
    if (p.inherit) vel.add(P.vel);
    this.playerBolts.spawn(origin, vel, p.boltRange / p.boltSpeed);
    this.fx.flash(origin.addScaledVector(_f, 0.5), P.vel, [0.6, 2.5, 1.8], 1.6);
    this.stats.shots++;
    this.audio.shoot();
  }

  killDrone(d, byPlayer) {
    d.hp = 0;
    this.fx.explosion(d.pos, d.vel, 1);
    this.audio.explode(d.pos.distanceTo(this.player.pos));
    d.remove(this.scene);
    if (d.group >= 0) this.level.targets[d.group].alerted = true;
    if (byPlayer) { this.stats.kills++; this.score += 100; }
  }

  damagePlayer(n) {
    const P = this.player;
    if (!P.alive || P.invuln > 0) return;
    P.shields -= n;
    P.sinceHit = 0;
    this.stats.damage += n;
    this.damageFlash = 1;
    this.shake = Math.min(1, this.shake + n / 25);
    this.audio.hurt();
    if (P.shields <= 0) {
      P.shields = 0;
      P.alive = false;
      P.deadT = 2.5;
      this.stats.deaths++;
      this.fx.explosion(P.pos.clone().addScaledVector(forwardOf(P, _f), 8), P.vel, 1.3);
      this.audio.explode(0);
      this.say('Destroyed', 2.5);
    }
  }

  bounce(s, c, restitution) {
    s.pos.x += c.nx * c.depth; s.pos.y += c.ny * c.depth; s.pos.z += c.nz * c.depth;
    const vn = s.vel.x * c.nx + s.vel.y * c.ny + s.vel.z * c.nz;
    if (vn < 0) {
      const k = (1 + restitution) * vn;
      s.vel.x -= k * c.nx; s.vel.y -= k * c.ny; s.vel.z -= k * c.nz;
    }
    return -vn;
  }

  collidePlayer() {
    const P = this.player;
    const c = this.field.sphereContact(P.pos, PLAYER_RADIUS) ?? this.level.contact(P.pos, PLAYER_RADIUS);
    if (!c) return;
    const impact = this.bounce(P, c, 0.35);
    if (impact > 12) {
      this.damagePlayer(Math.min(60, (impact - 12) * 0.8));
      this.fx.sparks(_w.copy(P.pos).addScaledVector(_v.set(-c.nx, -c.ny, -c.nz), PLAYER_RADIUS), null);
      this.shake = 1;
    }
  }

  /** The drone nearest the crosshair (or else the nearest), its lead point, and aim lock. */
  updateTarget() {
    const P = this.player, p = this.params;
    forwardOf(P, _f);
    let best = null, bestScore = Infinity;
    // sleeping guards are docked to their targets and don't show on the scope, so they can't be picked
    const awake = this.drones.filter((d) => d.active);
    const cands = this.level ? [...awake, ...this.level.targets.filter((t) => t.alive)] : awake;
    for (const d of cands) {
      _v.copy(d.pos).sub(P.pos);
      const dist = _v.length();
      const ang = Math.acos(Math.max(-1, Math.min(1, _v.dot(_f) / Math.max(dist, 1e-3))));
      const score = ang < 0.5 ? ang + (d.radius ? 0.05 : 0) : 10 + dist / 1000;   // drones win ties
      if (score < bestScore) { bestScore = score; best = d; }
    }
    this.target = best;
    this.leadValid = false;
    this.locked = false;
    this.inRange = false;
    if (!best || !P.alive) return;
    const rx = best.pos.x - P.pos.x, ry = best.pos.y - P.pos.y, rz = best.pos.z - P.pos.z;
    const vx = best.vel.x - (p.inherit ? P.vel.x : 0), vy = best.vel.y - (p.inherit ? P.vel.y : 0), vz = best.vel.z - (p.inherit ? P.vel.z : 0);
    const t = interceptTime(rx, ry, rz, vx, vy, vz, p.boltSpeed);
    if (t === null || t > 4) return;
    this.lead.set(P.pos.x + rx + vx * t, P.pos.y + ry + vy * t, P.pos.z + rz + vz * t);
    this.leadValid = true;
    // in reach: a bolt fired now gets there before it fades
    this.inRange = t * p.boltSpeed <= p.boltRange + (best.radius ?? 0);
    _v.copy(this.lead).sub(P.pos).normalize();
    this.locked = this.inRange && p.aimAssist > 0 && Math.acos(Math.min(1, _v.dot(_f))) < p.aimAssist * DEG;
  }
}
