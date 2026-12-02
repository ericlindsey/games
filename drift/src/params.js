// Every tunable setting, the presets, and saving them in the URL hash. Pure (no DOM).
//
// A parameter is a slider (min/max/step), a checkbox (bool) or a choice (options).
// `flight: true` marks the ones that change how ships fly: changing one resets the
// session stats, so the numbers on screen always belong to one flight model.
// `reload: true` needs the page rebuilt (quality).

export const PARAMS = [
  { group: 'Flight', key: 'drag', label: 'Drag along the nose', min: 0, max: 3, step: 0.05, def: 0.8, unit: '/s', flight: true,
    help: 'How fast speed bleeds away along the direction you point. 0 is real space.' },
  { group: 'Flight', key: 'sideDrag', label: 'Drag sideways', min: 0, max: 8, step: 0.05, def: 0.8, unit: '/s', flight: true,
    help: 'How fast sideways drift dies. High values make velocity swing round to follow the nose, like a wing.' },
  { group: 'Flight', key: 'dragModel', label: 'Drag law', options: ['linear', 'quadratic'], def: 'linear', flight: true,
    help: 'Linear: drag ∝ speed. Quadratic: drag ∝ speed² (like real air), equal to linear at 100 m/s.' },
  { group: 'Flight', key: 'thrust', label: 'Thrust', min: 10, max: 150, step: 5, def: 60, unit: 'm/s²', flight: true },
  { group: 'Flight', key: 'speedCap', label: 'Speed limit', min: 0, max: 600, step: 10, def: 0, unit: 'm/s', flight: true,
    help: 'A hard cap, as many games use instead of drag. 0 means none.' },
  { group: 'Flight', key: 'turnRate', label: 'Turn rate', min: 30, max: 240, step: 5, def: 100, unit: '°/s', flight: true },
  { group: 'Flight', key: 'turnLag', label: 'Turn inertia', min: 0, max: 1.5, step: 0.05, def: 0.15, unit: 's', flight: true,
    help: 'Time for the turn rate to catch up with the stick (rotational drag). 0 is instant.' },

  { group: 'Weapons', key: 'inherit', label: 'Shots inherit ship velocity', bool: true, def: true, flight: true,
    help: 'Physically they do. Off, a bolt flies at its muzzle speed whatever your own speed.' },
  { group: 'Weapons', key: 'boltSpeed', label: 'Bolt speed', min: 200, max: 1500, step: 50, def: 600, unit: 'm/s', flight: true },
  { group: 'Weapons', key: 'boltRange', label: 'Bolt range', min: 300, max: 2000, step: 50, def: 900, unit: 'm', flight: true,
    help: 'How far a bolt flies (relative to you) before it fades. The target box turns red when the target is in reach.' },
  { group: 'Weapons', key: 'fireRate', label: 'Fire rate', min: 2, max: 20, step: 1, def: 8, unit: '/s', flight: true },
  { group: 'Weapons', key: 'aimAssist', label: 'Aim assist', min: 0, max: 10, step: 0.5, def: 3, unit: '°', flight: true,
    help: 'Bolts bend toward the lead marker when it is this close to the crosshair.' },

  { group: 'Enemies', key: 'enemyDrag', label: 'Drones fly with your drag', bool: true, def: true, flight: true,
    help: 'Off, drones always fly an arcade model (drag 1/s), whatever yours is.' },
  { group: 'Enemies', key: 'enemyThrust', label: 'Drone thrust', min: 10, max: 120, step: 5, def: 45, unit: 'm/s²', flight: true },
  { group: 'Enemies', key: 'enemyShoot', label: 'Drones shoot back', bool: true, def: true, flight: true },
  { group: 'Enemies', key: 'maxEnemies', label: 'Most drones in a sector', min: 1, max: 16, step: 1, def: 10, flight: true,
    help: 'Guards for the targets first, then hunters that come for you from the start. Applies from the next sector.' },
  { group: 'Enemies', key: 'shieldRegen', label: 'Shield regeneration', min: 0, max: 20, step: 1, def: 0, unit: '/s', flight: true,
    help: 'Shields recover this fast after 3 s without a hit. At 0, only the green rings recharge them.' },

  { group: 'View', key: 'fov', label: 'Field of view (short side)', min: 40, max: 90, step: 1, def: 60, unit: '°' },
  { group: 'View', key: 'invertPitch', label: 'Invert pitch (stick up = nose down)', bool: true, def: false },
  { group: 'View', key: 'dust', label: 'Space dust (shows your motion)', bool: true, def: true },
  { group: 'View', key: 'sound', label: 'Sound', bool: true, def: true },
  { group: 'View', key: 'quality', label: 'Quality', options: ['low', 'medium', 'high'], def: 'auto', reload: true },
];

