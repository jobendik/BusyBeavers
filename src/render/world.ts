/* ====================================================================== *
 * WORLD / RENDER — the living river diorama, fully hand-drawn on canvas:
 * layered sky (sun, clouds, hills, birds), themed forest bank, animated
 * water, a chunky cartoon mill, expressive beavers, logjam + golden-log
 * events, ambient weather per section, particles, input + the gnaw loop.
 *
 * Art direction: simple rounded shapes, soft outlines (rgba black ~25%),
 * top-light shading, one warm accent per section. Everything is drawn from
 * a seeded per-section decor layout so the scene is stable frame-to-frame.
 *
 * Browser-only: `initWorld()` is a no-op headlessly. It populates the shared
 * `Game` runtime container (render, updaters, scene, fx, events, gnaw)
 * consumed by the main loop.
 * ====================================================================== */
import type { Beaver, BeaverRole, Log, Particle, Section } from '../types';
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
  upgLevel, workerCount, boostActive, frenzyActive, gnawComplete, workerLogsPerSec,
  tapJam, catchGolden, jamReward, surgeMaxMult,
} from '../core/economy';
import { isBrowser } from '../util/env';
import { showBanner, onFirstInteraction, hideTapHint } from '../ui';

/* Deterministic per-section pseudo-random (decor stays put between frames). */
function seeded(seed: number): () => number {
  let s = seed * 9301 + 49297;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}

