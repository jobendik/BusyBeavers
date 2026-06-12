/* ====================================================================== *
 * ECONOMY — pure-ish functions over a state object.
 *    The live game and the headless sim BOTH call these, so the simulated
 *    timeline is faithful to what a real player experiences.
 * ====================================================================== */
import type { GameState } from '../types';
import { CFG } from '../config';
import { UPGRADES, UPG_BY_ID } from '../data/upgrades';
import { WORKER_BY_ID } from '../data/workers';
import { PERK_BY_ID } from '../data/perks';
import { clamp, lerp, rand, randi } from '../util/math';
import { freshJam, resetRun } from './state';

interface ValueOpts { surge?: number; boost?: number; frenzy?: number }

export function upgLevel(S: GameState, id: string): number { return S.upgrades[id] || 0; }
export function workerCount(S: GameState, id: string): number { return S.workers[id] || 0; }
export function perkLevel(S: GameState, id: string): number { return (S.perks && S.perks[id]) || 0; }

/* ---- Currency helpers (acorn grants must always feed the lifetime bonus) ---- */
export function grantCoins(S: GameState, n: number): void {
  if (n <= 0) return;
  S.coins += n; S.totalEarnedRun += n; S.totalEarnedAll += n;
}
export function grantAcorns(S: GameState, n: number): void {
  if (n <= 0) return;
  S.acorns = (S.acorns || 0) + n;
  S.stats.lifetimeAcorns = (S.stats.lifetimeAcorns || 0) + n;
}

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

/* ---- Crew milestones: the "3 more to ×2!" goal loop ----
 * Applied ONLY to throughput (Gnawers, Auto-Gnaw). Capped value crews instead
 * earn a one-time ×2 "mastery" bonus at max staff. Cost growth per milestone
 * span (~×41 per 25 units at growth 1.16) dwarfs the ×2, so tiers still
 * re-wall — milestones make shopping fun, they don't break the curve. */
export function milestonesReached(count: number, thresholds: number[]): number {
  let n = 0; for (const t of thresholds) { if (count >= t) n++; }
  return n;
}
export function nextMilestone(count: number, thresholds: number[]): number | null {
  for (const t of thresholds) { if (count < t) return t; }
  return null;
}
export function gnawerMilestoneMult(S: GameState): number {
  return Math.pow(2, milestonesReached(workerCount(S, 'gnawer'), CFG.crewMilestones));
}
export function autoMilestoneMult(S: GameState): number {
  return Math.pow(2, milestonesReached(upgLevel(S, 'autognaw'), CFG.autoMilestones));
}
function masteryMult(S: GameState, id: string): number {
  return workerMaxed(S, id) ? CFG.masteryMult : 1;
}

// --- Multiplier stack ---
export function multUpgrades(S: GameState): number {
  let m = 1;
  for (const u of UPGRADES) { if (u.kind === 'mult') m *= Math.pow(u.val, upgLevel(S, u.id)); }
  return m;
}
export function multWorkers(S: GameState): number {
  return Math.pow(CFG.floaterMultPer, workerCount(S, 'floater')) * masteryMult(S, 'floater')
       * Math.pow(CFG.millwrightMultPer, workerCount(S, 'millwright')) * masteryMult(S, 'millwright')
       * Math.pow(CFG.haulerMultPer, workerCount(S, 'hauler')) * masteryMult(S, 'hauler');
}
export function sectionMult(S: GameState): number { return CFG.sectionOutputMult[S.section] || 1; }
// Keyed off LIFETIME acorns so Grove spending never reduces income. LINEAR
// (+5% each): earnings span ~6 orders of magnitude, an exponential bonus here
// would overflow within a few prestiges.
export function acornMult(S: GameState): number { return 1 + CFG.acornBonusPerAcorn * ((S.stats && S.stats.lifetimeAcorns) || 0); }

