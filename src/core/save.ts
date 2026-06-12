/* ====================================================================== *
 * SAVE — versioned schema, migration, persistence (all guarded).
 *    Persistence goes through SDK.storage: CrazyGames cloud data when signed
 *    in (cross-device), device localStorage otherwise. Either way the calls
 *    are guarded so a save is never lost to a thrown SDK/quota error.
 * ====================================================================== */
import type { GameState } from '../types';
import { newState, freshJam, seedEventTimers, applyPerkStarts } from './state';
import { nowMs } from '../util/env';
import { SDK } from '../sdk';

export const SAVE_KEY = 'busybeavers_save_v3';   // key kept stable across schema bumps (cloud continuity)
export const SAVE_VERSION = 4;

export function migrate(raw: unknown): GameState {
  if (!raw || typeof raw !== 'object') return newState();
  const S = raw as GameState;
  // Fill any missing fields from a fresh state (forward-compatible).
  const base = newState();
  const Sr = S as unknown as Record<string, unknown>;
  const baseR = base as unknown as Record<string, unknown>;
  for (const k in base) { if (!(k in S)) Sr[k] = baseR[k]; }
  if (!S.surge) S.surge = base.surge;
  if (!S.stats) S.stats = base.stats;
  else { const statsR = S.stats as unknown as Record<string, unknown>; const baseStatsR = base.stats as unknown as Record<string, unknown>; for (const k in base.stats) { if (!(k in S.stats)) statsR[k] = baseStatsR[k]; } }
  if (!S.settings) S.settings = base.settings;
  else { const setR = S.settings as unknown as Record<string, unknown>; const baseSetR = base.settings as unknown as Record<string, unknown>; for (const k in base.settings) { if (!(k in S.settings)) setR[k] = baseSetR[k]; } }
  if (!S.daily) S.daily = base.daily;
  if (!S.perks || typeof S.perks !== 'object') S.perks = {};
  // v3 -> v4: the fork-routing system was removed; drop its dead artifacts.
  delete (Sr as Record<string, unknown>).forks;
  delete S.upgrades?.forks;
  // v3 -> v4: the acorn income bonus is keyed off LIFETIME acorns; make sure
  // pre-existing held acorns are counted so nobody's multiplier shrinks.
  if (S.stats) S.stats.lifetimeAcorns = Math.max(S.stats.lifetimeAcorns || 0, S.acorns || 0);
  // Transient event state never survives a reload (a stale jam would silently
  // halve income; stale timers could fire instantly).
  S.jam = freshJam();
  S.frenzyTimeLeft = 0;
  if (!S.events || typeof S.events.jamIn !== 'number' || typeof S.events.goldIn !== 'number') S.events = seedEventTimers();
  applyPerkStarts(S);
  S.version = SAVE_VERSION;
  return S;
}

export function saveGame(S: GameState): boolean {
  try {
    S.lastSeen = nowMs();
    SDK.storage.setItem(SAVE_KEY, JSON.stringify(S));
    return true;
  } catch { return false; }  // private-mode / quota / SDK safe
}

export function loadGame(): GameState | null {
  try {
    const json = SDK.storage.getItem(SAVE_KEY);
    if (!json) return null;
    return migrate(JSON.parse(json));
  } catch { return null; }
}

export function clearSave(): void {
  try { SDK.storage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}
