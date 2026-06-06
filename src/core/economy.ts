/* ====================================================================== *
 * ECONOMY — pure-ish functions over a state object.
 *    The live game and the headless sim BOTH call these, so the simulated
 *    timeline is faithful to what a real player experiences.
 * ====================================================================== */
import type { GameState } from '../types';
import { CFG } from '../config';
import { UPGRADES, UPG_BY_ID } from '../data/upgrades';
import { WORKER_BY_ID } from '../data/workers';
import { clamp, lerp, randi } from '../util/math';
import { makeForks, resetRun } from './state';

interface ValueOpts { surge?: number; boost?: number }

export function upgLevel(S: GameState, id: string): number { return S.upgrades[id] || 0; }
export function workerCount(S: GameState, id: string): number { return S.workers[id] || 0; }

// Tier cost factor: scales within-tier costs with the deepest section so old
// upgrades never become trivial after a section's output jump (anti-telescoping).
export function tierCostMult(S: GameState): number { return Math.pow(sectionMult(S), CFG.tierCostExp); }

// Cost of the NEXT level/unit (geometric, per-item growth, tier-scaled).
export function upgradeCost(S: GameState, id: string): number {
  const u = UPG_BY_ID[id];
  return Math.ceil(u.base * Math.pow(u.growth || CFG.upgradeCostGrowth, upgLevel(S, id)) * tierCostMult(S));
}
export function workerCost(S: GameState, id: string): number {
  const w = WORKER_BY_ID[id];
  return Math.ceil(w.base * Math.pow(w.growth || CFG.workerCostGrowth, workerCount(S, id)) * tierCostMult(S));
}
export function upgradeMaxed(S: GameState, id: string): boolean { const u = UPG_BY_ID[id]; return !!(u.max && upgLevel(S, id) >= u.max); }
export function workerMaxed(S: GameState, id: string): boolean { const w = WORKER_BY_ID[id]; return !!(w.max && w.max !== Infinity && workerCount(S, id) >= w.max); }
export function sectionCost(S: GameState): number {
  const next = S.section + 1;
  if (next >= CFG.sectionCosts.length) return Infinity;
  return CFG.sectionCosts[next];
}
export function canUnlockSection(S: GameState): boolean { return S.section + 1 < CFG.sectionCosts.length; }

// --- Multiplier stack ---
export function multUpgrades(S: GameState): number {
  let m = 1;
  for (const u of UPGRADES) { if (u.kind === 'mult') m *= Math.pow(u.val, upgLevel(S, u.id)); }
  return m;
}
export function multWorkers(S: GameState): number {
  return Math.pow(CFG.floaterMultPer, workerCount(S, 'floater'))
       * Math.pow(CFG.millwrightMultPer, workerCount(S, 'millwright'));
}
export function sectionMult(S: GameState): number { return CFG.sectionOutputMult[S.section] || 1; }
export function acornMult(S: GameState): number { return Math.pow(CFG.acornBonusPerAcorn, S.acorns || 0); }

// Routing efficiency: 1.0 when forks are set correctly (the default), down to
// routeEffMin if every fork is misrouted. Misrouted forks also spill driftwood.
export function misroutedForks(S: GameState): number {
  const f = S.forks || []; let bad = 0;
  for (const fk of f) { if (fk.dir !== fk.ideal) bad++; }
  return bad;
}
export function routeEff(S: GameState): number {
  const f = S.forks || []; if (!f.length) return 1;
  const bad = misroutedForks(S);
  // Sturdy Forks upgrade softens the penalty.
  const soften = 1 - clamp(upgLevel(S, 'forks') * 0.06, 0, 0.6);
  const frac = (f.length - bad) / f.length;
  return CFG.routeEffMin + (1 - CFG.routeEffMin) * (1 - (1 - frac) * soften);
}

export function autoGnawLogsPerSec(S: GameState): number { return upgLevel(S, 'autognaw') * UPG_BY_ID.autognaw.val; }
export function workerLogsPerSec(S: GameState): number { return workerCount(S, 'gnawer') * CFG.gnawerLogsPerSec + autoGnawLogsPerSec(S); }

