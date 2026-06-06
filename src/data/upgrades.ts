import type { Upgrade } from '../types';

// Upgrades. kind drives how the level is applied in the economy:
//   'mult'  -> multiplies valuePerLog by val^level
//   'auto'  -> adds val logs/sec per level (the "no-tap trickle")
//   'speed' -> cosmetic: faster current (more juice; tiny effect on first-reward)
//   'route' -> reduces driftwood loss (helps only if you misroute)
export const UPGRADES: Upgrade[] = [
  { id:'teeth',   name:'Sharper Teeth',    icon:'🦷', desc:'+6% income per level',       base:30,   growth:1.14, kind:'mult',  val:1.06, max:25 },
  { id:'biglog',  name:'Bigger Logs',      icon:'🪵', desc:'+8% log value per level',    base:150,  growth:1.16, kind:'mult',  val:1.08, max:20 },
  { id:'autognaw',name:'Auto-Gnaw Stump',  icon:'🪓', desc:'+0.5 logs/sec, no tapping',  base:500,  growth:1.18, kind:'auto',  val:0.5, max:30 },
  { id:'current', name:'Faster Current',   icon:'🌊', desc:'Logs flow faster (juicier)', base:220,  growth:1.18, kind:'speed', val:0.12, max:12 },
  { id:'forks',   name:'Sturdy Forks',     icon:'🔱', desc:'Less driftwood lost',        base:300,  growth:1.17, kind:'route', val:1,   max:10 },
];

export const UPG_BY_ID: Record<string, Upgrade> = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
