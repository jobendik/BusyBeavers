/* ====================================================================== *
 * UI GLUE (browser only) — DOM HUD, buy cards, modals, quests, daily,
 * offline-earnings flow, and the juice that ties it to the world.
 * ====================================================================== */
import type { CardElement, CardOption, Quest, Settings } from './types';
import { S, setS, Game, UI } from './core/store';
import { CFG } from './config';
import { SECTIONS } from './data/sections';
import { UPGRADES } from './data/upgrades';
import { WORKERS } from './data/workers';
import { QUESTS } from './data/quests';
import { clamp, lerp } from './util/math';
import { fmt, fmtTime } from './util/format';
import { isBrowser, nowMs } from './util/env';
import { Audio } from './audio';
import { SDK } from './sdk';
import { Haptics } from './haptics';
import { newState } from './core/state';
import { clearSave } from './core/save';
import {
  workerCount, upgLevel,
  canUnlockSection, sectionCost, prestigeYield, acornMult,
  idleCps, boostActive, passiveCps,
  tryUnlockSection, tryPrestige,
  computeOffline, grantOffline,
  upgradeRemaining, workerRemaining,
  upgradeBulkCost, workerBulkCost, upgradeMaxAffordable, workerMaxAffordable,
  tryBuyUpgradeBulk, tryHireWorkerBulk,
  workerLogsPerSec, valuePerLog,
} from './core/economy';
import { ACHIEVEMENTS } from './data/achievements';
import { checkAchievements, achievementsUnlockedCount } from './core/achievements';
import type { BuyMode } from './types';

function byId(id: string): HTMLElement { return document.getElementById(id) as HTMLElement; }

export function showBanner(txt: string): void {
  if (!isBrowser()) return;
  const el = byId('bannerTxt'); if (!el) return; el.textContent = txt;
  el.style.transition = 'none'; el.style.transform = 'scale(0)';
  requestAnimationFrame(() => {
    el.style.transition = 'transform .4s cubic-bezier(.2,1.5,.4,1)'; el.style.transform = 'scale(1)';
    setTimeout(() => {
      el.style.transition = 'transform .3s,opacity .3s'; el.style.transform = 'scale(0.6)'; el.style.opacity = '0';
      setTimeout(() => { el.style.opacity = '1'; el.style.transform = 'scale(0)'; }, 300);
    }, 1200);
  });
}
export function onFirstInteraction(): void {
  if (Game._interacted) return; Game._interacted = true;
  SDK.gameplayStart();
}
export function hideTapHint(): void {
  if (isBrowser()) { const h = document.getElementById('tapHint'); if (h) h.style.display = 'none'; }
  Game.tutorialDone = true;
}