// Value of a single log delivered to the deepest station right now.
// surgeApplied/boostApplied let the sim/idle paths control timed multipliers.
export function valuePerLog(S: GameState, opts?: ValueOpts): number {
  opts = opts || {};
  const surge = opts.surge !== undefined ? opts.surge : (S.surge ? S.surge.mult : 1);
  const boost = opts.boost !== undefined ? opts.boost : (boostActive(S) ? CFG.boostMult : 1);
  return CFG.baseValuePerLog
       * multUpgrades(S) * multWorkers(S)
       * sectionMult(S) * acornMult(S) * routeEff(S)
       * surge * boost;
}

// Passive coins/sec from automation only (manual gnaws are event-based).
export function passiveCps(S: GameState, opts?: ValueOpts): number { return workerLogsPerSec(S) * valuePerLog(S, opts); }

// Idle floor income (no surge, used for offline / "x/sec" display baseline).
export function idleCps(S: GameState): number { return workerLogsPerSec(S) * valuePerLog(S, { surge: 1 }); }

export function boostActive(S: GameState): boolean { return (S.boostTimeLeft || 0) > 0; }

// Total acorns this run's earnings could ever be worth (sqrt scaling).
export function prestigeEarnable(S: GameState): number {
  return Math.floor(Math.sqrt((S.totalEarnedRun || 0) / CFG.prestigeScaleDivisor));
}
// Acorns you'd actually GAIN by prestiging now = total earnable minus held.
export function prestigeYield(S: GameState): number { return Math.max(0, prestigeEarnable(S) - (S.acorns || 0)); }
// Back-compat alias used by the test surface.
export function prestigeGain(S: GameState): number { return prestigeYield(S); }

/* --- ACTIONS (mutate state, return success) --- */
export function tryBuyUpgrade(S: GameState, id: string): boolean {
  const u = UPG_BY_ID[id]; if (!u) return false;
  if (u.max && upgLevel(S, id) >= u.max) return false;
  const c = upgradeCost(S, id);
  if (S.coins < c) return false;
  S.coins -= c; S.upgrades[id] = (S.upgrades[id] || 0) + 1;
  S.stats.upgradesBought = (S.stats.upgradesBought || 0) + 1;
  return true;
}
export function tryHireWorker(S: GameState, id: string): boolean {
  const w = WORKER_BY_ID[id]; if (!w) return false;
  if (workerMaxed(S, id)) return false;
  const c = workerCost(S, id);
  if (S.coins < c) return false;
  S.coins -= c; S.workers[id] = (S.workers[id] || 0) + 1;
  S.stats.workersHired = (S.stats.workersHired || 0) + 1;
  if (!S.firstWorkerHired) { S.firstWorkerHired = true; }
  return true;
}
export function tryUnlockSection(S: GameState): boolean {
  if (!canUnlockSection(S)) return false;
  const c = sectionCost(S);
  if (S.coins < c) return false;
  S.coins -= c; S.section++;
  // Fresh fork layout for the new section, defaulted to correct (no starvation).
  S.forks = makeForks(S.section);
  return true;
}
/* --- BULK BUYING (×N / Max shop multiplier) ---
 * Within a single purchase the section (and thus tierCostMult) is constant.
 * For sane counts we sum the per-level ceil'd prices so a bulk buy costs EXACTLY
 * what buying one-at-a-time would (and ×1 equals the single-buy price). For very
 * large Max buys we fall back to the closed-form geometric sum:
 *   cost(n) = A * (g^n - 1)/(g - 1),  A = base * g^level * tierCostMult */
