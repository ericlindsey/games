// Where everything in the station goes, from the parameters. Pure: no Three.js,
// so it runs in the unit tests. Deterministic (seeded), so the same design
// always grows the same trees.

const TAU = Math.PI * 2;
const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Tree species. rx, ry: crown half-width and half-height relative to the
 * tree's size; leaf: foliage tint (multiplies the leaf texture); bark: trunk tint.
 */
export const SPECIES = [
  { name: 'oak', weight: 0.24, rx: 1.0, ry: 0.85, leaf: [0.085, 0.17, 0.04], bark: [1, 1, 1] },
  { name: 'poplar', weight: 0.14, rx: 0.5, ry: 1.6, leaf: [0.065, 0.15, 0.05], bark: [1.1, 1.1, 1.0] },
  { name: 'pine', weight: 0.16, rx: 0.72, ry: 1.45, leaf: [0.03, 0.085, 0.05], bark: [0.9, 0.75, 0.7], cone: true },
  { name: 'willow', weight: 0.12, rx: 0.95, ry: 0.75, leaf: [0.10, 0.15, 0.085], bark: [0.8, 0.65, 0.6] },
  { name: 'lime', weight: 0.18, rx: 0.8, ry: 1.0, leaf: [0.15, 0.24, 0.05], bark: [2.2, 2.1, 2.0] },
  { name: 'maple', weight: 0.16, rx: 1.05, ry: 0.9, leaf: [0.045, 0.15, 0.085], bark: [1, 0.9, 0.85] },
];

function pickSpecies(u) {
  let acc = 0;
  for (let i = 0; i < SPECIES.length; i++) { acc += SPECIES[i].weight; if (u < acc) return i; }
  return 0;
}

