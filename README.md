# Busy Beavers: Logjam River

A polished, self-contained idle / management game ("Busy Beavers: Logjam
River", mascot Chip Timbertail) built for CrazyGames. Tap & hold to gnaw,
bust the logjams, catch the Golden Logs, and watch the whole operation run
itself.

Built as a typed, modular TypeScript project served by [Vite](https://vitejs.dev/).

## Getting started

```bash
npm install      # install Vite + TypeScript
npm run dev      # start the dev server (opens the browser)
npm run build    # type-check then produce a production bundle in dist/
npm run preview  # serve the production build locally
npm run typecheck# type-check only (no emit)
node scripts/sim.mjs   # (after build) headless balance check of the curve
```

## Game design

The core loop is layered so there is always a goal ~30 seconds away:

| Layer | Loop | Hook |
| --- | --- | --- |
| Manual | tap & hold to gnaw, fill the **Sap Surge** meter (×2.5-4 income) | moment-to-moment juice |
| Shop | Crew (Gnawers/Floaters/Millwrights/Haulers) + Boost upgrades | income compounding, "▲ +57%" previews |
| Milestones | Gnawers ×2 at 25/50/100/200; capped crews get a ×2 **mastery** at full staff | "3 more → ×2!" goal loop on every card |
| River events | **Logjams** (tap 4× to break, income halved while active, burst reward) and **Golden Logs** (tap to catch: jackpot or ×5 **Log Rush**) | attention hooks that reward checking in |
| Sections | 7 themed biomes down the river, each ×7-8 output, gates calibrated by simulation | session goals (7 min → 20 min → 45 min → hours) |
| Prestige | **Release the Grand Dam** → Golden Acorns: +5% income each (lifetime, linear) + spendable in the **Acorn Grove** perk shop | meta progression, escalating loop |
| Retention | 7-day daily calendar (acorns on day 7), offline earnings (cap raisable by a perk), quest line, 24 achievements | streaks + comeback rewards |

## Project layout

```
index.html              Vite entry — HUD/modals markup + module script tag
vite.config.ts          Vite config (relative base; dist stays headless-importable)
tsconfig.json           strict TypeScript config (bundler resolution)
scripts/sim.mjs         headless balance check (run after npm run build)
src/
  main.ts               boot wiring + window.__GAME__ test surface
  styles.css            all UI styling (chunky rounded "toy" design system)
  config.ts             CFG / BALANCE — the entire economy curve + tuning notes
  types.ts              shared type definitions
  audio.ts              fully procedural WebAudio (SFX + drone & kalimba music)
  haptics.ts            guarded vibration feedback (respects the haptics setting)
  sdk.ts                CrazyGames SDK — rewarded + midgame ads, user, invite
  loop.ts               main delta-time loop, river events, visibility lifecycle
  ui.ts                 DOM HUD, buy cards, River roadmap, Acorn Grove, modals,
                        quests, daily calendar, offline flow
  data/
    sections.ts         7 river biomes (palette, tree style, ambient weather)
    upgrades.ts         upgrade table + id map
    workers.ts          worker table + id map
    perks.ts            Acorn Grove prestige perks
    quests.ts           sequential quest line (never rewinds across prestiges)
    achievements.ts     collectible achievement table (predicates + rewards)
  util/
    math.ts             clamp / lerp / easeOut / rng / TAU
    format.ts           compact number + time formatting
    env.ts              browser/headless guards + nowMs
  core/
    state.ts            fresh-state factory, event timer seeding, run reset
    save.ts             versioned schema (v4), migration, cloud/local persistence
    economy.ts          pure-ish economy functions + actions (milestones, events,
                        perks, bulk buying)
    achievements.ts     pure achievement evaluation + reward granting
    store.ts            shared live state (S), Game runtime, UI refs
    sim.ts              headless economy timeline simulation
  render/
    world.ts            the living river diorama (layered sky, themed biomes,
                        cartoon mill, expressive beavers, jams & golden logs,
                        particles, input, manual gnaw loop)
```

## Architecture notes

- **Economy is an authoritative analytical model**; the flowing river of logs is
  its visualization. Income = throughput (uncapped Gnawers + Auto-Gnaw, with
  spaced ×2 milestones) × value-multiplier (capped upgrades / crews) × section
  × acorns × surge/boost/frenzy, halved while a logjam is active.
- The economy functions in `core/economy.ts` take game state as an explicit
  parameter and never touch shared module state, so the live game and the
  headless `simulateTimeline` (`core/sim.ts`) run the **same** code path.
- **Section gates are calibrated empirically**: `scripts/sim.mjs` replays a
  fully active greedy player against the real economy code and reports unlock
  times, prestige yields and purchase gaps. The committed gates land at
  ≈ 7 min / 20 min / 45 min / 2.5 h for sections 1-4, with sections 5-6 as
  deliberate prestige-loop walls.
- The acorn prestige bonus is **linear** (+5% each): run earnings span ~6
  orders of magnitude, so an exponential bonus would overflow. Acorns are
  granted only through `grantAcorns()` so the lifetime bonus and the spendable
  balance can never drift apart.
- River events (jams / golden logs) are scheduled on **live-play seconds only**
  and never persist across a reload, so offline math and the sim stay clean.
- `core/store.ts` exports `S` as a **live binding**; `setS()` reassigns it and
  ES-module semantics propagate the change to every importer (render/UI/loop).
- Everything is guarded so the bundle loads headlessly (no DOM / WebAudio /
  CrazyGames SDK). `window.__GAME__` exposes a clean test surface — including
  `simulateTimeline(...)` to validate the balance curve after tuning `CFG`.

## Mobile / CrazyGames features

- **Haptics** — short, sparse vibration on gnaw / surge / buy / events /
  prestige (`src/haptics.ts`), toggleable in Settings, no-op on unsupported
  devices.
- **Bulk buying** — a `×1 / ×10 / Max` selector in the shop. Bulk prices match
  buying one-at-a-time exactly for sane counts and fall back to a closed-form
  geometric sum for huge Max buys; Max can never overshoot your coins.
- **CrazyGames SDK** — rewarded video (boost / double offline), **midgame
  interstitials** at natural breaks (section unlock, prestige) with a 90 s
  frequency cap, **username greeting**, and an **Invite friends** share button.
  All calls are guarded so the game is fully playable off-platform.
- **Cloud saves** — persistence routes through `SDK.storage`: CrazyGames cloud
  data (cross-device for signed-in players) when available, device localStorage
  otherwise. Saves survive a thrown SDK/quota error either way.
- **Responsive layout** — on landscape / tablet / desktop the portrait stage
  becomes a centred, height-filling "device" with a themed backdrop, so the game
  plays identically on every screen.

## Tuning the economy

All balance lives in [`src/config.ts`](src/config.ts) (`CFG`) with a `HOW TO
TUNE` comment block. After changing any value, rebuild and run
`node scripts/sim.mjs` (or `window.__GAME__.simulateTimeline()` in the browser
console) and confirm the progression bands still hold.
