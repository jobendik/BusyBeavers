/* ====================================================================== *
 * UI GLUE (browser only) — DOM HUD, buy cards, the River roadmap, the Acorn
 * Grove (prestige shop), modals, quests, daily calendar, offline-earnings
 * flow, and the juice that ties it to the world.
 * ====================================================================== */
import type { CardElement, CardOption, Quest, Settings } from './types';
import { S, setS, Game, UI } from './core/store';
import { CFG } from './config';
import { SECTIONS } from './data/sections';
import { UPGRADES } from './data/upgrades';
import { WORKERS, WORKER_BY_ID } from './data/workers';
import { PERKS } from './data/perks';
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
  idleCps, boostActive, frenzyActive, passiveCps,
  tryUnlockSection, tryPrestige,
  computeOffline, grantOffline, grantCoins, grantAcorns,
  upgradeRemaining, workerRemaining,
  upgradeBulkCost, workerBulkCost, upgradeMaxAffordable, workerMaxAffordable,
  tryBuyUpgradeBulk, tryHireWorkerBulk,
  workerLogsPerSec, valuePerLog,
  perkCost, perkLevel, tryBuyPerk,
  nextMilestone, workerMaxed, surgeMaxMult, offlineCapHours,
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
  UI.jamChip = byId('jamChip');
  UI.secName = byId('secName');
  UI.secFill = byId('secFill');
  UI.secPct = byId('secPct');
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
      Haptics.buy();
      renderCards(true);
    });
  });
  // section progress bar jumps to the River tab (the long-term goal is tappable)
  byId('secBar').addEventListener('click', () => switchTab('river'));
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
    }, () => { /* no-fill: degrade gracefully, tiny consolation */ grantCoins(S, idleCps(S) * 15); });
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
    if (confirm('Hard reset? This wipes ALL progress including Golden Acorns and Grove perks.')) {
      clearSave(); setS(newState()); closeModal('settingsModal'); renderCards(true); refreshQuests();
      showBanner('Fresh start!');
    }
  });

  // prestige modal
  byId('prestigeCancel').addEventListener('click', () => closeModal('prestigeModal'));
  byId('prestigeGo').addEventListener('click', () => {
    const g = tryPrestige(S);
    if (g) {
      closeModal('prestigeModal'); showBanner('🌊 +' + g + ' Golden Acorns!'); if (S.settings.sound) Audio.prestige(); Haptics.prestige(); SDK.happytime();
      Game.beavers.length = 0; Game.logs.length = 0; Game.goldenLive = null;
      if (Game._fx) { Game._fx.confetti(Game.W / 2, Game.H * 0.3, 36); }
      switchTab('grove');
      refreshQuests();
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

export function switchTab(tab: string): void {
  if (!isBrowser()) return;
  UI.tab = tab;
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', (x as HTMLElement).dataset.tab === tab));
  renderCards(true);
}

function bindToggle(id: string, key: keyof Settings, cb: (v: boolean) => void): void {
  const el = document.getElementById(id); if (!el) return;
  el.classList.toggle('on', !!S.settings[key]);
  el.addEventListener('click', () => { S.settings[key] = !S.settings[key]; el.classList.toggle('on', S.settings[key]); cb(S.settings[key]); });
}
export function openModal(id: string): void { const m = document.getElementById(id); if (m) { m.classList.add('show'); SDK.gameplayStop(); } }
export function closeModal(id: string): void { const m = document.getElementById(id); if (m) { m.classList.remove('show'); SDK.gameplayStart(); } }

/* ====================================================================== *
 * Cards — Crew / Boosts tabs (buyable), River roadmap, Acorn Grove.
 * ====================================================================== */
function cardEl(o: CardOption, fam: 'w' | 'u' | 'g' | ''): CardElement {
  const div = document.createElement('div') as CardElement;
  div.className = 'card' + (o.locked ? ' locked' : '') + (fam ? ' fam-' + fam : '');
  div.innerHTML = `<div class="cic">${o.icon}</div>
    <div class="cmid"><div class="cname">${o.name}${o.lvl !== undefined ? ` <span class="clvl">${o.lvl}</span>` : ''}</div>
    <div class="cdesc">${o.desc}</div><div class="cmile"></div><div class="cdelta"></div></div>
    <div class="ccost"><span class="costval">${o.costTxt}</span><small class="csub">${o.sub || ''}</small></div>
    <div class="cprog"></div>`;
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
  return Math.max(workerLogsPerSec(S), 1) * valuePerLog(S, { surge: 1, boost: 1, frenzy: 1 });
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

// Milestone teaser for a card: "🎖 3 more → ×2 speed" / mastery for capped crews.
function milestoneText(kind: 'u' | 'w', id: string): string {
  if (kind === 'w' && id === 'gnawer') {
    const n = workerCount(S, id);
    const next = nextMilestone(n, CFG.crewMilestones);
    return next === null ? '' : `🎖 ${next - n} more → ×2 speed`;
  }
  if (kind === 'u' && id === 'autognaw') {
    const n = upgLevel(S, id);
    const next = nextMilestone(n, CFG.autoMilestones);
    return next === null ? '' : `🎖 ${next - n} more → ×2 speed`;
  }
  if (kind === 'w') {
    const w = WORKER_BY_ID[id];
    if (w.max !== Infinity) {
      if (workerMaxed(S, id)) return '🏆 Mastery ×2 active';
      return `🏆 ${w.max - workerCount(S, id)} to mastery ×2`;
    }
  }
  return '';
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
  const buyModes = document.getElementById('buyModes');
  if (buyModes) buyModes.classList.toggle('hidden-row', UI.tab === 'river' || UI.tab === 'grove');
  if (UI.tab === 'river') { buildRiverTab(rebuild); return; }
  if (UI.tab === 'grove') { buildGroveTab(rebuild); return; }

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
  } else {
    for (const u of UPGRADES) {
      const id = u.id;
      list.push({
        key: 'u_' + id, icon: u.icon, name: u.name, desc: u.desc, lvl: upgLevel(S, id), kind: 'u', id,
        getCost: () => { const p = buyPlan('u', id); return p.maxed ? Infinity : p.cost; },
        onClick: () => { const p = buyPlan('u', id); if (tryBuyUpgradeBulk(S, id, p.n) > 0) { buyFx(); pulseCard('u_' + id); refreshCardStates(); } },
      });
    }
  }

  if (rebuild || !UI._cardEls || UI._cardKey !== UI.tab) {
    UI.cards!.innerHTML = ''; UI._cardEls = {}; UI._cardKey = UI.tab;
    for (const o of list) {
      const cost = o.getCost();
      o.costTxt = o.costTxtOverride || (cost === Infinity ? 'MAX' : fmt(cost));
      const el = cardEl(o, o.kind || ''); el._o = o; UI.cards!.appendChild(el); UI._cardEls[o.key] = el;
    }
    if (Game._measureSheet) Game._measureSheet();   // sheet height may have changed -> refit scene
  }
  refreshCardStates();
}

export function refreshCardStates(): void {
  if (!isBrowser() || !UI._cardEls) return;
  if (UI.tab === 'river' || UI.tab === 'grove') { refreshSpecialTabs(); refreshTabDots(); return; }
  const anyAff: Record<string, boolean> = { crew: false, upg: false };
  for (const key in UI._cardEls) {
    const el = UI._cardEls[key]; if (!el) continue; const o = el._o; if (!o) continue;
    const costEl = el.querySelector('.costval');
    const ccost = el.querySelector('.ccost');
    const lvlEl = el.querySelector('.clvl');
    const subEl = el.querySelector('.csub');
    const deltaEl = el.querySelector('.cdelta');
    const mileEl = el.querySelector('.cmile');
    const progEl = el.querySelector('.cprog') as HTMLElement | null;
    if (!costEl || !ccost) continue;   // defensive: card DOM not as expected
    let affordable = false, maxed = !!o.maxed, costTxt = '', subTxt = '', deltaTxt = '', mileTxt = '', prog = 0;

    if (o.kind && o.id) {
      const cur = o.kind === 'w' ? workerCount(S, o.id) : upgLevel(S, o.id);
      if (lvlEl) lvlEl.textContent = String(cur);
      const p = buyPlan(o.kind, o.id);
      maxed = p.maxed;
      if (maxed) { costTxt = 'MAX'; affordable = false; prog = 1; }
      else {
        costTxt = fmt(p.cost);
        affordable = S.coins >= p.cost && p.n >= 1;
        if (p.displayN > 1) subTxt = '×' + p.displayN;
        deltaTxt = previewDelta(o.kind, o.id, p.displayN);   // income-impact preview
        prog = clamp(S.coins / p.cost, 0, 1);
      }
      mileTxt = milestoneText(o.kind, o.id);
    }

    costEl.textContent = costTxt;
    if (subEl) subEl.textContent = subTxt;
    if (deltaEl) deltaEl.textContent = deltaTxt;
    if (mileEl) mileEl.textContent = mileTxt;
    if (progEl) progEl.style.width = Math.round(prog * 100) + '%';
    el.classList.toggle('aff', affordable);
    el.classList.toggle('maxed', maxed);
    ccost.classList.toggle('ok', affordable);
    ccost.classList.toggle('no', !affordable && !maxed);
    if (affordable) { if (key.startsWith('w_')) anyAff.crew = true; else if (key.startsWith('u_')) anyAff.upg = true; }
  }
  Game._affCrew = anyAff.crew; Game._affUpg = anyAff.upg;
  refreshTabDots();
}

function refreshTabDots(): void {
  const aff: Record<string, boolean> = {
    crew: !!Game._affCrew,
    upg: !!Game._affUpg,
    river: canUnlockSection(S) && S.coins >= sectionCost(S),
    grove: prestigeYield(S) >= CFG.prestigeMinAcorns || PERKS.some(p => perkCost(S, p.id) !== Infinity && (S.acorns || 0) >= perkCost(S, p.id)),
  };
  document.querySelectorAll('.tab').forEach(t => {
    const id = (t as HTMLElement).dataset.tab as string;
    t.classList.toggle('has-aff', !!aff[id]);
  });
}

/* ---- River tab: full roadmap of sections ---- */
function buildRiverTab(rebuild?: boolean): void {
  if (!rebuild && UI._cardKey === 'river') { refreshSpecialTabs(); return; }
  UI._cardEls = {}; UI._cardKey = 'river';
  const root = UI.cards!;
  root.innerHTML = '';
  for (let i = 0; i < SECTIONS.length; i++) {
    const sec = SECTIONS[i];
    const div = document.createElement('div');
    const isNow = i === S.section, isDone = i < S.section, isNext = i === S.section + 1;
    div.className = 'sec-card' + (isDone ? ' done' : isNow ? ' now' : isNext ? ' next' : ' lock');
    const mult = CFG.sectionOutputMult[i];
    let right = '';
    if (isDone) right = '<span class="badge">✓ Cleared</span>';
    else if (isNow) right = '<span class="badge">★ You are here</span>';
    else if (isNext) right = `<button class="sec-unlock" data-sec="${i}">Unlock<br>🪙 ${fmt(CFG.sectionCosts[i])}</button>`;
    else right = `<span class="badge">🔒 ${fmt(CFG.sectionCosts[i])}</span>`;
    div.innerHTML = `<div class="cic">${isDone || isNow || isNext ? sec.icon : '🔒'}</div>
      <div class="cmid"><div class="cname">${sec.name}</div>
      <div class="cdesc">${isNext || isNow || isDone ? sec.tagline : sec.station + ' awaits…'} • ×${fmt(mult)} output</div></div>
      ${right}<div class="sprog"></div>`;
    if (isNext) {
      const btn = div.querySelector('.sec-unlock') as HTMLButtonElement;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (tryUnlockSection(S)) { sectionFx(); renderCards(true); refreshQuests(); }
      });
    }
    root.appendChild(div);
    UI._cardEls['sec_' + i] = div as CardElement;
  }
  if (Game._measureSheet) Game._measureSheet();
  refreshSpecialTabs();
}

/* ---- Grove tab: prestige + perk shop ---- */
function buildGroveTab(rebuild?: boolean): void {
  if (!rebuild && UI._cardKey === 'grove') { refreshSpecialTabs(); return; }
  UI._cardEls = {}; UI._cardKey = 'grove';
  const root = UI.cards!;
  root.innerHTML = '';
  // header: balance + lifetime multiplier
  const head = document.createElement('div');
  head.className = 'grove-head';
  head.innerHTML = `<div class="g-acorns"><span class="acorn-ico"></span><span id="groveAcorns">${fmt(S.acorns)}</span></div>
    <div class="g-sub">Lifetime bonus<br><b id="groveMult">×${acornMult(S).toFixed(2)}</b> all income</div>`;
  root.appendChild(head);
  UI._cardEls['g_head'] = head as CardElement;
  // dam (prestige) card
  const dam = document.createElement('div');
  dam.className = 'dam-card';
  dam.innerHTML = `<div class="cic">🌊</div>
    <div><div class="cname">Release the Grand Dam</div><div class="cdesc">Reset the run, keep acorns &amp; perks</div></div>
    <div class="dam-gain" id="damGain">+${prestigeYield(S)}<small>acorns now</small></div>`;
  dam.addEventListener('click', () => openPrestige());
  root.appendChild(dam);
  UI._cardEls['g_dam'] = dam as CardElement;
  // perk cards
  for (const p of PERKS) {
    const o: CardOption = {
      key: 'p_' + p.id, icon: p.icon, name: p.name, desc: p.desc, lvl: perkLevel(S, p.id),
      getCost: () => perkCost(S, p.id),
      onClick: () => {
        if (tryBuyPerk(S, p.id)) {
          buyFx(); pulseCard('p_' + p.id);
          showBanner(p.icon + ' ' + p.name + ' ' + perkLevel(S, p.id) + '!');
          Game.beavers && (Game.beavers.length = 0);
          refreshSpecialTabs();
          const ga = document.getElementById('groveAcorns'); if (ga) ga.textContent = fmt(S.acorns);
        }
      },
    };
    const cost = o.getCost();
    o.costTxt = cost === Infinity ? 'MAX' : '🌰 ' + fmt(cost);
    const el = cardEl(o, 'g'); el._o = o;
    root.appendChild(el); UI._cardEls[o.key] = el;
  }
  if (Game._measureSheet) Game._measureSheet();
  refreshSpecialTabs();
}

/* Cheap per-tick refresh for the river/grove tabs (no rebuild). */
function refreshSpecialTabs(): void {
  if (!UI._cardEls) return;
  if (UI._cardKey === 'river') {
    const next = S.section + 1;
    const el = UI._cardEls['sec_' + next];
    if (el) {
      const btn = el.querySelector('.sec-unlock') as HTMLButtonElement | null;
      const cost = CFG.sectionCosts[next];
      if (btn && cost !== undefined) btn.disabled = S.coins < cost;
      const prog = el.querySelector('.sprog') as HTMLElement | null;
      if (prog && cost) prog.style.width = Math.round(clamp(S.coins / cost, 0, 1) * 100) + '%';
    }
  } else if (UI._cardKey === 'grove') {
    const damGain = document.getElementById('damGain');
    if (damGain) damGain.innerHTML = '+' + prestigeYield(S) + '<small>acorns now</small>';
    const ga = document.getElementById('groveAcorns'); if (ga) ga.textContent = fmt(S.acorns);
    const gm = document.getElementById('groveMult'); if (gm) gm.textContent = '×' + acornMult(S).toFixed(2);
    for (const p of PERKS) {
      const el = UI._cardEls['p_' + p.id]; if (!el) continue;
      const cost = perkCost(S, p.id);
      const maxed = cost === Infinity;
      const affordable = !maxed && (S.acorns || 0) >= cost;
      const costEl = el.querySelector('.costval'); if (costEl) costEl.textContent = maxed ? 'MAX' : '🌰 ' + fmt(cost);
      const lvlEl = el.querySelector('.clvl'); if (lvlEl) lvlEl.textContent = String(perkLevel(S, p.id));
      const ccost = el.querySelector('.ccost');
      el.classList.toggle('aff', affordable);
      el.classList.toggle('maxed', maxed);
      if (ccost) { ccost.classList.toggle('ok', affordable); ccost.classList.toggle('no', !affordable && !maxed); }
    }
  }
}

function buyFx(): void { if (S.settings.sound) Audio.buy(); Haptics.buy(); Game.chipSquash = 0.6; }
function sectionFx(): void {
  const next = SECTIONS[S.section];
  showBanner(next.icon + ' ' + (next ? next.name : 'New Section') + '!');
  if (S.settings.sound) Audio.unlock();
  Haptics.section();
  Game.shake = 1; SDK.happytime();
  Game._fx && Game._fx.confetti(Game.W / 2, Game.H * 0.35, 28);
  SDK.midgame();   // natural break: show a frequency-capped interstitial
}

/* ---- Prestige modal ---- */
export function openPrestige(): void {
  if (!isBrowser()) return;
  const g = prestigeYield(S);
  byId('prestigeGainAmt').textContent = String(g);
  const cur = acornMult(S), after = cur + CFG.acornBonusPerAcorn * g;
  byId('prestigeSub').textContent =
    g < CFG.prestigeMinAcorns ? 'Earn more this run first (need ' + fmt(CFG.prestigeScaleDivisor) + ' total this run).'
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
      if (q.reward.coins) grantCoins(S, q.reward.coins);
      if (q.reward.acorns) grantAcorns(S, q.reward.acorns);
      if (q.reward.boost) { S.boostTimeLeft = CFG.boostSeconds; S.boostCooldownLeft = CFG.boostSeconds + CFG.boostCooldown; }
      S.questIndex++; advanced = true;
      if (isBrowser()) { showBanner('✓ Quest complete!'); if (S.settings.sound) Audio.milestone(); Haptics.milestone(); }
    } else break;
  }
  if (advanced) refreshQuests();
}
export function refreshQuests(): void {
  if (!isBrowser()) return;
  UI.questBar!.innerHTML = '';
  const q = QUESTS[S.questIndex];
  if (!q) return;
  const [cur, tar] = questProgress(q);
  const pct = clamp(cur / tar * 100, 0, 100);
  const div = document.createElement('div'); div.className = 'quest' + (pct >= 100 ? ' done' : '');
  let rew = ''; if (q.reward.coins) rew = '+' + fmt(q.reward.coins) + ' 🪙'; else if (q.reward.acorns) rew = '+' + q.reward.acorns + ' 🌰'; else if (q.reward.boost) rew = 'Free 2× boost';
  div.innerHTML = `<div class="q-ic">${q.icon}</div><div class="q-mid">
    <div class="q-top"><span>${q.title}</span><span class="q-rew">${rew}</span></div>
    <div class="q-bar"><i style="width:${pct}%"></i></div></div>`;
  UI.questBar!.appendChild(div);
}

