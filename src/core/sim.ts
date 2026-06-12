/* ====================================================================== *
 * Headless economy timeline simulation. Models a reasonable ACTIVE player:
 * gnaws continuously early, then greedily buys the cheapest beneficial item,
 * hires workers, and opens a new section as soon as affordable. Returns the
 * progression milestones + max purchase gap. Shares the exact same economy
 * functions as the live game, so the timeline is faithful.
 * ====================================================================== */
import { CFG } from '../config';
import { UPGRADES } from '../data/upgrades';
import { WORKERS } from '../data/workers';
import { SECTIONS } from '../data/sections';
import { newState } from './state';
import {
  gnawComplete, tickEconomy, canUnlockSection, sectionCost, tryUnlockSection,
  upgradeMaxed, upgradeCost, workerMaxed, workerCost, tryBuyUpgrade, tryHireWorker,
  idleCps, prestigeYield,
} from './economy';

export interface SimOptions {
  minutes?: number;
  dt?: number;
  activeSeconds?: number;
}

export interface SimEvent { t: number; label: string; coins: number }

export interface SimResult {
  firstReward: number | null;
  firstUpgrade: number | null;
  firstWorker: number | null;
  firstSection: number | null;
  firstSurge: number | null;
  maxPurchaseGap: number;
  finalCoins: number;
  finalSection: number;
  finalCps: number;
  acornsEarnable: number;
  timeline: SimEvent[];
}

export function simulateTimeline(opts?: SimOptions): SimResult {
  opts = opts || {};
  const minutes = opts.minutes || 15;
  const dt = opts.dt || 0.1;
  const tapsForSeconds = opts.activeSeconds !== undefined ? opts.activeSeconds : minutes * 60;
  const Ssim = newState();
  let t = 0;
  const ev: SimEvent[] = []; let lastBuy = 0, maxGap = 0;
  let firstUpgrade: number | null = null, firstWorker: number | null = null, firstSection: number | null = null, firstSurge: number | null = null, firstReward: number | null = null;
  let gnawAcc = 0;
  const log = (label: string): void => { ev.push({ t: +t.toFixed(1), label, coins: Math.floor(Ssim.coins) }); };
  const noteBuy = (): void => { const gap = t - lastBuy; if (gap > maxGap && t > 2) maxGap = gap; lastBuy = t; };

  const steps = Math.floor(minutes * 60 / dt);
  for (let i = 0; i < steps; i++) {
    // active player gnaws while within active window
    if (t < tapsForSeconds) {
      gnawAcc += dt;
      const period = firstReward === null ? CFG.firstBiteSeconds : CFG.gnawSeconds;
      while (gnawAcc >= period) {
        gnawAcc -= period;
        const before = Ssim.stats.surges || 0;
        gnawComplete(Ssim, {});
        if (firstReward === null) { firstReward = t; }
        if (firstSurge === null && (Ssim.stats.surges || 0) > before) { firstSurge = t; log('first Sap Surge'); }
      }
    }
    tickEconomy(Ssim, dt);

    // --- greedy purchasing: keep buying while something is affordable ---
    let bought = true, guard = 0;
    while (bought && guard++ < 40) {
      bought = false;
      // 1) open next section if affordable (players love the jump)
      if (canUnlockSection(Ssim) && Ssim.coins >= sectionCost(Ssim)) {
        tryUnlockSection(Ssim); bought = true; noteBuy();
        if (firstSection === null) { firstSection = t; }
        log('open section ' + Ssim.section + ' (' + SECTIONS[Ssim.section].name + ')');
        continue;
      }
      // 2) otherwise buy the cheapest beneficial (non-maxed) upgrade/worker
      let best: { id: string } | null = null, bestCost = Infinity, bestKind: 'u' | 'w' | null = null, bestId: string | null = null;
      for (const u of UPGRADES) { if (u.kind === 'speed' || u.kind === 'lucky' || u.kind === 'surge') continue; if (upgradeMaxed(Ssim, u.id)) continue; const c = upgradeCost(Ssim, u.id); if (c < bestCost) { bestCost = c; best = u; bestKind = 'u'; bestId = u.id; } }
      for (const w of WORKERS) { if (workerMaxed(Ssim, w.id)) continue; const c = workerCost(Ssim, w.id); if (c < bestCost) { bestCost = c; best = w; bestKind = 'w'; bestId = w.id; } }
      if (best && bestId && Ssim.coins >= bestCost) {
        let okBuy = false;
        if (bestKind === 'u') { okBuy = tryBuyUpgrade(Ssim, bestId); if (okBuy && firstUpgrade === null) { firstUpgrade = t; log('first upgrade (' + bestId + ')'); } }
        else { const wasFirst = !Ssim.firstWorkerHired; okBuy = tryHireWorker(Ssim, bestId); if (okBuy && wasFirst && firstWorker === null) { firstWorker = t; log('first worker (' + bestId + ')'); } }
        if (okBuy) { bought = true; noteBuy(); }
      }
    }
    t += dt;
  }
  return {
    firstReward, firstUpgrade, firstWorker, firstSection, firstSurge,
    maxPurchaseGap: +maxGap.toFixed(1),
    finalCoins: Math.floor(Ssim.coins),
    finalSection: Ssim.section,
    finalCps: +idleCps(Ssim).toFixed(2),
    acornsEarnable: prestigeYield(Ssim),
    timeline: ev,
  };
}