export const BY_KEY = Object.fromEntries(PARAMS.map((p) => [p.key, p]));

// Presets set flight keys only.
export const PRESETS = [
  { name: 'Newtonian', blurb: 'Real space: no drag at all. You keep every bit of velocity until you burn it off.',
    set: { drag: 0, sideDrag: 0, dragModel: 'linear', speedCap: 0, turnLag: 0.25 } },
  { name: 'Speed cap', blurb: 'No drag, but a hard speed limit, as many space games do.',
    set: { drag: 0, sideDrag: 0, dragModel: 'linear', speedCap: 120, turnLag: 0.2 } },
  { name: 'Assisted', blurb: 'No drag along the nose, but sideways drift is cancelled, so velocity swings to follow where you point.',
    set: { drag: 0, sideDrag: 2.5, dragModel: 'linear', speedCap: 0, turnLag: 0.15 } },
  { name: 'Arcade', blurb: 'The usual: the same drag in every direction, so letting go of thrust brings you to rest.',
    set: { drag: 0.8, sideDrag: 0.8, dragModel: 'linear', speedCap: 0, turnLag: 0.15 } },
  { name: 'Winged', blurb: 'Like a plane: little drag along the nose, a lot sideways, so you carve turns.',
    set: { drag: 0.5, sideDrag: 5, dragModel: 'quadratic', speedCap: 0, turnLag: 0.15 } },
  { name: 'Heavy', blurb: 'A little drag in every direction: long glides, wide turns.',
    set: { drag: 0.2, sideDrag: 0.2, dragModel: 'linear', speedCap: 0, turnLag: 0.4 } },
];

export function defaults() {
  return Object.fromEntries(PARAMS.map((p) => [p.key, p.def]));
}

/** The preset whose settings all match, or null. */
export function matchingPreset(params) {
  return PRESETS.find((pr) => Object.entries(pr.set).every(([k, v]) => params[k] === v)) ?? null;
}

/** Hash string holding only the values that differ from the defaults. */
export function toHash(params) {
  const parts = [];
  for (const p of PARAMS) {
    const v = params[p.key];
    if (v === p.def) continue;
    parts.push(`${p.key}=${p.bool ? (v ? 1 : 0) : v}`);
  }
  return parts.length ? '#' + parts.join('&') : '';
}

/** Parse a hash into a fresh params object (defaults for anything missing or invalid). */
export function fromHash(hash) {
  const out = defaults();
  const s = String(hash ?? '').replace(/^#/, '');
  if (!s) return out;
  for (const kv of s.split('&')) {
    const [k, raw] = kv.split('=');
    const p = BY_KEY[k];
    if (!p || raw === undefined) continue;
    const v = decodeURIComponent(raw);
    if (p.bool) out[k] = v === '1' || v === 'true';
    else if (p.options) { if (p.options.includes(v) || v === p.def) out[k] = v; }
    else {
      const n = Number(v);
      if (Number.isFinite(n)) out[k] = Math.min(p.max, Math.max(p.min, n));
    }
  }
  return out;
}

export function format(p, v) {
  if (p.bool) return v ? 'on' : 'off';
  if (p.options) return String(v);
  if (p.key === 'speedCap' && v === 0) return 'none';
  const digits = p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0;
  return `${Number(v).toFixed(digits)}${p.unit ? ' ' + p.unit : ''}`;
}