/** Where the windows, spokes, ribs, lamps and trees go. */
export function computeLayout(p) {
  const R = p.diameter / 2;
  const H = Math.min(p.deck, R * 0.8);
  const HW = p.width / 2;
  const rc = R - H;

  // Ceiling: one skylight running all the way round the ring over the middle of
  // the deck, framed every ~15 m (where the ribs are), closed over each town
  // round a spoke. The slider is the share of ceiling area that is glass. Bays
  // and glazing bars are widely spaced so that from outside they don't beat
  // against the pixel grid (moiré).
  const bay = clampN(H * 0.75, 6, 15);
  const ceilN = Math.max(4, Math.round((TAU * rc) / bay));
  const ceilFill = p.ceilGlass > 0 ? 0.95 : 0;
  const ceilHalfZ = ceilFill ? Math.max(0, Math.min(HW - 0.8, (HW * p.ceilGlass) / 100 / ceilFill)) : 0;
  const zShare = HW > 0 ? ceilHalfZ / HW : 0;

  // Side walls: a band from sill to near the ceiling, two windows per rib bay,
  // so every rib stands on a pier between windows.
  const sideLo = Math.min(0.9, H * 0.15);
  const sideHi = H - Math.min(0.6, H * 0.1);
  const sideN = ceilN * 2;
  const hShare = (sideHi - sideLo) / H;
  const sideFill = hShare > 0 ? clampN(p.sideGlass / 100 / hShare / 0.93, 0, 0.93) : 0;

  // Ribs: a beam under the ceiling and a post down each wall at every frame
  const ribN = ceilN;
  const ribD = clampN(H * 0.05, 0.15, 0.6);
  const ribW = clampN(H * 0.03, 0.15, 0.5);

  // Hub: small, so its floor is nearly weightless (g × hubR / R), but never so
  // small that the lift cars standing in it (each rises until its floor is
  // flush with the hub's wall) come near each other. Each spoke is a pair of
  // square glass lift shafts from the floor up to the hub, about 50 m apart
  // along the axis (nearer the walls on narrow rings, side by side on the
  // narrowest), one car in each. The two cars run as a counterweighted pair:
  // one goes up as the other comes down, so there is always a car at each end.
  const carHalf = 1.5;                              // the car is 3 m square
  const carH = clampN(H - 0.4, 2.2, 3);
  const shaftHalf = carHalf + 0.4;                  // each shaft is square
  const carZ = Math.max(shaftHalf + 0.3, Math.min(25, HW - shaftHalf - 1.5));   // each shaft's axial offset (±)
  const spokeTry = clampN(Math.round((TAU * R) / 160), 3, 12);
  // the cars' tops (at hubR − carH) at least 3 m apart between neighbouring spokes
  const hubMin = Math.max(6, carH + (carHalf + 1.5) / Math.sin(Math.PI / spokeTry));
  const hubBig = Math.max(clampN(R * 0.03, 3, 30), hubMin);
  const hasSpokes = rc > hubBig + carH + 2 && HW > carZ + shaftHalf + 0.5;
  const hubR = hasSpokes ? hubBig : clampN(R * 0.03, 3, 30);
  const hubHalfL = HW * 1.15 + hubR * 0.4;
  const spokeN = hasSpokes ? spokeTry : 0;
  const carUp = true;                               // (the hub is always big enough for a car to stand in it)
  const liftTravel = hasSpokes ? R - hubR : 0;     // car floor: R at the bottom, flush with the hub's wall at the top
  const spokeR = shaftHalf;                         // (kept for the shader's spoke tests)

  // Towns: round each lift, offices and shops on either side of a boulevard,
  // a plaza at the lift; the parks with the skylight lie between the towns.
  const spacing = spokeN ? (TAU * R) / spokeN : 0;
  const town = spokeN > 0 && HW >= 10 && H >= 4.5;
  const zoneHalf = !spokeN ? 0 : town ? clampN(spacing * 0.18, 25, 120) : shaftHalf + 4;
  const zoneAng = zoneHalf / R;
  // the plaza round the lifts: open floor, and in each side wall one tall window
  const plaza = town ? Math.min(zoneHalf * 0.3, shaftHalf + 22) : 0;
  const buildings = town ? layoutBuildings(R, H, HW, zoneHalf, plaza) : [];
  const streetHW = town ? clampN(HW * 0.16, 4, 10) : 0;
  const inZone = (ang) => spokeN > 0 && Math.abs(spokeOffset(ang, spokeN)) < zoneAng;

  // The deck: path, flower beds either side, lawn, steel strip by the walls
  const pathHW = Math.min(2.0, HW * 0.3);
  const bedW = HW >= 6 ? Math.min(1.2, HW * 0.1) : 0;
  const edgeIn = HW - Math.min(2.0, HW * 0.2);

  // Lamps every ~12 m, alternating sides, with a bench opposite each (none in the towns)
  let lampN = 0, lampZ = 0, lampH = 0;
  if (bedW >= 0.8 && H >= 3.5) {
    lampN = Math.max(2, 2 * Math.floor((TAU * R) / 24));       // one every ~12 m
    lampZ = pathHW + bedW * 0.5;
    lampH = Math.min(3.6, H - 0.6);
  }

  // Trees: rows either side of the path (more rows on a wide deck), species
  // and size varied per tree, jittered so they don't stand on a grid.
  const trees = [];
  let treeN = 0, treeRows = 0, crownH = 0;
  if (HW >= 6 && H >= 4.2) {
    const s = clampN((H - 2) / 5.2, 0.55, 2.8);
    const base = 1.5 * s;
    const spacing = Math.max(9, base * 6.5);
    const firstZ = pathHW + bedW + 0.6 + base * 1.1;
    const rowGap = base * 4.5;
    const perSide = clampN(Math.floor((edgeIn - 1 - base - firstZ) / rowGap) + 1, 1, 3);
    treeRows = perSide * 2;
    // at most ~600 trees in all: big rings space them out instead
    treeN = Math.max(6, Math.min(Math.round((TAU * R) / spacing), Math.floor(600 / treeRows)));
    const rand = rng(2024);
    const cell = TAU / treeN;
    let hSum = 0;
    for (let row = 0; row < treeRows; row++) {
      const side = row % 2 === 0 ? 1 : -1;
      const off = (row % 2) * 0.5;
      const zBase = side * (firstZ + Math.floor(row / 2) * rowGap);
      for (let k = 0; k < treeN; k++) {
        const sp = pickSpecies(rand());
        const S = SPECIES[sp];
        const size = base * (0.75 + 0.5 * rand());
        const rx = Math.min(size * S.rx, rowGap * 0.48, edgeIn - Math.abs(zBase) + 0.5);
        let ry = size * S.ry;
        ry = Math.min(ry, (H - 1.6) * 0.48);
        const hc = Math.min(H - 0.35 - ry, Math.max(ry + 1.9, ry * 1.6 + 0.6));
        const angle = (k + off + (rand() - 0.5) * 0.5) * cell;
        const z = zBase + (rand() - 0.5) * Math.min(1.2, rowGap * 0.2);
        const trunkR = clampN(size * 0.1, 0.08, 0.5);
        const seed = rand();
        // none in the towns: a vanishing crown (kept so the shader's grid of trees stays regular)
        if (spokeN > 0 && Math.abs(spokeOffset(angle, spokeN)) * R < zoneHalf + rx + 1) {
          trees.push({ row, k, angle, z, rx: 1e-3, ry: 1e-3, hc, species: sp, trunkH: 0, trunkR: 1e-3, seed, gone: true });
          continue;
        }
        trees.push({ row, k, angle, z, rx, ry, hc, species: sp, trunkH: hc, trunkR, seed });
        hSum += hc;
      }
    }
    crownH = hSum / Math.max(1, trees.filter((t) => !t.gone).length);
  }

  return {
    R, H, HW, rc,
    ceilN, ceilFill, ceilHalfZ,
    sideN, sideFill, sideLo, sideHi,
    ribN, ribD, ribW,
    hubR, spokeR, spokeN, hubHalfL,
    carHalf, carH, shaftHalf, carZ, liftTravel, carUp,
    zoneHalf, zoneAng, town, streetHW, buildings, plaza,
    pathHW, bedW, edgeIn,
    lampN, lampZ, lampH,
    treeN, treeRows, crownH, trees,
    inZone,
    glassArea: { ceil: ceilFill * zShare, side: sideFill * hShare },
  };
}