/* ---- Tunables that upgrades / perks modify ---- */
export function surgeMaxMult(S: GameState): number { return CFG.surgeMaxMult + upgLevel(S, 'kettle') * CFG.surgePerKettle; }
export function surgeDuration(S: GameState): number { return CFG.surgeDuration + perkLevel(S, 'stamina') * CFG.surgePerStamina; }
export function goldenRewardMult(S: GameState): number { return 1 + perkLevel(S, 'fortune') * 0.5; }
export function offlineCapHours(S: GameState): number { return CFG.offlineCapHours + perkLevel(S, 'pools') * CFG.offlineCapPerPool; }

export function autoGnawLogsPerSec(S: GameState): number {
  return upgLevel(S, 'autognaw') * UPG_BY_ID.autognaw.val * autoMilestoneMult(S);
}
export function workerLogsPerSec(S: GameState): number {
  return workerCount(S, 'gnawer') * CFG.gnawerLogsPerSec * gnawerMilestoneMult(S) + autoGnawLogsPerSec(S);
}

// Value of a single log delivered to the deepest station right now.
// surge/boost/frenzy opts let the sim & idle paths control timed multipliers.
export function valuePerLog(S: GameState, opts?: ValueOpts): number {
  opts = opts || {};
  const surge = opts.surge !== undefined ? opts.surge : (S.surge ? S.surge.mult : 1);
  const boost = opts.boost !== undefined ? opts.boost : (boostActive(S) ? CFG.boostMult : 1);
  const frenzy = opts.frenzy !== undefined ? opts.frenzy : (frenzyActive(S) ? CFG.frenzyMult : 1);
  return CFG.baseValuePerLog
       * multUpgrades(S) * multWorkers(S)
       * sectionMult(S) * acornMult(S)
       * surge * boost * frenzy;
}

// Passive coins/sec from automation only (manual gnaws are event-based).
// A live logjam halves delivery until broken (or until it drifts apart).
export function jamFactor(S: GameState): number { return (S.jam && S.jam.active) ? CFG.jamPenalty : 1; }
export function passiveCps(S: GameState, opts?: ValueOpts): number {
  return workerLogsPerSec(S) * valuePerLog(S, opts) * jamFactor(S);
}

// Idle floor income (no surge/boost/frenzy/jam) — offline + "x/sec" baseline.
export function idleCps(S: GameState): number {
  return workerLogsPerSec(S) * valuePerLog(S, { surge: 1, boost: 1, frenzy: 1 });
}

export function boostActive(S: GameState): boolean { return (S.boostTimeLeft || 0) > 0; }
export function frenzyActive(S: GameState): boolean { return (S.frenzyTimeLeft || 0) > 0; }

// Total acorns this run's earnings could ever be worth (sqrt scaling).
export function prestigeEarnable(S: GameState): number {
  return Math.floor(Math.sqrt((S.totalEarnedRun || 0) / CFG.prestigeScaleDivisor));
}
// Acorns you'd actually GAIN by prestiging now = total earnable minus already
// banked from THIS run (tracked via lifetime so spending can't farm yield).
export function prestigeYield(S: GameState): number { return prestigeEarnable(S); }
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
  return true;
}

/* --- Acorn Grove (prestige perks) --- */
export function perkCost(S: GameState, id: string): number {
  const p = PERK_BY_ID[id]; if (!p) return Infinity;
  const lvl = perkLevel(S, id);
  if (lvl >= p.max) return Infinity;
  return p.baseCost + lvl * p.costStep;
}
export function perkMaxed(S: GameState, id: string): boolean {
  const p = PERK_BY_ID[id]; return !!p && perkLevel(S, id) >= p.max;
}
export function tryBuyPerk(S: GameState, id: string): boolean {
  const p = PERK_BY_ID[id]; if (!p) return false;
  const c = perkCost(S, id);
  if (c === Infinity || (S.acorns || 0) < c) return false;
  S.acorns -= c;
  if (!S.perks) S.perks = {};
  S.perks[id] = perkLevel(S, id) + 1;
  S.stats.perksBought = (S.stats.perksBought || 0) + 1;
  // Head-start perks apply to the CURRENT run immediately (feels great).
  if (id === 'jaws') S.upgrades.teeth = Math.max(S.upgrades.teeth || 0, Math.min(S.perks[id] * 3, 25));
  if (id === 'kits') { S.workers.gnawer = Math.max(S.workers.gnawer || 0, S.perks[id]); S.firstWorkerHired = true; }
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
  grantAcorns(S, gain);
  S.stats.prestiges = (S.stats.prestiges || 0) + 1;
  resetRun(S);
  return gain;
}

