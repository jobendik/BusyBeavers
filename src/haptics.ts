/* ====================================================================== *
 * HAPTICS — light vibration feedback for mobile. Fully guarded: a no-op on
 * desktop / unsupported browsers, and respects the player's haptics setting.
 * Patterns are kept short and sparse so play never feels buzzy.
 * ====================================================================== */
import { S } from './core/store';

function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

function buzz(pattern: number | number[]): void {
  if (!S.settings.haptics) return;
  if (!canVibrate()) return;
  try { navigator.vibrate(pattern); } catch { /* ignore */ }
}

export const Haptics = {
  gnaw(): void { buzz(7); },                       // tiny tick per bite
  surge(): void { buzz([18, 40, 28]); },           // celebratory double pulse
  buy(): void { buzz(12); },                        // satisfying confirm
  milestone(): void { buzz([22, 30, 22]); },        // round-number / quest
  section(): void { buzz([20, 35, 35]); },          // tier unlock
  prestige(): void { buzz([30, 40, 30, 40, 60]); }, // big reset payoff
  cancel(): void { /* reserved */ },
};
