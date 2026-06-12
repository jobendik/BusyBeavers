import type { Upgrade } from '../types';

// Upgrades. kind drives how the level is applied in the economy:
//   'mult'  -> multiplies valuePerLog by val^level
//   'auto'  -> adds val logs/sec per level (the "no-tap trickle";
//              hits ×2 milestones at CFG.autoMilestones)
//   'speed' -> cosmetic: faster current (more juice; tiny effect on first-reward)
//   'surge' -> raises the Sap Surge max multiplier by val per level
//   'lucky' -> Golden Logs appear more often (gap × CFG.goldLuckyStep per level)
// Growth rates on the value stack are deliberately steep (1.18-1.30): the full
// multiplier package should mature over HOURS of tier-climbing, not minutes —
// that (together with the calibrated section gates) is what stops tiers
// telescoping while still giving every shopping trip a visible payoff.
export const UPGRADES: Upgrade[] = [
  { id:'teeth',   name:'Sharper Teeth',    icon:'🦷', desc:'+6% income per level',          base:30,   growth:1.18, kind:'mult',  val:1.06, max:25 },
  { id:'biglog',  name:'Bigger Logs',      icon:'🪵', desc:'+8% log value per level',       base:150,  growth:1.22, kind:'mult',  val:1.08, max:20 },
  { id:'autognaw',name:'Auto-Gnaw Stump',  icon:'🪓', desc:'+0.5 logs/sec, no tapping',     base:500,  growth:1.18, kind:'auto',  val:0.5,  max:30 },
  { id:'current', name:'Faster Current',   icon:'🌊', desc:'Logs ride a faster river',      base:220,  growth:1.18, kind:'speed', val:0.12, max:12 },
  { id:'kettle',  name:'Sap Kettle',       icon:'🍯', desc:'+0.25 max Surge power',         base:800,  growth:1.30, kind:'surge', val:0.25, max:6 },
  { id:'lucky',   name:'Lucky Charm',      icon:'🍀', desc:'Golden Logs drift by sooner',   base:1500, growth:1.35, kind:'lucky', val:1,    max:8 },
];

export const UPG_BY_ID: Record<string, Upgrade> = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
