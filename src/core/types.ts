export type Dir = 'up' | 'down' | 'left' | 'right';
export type ModeId = 'campaign' | 'marathon' | 'chaos' | 'zen' | 'daily' | 'hunt';
/** Грани кубика. none — только для старых сохранений, в v2 пустых граней нет. */
export type Face = 'meteor' | 'quake' | 'reverse' | 'slow' | 'xray' | 'shield' | 'fog' | 'mole' | 'none' | OceanEvent;
/** События эпохи «Первичный океан» (16.5). */
export type OceanEvent = 'bubble' | 'fry' | 'pilot' | 'eel' | 'puff' | 'tentacle';
/** Порядок знакомства с событиями океана: уровень 1-k вводит k-е событие (16.4). */
export const OCEAN_EVENTS: OceanEvent[] = ['bubble', 'fry', 'eel', 'pilot', 'puff', 'tentacle'];
/** Редкие события, выпадающие вместо кубика. */
export type Rare = 'star' | 'eclipse' | 'liars';
export type EventKind = Face | Rare;
export type DeathCause = 'mine' | 'wall' | 'self' | 'meteor' | 'eel' | 'spikes' | 'tentacle';
export type GameState = 'ready' | 'playing' | 'paused' | 'levelComplete' | 'gameOver';
export type OpenBy = 'head' | 'cascade' | 'defuse' | 'event';
export type Terrain = 'floor' | 'wall' | 'ice' | 'fog' | 'portal';

export interface Pt {
  x: number;
  y: number;
}

export const DX: Record<Dir, number> = { up: 0, down: 0, left: -1, right: 1 };
export const DY: Record<Dir, number> = { up: -1, down: 1, left: 0, right: 0 };
export const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
export const DIRS: Dir[] = ['up', 'right', 'down', 'left'];

/** События с 2-секундным предупреждением перед применением. */
export const DEBUFFS: EventKind[] = ['meteor', 'quake', 'fog', 'mole', 'reverse'];

export type GoalType = 'clear' | 'defuse' | 'exit' | 'survive' | 'waypoints';
export interface Goal {
  type: GoalType;
  /** defuse — сколько мин, survive — сколько секунд. */
  count?: number;
}

/** Запись лога ввода: d — нажатие, s — шаг трейла (очередь заменяется), b — старт без нажатия, n — следующий уровень. */
export interface InputEntry {
  t: number;
  k: 'd' | 's' | 'b' | 'n';
  d?: Dir;
}

export interface Enemy {
  id: number;
  kind: 'bug' | 'miner';
  i: number;
  /** Клетка до последнего шага — для интерполяции. */
  prev: number;
}

/** События за тик — по ним render и audio запускают эффекты. */
export type GameEvent =
  | { type: 'cellOpened'; i: number; by: OpenBy; dist: number }
  | { type: 'cellClosed'; i: number }
  | { type: 'numberChanged'; i: number }
  | { type: 'areaDefused'; cells: number[]; mines: number[]; points: number }
  | { type: 'mineExploded'; i: number }
  | { type: 'shieldUsed'; i: number }
  | { type: 'grow' }
  | { type: 'shrink'; n: number }
  | { type: 'melt' }
  | { type: 'hungry' }
  | { type: 'combo'; mult: number }
  | { type: 'comboLost' }
  | { type: 'mercy'; i: number }
  | { type: 'death'; cause: DeathCause; i: number }
  | { type: 'levelComplete' }
  | { type: 'fieldCleared'; field: number }
  | { type: 'diceRoll'; rare: boolean }
  | { type: 'diceFace'; face: EventKind }
  | { type: 'meteorTargets'; targets: number[] }
  | { type: 'meteorStrike'; targets: number[]; lost: number }
  | { type: 'quake'; ok: boolean }
  | { type: 'mole'; ok: boolean; from?: number; to?: number }
  | { type: 'xray' }
  | { type: 'fog' }
  | { type: 'reversed' }
  | { type: 'fruitSpawn'; i: number }
  | { type: 'fruitEaten'; i: number }
  | { type: 'fruitGone'; i: number }
  | { type: 'slowEnd' }
  | { type: 'starTarget'; center: number }
  | { type: 'starStrike'; center: number; cells: number[]; mines: number }
  | { type: 'eclipse' }
  | { type: 'eclipseEnd' }
  | { type: 'liars'; cells: number[] }
  | { type: 'liarsEnd' }
  | { type: 'shieldGained'; bonus: boolean }
  | { type: 'flagsCleared' }
  | { type: 'score'; amount: number }
  | { type: 'waypoint'; i: number; left: number }
  | { type: 'exitReached' }
  | { type: 'bugSpawn'; id: number; i: number }
  | { type: 'bugBite'; id: number; i: number; lost: number }
  | { type: 'enemyKilled'; id: number; kind: 'bug' | 'miner'; i: number; by: 'head' | 'meteor' | 'area' | 'star' }
  | { type: 'minerSpawn'; id: number; i: number }
  | { type: 'minerCarry'; from: number; to: number }
  | { type: 'start' }
  // Океан (16.5).
  | { type: 'eventIntro'; face: EventKind }
  | { type: 'bubbleGained'; refresh: boolean }
  | { type: 'bubblePop'; i: number }
  | { type: 'fryWarn' }
  | { type: 'fryOut'; n: number }
  | { type: 'fryPop'; i: number }
  | { type: 'pilotPath'; cells: number[] }
  | { type: 'eelWarn'; cells: number[] }
  | { type: 'eelStrike'; cells: number[]; mines: number[]; lost: number }
  | { type: 'puffWarn'; mines: number[] }
  | { type: 'puffUp'; mines: number[]; lost: number }
  | { type: 'puffDown'; mines: number[] }
  | { type: 'tentacleWarn'; cells: number[] }
  | { type: 'tentacleStrike'; cells: number[]; lost: number }
  | { type: 'tentacleGone' }
  | { type: 'tailCut'; at: number; lost: number }
  // Обучение: отскок вместо смерти.
  | { type: 'bump'; i: number; cause: DeathCause }
  | { type: 'plankton'; i: number; left: number }
  // Прототипы ядра.
  | { type: 'press'; i: number; cause: 'sand' | 'wall' | 'self' }
  | { type: 'sense'; i: number };
