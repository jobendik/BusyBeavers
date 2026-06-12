import type { Perk } from '../types';

/* The Acorn Grove — permanent prestige perks bought with held Golden Acorns.
 * The passive acorn income bonus is keyed off LIFETIME acorns, so spending
 * here never reduces income: perks are pure upside, which makes prestige a
 * fun shopping trip instead of a maths exam.
 * Cost of level n (0-based) = baseCost + n * costStep (arithmetic, so a full
 * perk line is a satisfying long-term sink without feeling unreachable). */
export const PERKS: Perk[] = [
  { id:'jaws',    name:'Mighty Jaws',    icon:'🦷', desc:'Start every run with +3 Sharper Teeth', baseCost:1, costStep:1, max:5 },
  { id:'kits',    name:'Kit Crew',       icon:'🦫', desc:'Start every run with +1 Gnawer',        baseCost:2, costStep:2, max:5 },
  { id:'stamina', name:'Long Surge',     icon:'⚡', desc:'Sap Surges last +1.5s',                 baseCost:1, costStep:1, max:5 },
  { id:'fortune', name:'Golden Fortune', icon:'🍀', desc:'Golden Log & jam rewards +50%',         baseCost:2, costStep:2, max:5 },
  { id:'pools',   name:'Deep Pools',     icon:'🌊', desc:'Offline earnings cap +1 hour',          baseCost:2, costStep:1, max:5 },
];

export const PERK_BY_ID: Record<string, Perk> = Object.fromEntries(PERKS.map(p => [p.id, p]));
