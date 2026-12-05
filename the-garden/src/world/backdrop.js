// The far country, painted: a ring round the world, beyond the fog, with the
// vale of the Anduin far below in the west, the river shining in it, the green
// lands beyond rising to the White Mountains and the City's white glint; low
// wooded hills north and south; the hills of Emyn Arnen and, far behind them,
// the Ephel Dúath in the east. Painted on a canvas at load in soft strokes.

import * as THREE from 'three';
import { rng } from '../util/noise.js';
import { SUN_DIR, HAZE } from './sky.js';

const R = 2200;            // the ring's radius
const ELEV = 0.2;          // tan of the half-height it spans in elevation (about 11 degrees)
const W = 4096, H = 1024;  // the painting's size

// azimuth a: 0 = south (+Z), PI/2 = east (+X), PI = north, 3PI/2 = west (same as yaw)
const deg = (d) => d * Math.PI / 180;

/** Smooth 1D noise round the circle: periodic in a. */
function ringNoise(seed, octaves = 5) {
  const r = rng(seed), ph = [], amp = [];
  for (let i = 0; i < octaves * 3; i++) { ph.push(r() * Math.PI * 2); amp.push(r()); }
  return (a) => {
    let s = 0, f = 1, w = 0.5, n = 0;
    for (let o = 0; o < octaves; o++) {
      for (let k = 0; k < 3; k++) s += Math.sin(a * f * (2 + k * 1.7) + ph[o * 3 + k]) * w * (0.5 + amp[o * 3 + k] * 0.5) / 3;
      n += w; f *= 2.1; w *= 0.5;
    }
    return s / n;
  };
}

/** Elevation (tan) to the painting's y. */
const yOf = (t) => (0.5 - t / (2 * ELEV)) * H;
const aOf = (x) => x / W * Math.PI * 2;
const angDist = (a, b) => { let d = Math.abs(a - b) % (Math.PI * 2); return d > Math.PI ? Math.PI * 2 - d : d; };
const bump = (a, c, w) => Math.max(0, 1 - (angDist(a, c) / w) ** 2);

