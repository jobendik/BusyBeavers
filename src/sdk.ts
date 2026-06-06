/* ====================================================================== *
 * CRAZYGAMES SDK — every call guarded; perfect no-op when SDK absent.
 * ====================================================================== */
interface AdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (e: unknown) => void;
}
type AnySdk = {
  init?: () => Promise<void> | void;
  game?: {
    loadingStart?: () => void;
    loadingStop?: () => void;
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happytime?: () => void;
    inviteLink?: (params: Record<string, unknown>) => Promise<string> | string;
  };
  ad?: {
    requestAd?: (type: string, callbacks: AdCallbacks) => void;
  };
  user?: {
    isUserAccountAvailable?: boolean;
    getUser?: () => Promise<{ username?: string; profilePictureUrl?: string } | null>;
  };
  // localStorage-like persistent storage; syncs to the player's CrazyGames
  // account when signed in, otherwise falls back to device storage. Synchronous.
  data?: {
    getItem?: (key: string) => string | null;
    setItem?: (key: string, value: string) => void;
    removeItem?: (key: string) => void;
    clear?: () => void;
  };
};

export const SDK = (function () {
  let sdk: AnySdk | null = null, available = false, adInFlight = false;
  let username: string | null = null;
  let lastMidgame = 0;   // timestamp of the last midgame ad (frequency cap)
  const MIDGAME_MIN_GAP_MS = 90_000;
  function get(): AnySdk | null {
    try {
      const cg = (typeof window !== 'undefined') ? (window as unknown as { CrazyGames?: { SDK?: AnySdk } }).CrazyGames : null;
      return (cg && cg.SDK) || null;
    } catch { return null; }
  }
  async function init(): Promise<boolean> {
    sdk = get();
    if (!sdk) return false;
    try {
      if (sdk.init) { await sdk.init(); }
      available = true;
      void fetchUser();
      return true;
    } catch { available = false; return false; }
  }
  async function fetchUser(): Promise<void> {
    try {
      if (available && sdk?.user?.getUser) {
        const u = await sdk.user.getUser();
        username = (u && u.username) || null;
      }
    } catch { username = null; }
  }
  function getUsername(): string | null { return username; }
  function loadingStart(): void { try { if (available && sdk?.game?.loadingStart) sdk.game.loadingStart(); } catch { /* ignore */ } }
  function loadingStop(): void { try { if (available && sdk?.game?.loadingStop) sdk.game.loadingStop(); } catch { /* ignore */ } }
  function gameplayStart(): void { try { if (available && sdk?.game?.gameplayStart) sdk.game.gameplayStart(); } catch { /* ignore */ } }
  function gameplayStop(): void { try { if (available && sdk?.game?.gameplayStop) sdk.game.gameplayStop(); } catch { /* ignore */ } }
  function happytime(): void { try { if (available && sdk?.game?.happytime) sdk.game.happytime(); } catch { /* ignore */ } }

  // Rewarded video. onReward fires ONLY on real completion (or local-dev grant).
  // On adError / no-fill, grant nothing but never break.
  function requestRewarded(onReward?: () => void, onFail?: (e: unknown) => void): void {
    if (adInFlight) { if (onFail) onFail('busy'); return; }
    if (!available || !sdk?.ad?.requestAd) {
      // SDK absent (local / non-CrazyGames host): keep the game fully enjoyable
      // by granting the opt-in boost directly. Never paywalled.
      if (onReward) onReward();
      return;
    }
    adInFlight = true;
    try {
      sdk.ad.requestAd('rewarded', {
        adStarted: () => { gameplayStop(); },
        adFinished: () => { adInFlight = false; gameplayStart(); if (onReward) onReward(); },
        adError: (e) => { adInFlight = false; gameplayStart(); if (onFail) onFail(e); },
      });
    } catch (e) { adInFlight = false; if (onFail) onFail(e); }
  }
  // Midgame (interstitial) ad — shown at NATURAL breaks only (section unlock,
  // prestige), never mid-action, and frequency-capped per CrazyGames guidance.
  function midgame(): void {
    if (!available || !sdk?.ad?.requestAd || adInFlight) return;
    const now = (typeof Date !== 'undefined' && Date.now) ? Date.now() : 0;
    if (now - lastMidgame < MIDGAME_MIN_GAP_MS) return;
    lastMidgame = now;
    adInFlight = true;
    try {
      sdk.ad.requestAd('midgame', {
        adStarted: () => { gameplayStop(); },
        adFinished: () => { adInFlight = false; gameplayStart(); },
        adError: () => { adInFlight = false; gameplayStart(); },
      });
    } catch { adInFlight = false; }
  }

  // Invite / share. Prefers the CrazyGames invite link, then the Web Share
  // sheet, then clipboard. Always guarded; returns the shared URL or null.
  async function inviteFriends(): Promise<string | null> {
    let url: string | null = null;
    try {
      if (available && sdk?.game?.inviteLink) {
        url = await sdk.game.inviteLink({ ref: 'invite' });
      }
    } catch { url = null; }
    if (!url) { try { url = (typeof location !== 'undefined') ? location.href : null; } catch { url = null; } }
    if (!url) return null;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: 'Busy Beavers: Logjam River', text: 'Come run the river with me! 🦫', url });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      }
    } catch { /* user dismissed share / clipboard blocked */ }
    return url;
  }

  // Persistent storage. Prefers CrazyGames cloud data (cross-device for signed-in
  // players); falls back to device localStorage. Every path guarded so a save is
  // never lost to a thrown SDK/quota error.
  function lsGet(key: string): string | null { try { return (typeof localStorage !== 'undefined' && localStorage) ? localStorage.getItem(key) : null; } catch { return null; } }
  function lsSet(key: string, value: string): void { try { if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(key, value); } catch { /* ignore */ } }
  function lsRemove(key: string): void { try { if (typeof localStorage !== 'undefined' && localStorage) localStorage.removeItem(key); } catch { /* ignore */ } }
  const storage = {
    isCloud(): boolean { return !!(available && sdk?.data?.getItem); },
    getItem(key: string): string | null {
      try { if (available && sdk?.data?.getItem) return sdk.data.getItem(key); } catch { /* fall through */ }
      return lsGet(key);
    },
    setItem(key: string, value: string): void {
      try { if (available && sdk?.data?.setItem) { sdk.data.setItem(key, value); return; } } catch { /* fall through */ }
      lsSet(key, value);
    },
    removeItem(key: string): void {
      try { if (available && sdk?.data?.removeItem) { sdk.data.removeItem(key); return; } } catch { /* fall through */ }
      lsRemove(key);
    },
  };

  // Leaderboard: clean integration point, intentionally a guarded no-op.
  // TODO: confirm exact CrazyGames leaderboard API from docs before enabling.
  //   Do NOT guess the method signature. Once verified, implement along the
  //   lines of:  if(available && sdk.leaderboard && sdk.leaderboard.submitScore)
  //              sdk.leaderboard.submitScore({ score: value, ... });
  function submitScore(/*value*/): void { /* no-op until the official signature is confirmed */ }

  return {
    init, available: () => available, loadingStart, loadingStop,
    gameplayStart, gameplayStop, happytime, requestRewarded, submitScore,
    midgame, inviteFriends, getUsername, storage,
  };
})();
