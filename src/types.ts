/* ====================================================================== *
 * Shared type definitions for Busy Beavers: Logjam River.
 * ====================================================================== */

/** How an upgrade's level is applied in the economy. */
export type UpgradeKind = 'mult' | 'auto' | 'speed' | 'surge' | 'lucky';

export interface Upgrade {
  id: string;
  name: string;
  icon: string;
  desc: string;
  base: number;
  growth: number;
  kind: UpgradeKind;
  val: number;
  max: number;
}

export interface Worker {
  id: string;
  name: string;
  icon: string;
  base: number;
  growth: number;
  max: number;
  desc: string;
}

/** Permanent prestige perk bought with Golden Acorns in the Acorn Grove. */
export interface Perk {
  id: string;
  name: string;
  icon: string;
  desc: string;
  /** Acorn cost of level n (0-based): baseCost + n * costStep. */
  baseCost: number;
  costStep: number;
  max: number;
}

/** Visual decoration theme for a river section. */
export type TreeStyle = 'round' | 'pine' | 'birch' | 'autumn' | 'dock' | 'ice' | 'mystic';
export type AmbientKind = 'leaf' | 'petal' | 'snow' | 'firefly' | 'spark' | 'none';

export interface Section {
  name: string;
  station: string;
  product: string;
  icon: string;
  sky: [string, string, string];
  hill: string;
  water: string;
  deep: string;
  shore: string;
  leaf: string;
  leafDark: string;
  ground: string;
  accent: string;
  treeStyle: TreeStyle;
  ambient: AmbientKind;
  tagline: string;
}

export type QuestType =
  | 'stat'
  | 'coins'
  | 'section'
  | 'upgAny'
  | 'workAny'
  | 'work'
  | 'upg';

export interface QuestReward {
  coins?: number;
  acorns?: number;
  boost?: boolean;
}

export interface Quest {
  id: string;
  type: QuestType;
  key?: string;
  target: number;
  title: string;
  icon: string;
  reward: QuestReward;
}

export interface Surge {
  meter: number;
  mult: number;
  timeLeft: number;
  lastGnaw: number;
}

/** A live logjam blocking the river (attention-hook event). Transient: never
 *  persists across a reload (migration always resets it). */
export interface Jam {
  active: boolean;
  timeLeft: number;
  tapsLeft: number;
}

/** Countdown timers (seconds of live play) until the next river events. */
export interface EventTimers {
  jamIn: number;
  goldIn: number;
}

export interface Daily {
  streak: number;
  lastDay: number;
}

export interface Stats {
  trees: number;
  surges: number;
  upgradesBought: number;
  workersHired: number;
  prestiges: number;
  lifetimeAcorns: number;
  jamsCleared: number;
  goldenCaught: number;
  perksBought: number;
}

export interface Settings {
  sound: boolean;
  music: boolean;
  motion: boolean;
  haptics: boolean;
}

export interface AchievementReward {
  coins?: number;
  acorns?: number;
}

export interface Achievement {
  id: string;
  name: string;
  icon: string;
  desc: string;
  /** Unlock predicate, evaluated against live state. */
  cond: (S: GameState) => boolean;
  reward?: AchievementReward;
}

/** Shop bulk-buy multiplier. */
export type BuyMode = 1 | 10 | 'max';

export interface GameState {
  version: number;
  coins: number;
  totalEarnedRun: number;
  totalEarnedAll: number;
  /** Held (spendable) Golden Acorns. The income bonus uses stats.lifetimeAcorns. */
  acorns: number;
  upgrades: Record<string, number>;
  workers: Record<string, number>;
  perks: Record<string, number>;
  achievements: Record<string, boolean>;
  section: number;
  surge: Surge;
  frenzyTimeLeft: number;
  jam: Jam;
  events: EventTimers;
  boostTimeLeft: number;
  boostCooldownLeft: number;
  firstWorkerHired: boolean;
  questIndex: number;
  daily: Daily;
  stats: Stats;
  settings: Settings;
  playSeconds: number;
  lastSeen: number;
  bornAt: number;
}

/* ---- Live world / render scratch structures ---- */

export interface Log {
  y: number;
  x: number;
  wob: number;
  ridden: boolean;
  golden: boolean;
  swell: number;
  manual: boolean;
  age: number;
  dead?: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  col: string;
  size: number;
  g: number;
  kind?: 'dot' | 'leaf' | 'snow' | 'firefly' | 'smoke' | 'ring' | 'spark';
  rot?: number;
  vr?: number;
}

