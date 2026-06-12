/* ====================================================================== *
 * ACHIEVEMENTS — pure-ish evaluation over a state object (shared by the live
 * game and any headless harness). Newly-satisfied predicates are marked on the
 * state and any rewards granted; the UI layer turns the returned list into
 * toasts. Idempotent: an already-unlocked achievement is never re-granted.
 * ====================================================================== */
import type { Achievement, GameState } from '../types';
import { ACHIEVEMENTS } from '../data/achievements';
import { grantAcorns, grantCoins } from './economy';

export function checkAchievements(S: GameState): Achievement[] {
  if (!S.achievements) S.achievements = {};
  const newly: Achievement[] = [];
  for (const a of ACHIEVEMENTS) {
    if (S.achievements[a.id]) continue;
    let ok = false;
    try { ok = a.cond(S); } catch { ok = false; }
    if (ok) {
      S.achievements[a.id] = true;
      if (a.reward?.coins) grantCoins(S, a.reward.coins);
      if (a.reward?.acorns) grantAcorns(S, a.reward.acorns);
      newly.push(a);
    }
  }
  return newly;
}

export function achievementsUnlockedCount(S: GameState): number {
  if (!S.achievements) return 0;
  let n = 0; for (const a of ACHIEVEMENTS) if (S.achievements[a.id]) n++;
  return n;
}
