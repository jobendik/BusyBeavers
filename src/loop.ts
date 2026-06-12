/* ====================================================================== *
 * MAIN LOOP — delta time, render decoupled, pause on hidden tab.
 * Plus river events (jams / golden logs), milestone celebrations and
 * visibility/lifecycle handling.
 * ====================================================================== */
import { S, Game } from './core/store';
import { CFG } from './config';
import { tickEconomy, tickEvents } from './core/economy';
import { saveGame } from './core/save';
import { isBrowser, nowMs } from './util/env';
import { fmt } from './util/format';
import { Audio } from './audio';
import { SDK } from './sdk';
import { Haptics } from './haptics';
import { checkQuests, checkAchievementToasts, updateHUD, settleOffline, applyReturn, showBanner } from './ui';

let rafId: number | null = null;
let lastT = 0, hidden = false, uiAcc = 0;

function frame(now: number): void {
  rafId = requestAnimationFrame(frame);
  if (hidden) return;
  if (!lastT) lastT = now;
  let dt = (now - lastT) / 1000; lastT = now;
  if (dt > CFG.dtClamp) dt = CFG.dtClamp;   // tab-throttle / breakpoint safety
  step(dt);
}

function step(dt: number): void {
  Audio.frame();
  // economy (same fn the sim uses)
  const earned = tickEconomy(S, dt);
  // river events: logjams + golden logs (live play only — never sim/offline)
  const ev = tickEvents(S, dt);
  if (Game._events) {
    if (ev.spawnJam) Game._events.spawnJam();
    if (ev.jamExpired) Game._events.clearJamVisual(false);
    if (ev.spawnGold) Game._events.spawnGoldenLog();
  }
  // gnaw + world
  if (Game._updateGnaw) Game._updateGnaw(dt);
  if (Game.comboTimer > 0) { Game.comboTimer -= dt; if (Game.comboTimer <= 0) Game.combo = 0; }
  if (Game._updaters) {
    Game._updaters.syncBeavers();
    Game._updaters.updateSpawner(dt);
    Game._updaters.updateLogs(dt);
    Game._updaters.updateBeavers(dt);
    Game._updaters.updateParticles(dt);
    Game._updaters.updateCoinFlies(dt);
    Game._updaters.updateFloatNums(dt);
  }
  // coin-fly for passive earnings: throttled so the bank visibly fills even when
  // idling, without one fly per coin (which would be impossible at high cps).
  if (earned > 0 && Game._fx && Game._scene) {
    Game._passiveFlyT = (Game._passiveFlyT || 0) + dt;
    if (Game._passiveFlyT > 0.45) {
      Game._passiveFlyT = 0;
      const sx = Game._scene.riverCenterX(Game._scene.stationY()), sy = Game._scene.stationY();
      Game._fx.spawnCoinFly(sx, sy);
    }
  }
  // quests + milestone round numbers + achievements
  checkQuests();
  checkMilestones();
  checkAchievementToasts();
  // render
  if (Game.render) Game.render(dt);
  // UI (throttled to ~15Hz)
  uiAcc += dt; if (uiAcc > 0.066) { updateHUD(uiAcc); uiAcc = 0; }
  // autosave
  Game._saveAcc = (Game._saveAcc || 0) + dt;
  if (Game._saveAcc > CFG.autosaveSeconds) { Game._saveAcc = 0; saveGame(S); }
}

let lastMilestoneCoins = 0;
function checkMilestones(): void {
  // celebrate crossing powers of 10 in total earned
  const t = S.totalEarnedRun;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(10, t))));
  if (mag > lastMilestoneCoins && t >= mag && mag >= 1000) {
    lastMilestoneCoins = mag;
    if (isBrowser()) {
      showBanner(fmt(mag) + ' coins!'); if (S.settings.sound) Audio.milestone(); Haptics.milestone(); SDK.happytime();
      Game._fx && Game._fx.burst(Game.W * 0.16, 40, S.section, 16);
    }
  }
}

/* ---- Visibility / lifecycle ---- */
export function onHide(): void {
  hidden = true;
  settleOffline(1);   // safety: if the offline modal was open, grant the owed base before leaving
  SDK.gameplayStop(); saveGame(S);
}
export function onShow(): void {
  hidden = false; lastT = 0;
  // catch-up earnings for the time we were paused/away
  const elapsed = (nowMs() - (S.lastSeen || nowMs())) / 1000;
  applyReturn(elapsed);
  S.lastSeen = nowMs();   // mark so the resumed loop doesn't re-credit this gap
  SDK.gameplayStart();
}

export function startLoop(): void {
  rafId = requestAnimationFrame(frame);
}

export function isLoopRunning(): boolean { return rafId !== null; }
