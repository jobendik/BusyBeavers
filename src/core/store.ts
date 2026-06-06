/* ====================================================================== *
 * STORE — the single source of shared, mutable runtime state.
 *
 * `S` is exported as a live binding: importers read the current state through
 * it and ES-module semantics propagate reassignment from `setS()`. The economy
 * functions take state as an explicit parameter and never touch this module, so
 * they stay pure and testable; only the render/UI/loop layers consume `S` here.
 * ====================================================================== */
import type { GameState, GameRuntime, UIRefs } from '../types';
import { newState } from './state';

export let S: GameState = newState();
export function setS(s: GameState): void { S = s; }

// Shared juice/particle structures (also safe headless).
export const Game: GameRuntime = {
  logs: [], particles: [], floaters: [], coinFlies: [], beavers: [], floatNums: [],
  shake: 0, cam: { y: 0, targetY: 0, trans: 0 },
  spawnAcc: 0, gnawHold: false, gnawTimer: 0, gnawStarted: false, combo: 0, comboTimer: 0,
  dispCoins: 0, dispRate: 0,
  tutorialDone: false,
  W: 400, H: 700, dpr: 1,
};

export const UI: UIRefs = {};
