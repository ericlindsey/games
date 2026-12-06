// Drawing many plants: they are merged, cell by cell, into one mesh per
// material, so the whole land costs a few dozen draw calls. Cells near the
// player are built (a few per frame while walking), far ones are hidden and in
// time let go. A cell is rebuilt when a plant in it changes (dug up, grown a
// stage, a weed pulled).

import * as THREE from 'three';
import { plantGeometry, mergePlants } from './library.js';
import { plantMeshes } from './materials.js';

function releaseArray() { this.array = null; }

export class PlantLayer {
  /**
   * `items`: [{ id, variant, stage, x, y, z, rot, scale, wild }]; `cell` size in
   * metres; `near` the distance a cell is drawn within; `shadows` whether it casts.
   */
  constructor(scene, mats, { cell, near, shadows = true, name = 'plants', imp = null, far = 0 }) {
    this.scene = scene; this.mats = mats; this.cellSize = cell; this.near = near; this.shadows = shadows; this.name = name;
    this.imp = imp; this.far = far; this.impDirty = true; // beyond `near`, out to `far`, drawn as impostor cards
    this.cells = new Map();
    this.group = new THREE.Group();
    this.group.name = name;
    scene.add(this.group);
    this.queue = [];
  }

  keyOf(x, z) { return Math.floor(x / this.cellSize) + ',' + Math.floor(z / this.cellSize); }

  /** Replace all items. */
  setItems(items) {
    for (const c of this.cells.values()) this.dropMeshes(c);
    this.cells.clear();
    for (const it of items) this.add(it, false);
  }

  add(it, dirty = true) {
    const k = this.keyOf(it.x, it.z);
    let c = this.cells.get(k);
    if (!c) {
      const [cx, cz] = k.split(',').map(Number);
      c = { key: k, items: [], meshes: [], built: false, dirty: true, cx: (cx + 0.5) * this.cellSize, cz: (cz + 0.5) * this.cellSize };
      this.cells.set(k, c);
    }
    c.items.push(it);
    it.cell = c;
    if (dirty) this.markDirty(c);
    return it;
  }

  remove(it) {
    const c = it.cell;
    if (!c) return;
    const i = c.items.indexOf(it);
    if (i >= 0) c.items.splice(i, 1);
    it.cell = null;
    this.markDirty(c);
  }

  /** Something about this item changed (stage, removal flag): rebuild its cell. */
  touch(it) { if (it.cell) this.markDirty(it.cell); }

  markDirty(c) { c.dirty = true; this.impDirty = true; if (c.built && !this.queue.includes(c)) this.queue.unshift(c); }

  dropMeshes(c) {
    for (const m of c.meshes) { this.group.remove(m); m.geometry.dispose(); }
    c.meshes = []; c.built = false;
  }

  build(c) {
    this.dropMeshes(c);
    const list = [];
    for (const it of c.items) {
      if (it.hidden) continue;
      // no two alike: each a little taller or shorter than the next, by where it
      // stands (not where far plants are photographs, which must match)
      const stretch = this.imp ? 1 : 1 + 0.09 * Math.sin(it.x * 12.9898 + it.z * 78.233) * Math.cos(it.x * 4.1 - it.z * 7.7);
      list.push({ geo: plantGeometry(it.id, it.variant, it.stage, it.wild !== false), x: it.x, y: it.y, z: it.z, rot: it.rot, scale: it.scale, tint: it.tint, stretch });
    }
    if (list.length) {
      const merged = mergePlants(list);
      c.meshes = plantMeshes(merged, this.mats, this.shadows);
      for (const m of c.meshes) {
        m.matrixAutoUpdate = false; m.updateMatrix(); this.group.add(m);
        // once on the GPU, let go of the copy in memory (bounds are already worked out):
        // a phone's browser counts both, and runs out
        for (const at of [...Object.values(m.geometry.attributes), m.geometry.index]) at.onUpload(releaseArray);
      }
    }
    c.built = true; c.dirty = false;
  }

  /**
   * Show cells within reach of (px, pz), hide the rest. Builds at most `budgetMs`
   * worth per call (all at once when `budgetMs` is Infinity).
   */
  update(px, pz, budgetMs = 4) {
    const t0 = performance.now(), near = this.near, want = [];
    for (const c of this.cells.values()) {
      const d = Math.hypot(c.cx - px, c.cz - pz) - this.cellSize * 0.7;
      const show = d < near;
      if (show && (!c.built || c.dirty)) want.push([d, c]);
      for (const m of c.meshes) m.visible = show;
      if (!show && c.built && d > near * 1.6 + 30) this.dropMeshes(c);
      c.d = d;
      if (c.shown !== show) { c.shown = show; this.impDirty = true; }
    }
    // dirty cells already shown first (a change she made), then the nearest new ones
    want.sort((a, b) => (a[1].built ? -1 : 0) - (b[1].built ? -1 : 0) || a[0] - b[0]);
    for (const [, c] of want) {
      this.build(c);
      for (const m of c.meshes) m.visible = true;
      this.impDirty = true;
      if (performance.now() - t0 > budgetMs) break;
    }
    if (this.imp && this.impDirty) this.refillImpostors();
    return want.length;
  }

  /** Cards for every plant in a cell that is far, or near but not yet built. */
  refillImpostors() {
    const list = [];
    for (const c of this.cells.values()) {
      if (c.d > this.far || (c.shown && c.built)) continue;
      for (const it of c.items) if (!it.hidden) list.push(it);
    }
    this.imp.set(list);
    this.impDirty = false;
  }

  /** Items within r of (x, z), nearest first. */
  near_(x, z, r) {
    const out = [], cs = this.cellSize;
    for (let i = Math.floor((x - r) / cs); i <= Math.floor((x + r) / cs); i++) for (let j = Math.floor((z - r) / cs); j <= Math.floor((z + r) / cs); j++) {
      const c = this.cells.get(i + ',' + j);
      if (!c) continue;
      for (const it of c.items) { if (it.hidden) continue; const d = Math.hypot(it.x - x, it.z - z); if (d < r) out.push([d, it]); }
    }
    return out.sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  }

  stats() {
    let tris = 0, meshes = 0;
    for (const c of this.cells.values()) for (const m of c.meshes) if (m.visible) { tris += m.geometry.index.count / 3; meshes++; }
    return { tris, meshes };
  }
}
