/* ====================================================================== *
 * CFG / BALANCE  — the entire economy curve lives here.
 *
 *    // HOW TO TUNE
 *    - Income is THROUGHPUT-GOVERNED, not click-counted:
 *        passiveCps = workerLogsPerSec * valuePerLog * jamFactor
 *        valuePerLog = base * teeth^lvl * bigLog^lvl * floater^n * millwright^n
 *                           * hauler^n * sectionMult * acorn^lifetime * surge
 *                           * boost * frenzy
 *      There is no number runaway because every multiplier is bought on a
 *      GEOMETRIC cost curve cost(n) = base * growth^n.
 *    - Crew milestones (×2 at 10/25/50/...) only apply to THROUGHPUT items
 *      (Gnawers, Auto-Gnaw). Cost growth per 25 units (~×41) still dwarfs the
 *      ×2 output jump, so tiers RE-WALL instead of telescoping.
 *    - upgradeCostGrowth / workerCostGrowth UP  => steeper walls, more ad-pressure.
 *    - sectionCosts UP                          => wider spacing between tiers.
 *    - surgeMaxMult UP   => bigger reward for active play vs idle.
 *    - prestigeScaleDivisor UP => prestige is slower / rarer.
 *    - After changing ANY of these, re-run the headless timing sim
 *      (window.__GAME__.simulateTimeline) and confirm the bands hold.
 * ====================================================================== */