const BULK_EXACT_CAP = 256;
function geomBulkCost(base: number, g: number, level: number, tierMult: number, n: number): number {
  if (n <= 0) return 0;
  if (n <= BULK_EXACT_CAP) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Math.ceil(base * Math.pow(g, level + i) * tierMult);
    return sum;
  }
  const A = base * Math.pow(g, level) * tierMult;
  const s = g === 1 ? A * n : A * (Math.pow(g, n) - 1) / (g - 1);
  return Math.ceil(s);
}
// Closed-form UPPER bound on n affordable with `coins` (ignores per-level ceil,
// so real cost ≥ this; callers correct downward against the exact cost).
function geomMaxAffordable(base: number, g: number, level: number, tierMult: number, coins: number): number {
  const A = base * Math.pow(g, level) * tierMult;
  if (coins < A) return 0;
  if (g === 1) return Math.floor(coins / A);
  return Math.floor(Math.log(1 + coins * (g - 1) / A) / Math.log(g));
}

export function upgradeRemaining(S: GameState, id: string): number {
  const u = UPG_BY_ID[id]; return u.max ? Math.max(0, u.max - upgLevel(S, id)) : Infinity;
}
export function workerRemaining(S: GameState, id: string): number {
  const w = WORKER_BY_ID[id]; return (w.max && w.max !== Infinity) ? Math.max(0, w.max - workerCount(S, id)) : Infinity;
}
export function upgradeBulkCost(S: GameState, id: string, n: number): number {
  const u = UPG_BY_ID[id];
  return geomBulkCost(u.base, u.growth || CFG.upgradeCostGrowth, upgLevel(S, id), tierCostMult(S), n);
}
export function workerBulkCost(S: GameState, id: string, n: number): number {
  const w = WORKER_BY_ID[id];
  return geomBulkCost(w.base, w.growth || CFG.workerCostGrowth, workerCount(S, id), tierCostMult(S), n);
}
export function upgradeMaxAffordable(S: GameState, id: string): number {
  const u = UPG_BY_ID[id];
  let n = geomMaxAffordable(u.base, u.growth || CFG.upgradeCostGrowth, upgLevel(S, id), tierCostMult(S), S.coins);
  n = Math.min(n, upgradeRemaining(S, id));
  // closed form is an upper bound (per-level ceil makes real cost higher) — trim
  // until the EXACT bulk cost fits, so a Max buy can never overshoot the budget.
  while (n > 0 && upgradeBulkCost(S, id, n) > S.coins) n--;
  return Math.max(0, n);
}
export function workerMaxAffordable(S: GameState, id: string): number {
  const w = WORKER_BY_ID[id];
  let n = geomMaxAffordable(w.base, w.growth || CFG.workerCostGrowth, workerCount(S, id), tierCostMult(S), S.coins);
  n = Math.min(n, workerRemaining(S, id));
  while (n > 0 && workerBulkCost(S, id, n) > S.coins) n--;
  return Math.max(0, n);
}
// Buy up to n levels/units at once. Returns the count actually bought (0 = none).
export function tryBuyUpgradeBulk(S: GameState, id: string, n: number): number {
  const u = UPG_BY_ID[id]; if (!u || n <= 0) return 0;
  n = Math.min(n, upgradeRemaining(S, id));
  if (n <= 0) return 0;
  const cost = upgradeBulkCost(S, id, n);
  if (S.coins < cost) return 0;
  S.coins -= cost; S.upgrades[id] = upgLevel(S, id) + n;
  S.stats.upgradesBought = (S.stats.upgradesBought || 0) + n;
  return n;
}
export function tryHireWorkerBulk(S: GameState, id: string, n: number): number {
  const w = WORKER_BY_ID[id]; if (!w || n <= 0) return 0;
  n = Math.min(n, workerRemaining(S, id));
  if (n <= 0) return 0;
  const cost = workerBulkCost(S, id, n);
  if (S.coins < cost) return 0;
  S.coins -= cost; S.workers[id] = workerCount(S, id) + n;
  S.stats.workersHired = (S.stats.workersHired || 0) + n;
  if (!S.firstWorkerHired) { S.firstWorkerHired = true; }
  return n;
}