export function buildUI(): void {
  if (!isBrowser()) return;
  UI.coinAmt = byId('coinAmt');
  UI.coinBox = document.querySelector('.coinbox') as HTMLElement | null;
  UI.coinRate = byId('coinRate');
  UI.acornAmt = byId('acornAmt');
  UI.surgeFill = byId('surgeFill');
  UI.surgeWrap = byId('surgeWrap');
  UI.surgeLbl = byId('surgeLbl');
  UI.lostBox = byId('lostBox');
  UI.lostAmt = byId('lostAmt');
  UI.cards = byId('cards');
  UI.questBar = byId('questBar');
  UI.boostBtn = byId('boostBtn');
  UI.boostPip = byId('boostPip');
  UI.tab = 'crew';
  UI.buyMode = 1;

  // tabs
  document.querySelectorAll('.tab').forEach(t => {
    t.addEventListener('click', () => {
      Audio.init(); Audio.resume(); UI.tab = (t as HTMLElement).dataset.tab;
      document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
      renderCards(true);
    });
  });
  // buy-mode selector (×1 / ×10 / Max)
  document.querySelectorAll('#buyModes .bm').forEach(b => {
    b.addEventListener('click', () => {
      const amt = (b as HTMLElement).dataset.amt;
      UI.buyMode = (amt === 'max' ? 'max' : (parseInt(amt || '1', 10) as 1 | 10)) as BuyMode;
      document.querySelectorAll('#buyModes .bm').forEach(x => x.classList.toggle('active', x === b));
      Haptics.buy();
      renderCards(true);
    });
  });
  // boost
  UI.boostBtn.addEventListener('click', () => {
    Audio.init(); Audio.resume();
    if (S.boostCooldownLeft > 0 || boostActive(S)) return;
    SDK.requestRewarded(() => {
      S.boostTimeLeft = CFG.boostSeconds; S.boostCooldownLeft = CFG.boostSeconds + CFG.boostCooldown;
      showBanner(CFG.boostMult + '× BOOST!'); if (S.settings.sound) Audio.milestone(); SDK.happytime();
    }, () => { /* no-fill: degrade gracefully, tiny consolation */ S.coins += idleCps(S) * 15; });
  });

  // achievements modal wiring
  byId('trophyBtn').addEventListener('click', () => openAchievements());
  byId('closeAch').addEventListener('click', () => closeModal('achModal'));

  // settings modal wiring
  byId('gearBtn').addEventListener('click', () => openModal('settingsModal'));
  byId('closeSettings').addEventListener('click', () => closeModal('settingsModal'));
  bindToggle('tgSound', 'sound', v => Audio.setEnabled(v));
  bindToggle('tgMusic', 'music', v => Audio.setMusic(v));
  bindToggle('tgHaptics', 'haptics', v => { if (v) Haptics.buy(); });
  bindToggle('tgMotion', 'motion', () => { /* read directly from settings */ });
  byId('inviteBtn').addEventListener('click', () => { Haptics.buy(); void SDK.inviteFriends(); });
  byId('hardReset').addEventListener('click', () => {
    if (confirm('Hard reset? This wipes ALL progress including Golden Acorns.')) {
      clearSave(); setS(newState()); closeModal('settingsModal'); renderCards(true); refreshQuests();
      showBanner('Fresh start!');
    }
  });
  byId('openPrestige').addEventListener('click', () => { closeModal('settingsModal'); openPrestige(); });

  // prestige modal
  byId('prestigeCancel').addEventListener('click', () => closeModal('prestigeModal'));
  byId('prestigeGo').addEventListener('click', () => {
    const g = tryPrestige(S);
    if (g) {
      closeModal('prestigeModal'); showBanner('🌊 +' + g + ' Golden Acorns!'); if (S.settings.sound) Audio.prestige(); Haptics.prestige(); SDK.happytime();
      Game.beavers.length = 0; renderCards(true); refreshQuests();
      SDK.midgame();   // natural break: show a frequency-capped interstitial
    }
  });
  // offline modal — earnings are granted ONLY on the player's choice (1x collect,
  // 2x watch-ad), never before, so there is no double-grant. settleOffline()
  // guarantees the owed base is granted exactly once on any exit path.
  byId('offlineCollect').addEventListener('click', () => { settleOffline(1); closeModal('offlineModal'); });
  byId('offlineDouble').addEventListener('click', () => {
    if (!(Game._offlinePending > 0)) { closeModal('offlineModal'); return; }
    SDK.requestRewarded(
      () => { settleOffline(2); showBanner('Doubled!'); if (S.settings.sound) Audio.milestone(); SDK.happytime(); closeModal('offlineModal'); },
      () => { settleOffline(1); closeModal('offlineModal'); });   // ad failed: still grant owed base
  });
  // daily modal
  byId('dailyClaim').addEventListener('click', () => { claimDaily(); closeModal('dailyModal'); });

  renderCards(true); refreshQuests();
}

function bindToggle(id: string, key: keyof Settings, cb: (v: boolean) => void): void {
  const el = document.getElementById(id); if (!el) return;
  el.classList.toggle('on', !!S.settings[key]);
  el.addEventListener('click', () => { S.settings[key] = !S.settings[key]; el.classList.toggle('on', S.settings[key]); cb(S.settings[key]); });
}
export function openModal(id: string): void { const m = document.getElementById(id); if (m) { m.classList.add('show'); SDK.gameplayStop(); } }
export function closeModal(id: string): void { const m = document.getElementById(id); if (m) { m.classList.remove('show'); SDK.gameplayStart(); } }