export const CFG = {
  // ---- Manual layer ----
  baseValuePerLog: 1,        // coins a single raw log is worth at tier 0, no mults
  logsPerTreeMin: 1, logsPerTreeMax: 2,   // logs dropped per felled tree
  firstBiteSeconds: 0.40,    // the very first gnaw resolves fast (instant payoff)
  gnawSeconds: 0.42,         // subsequent gnaw time while holding (~2.3 trees/sec)

  // ---- Upgrade family ----
  upgradeCostGrowth: 1.13,   // STRICTLY steeper than per-tier output growth (~6-8x)
                             //   lower = grindier/smoother, higher = steeper walls.
  // (per-upgrade base costs + per-level effects live in the UPGRADES table.)

  // ---- Worker / automation family ----
  workerCostGrowth: 1.16,    // default worker growth (per-worker override in table)
  gnawerLogsPerSec: 1.8,     // each Gnawer adds this to throughput (UNCAPPED grind)
  floaterMultPer: 1.05,      // each Floater multiplies log value (CAPPED, see table)
  millwrightMultPer: 1.05,   // each Millwright multiplies value (CAPPED, see table)
  haulerMultPer: 1.04,       // each Hauler multiplies value (CAPPED, see table)
  // NOTE: value multipliers (teeth/biglog/floater/millwright/hauler) are
  // deliberately CAPPED. Throughput (Gnawers + Auto-Gnaw) is the only uncapped
  // spend. This keeps income from going super-exponential and is what lets
  // tiers re-wall instead of cascading to infinity.

  // ---- Crew milestones (the "3 more to ×2!" goal loop) ----
  // Spaced so the ×2 always costs ~×40-66 in cumulative spend (sub-linear:
  // milestones make shopping fun, they can never outrun the cost curve).
  crewMilestones: [25, 50, 100, 200],   // Gnawer count thresholds, ×2 each
  autoMilestones: [15, 30],             // Auto-Gnaw level thresholds, ×2 each
  masteryMult: 2,            // one-time ×2 value bonus for maxing a capped crew

  // ---- Surge (active edge) ----
  surgeMaxMult: 2.5,         // active play tops out ~2.5x the idle floor (base)
  surgePerKettle: 0.25,      // Sap Kettle upgrade: +0.25 max surge per level
  surgeFillPerGnaw: 0.115,   // ~9 quick gnaws to fill the meter the first time
  surgeDuration: 6.0,        // seconds a triggered Sap Surge lasts (base)
  surgePerStamina: 1.5,      // Long Surge perk: +1.5 s per level
  surgeDecayGap: 1.5,        // meter starts decaying after this gap with no gnaw
  surgeMeterDecay: 0.22,     // meter units lost per second once decaying

  // ---- Logjam events (attention hook: tap to break, income hit while active) ----
  jamMinGap: 75, jamMaxGap: 150,   // seconds between jams (rolled per jam)
  jamDuration: 45,           // auto-clears (no reward) after this if ignored
  jamTaps: 4,                // taps needed to break a jam
  jamPenalty: 0.5,           // passive income factor while a jam is active
  jamRewardSeconds: 45,      // break reward ≈ this many seconds of idle income
  jamSurgeFill: 0.35,        // breaking a jam also charges the surge meter
  jamUnlockPlaySec: 120,     // jams only start once the player is settled in

  // ---- Golden Log events (jackpot hook: catch it before it floats away) ----
  goldMinGap: 90, goldMaxGap: 180, // seconds between golden logs (rolled per log)
  goldUnlockPlaySec: 45,
  goldFrenzyChance: 0.35,    // else an instant coin jackpot
  frenzyMult: 5,             // Log Rush: ×5 ALL income…
  frenzySeconds: 20,         // …for this long
  goldCoinSeconds: 150,      // jackpot ≈ this many seconds of idle income
  goldLuckyStep: 0.92,       // Lucky Charm upgrade: gap ×0.92 per level

  // ---- Expansion / sections (ABSOLUTE coin gates, anchored not relative) ----
  // CALIBRATED EMPIRICALLY (scripts/sim.mjs) against a fully active player:
  //   sec1 ≈ 7 min · sec2 ≈ 20 min · sec3 ≈ 45 min · sec4 ≈ 2.5 h single-run.
  //   sec5/sec6 are deliberate WALLS (~×160/×300 over the ×8 output jump):
  //   they are meant to be crossed with prestige acorn-multiplier loops, not
  //   in one sitting. The huge 1→2 ratio spans the value-stack maturation.
  sectionCosts:      [0, 2.2e5, 6.0e9, 6.0e11, 6.0e13, 1.0e16, 3.0e18],
  sectionOutputMult: [1, 8,     56,     400,    2800,   20000,  140000],
  // tierCostExp: the CRITICAL anti-telescoping knob. Within-tier costs (upgrades
  // AND workers) are multiplied by sectionMult^tierCostExp, so after a section's
  // global output jump the old upgrades do NOT become trivially cheap — you
  // can't free-compound income, and each tier's grind stays self-similar.
  //   exp = 1.0  -> perfectly self-similar (constant time per tier)
  //   exp < 1.0  -> game gently accelerates across tiers (what we want)
  //   exp too low -> tiers telescope/cascade (the bug we fixed). Keep ~0.95-1.05.
  tierCostExp: 1.0,

  // ---- Prestige (sqrt scaling; lifetime acorns multiply, held acorns SPEND) ----
  //   acorns = floor(sqrt(totalEarnedThisRun / prestigeScaleDivisor))
  //   With divisor 7e10: first acorn lands ~25 min of active play (section 2),
  //   ~12 around the section-3 wall, ~170 by the 2 h mark.
  //   The income bonus is LINEAR (+5% of base per lifetime acorn) — earnings
  //   span ~6 orders of magnitude across the river, so an exponential bonus
  //   would overflow; linear stays meaningful early and powerful late without
  //   going non-finite. Keyed off LIFETIME acorns so spending acorns in the
  //   Acorn Grove (perks) never feels like a downgrade.
  prestigeScaleDivisor: 7e10,
  acornBonusPerAcorn: 0.05,      // ALL income × (1 + 0.05 × lifetime acorns)
  prestigeMinAcorns: 1,          // can't prestige for 0 gain

  // ---- Offline / retention ----
  offlineCapHours: 3,        // accumulated passive income capped at this (base)
  offlineCapPerPool: 1,      // Deep Pools perk: +1 h cap per level
  offlineAdMultiplier: 2,    // rewarded-ad doubles the offline grant
  offlineMinSeconds: 30,     // below this, credit silently (no modal)

  // ---- Boost (rewarded ad) ----
  boostMult: 2,              // 2x income while boost active
  boostSeconds: 90,          // boost duration
  boostCooldown: 120,        // seconds before boost can be watched again

  // ---- Daily streak (7-day escalating calendar; day 7 grants acorns) ----
  //   coins reward = dailyIncomeMinutes[day] minutes of idle income (floored).
  dailyIncomeMinutes: [10, 20, 30, 45, 60, 90, 120],
  dailyMinCoins:      [100, 250, 600, 1500, 4000, 10000, 25000],
  dailyBoostDays: [3, 6],    // these days also grant a free 2× boost
  dailyAcornDay7: 3,         // day 7 (and every 7th after) grants acorns

  // ---- Engine ----
  autosaveSeconds: 8,
  maxLogs: 250,              // in-flight VISUAL log cap (also the perf governor)
  maxParticles: 320,
  dtClamp: 0.10,             // max simulated dt per frame (tab-throttle safety)
};
