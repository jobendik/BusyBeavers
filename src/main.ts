/* ====================================================================== *
 * BOOT — wires the modules together; exposes window.__GAME__ for the
 * headless test harness, mirroring the original single-file surface.
 * ====================================================================== */
import './styles.css';

import { CFG } from './config';
import { SECTIONS } from './data/sections';
import { UPGRADES } from './data/upgrades';
import { WORKERS } from './data/workers';
import { PERKS } from './data/perks';
import { QUESTS } from './data/quests';
import { S, setS, Game } from './core/store';
import { newState, resetRun } from './core/state';
import { migrate, saveGame, loadGame, clearSave } from './core/save';
import {
  upgradeCost, workerCost, sectionCost, canUnlockSection,
  valuePerLog, passiveCps, idleCps, workerLogsPerSec, autoGnawLogsPerSec,
  multUpgrades, multWorkers, sectionMult, acornMult,
  prestigeYield, prestigeGain,
  tryBuyUpgrade, tryHireWorker, tryUnlockSection, tryPrestige, gnawComplete,
  tickEconomy, tickEvents, tapJam, catchGolden, jamReward,
  computeOffline, grantOffline, grantCoins, grantAcorns,
  upgradeBulkCost, workerBulkCost, upgradeMaxAffordable, workerMaxAffordable,
  tryBuyUpgradeBulk, tryHireWorkerBulk, upgradeRemaining, workerRemaining,
  perkCost, perkLevel, tryBuyPerk,
  gnawerMilestoneMult, autoMilestoneMult, surgeMaxMult, surgeDuration,
  offlineCapHours, goldenRewardMult,
} from './core/economy';
import { simulateTimeline } from './core/sim';
import { ACHIEVEMENTS } from './data/achievements';
import { checkAchievements, achievementsUnlockedCount } from './core/achievements';
import { isBrowser, nowMs } from './util/env';
import { SDK } from './sdk';
import { initWorld } from './render/world';
import {
  buildUI, refreshQuests, checkDaily, applyReturn, settleOffline, showBanner,
} from './ui';
import { startLoop, onHide, onShow } from './loop';

async function boot(): Promise<void> {
  SDK.loadingStart();
  await SDK.init();
  const loaded = loadGame();
  if (loaded) { setS(loaded); }
  else { setS(newState()); }
  // Silently grant any achievements already satisfied by a pre-existing save so
  // returning players don't get flooded with toasts on first load; live play
  // toasts only the ones newly earned this session.
  checkAchievements(S);

  if (isBrowser()) {
    initWorld();   // set up canvas/render/input + the Game._* contract
    buildUI();
    // tap hint placement — points at Chip on the forest bank
    const h = document.getElementById('tapHint');
    if (h && !S.firstWorkerHired && (S.stats.trees || 0) < 3) {
      h.style.display = 'block'; h.style.left = '50%'; h.style.top = '24%'; h.style.transform = 'translateX(-50%)';
    }
    // pre-seed a demo log so the very first frame is alive (0-3s)
    if (Game._spawnLog) { Game._spawnLog(false); }
    Game.dispCoins = S.coins;
    // return / offline on load
    const elapsed = (nowMs() - (S.lastSeen || nowMs())) / 1000;
    applyReturn(elapsed);
    checkDaily();
    refreshQuests();
    // lifecycle
    document.addEventListener('visibilitychange', () => { document.hidden ? onHide() : onShow(); });
    window.addEventListener('pagehide', onHide);
    window.addEventListener('blur', () => saveGame(S));
    // reveal
    const veil = document.getElementById('loadVeil');
    if (veil) { veil.style.opacity = '0'; setTimeout(() => veil.classList.add('hidden'), 420); }
    startLoop();
    // personalised greeting once the CrazyGames user (if any) resolves
    setTimeout(() => { const name = SDK.getUsername(); if (name) showBanner('Welcome, ' + name + '! 🦫'); }, 1500);
  }
  SDK.loadingStop();
}

/* ---- window.__GAME__ : clean testable surface for the headless harness ---- */
const __API__ = {
  CFG, SECTIONS, UPGRADES, WORKERS, PERKS, QUESTS,
  newState, migrate, resetRun,
  // economy
  upgradeCost, workerCost, sectionCost, canUnlockSection,
  valuePerLog, passiveCps, idleCps, workerLogsPerSec, autoGnawLogsPerSec,
  multUpgrades, multWorkers, sectionMult, acornMult,
  prestigeYield, prestigeGain,
  gnawerMilestoneMult, autoMilestoneMult, surgeMaxMult, surgeDuration,
  offlineCapHours, goldenRewardMult,
  // actions
  tryBuyUpgrade, tryHireWorker, tryUnlockSection, tryPrestige, gnawComplete,
  tickEconomy, computeOffline, grantOffline, grantCoins, grantAcorns,
  // river events
  tickEvents, tapJam, catchGolden, jamReward,
  // grove perks
  perkCost, perkLevel, tryBuyPerk,
  // bulk buying (×N / Max)
  upgradeBulkCost, workerBulkCost, upgradeMaxAffordable, workerMaxAffordable,
  tryBuyUpgradeBulk, tryHireWorkerBulk, upgradeRemaining, workerRemaining,
  // save
  saveGame, loadGame, clearSave,
  // state accessors
  getState: () => S, setState: (s: typeof S) => { setS(s); },
  boot,
  // test surface for the deferred offline-earnings modal flow
  peekOfflinePending: () => (Game && Game._offlinePending) || 0,
  collectOffline: () => { settleOffline(1); },
  // achievements
  ACHIEVEMENTS, checkAchievements, achievementsUnlockedCount,
  // headless economy timeline simulation
  simulateTimeline,
};

declare global {
  interface Window { __GAME__?: typeof __API__ }
}

if (typeof window !== 'undefined') { window.__GAME__ = __API__; }
if (typeof globalThis !== 'undefined') { (globalThis as { __GAME__?: typeof __API__ }).__GAME__ = __API__; }

// Auto-boot in the browser.
if (isBrowser()) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else void boot();
}
