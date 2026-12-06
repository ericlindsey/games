// A sector: the entry gate, stationary targets (buoys, relays, depots) with
// their guard drones, and healing rings. Everything here is fixed in the world,
// so it is the spatial reference that the wrapping rocks and dust can't give:
// fly fast with no drag and you see these go by and fall behind.
//
// Layout is seeded by the sector number, so a restart after dying rebuilds the
// same sector. The gate is at the origin with its axis along +z; the sector lies
// toward −z; the player starts just inside the gate, facing in.
//
// Collision is by simple shapes in world space: spheres and tori (a torus is a
// ring you can fly through). Structures don't move, apart from spinning about
// axes that leave their colliders unchanged.
import * as THREE from 'three';
import { mulberry32 } from './noise.js';
import { glowTexture } from './textures.js';

export const START = new THREE.Vector3(0, 0, -70);
export const KINDS = {
  buoy: { name: 'buoy', hp: 4, radius: 6, guards: 0, score: 50 },
  relay: { name: 'relay', hp: 12, radius: 20, guards: 2, score: 200 },
  depot: { name: 'depot', hp: 30, radius: 48, guards: 3, score: 500 },
};
const GATE_R = 40, RING_R = 14;

let glow = null;
const tex = () => (glow ??= glowTexture(64, 0.2));

function light(color, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(size);
  return s;
}

function materials() {
  return {
    hull: new THREE.MeshStandardMaterial({ color: 0xa4abb3, metalness: 0.35, roughness: 0.55, emissive: 0xffffff, emissiveIntensity: 0 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3d434c, metalness: 0.4, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x1b2a50, metalness: 0.7, roughness: 0.25, emissive: 0x0b1838, emissiveIntensity: 1 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xd9a03a, metalness: 0.2, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 }),
  };
}

// ---------- structure meshes; each returns { group, mats, lights, spin, colliders (local) } ----------

function buoy() {
  const m = materials();
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 5, 14), m.hull);
  const top = new THREE.Mesh(new THREE.ConeGeometry(2, 3, 14), m.dark); top.position.y = 4;
  const bot = new THREE.Mesh(new THREE.ConeGeometry(2, 3, 14), m.dark); bot.position.y = -4; bot.rotation.x = Math.PI;
  const band = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.35, 8, 28), m.accent); band.rotation.x = Math.PI / 2;
  const l = light(new THREE.Color(4, 0.8, 0.3), 5); l.position.y = 6;
  g.add(body, top, bot, band, l);
  return { group: g, mats: [m.hull, m.dark, m.accent], lights: [l], spin: { obj: g, axis: new THREE.Vector3(0, 1, 0), rate: 0.4 },
    colliders: [{ type: 'sphere', c: new THREE.Vector3(), r: 4.5 }] };
}

function relay() {
  const m = materials();
  const g = new THREE.Group();
  const mast = new THREE.Mesh(new THREE.BoxGeometry(2, 34, 2), m.dark);
  const core = new THREE.Mesh(new THREE.BoxGeometry(5, 7, 5), m.hull);
  g.add(mast, core);
  const colliders = [];
  for (const y of [-14, -7, 0, 7, 14]) colliders.push({ type: 'sphere', c: new THREE.Vector3(0, y, 0), r: y === 0 ? 4.5 : 2.5 });
  for (const y of [-9, 9]) for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 0.6), m.dark); arm.position.set(s * 2.5, y, 0);
    const p = new THREE.Mesh(new THREE.BoxGeometry(13, 0.3, 7), m.panel); p.position.set(s * 10.5, y, 0);
    g.add(arm, p);
    colliders.push({ type: 'sphere', c: new THREE.Vector3(s * 7, y, 0), r: 3.6 }, { type: 'sphere', c: new THREE.Vector3(s * 14, y, 0), r: 3.6 });
  }
  const dish = new THREE.Mesh(new THREE.SphereGeometry(5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 3.2), m.hull);
  dish.material.side = THREE.DoubleSide;
  dish.position.set(0, 16, 0); dish.rotation.x = -Math.PI / 2.4;
  const tipT = light(new THREE.Color(4, 0.8, 0.3), 4); tipT.position.y = 18;
  const tipB = light(new THREE.Color(0.6, 2.5, 4), 4); tipB.position.y = -18;
  g.add(dish, tipT, tipB);
  colliders.push({ type: 'sphere', c: new THREE.Vector3(0, 16, 0), r: 4.5 });
  return { group: g, mats: [m.hull, m.dark, m.accent], lights: [tipT, tipB], spin: null, colliders };
}