export type BeaverRole = 'gnawer' | 'floater' | 'millwright' | 'hauler';

export interface Beaver {
  role: BeaverRole;
  x: number;
  y: number;
  phase: number;
  tx: number;
  ty: number;
  state: string;
  timer: number;
  hop: number;
  dir: number;
}

export interface CoinFly {
  x: number;
  y: number;
  t: number;
  sx: number;
  sy: number;
}

export interface FloatNum {
  x: number;
  y: number;
  txt: string;
  col: string;
  t: number;
  big?: boolean;
}

export interface SceneApi {
  bankRect: () => { x: number; y: number; w: number; h: number };
  riverRect: () => { x: number; y: number; w: number; h: number };
  stationY: () => number;
  riverCenterX: (y: number) => number;
}

export interface FxApi {
  burst: (x: number, y: number, sec: number, n: number) => void;
  splashFx: (x: number, y: number) => void;
  floatNum: (x: number, y: number, txt: string, col?: string, big?: boolean) => void;
  spawnCoinFly: (x: number, y: number) => void;
  confetti: (x: number, y: number, n: number) => void;
}

export interface UpdatersApi {
  updateLogs: (dt: number) => void;
  updateParticles: (dt: number) => void;
  updateCoinFlies: (dt: number) => void;
  updateFloatNums: (dt: number) => void;
  updateBeavers: (dt: number) => void;
  updateSpawner: (dt: number) => void;
  syncBeavers: () => void;
}

/** Hooks the world layer exposes for event spawning (jam / golden log). */
export interface WorldEventsApi {
  spawnJam: () => void;
  clearJamVisual: (broken: boolean) => void;
  spawnGoldenLog: () => void;
}

/**
 * The shared, mutable runtime container for the live game. Known structural
 * fields are typed; the many transient render-scratch fields (squash timers,
 * cached gradients, accumulators) flow through the index signature.
 */
export interface GameRuntime {
  logs: Log[];
  particles: Particle[];
  floaters: unknown[];
  coinFlies: CoinFly[];
  beavers: Beaver[];
  floatNums: FloatNum[];
  shake: number;
  cam: { y: number; targetY: number; trans: number };
  spawnAcc: number;
  gnawHold: boolean;
  gnawTimer: number;
  gnawStarted: boolean;
  combo: number;
  comboTimer: number;
  dispCoins: number;
  dispRate: number;
  tutorialDone: boolean;
  W: number;
  H: number;
  dpr: number;
  canvas?: HTMLCanvasElement;
  ctx?: CanvasRenderingContext2D;
  sheetH?: number;
  time?: number;
  render?: (dt: number) => void;
  _spawnLog?: (golden: boolean) => void;
  _updaters?: UpdatersApi;
  _scene?: SceneApi;
  _fx?: FxApi;
  _events?: WorldEventsApi;
  _updateGnaw?: (dt: number) => void;
  _measureSheet?: () => void;
  // Transient render-scratch fields (gradients, squash/bounce timers, accs).
  // Explicitly `any`: these are dynamic scratch values used in hot render math.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

export interface UIRefs {
  coinAmt?: HTMLElement | null;
  coinBox?: HTMLElement | null;
  coinRate?: HTMLElement | null;
  acornAmt?: HTMLElement | null;
  surgeFill?: HTMLElement | null;
  surgeWrap?: HTMLElement | null;
  surgeLbl?: HTMLElement | null;
  jamChip?: HTMLElement | null;
  secName?: HTMLElement | null;
  secFill?: HTMLElement | null;
  secPct?: HTMLElement | null;
  cards?: HTMLElement | null;
  questBar?: HTMLElement | null;
  boostBtn?: HTMLElement | null;
  boostPip?: HTMLElement | null;
  tab?: string;
  buyMode?: BuyMode;
  _cardEls?: Record<string, CardElement>;
  _cardKey?: string;
}

/** A buy-card option descriptor. */
export interface CardOption {
  key: string;
  icon: string;
  name: string;
  desc: string;
  lvl?: number;
  maxed?: boolean;
  big?: boolean;
  /** Display-only roadmap teaser (future section); not purchasable. */
  locked?: boolean;
  /** For buyable cards, the family + id so the shop can apply the buy multiplier. */
  kind?: 'u' | 'w';
  id?: string;
  getCost: () => number;
  onClick: () => void;
  costTxt?: string;
  costTxtOverride?: string;
  sub?: string;
}

export interface CardElement extends HTMLDivElement {
  _o?: CardOption;
  _refresh?: () => void;
}