/* ---- Cards (Crew / Upgrades / Expand) ---- */
function cardEl(o: CardOption): CardElement {
  const div = document.createElement('div') as CardElement; div.className = 'card' + (o.locked ? ' locked' : '');
  div.innerHTML = `<div class="cic">${o.icon}</div>
    <div class="cmid"><div class="cname">${o.name}${o.lvl !== undefined ? ` <span class="clvl">${o.lvl}</span>` : ''}</div>
    <div class="cdesc">${o.desc}</div><div class="cdelta"></div></div>
    <div class="ccost"><span class="costval">${o.costTxt}</span><small class="csub">${o.sub || ''}</small></div>`;
  div._refresh = () => { /* states refreshed centrally in refreshCardStates */ };
  if (!o.locked) div.addEventListener('click', o.onClick);
  return div;
}

// Restart the green confirm-pulse on a card (used after a successful buy).
function pulseCard(key: string): void {
  const el = UI._cardEls?.[key]; if (!el) return;
  el.classList.remove('bought'); void el.offsetWidth; el.classList.add('bought');
}

// Hypothetical income factor of buying `n` of an item now → "▲ +57%" / "▲ ×3.4".
// Uses a throughput floor of 1 so value-only upgrades still preview meaningfully
// before any automation exists. Returns '' when the effect is negligible.
function previewIncome(): number {
  return Math.max(workerLogsPerSec(S), 1) * valuePerLog(S, { surge: 1, boost: 1 });
}
function previewDelta(kind: 'u' | 'w', id: string, n: number): string {
  if (n <= 0) return '';
  const before = previewIncome();
  if (before <= 0) return '';
  let cur: number;
  if (kind === 'u') { cur = S.upgrades[id] || 0; S.upgrades[id] = cur + n; }
  else { cur = S.workers[id] || 0; S.workers[id] = cur + n; }
  const after = previewIncome();
  if (kind === 'u') S.upgrades[id] = cur; else S.workers[id] = cur;
  const f = after / before;
  if (f <= 1.0001) return '';
  return f >= 10 ? '▲ ×' + f.toFixed(1) : '▲ +' + Math.round((f - 1) * 100) + '%';
}

/**
 * Resolve the current shop buy-multiplier for one buyable item:
 *  - `n`        : how many to actually buy on click (0 when unaffordable in Max)
 *  - `displayN` : the count whose price is shown (≥1, so Max always shows a price)
 *  - `cost`     : exact bulk cost for `displayN`
 *  - `maxed`    : nothing left to buy
 */
