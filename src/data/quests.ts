import type { Quest } from '../types';

// Quests — sequential; the panel shows the next few. type drives the predicate.
export const QUESTS: Quest[] = [
  { id:'gnaw5',    type:'stat',   key:'trees',     target:5,    title:'Gnaw 5 trees',                    reward:{coins:15} },
  { id:'upg1',     type:'upgAny', target:1,        title:'Buy your first upgrade',                       reward:{coins:30} },
  { id:'surge1',   type:'stat',   key:'surges',    target:1,    title:'Trigger a Sap Surge',              reward:{coins:60} },
  { id:'worker1',  type:'workAny',target:1,        title:'Hire your first Lumber-Beaver',                reward:{coins:120} },
  { id:'coins5k',  type:'coins',  target:5500,     title:'Save up to expand downstream',                 reward:{boost:true} },
  { id:'sec2',     type:'section',target:1,        title:'Open Plank-Press Bend',                        reward:{coins:2000} },
  { id:'gnawers3', type:'work',   key:'gnawer',    target:3,    title:'Build a crew of 3 Gnawers',        reward:{coins:6000} },
  { id:'auto1',    type:'upg',    key:'autognaw',  target:1,    title:'Install an Auto-Gnaw Stump',       reward:{coins:8000} },
  { id:'sec3',     type:'section',target:2,        title:'Open Furniture Hollow',                        reward:{acorns:1} },
  { id:'floaters3',type:'work',   key:'floater',   target:3,    title:'Hire 3 Floaters',                  reward:{boost:true} },
  { id:'sec4',     type:'section',target:3,        title:'Reach Lacquer Falls',                          reward:{acorns:2} },
  { id:'prestige1',type:'stat',   key:'prestiges', target:1,    title:'Release the Grand Dam (prestige)', reward:{acorns:2} },
  { id:'sec5',     type:'section',target:4,        title:'Open the Trade Wharf',                         reward:{acorns:3} },
  { id:'sec6',     type:'section',target:5,        title:'Reach the Glacier Headworks',                  reward:{acorns:5} },
];
