// Flowers, built petal by petal about an axis. Each kind takes a centre point,
// a unit axis (the way the flower faces), a size (metres across) and colours.

import { v3, mixc, lin } from './builder.js';

/**
 * One petal: leaving the centre at `around` (radians about the axis), opened
 * `open` radians from the axis (0 closed along it, PI/2 flat).
 */
function petal(b, c, axis, ref, around, open, len, wid, o) {
  const radial = v3.rot(ref, axis, around);
  const dir = v3.norm(v3.add(v3.mul(axis, Math.cos(open)), v3.mul(radial, Math.sin(open))));
  const side = v3.norm(v3.cross(axis, radial));
  const base = v3.add(c, v3.mul(radial, o.r0 ?? 0));
  b.leafStrip(base, dir, side, len, wid, {
    cell: o.cell, segs: o.segs ?? 3, across: 2, curl: o.curl ?? 0, cup: o.cup ?? 0.15, fold: o.fold ?? 0,
    out: o.out ?? axis, color: o.c0, tip: o.c1, flex: o.flex ?? 0, flutter: o.flutter ?? 0.004, jitter: 0.05,
  });
}

/** A reference vector perpendicular to the axis, turned by a random angle. */
function refFor(b, axis) { return v3.rot(v3.perp(axis), axis, b.r(0, Math.PI * 2)); }

/** The centre of a flower: a little dome (sphere-ish core) or a flat card. */
function centre(b, c, axis, size, cell, color, flex) {
  const ref = refFor(b, axis), side = v3.cross(axis, ref);
  // two crossed cards lying across the axis, slightly domed by an offset
  b.card(v3.sub(c, v3.mul(ref, size / 2)), ref, side, size, size, { cell, out: axis, color, tip: color, flex, segs: 1, across: 1, jitter: 0.03 });
}

