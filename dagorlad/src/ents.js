// The Ents: three figures built from primitives, who stride to where work is
// asked for and do it when they get there. Seen from the height of the map they
// are specks, so each carries a name label (drawn by main.js).
//
// Ents are not hasty, but the years here pass in seconds, so they cover the
// ground quickly: any errand takes a second or two whatever the distance.

import * as THREE from 'three';

const BARK = new THREE.MeshStandardMaterial({ color: 0x5a4532, roughness: 0.95 });
const BARK2 = new THREE.MeshStandardMaterial({ color: 0x6b6150, roughness: 0.95 });
const MOSS = new THREE.MeshStandardMaterial({ color: 0x5f6e3a, roughness: 1 });
const LEAF = new THREE.MeshStandardMaterial({ color: 0x4f7a2e, roughness: 0.9 });
const BERRY = new THREE.MeshStandardMaterial({ color: 0xb8442c, roughness: 0.6 });

function limb(len, r0, r1, mat) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 7);
  g.translate(0, -len / 2, 0); // pivot at the top
  return new THREE.Mesh(g, mat);
}

/** One Ent figure. `kind`: 'old' (grey-bearded, broad), 'rowan' (tall, slender, berries), 'oak' (stout). */
function figure(kind) {
  const tall = kind === 'rowan' ? 1.15 : kind === 'oak' ? 0.95 : 1;
  const broad = kind === 'rowan' ? 0.75 : kind === 'oak' ? 1.25 : 1;
  const bark = kind === 'rowan' ? BARK2 : BARK;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hip = 2.1 * tall;
  const legs = [-0.32, 0.32].map((x) => {
    const l = limb(hip, 0.26 * broad, 0.2 * broad, bark);
    l.position.set(x * broad, hip, 0);
    const foot = new THREE.Mesh(new THREE.ConeGeometry(0.34 * broad, 0.3, 6), bark);
    foot.position.y = -hip + 0.1;
    l.add(foot);
    root.add(l);
    return l;
  });
  const torsoH = 2.2 * tall;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * broad, 0.55 * broad, torsoH, 8), bark);
  torso.position.y = hip + torsoH / 2;
  body.add(torso);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * broad, 0.38 * broad, 0.8, 7), bark);
  head.position.y = hip + torsoH + 0.38;
  body.add(head);
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.34 * broad, 1.3, 7), kind === 'old' ? MOSS : bark);
  beard.rotation.x = Math.PI;
  beard.position.set(0, hip + torsoH - 0.2, 0.3 * broad);
  body.add(beard);
  for (let i = 0; i < 6; i++) { // leafy twigs on the crown
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28 + (i % 3) * 0.06, 0), LEAF);
    const a = (i / 6) * Math.PI * 2;
    blob.position.set(Math.cos(a) * 0.3 * broad, hip + torsoH + 0.85 + (i % 2) * 0.2, Math.sin(a) * 0.3 * broad);
    body.add(blob);
    if (kind === 'rowan' && i % 2 === 0) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), BERRY);
      b.position.copy(blob.position).add(new THREE.Vector3(0.12, -0.15, 0.1));
      body.add(b);
    }
  }
  const arms = [-1, 1].map((side) => {
    const a = limb(2.0 * tall, 0.17 * broad, 0.11 * broad, bark);
    a.position.set(side * 0.55 * broad, hip + torsoH - 0.25, 0);
    a.rotation.z = side * 0.18;
    for (let i = 0; i < 3; i++) { // twig fingers
      const f = limb(0.5, 0.05, 0.02, bark);
      f.position.y = -2.0 * tall;
      f.rotation.z = (i - 1) * 0.5;
      a.add(f);
    }
    body.add(a);
    return a;
  });
  root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return { root, body, legs, arms, height: hip + torsoH + 1.2 };
}

