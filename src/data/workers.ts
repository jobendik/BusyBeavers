import type { Worker } from '../types';

// Workers (automation). Each has a distinct, visible behaviour loop.
export const WORKERS: Worker[] = [
  { id:'gnawer',     name:'Gnawer',     icon:'🦫', base:150,  growth:1.16, max:Infinity, desc:'Auto-fells trees: +1.8 logs/sec' },
  { id:'floater',    name:'Floater',    icon:'🏄', base:600,  growth:1.18, max:30,       desc:'Surfs logs to the mill: +5% value' },
  { id:'millwright', name:'Millwright', icon:'⚙',  base:3000, growth:1.20, max:25,       desc:'Cranks the mill: +5% value' },
];

export const WORKER_BY_ID: Record<string, Worker> = Object.fromEntries(WORKERS.map(w => [w.id, w]));
