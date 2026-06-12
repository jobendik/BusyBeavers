/* ====================================================================== *
 * STATE — fresh-state factory, event timer seeding, and run reset (prestige).
 * ====================================================================== */
import type { EventTimers, GameState, Jam } from '../types';
import { SAVE_VERSION } from './save';
import { PERK_BY_ID } from '../data/perks';
import { CFG } from '../config';
import { rand } from '../util/math';
import { nowMs } from '../util/env';

export function freshJam(): Jam { return { active: false, timeLeft: 0, tapsLeft: 0 }; }

export function seedEventTimers(): EventTimers {
  return {
    jamIn: rand(CFG.jamMinGap, CFG.jamMaxGap),
    goldIn: rand(CFG.goldMinGap, CFG.goldMaxGap) * 0.6,   // first golden log comes a bit sooner (hook early)
  };
}

export function newState(): GameState {
  const S: GameState = {
    version: SAVE_VERSION,
    coins: 0,
    totalEarnedRun: 0,
    totalEarnedAll: 0,
    acorns: 0,
    upgrades: {},           // id -> level
    workers: {},            // id -> count
    perks: {},              // id -> level (permanent, survives prestige)
    achievements: {},       // id -> unlocked
    section: 0,             // deepest unlocked section index
    surge: { meter: 0, mult: 1, timeLeft: 0, lastGnaw: 99 },
    frenzyTimeLeft: 0,
    jam: freshJam(),
    events: seedEventTimers(),
    boostTimeLeft: 0,
    boostCooldownLeft: 0,
    firstWorkerHired: false,
    questIndex: 0,
    daily: { streak: 0, lastDay: -1 },
    stats: {
      trees: 0, surges: 0, upgradesBought: 0, workersHired: 0, prestiges: 0,
      lifetimeAcorns: 0, jamsCleared: 0, goldenCaught: 0, perksBought: 0,
    },
    settings: { sound: true, music: true, motion: true, haptics: true },
    playSeconds: 0,
    lastSeen: nowMs(),
    bornAt: nowMs(),
  };
  applyPerkStarts(S);
  return S;
}

/* Grove perks that grant run head-starts (Mighty Jaws / Kit Crew). */
export function applyPerkStarts(S: GameState): void {
  const jaws = (S.perks && S.perks.jaws) || 0;
  const kits = (S.perks && S.perks.kits) || 0;
  if (jaws > 0) {
    const lvl = Math.min(jaws * 3, 25);   // never above the Sharper Teeth cap
    S.upgrades.teeth = Math.max(S.upgrades.teeth || 0, lvl);
  }
  if (kits > 0) {
    S.workers.gnawer = Math.max(S.workers.gnawer || 0, kits);
    S.firstWorkerHired = true;            // offline earnings work from minute one
  }
  // keep perk levels sane against the data table (defensive vs. edited saves)
  for (const id in S.perks || {}) {
    const p = PERK_BY_ID[id];
    if (!p) delete S.perks[id];
    else S.perks[id] = Math.min(S.perks[id], p.max);
  }
}

// Reset only the "run" (prestige) — keep acorns, perks, settings, lifetime
// stats, daily streak and quest progress (the quest line never rewinds; all
// post-prestige quests are achievable across runs by design).
export function resetRun(S: GameState): void {
  S.coins = 0; S.totalEarnedRun = 0;
  S.upgrades = {}; S.workers = {}; S.section = 0;
  S.surge = { meter: 0, mult: 1, timeLeft: 0, lastGnaw: 99 };
  S.frenzyTimeLeft = 0;
  S.jam = freshJam();
  S.events = seedEventTimers();
  S.boostTimeLeft = 0; S.boostCooldownLeft = 0;
  S.firstWorkerHired = false;
  applyPerkStarts(S);
}
