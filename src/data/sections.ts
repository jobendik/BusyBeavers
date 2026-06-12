import type { Section } from '../types';

/* Sections (tiers). Each is a distinct biome along the river: its own palette,
 * tree style, ambient particles and station. Costs / output multipliers live in
 * CFG so the whole curve can be tuned in one place. */
export const SECTIONS: Section[] = [
  {
    name: 'Headwater Sawmill', station: 'Sawmill', product: 'planks', icon: '🪚',
    sky: ['#1c3f63', '#2a6f8e', '#54a8b8'], hill: '#1d4f66',
    water: '#2fb6d6', deep: '#1d7fa3', shore: '#7ccfe2',
    leaf: '#3fa34d', leafDark: '#2a7a3a', ground: '#4f8f4a', accent: '#ffce3a',
    treeStyle: 'round', ambient: 'leaf',
    tagline: 'Where every great river begins.',
  },
  {
    name: 'Plank-Press Bend', station: 'Plank Press', product: 'beams', icon: '🏗',
    sky: ['#16453a', '#2e8e6f', '#5cc49a'], hill: '#1f5c4a',
    water: '#33c2a0', deep: '#1d8a72', shore: '#8fe6c8',
    leaf: '#5bbf57', leafDark: '#3a8f42', ground: '#57a050', accent: '#ffd84a',
    treeStyle: 'pine', ambient: 'leaf',
    tagline: 'Deep evergreen country. The crew gets serious.',
  },
  {
    name: 'Furniture Hollow', station: 'Workshop', product: 'chairs', icon: '🪑',
    sky: ['#4a3017', '#a06a2e', '#d8a050'], hill: '#6e4a1e',
    water: '#e0a64e', deep: '#b9802f', shore: '#f5cf8e',
    leaf: '#c79a3a', leafDark: '#96701f', ground: '#a8842f', accent: '#ffb347',
    treeStyle: 'birch', ambient: 'leaf',
    tagline: 'Golden birchwood, carved into comfort.',
  },
  {
    name: 'Lacquer Falls', station: 'Finishing Line', product: 'masterwork', icon: '✨',
    sky: ['#511f12', '#c0612e', '#f08a4a'], hill: '#7a3518',
    water: '#ff8c42', deep: '#c75b22', shore: '#ffc08a',
    leaf: '#d4732e', leafDark: '#a04f18', ground: '#b8642a', accent: '#ffd27a',
    treeStyle: 'autumn', ambient: 'firefly',
    tagline: 'Sunset water. Fireflies. Masterwork finish.',
  },
  {
    name: 'Trade Wharf', station: 'Docks', product: 'crates', icon: '⚓',
    sky: ['#102f4d', '#2166a0', '#4d9fd6'], hill: '#1c4a70',
    water: '#3a9bd6', deep: '#1f6fae', shore: '#8ecbf0',
    leaf: '#3f7aa3', leafDark: '#2a5a7e', ground: '#54759c', accent: '#ffce3a',
    treeStyle: 'dock', ambient: 'spark',
    tagline: 'Big harbour. Bigger contracts.',
  },
  {
    name: 'Glacier Headworks', station: 'Ice Flume', product: 'crystals', icon: '❄️',
    sky: ['#27425e', '#5d8fb5', '#aee0f2'], hill: '#46708e',
    water: '#bfe9f5', deep: '#7fc4dd', shore: '#eafcff',
    leaf: '#a9c4d0', leafDark: '#7e9cab', ground: '#9fc0cf', accent: '#eaffff',
    treeStyle: 'ice', ambient: 'snow',
    tagline: 'Frozen water, crystal cargo.',
  },
  {
    name: 'The Grand Dam', station: 'Mega Dam', product: 'legacy', icon: '🏛',
    sky: ['#241640', '#6a4ca0', '#a98ae0'], hill: '#43306e',
    water: '#9a7fe0', deep: '#6a4ca0', shore: '#cdbcf2',
    leaf: '#8a6fd0', leafDark: '#5f4a9e', ground: '#7a64b8', accent: '#ffd84a',
    treeStyle: 'mystic', ambient: 'firefly',
    tagline: 'The end of the river. The start of a legend.',
  },
];
