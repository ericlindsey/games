// Tunables. Pure.

export const VERSION = '0.1.1';
export const SEED = 1419; // the year the war ended, by the reckoning of the Shire

export const PLAYER = {
  radius: 0.3,
  walk: 2.4,          // m/s
  run: 4.8,
  turn: 10,           // how fast she turns to face where she walks (1/s)
  reach: 2.2,         // how near a plant must be to work on it
  stepHeight: 0.45,
  maxSlope: 1.0,      // rise over run she can walk up
};

export const BASKET = { plants: 8, seeds: 30 };

/** Quality levels: picked at start from the device, changeable in the menu. */
export const QUALITY = {
  low: { pixelRatio: 1, shadow: 1024, shadowRange: 28, atlas: 128, detail: 0.6, treeNear: 60, shrubNear: 24, herbNear: 18, grass: 0.5, grassRange: 18, impostor: 128, antialias: false },
  medium: { pixelRatio: 1.5, shadow: 2048, shadowRange: 40, atlas: 256, detail: 0.85, treeNear: 90, shrubNear: 34, herbNear: 26, grass: 0.8, grassRange: 26, impostor: 192, antialias: true },
  high: { pixelRatio: 2, shadow: 4096, shadowRange: 55, atlas: 256, detail: 1, treeNear: 130, shrubNear: 46, herbNear: 34, grass: 1, grassRange: 34, impostor: 256, antialias: true },
};

/** Game time: plants grow while she is in the garden, and a little while she is away. */
export const TIME = {
  offlineCap: 30 * 60, // seconds of growth credited for time away, at most
  offlineRate: 0.5,    // away time counts at half
  saveEvery: 15,
};