function buyPlan(kind: 'u' | 'w', id: string): { n: number; displayN: number; cost: number; maxed: boolean } {
  const mode = UI.buyMode ?? 1;
  const remaining = kind === 'u' ? upgradeRemaining(S, id) : workerRemaining(S, id);
  if (remaining <= 0) return { n: 0, displayN: 0, cost: Infinity, maxed: true };
  let n: number;
  if (mode === 'max') n = kind === 'u' ? upgradeMaxAffordable(S, id) : workerMaxAffordable(S, id);
  else n = Math.min(mode, remaining);
  const displayN = n >= 1 ? n : 1;
  const cost = kind === 'u' ? upgradeBulkCost(S, id, displayN) : workerBulkCost(S, id, displayN);
  return { n, displayN, cost, maxed: false };
}
export function renderCards(rebuild?: boolean): void {
  if (!isBrowser()) return;
  const list: CardOption[] = [];
  if (UI.tab === 'crew') {
    for (const w of WORKERS) {
      const id = w.id;
      list.push({
        key: 'w_' + id, icon: w.icon, name: w.name, desc: w.desc, lvl: workerCount(S, id), kind: 'w', id,
        getCost: () => { const p = buyPlan('w', id); return p.maxed ? Infinity : p.cost; },
        onClick: () => { const p = buyPlan('w', id); if (tryHireWorkerBulk(S, id, p.n) > 0) { buyFx(); Game.beavers && (Game.beavers.length = 0); pulseCard('w_' + id); refreshCardStates(); } },
      });
    }
  } else if (UI.tab === 'upg') {
    for (const u of UPGRADES) {
      const id = u.id;
      list.push({
        key: 'u_' + id, icon: u.icon, name: u.name, desc: u.desc, lvl: upgLevel(S, id), kind: 'u', id,
        getCost: () => { const p = buyPlan('u', id); return p.maxed ? Infinity : p.cost; },
        onClick: () => { const p = buyPlan('u', id); if (tryBuyUpgradeBulk(S, id, p.n) > 0) { buyFx(); pulseCard('u_' + id); refreshCardStates(); } },
      });
    }
  } else {
    // expand
    if (canUnlockSection(S)) {
      const next = SECTIONS[S.section + 1];
      list.push({
        key: 'sec', icon: '🗺', name: 'Open ' + next.name, desc: next.station + ' • ' + CFG.sectionOutputMult[S.section + 1] + '× output',
        getCost: () => sectionCost(S), onClick: () => { if (tryUnlockSection(S)) { sectionFx(); renderCards(true); refreshQuests(); } }, big: true,
      });
      // roadmap teasers for sections further downstream (display-only)
      for (let i = S.section + 2; i < SECTIONS.length && i <= S.section + 3; i++) {
        const sec = SECTIONS[i];
        list.push({
          key: 'teaser_' + i, icon: '🔒', name: sec.name, desc: sec.station + ' • ' + CFG.sectionOutputMult[i] + '× output',
          locked: true, getCost: () => CFG.sectionCosts[i], onClick: () => { /* locked */ },
        });
      }
    } else {
      list.push({
        key: 'pre', icon: '🌊', name: 'Release the Grand Dam', desc: 'Prestige for permanent Golden Acorns',
        getCost: () => 0, costTxtOverride: 'Prestige', onClick: () => openPrestige(),
      });
    }
    // prestige always visible in expand once you have a meaningful gain
    if (prestigeYield(S) >= CFG.prestigeMinAcorns) {
      list.push({
        key: 'pre2', icon: '🌰', name: 'Prestige now', desc: '+' + prestigeYield(S) + ' Golden Acorns ( ×1.05 each )',
        getCost: () => 0, costTxtOverride: 'Release', onClick: () => openPrestige(),
      });
    }
  }

  if (rebuild || !UI._cardEls || UI._cardKey !== UI.tab) {
    UI.cards!.innerHTML = ''; UI._cardEls = {}; UI._cardKey = UI.tab;
    for (const o of list) {
      const cost = o.getCost();
      o.costTxt = o.costTxtOverride || (cost === Infinity ? 'MAX' : fmt(cost));
      const el = cardEl(o); el._o = o; UI.cards!.appendChild(el); UI._cardEls[o.key] = el;
    }
    if (Game._measureSheet) Game._measureSheet();   // sheet height may have changed -> refit scene
  }
  refreshCardStates();
}
export function refreshCardStates(): void {
  if (!isBrowser() || !UI._cardEls) return;
  const anyAff: Record<string, boolean> = { crew: false, upg: false, exp: false };
  for (const key in UI._cardEls) {
    const el = UI._cardEls[key]; if (!el) continue; const o = el._o; if (!o) continue;
    const costEl = el.querySelector('.costval');
    const ccost = el.querySelector('.ccost');
    const lvlEl = el.querySelector('.clvl');
    const subEl = el.querySelector('.csub');
    const deltaEl = el.querySelector('.cdelta');
    if (!costEl || !ccost) continue;   // defensive: card DOM not as expected
    const hasOverride = !!o.costTxtOverride;
    let affordable: boolean, maxed = !!o.maxed, costTxt: string, subTxt = '', deltaTxt = '';

    if (o.locked) {
      // roadmap teaser: show the future cost, never affordable/clickable
      costTxt = fmt(o.getCost()); affordable = false; maxed = false;
    } else if (o.kind && o.id) {
      // buyable card: apply the live ×1/×10/Max plan
      const cur = o.kind === 'w' ? workerCount(S, o.id) : upgLevel(S, o.id);
      if (lvlEl) lvlEl.textContent = String(cur);
      const p = buyPlan(o.kind, o.id);
      maxed = p.maxed;
      if (maxed) { costTxt = 'MAX'; affordable = false; }
      else {
        costTxt = fmt(p.cost);
        affordable = S.coins >= p.cost && p.n >= 1;
        if (p.displayN > 1) subTxt = '×' + p.displayN;
        deltaTxt = previewDelta(o.kind, o.id, p.displayN);   // income-impact preview
      }
    } else {
      // section / prestige cards (override = always actionable)
      if (lvlEl && o.lvl !== undefined) lvlEl.textContent = String(o.lvl);
      const cost = o.getCost();
      if (hasOverride) { costTxt = o.costTxtOverride!; affordable = true; }
      else { costTxt = (o.maxed || cost === Infinity) ? 'MAX' : fmt(cost); affordable = cost !== Infinity && S.coins >= cost && !o.maxed; }
    }

    costEl.textContent = costTxt;
    if (subEl) subEl.textContent = subTxt;
    if (deltaEl) deltaEl.textContent = deltaTxt;
    el.classList.toggle('aff', affordable || hasOverride);
    el.classList.toggle('maxed', maxed);
    ccost.classList.toggle('ok', affordable || hasOverride);
    ccost.classList.toggle('no', !affordable && !hasOverride && !maxed);
    if (affordable) { if (key.startsWith('w_')) anyAff.crew = true; else if (key.startsWith('u_')) anyAff.upg = true; else anyAff.exp = true; }
  }
  document.querySelectorAll('.tab').forEach(t => { t.classList.toggle('has-aff', !!anyAff[(t as HTMLElement).dataset.tab as string]); });
}
function buyFx(): void { if (S.settings.sound) Audio.buy(); Game.chipSquash = 0.6; }
function sectionFx(): void {
  const next = SECTIONS[S.section];
  showBanner('🗺 ' + (next ? next.name : 'New Section') + '!');
  if (S.settings.sound) Audio.unlock();
  Haptics.section();
  Game.shake = 1; SDK.happytime();
  Game._fx && Game._fx.burst(Game.W / 2, Game.H * 0.4, S.section, 24);
  SDK.midgame();   // natural break: show a frequency-capped interstitial
}

