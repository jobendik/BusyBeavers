import type { Section } from '../types';

// Sections (tiers). Palette + station theme + fork layout (fractions of scene).
// forks[].x/.y are 0..1 within the river area; ideal is the "correct" rotation.
export const SECTIONS: Section[] = [
  { name:'Headwater Sawmill', station:'Sawmill', product:'planks',
    sky:['#1a3a5c','#2a6f8e'], water:'#2fb6d6', deep:'#1d7fa3', leaf:'#3fa34d', accent:'#ffce3a',
    forks:[{x:0.5,y:0.46}] },
  { name:'Plank-Press Bend', station:'Plank Press', product:'beams',
    sky:['#1d4a3a','#2e8e6f'], water:'#33c2a0', deep:'#1d8a72', leaf:'#5bbf57', accent:'#ffd84a',
    forks:[{x:0.36,y:0.40},{x:0.64,y:0.55}] },
  { name:'Furniture Hollow', station:'Workshop', product:'chairs',
    sky:['#5a3a1a','#a06a2e'], water:'#e0a64e', deep:'#b9802f', leaf:'#c79a3a', accent:'#ffb347',
    forks:[{x:0.32,y:0.36},{x:0.5,y:0.5},{x:0.68,y:0.62}] },
  { name:'Lacquer Falls', station:'Finishing Line', product:'masterwork',
    sky:['#6a2f1a','#c0612e'], water:'#ff8c42', deep:'#c75b22', leaf:'#d4732e', accent:'#ffd27a',
    forks:[{x:0.3,y:0.34},{x:0.5,y:0.46},{x:0.7,y:0.58}] },
  { name:'Trade Wharf', station:'Docks', product:'crates',
    sky:['#143a5c','#2166a0'], water:'#3a9bd6', deep:'#1f6fae', leaf:'#3f7aa3', accent:'#ffce3a',
    forks:[{x:0.3,y:0.34},{x:0.5,y:0.46},{x:0.7,y:0.58}] },
  { name:'Glacier Headworks', station:'Ice Flume', product:'crystals',
    sky:['#2a4a6a','#7fb8d6'], water:'#bfe9f5', deep:'#7fc4dd', leaf:'#a9c4d0', accent:'#eaffff',
    forks:[{x:0.28,y:0.32},{x:0.5,y:0.44},{x:0.72,y:0.56}] },
  { name:'The Grand Dam', station:'Mega Dam', product:'legacy',
    sky:['#3a2a5a','#6a4ca0'], water:'#9a7fe0', deep:'#6a4ca0', leaf:'#8a6fd0', accent:'#ffd84a',
    forks:[{x:0.3,y:0.34},{x:0.5,y:0.46},{x:0.7,y:0.58}] },
];