export class Ents {
  constructor(scene, heightAt, cellToWorld, half, cell) {
    this.heightAt = heightAt;
    this.cellToWorld = cellToWorld;
    this.half = half;
    this.cell = cell;
    this.list = [
      { name: 'Treebeard', kind: 'old' },
      { name: 'Quickbeam', kind: 'rowan' },
      { name: 'Barkmantle', kind: 'oak' },
    ].map((e, i) => {
      const f = figure(e.kind);
      scene.add(f.root);
      return { ...e, ...f, pos: new THREE.Vector3(), dest: null, task: null, work: 0, phase: i, idle: 0, i };
    });
  }

  /** Stand them about a cell, facing south-east. */
  place(cx, cy) {
    this.list.forEach((e, i) => {
      const [x, z] = this.cellToWorld(cx + (i - 1) * 3, cy + (i % 2) * 2);
      e.pos.set(x, 0, z);
      e.root.rotation.y = Math.PI * 0.75;
      e.dest = null; e.task = null; e.work = 0;
    });
  }

  /** Send the nearest free Ent (or the one with least to do) to a cell; `done` runs when the work is finished. */
  send(cx, cy, done) {
    const [x, z] = this.cellToWorld(cx, cy);
    const free = this.list.filter((e) => !e.task);
    const pool = free.length ? free : this.list;
    let best = pool[0], bd = Infinity;
    for (const e of pool) { const d = Math.hypot(e.pos.x - x, e.pos.z - z); if (d < bd) { bd = d; best = e; } }
    if (best.task && best.task.done) best.task.done(); // finish the old errand at once rather than lose it
    best.task = { x, z, done };
    best.dest = new THREE.Vector3(x, 0, z);
    best.speed = Math.max(12, bd / 1.6);
    best.work = 0;
    return best;
  }

  /** Idle Ents wander to spots the planner chose (cells), so the land is seen being worked. */
  follow(spots) {
    for (const e of this.list) {
      if (e.task || e.idle > 0 || !spots.length) continue;
      const s = spots[e.i % spots.length];
      this.send(s[0], s[1], null);
      e.idle = 1.5 + e.i * 0.4;
    }
  }

  update(dt) {
    for (const e of this.list) {
      e.idle -= dt;
      let moving = false;
      if (e.dest) {
        const dx = e.dest.x - e.pos.x, dz = e.dest.z - e.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.5) {
          e.dest = null;
          e.work = 1.1;
        } else {
          const step = Math.min(d, e.speed * dt);
          e.pos.x += (dx / d) * step; e.pos.z += (dz / d) * step;
          const want = Math.atan2(dx, dz);
          let turn = want - e.root.rotation.y;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          e.root.rotation.y += turn * Math.min(1, dt * 8);
          e.phase += dt * Math.min(9, 2.2 + e.speed * 0.12);
          moving = true;
        }
      } else if (e.work > 0) {
        e.work -= dt;
        e.phase += dt * 3;
        if (e.work <= 0 && e.task) { const t = e.task; e.task = null; if (t.done) t.done(); }
      }
      const s = Math.sin(e.phase * 2);
      const swing = moving ? 0.55 : 0;
      e.legs[0].rotation.x = s * swing;
      e.legs[1].rotation.x = -s * swing;
      e.arms[0].rotation.x = -s * swing * 0.7 + (e.work > 0 ? -1.1 + Math.sin(e.phase * 3) * 0.4 : 0);
      e.arms[1].rotation.x = s * swing * 0.7 + (e.work > 0 ? -1.1 - Math.sin(e.phase * 3) * 0.4 : 0);
      e.body.position.y = moving ? Math.abs(s) * 0.15 : 0;
      e.body.rotation.x = e.work > 0 ? 0.35 : moving ? 0.08 : 0;
      const [cx, cy] = [(e.pos.x + this.half) / this.cell, (e.pos.z + this.half) / this.cell];
      e.pos.y = this.heightAt(cx, cy);
      e.root.position.copy(e.pos);
    }
  }
}