function depot() {
  const m = materials();
  const g = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 52, 28).rotateX(Math.PI / 2), m.hull);
  const capA = new THREE.Mesh(new THREE.ConeGeometry(11, 8, 28).rotateX(-Math.PI / 2), m.dark); capA.position.z = -30;
  const capB = new THREE.Mesh(new THREE.ConeGeometry(11, 8, 28).rotateX(Math.PI / 2), m.dark); capB.position.z = 30;
  g.add(hub, capA, capB);
  // cargo pods along the hub
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 14), i % 3 === 0 ? m.accent : m.dark);
    box.position.set(Math.cos(a) * 13, Math.sin(a) * 13, i % 2 ? 12 : -14);
    box.rotation.z = a;
    g.add(box);
  }
  // spinning habitat ring on spokes
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(36, 4, 14, 64), m.hull));
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 25, 8), m.dark);
    const a = (i / 4) * Math.PI * 2;
    s.position.set(Math.cos(a) * 23.5, Math.sin(a) * 23.5, 0);
    s.rotation.z = a - Math.PI / 2;
    wheel.add(s);
  }
  g.add(wheel);
  const lights = [];
  for (const z of [-34, 34]) { const l = light(new THREE.Color(0.6, 2.5, 4), 7); l.position.z = z; g.add(l); lights.push(l); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; const l = light(new THREE.Color(4, 0.8, 0.3), 5); l.position.set(Math.cos(a) * 40.5, Math.sin(a) * 40.5, 0); wheel.add(l); lights.push(l); }
  const colliders = [-22, -8, 8, 22].map((z) => ({ type: 'sphere', c: new THREE.Vector3(0, 0, z), r: 13 }));
  colliders.push({ type: 'torus', c: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), R: 36, r: 4.5 });
  return { group: g, mats: [m.hull, m.dark, m.accent], lights, spin: { obj: wheel, axis: new THREE.Vector3(0, 0, 1), rate: 0.12 }, colliders };
}

function gate() {
  const m = materials();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TorusGeometry(GATE_R, 3, 14, 80), m.hull));
  const lights = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const py = new THREE.Mesh(new THREE.BoxGeometry(7, 9, 9), m.dark);
    py.position.set(Math.cos(a) * GATE_R, Math.sin(a) * GATE_R, 0);
    py.rotation.z = a;
    const l = light(new THREE.Color(4, 2.2, 0.4), 6);
    l.position.set(Math.cos(a) * (GATE_R - 6), Math.sin(a) * (GATE_R - 6), 0);
    g.add(py, l);
    lights.push(l);
  }
  const field = new THREE.Mesh(new THREE.CircleGeometry(GATE_R - 3, 64), new THREE.MeshBasicMaterial({
    color: new THREE.Color(1, 0.6, 0.15), transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  g.add(field);
  return { group: g, mats: [m.hull, m.dark], lights, field, spin: null,
    colliders: [{ type: 'torus', c: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), R: GATE_R, r: 5.5 }] };
}

function healRing() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.06, 1.1, 0.35) });
  g.add(new THREE.Mesh(new THREE.TorusGeometry(RING_R, 0.9, 10, 56), mat));
  const lights = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const l = light(new THREE.Color(0.3, 2.2, 0.9), 5);
    l.position.set(Math.cos(a) * RING_R, Math.sin(a) * RING_R, 0);
    g.add(l);
    lights.push(l);
  }
  const field = new THREE.Mesh(new THREE.CircleGeometry(RING_R - 1, 40), new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.3, 1.5, 0.8), transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  g.add(field);
  return { group: g, mat, lights, field, colliders: [{ type: 'torus', c: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), R: RING_R, r: 1.3 }] };
}