/* ---- Prestige modal ---- */
export function openPrestige(): void {
  if (!isBrowser()) return;
  const g = prestigeYield(S);
  byId('prestigeGainAmt').textContent = String(g);
  const cur = acornMult(S), after = Math.pow(CFG.acornBonusPerAcorn, S.acorns + g);
  byId('prestigeSub').textContent =
    g < CFG.prestigeMinAcorns ? 'Earn more this run first (need ' + fmt(CFG.prestigeScaleDivisor) + ' total).'
      : 'Income multiplier: ×' + cur.toFixed(2) + ' → ×' + after.toFixed(2);
  byId('prestigeGo').style.opacity = g < CFG.prestigeMinAcorns ? '0.4' : '1';
  openModal('prestigeModal');
}

/* ---- Achievements ---- */
export function openAchievements(): void {
  if (!isBrowser()) return;
  const grid = byId('achGrid');
  grid.innerHTML = '';
  for (const a of ACHIEVEMENTS) {
    const un = !!S.achievements[a.id];
    const div = document.createElement('div');
    div.className = 'ach ' + (un ? 'un' : 'lk');
    let rew = '';
    if (a.reward?.acorns) rew = `<div class="a-rew">🌰 +${a.reward.acorns}</div>`;
    else if (a.reward?.coins) rew = `<div class="a-rew">🪙 +${fmt(a.reward.coins)}</div>`;
    div.innerHTML = `<div class="a-ic">${un ? a.icon : '🔒'}</div>
      <div class="a-mid"><div class="a-name">${un ? a.name : '???'}</div>
      <div class="a-desc">${a.desc}</div>${un ? rew : ''}</div>`;
    grid.appendChild(div);
  }
  byId('achCount').textContent = achievementsUnlockedCount(S) + ' / ' + ACHIEVEMENTS.length + ' unlocked';
  const tb = document.getElementById('trophyBtn'); if (tb) tb.classList.remove('has-new');
  openModal('achModal');
}

// Called each loop tick: unlock newly-satisfied achievements and toast them.
export function checkAchievementToasts(): void {
  const newly = checkAchievements(S);
  if (!newly.length || !isBrowser()) return;
  const tb = document.getElementById('trophyBtn'); if (tb) tb.classList.add('has-new');
  for (const a of newly) {
    showBanner('🏆 ' + a.name);
    if (S.settings.sound) Audio.milestone();
    Haptics.milestone();
  }
}