/* ---- Daily streak (7-day calendar) ---- */
function dayIndex(): number { return Math.floor(nowMs() / 86400000); }
function dailyRewardFor(streak: number): { coins: number; acorns: number; boost: boolean } {
  const d = clamp(streak - 1, 0, 6);   // streak day clamped into the 7-day table
  const coins = Math.max(CFG.dailyMinCoins[d], idleCps(S) * CFG.dailyIncomeMinutes[d] * 60);
  const acorns = ((streak % 7) === 0) ? CFG.dailyAcornDay7 : 0;
  const boost = CFG.dailyBoostDays.includes(d);
  return { coins, acorns, boost };
}
export function checkDaily(): void {
  if (!isBrowser()) return;
  const today = dayIndex();
  if (S.daily.lastDay === today) return;          // already counted today
  if (S.daily.lastDay === today - 1) S.daily.streak += 1;
  else S.daily.streak = 1;
  Game._dailyPendingDay = today;
  const r = dailyRewardFor(S.daily.streak);
  Game._dailyReward = r;
  byId('dailyStreakTxt').textContent = 'Day ' + S.daily.streak + ' streak! 🔥';
  // 7-chip calendar: position within the current week-cycle
  const grid = byId('dailyGrid');
  grid.innerHTML = '';
  const pos = ((S.daily.streak - 1) % 7);
  for (let i = 0; i < 7; i++) {
    const day = document.createElement('div');
    day.className = 'day' + (i < pos ? ' past' : i === pos ? ' today' : '');
    const ic = i === 6 ? '🌰' : CFG.dailyBoostDays.includes(i) ? '⚡' : '🪙';
    day.innerHTML = `<span class="d-n">D${i + 1}</span><span class="d-r">${ic}</span>${i < pos ? '<span class="d-chk">✓</span>' : ''}`;
    grid.appendChild(day);
  }
  let txt = '+' + fmt(r.coins) + ' 🪙';
  if (r.acorns) txt += '  +' + r.acorns + ' 🌰';
  if (r.boost) txt += '  +2× boost';
  byId('dailyReward').textContent = txt;
  openModal('dailyModal');
}
function claimDaily(): void {
  const r = Game._dailyReward as { coins: number; acorns: number; boost: boolean } | undefined;
  if (r) {
    grantCoins(S, r.coins);
    if (r.acorns) grantAcorns(S, r.acorns);
    if (r.boost) { S.boostTimeLeft = CFG.boostSeconds; S.boostCooldownLeft = CFG.boostSeconds + CFG.boostCooldown; }
  }
  S.daily.lastDay = Game._dailyPendingDay !== undefined ? Game._dailyPendingDay : dayIndex();
  if (S.settings.sound) Audio.milestone();
  Haptics.milestone();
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
  if (UI.coinBox) UI.coinBox.style.transform = 'scale(' + (1 + Game.counterBounce * 0.1) + ')';
  const rate = passiveCps(S, { surge: S.surge.timeLeft > 0 ? S.surge.mult : 1 });
  let rateTxt = fmt(rate) + '/s';
  if (frenzyActive(S)) rateTxt += ' 🌟'; else if (boostActive(S)) rateTxt += ' ⚡';
  UI.coinRate!.textContent = rateTxt;
  UI.acornAmt!.textContent = fmt(S.acorns);
  // section progress bar (long-term goal affordance)
  if (UI.secName && UI.secFill && UI.secPct) {
    const cur = SECTIONS[S.section];
    if (canUnlockSection(S)) {
      const cost = sectionCost(S);
      const p = clamp(S.coins / cost, 0, 1);
      UI.secName.textContent = 'Next: ' + SECTIONS[S.section + 1].name;
      UI.secPct.textContent = p >= 1 ? 'UNLOCK!' : Math.floor(p * 100) + '%';
      UI.secFill.style.width = (p * 100) + '%';
      UI.secFill.classList.toggle('ready', p >= 1);
    } else {
      UI.secName.textContent = cur.name + ' — river complete!';
      UI.secPct.textContent = '🌊';
      UI.secFill.style.width = '100%';
      UI.secFill.classList.add('ready');
    }
  }
  // surge meter
  const sp = S.surge.timeLeft > 0 ? 100 : S.surge.meter * 100;
  UI.surgeFill!.style.width = sp + '%';
  const active = S.surge.timeLeft > 0;
  UI.surgeWrap!.classList.toggle('active', active);
  UI.surgeLbl!.textContent = active ? ('⚡ SAP SURGE ×' + S.surge.mult.toFixed(1)) : (S.surge.meter > 0.02 ? '⚡ KEEP GNAWING!' : '⚡ GNAW TO SURGE');
  // surge screen tint swells with the surge multiplier
  if (Game._surgeTint === undefined) Game._surgeTint = document.getElementById('surgeTint');
  if (Game._surgeTint) Game._surgeTint.style.opacity = active ? String(0.35 + 0.45 * clamp((S.surge.mult - 1) / (surgeMaxMult(S) - 1), 0, 1)) : '0';
  // frenzy (Log Rush) golden tint
  if (Game._frenzyTint === undefined) Game._frenzyTint = document.getElementById('frenzyTint');
  if (Game._frenzyTint) Game._frenzyTint.style.opacity = frenzyActive(S) ? '1' : '0';
  // jam alert chip
  if (UI.jamChip) UI.jamChip.classList.toggle('show', !!S.jam.active);
  // boost button
  const boostSpan = UI.boostBtn!.querySelector('.b-main') as HTMLElement;
  if (boostActive(S)) { UI.boostBtn!.classList.add('cooling'); boostSpan.textContent = '2× ACTIVE'; UI.boostPip!.textContent = Math.ceil(S.boostTimeLeft) + 's'; }
  else if (S.boostCooldownLeft > 0) { UI.boostBtn!.classList.add('cooling'); boostSpan.textContent = '▶ 2× Boost'; UI.boostPip!.textContent = Math.ceil(S.boostCooldownLeft) + 's'; }
  else { UI.boostBtn!.classList.remove('cooling'); boostSpan.textContent = '▶ 2× Boost'; UI.boostPip!.textContent = 'ready'; }
  // refresh affordability cheaply
  refreshCardStates();
  // quest bar
  if (UI.questBar) {
    const q = QUESTS[S.questIndex];
    const bar = UI.questBar.querySelector('.quest i') as HTMLElement | null;
    if (q && bar) { const [c, t] = questProgress(q); bar.style.width = clamp(c / t * 100, 0, 100) + '%'; }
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
  const a = document.getElementById('offlineAmt'); if (a) a.textContent = '+' + fmt(off.coins);
  const s = document.getElementById('offlineSub'); if (s) s.textContent = 'Away ' + fmtTime(off.rawSeconds) + (off.capped ? ' (capped at ' + offlineCapHours(S) + 'h — Deep Pools raises this)' : '');
  openModal('offlineModal');
}
