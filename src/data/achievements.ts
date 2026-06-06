import type { Achievement, GameState } from '../types';

const totalWorkers = (S: GameState): number => {
  let n = 0; for (const k in S.workers) n += S.workers[k] || 0; return n;
};

// A collectible spread across every system so there's always a next one in
// reach. Most are bragging rights; a few milestone unlocks grant Golden Acorns
// (deliberately small so the tuned economy curve is undisturbed).
export const ACHIEVEMENTS: Achievement[] = [
  { id:'first_bite',  name:'First Bite',       icon:'🦷', desc:'Gnaw your first tree',            cond: S => (S.stats.trees || 0) >= 1 },
  { id:'woodcutter',  name:'Woodcutter',       icon:'🪓', desc:'Gnaw 100 trees',                  cond: S => (S.stats.trees || 0) >= 100 },
  { id:'lumberjack',  name:'Lumberjack',       icon:'🌲', desc:'Gnaw 1,000 trees',                cond: S => (S.stats.trees || 0) >= 1000, reward:{ acorns:1 } },
  { id:'first_surge', name:'Sap Tapper',       icon:'⚡', desc:'Trigger your first Sap Surge',    cond: S => (S.stats.surges || 0) >= 1 },
  { id:'surge_pro',   name:'Surge Surfer',     icon:'🌊', desc:'Trigger 50 Sap Surges',           cond: S => (S.stats.surges || 0) >= 50, reward:{ acorns:1 } },
  { id:'first_hire',  name:'Foreman',          icon:'🦫', desc:'Hire your first crew member',     cond: S => (S.stats.workersHired || 0) >= 1 },
  { id:'full_crew',   name:'Full Crew',        icon:'👷', desc:'Have 25 crew working at once',    cond: S => totalWorkers(S) >= 25 },
  { id:'tinkerer',    name:'Tinkerer',         icon:'🛠', desc:'Buy 25 upgrades',                  cond: S => (S.stats.upgradesBought || 0) >= 25 },
  { id:'engineer',    name:'Master Engineer',  icon:'⚙️', desc:'Buy 100 upgrades',                 cond: S => (S.stats.upgradesBought || 0) >= 100, reward:{ acorns:1 } },
  { id:'expand_2',    name:'Downstream',       icon:'🗺', desc:'Open a second river section',     cond: S => S.section >= 1 },
  { id:'glacier',     name:'Ice Breaker',      icon:'🧊', desc:'Reach the Glacier Headworks',     cond: S => S.section >= 5, reward:{ acorns:2 } },
  { id:'grand_dam',   name:'Grand Architect',  icon:'🏛', desc:'Reach the Grand Dam',             cond: S => S.section >= 6, reward:{ acorns:3 } },
  { id:'first_pres',  name:'New Beginnings',   icon:'🌱', desc:'Release the dam (prestige once)', cond: S => (S.stats.prestiges || 0) >= 1 },
  { id:'pres_10',     name:'Cycle of Seasons', icon:'🍂', desc:'Prestige 10 times',               cond: S => (S.stats.prestiges || 0) >= 10, reward:{ acorns:3 } },
  { id:'acorn_hoard', name:'Acorn Hoarder',    icon:'🌰', desc:'Earn 10 lifetime Golden Acorns',  cond: S => (S.stats.lifetimeAcorns || 0) >= 10 },
  { id:'rich_m',      name:'Millionaire',      icon:'💰', desc:'Earn 1,000,000 coins total',      cond: S => (S.totalEarnedAll || 0) >= 1e6 },
  { id:'rich_b',      name:'Timber Tycoon',    icon:'👑', desc:'Earn 1 billion coins total',      cond: S => (S.totalEarnedAll || 0) >= 1e9, reward:{ acorns:2 } },
  { id:'router',      name:'River Router',     icon:'🔱', desc:'Max out Sturdy Forks',            cond: S => (S.upgrades.forks || 0) >= 10 },
];