/* ---- Quests ---- */
export function questProgress(q: Quest): [number, number] {
  switch (q.type) {
    case 'stat': return [(S.stats as unknown as Record<string, number>)[q.key as string] || 0, q.target];
    case 'coins': return [Math.max(S.coins, S.totalEarnedRun), q.target];
    case 'section': return [S.section, q.target];
    case 'upgAny': return [S.stats.upgradesBought || 0, q.target];
    case 'workAny': return [S.stats.workersHired || 0, q.target];
    case 'work': return [workerCount(S, q.key as string), q.target];
    case 'upg': return [upgLevel(S, q.key as string), q.target];
  }
  return [0, 1];
}
export function checkQuests(): void {
  let advanced = false;
  while (S.questIndex < QUESTS.length) {
    const q = QUESTS[S.questIndex];
    const [cur, tar] = questProgress(q);
    if (cur >= tar) {
      // grant reward
      if (q.reward.coins) S.coins += q.reward.coins;
      if (q.reward.acorns) S.acorns += q.reward.acorns;
      if (q.reward.boost) { S.boostTimeLeft = CFG.boostSeconds; S.boostCooldownLeft = CFG.boostSeconds + CFG.boostCooldown; }
      S.questIndex++; advanced = true;
      if (isBrowser()) { showBanner('✓ Quest complete!'); if (S.settings.sound) Audio.milestone(); }
    } else break;
  }
  if (advanced) refreshQuests();
}
export function refreshQuests(): void {
  if (!isBrowser()) return;
  UI.questBar!.innerHTML = '';
  for (let i = S.questIndex; i < Math.min(S.questIndex + 2, QUESTS.length); i++) {
    const q = QUESTS[i]; const [cur, tar] = questProgress(q);
    const pct = clamp(cur / tar * 100, 0, 100);
    const div = document.createElement('div'); div.className = 'quest' + (pct >= 100 ? ' done' : '');
    let rew = ''; if (q.reward.coins) rew = '+' + fmt(q.reward.coins) + '🪙'; else if (q.reward.acorns) rew = '+' + q.reward.acorns + '🌰'; else if (q.reward.boost) rew = '2× boost';
    div.innerHTML = `<div class="q-top"><span>${q.title}</span><span class="q-rew">${rew}</span></div>
      <div class="q-bar"><i style="width:${pct}%"></i></div>`;
    UI.questBar!.appendChild(div);
  }
}

/* ---- Daily streak ---- */
function dayIndex(): number { return Math.floor(nowMs() / 86400000); }
export function checkDaily(): void {
  if (!isBrowser()) return;
  const today = dayIndex();
  if (S.daily.lastDay === today) return;          // already counted today
  if (S.daily.lastDay === today - 1) S.daily.streak += 1;
  else S.daily.streak = 1;
  Game._dailyPendingDay = today;
  // show modal (reward escalates with streak)
  const mult = CFG.dailyBaseReward + (S.daily.streak - 1) * CFG.dailyStreakStep;
  const reward = Math.max(50, idleCps(S) * 600 * mult);  // ~ up to 10 min of income, escalating
  Game._dailyReward = reward;
  byId('dailyStreakTxt').textContent = 'Day ' + S.daily.streak + ' streak! 🔥';
  byId('dailyReward').textContent = '+' + fmt(reward) + ' 🪙';
  openModal('dailyModal');
}
function claimDaily(): void {
  S.coins += Game._dailyReward || 0; S.totalEarnedRun += Game._dailyReward || 0;
  S.daily.lastDay = Game._dailyPendingDay !== undefined ? Game._dailyPendingDay : dayIndex();
  if (S.settings.sound) Audio.milestone();
}