/** Angle (radians, −π/N..π/N) from the nearest spoke, for N spokes at k·2π/N. */
export function spokeOffset(ang, n) {
  const sp = TAU / n;
  const a = ((ang % TAU) + TAU) % TAU;
  return a - Math.round(a / sp) * sp;
}

/** Index of the nearest spoke. */
export function spokeIndex(ang, n) {
  const sp = TAU / n;
  const a = ((ang % TAU) + TAU) % TAU;
  return Math.round(a / sp) % n;
}

export const MAX_BUILDINGS = 16;

/**
 * The buildings of one town (every town is the same, mirrored round its lift).
 * Each is a box bent to the ring: it spans an arc of the floor (s is its
 * centre's arc length from the spoke, hs its half length, both measured on the
 * floor), z its axial centre, hz its half depth, h its height (its roof is the
 * cylinder r = R − h), sink how far its base goes below the floor. type 0: shops (a mall), 1: offices, 2: shops
 * under offices.
 */
function layoutBuildings(R, H, HW, zoneHalf, plaza) {
  const r = rng(31);
  const streetHW = clampN(HW * 0.16, 4, 10);
  const lane = Math.min(4, HW * 0.08);
  const alley = 5;
  const zIn = streetHW, zOut = HW - lane;
  const depth = zOut - zIn;
  const rows = depth > 30 ? 2 : 1;
  const rowD = (depth - (rows - 1) * alley) / rows;
  const len = zoneHalf - plaza;
  const n = clampN(Math.round((len + alley) / (28 + alley)), 1, 2);
  const bLen = (len - (n - 1) * alley) / n;
  const storey = 3.8;
  const maxH = H - 1.5;
  const out = [];
  if (bLen < 6 || rowD < 5) return out;
  for (const sz of [1, -1]) {
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < n; i++) {
        const z0 = zIn + row * (rowD + alley);
        const s0 = plaza + i * (bLen + alley);
        const hs = bLen / 2, hz = rowD / 2;
        const type = rows === 2 ? (row === 0 ? 0 : 1) : 2;
        // shops: two storeys (a tall ground floor); offices as high as fits, varied
        const floors = Math.max(1, Math.floor((maxH - 1.2) / storey));
        let h = type === 0 ? Math.min(maxH, 5 + storey) : Math.min(maxH, 5 + storey * Math.max(0, floors - (r() < 0.4 ? 1 : 0) - 1) + 0.8);
        h = Math.max(Math.min(maxH, 3.2), h);
        const seed = r();
        for (const ss of [1, -1]) {
          const s = ss * (s0 + hs);
          const sink = 0.1;
          out.push({ s, z: sz * (z0 + hz), hs, hz, h, type, seed: ss > 0 ? seed : (seed * 7.31) % 1, sink });
        }
      }
    }
  }
  return out.slice(0, MAX_BUILDINGS);
}
