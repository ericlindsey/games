// How plants grow: growth from time tended, and the stage a plant is drawn at.
// Pure.

import { SPECIES } from '../data/species.js';

/** Growth (0..1) at which each drawn stage is built: seedling .. full bloom. */
export const STAGES = [0.06, 0.2, 0.38, 0.6, 0.78, 1.0];

/** The stage to draw for growth g: the last stage not past g (a seedling at the least). */
export function stageOf(g) {
  let s = 0;
  for (let i = 0; i < STAGES.length; i++) if (g >= STAGES[i] - 1e-6) s = i;
  return s;
}

/**
 * Growth of a planted plant after `t` seconds of tending. A seed starts at 0,
 * a plant dug up and moved starts where it was (`from`). Watered plants grow
 * faster (`rate`).
 */
export function growthAt(id, t, from = 0, rate = 1) {
  const sp = SPECIES[id];
  if (!sp) return 1;
  return Math.min(1, from + Math.max(0, t) * rate / sp.grow);
}

/** What the herbal calls a stage. */
export function stageName(g) {
  if (g < 0.15) return 'a seedling';
  if (g < 0.45) return 'young';
  if (g < 0.6) return 'growing well';
  if (g < 0.85) return 'in bud';
  return 'full grown';
}

/** A weed part-cleared: growth to draw it at, from pulls taken of `clear`. */
export function weedGrowth(pulls, clear) {
  const left = 1 - pulls / clear;
  return left <= 0 ? 0 : [0.38, 0.6, 0.78, 1][Math.min(3, Math.round(left * 3))];
}