interface TreeSpot { x: number; s: number; v: number }
interface DecorSpot { x: number; y: number; v: number; kind: number }
interface Decor { trees: TreeSpot[]; tufts: DecorSpot[]; rocks: DecorSpot[]; clouds: DecorSpot[]; hills: number[] }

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
    Game._decor = null; Game._skyGradKey = ''; Game._riverGradKey = ''; Game._vinGradKey = '';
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
  function sceneTop(): number { return Math.max(150, Game.H * 0.21); }
  function sheetTopY(): number { return Game.H - (Game.sheetH || Game.H * 0.40); }
  // Forest bank (gnaw zone) at the top of the playfield; river winds to the mill.
  function bankRect(): { x: number; y: number; w: number; h: number } { const t = sceneTop(); return { x: 0, y: t, w: Game.W, h: Math.max(70, Game.H * 0.15) }; }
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
  function riverHalfW(): number { return Game.W * 0.16; }

  /* ---------------- Seeded decor (per section + size) ---------------- */
  function decor(): Decor {
    const key = S.section + '|' + Math.round(Game.W) + 'x' + Math.round(Game.H);
    if (Game._decorKey === key && Game._decor) return Game._decor as Decor;
    const rng = seeded(S.section * 1000 + 17);
    const d: Decor = { trees: [], tufts: [], rocks: [], clouds: [], hills: [] };
    for (let i = 0; i < 6; i++) d.trees.push({ x: 0.07 + i * 0.172 + (rng() - 0.5) * 0.05, s: 0.85 + rng() * 0.4, v: rng() });
    for (let i = 0; i < 14; i++) d.tufts.push({ x: rng(), y: rng(), v: rng(), kind: Math.floor(rng() * 3) });
    for (let i = 0; i < 3; i++) d.rocks.push({ x: rng(), y: 0.18 + rng() * 0.6, v: 0.6 + rng() * 0.8, kind: i });
    for (let i = 0; i < 4; i++) d.clouds.push({ x: rng(), y: 0.02 + rng() * 0.085, v: 0.5 + rng(), kind: Math.floor(rng() * 2) });
    for (let i = 0; i < 5; i++) d.hills.push(0.3 + rng() * 0.7);
    Game._decor = d; Game._decorKey = key;
    return d;
  }

  /* ---------------- Logs ---------------- */
  function logSpeed(): number {
    const cur = 1 + upgLevel(S, 'current') * UPG_BY_ID.current.val;
    return cur * (Game.H * 0.16);  // px/sec base; faster current upgrade speeds it
  }

  function updateLogs(dt: number): void {
    const sy = stationY();
    const surged = (S.surge.timeLeft > 0) || boostActive(S) || frenzyActive(S);
    const spd = logSpeed();
    const jamY = jamScreenY();
    for (let i = Game.logs.length - 1; i >= 0; i--) {
      const L = Game.logs[i];
      L.wob += dt * 3; L.age += dt;
      let v = spd * (L.ridden ? 1.25 : 1) * (L.golden ? 0.55 : 1);
      // logs visually pile up behind an active jam
      if (S.jam.active && !L.golden && L.y < jamY - 14 && L.y > jamY - 110) v *= 0.25;
      L.y += v * dt;
      const cx = riverCenterX(L.y);
      L.x = lerp(L.x, cx + Math.sin(L.wob) * 10, clamp(dt * 4, 0, 1));
      L.swell = lerp(L.swell, surged ? 1 : 0, dt * 5);
      // golden log floats past the mill un-caught: it's gone (FOMO is the hook)
      if (L.y >= sy) {
        if (L.golden) { Game.goldenLive = null; }
        else { stationHit(L); }
        L.dead = true; Game.logs.splice(i, 1);
      }
    }
  }

  function stationHit(_L: Log): void {
    const sx = riverCenterX(stationY()), sy = stationY();
    burst(sx, sy - 8, S.section, 6);
    Game.stationSquash = 1;
    spawnCoinFly(sx, sy - 10);
    if (S.settings.sound) Audio.chnk();
  }

  /* ---------------- Particles ---------------- */
  function pushP(p: Particle): void { if (Game.particles.length < CFG.maxParticles) Game.particles.push(p); }
  function burst(x: number, y: number, sec: number, n: number): void {
    if (!S.settings.motion) n = Math.min(n, 3);
    const col = SECTIONS[sec] ? SECTIONS[sec].accent : '#ffce3a';
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(30, 140);
      pushP({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.3, 0.7), max: 0.7, col, size: rand(2, 5), g: 260 });
    }
  }
  function confetti(x: number, y: number, n: number): void {
    if (!S.settings.motion) n = Math.min(n, 10);
    const cols = ['#ffce3a', '#5fd35a', '#4dc3ff', '#ff7a3d', '#d98ae0'];
    for (let i = 0; i < n; i++) {
      const a = rand(-Math.PI, 0), s = rand(80, 260);
      pushP({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.8, 1.6), max: 1.6, col: cols[i % cols.length], size: rand(3, 6), g: 320, kind: 'leaf', rot: rand(0, TAU), vr: rand(-6, 6) });
    }
  }
  function splashFx(x: number, y: number): void {
    for (let i = 0; i < 5; i++) {
      pushP({ x, y, vx: rand(-60, 60), vy: rand(-120, -30), life: 0.5, max: 0.5, col: '#dff6ff', size: rand(2, 4), g: 300 });
    }
  }
  function woodChips(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      pushP({ x, y, vx: rand(-90, 90), vy: rand(-160, -40), life: rand(0.3, 0.6), max: 0.6, col: i % 2 ? '#c98a4e' : '#9c5a2c', size: rand(2, 4), g: 420, kind: 'leaf', rot: rand(0, TAU), vr: rand(-8, 8) });
    }
  }
  function smokePuff(x: number, y: number): void {
    pushP({ x, y, vx: rand(-4, 6), vy: rand(-22, -14), life: rand(1.4, 2.2), max: 2.2, col: 'rgba(235,235,235,0.5)', size: rand(3, 5), g: -6, kind: 'smoke' });
  }
  function ringFx(x: number, y: number, col: string): void {
    pushP({ x, y, vx: 0, vy: 0, life: 0.45, max: 0.45, col, size: 6, g: 0, kind: 'ring' });
  }
  function updateParticles(dt: number): void {
    for (let i = Game.particles.length - 1; i >= 0; i--) {
      const p = Game.particles[i];
      p.life -= dt; if (p.life <= 0) { Game.particles.splice(i, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.rot !== undefined && p.vr) p.rot += p.vr * dt;
      if (p.kind === 'smoke') p.size += dt * 6;
      if (p.kind === 'ring') p.size += dt * 90;
      if (p.kind === 'snow' || p.kind === 'leaf') p.x += Math.sin((p.life * 4) + p.y * 0.02) * 14 * dt;
    }
  }
  // Slow ambient weather per section (leaves / snow / fireflies / petals).
  function updateAmbient(dt: number): void {
    if (!S.settings.motion) return;
    const sec = SECTIONS[S.section] || SECTIONS[0];
    if (sec.ambient === 'none') return;
    Game._ambT = (Game._ambT || 0) + dt;
    const gap = sec.ambient === 'firefly' ? 0.8 : 0.45;
    if (Game._ambT < gap) return;
    Game._ambT = 0;
    const b = bankRect();
    if (sec.ambient === 'snow') {
      pushP({ x: rand(0, Game.W), y: b.y - 10, vx: rand(-8, 8), vy: rand(18, 34), life: 7, max: 7, col: '#ffffff', size: rand(1.5, 3), g: 0, kind: 'snow' });
    } else if (sec.ambient === 'firefly') {
      pushP({ x: rand(0, Game.W), y: rand(b.y, stationY()), vx: rand(-10, 10), vy: rand(-6, 6), life: rand(2, 4), max: 4, col: '#ffe98a', size: rand(1.5, 2.5), g: 0, kind: 'firefly' });
    } else if (sec.ambient === 'spark') {
      pushP({ x: rand(0, Game.W), y: rand(b.y, b.y + b.h), vx: rand(-6, 6), vy: rand(-14, -6), life: rand(1, 2), max: 2, col: '#bfe6ff', size: rand(1, 2), g: 0, kind: 'firefly' });
    } else {
      const col = sec.treeStyle === 'autumn' ? (Math.random() < 0.5 ? '#e0813a' : '#d4a52e') : sec.leaf;
      pushP({ x: rand(0, Game.W), y: b.y - 6, vx: rand(-10, 16), vy: rand(22, 40), life: 6, max: 6, col, size: rand(2, 3.5), g: 2, kind: 'leaf', rot: rand(0, TAU), vr: rand(-3, 3) });
    }
  }

  /* ---------------- Coin-fly to counter ---------------- */
  function spawnCoinFly(x: number, y: number): void {
    if (Game.coinFlies.length > 40) return;
    Game.coinFlies.push({ x, y, t: 0, sx: x, sy: y });
  }
  function updateCoinFlies(dt: number): void {
    const tx = Game.W * 0.14, ty = 30; // near coin counter
    for (let i = Game.coinFlies.length - 1; i >= 0; i--) {
      const c = Game.coinFlies[i]; c.t += dt * 1.8;
      const e = easeOut(clamp(c.t, 0, 1));
      c.x = lerp(c.sx, tx, e); c.y = lerp(c.sy, ty, e) - Math.sin(e * Math.PI) * 40;
      if (c.t >= 1) { Game.coinFlies.splice(i, 1); Game.counterBounce = 1; }
    }
  }

  /* ---------------- Floating numbers ---------------- */
  function floatNum(x: number, y: number, txt: string, col?: string, big?: boolean): void {
    if (Game.floatNums.length > 50) Game.floatNums.shift();
    Game.floatNums.push({ x, y, txt, col: col || '#fff', t: 0, big });
  }
  function updateFloatNums(dt: number): void {
    for (let i = Game.floatNums.length - 1; i >= 0; i--) {
      const f = Game.floatNums[i]; f.t += dt; f.y -= dt * 42;
      if (f.t > 1.15) Game.floatNums.splice(i, 1);
    }
  }

  /* ---------------- Beavers (cosmetic crew) ---------------- */
  function syncBeavers(): void {
    const want =
      clamp(workerCount(S, 'gnawer'), 0, 6) +
      clamp(workerCount(S, 'floater'), 0, 5) +
      clamp(workerCount(S, 'millwright'), 0, 3) +
      clamp(workerCount(S, 'hauler'), 0, 3);
    while (Game.beavers.length < want) {
      const idx = Game.beavers.length;
      const g = clamp(workerCount(S, 'gnawer'), 0, 6);
      const f = clamp(workerCount(S, 'floater'), 0, 5);
      const m = clamp(workerCount(S, 'millwright'), 0, 3);
      let role: BeaverRole = 'gnawer';
      if (idx < g) role = 'gnawer';
      else if (idx < g + f) role = 'floater';
      else if (idx < g + f + m) role = 'millwright';
      else role = 'hauler';
      Game.beavers.push({ role, x: rand(0, Game.W), y: 0, phase: rand(0, TAU), tx: rand(0, Game.W), ty: 0, state: 'idle', timer: rand(0, 1), hop: 0, dir: 1 });
    }
    while (Game.beavers.length > want) Game.beavers.pop();
  }
  function updateBeavers(dt: number): void {
    const bank = bankRect();
    for (const b of Game.beavers) {
      b.phase += dt * 4; b.timer -= dt;
      if (b.role === 'gnawer') {
        b.y = bank.y + bank.h * 0.56;
        if (b.timer <= 0) {
          b.tx = rand(Game.W * 0.1, Game.W * 0.9); b.timer = rand(1.2, 2.4);
          if (S.settings.sound && Math.random() < 0.25) Audio.gnaw(rand(0, 4));
          if (S.settings.motion && Math.random() < 0.5) woodChips(b.x, b.y - 6, 2);
        }
        b.dir = b.tx > b.x ? 1 : -1;
        b.x = lerp(b.x, b.tx, dt * 2.2);
        b.hop = Math.abs(Math.sin(b.phase * 1.6)) * 2;
      } else if (b.role === 'floater') {
        const r = riverRect();
        let near: Log | null = null, nd = 1e9;
        for (const L of Game.logs) { const d = Math.abs(L.y - b.y); if (!L.ridden && !L.golden && d < nd) { nd = d; near = L; } }
        if (near && nd < 90) { near.ridden = true; b.x = lerp(b.x, near.x, dt * 8); b.y = lerp(b.y, near.y - 4, dt * 8); b.hop = Math.sin(b.phase) * 2.5; }
        else { b.y = lerp(b.y, r.y + r.h * 0.5, dt * 2); b.x = lerp(b.x, riverCenterX(b.y), dt * 2); }
      } else if (b.role === 'millwright') {
        b.x = lerp(b.x, riverCenterX(stationY()) + 34, dt * 2);
        b.y = lerp(b.y, stationY() - 4, dt * 2);
        b.hop = Math.abs(Math.sin(b.phase * 2)) * 1.5;
      } else { // hauler: trots along the bank lip with a sled
        b.y = riverRect().y + 14;
        if (b.timer <= 0) { b.tx = b.tx < Game.W / 2 ? Game.W * rand(0.7, 0.92) : Game.W * rand(0.08, 0.3); b.timer = rand(4, 7); }
        b.dir = b.tx > b.x ? 1 : -1;
        b.x = lerp(b.x, b.tx, dt * 0.8);
        b.hop = Math.abs(Math.sin(b.phase * 2.2)) * 1.5;
      }
    }
  }

  /* ---------------- Spawn governor ---------------- */
  // Spawn VISUAL logs at a rate tied to activity, capped. Each visual log is a
  // representation of flowing income, not the income source (economy is analytic).
  function updateSpawner(dt: number): void {
    const lps = workerLogsPerSec(S);            // passive logs/sec (manual is event-based)
    Game.spawnAcc += Math.min(lps, 9) * dt;
    let guard = 0;
    while (Game.spawnAcc >= 1 && guard < 8) {
      Game.spawnAcc -= 1; guard++;
      spawnLogVisual(false);
    }
    // ensure at least a trickle of motion even at 0 workers (idle thumbnail life)
    if (lps < 0.2) {
      Game.idleSpawnT = (Game.idleSpawnT || 0) + dt;
      if (Game.idleSpawnT > 2.2) { Game.idleSpawnT = 0; spawnLogVisual(false); }
    }
  }
  function spawnLogVisual(golden: boolean): void {
    if (Game.logs.length >= CFG.maxLogs) {
      const dropped = Game.logs.shift();
      if (dropped === Game.goldenLive) Game.goldenLive = null;   // never leave a tappable ghost
    }
    const r = riverRect(); const startY = r.y + 6;
    Game.logs.push({
      y: startY, x: riverCenterX(startY) + rand(-12, 12), wob: rand(0, TAU),
      ridden: false, golden, swell: 0, manual: false, age: 0,
    });
    splashFx(riverCenterX(startY), startY);
  }

  /* ---------------- River events: jam + golden log ---------------- */
  function jamScreenY(): number { const r = riverRect(); return r.y + r.h * 0.52; }
  function spawnJam(): void {
    Game.jamShake = 0;
    if (S.settings.sound) Audio.jamAlert();
    Haptics.milestone();
    showBanner('🪵 LOGJAM! Tap to break it!');
    ringFx(riverCenterX(jamScreenY()), jamScreenY(), '#ff8a5a');
  }
  function clearJamVisual(broken: boolean): void {
    const x = riverCenterX(jamScreenY()), y = jamScreenY();
    if (broken) { burst(x, y, S.section, 18); splashFx(x, y); splashFx(x + 14, y + 6); }
  }
  function spawnGoldenLog(): void {
    if (Game.goldenLive) return;          // one at a time
    spawnLogVisual(true);
    Game.goldenLive = Game.logs[Game.logs.length - 1];
    if (S.settings.sound) Audio.golden();
    ringFx(Game.goldenLive.x, Game.goldenLive.y, '#ffe98a');
  }
  Game._events = { spawnJam, clearJamVisual, spawnGoldenLog };

  Game._spawnLog = spawnLogVisual;
  Game._updaters = { updateLogs, updateParticles, updateCoinFlies, updateFloatNums, updateBeavers, updateSpawner, syncBeavers };
  Game._scene = { bankRect, riverRect, stationY, riverCenterX };
  Game._fx = { burst, splashFx, floatNum, spawnCoinFly, confetti };

  /* ====================  RENDER  ==================== */
  function render(dt: number): void {
    const W = Game.W, H = Game.H;
    const sec = SECTIONS[S.section] || SECTIONS[0];
    Game.time = (Game.time || 0) + dt;
    ctx.clearRect(0, 0, W, H);

    // camera shake
    let ox = 0, oy = 0;
    if (Game.shake > 0.01) { ox = rand(-1, 1) * Game.shake * 7; oy = rand(-1, 1) * Game.shake * 7; Game.shake = Math.max(0, Game.shake - dt * 3); }
    ctx.save(); ctx.translate(ox, oy);

    drawSky(sec);
    drawBank(sec, dt);
    drawRiver(sec, dt);
    drawJam(sec, dt);
    drawStation(sec, dt);
    drawLogs();
    drawBeavers();
    drawChip(dt);
    drawParticles();
    drawCoinFlies();
    drawFloatNums();
    updateAmbient(dt);
    drawVignette();

    ctx.restore();
  }

  /* ---- cached gradients (keyed by section + size) ---- */
  function skyGrad(sec: Section): CanvasGradient {
    const key = S.section + '|' + Math.round(Game.H);
    if (Game._skyGradKey !== key) {
      const g = ctx.createLinearGradient(0, 0, 0, Game.H * 0.6);
      g.addColorStop(0, sec.sky[0]); g.addColorStop(0.55, sec.sky[1]); g.addColorStop(1, sec.sky[2]);
      Game._skyGrad = g; Game._skyGradKey = key;
    }
    return Game._skyGrad;
  }
  function riverGrad(sec: Section, y0: number, y1: number): CanvasGradient {
    const key = S.section + '|' + Math.round(y0) + '|' + Math.round(y1);
    if (Game._riverGradKey !== key) {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, sec.water); g.addColorStop(1, sec.deep); Game._riverGrad = g; Game._riverGradKey = key;
    }
    return Game._riverGrad;
  }
  function vignette(): CanvasGradient {
    const key = Math.round(Game.W) + 'x' + Math.round(Game.H);
    if (Game._vinGradKey !== key) {
      const g = ctx.createRadialGradient(Game.W / 2, Game.H * 0.42, Game.H * 0.35, Game.W / 2, Game.H * 0.42, Game.H * 0.78);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(4,12,20,0.42)');
      Game._vinGrad = g; Game._vinGradKey = key;
    }
    return Game._vinGrad;
  }

  function outline(a = 0.22): void { ctx.strokeStyle = 'rgba(20,16,8,' + a + ')'; ctx.lineWidth = 2; ctx.stroke(); }

  /* ---- SKY: gradient, sun + rays, parallax clouds, hills, birds ---- */
  function drawSky(sec: Section): void {
    ctx.fillStyle = skyGrad(sec); ctx.fillRect(0, 0, Game.W, Game.H);
    const t = Game.time || 0;
    // sun with soft halo + slow rays
    const sx = Game.W * 0.8, sy = Game.H * 0.085, sr = Game.H * 0.045;
    ctx.save();
    ctx.globalAlpha = 0.16; ctx.fillStyle = sec.accent;
    ctx.beginPath(); ctx.arc(sx, sy, sr * 3.2, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.10;
    ctx.translate(sx, sy); ctx.rotate(t * 0.05);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(TAU / 8);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sr * 4.6, -sr * 0.7); ctx.lineTo(sr * 4.6, sr * 0.7); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#fff7d8'; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
    ctx.fillStyle = sec.accent; ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(sx, sy, sr * 0.8, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    // distant hills (two parallax bands)
    const d = decor(); const bTop = bankRect().y;
    for (let band = 0; band < 2; band++) {
      const hY = bTop - (band === 0 ? 26 : 10);
      ctx.fillStyle = sec.hill;
      ctx.globalAlpha = band === 0 ? 0.55 : 0.85;
      ctx.beginPath(); ctx.moveTo(0, bTop + 6);
      const n = d.hills.length;
      for (let i = 0; i <= n; i++) {
        const x = Game.W * i / n;
        const h = (d.hills[i % n]) * (band === 0 ? 34 : 20) + (band === 0 ? 12 : 4);
        ctx.quadraticCurveTo(x - Game.W / n / 2, hY - h, x, hY - h * (i % 2 ? 0.5 : 0.9));
      }
      ctx.lineTo(Game.W, bTop + 6); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // drifting clouds (cached blobs, wrap horizontally)
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const c of d.clouds) {
      const cx = ((c.x * Game.W + t * (4 + c.v * 5)) % (Game.W + 140)) - 70;
      const cy = c.y * Game.H + Math.sin(t * 0.3 + c.v * 9) * 2;
      const s = 0.7 + c.v * 0.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 13 * s, 0, TAU); ctx.arc(cx + 14 * s, cy + 3 * s, 10 * s, 0, TAU);
      ctx.arc(cx - 14 * s, cy + 4 * s, 9 * s, 0, TAU); ctx.fill();
    }
    // occasional birds
    Game._birdT = (Game._birdT || 0) - dtSafe();
    if (Game._birdT <= 0) { Game._birdT = rand(9, 20); Game._birdX = -20; Game._birdY = Game.H * rand(0.05, 0.12); }
    if (Game._birdX !== undefined && Game._birdX < Game.W + 30) {
      Game._birdX += dtSafe() * 46;
      ctx.strokeStyle = 'rgba(20,30,40,0.5)'; ctx.lineWidth = 1.6;
      for (let k = 0; k < 2; k++) {
        const bx = Game._birdX - k * 14, by = Game._birdY + k * 5, fl = Math.sin(t * 9 + k) * 3;
        ctx.beginPath(); ctx.moveTo(bx - 5, by + fl); ctx.quadraticCurveTo(bx, by - 3, bx + 5, by + fl); ctx.stroke();
      }
    }
  }
  let _lastDt = 0.016;
  function dtSafe(): number { return _lastDt; }

  /* ---- BANK: themed ground + decor + trees ---- */
  function drawBank(sec: Section, _dt: number): void {
    const b = bankRect(); const r = riverRect();
    // ground band with a darker lip toward the water
    ctx.fillStyle = sec.ground; ctx.fillRect(0, b.y, Game.W, (r.y + 10) - b.y);
    ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(0, b.y, Game.W, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(0, r.y, Game.W, 10);
    const t = Game.time || 0;
    const d = decor();
    // tufts of grass / flowers / mushrooms (seeded)
    for (const g of d.tufts) {
      const gx = g.x * Game.W, gy = b.y + 12 + g.y * (b.h * 0.9);
      if (g.kind === 0) {       // grass tuft
        ctx.strokeStyle = sec.leafDark; ctx.lineWidth = 1.8;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath(); ctx.moveTo(gx + k * 2.4, gy);
          ctx.quadraticCurveTo(gx + k * 4 + Math.sin(t * 1.4 + g.v * 8) * 1.6, gy - 6, gx + k * 5, gy - 9);
          ctx.stroke();
        }
      } else if (g.kind === 1) { // flower
        ctx.fillStyle = sec.accent; ctx.beginPath(); ctx.arc(gx, gy - 5, 2.6, 0, TAU); ctx.fill();
        ctx.strokeStyle = sec.leafDark; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy - 3); ctx.stroke();
      } else {                   // pebble
        ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.beginPath(); ctx.ellipse(gx, gy, 3.4, 2.2, 0, 0, TAU); ctx.fill();
      }
    }
    // trees — themed per section, idle sway, shake when Chip gnaws
    for (let i = 0; i < d.trees.length; i++) {
      const tr = d.trees[i];
      const x = tr.x * Game.W;
      const targetTree = Math.abs(tr.x - 0.5) < 0.12;  // near Chip
      const shake = targetTree ? (Game.chipSquash || 0) * 3 : 0;
      const sway = Math.sin(t * 1.5 + i * 1.7) * 2 + rand(-1, 1) * shake;
      drawTree(sec, x + (targetTree ? rand(-1, 1) * shake : 0), b.y + b.h * 0.62, tr.s, sway);
    }
  }

  function drawTree(sec: Section, x: number, baseY: number, s: number, sway: number): void {
    const style = sec.treeStyle;
    ctx.save(); ctx.translate(x, baseY);
    // soft shadow
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.beginPath(); ctx.ellipse(0, 10 * s, 16 * s, 4.5 * s, 0, 0, TAU); ctx.fill();
    if (style === 'dock') {       // wharf: mooring post + lantern instead of a tree
      ctx.fillStyle = '#6b4423'; ctx.fillRect(-4 * s, -26 * s, 8 * s, 36 * s);
      ctx.fillStyle = '#5c3518'; ctx.fillRect(-5 * s, -28 * s, 10 * s, 5 * s);
      ctx.fillStyle = sec.accent; ctx.beginPath(); ctx.arc(0 + sway * 0.4, -34 * s, 4.5 * s, 0, TAU); ctx.fill(); outline();
      ctx.restore(); return;
    }
    // trunk
    ctx.fillStyle = style === 'birch' ? '#e8e0d0' : '#6b4423';
    ctx.beginPath();
    ctx.moveTo(-5 * s, 10 * s); ctx.quadraticCurveTo(-3 * s, -16 * s, -2.5 * s + sway * 0.3, -30 * s);
    ctx.lineTo(2.5 * s + sway * 0.3, -30 * s); ctx.quadraticCurveTo(3 * s, -16 * s, 5 * s, 10 * s);
    ctx.closePath(); ctx.fill(); outline(0.18);
    if (style === 'birch') {
      ctx.fillStyle = 'rgba(40,30,20,0.5)';
      ctx.fillRect(-3 * s, -6 * s, 3 * s, 2 * s); ctx.fillRect(0, -16 * s, 3 * s, 2 * s); ctx.fillRect(-2 * s, -24 * s, 2.6 * s, 1.8 * s);
    }
    // foliage
    const leaf = style === 'ice' ? '#dff3fa' : sec.leaf;
    const leafDark = style === 'ice' ? '#b8deec' : sec.leafDark;
    if (style === 'pine' || style === 'ice') {
      for (let k = 0; k < 3; k++) {
        const w = (26 - k * 6) * s, h = 18 * s, yy = -30 * s - k * 13 * s;
        ctx.fillStyle = k === 0 ? leafDark : leaf;
        ctx.beginPath(); ctx.moveTo(sway * (0.4 + k * 0.25), yy - h);
        ctx.lineTo(-w / 2 + sway * 0.3, yy); ctx.lineTo(w / 2 + sway * 0.3, yy); ctx.closePath(); ctx.fill(); outline(0.16);
      }
      if (style === 'ice') { ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(sway * 0.7, -62 * s, 3 * s, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
    } else if (style === 'mystic') {
      ctx.fillStyle = leafDark; ctx.beginPath(); ctx.arc(sway * 0.5, -44 * s, 17 * s, 0, TAU); ctx.fill(); outline(0.16);
      ctx.fillStyle = leaf; ctx.beginPath(); ctx.arc(sway * 0.7 - 4 * s, -48 * s, 11 * s, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffe1ff'; ctx.globalAlpha = 0.6 + Math.sin((Game.time || 0) * 2 + x) * 0.25;
      ctx.beginPath(); ctx.arc(sway * 0.7 + 6 * s, -52 * s, 2.2 * s, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    } else {
      // round / autumn / birch canopies: stacked shaded blobs
      const cols = style === 'autumn' ? ['#b85c20', '#d4781f', '#e8a02e'] : [leafDark, leaf, leaf];
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = cols[k];
        const rr = (17 - k * 3.4) * s;
        ctx.beginPath(); ctx.arc(sway * (0.4 + k * 0.3), (-40 - k * 11) * s, rr, 0, TAU); ctx.fill();
        if (k === 0) outline(0.16);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath(); ctx.arc(sway * 0.9 - 5 * s, -56 * s, 4.5 * s, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /* ---- RIVER: shore, animated water, rocks, waterfall head ---- */
  function drawRiver(sec: Section, dt: number): void {
    _lastDt = dt;
    const r = riverRect();
    const steps = 24, halfW = riverHalfW();
    const t = Game.time || 0;
    // shore stripe (slightly wider light band under the water)
    ctx.beginPath();
    ctx.moveTo(riverCenterX(r.y) - halfW - 7, r.y);
    for (let i = 0; i <= steps; i++) { const y = r.y + r.h * i / steps; ctx.lineTo(riverCenterX(y) - halfW - 7, y); }
    for (let i = steps; i >= 0; i--) { const y = r.y + r.h * i / steps; ctx.lineTo(riverCenterX(y) + halfW + 7, y); }
    ctx.closePath();
    ctx.fillStyle = sec.shore; ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
    // water body
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(riverCenterX(r.y) - halfW, r.y);
    for (let i = 0; i <= steps; i++) { const y = r.y + r.h * i / steps; ctx.lineTo(riverCenterX(y) - halfW, y); }
    for (let i = steps; i >= 0; i--) { const y = r.y + r.h * i / steps; ctx.lineTo(riverCenterX(y) + halfW, y); }
    ctx.closePath();
    ctx.fillStyle = riverGrad(sec, r.y, r.y + r.h); ctx.fill();
    ctx.clip();
    // scrolling highlight lines (the "current") — break the path when a segment
    // wraps from the bottom back to the top, or it draws a "net" of diagonals.
    ctx.strokeStyle = 'rgba(255,255,255,0.11)'; ctx.lineWidth = 2;
    for (let l = 0; l < 4; l++) {
      ctx.beginPath();
      let prevYY = -1;
      for (let i = 0; i <= steps; i++) {
        const y = r.y + r.h * i / steps + ((t * 60 + l * 46) % r.h) - r.h;
        const yy = r.y + ((y - r.y) % r.h + r.h) % r.h;
        const x = riverCenterX(yy) + Math.sin(i * 0.6 + l) * halfW * 0.5;
        if (i === 0 || yy < prevYY) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        prevYY = yy;
      }
      ctx.stroke();
    }
    // glints
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 7; i++) {
      const gy = r.y + ((i * 97 + t * 50) % r.h);
      const gx = riverCenterX(gy) + Math.sin(i * 3.1 + t) * halfW * 0.6;
      const a = 0.25 + 0.25 * Math.sin(t * 3 + i * 2.2);
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillRect(gx - 3, gy, 6, 1.6);
    }
    ctx.globalAlpha = 1;
    // foam along the banks
    ctx.fillStyle = 'rgba(255,255,255,0.30)';
    for (let i = 0; i <= steps; i += 2) {
      const y = r.y + r.h * i / steps;
      const bob = Math.sin(t * 2.4 + i) * 1.6;
      ctx.beginPath(); ctx.arc(riverCenterX(y) - halfW + 3, y + bob, 2.4, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(riverCenterX(y) + halfW - 3, y - bob, 2.1, 0, TAU); ctx.fill();
    }
    // rocks with little wakes
    const d = decor();
    for (const rk of d.rocks) {
      const ry = r.y + rk.y * r.h;
      const rx = riverCenterX(ry) + (rk.x - 0.5) * halfW * 1.2;
      ctx.fillStyle = '#5d6a72'; ctx.beginPath(); ctx.ellipse(rx, ry, 7 * rk.v, 5 * rk.v, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#79878f'; ctx.beginPath(); ctx.ellipse(rx - 1.6, ry - 1.8, 4.4 * rk.v, 2.8 * rk.v, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath(); ctx.arc(rx - 6 * rk.v, ry + 4, 1.8, 0, TAU); ctx.arc(rx + 6 * rk.v, ry + 4.5, 1.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
    // waterfall head: white sill where logs enter
    const hx = riverCenterX(r.y + 4);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    roundRect(hx - halfW * 0.9, r.y - 3, halfW * 1.8, 7, 3); ctx.fill();
    if (S.settings.motion && Math.random() < dt * 8) splashFx(hx + rand(-halfW * 0.6, halfW * 0.6), r.y + 8);
  }

  /* ---- LOGJAM: crossed logs + alert bubble, breaks apart on taps ---- */
  function drawJam(_sec: Section, dt: number): void {
    if (!S.jam.active) return;
    const y = jamScreenY(), x = riverCenterX(y);
    Game.jamShake = Math.max(0, (Game.jamShake || 0) - dt * 5);
    const sh = (Game.jamShake || 0) * 3;
    const taps = S.jam.tapsLeft, total = CFG.jamTaps;
    const t = Game.time || 0;
    ctx.save(); ctx.translate(x + rand(-1, 1) * sh, y + rand(-1, 1) * sh);
    // pile of crossed logs — fewer as it gets broken
    const n = 2 + taps;
    for (let i = 0; i < n; i++) {
      const a = (i / n - 0.5) * 1.6 + Math.sin(i * 7) * 0.2;
      ctx.save(); ctx.rotate(a);
      ctx.fillStyle = i % 2 ? '#9c5a2c' : '#8a4f26';
      roundRect(-24, -7, 48, 13, 6); ctx.fill(); outline(0.3);
      ctx.fillStyle = '#c98a4e'; ctx.beginPath(); ctx.arc(-24, 0, 5, 0, TAU); ctx.arc(24, 0, 5, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // churning foam
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 5; i++) {
      const fa = t * 3 + i * 1.3;
      ctx.beginPath(); ctx.arc(Math.cos(fa) * 26, 14 + Math.sin(fa * 1.7) * 3, 2.5 + (i % 2), 0, TAU); ctx.fill();
    }
    // alert bubble
    const bob = Math.sin(t * 5) * 3;
    ctx.translate(0, -44 + bob);
    ctx.fillStyle = '#ff5a5a'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill(); outline(0.35);
    ctx.fillStyle = '#fff'; ctx.font = '900 16px ' + fontFam(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 1);
    ctx.restore();
    // tap-progress pips under the jam
    ctx.save(); ctx.translate(x, y + 30);
    for (let i = 0; i < total; i++) {
      ctx.fillStyle = i < (total - taps) ? '#5fd35a' : 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc((i - (total - 1) / 2) * 12, 0, 3.6, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /* ---- STATION: chunky cartoon mill ---- */
  function drawStation(sec: Section, dt: number): void {
    const x = riverCenterX(stationY()), y = stationY();
    Game.stationSquash = Math.max(0, (Game.stationSquash || 0) - dt * 4);
    const sq = 1 + Game.stationSquash * 0.10;
    const t = Game.time || 0;
    ctx.save(); ctx.translate(x, y);
    // dock pilings
    ctx.fillStyle = '#5c3518';
    ctx.fillRect(-52, 4, 8, 26); ctx.fillRect(44, 4, 8, 26);
    // body with plank stripes
    ctx.save(); ctx.scale(1, sq);
    ctx.fillStyle = '#8a5226'; roundRect(-46, -8, 92, 46, 7); ctx.fill(); outline(0.28);
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    for (let i = 0; i < 3; i++) ctx.fillRect(-46, 2 + i * 12, 92, 2);
    // door
    ctx.fillStyle = '#5c3518'; roundRect(16, 10, 20, 28, 5); ctx.fill();
    ctx.fillStyle = '#caa06a'; ctx.beginPath(); ctx.arc(20, 25, 1.8, 0, TAU); ctx.fill();
    // glowing window (warm flicker)
    ctx.fillStyle = '#3a2410'; roundRect(-26, 2, 18, 15, 4); ctx.fill();
    const flick = 0.75 + Math.sin(t * 7) * 0.08 + Math.sin(t * 13) * 0.05;
    ctx.fillStyle = 'rgba(255,210,110,' + (0.85 * flick) + ')'; roundRect(-24, 4, 14, 11, 3); ctx.fill();
    ctx.strokeStyle = '#3a2410'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-17, 4); ctx.lineTo(-17, 15); ctx.moveTo(-24, 9.5); ctx.lineTo(-10, 9.5); ctx.stroke();
    ctx.restore();
    // roof (two-tone shingles)
    ctx.fillStyle = '#a33d2a';
    ctx.beginPath(); ctx.moveTo(-54, -6 * sq); ctx.lineTo(0, -38 * sq); ctx.lineTo(54, -6 * sq); ctx.closePath(); ctx.fill(); outline(0.28);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath(); ctx.moveTo(-54, -6 * sq); ctx.lineTo(0, -38 * sq); ctx.lineTo(0, -30 * sq); ctx.lineTo(-44, -6 * sq); ctx.closePath(); ctx.fill();
    // chimney + smoke
    ctx.fillStyle = '#6e4a2a'; ctx.fillRect(22, -34 * sq, 10, 16);
    Game._smokeT = (Game._smokeT || 0) + dt;
    if (Game._smokeT > 0.5 && S.settings.motion) { Game._smokeT = 0; smokePuff(x + 27, y - 36 * sq); }
    // water wheel (spins faster with more millwrights)
    Game.wheelRot = (Game.wheelRot || 0) + dt * (1.6 + workerCount(S, 'millwright') * 0.35);
    ctx.save(); ctx.translate(-50, 16); ctx.rotate(Game.wheelRot);
    ctx.strokeStyle = '#5c3518'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#caa06a'; ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 19, Math.sin(a) * 19); ctx.stroke();
      ctx.fillStyle = '#8a5226';
      ctx.save(); ctx.rotate(a); ctx.fillRect(15, -4, 7, 8); ctx.restore();
    }
    ctx.fillStyle = '#3a2410'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
    ctx.restore();
    // splash where the wheel meets water
    if (S.settings.motion && Math.random() < dt * 5) splashFx(x - 50, y + 30);
    // hanging sign with station name
    ctx.fillStyle = '#5c3518'; ctx.fillRect(-2, 38, 4, 9);
    ctx.fillStyle = '#caa06a'; roundRect(-43, 45, 86, 17, 5); ctx.fill(); outline(0.3);
    ctx.fillStyle = '#3a2410'; ctx.font = '700 9.5px ' + fontFam(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(sec.station.toUpperCase(), 0, 53.5);
    ctx.restore();
  }

  /* ---- LOGS (incl. golden) ---- */
  function drawLogs(): void {
    const t = Game.time || 0;
    for (const L of Game.logs) {
      ctx.save(); ctx.translate(L.x, L.y); ctx.rotate(Math.sin(L.wob) * 0.07);
      const sw = 1 + (L.swell || 0) * 0.22;
      if (L.golden) {
        // pulsing glow + sparkle trail
        const pulse = 0.75 + Math.sin(t * 6) * 0.25;
        ctx.fillStyle = 'rgba(255,220,90,' + 0.22 * pulse + ')';
        ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd84a'; roundRect(-15, -7, 30, 14, 6); ctx.fill(); outline(0.3);
        ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(-15, 0, 5, 0, TAU); ctx.arc(15, 0, 5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#f5a623'; ctx.fillRect(-15, -1.2, 30, 2.4);
        // TAP! bubble
        const bob = Math.sin(t * 5) * 2.5;
        ctx.fillStyle = '#fff'; ctx.font = '900 11px ' + fontFam(); ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3;
        ctx.strokeText('TAP!', 0, -20 + bob); ctx.fillText('TAP!', 0, -20 + bob);
        if (S.settings.motion && Math.random() < 0.2) {
          pushP({ x: L.x + rand(-12, 12), y: L.y + rand(-8, 8), vx: 0, vy: -16, life: 0.5, max: 0.5, col: '#ffe98a', size: rand(1.5, 2.5), g: 0, kind: 'firefly' });
        }
      } else {
        // wake
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath(); ctx.ellipse(0, 7 * sw, 16 * sw, 4, 0, 0, TAU); ctx.fill();
        // body with grain + end rings
        ctx.fillStyle = '#9c5a2c'; roundRect(-13 * sw, -6 * sw, 26 * sw, 12 * sw, 5); ctx.fill(); outline(0.25);
        ctx.strokeStyle = 'rgba(60,30,10,0.35)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-9 * sw, -2); ctx.lineTo(8 * sw, -2); ctx.moveTo(-7 * sw, 2.5); ctx.lineTo(9 * sw, 2.5); ctx.stroke();
        ctx.fillStyle = '#c98a4e'; ctx.beginPath(); ctx.arc(-13 * sw, 0, 4.4 * sw, 0, TAU); ctx.arc(13 * sw, 0, 4.4 * sw, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(110,60,25,0.6)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(-13 * sw, 0, 2.2 * sw, 0, TAU); ctx.stroke();
        if (L.swell > 0.3) { ctx.strokeStyle = 'rgba(255,206,58,' + (L.swell * 0.6) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 17 * sw, 0, TAU); ctx.stroke(); }
      }
      ctx.restore();
    }
  }

  /* ---- BEAVERS: expressive crew with role gear ---- */
  function drawBeaver(b: Beaver): void {
    const t = Game.time || 0;
    const blink = ((t * 0.7 + b.phase) % 4) > 3.82;
    ctx.save(); ctx.translate(b.x, b.y - (b.hop || 0));
    if (b.dir < 0) ctx.scale(-1, 1);
    ctx.scale(0.95, 0.95);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(0, 9, 12, 3.4, 0, 0, TAU); ctx.fill();
    // tail (flat, cross-hatched)
    ctx.fillStyle = '#5c3518'; ctx.beginPath(); ctx.ellipse(-11, 5, 9, 4.5, 0.25, 0, TAU); ctx.fill(); outline(0.2);
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-16, 3); ctx.lineTo(-7, 7); ctx.moveTo(-15, 6); ctx.lineTo(-8, 4); ctx.stroke();
    // body + belly
    ctx.fillStyle = '#8a5a30'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 9, 0, 0, TAU); ctx.fill(); outline(0.22);
    ctx.fillStyle = '#b07d48'; ctx.beginPath(); ctx.ellipse(1, 2.5, 6.5, 5.5, 0, 0, TAU); ctx.fill();
    // head
    ctx.fillStyle = '#9c6a3a'; ctx.beginPath(); ctx.arc(8, -5, 7, 0, TAU); ctx.fill(); outline(0.22);
    // ear
    ctx.fillStyle = '#7a4f28'; ctx.beginPath(); ctx.arc(5, -10, 2.2, 0, TAU); ctx.fill();
    // eye (blinks)
    if (blink) { ctx.strokeStyle = '#222'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(8.5, -6.5); ctx.lineTo(11.5, -6.5); ctx.stroke(); }
    else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(10, -6.5, 2.4, 0, TAU); ctx.fill(); ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(10.7, -6.5, 1.3, 0, TAU); ctx.fill(); }
    // muzzle + teeth
    ctx.fillStyle = '#c89a64'; ctx.beginPath(); ctx.ellipse(12.5, -2.6, 3.6, 2.8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(11.4, -1.4, 3, 3.6);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(12.9, -1.4); ctx.lineTo(12.9, 2.2); ctx.stroke();
    // role gear
    if (b.role === 'gnawer') {            // yellow hard hat
      ctx.fillStyle = '#ffce3a'; ctx.beginPath(); ctx.arc(8, -9.5, 6, Math.PI, TAU); ctx.fill();
      ctx.fillRect(1, -10, 14, 2.4); outline(0.2);
    } else if (b.role === 'floater') {    // red bandana + paddle
      ctx.fillStyle = '#e0483a'; ctx.beginPath(); ctx.arc(8, -9, 6, Math.PI, TAU); ctx.fill();
      ctx.fillRect(2, -9.6, 12, 2);
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-2, -2); ctx.lineTo(8, 8); ctx.stroke();
      ctx.fillStyle = '#8a5226'; ctx.beginPath(); ctx.ellipse(9.5, 9.5, 3.4, 2.2, 0.8, 0, TAU); ctx.fill();
    } else if (b.role === 'millwright') { // goggles
      ctx.strokeStyle = '#36444e'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(10, -8.4, 2.6, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(160,220,255,0.65)'; ctx.beginPath(); ctx.arc(10, -8.4, 2.2, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#36444e'; ctx.beginPath(); ctx.moveTo(7.4, -8.8); ctx.lineTo(3, -9.6); ctx.stroke();
    } else {                              // hauler: green cap + sled rope
      ctx.fillStyle = '#3f9a4d'; ctx.beginPath(); ctx.arc(8, -9, 6, Math.PI, TAU); ctx.fill();
      ctx.fillRect(2, -9.6, 12, 2); outline(0.18);
      // sled with a log behind
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-9, 4); ctx.lineTo(-19, 7); ctx.stroke();
      ctx.fillStyle = '#caa06a'; roundRect(-31, 5, 13, 4, 2); ctx.fill();
      ctx.fillStyle = '#9c5a2c'; roundRect(-30, -1, 11, 6, 3); ctx.fill(); outline(0.18);
    }
    ctx.restore();
  }
  function drawBeavers(): void { for (const b of Game.beavers) drawBeaver(b); }

  /* ---- CHIP: the mascot foreman ---- */
  function drawChip(dt: number): void {
    const b = bankRect();
    const x = Game.W * 0.5, y = b.y + b.h * 0.58;
    Game.chipSquash = Math.max(0, (Game.chipSquash || 0) - dt * 4);
    const sq = 1 - Game.chipSquash * 0.18, st = 1 + Game.chipSquash * 0.18;
    const t = Game.time || 0;
    const blink = (t % 3.7) > 3.55;
    const breathe = 1 + Math.sin(t * 2.2) * 0.012;
    ctx.save(); ctx.translate(x, y); ctx.scale(st * 1.25 * breathe, sq * 1.25);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(0, 15, 19, 5, 0, 0, TAU); ctx.fill();
    // tail (slaps slowly while idle)
    const wag = Math.sin(t * 1.4) * 0.12;
    ctx.save(); ctx.translate(-13, 9); ctx.rotate(0.25 + wag);
    ctx.fillStyle = '#5c3518'; ctx.beginPath(); ctx.ellipse(-7, 0, 12, 6, 0, 0, TAU); ctx.fill(); outline(0.22);
    ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-15, -2); ctx.lineTo(0, 2); ctx.moveTo(-14, 2); ctx.lineTo(-2, -2); ctx.stroke();
    ctx.restore();
    // body + belly
    ctx.fillStyle = '#9c6a3a'; ctx.beginPath(); ctx.ellipse(0, 0, 16, 15, 0, 0, TAU); ctx.fill(); outline(0.25);
    ctx.fillStyle = '#c39058'; ctx.beginPath(); ctx.ellipse(0, 4, 10, 9, 0, 0, TAU); ctx.fill();
    // arms (chomp pose while gnawing)
    const arm = Game.gnawHold ? -4 : 0;
    ctx.fillStyle = '#8a5a30';
    ctx.beginPath(); ctx.ellipse(-13, 1 + arm * 0.4, 4.2, 6, 0.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(13, 1 + arm * 0.4, 4.2, 6, -0.5, 0, TAU); ctx.fill();
    // head
    ctx.fillStyle = '#a87440'; ctx.beginPath(); ctx.arc(0, -17, 11.5, 0, TAU); ctx.fill(); outline(0.25);
    // ears
    ctx.fillStyle = '#7a4f28'; ctx.beginPath(); ctx.arc(-8, -25, 3, 0, TAU); ctx.arc(8, -25, 3, 0, TAU); ctx.fill();
    // eyes
    if (blink) {
      ctx.strokeStyle = '#222'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-6, -19); ctx.lineTo(-2, -19); ctx.moveTo(2, -19); ctx.lineTo(6, -19); ctx.stroke();
    } else {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4, -19, 3.2, 0, TAU); ctx.arc(4, -19, 3.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#26190e'; ctx.beginPath(); ctx.arc(-3.4, -19, 1.7, 0, TAU); ctx.arc(4.6, -19, 1.7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-2.9, -19.6, 0.6, 0, TAU); ctx.arc(5.1, -19.6, 0.6, 0, TAU); ctx.fill();
    }
    // muzzle + nose + teeth (chomp open/shut while gnawing)
    ctx.fillStyle = '#c89a64'; ctx.beginPath(); ctx.ellipse(0, -12.5, 5.6, 4.2, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3a2410'; ctx.beginPath(); ctx.ellipse(0, -15, 2.4, 1.7, 0, 0, TAU); ctx.fill();
    const chomp = Game.gnawHold ? (Math.sin(t * 18) * 1.6 + 1.6) : 0;
    ctx.fillStyle = '#fff'; ctx.fillRect(-3.2, -11 + chomp * 0.3, 6.4, 5.5);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -11 + chomp * 0.3); ctx.lineTo(0, -5.5 + chomp * 0.3); ctx.stroke();
    // hard hat with brim + badge
    ctx.fillStyle = '#ffce3a'; ctx.beginPath(); ctx.arc(0, -25, 11, Math.PI, TAU); ctx.fill();
    ctx.fillStyle = '#f5a623'; ctx.fillRect(-13, -26, 26, 3.4); outline(0.22);
    ctx.fillStyle = '#fff7d8'; ctx.beginPath(); ctx.arc(0, -30, 2.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  /* ---- particles / coin flies / floating numbers ---- */
  function drawParticles(): void {
    for (const p of Game.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = p.kind === 'firefly' ? a * (0.5 + 0.5 * Math.sin((p.life * 9))) : a;
      ctx.fillStyle = p.col;
      if (p.kind === 'leaf') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
        ctx.beginPath(); ctx.ellipse(0, 0, p.size * 1.4, p.size * 0.7, 0, 0, TAU); ctx.fill(); ctx.restore();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = p.col; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawCoinFlies(): void {
    const t = Game.time || 0;
    for (const c of Game.coinFlies) {
      const spin = Math.abs(Math.sin(t * 9 + c.sx));
      ctx.save(); ctx.translate(c.x, c.y);
      ctx.fillStyle = '#f5a623'; ctx.beginPath(); ctx.ellipse(0, 0, 7 * (0.35 + 0.65 * spin), 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffce3a'; ctx.beginPath(); ctx.ellipse(0, -0.8, 5.6 * (0.35 + 0.65 * spin), 5.6, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  function drawFloatNums(): void {
    ctx.textAlign = 'center';
    for (const f of Game.floatNums) {
      const pop = f.t < 0.18 ? easeOut(f.t / 0.18) : 1;
      ctx.font = '900 ' + Math.round((f.big ? 21 : 15.5) * pop) + 'px ' + fontFam();
      ctx.globalAlpha = clamp(1.15 - f.t, 0, 1);
      ctx.strokeStyle = 'rgba(10,8,4,0.55)'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.strokeText(f.txt, f.x, f.y);
      ctx.fillStyle = f.col; ctx.fillText(f.txt, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }
  function drawVignette(): void {
    ctx.fillStyle = vignette(); ctx.fillRect(0, 0, Game.W, Game.H);
  }
  function roundRect(x: number, y: number, w: number, h: number, r: number): void { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fontFam(): string { return "'Fredoka','Trebuchet MS',sans-serif"; }
  Game.render = render;

  /* ====================  INPUT  ==================== */
  function canvasPos(e: PointerEvent): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    const te = e as unknown as { touches?: Array<{ clientX: number; clientY: number }> };
    const p = (te.touches && te.touches[0]) || e;
    return { x: p.clientX - rect.left, y: p.clientY - rect.top };
  }
  // Golden log: generous hit circle around the live entity.
  function tryGoldenTap(x: number, y: number): boolean {
    const gl = Game.goldenLive as Log | null;
    if (!gl) return false;
    if (Math.hypot(x - gl.x, y - gl.y) > 40) return false;
    // remove the entity
    const idx = Game.logs.indexOf(gl);
    if (idx >= 0) Game.logs.splice(idx, 1);
    Game.goldenLive = null;
    const out = catchGolden(S);
    if (out.kind === 'frenzy') {
      showBanner('🌟 LOG RUSH! ×' + CFG.frenzyMult + ' for ' + CFG.frenzySeconds + 's!');
      floatNum(gl.x, gl.y - 20, 'LOG RUSH!', '#ffd84a', true);
    } else {
      showBanner('🌟 Golden Log! +' + fmt(out.amount));
      floatNum(gl.x, gl.y - 20, '+' + fmt(out.amount), '#ffd84a', true);
      spawnCoinFly(gl.x, gl.y); spawnCoinFly(gl.x + 8, gl.y + 6); spawnCoinFly(gl.x - 8, gl.y + 4);
    }
    confetti(gl.x, gl.y, 16);
    Game.shake = Math.min(1, Game.shake + 0.3);
    if (S.settings.sound) Audio.goldenWin();
    Haptics.surge();
    SDK.happytime();
    return true;
  }
  function tryJamTap(x: number, y: number): boolean {
    if (!S.jam.active) return false;
    const jy = jamScreenY(), jx = riverCenterX(jy);
    if (Math.hypot(x - jx, y - jy) > 52) return false;
    const res = tapJam(S);
    if (res === 'hit') {
      Game.jamShake = 1;
      woodChips(jx, jy, 4);
      if (S.settings.sound) Audio.jamHit();
      Haptics.gnaw();
    } else if (res === 'cleared') {
      clearJamVisual(true);
      const reward = jamReward(S);   // display-only (already granted inside tapJam)
      floatNum(jx, jy - 26, '+' + fmt(reward), '#5fd35a', true);
      showBanner('💪 Jam busted! +' + fmt(reward));
      Game.shake = Math.min(1, Game.shake + 0.4);
      if (S.settings.sound) Audio.jamBreak();
      Haptics.section();
      SDK.happytime();
    }
    return true;
  }
  function onDown(e: PointerEvent): void {
    Audio.init(); Audio.resume();
    onFirstInteraction();
    const { x, y } = canvasPos(e);
    if (tryGoldenTap(x, y) || tryJamTap(x, y)) { e.preventDefault(); return; }
    // gnaw anywhere in the visible scene above the buy sheet. Only preventDefault
    // when we actually start an interaction, so the sheet can still touch-scroll.
    if (y < sheetTopY() - 4) {
      Game.gnawHold = true; Game.gnawStarted = false; Game.gnawTimer = 0;
      hideTapHint();
      ringFx(x, y, 'rgba(255,255,255,0.7)');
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
    Game.chipSquash = 1; Game.shake = Math.min(1, Game.shake + 0.22);
    // drop visual logs
    for (let i = 0; i < res.logs; i++) Game._spawnLog!(false);
    const sx = Game.W * 0.5, sy = bankRect().y + bankRect().h * 0.35;
    floatNum(sx + rand(-18, 18), sy, '+' + fmt(res.gained), '#ffce3a');
    woodChips(sx, bankRect().y + bankRect().h * 0.6, 3);
    splashFx(riverCenterX(riverRect().y + 6), riverRect().y + 6);
    if (S.settings.sound) { Audio.timber(); Audio.earn(Game.combo); }
    Haptics.gnaw();
  }
  function onSurgeTriggered(): void {
    if (S.settings.sound) Audio.surge();
    Haptics.surge();
    showBanner('⚡ SAP SURGE! ×' + surgeMaxMult(S).toFixed(1));
    Game.shake = Math.min(1.2, Game.shake + 0.5);
    SDK.happytime();
  }

  Game._updateGnaw = updateGnaw;
}
