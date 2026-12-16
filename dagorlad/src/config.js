// Version, quality levels and the look. Pure.

export const VERSION = '0.1.0'; // bump with every ?v= in index.html (the unit test checks)

// treeWindow: cells a side round the camera where trees are drawn one by one
// (beyond it the ground shows their canopy colour); terrain: mesh segments a side.
export const QUALITY = {
  high: { treeWindow: 512, terrain: 512, pixelRatio: 2 },
  medium: { treeWindow: 256, terrain: 384, pixelRatio: 1.5 },
  low: { treeWindow: 160, terrain: 256, pixelRatio: 1 },
};

export function pickQuality(search) {
  const q = new URLSearchParams(search).get('quality');
  if (q && QUALITY[q]) return q;
  return matchMedia('(pointer: coarse)').matches ? 'medium' : 'high';
}

// The sun: low in the south-west, afternoon. Unit vector toward it (x east, y up, z south).
const el = 0.42, az = 3.9; // radians: elevation, and azimuth from north toward east
export const SUN = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];

// Sky and haze (sRGB), from the ashen sky of the war's end to a clear one as the land heals.
export const SKY = {
  ashen: { zenith: [0.30, 0.29, 0.29], horizon: [0.55, 0.49, 0.43], fog: [0.50, 0.45, 0.40] },
  clear: { zenith: [0.30, 0.47, 0.72], horizon: [0.72, 0.78, 0.82], fog: [0.66, 0.72, 0.77] },
};
