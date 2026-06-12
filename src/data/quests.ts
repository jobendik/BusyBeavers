import type { Quest } from '../types';

/* Quests — a sequential teaching line. Each quest introduces or reinforces one
 * system in the order a new player meets them, and the index NEVER rewinds
 * (post-prestige quests are deliberately achievable across runs, so a prestige
 * can't re-grant already-claimed rewards). */
export const QUESTS: Quest[] = [
  { id:'gnaw5',     type:'stat',   key:'trees',        target:5,   title:'Gnaw 5 trees',                    icon:'🦷', reward:{coins:25} },
  { id:'upg1',      type:'upgAny', target:1,           title:'Buy your first upgrade',                      icon:'🛠', reward:{coins:40} },
  { id:'surge1',    type:'stat',   key:'surges',       target:1,   title:'Trigger a Sap Surge',             icon:'⚡', reward:{coins:80} },
  { id:'worker1',   type:'workAny',target:1,           title:'Hire your first crew beaver',                 icon:'🦫', reward:{coins:150} },
  { id:'gold1',     type:'stat',   key:'goldenCaught', target:1,   title:'Catch a Golden Log',              icon:'🌟', reward:{coins:250} },
  { id:'gnawers3',  type:'work',   key:'gnawer',       target:3,   title:'Build a crew of 3 Gnawers',       icon:'👷', reward:{coins:400} },
  { id:'jam1',      type:'stat',   key:'jamsCleared',  target:1,   title:'Break up a logjam',               icon:'🪵', reward:{boost:true} },
  { id:'coins8k',   type:'coins',  target:8000,        title:'Earn 8,000 coins',                            icon:'🪙', reward:{coins:2000} },
  { id:'sec2',      type:'section',target:1,           title:'Open Plank-Press Bend',                       icon:'🗺', reward:{coins:3000} },
  { id:'auto1',     type:'upg',    key:'autognaw',     target:1,   title:'Install an Auto-Gnaw Stump',      icon:'🪓', reward:{coins:5000} },
  { id:'gnawers10', type:'work',   key:'gnawer',       target:10,  title:'10 Gnawers — crew milestone ×2!', icon:'🎖', reward:{coins:8000} },
  { id:'floaters3', type:'work',   key:'floater',      target:3,   title:'Hire 3 Floaters',                 icon:'🛟', reward:{boost:true} },
  { id:'sec3',      type:'section',target:2,           title:'Open Furniture Hollow',                       icon:'🪑', reward:{acorns:1} },
  { id:'kettle1',   type:'upg',    key:'kettle',       target:1,   title:'Brew a Sap Kettle',               icon:'🍯', reward:{coins:50000} },
  { id:'jam10',     type:'stat',   key:'jamsCleared',  target:10,  title:'Break 10 logjams',                icon:'💪', reward:{coins:120000} },
  { id:'prestige1', type:'stat',   key:'prestiges',    target:1,   title:'Release the Grand Dam (prestige)',icon:'🌊', reward:{acorns:2} },
  { id:'perk1',     type:'stat',   key:'perksBought',  target:1,   title:'Plant a perk in the Acorn Grove', icon:'🌰', reward:{boost:true} },
  { id:'sec4',      type:'section',target:3,           title:'Reach Lacquer Falls',                         icon:'✨', reward:{acorns:2} },
  { id:'sec5',      type:'section',target:4,           title:'Open the Trade Wharf',                        icon:'⚓', reward:{acorns:3} },
  { id:'gnawers50', type:'work',   key:'gnawer',       target:50,  title:'Muster 50 Gnawers',               icon:'🏅', reward:{acorns:2} },
  { id:'sec6',      type:'section',target:5,           title:'Reach the Glacier Headworks',                 icon:'❄️', reward:{acorns:5} },
  { id:'sec7',      type:'section',target:6,           title:'Crown the Grand Dam',                         icon:'🏛', reward:{acorns:8} },
];
