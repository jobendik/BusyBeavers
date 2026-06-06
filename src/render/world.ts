/* ====================================================================== *
 * WORLD / RENDER — the living river diorama (logs, beavers, stations),
 * canvas setup, scene geometry, particles, input + the manual gnaw loop.
 *
 * Browser-only: `initWorld()` is a no-op headlessly. It populates the shared
 * `Game` runtime container (render, updaters, scene, fx, gnaw) consumed by the
 * main loop, mirroring the original single-file `Game._*` contract.
 * ====================================================================== */
import type { BeaverRole, Log } from '../types';
import { S, Game } from '../core/store';
import { CFG } from '../config';
import { SECTIONS } from '../data/sections';
import { UPG_BY_ID } from '../data/upgrades';
import { clamp, lerp, rand, easeOut, TAU } from '../util/math';
import { fmt } from '../util/format';
import { Audio } from '../audio';
import { SDK } from '../sdk';
import { Haptics } from '../haptics';
import {
  upgLevel, workerCount, boostActive, gnawComplete, misroutedForks, routeEff, workerLogsPerSec,
} from '../core/economy';
import { isBrowser } from '../util/env';
import { showBanner, onFirstInteraction, hideTapHint } from '../ui';

export function initWorld(): void {
  if (!isBrowser()) return;  // headless: nothing to render.

  /* ---------------- Canvas / resize ---------------- */
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  Game.canvas = canvas; Game.ctx = ctx;

  function resize(): void {
    const wrap = document.getElementById('stageWrap') as HTMLElement;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    Game.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.floor(w * Game.dpr); canvas.height = Math.floor(h * Game.dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.setTransform(Game.dpr, 0, 0, Game.dpr, 0, 0);
    Game.W = w; Game.H = h;
    measureSheet();
  }
  // The buy sheet height is dynamic; measure it so the diorama always fits ABOVE
  // it (the mill payoff + mascot must never be occluded). Also glues the boost
  // button just above the sheet.
  function measureSheet(): void {
    const el = document.getElementById('sheet');
    if (el && el.offsetHeight > 0) Game.sheetH = el.offsetHeight;
    const bb = document.getElementById('boostBtn');
    if (bb) bb.style.bottom = ((Game.sheetH || Game.H * 0.40) + 12) + 'px';
  }
  Game._measureSheet = measureSheet;
  window.addEventListener('resize', resize); resize();

  /* ---------------- Scene geometry ----------------
     Everything is laid out inside a PLAYFIELD that sits between a top inset
     (clear of the HUD) and the top of the buy sheet, so nothing important is
     ever hidden behind UI on a phone. */
  function sceneTop(): number { return Math.max(92, Game.H * 0.16); }
  function sheetTopY(): number { return Game.H - (Game.sheetH || Game.H * 0.40); }
  // Forest bank (gnaw zone) at the top of the playfield; river winds to the mill.
  function bankRect(): { x: number; y: number; w: number; h: number } { const t = sceneTop(); return { x: 0, y: t, w: Game.W, h: Math.max(70, Game.H * 0.16) }; }
  function stationY(): number { return sheetTopY() - Game.H * 0.085; }
  function riverRect(): { x: number; y: number; w: number; h: number } {
    const b = bankRect(); const top = b.y + b.h * 0.68;
    return { x: 0, y: top, w: Game.W, h: Math.max(80, stationY() - top) };
  }

  // River centre x at a given y (a gentle S-curve, themed per section).
  function riverCenterX(y: number): number {
    const r = riverRect();
    const t = clamp((y - r.y) / r.h, 0, 1);
    const amp = Game.W * 0.16;
    return Game.W * 0.5 + Math.sin(t * Math.PI * 1.4 + (S.section * 0.7)) * amp * Math.sin(t * Math.PI);
  }

  /* ---------------- Logs ---------------- */
  function logSpeed(): number {
    const cur = 1 + upgLevel(S, 'current') * UPG_BY_ID.current.val;
    return cur * (Game.H * 0.16);  // px/sec base; faster current upgrade speeds it
  }

  function updateLogs(dt: number): void {
    const sy = stationY();
    const surged = (S.surge.timeLeft > 0) || boostActive(S);
    const spd = logSpeed();
    for (let i = Game.logs.length - 1; i >= 0; i--) {
      const L = Game.logs[i];
      L.wob += dt * 3;
      L.y += spd * dt * (L.ridden ? 1.25 : 1);
      const cx = riverCenterX(L.y);
      // misroute: if a fork below is wrong, drift this log toward spillway edge
      L.x = lerp(L.x, cx + Math.sin(L.wob) * 10 + (L.lost ? (L.x < Game.W / 2 ? -1 : 1) * Game.W * 0.4 : 0), clamp(dt * 4, 0, 1));
      L.swell = lerp(L.swell, surged ? 1 : 0, dt * 5);
      // reach station
      if (L.y >= sy) {
        if (!L.lost) {
          // splash through the station -> coin fly + sawdust
          stationHit(L);
        } else {
          // spill over the edge as grey driftwood
          spawnDrift(L.x);
          if (S.settings.sound) Audio.spill();
        }
        L.dead = true; Game.logs.splice(i, 1);
      }
    }
  }

  function stationHit(_L: Log): void {
    const sx = riverCenterX(stationY()), sy = stationY();
    // sawdust burst + station squash
    burst(sx, sy, S.section, 6);
    Game.stationSquash = 1;
    // coin fly to counter (visual; coins already banked by economy tick / gnaw)
    spawnCoinFly(sx, sy);
    if (S.settings.sound) Audio.chnk();
  }

  /* ---------------- Particles ---------------- */
  function burst(x: number, y: number, sec: number, n: number): void {
    if (!S.settings.motion) n = Math.min(n, 3);
    const col = SECTIONS[sec] ? SECTIONS[sec].accent : '#ffce3a';
    for (let i = 0; i < n; i++) {
      if (Game.particles.length >= CFG.maxParticles) break;
      const a = rand(0, TAU), s = rand(30, 140);
      Game.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.3, 0.7), max: 0.7, col, size: rand(2, 5), g: 260 });
    }
  }
  function splashFx(x: number, y: number): void {
    for (let i = 0; i < 5; i++) {
      if (Game.particles.length >= CFG.maxParticles) break;
      Game.particles.push({ x, y, vx: rand(-60, 60), vy: rand(-120, -30), life: 0.5, max: 0.5, col: '#bfeeff', size: rand(2, 4), g: 300 });
    }
  }
  function spawnDrift(x: number): void {
    if (Game.particles.length >= CFG.maxParticles) return;
    Game.particles.push({ x, y: stationY(), vx: rand(-20, 20), vy: -20, life: 1.0, max: 1.0, col: '#8a8f93', size: 7, g: 120, drift: true });
  }
  function updateParticles(dt: number): void {
    for (let i = Game.particles.length - 1; i >= 0; i--) {
      const p = Game.particles[i];
      p.life -= dt; if (p.life <= 0) { Game.particles.splice(i, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    }
  }

  /* ---------------- Coin-fly to counter ---------------- */
  function spawnCoinFly(x: number, y: number): void {
    if (Game.coinFlies.length > 40) return;
    Game.coinFlies.push({ x, y, t: 0, sx: x, sy: y });
  }
  function updateCoinFlies(dt: number): void {
    const tx = Game.W * 0.16, ty = 34; // near coin counter
    for (let i = Game.coinFlies.length - 1; i >= 0; i--) {
      const c = Game.coinFlies[i]; c.t += dt * 1.8;
      const e = easeOut(clamp(c.t, 0, 1));
      c.x = lerp(c.sx, tx, e); c.y = lerp(c.sy, ty, e) - Math.sin(e * Math.PI) * 40;
      if (c.t >= 1) { Game.coinFlies.splice(i, 1); Game.counterBounce = 1; }
    }
  }

  /* ---------------- Floating numbers ---------------- */
  function floatNum(x: number, y: number, txt: string, col?: string): void {
    if (Game.floatNums.length > 50) Game.floatNums.shift();
    Game.floatNums.push({ x, y, txt, col: col || '#fff', t: 0 });
  }
  function updateFloatNums(dt: number): void {
    for (let i = Game.floatNums.length - 1; i >= 0; i--) {
      const f = Game.floatNums[i]; f.t += dt; f.y -= dt * 40;
      if (f.t > 1.1) Game.floatNums.splice(i, 1);
    }
  }

  /* ---------------- Beavers (cosmetic workers) ---------------- */
  function syncBeavers(): void {
    const want = clamp(workerCount(S, 'gnawer'), 0, 6) + clamp(workerCount(S, 'floater'), 0, 6) + clamp(workerCount(S, 'millwright'), 0, 4);
    while (Game.beavers.length < want) {
      const idx = Game.beavers.length;
      let role: BeaverRole = 'gnawer';
      const g = clamp(workerCount(S, 'gnawer'), 0, 6), f = clamp(workerCount(S, 'floater'), 0, 6);
      if (idx < g) role = 'gnawer'; else if (idx < g + f) role = 'floater'; else role = 'millwright';
      Game.beavers.push({ role, x: rand(0, Game.W), y: 0, phase: rand(0, TAU), tx: 0, ty: 0, state: 'idle', timer: rand(0, 1), hop: 0 });
    }
    while (Game.beavers.length > want) Game.beavers.pop();
  }
  function updateBeavers(dt: number): void {
    const bank = bankRect();
    for (const b of Game.beavers) {
      b.phase += dt * 4; b.timer -= dt;
      if (b.role === 'gnawer') {
        b.y = bank.y + bank.h * 0.72;
        if (b.timer <= 0) {
          b.tx = rand(Game.W * 0.12, Game.W * 0.88); b.timer = rand(0.8, 1.6);
          // gnawer fells a tree -> spawn a log occasionally handled by economy spawn
          if (S.settings.sound && Math.random() < 0.3) Audio.gnaw(rand(0, 4));
        }
        b.x = lerp(b.x, b.tx, dt * 3);
      } else if (b.role === 'floater') {
        // surf nearest log
        const r = riverRect();
        let near: Log | null = null, nd = 1e9;
        for (const L of Game.logs) { const d = Math.abs(L.y - b.y); if (!L.ridden && d < nd) { nd = d; near = L; } }
        if (near && nd < 80) { near.ridden = true; b.x = lerp(b.x, near.x, dt * 8); b.y = lerp(b.y, near.y, dt * 8); b.hop = Math.sin(b.phase) * 3; }
        else { b.y = lerp(b.y, r.y + r.h * 0.5, dt * 2); b.x = lerp(b.x, riverCenterX(b.y), dt * 2); }
      } else { // millwright at station
        b.x = lerp(b.x, riverCenterX(stationY()) + 24, dt * 2);
        b.y = lerp(b.y, stationY() - 6, dt * 2);
      }
    }
  }

  /* ---------------- Surge / boost spawn governor ---------------- */
  // Spawn VISUAL logs at a rate tied to activity, capped. Each visual log is a
  // representation of flowing income, not the income source (economy is analytic).
  function updateSpawner(dt: number): void {
    const lps = workerLogsPerSec(S);            // passive logs/sec (manual is event-based)
    Game.spawnAcc += lps * dt;
    let guard = 0;
    while (Game.spawnAcc >= 1 && guard < 8) {
      Game.spawnAcc -= 1; guard++;
      const mis = misroutedForks(S);
      const lost = mis > 0 && Math.random() < (1 - routeEff(S));
      spawnLogVisual(lost);
    }
    // ensure at least a trickle of motion even at 0 workers (idle thumbnail life)
    if (lps < 0.2) {
      Game.idleSpawnT = (Game.idleSpawnT || 0) + dt;
      if (Game.idleSpawnT > 2.2) { Game.idleSpawnT = 0; spawnLogVisual(false); }
    }
  }
  function spawnLogVisual(lost: boolean): void {
    if (Game.logs.length >= CFG.maxLogs) { Game.logs.shift(); }
    const r = riverRect(); const startY = r.y + 6;
    Game.logs.push({
      y: startY, x: riverCenterX(startY) + rand(-12, 12), wob: rand(0, TAU),
      ridden: false, lost: !!lost, swell: 0, manual: false,
    });
    splashFx(riverCenterX(startY), startY);
  }

  Game._spawnLog = spawnLogVisual;
  Game._updaters = { updateLogs, updateParticles, updateCoinFlies, updateFloatNums, updateBeavers, updateSpawner, syncBeavers };
  Game._scene = { bankRect, riverRect, stationY, riverCenterX };
  Game._fx = { burst, splashFx, floatNum, spawnCoinFly };

  /* ====================  RENDER  ==================== */
  function render(dt: number): void {
    const W = Game.W, H = Game.H;
    const sec = SECTIONS[S.section] || SECTIONS[0];
    ctx.clearRect(0, 0, W, H);

    // camera shake
    let ox = 0, oy = 0;
    if (Game.shake > 0.01) { ox = rand(-1, 1) * Game.shake * 8; oy = rand(-1, 1) * Game.shake * 8; Game.shake = Math.max(0, Game.shake - dt * 3); }
    ctx.save(); ctx.translate(ox, oy);

    drawSky(sec);
    drawBank(sec, dt);
    drawRiver(sec, dt);
    drawForks(sec);
    drawStation(sec, dt);
    drawLogs();
    drawBeavers();
    drawChip(dt);
    drawParticles();
    drawCoinFlies();
    drawFloatNums();

    ctx.restore();
  }

  // Cache gradients (keyed by section + size) to avoid per-frame allocation churn.
  function skyGrad(sec: typeof SECTIONS[number]): CanvasGradient {
    const key = S.section + '|' + Math.round(Game.H);
    if (Game._skyGradKey !== key) {
      const g = ctx.createLinearGradient(0, 0, 0, Game.H);
      g.addColorStop(0, sec.sky[0]); g.addColorStop(1, sec.sky[1]); Game._skyGrad = g; Game._skyGradKey = key;
    }
    return Game._skyGrad;
  }
  function riverGrad(sec: typeof SECTIONS[number], y0: number, y1: number): CanvasGradient {
    const key = S.section + '|' + Math.round(y0) + '|' + Math.round(y1);
    if (Game._riverGradKey !== key) {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, sec.water); g.addColorStop(1, sec.deep); Game._riverGrad = g; Game._riverGradKey = key;
    }
    return Game._riverGrad;
  }
  function drawSky(sec: typeof SECTIONS[number]): void {
    ctx.fillStyle = skyGrad(sec); ctx.fillRect(0, 0, Game.W, Game.H);
    // soft sun glow
    ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = sec.accent;
    ctx.beginPath(); ctx.arc(Game.W * 0.8, Game.H * 0.10, Game.H * 0.10, 0, TAU); ctx.fill(); ctx.restore();
  }
  function drawBank(sec: typeof SECTIONS[number], _dt: number): void {
    const b = bankRect(); const r = riverRect();
    // forest ground band (between sky and water)
    ctx.fillStyle = sec.leaf; ctx.fillRect(0, b.y, Game.W, (r.y + 8) - b.y);
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, r.y, Game.W, 8);
    // trees (gnaw targets) — gentle idle sway
    const tt = (Game.time || 0);
    for (let i = 0; i < 5; i++) {
      const x = Game.W * (0.12 + i * 0.19);
      const sway = Math.sin(tt * 1.5 + i) * 2;
      const ty = b.y + b.h * 0.66;
      // trunk
      ctx.fillStyle = '#6b4423'; ctx.fillRect(x - 5 + sway * 0.3, ty - 30, 10, 40);
      // foliage
      ctx.fillStyle = sec.leaf;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x + sway, ty - 40 - k * 12, 20 - k * 4, 0, TAU); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.beginPath(); ctx.arc(x - 6 + sway, ty - 50, 7, 0, TAU); ctx.fill();
    }
  }
  function drawRiver(sec: typeof SECTIONS[number], dt: number): void {
    const r = riverRect();
    Game.time = (Game.time || 0) + dt;
    // river body — a winding band
    ctx.save();
    ctx.beginPath();
    const steps = 24, halfW = Game.W * 0.16;
    ctx.moveTo(riverCenterX(r.y) - halfW, r.y);
    for (let i = 0; i <= steps; i++) { const y = r.y + r.h * i / steps; ctx.lineTo(riverCenterX(y) - halfW, y); }
    for (let i = steps; i >= 0; i--) { const y = r.y + r.h * i / steps; ctx.lineTo(riverCenterX(y) + halfW, y); }
    ctx.closePath();
    ctx.fillStyle = riverGrad(sec, r.y, r.y + r.h); ctx.fill();
    ctx.clip();
    // scrolling highlight lines (the "current")
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2;
    const t = Game.time;
    for (let l = 0; l < 5; l++) {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const y = r.y + r.h * i / steps + ((t * 60 + l * 40) % r.h) - r.h;
        const yy = r.y + ((y - r.y) % r.h + r.h) % r.h;
        const x = riverCenterX(yy) + Math.sin(i * 0.6 + l) * halfW * 0.5;
        if (i === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
    // spillway lips at bottom edges
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, stationY() - 2, Game.W, 4);
  }
  function drawForks(sec: typeof SECTIONS[number]): void {
    const r = riverRect();
    for (const fk of (S.forks || [])) {
      const y = r.y + fk.y * r.h;
      // place near the river centre at this y, nudged by the fork's lateral slot
      const x = riverCenterX(y) + (fk.x - 0.5) * Game.W * 0.22;
      const bad = fk.dir !== fk.ideal;
      ctx.save(); ctx.translate(x, y); ctx.rotate(fk.dir * Math.PI / 2);
      // fork tile: a rounded diamond with a directional notch
      ctx.fillStyle = bad ? 'rgba(255,90,90,0.85)' : 'rgba(255,255,255,0.85)';
      roundRect(-15, -15, 30, 30, 8); ctx.fill();
      ctx.fillStyle = bad ? '#b33' : sec.deep;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(9, 6); ctx.lineTo(-9, 6); ctx.closePath(); ctx.fill();
      ctx.restore();
      fk._sx = x; fk._sy = y; // store screen pos for hit-test
    }
  }
  function drawStation(sec: typeof SECTIONS[number], dt: number): void {
    const x = riverCenterX(stationY()), y = stationY();
    Game.stationSquash = Math.max(0, (Game.stationSquash || 0) - dt * 4);
    const sq = 1 + Game.stationSquash * 0.12;
    ctx.save(); ctx.translate(x, y);
    // mill house
    ctx.fillStyle = '#7a4a25'; roundRect(-44, -6, 88, 46 * sq, 6); ctx.fill();
    ctx.fillStyle = '#5c3518'; ctx.beginPath(); ctx.moveTo(-50, -6); ctx.lineTo(0, -34); ctx.lineTo(50, -6); ctx.closePath(); ctx.fill();
    // water wheel (spins)
    Game.wheelRot = (Game.wheelRot || 0) + dt * (2 + workerCount(S, 'millwright') * 0.5);
    ctx.save(); ctx.translate(-46, 18); ctx.rotate(Game.wheelRot);
    ctx.strokeStyle = '#caa06a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.stroke();
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18); ctx.stroke(); }
    ctx.restore();
    // station label
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.font = 'bold 11px ' + fontFam(); ctx.textAlign = 'center';
    ctx.fillText(sec.station, 0, 40);
    ctx.restore();
  }
  function drawLogs(): void {
    for (const L of Game.logs) {
      const x = L.x, y = L.y;
      ctx.save(); ctx.translate(x, y);
      const sw = 1 + (L.swell || 0) * 0.25;
      ctx.fillStyle = L.lost ? '#8a8f93' : '#9c5a2c';
      roundRect(-13 * sw, -6 * sw, 26 * sw, 12 * sw, 5); ctx.fill();
      if (!L.lost) {
        ctx.fillStyle = '#7a431f'; ctx.fillRect(-13 * sw, -1, 26 * sw, 2);
        ctx.fillStyle = '#c98a4e'; ctx.beginPath(); ctx.arc(-13 * sw, 0, 4 * sw, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(13 * sw, 0, 4 * sw, 0, TAU); ctx.fill();
        if (L.swell > 0.3) { ctx.strokeStyle = 'rgba(255,206,58,' + (L.swell * 0.6) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 16 * sw, 0, TAU); ctx.stroke(); }
      }
      ctx.restore();
    }
  }
  function drawBeaver(x: number, y: number, _role: BeaverRole, scale: number, _phase: number): void {
    ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
    // tail
    ctx.fillStyle = '#5c3518'; ctx.beginPath(); ctx.ellipse(-10, 6, 8, 4, 0, 0, TAU); ctx.fill();
    // body
    ctx.fillStyle = '#8a5a30'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 9, 0, 0, TAU); ctx.fill();
    // head
    ctx.fillStyle = '#9c6a3a'; ctx.beginPath(); ctx.arc(8, -4, 7, 0, TAU); ctx.fill();
    // teeth
    ctx.fillStyle = '#fff'; ctx.fillRect(12, -1, 3, 4);
    // hard hat
    ctx.fillStyle = '#ffce3a'; ctx.beginPath(); ctx.arc(8, -8, 6, Math.PI, TAU); ctx.fill(); ctx.fillRect(2, -8, 12, 2);
    ctx.restore();
  }
  function drawBeavers(): void {
    for (const b of Game.beavers) {
      drawBeaver(b.x, b.y - (b.hop || 0), b.role, 0.9, b.phase);
    }
  }
  function drawChip(dt: number): void {
    // The mascot stands on the bank, looking up at the trees; squash on gnaw.
    const b = bankRect();
    const x = Game.W * 0.5, y = b.y + b.h * 0.82;
    Game.chipSquash = Math.max(0, (Game.chipSquash || 0) - dt * 4);
    const sq = 1 - Game.chipSquash * 0.2, st = 1 + Game.chipSquash * 0.2;
    ctx.save(); ctx.translate(x, y); ctx.scale(st, sq);
    // tail (big flat)
    ctx.fillStyle = '#5c3518'; ctx.beginPath(); ctx.ellipse(-16, 10, 12, 6, 0.2, 0, TAU); ctx.fill();
    // body
    ctx.fillStyle = '#9c6a3a'; ctx.beginPath(); ctx.ellipse(0, 0, 16, 15, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#b07d48'; ctx.beginPath(); ctx.ellipse(0, 3, 11, 9, 0, 0, TAU); ctx.fill();
    // head
    ctx.fillStyle = '#a87440'; ctx.beginPath(); ctx.arc(0, -16, 11, 0, TAU); ctx.fill();
    // eyes
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4, -18, 3, 0, TAU); ctx.arc(4, -18, 3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-3.5, -18, 1.5, 0, TAU); ctx.arc(4.5, -18, 1.5, 0, TAU); ctx.fill();
    // teeth
    ctx.fillStyle = '#fff'; ctx.fillRect(-3, -12, 6, 5);
    // hard hat
    ctx.fillStyle = '#ffce3a'; ctx.beginPath(); ctx.arc(0, -24, 11, Math.PI, TAU); ctx.fill(); ctx.fillRect(-13, -24, 26, 3);
    ctx.restore();
  }
  function drawParticles(): void {
    for (const p of Game.particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.col;
      if (p.drift) { roundRect(p.x - p.size, p.y - p.size * 0.5, p.size * 2, p.size, 2); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }
  function drawCoinFlies(): void {
    for (const c of Game.coinFlies) {
      ctx.save(); ctx.translate(c.x, c.y);
      ctx.fillStyle = '#ffce3a'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f5a623'; ctx.beginPath(); ctx.arc(0, 0, 7, 0.3, Math.PI - 0.3); ctx.fill();
      ctx.restore();
    }
  }
  function drawFloatNums(): void {
    ctx.textAlign = 'center'; ctx.font = 'bold 16px ' + fontFam();
    for (const f of Game.floatNums) {
      ctx.globalAlpha = clamp(1.1 - f.t, 0, 1);
      ctx.fillStyle = '#000'; ctx.fillText(f.txt, f.x + 1, f.y + 1);
      ctx.fillStyle = f.col; ctx.fillText(f.txt, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }
  function roundRect(x: number, y: number, w: number, h: number, r: number): void { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fontFam(): string { return "'Trebuchet MS',sans-serif"; }
  Game.render = render;

  /* ====================  INPUT  ==================== */
  function canvasPos(e: PointerEvent): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    const te = e as unknown as { touches?: Array<{ clientX: number; clientY: number }> };
    const p = (te.touches && te.touches[0]) || e;
    return { x: p.clientX - rect.left, y: p.clientY - rect.top };
  }
  function tryForkTap(x: number, y: number): boolean {
    for (const fk of (S.forks || [])) {
      if (fk._sx !== undefined && fk._sy !== undefined && Math.abs(x - fk._sx) < 26 && Math.abs(y - fk._sy) < 26) {
        fk.dir = (fk.dir + 1) % 4;
        if (S.settings.sound) Audio.buy();
        Game._fx!.floatNum(fk._sx, fk._sy - 24, fk.dir === fk.ideal ? 'routed!' : 'rerouted', fk.dir === fk.ideal ? '#5fd35a' : '#ffce3a');
        return true;
      }
    }
    return false;
  }
  function onDown(e: PointerEvent): void {
    Audio.init(); Audio.resume();
    onFirstInteraction();
    const { x, y } = canvasPos(e);
    if (tryForkTap(x, y)) { e.preventDefault(); return; }
    // gnaw anywhere in the visible scene above the buy sheet. Only preventDefault
    // when we actually start an interaction, so the sheet can still touch-scroll.
    if (y < sheetTopY() - 4) {
      Game.gnawHold = true; Game.gnawStarted = false; Game.gnawTimer = 0;
      hideTapHint();
      e.preventDefault();
    }
  }
  function onUp(): void { Game.gnawHold = false; }
  canvas.addEventListener('pointerdown', onDown, { passive: false });
  window.addEventListener('pointerup', onUp, { passive: false });
  canvas.addEventListener('pointercancel', onUp);

  /* ====================  GNAW LOOP  ==================== */
  function updateGnaw(dt: number): void {
    if (!Game.gnawHold) return;
    Game.gnawTimer += dt;
    const need = Game.gnawStarted ? CFG.gnawSeconds : CFG.firstBiteSeconds;
    if (S.settings.sound && Math.random() < dt * 10) Audio.gnaw(Math.min(Game.combo, 4));
    if (Game.gnawTimer >= need) {
      Game.gnawTimer = 0; Game.gnawStarted = true;
      doGnaw();
    }
  }
  function doGnaw(): void {
    const res = gnawComplete(S, { onSurge: onSurgeTriggered });
    Game.combo++; Game.comboTimer = CFG.surgeDecayGap;
    Game.chipSquash = 1; Game.shake = Math.min(1, Game.shake + 0.25);
    // drop visual logs
    for (let i = 0; i < res.logs; i++) Game._spawnLog!(false);
    const sx = Game.W * 0.5, sy = bankRect().h * 0.5;
    Game._fx!.floatNum(sx, sy, '+' + fmt(res.gained), '#ffce3a');
    Game._fx!.splashFx(riverCenterX(riverRect().y + 6), riverRect().y + 6);
    if (S.settings.sound) { Audio.timber(); Audio.earn(Game.combo); }
    Haptics.gnaw();
  }
  function onSurgeTriggered(): void {
    if (S.settings.sound) Audio.surge();
    Haptics.surge();
    showBanner('SAP SURGE! ' + CFG.surgeMaxMult + '×');
    Game.shake = Math.min(1.2, Game.shake + 0.5);
    SDK.happytime();
  }

  Game._updateGnaw = updateGnaw;
}
