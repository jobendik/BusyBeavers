# Busy Beavers: Logjam River

A self-contained idle / management game ("Busy Beavers: Logjam River", mascot
Chip Timbertail) built for CrazyGames. Tap & hold to gnaw, route the river,
and watch the whole operation run itself.

Originally a single `BusyBeavers.html` file, now refactored into a typed,
modular TypeScript project served by [Vite](https://vitejs.dev/).

## Getting started

```bash
npm install      # install Vite + TypeScript
npm run dev      # start the dev server (opens the browser)
npm run build    # type-check then produce a production bundle in dist/
npm run preview  # serve the production build locally
npm run typecheck# type-check only (no emit)
```

## Project layout

```
index.html              Vite entry — HUD/modals markup + module script tag
vite.config.ts          Vite config (relative base for arbitrary hosting)
tsconfig.json           strict TypeScript config (bundler resolution)
src/
  main.ts               boot wiring + window.__GAME__ test surface
  styles.css            all UI styling (extracted verbatim)
  config.ts             CFG / BALANCE — the entire economy curve + tuning notes
  types.ts              shared type definitions
  audio.ts              fully procedural, guarded WebAudio
  haptics.ts            guarded vibration feedback (respects the haptics setting)
  sdk.ts                CrazyGames SDK — rewarded + midgame ads, user, invite
  loop.ts               main delta-time loop, milestones, visibility lifecycle
  ui.ts                 DOM HUD, buy cards, modals, quests, daily, offline flow
  data/
    sections.ts         river tiers (palette + station + fork layout)
    upgrades.ts         upgrade table + id map
    workers.ts          worker table + id map
    quests.ts           sequential quest list
    achievements.ts     collectible achievement table (predicates + rewards)
  util/
    math.ts             clamp / lerp / easeOut / rng / TAU
    format.ts           compact number + time formatting
    env.ts              browser/headless guards + nowMs
  core/
    state.ts            fresh-state factory, fork layout, run reset
    save.ts             versioned schema, migration, cloud/local persistence
    economy.ts          pure-ish economy functions + actions (incl. bulk buying)
    achievements.ts     pure achievement evaluation + reward granting
    store.ts            shared live state (S), Game runtime, UI refs
    sim.ts              headless economy timeline simulation
  render/
    world.ts            the living river diorama (canvas, scene, particles,
                        input, manual gnaw loop)
```

## Architecture notes

- **Economy is an authoritative analytical model**; the flowing river of logs is
  its visualization. Income = throughput (uncapped Gnawers + Auto-Gnaw) ×
  value-multiplier (capped upgrades / floaters / millwrights). The caps plus
  `CFG.tierCostExp = 1.0` are what stop tiers cascading to Infinity.
- The economy functions in `core/economy.ts` take game state as an explicit
  parameter and never touch shared module state, so the live game and the
  headless `simulateTimeline` (`core/sim.ts`) run the **same** code path.
- `core/store.ts` exports `S` as a **live binding**; `setS()` reassigns it and
  ES-module semantics propagate the change to every importer (render/UI/loop).
- Everything is guarded so the bundle loads headlessly (no DOM / WebAudio /
  CrazyGames SDK). `window.__GAME__` exposes a clean test surface — including
  `simulateTimeline(...)` to validate the balance curve after tuning `CFG`.

## Mobile / CrazyGames features

- **Haptics** — short, sparse vibration on gnaw / surge / buy / milestone /
  section / prestige (`src/haptics.ts`), toggleable in Settings, no-op on
  unsupported devices.
- **Bulk buying** — a `×1 / ×10 / Max` selector in the shop. Bulk prices match
  buying one-at-a-time exactly for sane counts and fall back to a closed-form
  geometric sum for huge Max buys; Max can never overshoot your coins.
- **CrazyGames SDK** — rewarded video (boost / double offline), **midgame
  interstitials** at natural breaks (section unlock, prestige) with a 90 s
  frequency cap, **username greeting**, and an **Invite friends** share button.
  All calls are guarded so the game is fully playable off-platform.
- **Surge feedback** — a warm screen vignette swells with the active surge
  multiplier; reduced-motion is respected for particle counts.
- **Achievements** — 18 collectibles spanning every system (`src/data/
  achievements.ts`), with a trophy button, a 2-column modal, unlock toasts, and
  small Golden-Acorn rewards on milestones. Pre-existing progress is granted
  silently on load so returning players aren't flooded with toasts.
- **Shop previews** — every buyable card shows the live income impact of the
  selected ×N purchase (e.g. "▲ +116%"), a green confirm-pulse on buy, and the
  Expand tab lists upcoming sections as locked roadmap teasers.
- **Cloud saves** — persistence routes through `SDK.storage`: CrazyGames cloud
  data (cross-device for signed-in players) when available, device localStorage
  otherwise. Saves survive a thrown SDK/quota error either way.
- **Responsive layout** — on landscape / tablet / desktop the portrait stage
  becomes a centred, height-filling "device" with a themed backdrop, so the game
  plays identically on every screen.

## Tuning the economy

All balance lives in [`src/config.ts`](src/config.ts) (`CFG`) with a `HOW TO
TUNE` comment block. After changing any value, re-run the timeline simulation
(`window.__GAME__.simulateTimeline()` in the browser console) and confirm the
progression bands still hold.