function mix(c1, c2, t) { return [c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t]; }
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export function paintBackdrop() {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const r = rng(4242);
  const haze = [HAZE.r * 255, HAZE.g * 255, HAZE.b * 255].map((v) => Math.pow(v / 255, 1 / 2.2) * 255);
  const sunA = Math.atan2(SUN_DIR.x, SUN_DIR.z);

  /**
   * One layer of country: a ridge line (tan of elevation per azimuth), filled down
   * to the bottom, coloured with aerial perspective by distance (`far` 0 near .. 1 haze).
   */
  const layer = (ridge, base, far, o = {}) => {
    const col = mix(base, haze, far);
    const top = [];
    for (let x = 0; x <= W; x += 4) top.push([x, yOf(ridge(aOf(x)))]);
    c.beginPath(); c.moveTo(0, H);
    for (const [x, y] of top) c.lineTo(x, y);
    c.lineTo(W, H); c.closePath();
    const g = c.createLinearGradient(0, Math.min(...top.map((p) => p[1])), 0, H);
    g.addColorStop(0, css(mix(col, haze, o.topHaze ?? 0.05)));
    g.addColorStop(1, css(mix(col, haze, Math.min(1, far + (o.footHaze ?? 0.35)))));
    c.fillStyle = g; c.fill();
    // strokes: dabs along the slopes, lighter on the side toward the sun, for a painted look
    const n = o.strokes ?? 2500;
    for (let i = 0; i < n; i++) {
      const x = r() * W, a = aOf(x), yr = yOf(ridge(a)), y = yr + Math.pow(r(), 1.6) * (o.depth ?? 60);
      if (y > H) continue;
      const lit = Math.cos(a - sunA) * 0.5 + 0.5;
      const tone = mix(mix(col, o.dab ?? col, r() * 0.7), lit > 0.5 ? [255, 236, 200] : [60, 70, 80], Math.abs(lit - 0.5) * (o.contrast ?? 0.25));
      c.fillStyle = css(mix(tone, haze, far * 0.7 + (y - yr) / H * 0.6), 0.18 + r() * 0.25);
      const w = (o.dabW ?? 10) * (0.5 + r()), h = w * (0.25 + r() * 0.3);
      c.beginPath(); c.ellipse(x, y, w, h, (r() - 0.5) * 0.4, 0, Math.PI * 2); c.fill();
    }
    // trees on the ridge: tiny upright dabs breaking the skyline
    if (o.trees) {
      for (let i = 0; i < o.trees; i++) {
        const x = r() * W, a = aOf(x);
        if (o.treeWhere && !o.treeWhere(a)) continue;
        const y = yOf(ridge(a)) + 2, h = (o.treeH ?? 6) * (0.6 + r() * 0.8);
        c.fillStyle = css(mix(mix(col, [40, 55, 40], 0.35), haze, far * 0.9), 0.6 + r() * 0.3);
        c.beginPath(); c.ellipse(x, y - h * 0.5, h * (r() < 0.3 ? 0.18 : 0.4), h * 0.6, 0, 0, Math.PI * 2); c.fill();
      }
    }
  };

  const n = (s) => ringNoise(s);
  // the White Mountains far across the river, west-north-west: blue in the haze
  const mtn = n(11), mtn2 = n(12);
  const mtn3 = n(21);
  const peaks = (a) => 0.022 * Math.pow(1 - Math.abs(mtn2(a * 11)), 3) + 0.012 * Math.pow(1 - Math.abs(mtn3(a * 27)), 4);
  const whiteMtns = (a) => -0.004 + bump(a, deg(292), deg(34)) * (0.036 + 0.018 * mtn(a * 3) + peaks(a))
    + bump(a, deg(252), deg(22)) * (0.012 + 0.008 * mtn(a * 4) + peaks(a) * 0.5);
  layer(whiteMtns, [92, 108, 140], 0.42, { strokes: 2500, dab: [150, 165, 195], depth: 50, contrast: 0.5, footHaze: 0.55, topHaze: 0 });
  // snow on the peaks
  for (let x = 0; x < W; x += 1) {
    const a = aOf(x), t = whiteMtns(a);
    if (t > 0.045 && r() < 0.7) { const y = yOf(t); c.fillStyle = css([236, 238, 245], 0.35 + r() * 0.3); c.fillRect(x, y, 1.5, 2 + r() * (t - 0.04) * 700); }
  }
  // the Ephel Dúath, far east over the hills: grey-violet, jagged, no longer menacing
  const eph = n(13), eph2 = n(14);
  layer((a) => -0.01 + bump(a, deg(95), deg(65)) * (0.045 + 0.02 * eph(a * 4) + 0.012 * Math.abs(eph2(a * 14))), [95, 90, 110], 0.62, { strokes: 800, depth: 30 });
  // the Emyn Muil, low and grey in the north
  layer((a) => -0.008 + bump(a, deg(175), deg(35)) * (0.012 + 0.006 * n(15)(a * 6)), [110, 115, 110], 0.7, { strokes: 400, depth: 20 });
  // the green lands beyond the river (Pelennor, Lebennin): a long low rise
  const lands = n(16);
  layer((a) => -0.02 + bump(a, deg(270), deg(80)) * (0.008 + 0.004 * lands(a * 5)), [120, 140, 95], 0.5, { strokes: 2500, dab: [150, 165, 110], depth: 70, trees: 1200, treeH: 3, treeWhere: (a) => bump(a, deg(270), deg(80)) > 0 });
  // the city: a white glint on the mountain's knee
  {
    const a = deg(297), x = a / (Math.PI * 2) * W, y = yOf(whiteMtns(a) * 0.45 - 0.004);
    c.fillStyle = css([248, 246, 240], 0.9);
    for (let i = 0; i < 7; i++) c.fillRect(x - 6 + i * 2, y - i * 1.2, 3, 3 + i * 1.2);
    c.fillRect(x + 2, y - 14, 2, 8); // the tower
  }
  // the vale floor and the river, far below in the west: drawn as its own band
  const vale = (a) => -0.035 - 0.004 * n(17)(a * 3);
  layer((a) => bump(a, deg(260), deg(95)) > 0 ? vale(a) + bump(a, deg(260), deg(95)) * 0 : -0.5, [110, 130, 90], 0.42, { strokes: 3500, dab: [140, 160, 100], depth: 50, trees: 1500, treeH: 2.5, treeWhere: (a) => bump(a, deg(260), deg(95)) > 0 });
  { // the river: a shining ribbon meandering across the vale floor
    const rv = n(18);
    c.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      c.beginPath();
      for (let x = 0; x <= W; x += 3) {
        const a = aOf(x);
        const k = bump(a, deg(262), deg(80));
        if (k <= 0) continue;
        const t = vale(a) - 0.004 - 0.012 * (0.5 + 0.5 * rv(a * 4)) * k;
        const y = yOf(t);
        if (c.__started !== pass) { c.moveTo(x, y); c.__started = pass; } else c.lineTo(x, y);
      }
      c.strokeStyle = pass ? css([235, 236, 228], 0.65) : css([170, 185, 195], 0.75);
      c.lineWidth = pass ? 1.2 : 3.2;
      c.stroke();
    }
  }
  // the near hills round about: wooded, warm, many trees on their skylines
  const near1 = n(19), near2 = n(20);
  layer((a) => {
    const west = bump(a, deg(262), deg(70));
    const eastHills = bump(a, deg(80), deg(85));
    return -0.06 * west - 0.02 + eastHills * (0.055 + 0.02 * near1(a * 3)) + (1 - west) * (0.012 + 0.01 * near1(a * 5)) - 0.004;
  }, [86, 104, 62], 0.3, { strokes: 5000, dab: [70, 95, 50], depth: 110, contrast: 0.4, trees: 5000, treeH: 7, footHaze: 0.15 });
  layer((a) => {
    const west = bump(a, deg(265), deg(55));
    return -0.11 * west - 0.03 + (1 - west) * (0.0 + 0.012 * near2(a * 6)) + bump(a, deg(85), deg(70)) * 0.04;
  }, [72, 92, 52], 0.18, { strokes: 6000, dab: [60, 85, 40], depth: 140, contrast: 0.45, trees: 6000, treeH: 10, footHaze: 0.08 });

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** The ring, centred on the garden, beyond the fog. */
export function makeBackdrop(scene) {
  const tex = paintBackdrop();
  const seg = 128, g = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2;
    for (const k of [0, 1]) {
      const t = k ? ELEV : -ELEV;
      pos.push(Math.sin(a) * R, t * R, Math.cos(a) * R);
      uv.push(i / seg, k ? 1 : 0);
    }
  }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  tex.flipY = true;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(g, mat);
  ring.renderOrder = -5;
  ring.frustumCulled = false;
  scene.add(ring);
  return ring;
}
