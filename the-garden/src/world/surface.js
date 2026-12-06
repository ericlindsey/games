// Textures painted in code for the ground, stone and marble: small tiling
// detail maps (colour grain and a matching normal map), never downloaded.

import * as THREE from 'three';
import { rng } from '../util/noise.js';

/** Tiling value noise on a canvas-sized grid. */
function tileNoise(S, period, seed) {
  const r = rng(seed), g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (x, y) => {
    const fx = x / S * period, fy = y / S * period, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const at = (a, b) => g[((b % period + period) % period) * period + ((a % period + period) % period)];
    const ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
    return (at(ix, iy) * (1 - ux) + at(ix + 1, iy) * ux) * (1 - uy) + (at(ix, iy + 1) * (1 - ux) + at(ix + 1, iy + 1) * ux) * uy;
  };
}

function fromHeight(S, height, colour, strength, srgb = true) {
  const col = new Uint8Array(S * S * 4), nor = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, k = i * 4;
    const c = colour(x, y, height[i]);
    col[k] = c[0]; col[k + 1] = c[1]; col[k + 2] = c[2]; col[k + 3] = 255;
    const hx = height[y * S + (x + 1) % S] - height[y * S + (x + S - 1) % S];
    const hy = height[((y + 1) % S) * S + x] - height[((y + S - 1) % S) * S + x];
    let nx = -hx * strength, ny = -hy * strength, nz = 1; const l = Math.hypot(nx, ny, nz);
    nor[k] = (nx / l * 0.5 + 0.5) * 255; nor[k + 1] = (ny / l * 0.5 + 0.5) * 255; nor[k + 2] = (nz / l * 0.5 + 0.5) * 255; nor[k + 3] = 255;
  }
  const mk = (d, s) => {
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    if (s) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: mk(col, srgb), normal: mk(nor, false) };
}

/** Ground grain: soil crumbs, small stones and blades, near white (tinted by vertex colour). */
export function groundTextures(S = 512) {
  const n1 = tileNoise(S, 8, 1), n2 = tileNoise(S, 32, 2), n3 = tileNoise(S, 96, 3), r = rng(5);
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = n1(x, y) * 0.3 + n2(x, y) * 0.35 + n3(x, y) * 0.35;
  // pebbles
  for (let i = 0; i < 900; i++) {
    const cx = r() * S, cy = r() * S, rad = 1 + r() * 3.5;
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = Math.hypot(x, y) / rad;
      if (d < 1) { const k = ((Math.floor(cy + y) % S + S) % S) * S + ((Math.floor(cx + x) % S + S) % S); h[k] = Math.max(h[k], 0.75 + (1 - d * d) * 0.25); }
    }
  }
  return fromHeight(S, h, (x, y, v) => {
    const g = 150 + v * 105;
    return [g, g * 0.98, g * 0.92];
  }, 3);
}

/** Marble: cream with grey veins wandering through, a fine grain. */
export function marbleTextures(S = 512) {
  const n1 = tileNoise(S, 4, 11), n2 = tileNoise(S, 16, 12), n3 = tileNoise(S, 64, 13);
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const w = n1(x, y) * 3 + n2(x, y) * 1.2;
    const vein = Math.pow(Math.abs(Math.sin((x / S * 3 + y / S * 1 + w) * Math.PI)), 18);
    h[y * S + x] = 0.85 - vein * 0.2 + n3(x, y) * 0.12 + n2(x, y) * 0.08;
  }
  return fromHeight(S, h, (x, y, v) => {
    const k = 0.84 + v * 0.18;
    return [236 * k, 230 * k, 216 * k];
  }, 0.6);
}

/** Weathered limestone: blotched, pitted, with lichen spots. */
export function stoneTextures(S = 512) {
  const n1 = tileNoise(S, 6, 21), n2 = tileNoise(S, 24, 22), n3 = tileNoise(S, 80, 23), r = rng(24);
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = n1(x, y) * 0.35 + n2(x, y) * 0.35 + n3(x, y) * 0.3;
  const lichen = new Float32Array(S * S);
  for (let i = 0; i < 160; i++) {
    const cx = r() * S, cy = r() * S, rad = 2 + r() * 9;
    for (let y = -10; y <= 10; y++) for (let x = -10; x <= 10; x++) {
      if (Math.hypot(x, y) < rad * (0.7 + 0.3 * n3(cx + x, cy + y))) lichen[((Math.floor(cy + y) % S + S) % S) * S + ((Math.floor(cx + x) % S + S) % S)] = 1;
    }
  }
  return fromHeight(S, h, (x, y, v) => {
    const i = y * S + x, k = 0.72 + v * 0.38;
    let c = [210 * k, 202 * k, 186 * k];
    if (lichen[i]) c = [c[0] * 0.92 + 14, c[1] * 0.95 + 18, c[2] * 0.75];
    return c;
  }, 4);
}