export function tryPrestige(S: GameState): number | false {
  const gain = prestigeYield(S);
  if (gain < CFG.prestigeMinAcorns) return false;
  S.acorns = (S.acorns || 0) + gain;
  S.stats.prestiges = (S.stats.prestiges || 0) + 1;
  S.stats.lifetimeAcorns = (S.stats.lifetimeAcorns || 0) + gain;
  resetRun(S);
  return gain;
}

interface GnawOpts { onSurge?: () => void }

// A completed manual gnaw: drop logs, bank their value, build the surge meter.
export function gnawComplete(S: GameState, opts?: GnawOpts): { logs: number; gained: number; value: number } {
  const logs = randi(CFG.logsPerTreeMin, CFG.logsPerTreeMax);
  const v = valuePerLog(S);
  const gained = logs * v;
  S.coins += gained;
  S.totalEarnedRun += gained; S.totalEarnedAll += gained;
  S.stats.trees = (S.stats.trees || 0) + 1;
  // Surge meter
  S.surge.meter = clamp(S.surge.meter + CFG.surgeFillPerGnaw, 0, 1);
  S.surge.lastGnaw = 0; // seconds since last gnaw (reset)
  if (S.surge.meter >= 1 && S.surge.timeLeft <= 0) {
    S.surge.timeLeft = CFG.surgeDuration;
    S.stats.surges = (S.stats.surges || 0) + 1;
    if (opts && opts.onSurge) opts.onSurge();
  }
  return { logs, gained, value: v };
}

// Advance the economy by dt seconds. dt-LINEAR so sim == live game.
// Returns coins earned this step (for fly-to-counter visualisation).
export function tickEconomy(S: GameState, dt: number): number {
  // --- Surge dynamics ---
  S.surge.lastGnaw = (S.surge.lastGnaw || 0) + dt;
  if (S.surge.timeLeft > 0) {
    S.surge.timeLeft -= dt;
    // ramp toward max while active
    S.surge.mult = lerp(S.surge.mult, CFG.surgeMaxMult, clamp(dt * 6, 0, 1));
    if (S.surge.timeLeft <= 0) { S.surge.timeLeft = 0; S.surge.meter = 0; }
  } else {
    S.surge.mult = lerp(S.surge.mult, 1, clamp(dt * 4, 0, 1));
    if (S.surge.lastGnaw > CFG.surgeDecayGap) {
      S.surge.meter = clamp(S.surge.meter - CFG.surgeMeterDecay * dt, 0, 1);
    }
  }
  // --- Boost timer ---
  if (S.boostTimeLeft > 0) { S.boostTimeLeft = Math.max(0, S.boostTimeLeft - dt); }
  if (S.boostCooldownLeft > 0) { S.boostCooldownLeft = Math.max(0, S.boostCooldownLeft - dt); }

  // --- Passive income ---
  const earned = passiveCps(S) * dt;
  if (earned > 0) {
    S.coins += earned;
    S.totalEarnedRun += earned; S.totalEarnedAll += earned;
  }
  // --- Driftwood loss accounting (for the lost/min meter) ---
  const bad = misroutedForks(S);
  if (bad > 0) {
    const lossRate = workerLogsPerSec(S) * valuePerLog(S, { surge: 1 }) * (1 - routeEff(S));
    S.stats.lostThisMin = (S.stats.lostThisMin || 0) + lossRate * dt;
  }
  S.playSeconds = (S.playSeconds || 0) + dt;
  return earned;
}

// Offline / catch-up earnings for elapsed seconds (capped).
export function computeOffline(S: GameState, elapsedSec: number): { coins: number; capped: boolean; seconds: number; rawSeconds: number } {
  const cap = CFG.offlineCapHours * 3600;
  const eff = Math.min(elapsedSec, cap);
  const coins = idleCps(S) * eff;   // idle floor (no surge/boost) while away
  return { coins, capped: elapsedSec > cap, seconds: eff, rawSeconds: elapsedSec };
}
export function grantOffline(S: GameState, coins: number): void {
  S.coins += coins; S.totalEarnedRun += coins; S.totalEarnedAll += coins;
}
