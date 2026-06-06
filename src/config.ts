/* ====================================================================== *
 * CFG / BALANCE  — the entire economy curve lives here.
 *
 *    // HOW TO TUNE
 *    - Income is THROUGHPUT-GOVERNED, not click-counted:
 *        passiveCps = workerLogsPerSec * valuePerLog
 *        valuePerLog = base * teeth^lvl * bigLog^lvl * floater^n * millwright^n
 *                           * sectionMult * acorn^acorns * routeEff * surge
 *      There is no number runaway because every multiplier is bought on a
 *      GEOMETRIC cost curve cost(n) = base * growth^n.
 *    - upgradeCostGrowth / workerCostGrowth UP  => steeper walls, more ad-pressure.
 *    - sectionCosts UP                          => wider spacing between tiers.
 *    - Cost growth is set STRICTLY STEEPER than per-tier output growth so tiers
 *      RE-WALL (you must grind within a tier) instead of telescoping.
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
  // NOTE: value multipliers (teeth/biglog/floater/millwright) are deliberately
  // CAPPED. Throughput (Gnawers + Auto-Gnaw) is the only uncapped spend. This
  // keeps income from going super-exponential (throughput * value both growing)
  // and is what lets tiers re-wall instead of cascading to infinity.

  // ---- Surge (active edge; grafted, made safe) ----
  surgeMaxMult: 2.5,         // active play tops out ~2.5x the idle floor
  surgeFillPerGnaw: 0.115,   // ~9 quick gnaws to fill the meter the first time
  surgeDuration: 6.0,        // seconds a triggered Sap Surge lasts
  surgeDecayGap: 1.5,        // meter starts decaying after this gap with no gnaw
  surgeMeterDecay: 0.22,     // meter units lost per second once decaying

  // ---- Expansion / sections (ABSOLUTE coin gates, anchored not relative) ----
  // Cost-jump (~10-12x) > output-jump (~8x) per tier => tiers re-wall.
  sectionCosts:      [0, 21000, 620000, 2.0e7, 7.0e8, 2.6e10, 9.0e11],
  sectionOutputMult: [1, 8,     56,      400,   2800,  20000,  140000],
  // tierCostExp: the CRITICAL anti-telescoping knob. Within-tier costs (upgrades
  // AND workers) are multiplied by sectionMult^tierCostExp, so after a section's
  // global output jump the old upgrades do NOT become trivially cheap — you
  // can't free-compound income, and each tier's grind stays self-similar.
  //   exp = 1.0  -> perfectly self-similar (constant time per tier)
  //   exp < 1.0  -> game gently accelerates across tiers (what we want)
  //   exp too low -> tiers telescope/cascade (the bug we fixed). Keep ~0.95-1.05.
  tierCostExp: 1.0,

  // ---- Prestige (sqrt scaling, multiplicative acorns) ----
  //   acorns = floor(sqrt(totalEarnedThisRun / prestigeScaleDivisor))
  //   With divisor 5e8: ~1 acorn @500M earned, ~3 @5B, ~10 @50B, ~32 @500B.
  //   sqrt keeps acorns growing slowly so prestige feels earned, not spammy.
  //   acornBonus = 1.05^acorns is fine while acorns stay in the tens; sqrt scaling
  //   is what keeps it there. Raise divisor to make prestige rarer/slower.
  prestigeScaleDivisor: 5e8,
  acornBonusPerAcorn: 1.05,      // each Golden Acorn multiplies ALL income (compounds)
  prestigeMinAcorns: 1,          // can't prestige for 0 gain

  // ---- Routing / spillway ----
  routeEffMin: 0.55,         // worst-case income factor if every fork is misrouted
  spillLossPerMisroute: 0.9, // visual driftwood spawn weight per misrouted fork

  // ---- Offline / retention ----
  offlineCapHours: 3,        // accumulated passive income capped at this
  offlineAdMultiplier: 2,    // rewarded-ad doubles the offline grant
  offlineMinSeconds: 30,     // below this, credit silently (no modal)

  // ---- Boost (rewarded ad) ----
  boostMult: 2,              // 2x income while boost active
  boostSeconds: 90,          // boost duration
  boostCooldown: 120,        // seconds before boost can be watched again

  // ---- Daily streak ----
  dailyBaseReward: 0.25,     // fraction of (10 min of income) granted day 1, escalates
  dailyStreakStep: 0.25,

  // ---- Engine ----
  autosaveSeconds: 8,
  maxLogs: 250,              // in-flight VISUAL log cap (also the perf governor)
  maxParticles: 320,
  dtClamp: 0.10,             // max simulated dt per frame (tab-throttle safety)
};
