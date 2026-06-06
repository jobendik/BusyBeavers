/* ====================================================================== *
 * Environment guards — keep the game loadable headlessly (no DOM).
 * ====================================================================== */
export function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined' && !!document.getElementById;
}

export function nowMs(): number {
  return (typeof Date !== 'undefined' && Date.now) ? Date.now() : 0;
}