export const FLOWER = {
  /** Open flower: n petals in a star or a cup (anemone, primrose, asphodel, myrtle, rose single, poppy). */
  star(b, c, axis, size, o) {
    const n = o.petals ?? 5, ref = refFor(b, axis), len = size / 2 * (o.len ?? 1), wid = len * (o.wid ?? 0.7);
    const c0 = o.c0, c1 = o.c1 ?? o.c0;
    const rings = o.rings ?? 1;
    for (let r = 0; r < rings; r++) {
      const k = 1 - r * 0.22;
      for (let i = 0; i < n; i++) {
        const ar = (i + r * 0.5) / n * Math.PI * 2 + b.j(0.12);
        petal(b, c, axis, ref, ar, (o.open ?? 1.2) - r * 0.35 + b.j(0.1), len * k * (1 + b.j(0.06)), wid * k, {
          cell: o.cell ?? 'p_round', c0, c1, curl: (o.curl ?? -0.2) + b.j(0.1), cup: o.cup ?? 0.25, r0: o.r0 ?? size * 0.02, flex: o.flex, segs: o.segs,
        });
      }
    }
    if (o.centre !== false) centre(b, v3.add(c, v3.mul(axis, size * 0.03)), axis, size * (o.centreSize ?? 0.3), o.centreCell ?? 'stamens', o.centreColor ?? lin(0xe8d27a), o.flex);
  },
  /** Trumpet with recurved tips (lily): six tepals from a tube. */
  trumpet(b, c, axis, size, o) {
    const ref = refFor(b, axis), len = size * 0.6;
    for (let i = 0; i < 6; i++) {
      petal(b, c, axis, ref, i / 6 * Math.PI * 2 + (i % 2) * 0.1, 0.35, len * (i % 2 ? 0.95 : 1), len * 0.3, {
        cell: o.cell ?? 'p_lily', c0: o.c0, c1: o.c1 ?? o.c0, curl: -(o.recurve ?? 1.4), cup: 0.35, segs: 5, r0: size * 0.02, flex: o.flex,
      });
    }
    // stamens peeping out
    const side = v3.cross(axis, ref);
    b.card(c, axis, side, len * 0.75, len * 0.35, { cell: 'stamens', out: ref, color: lin(0xd8c060), flex: o.flex, segs: 1, across: 1 });
  },
  /** Hanging bell (snowdrop-like evermind, foxglove, grape hyacinth, bluebell): petals nearly along the axis. */
  bell(b, c, axis, size, o) {
    const n = o.petals ?? 6, ref = refFor(b, axis), len = size * (o.len ?? 0.9), wid = len * (o.wid ?? 0.55);
    for (let i = 0; i < n; i++) {
      petal(b, c, axis, ref, i / n * Math.PI * 2, o.open ?? 0.32, len, wid, {
        cell: o.cell ?? 'p_round', c0: o.c0, c1: o.c1 ?? o.c0, curl: -(o.flare ?? 0.5), cup: 0.45, segs: 3, r0: size * 0.04, flex: o.flex,
      });
    }
  },
  /** Daisy: many narrow rays round a domed disc. */
  daisy(b, c, axis, size, o) {
    const n = o.petals ?? 18, ref = refFor(b, axis), len = size / 2 * 0.95;
    for (let i = 0; i < n; i++) {
      petal(b, c, axis, ref, i / n * Math.PI * 2 + b.j(0.05), 1.45 + b.j(0.15), len * (0.9 + b.j(0.1)), len * 0.26, {
        cell: 'p_ray', c0: o.c0, c1: o.c1 ?? o.c0, curl: 0.15 + b.j(0.2), cup: 0.1, segs: 2, r0: size * 0.08, flex: o.flex,
      });
    }
    centre(b, v3.add(c, v3.mul(axis, size * 0.02)), axis, size * 0.36, 'disc', o.centreColor ?? lin(0xe8b830), o.flex);
  },
  /** A rose: rings of broad cupped petals, inner ones closing over the heart. */
  rose(b, c, axis, size, o) {
    const ref = refFor(b, axis), len = size / 2;
    const rings = o.double ? 4 : 1;
    for (let r = 0; r < rings; r++) {
      const k = 1 - r * 0.2, n = 5;
      for (let i = 0; i < n; i++) {
        petal(b, c, axis, ref, (i + r * 0.37) / n * Math.PI * 2, 1.3 - r * 0.33, len * k, len * k * 0.95, {
          cell: 'p_rose', c0: o.c0, c1: o.c1 ?? o.c0, curl: r ? 0.5 : -0.25, cup: 0.5, segs: 3, r0: size * 0.02, flex: o.flex,
        });
      }
    }
    if (!o.double) centre(b, v3.add(c, v3.mul(axis, size * 0.03)), axis, size * 0.42, 'stamens', lin(0xf0d070), o.flex);
  },
  /** Iris: three falls hanging down, three standards upright. */
  iris(b, c, axis, size, o) {
    const ref = refFor(b, axis), len = size * 0.55;
    for (let i = 0; i < 3; i++) {
      petal(b, c, axis, ref, i / 3 * Math.PI * 2, 1.1, len, len * 0.6, { cell: 'p_iris', c0: o.c0, c1: o.c1 ?? o.c0, curl: 1.6, cup: 0.25, segs: 5, flex: o.flex });
      petal(b, v3.add(c, v3.mul(axis, size * 0.05)), axis, ref, (i + 0.5) / 3 * Math.PI * 2, 0.3, len * 0.85, len * 0.45, { cell: 'p_iris', c0: o.c0, c1: o.c1 ?? o.c0, curl: -0.6, cup: 0.5, segs: 4, flex: o.flex });
    }
  },
  /** A tiny two-lipped floret (sage, lavender, mint, foxglove tube seen small). */
  lipped(b, c, axis, size, o) {
    const ref = o.ref ?? refFor(b, axis), len = size;
    // hood above, lip below: the floret points along `axis`, hood toward up
    petal(b, c, axis, ref, 0, 0.6, len, len * 0.55, { cell: 'p_lip', c0: o.c0, c1: o.c1 ?? o.c0, curl: 0.6, cup: 0.6, segs: 2, flex: o.flex, flutter: 0.002 });
    petal(b, c, axis, ref, Math.PI, 0.9, len * 0.8, len * 0.7, { cell: 'p_lip', c0: o.c0, c1: o.c1 ?? o.c0, curl: -0.4, cup: 0.3, segs: 2, flex: o.flex, flutter: 0.002 });
  },
  /** A head of tiny florets seen as crossed cards (marjoram, thyme, clover). */
  head(b, c, axis, size, o) {
    const ref = refFor(b, axis);
    for (let i = 0; i < 3; i++) {
      const s = v3.rot(ref, axis, i / 3 * Math.PI);
      b.card(v3.sub(c, v3.mul(axis, size * 0.45)), axis, s, size, size, { cell: o.cell ?? 'floret', out: v3.cross(axis, s), color: o.c0, tip: o.c1 ?? o.c0, flex: o.flex, segs: 1, across: 1, jitter: 0.06 });
    }
    const side = v3.cross(axis, ref);
    b.card(v3.sub(c, v3.mul(ref, size * 0.5)), ref, side, size, size, { cell: o.cell ?? 'floret', out: axis, color: o.c0, tip: o.c1 ?? o.c0, flex: o.flex, segs: 1, across: 1 });
  },
  /** A flat-topped umbel: rays from the stem tip to little clusters (parsley, fennel). */
  umbel(b, c, axis, size, o) {
    const ref = refFor(b, axis), n = o.rays ?? 9;
    for (let i = 0; i < n; i++) {
      const rad = v3.rot(ref, axis, i / n * Math.PI * 2 + b.j(0.2));
      const tip = v3.add(c, v3.add(v3.mul(axis, size * 0.35), v3.mul(rad, size * 0.45 * b.r(0.7, 1))));
      b.tube([{ p: c, r: size * 0.008, flex: o.flex }, { p: tip, r: size * 0.005, flex: o.flex }], { group: 'leaf', cell: 'stem', color: o.stem ?? lin(0x7a9a50), sides: 3 });
      const s = v3.perp(axis);
      b.card(v3.sub(tip, v3.mul(s, size * 0.11)), s, v3.cross(axis, s), size * 0.22, size * 0.22, { cell: 'floret', out: axis, color: o.c0, flex: o.flex, segs: 1, across: 1 });
    }
  },
  /** A spike of florets seen whole on crossed cards (lavender, grape hyacinth from afar). */
  spikeCard(b, c, axis, size, o) {
    const ref = refFor(b, axis);
    for (let i = 0; i < 2; i++) {
      const s = v3.rot(ref, axis, i * Math.PI / 2);
      b.card(c, axis, s, size, size * (o.wid ?? 0.4), { cell: o.cell ?? 'spike', out: v3.cross(axis, s), color: o.c0, tip: o.c1 ?? o.c0, flex: o.flex, segs: 2, across: 1, jitter: 0.06 });
    }
  },
  /** A small star seen whole on one card (saxifrage, stonecrop, thyme): cheapest. */
  tiny(b, c, axis, size, o) {
    const ref = refFor(b, axis), side = v3.cross(axis, ref);
    b.card(v3.sub(c, v3.mul(ref, size / 2)), ref, side, size, size, { cell: 'p_star', out: axis, color: o.c0, tip: o.c1 ?? o.c0, flex: o.flex, segs: 1, across: 1, jitter: 0.08 });
  },
};

/** A round seed head or bud: a closed bell of sepals. */
// Every kind is drawn at the builder's flower scale (bigger on her own plants),
// the whole flower at once; while one is drawn its petals are not scaled again
// as leaves.
for (const [k, draw] of Object.entries(FLOWER)) {
  FLOWER[k] = (b, c, axis, size, o) => {
    if (b.blooming) return draw(b, c, axis, size, o);
    b.blooming = true;
    try { return draw(b, c, axis, size * b.flowerK, o); } finally { b.blooming = false; }
  };
}

export function bud(b, c, axis, size, color, flex) {
  FLOWER.bell(b, c, axis, size, { petals: 4, open: 0.12, flare: -0.2, c0: color, c1: mixc(color, [0.3, 0.2, 0.25], 0.3), flex, len: 0.8, wid: 0.75 });
}