interface GnawOpts { onSurge?: () => void }

// A completed manual gnaw: drop logs, bank their value, build the surge meter.
export function gnawComplete(S: GameState, opts?: GnawOpts): { logs: number; gained: number; value: number } {
  const logs = randi(CFG.logsPerTreeMin, CFG.logsPerTreeMax);
  const v = valuePerLog(S);
  const gained = logs * v;
  grantCoins(S, gained);
  S.stats.trees = (S.stats.trees || 0) + 1;
  // Surge meter
  S.surge.meter = clamp(S.surge.meter + CFG.surgeFillPerGnaw, 0, 1);
  S.surge.lastGnaw = 0; // seconds since last gnaw (reset)
  if (S.surge.meter >= 1 && S.surge.timeLeft <= 0) {
    S.surge.timeLeft = surgeDuration(S);
    S.stats.surges = (S.stats.surges || 0) + 1;
    if (opts && opts.onSurge) opts.onSurge();
  }
  return { logs, gained, value: v };
}

/* ====================================================================== *
 * RIVER EVENTS — logjams (tap-to-fix attention hook) and Golden Logs
 * (tap-to-catch jackpot hook). Scheduled on live-play seconds only, so the
 * headless sim and offline math are untouched by them.
 * ====================================================================== */
export interface EventTickResult { spawnJam: boolean; spawnGold: boolean; jamExpired: boolean }

export function jamUnlocked(S: GameState): boolean {
  return !!S.firstWorkerHired && (S.playSeconds || 0) >= CFG.jamUnlockPlaySec;
}
export function goldUnlocked(S: GameState): boolean {
  return (S.playSeconds || 0) >= CFG.goldUnlockPlaySec || (S.stats.trees || 0) >= 10;
}

export function tickEvents(S: GameState, dt: number): EventTickResult {
  const out: EventTickResult = { spawnJam: false, spawnGold: false, jamExpired: false };
  if (!S.events) return out;
  // Logjam lifecycle
  if (S.jam && S.jam.active) {
    S.jam.timeLeft -= dt;
    if (S.jam.timeLeft <= 0) {            // ignored: drifts apart, no reward
      S.jam = freshJam();
      S.events.jamIn = rand(CFG.jamMinGap, CFG.jamMaxGap);
      out.jamExpired = true;
    }
  } else if (jamUnlocked(S)) {
    S.events.jamIn -= dt;
    if (S.events.jamIn <= 0) {
      S.jam = { active: true, timeLeft: CFG.jamDuration, tapsLeft: CFG.jamTaps };
      out.spawnJam = true;
    }
  }
  // Golden Log scheduling (the entity itself lives in the render layer)
  if (goldUnlocked(S)) {
    S.events.goldIn -= dt;
    if (S.events.goldIn <= 0) {
      S.events.goldIn = rand(CFG.goldMinGap, CFG.goldMaxGap) * Math.pow(CFG.goldLuckyStep, upgLevel(S, 'lucky'));
      out.spawnGold = true;
    }
  }
  return out;
}