const BUILD = { buoy, relay, depot };

// ---------- geometry helpers ----------

const _d = new THREE.Vector3(), _r = new THREE.Vector3();

/** Signed distance from p to a world collider, and the outward normal into `n`. */
function colliderDist(col, p, n) {
  if (col.type === 'sphere') {
    n.copy(p).sub(col.c);
    const l = n.length();
    if (l < 1e-6) n.set(0, 1, 0); else n.multiplyScalar(1 / l);
    return l - col.r;
  }
  _d.copy(p).sub(col.c);
  const h = _d.dot(col.axis);
  _r.copy(_d).addScaledVector(col.axis, -h);
  let rl = _r.length();
  if (rl < 1e-6) { _r.set(1, 0, 0).cross(col.axis); if (_r.lengthSq() < 1e-6) _r.set(0, 1, 0).cross(col.axis); rl = _r.length(); }
  _r.multiplyScalar(col.R / rl);                 // ring point, relative to centre
  n.copy(_d).sub(_r);
  const l = n.length();
  if (l < 1e-6) n.copy(col.axis); else n.multiplyScalar(1 / l);
  return l - col.r;
}

function toWorld(col, obj) {
  obj.updateMatrixWorld(true);
  const c = col.c.clone().applyMatrix4(obj.matrixWorld);
  if (col.type === 'sphere') return { type: 'sphere', c, r: col.r };
  const q = obj.getWorldQuaternion(new THREE.Quaternion());
  return { type: 'torus', c, axis: col.axis.clone().applyQuaternion(q).normalize(), R: col.R, r: col.r };
}

function segDistToPoint(a, b, c) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const cx = c.x - a.x, cy = c.y - a.y, cz = c.z - a.z;
  const l2 = dx * dx + dy * dy + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, (cx * dx + cy * dy + cz * dz) / l2)) : 0;
  return Math.hypot(cx - dx * t, cy - dy * t, cz - dz * t);
}

/** Did the segment a→b pass through the disc of radius `rad` of a ring (centre c, axis)? */
function crossesDisc(a, b, c, axis, rad) {
  const s0 = _d.copy(a).sub(c).dot(axis), s1 = _r.copy(b).sub(c).dot(axis);
  if (s0 === s1 || (s0 > 0) === (s1 > 0) && s0 !== 0 && s1 !== 0) return false;
  const t = s0 / (s0 - s1);
  _d.copy(a).lerp(b, t).sub(c);
  return _d.length() < rad;
}

// ---------- the layout ----------

