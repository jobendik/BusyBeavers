import type { Worker } from '../types';

// Workers (automation). Each has a distinct, visible behaviour loop in the
// diorama. Gnawers are the UNCAPPED throughput grind and hit ×2 crew
// milestones (CFG.crewMilestones); the capped value crews earn a one-time
// "mastery" ×2 value bonus when fully staffed.
export const WORKERS: Worker[] = [
  { id:'gnawer',     name:'Gnawer',     icon:'🦫', base:150,   growth:1.16, max:Infinity, desc:'Fells trees: +1.8 logs/sec' },
  { id:'floater',    name:'Floater',    icon:'🛟', base:600,   growth:1.24, max:30,       desc:'Rides logs to the mill: +5% value' },
  { id:'millwright', name:'Millwright', icon:'⚙️', base:3000,  growth:1.28, max:25,       desc:'Cranks the mill wheel: +5% value' },
  { id:'hauler',     name:'Hauler',     icon:'🛷', base:15000, growth:1.32, max:20,       desc:'Sleds cargo on the bank: +4% value' },
];

export const WORKER_BY_ID: Record<string, Worker> = Object.fromEntries(WORKERS.map(w => [w.id, w]));
