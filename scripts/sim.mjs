/* Headless balance check: loads the built bundle (npm run build first) and
 * prints the progression timeline for an active first session plus longer
 * mixed-play horizons. Run with:  node scripts/sim.mjs */
import { readdirSync } from 'node:fs';

const file = readdirSync('dist/assets').find(f => f.endsWith('.js'));
await import('../dist/assets/' + file);
const G = globalThis.__GAME__;
if (!G) { console.error('bundle did not expose __GAME__'); process.exit(1); }

function show(label, r) {
  console.log(`\n=== ${label} ===`);
  console.log(`first reward ${r.firstReward}s | upgrade ${r.firstUpgrade}s | worker ${r.firstWorker}s | surge ${r.firstSurge}s | section ${r.firstSection}s`);
  console.log(`max purchase gap ${r.maxPurchaseGap}s | final section ${r.finalSection} | cps ${r.finalCps} | coins ${r.finalCoins} | acorns earnable ${r.acornsEarnable}`);
  for (const e of r.timeline) console.log(`  t=${(e.t / 60).toFixed(1).padStart(6)}m  ${e.label}  (coins ${e.coins})`);
}

show('30 min, fully ACTIVE (first session)', G.simulateTimeline({ minutes: 30 }));
show('120 min, active first 20 min then idle', G.simulateTimeline({ minutes: 120, activeSeconds: 1200 }));
show('12 h, active first 30 min then idle (overnight-ish)', G.simulateTimeline({ minutes: 720, activeSeconds: 1800, dt: 0.5 }));