/** Where things go in sector n (pure apart from the vectors). */
export function layoutFor(n, maxDrones) {
  const rnd = mulberry32(1000 + n * 7919);
  const into = new THREE.Vector3(0, 0, -1);
  const dirIn = (cone) => {
    // a random direction within `cone` radians of −z
    const a = rnd() * Math.PI * 2, c = Math.cos(cone * Math.sqrt(rnd()));
    const s = Math.sqrt(1 - c * c);
    return new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s * 0.7, -c).normalize();
  };
  const kinds = n === 1 ? ['relay'] : n === 2 ? ['depot'] : n === 3 ? ['depot', 'relay'] : n === 4 ? ['depot', 'relay', 'relay'] : ['depot', 'depot', 'relay', 'relay'];
  const buoys = Math.min(5, 2 + Math.floor(n / 2));
  const targets = [];
  const place = (kind, d0, d1, cone, sep) => {
    for (let tries = 0; tries < 60; tries++) {
      const pos = dirIn(cone).multiplyScalar(d0 + rnd() * (d1 - d0));
      if (targets.every((t) => t.pos.distanceTo(pos) > sep + KINDS[t.kind].radius)) {
        targets.push({ kind, pos, rot: new THREE.Euler(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3) });
        return;
      }
    }
  };
  const far = 900 + Math.min(n, 6) * 150;
  for (const k of kinds) place(k, 800, far + 600, 0.9, 450);
  for (let i = 0; i < buoys; i++) place('buoy', 250, far + 300, 1.3, 180);

  // healing rings: one near the gate, one on the way to each relay or depot, and
  // one out on a flank; kept at least 500 m from each other so they are spread
  // through the sector rather than bunched on the axis
  const rings = [];
  const ringAt = (pos, normal) => rings.push({ pos, normal: normal.clone().normalize() });
  ringAt(new THREE.Vector3(30 - rnd() * 60, 20 - rnd() * 40, -320), into);
  const clear = (pos) => rings.every((r) => r.pos.distanceTo(pos) > 500) &&
    targets.every((t) => t.pos.distanceTo(pos) > KINDS[t.kind].radius + 120);
  const tryRing = (make) => {
    for (let tries = 0; tries < 40; tries++) {
      const [pos, normal] = make();
      if (clear(pos)) { ringAt(pos, normal); return; }
    }
  };
  for (const t of targets) {
    if (t.kind === 'buoy') continue;
    tryRing(() => {
      const f = 0.35 + rnd() * 0.5;
      const side = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(120 + rnd() * 280);
      return [t.pos.clone().multiplyScalar(f).add(side), t.pos];
    });
  }
  tryRing(() => {
    const pos = dirIn(1.5).multiplyScalar(600 + rnd() * far * 0.8);
    return [pos, pos];
  });

  // drones: guards for relays and depots, then hunters that come for you from the start
  const guards = [];
  let total = 0;
  targets.forEach((t, i) => {
    for (let g = 0; g < KINDS[t.kind].guards && total < maxDrones; g++, total++) guards.push(i);
  });
  const hunters = Math.max(0, Math.min(n - 1, 4, maxDrones - total));
  return { targets, rings, guards, hunters };
}

export class Level {
  constructor(scene, n, maxDrones) {
    this.scene = scene;
    this.n = n;
    this.root = new THREE.Group();
    scene.add(this.root);
    const L = layoutFor(n, maxDrones);
    this.layout = L;
    this.t = 0;

    // gate
    const gt = gate();
    this.root.add(gt.group);
    this.gate = { ...gt, pos: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), open: false, world: gt.colliders.map((c) => toWorld(c, gt.group)) };

    // targets
    this.targets = L.targets.map((t, i) => {
      const b = BUILD[t.kind]();
      b.group.position.copy(t.pos);
      b.group.rotation.copy(t.rot);
      this.root.add(b.group);
      const k = KINDS[t.kind];
      return { ...b, i, kind: t.kind, pos: t.pos.clone(), vel: new THREE.Vector3(), radius: k.radius, hp: k.hp, maxHp: k.hp, alive: true, flash: 0, alerted: false,
        world: b.colliders.map((c) => toWorld(c, b.group)), blink: Math.random() * 3 };
    });