/* ---- HUD (throttled, ~15Hz from the loop) ---- */
export function updateHUD(dt: number): void {
  if (!isBrowser() || !UI.coinAmt) return;
  // smooth count-up of displayed coins
  Game.dispCoins = lerp(Game.dispCoins, S.coins, clamp(dt * 6, 0, 1));
  if (Math.abs(Game.dispCoins - S.coins) < 1) Game.dispCoins = S.coins;
  UI.coinAmt.textContent = fmt(Game.dispCoins);
  // coin-counter bounce when a coin-fly lands (set in updateCoinFlies)
  Game.counterBounce = Math.max(0, (Game.counterBounce || 0) - dt * 5);
  if (UI.coinBox) UI.coinBox.style.transform = 'scale(' + (1 + Game.counterBounce * 0.12) + ')';
  const rate = passiveCps(S, { surge: S.surge.timeLeft > 0 ? S.surge.mult : 1 });
  UI.coinRate!.textContent = fmt(rate) + ' / sec' + (boostActive(S) ? '  ⚡' : '');
  UI.acornAmt!.textContent = fmt(S.acorns);
  // surge meter
  const sp = S.surge.timeLeft > 0 ? 100 : S.surge.meter * 100;
  UI.surgeFill!.style.width = sp + '%';
  const active = S.surge.timeLeft > 0;
  UI.surgeWrap!.classList.toggle('active', active);
  UI.surgeLbl!.textContent = active ? ('SAP SURGE ' + S.surge.mult.toFixed(1) + '×') : (S.surge.meter > 0.02 ? 'KEEP GNAWING!' : 'GNAW TO SURGE');
  // surge screen tint swells with the surge multiplier
  if (Game._surgeTint === undefined) Game._surgeTint = document.getElementById('surgeTint');
  if (Game._surgeTint) Game._surgeTint.style.opacity = active ? String(0.35 + 0.45 * clamp((S.surge.mult - 1) / (CFG.surgeMaxMult - 1), 0, 1)) : '0';
  // lost wood meter (reset each minute)
  Game._lostTimer = (Game._lostTimer || 0) + dt;
  if (Game._lostTimer >= 60) { S.stats.lostShown = S.stats.lostThisMin; S.stats.lostThisMin = 0; Game._lostTimer = 0; }
  const lost = S.stats.lostThisMin * (60 / Math.max(1, Game._lostTimer));
  if (lost > 1) { UI.lostBox!.classList.add('show'); UI.lostAmt!.textContent = fmt(lost); }
  else UI.lostBox!.classList.remove('show');
  // boost button
  const boostSpan = UI.boostBtn!.querySelector('span') as HTMLElement;
  if (boostActive(S)) { UI.boostBtn!.classList.add('cooling'); boostSpan.textContent = '2× ACTIVE'; UI.boostPip!.textContent = Math.ceil(S.boostTimeLeft) + 's'; }
  else if (S.boostCooldownLeft > 0) { UI.boostBtn!.classList.add('cooling'); boostSpan.textContent = '▶ 2× Boost'; UI.boostPip!.textContent = Math.ceil(S.boostCooldownLeft) + 's'; }
  else { UI.boostBtn!.classList.remove('cooling'); boostSpan.textContent = '▶ 2× Boost'; UI.boostPip!.textContent = 'ready'; }
  // refresh affordability cheaply
  refreshCardStates();
  // quest bars
  if (UI.questBar) {
    const bars = UI.questBar.querySelectorAll('.quest'); const qi = S.questIndex;
    bars.forEach((b, k) => { const q = QUESTS[qi + k]; if (!q) return; const [c, t] = questProgress(q); const i = b.querySelector('i') as HTMLElement | null; if (i) i.style.width = clamp(c / t * 100, 0, 100) + '%'; });
  }
}

/* ====================================================================== *
 * Offline / catch-up earnings flow.
 * ====================================================================== */
// Grant the pending offline earnings exactly once, multiplied (1x collect / 2x ad).
export function settleOffline(mult: number): void {
  const pend = Game._offlinePending || 0;
  if (pend > 0) { grantOffline(S, pend * mult); Game._offlinePending = 0; }
}
export function applyReturn(elapsedSec: number): void {
  if (elapsedSec <= 2 || !S.firstWorkerHired) { return; }
  const off = computeOffline(S, elapsedSec);
  if (off.coins <= 0) return;
  // small gaps: credit silently. headless / no DOM: credit directly.
  if (elapsedSec < CFG.offlineMinSeconds || !isBrowser()) { grantOffline(S, off.coins); return; }
  Game._offlinePending = off.coins;   // granted on the player's choice, not yet
  const a = document.getElementById('offlineAmt'); if (a) a.textContent = '+' + fmt(off.coins) + ' 🪙';
  const s = document.getElementById('offlineSub'); if (s) s.textContent = 'Away ' + fmtTime(off.rawSeconds) + (off.capped ? ' (capped at ' + CFG.offlineCapHours + 'h)' : '');
  openModal('offlineModal');
}
