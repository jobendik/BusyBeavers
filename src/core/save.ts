/* ====================================================================== *
 * SAVE — versioned schema, migration, persistence (all guarded).
 *    Persistence goes through SDK.storage: CrazyGames cloud data when signed
 *    in (cross-device), device localStorage otherwise. Either way the calls
 *    are guarded so a save is never lost to a thrown SDK/quota error.
 * ====================================================================== */
import type { GameState } from '../types';
import { newState, makeForks } from './state';
import { nowMs } from '../util/env';
import { SDK } from '../sdk';

export const SAVE_KEY = 'busybeavers_save_v3';
export const SAVE_VERSION = 3;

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
  if (!Array.isArray(S.forks) || !S.forks.length) S.forks = makeForks(S.section || 0);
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