    // healing rings
    this.rings = L.rings.map((r) => {
      const b = healRing();
      b.group.position.copy(r.pos);
      b.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), r.normal);
      this.root.add(b.group);
      return { ...b, pos: r.pos.clone(), axis: r.normal.clone(), ready: 1, world: b.colliders.map((c) => toWorld(c, b.group)) };
    });

    // where rocks must not be
    this.keepOut = [
      { c: new THREE.Vector3(), r: GATE_R + 40 },
      { c: START.clone(), r: 40 },
      ...this.rings.map((r) => ({ c: r.pos, r: RING_R + 30 })),
      ...this.targets.map((t) => ({ c: t.pos, r: t.radius + 50 })),
    ];
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }

  get targetsLeft() { return this.targets.filter((t) => t.alive).length; }

  setGateOpen(open) {
    this.gate.open = open;
    const c = open ? new THREE.Color(0.4, 4, 1.6) : new THREE.Color(4, 2.2, 0.4);
    for (const l of this.gate.lights) l.material.color.copy(c);
    this.gate.field.material.color.copy(open ? new THREE.Color(0.3, 1.6, 0.8) : new THREE.Color(1, 0.6, 0.15));
  }

  update(dt) {
    this.t += dt;
    const t = this.t;
    for (const tg of this.targets) {
      if (!tg.alive) continue;
      if (tg.spin) tg.spin.obj.rotateOnAxis(tg.spin.axis, tg.spin.rate * dt);
      tg.flash = Math.max(0, tg.flash - dt * 6);
      for (const m of tg.mats) m.emissiveIntensity = tg.flash * 0.8;
      const on = (t + tg.blink) % 1.6 < 0.25;
      for (const l of tg.lights) l.material.opacity = on ? 1 : 0.15;
    }
    for (const r of this.rings) {
      r.ready = Math.min(1, r.ready + dt / 20);                // recharges over 20 s
      const live = r.ready >= 1;
      const k = live ? 1 + 0.25 * Math.sin(t * 4) : 0.08 + 0.2 * r.ready;
      r.mat.color.setRGB(0.06 * k, 1.1 * k, 0.35 * k);
      for (const l of r.lights) l.material.opacity = live ? 1 : 0.1;
      r.field.material.opacity = live ? 0.1 + 0.05 * Math.sin(t * 3) : 0.02;
    }
    this.gate.field.material.opacity = this.gate.open ? 0.18 + 0.08 * Math.sin(t * 3) : 0.05;
    const gOn = this.gate.open || (t % 2) < 1;
    for (const l of this.gate.lights) l.material.opacity = gOn ? 1 : 0.3;
  }

  *colliders() {
    for (const c of this.gate.world) yield [c, null];
    for (const r of this.rings) for (const c of r.world) yield [c, null];
    for (const tg of this.targets) if (tg.alive) for (const c of tg.world) yield [c, tg];
  }

  /** Deepest overlap of a sphere with any structure: { nx, ny, nz, depth } or null. */
  contact(p, rad) {
    let best = null;
    const n = new THREE.Vector3();
    for (const [c] of this.colliders()) {
      const d = colliderDist(c, p, n) - rad;
      if (d < 0 && (!best || -d > best.depth)) best = { nx: n.x, ny: n.y, nz: n.z, depth: -d };
    }
    return best;
  }

  /** Structures within `range` of a point: fn(nx, ny, nz, gap) with the outward normal. */
  near(p, range, fn) {
    const n = new THREE.Vector3();
    for (const [c] of this.colliders()) {
      if (c.type === 'sphere' && p.distanceTo(c.c) - c.r > range) continue;
      const d = colliderDist(c, p, n);
      if (d < range) fn(n.x, n.y, n.z, d);
    }
  }

  /** First structure a bolt segment a→b hits: { target (or null for gate/rings), point } or null. */
  segmentHit(a, b) {
    const len = a.distanceTo(b);
    const steps = Math.max(1, Math.ceil(len / 1.2));
    const n = new THREE.Vector3(), p = new THREE.Vector3();
    let best = null, bestT = 2;
    const test = (cols, tg, boundC, boundR) => {
      if (segDistToPoint(a, b, boundC) > boundR) return;
      for (let s = 1; s <= steps; s++) {
        const tt = s / steps;
        if (tt >= bestT) return;
        p.copy(a).lerp(b, tt);
        for (const c of cols) if (colliderDist(c, p, n) < 0) { best = { target: tg, point: p.clone() }; bestT = tt; return; }
      }
    };
    test(this.gate.world, null, this.gate.pos, GATE_R + 6);
    for (const r of this.rings) test(r.world, null, r.pos, RING_R + 2);
    for (const tg of this.targets) if (tg.alive) test(tg.world, tg, tg.pos, tg.radius + 4);
    return best;
  }

  /** Healing rings the segment a→b flew through (ready ones only); marks them spent. */
  ringsPassed(a, b) {
    const out = [];
    for (const r of this.rings) {
      if (r.ready < 1) continue;
      if (crossesDisc(a, b, r.pos, r.axis, RING_R - 1)) { r.ready = 0; out.push(r); }
    }
    return out;
  }

  gatePassed(a, b) { return crossesDisc(a, b, this.gate.pos, this.gate.axis, GATE_R - 4); }
}
