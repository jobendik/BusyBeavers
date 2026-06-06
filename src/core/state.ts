/* ====================================================================== *
 * STATE — fresh-state factory, fork layout, and run reset (prestige).
 * ====================================================================== */
import type { Fork, GameState } from '../types';
import { SAVE_VERSION } from './save';
import { SECTIONS } from '../data/sections';
import { QUESTS } from '../data/quests';
import { nowMs } from '../util/env';

export function makeForks(sectionIdx: number): Fork[] {
  const sec = SECTIONS[sectionIdx] || SECTIONS[0];
  return (sec.forks || []).map(f => ({ x: f.x, y: f.y, dir: 0, ideal: 0 }));
  // dir/ideal both 0 by default => correctly routed at unlock (player can fiddle).
}

export function newState(): GameState {
  return {
    version: SAVE_VERSION,
    coins: 0,
    totalEarnedRun: 0,
    totalEarnedAll: 0,
    acorns: 0,
    upgrades: {},           // id -> level
    workers: {},            // id -> count
    achievements: {},       // id -> unlocked
    section: 0,             // deepest unlocked section index
    forks: makeForks(0),
    surge: { meter: 0, mult: 1, timeLeft: 0, lastGnaw: 99 },
    boostTimeLeft: 0,
    boostCooldownLeft: 0,
    firstWorkerHired: false,
    questIndex: 0,
    daily: { streak: 0, lastDay: -1 },
    stats: { trees: 0, surges: 0, upgradesBought: 0, workersHired: 0, prestiges: 0, lifetimeAcorns: 0, lostThisMin: 0, lostShown: 0 },
    settings: { sound: true, music: true, motion: true, haptics: true },
    playSeconds: 0,
    lastSeen: nowMs(),
    bornAt: nowMs(),
  };
}

// Reset only the "run" (prestige) — keep acorns, settings, lifetime stats, daily.
export function resetRun(S: GameState): void {
  S.coins = 0; S.totalEarnedRun = 0;
  S.upgrades = {}; S.workers = {}; S.section = 0;
  S.forks = makeForks(0);
  S.surge = { meter: 0, mult: 1, timeLeft: 0, lastGnaw: 99 };
  S.boostTimeLeft = 0; S.boostCooldownLeft = 0;
  S.firstWorkerHired = false;
  // quests that are run-scoped reset; lifetime ones (prestige) persist via stats.
  S.questIndex = Math.min(S.questIndex, QUESTS.findIndex(q => q.id === 'prestige1'));
  if (S.questIndex < 0) S.questIndex = 0;
}
