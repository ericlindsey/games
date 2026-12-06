// The only code that touches localStorage: one key, versioned JSON. A missing
// or damaged save never breaks the game; it starts a new garden instead.

import { newState, migrate } from './garden.js';

const KEY = 'the-garden-save';

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { state: newState(), fresh: true };
    const s = migrate(JSON.parse(raw));
    if (s) return { state: s, fresh: false };
  } catch { /* fall through to a new garden */ }
  return { state: newState(), fresh: true };
}

export function save(state) {
  try {
    state.saved = Date.now();
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch { return false; }
}

export function wipe() { try { localStorage.removeItem(KEY); } catch { /* nothing to do */ } }

const PREFS = 'the-garden-prefs';
export function loadPrefs() { try { return JSON.parse(localStorage.getItem(PREFS)) ?? {}; } catch { return {}; } }
export function savePrefs(p) { try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch { /* not saved */ } }