export type JamTapResult = 'cleared' | 'hit' | false;
// One player tap on the jam. Returns 'cleared' (+reward granted) on the final tap.
export function tapJam(S: GameState): JamTapResult {
  if (!S.jam || !S.jam.active) return false;
  S.jam.tapsLeft -= 1;
  if (S.jam.tapsLeft > 0) return 'hit';
  S.jam = freshJam();
  S.events.jamIn = rand(CFG.jamMinGap, CFG.jamMaxGap);
  S.stats.jamsCleared = (S.stats.jamsCleared || 0) + 1;
  S.surge.meter = clamp(S.surge.meter + CFG.jamSurgeFill, 0, 1);
  grantCoins(S, jamReward(S));
  return 'cleared';
}
export function jamReward(S: GameState): number {
  return Math.max(25, idleCps(S) * CFG.jamRewardSeconds) * goldenRewardMult(S);
}

export interface GoldenOutcome { kind: 'coins' | 'frenzy'; amount: number; seconds: number }
// Player caught a Golden Log: roll a jackpot (coins) or a Log Rush (frenzy).
export function catchGolden(S: GameState): GoldenOutcome {
  S.stats.goldenCaught = (S.stats.goldenCaught || 0) + 1;
  if (Math.random() < CFG.goldFrenzyChance) {
    S.frenzyTimeLeft = CFG.frenzySeconds;
    return { kind: 'frenzy', amount: 0, seconds: CFG.frenzySeconds };
  }
  const amount = Math.max(50, idleCps(S) * CFG.goldCoinSeconds, (S.totalEarnedRun || 0) * 0.01) * goldenRewardMult(S);
  grantCoins(S, amount);
  return { kind: 'coins', amount, seconds: 0 };
}

// Advance the economy by dt seconds. dt-LINEAR so sim == live game.
// Returns coins earned this step (for fly-to-counter visualisation).
export function tickEconomy(S: GameState, dt: number): number {
  // --- Surge dynamics ---
  S.surge.lastGnaw = (S.surge.lastGnaw || 0) + dt;
  if (S.surge.timeLeft > 0) {
    S.surge.timeLeft -= dt;
    // ramp toward max while active
    S.surge.mult = lerp(S.surge.mult, surgeMaxMult(S), clamp(dt * 6, 0, 1));
    if (S.surge.timeLeft <= 0) { S.surge.timeLeft = 0; S.surge.meter = 0; }
  } else {
    S.surge.mult = lerp(S.surge.mult, 1, clamp(dt * 4, 0, 1));
    if (S.surge.lastGnaw > CFG.surgeDecayGap) {
      S.surge.meter = clamp(S.surge.meter - CFG.surgeMeterDecay * dt, 0, 1);
    }
  }
  // --- Timed multipliers ---
  if (S.boostTimeLeft > 0) { S.boostTimeLeft = Math.max(0, S.boostTimeLeft - dt); }
  if (S.boostCooldownLeft > 0) { S.boostCooldownLeft = Math.max(0, S.boostCooldownLeft - dt); }
  if (S.frenzyTimeLeft > 0) { S.frenzyTimeLeft = Math.max(0, S.frenzyTimeLeft - dt); }

  // --- Passive income (jam-aware) ---
  const earned = passiveCps(S) * dt;
  if (earned > 0) {
    S.coins += earned;
    S.totalEarnedRun += earned; S.totalEarnedAll += earned;
  }
  S.playSeconds = (S.playSeconds || 0) + dt;
  return earned;
}

// Offline / catch-up earnings for elapsed seconds (capped; Deep Pools raises it).
export function computeOffline(S: GameState, elapsedSec: number): { coins: number; capped: boolean; seconds: number; rawSeconds: number } {
  const cap = offlineCapHours(S) * 3600;
  const eff = Math.min(elapsedSec, cap);
  const coins = idleCps(S) * eff;   // idle floor (no surge/boost/frenzy) while away
  return { coins, capped: elapsedSec > cap, seconds: eff, rawSeconds: elapsedSec };
}
export function grantOffline(S: GameState, coins: number): void {
  grantCoins(S, coins);
}
