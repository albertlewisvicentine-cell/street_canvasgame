export type GameScreen =
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'SHOP_BILLBOARD'
  | 'SKATE_DUEL';

export type KittenId = 'ginger' | 'tuxedo' | 'calico';

export interface KittenSkin {
  id: KittenId;
  name: string;
  tagline: string;
  furPrimary: string;
  furSecondary: string;
  helmetColor: string;
  skateColor: string;
  accentColor: string;
}

export type GraffitiStyleId = 'tag' | 'block' | 'bubble' | 'wildstyle' | 'oldenglish';

export interface GraffitiUpgradeDef {
  id: GraffitiStyleId;
  name: string;
  caseRestriction: 'all' | 'upper' | 'lower';
  description: string;
  cost: number;
  requiresSkateVictory: boolean;
}

export type SkateUpgradeId = 'bearings' | 'springs' | 'magnet';

export interface SkateUpgradeDef {
  id: SkateUpgradeId;
  name: string;
  description: string;
  cost: number;
  maxLevel: number;
}

export type TrickType = 'OLLIE' | 'GRIND' | 'GRAB' | 'SPIN_360' | 'KICK_BLADE';

export type VirtualAction = 'jump' | 'flip' | 'grind' | 'spin';

export interface VirtualInputState {
  held: {
    left: boolean;
    right: boolean;
    grind: boolean;
  };
  queuedPresses: Set<VirtualAction>;
}

export interface BillboardPiece {
  id: string;
  char: string;
  style: GraffitiStyleId;
  color: string;
  x: number; // normalized 0..1 on billboard
  y: number; // normalized 0..1 on billboard
  scale: number;
  rotation: number; // degrees
  shadedOutline?: boolean; // Bubble Throw-Up 3D shading outline (+1 Spray Can)
  shadeColor?: string; // Forcefield / shadow outline tint
  overlap?: boolean; // Wild Style tight interlocking overlap rim
  extraCanCost?: number; // Extra cans spent on this piece (refunded on Undo/Clear)
}

export type BillboardSurfaceId = 'panel' | 'brick' | 'rolldown';

export type FreehandCapId = 'spray' | 'marker' | 'drip';

export interface BillboardStroke {
  id: string;
  color: string;
  size: number; // brush thickness in px at 1040px wide billboard
  cap: FreehandCapId;
  under?: boolean; // true = paint behind stencil letters
  pts: number[]; // flat normalized [x0, y0, x1, y1, ...] in 0..1
}

export const BILLBOARD_SURFACES: {
  id: BillboardSurfaceId;
  name: string;
  tagline: string;
}[] = [
  { id: 'panel', name: 'Steel Panel', tagline: 'Corrugated Yard Wall' },
  { id: 'brick', name: 'Brick Wall', tagline: 'Alley Red Masonry' },
  { id: 'rolldown', name: 'Roll-Down', tagline: 'Shop Security Gate' },
];

export type SpecificTrickLock = 'GRIND' | 'FLIP' | 'SPIN' | 'ANY';

export interface LetterToken {
  id: string;
  char: string;
  isUpper: boolean;
  x: number;
  y: number;
  requiredTrick: SpecificTrickLock;
  requiredHint: string;
  collected: boolean;
  bounceTimer: number;
  bobOffset: number;
}

export interface SprayCanPickup {
  id: string;
  x: number;
  y: number;
  color: string;
  value: number;
  collected: boolean;
  bobOffset: number;
}

export type Obstacle =
  | {
      id: string;
      kind: 'ramp';
      x: number;
      y: number; // ground Y
      width: number;
      height: number;
      direction: 'right' | 'left';
      label?: string;
    }
  | {
      id: string;
      kind: 'rail';
      x: number;
      y: number; // rail top Y
      width: number;
      height: number;
      material: 'rust' | 'chrome' | 'hood';
      heightTier?: 'low' | 'mid' | 'high';
      label?: string;
    }
  | {
      id: string;
      kind: 'tire_stack';
      x: number;
      y: number; // ground Y
      width: number;
      height: number;
      bouncePower: number;
    }
  | {
      id: string;
      kind: 'ledge';
      x: number;
      y: number; // ground Y
      width: number;
      height: number; // e.g. 50 for 5ft ledge, 200 for 20ft crest deck
      grindable?: boolean;
      label?: string;
    }
  | {
      id: string;
      kind: 'scrap_hazard';
      x: number;
      y: number; // ground Y
      width: number;
      height: number;
    };

export interface LevelConfig {
  levelNumber: number;
  name: string;
  subtitle: string;
  length: number;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  obstacles: Obstacle[];
  letters: LetterToken[];
  cans: SprayCanPickup[];
  bonusWord: string;
}

export interface RunSummary {
  levelNumber: number;
  levelName: string;
  score: number;
  bestCombo: number;
  tricksLanded: number;
  cansCollected: number;
  unlockedLetters: string[];
  bonusWordHit: boolean;
}

export type DuelDifficulty = 'easy' | 'medium' | 'hard';

export type SequenceStep = 'JUMP' | 'FLIP' | 'GRIND' | 'SPIN';

export interface SkateDuelRound {
  roundNumber: number;
  railTier: number;
  targetLetter: string;
  targetX: number;
  targetY: number;
  heightLabel: string;
  requiredTrick: Exclude<SpecificTrickLock, 'ANY'>;
  requiredSequence: SequenceStep[];
  dogTrickCall: string;
  requiredTricks: TrickType[];
  dogScore: number;
  dogSpeed: number;
  duration: number;
}

export interface PersistentProgress {
  sprayCans: number;
  highScore: number;
  dogHighScoreToBeat: number;
  currentLevel: number;
  selectedKitten: KittenId;
  unlockedLetterBank: Record<string, number>; // char -> count available to paint
  unlockedStyles: GraffitiStyleId[];
  defeatedDogAtSkate: boolean;
  skateBestScore: number;
  skateChallengeLetters: string[];
  skateUpgrades: Record<SkateUpgradeId, number>;
  billboardPieces: BillboardPiece[];
  billboardSurface?: BillboardSurfaceId;
  billboardStrokes?: BillboardStroke[];
  completedBonusWords: string[];
}

export const KITTEN_SKINS: KittenSkin[] = [
  {
    id: 'ginger',
    name: 'Marmalade',
    tagline: 'Orange Tabby · Teal Blades',
    furPrimary: '#F59E0B',
    furSecondary: '#FEF3C7',
    helmetColor: '#27272A',
    skateColor: '#14B8A6',
    accentColor: '#F97316',
  },
  {
    id: 'tuxedo',
    name: 'Oreo',
    tagline: 'Tuxedo Cat · Rust Blades',
    furPrimary: '#1E293B',
    furSecondary: '#F8FAFC',
    helmetColor: '#DC2626',
    skateColor: '#F97316',
    accentColor: '#38BDF8',
  },
  {
    id: 'calico',
    name: 'Patches',
    tagline: 'Calico Shredder · Lime Blades',
    furPrimary: '#F8FAFC',
    furSecondary: '#EA580C',
    helmetColor: '#0F766E',
    skateColor: '#84CC16',
    accentColor: '#EAB308',
  },
];

export const GRAFFITI_UPGRADES: GraffitiUpgradeDef[] = [
  {
    id: 'tag',
    name: 'Street Tag',
    caseRestriction: 'all',
    description: 'Handstyle marker tag with flared lean, halo accent, underline swish & wet drips.',
    cost: 0,
    requiresSkateVictory: false,
  },
  {
    id: 'block',
    name: 'Stencil Cut',
    caseRestriction: 'all',
    description: 'Real-world die-cut stencil block with physical bridges, overspray fog & corner ticks.',
    cost: 8,
    requiresSkateVictory: false,
  },
  {
    id: 'bubble',
    name: 'Bubble Throw-Up',
    caseRestriction: 'upper',
    description: 'Inflated 90s throwie with bold keyline, cloud force-field, chrome fade & shine (A–Z).',
    cost: 14,
    requiresSkateVictory: false,
  },
  {
    id: 'wildstyle',
    name: 'Lowercase Wild Style',
    caseRestriction: 'lower',
    description: 'Interlocking beveled wildstyle with sharp arrows, force-field glow & splatter (a–z). Requires 1+ S.K.A.T.E. letter + 50 Cans!',
    cost: 50,
    requiresSkateVictory: true,
  },
  {
    id: 'oldenglish',
    name: 'Old English',
    caseRestriction: 'all',
    description: 'Sharp Gothic blackletter calligraphy with 3D block shadow, antique gold pinstripe & flourishes.',
    cost: 12,
    requiresSkateVictory: false,
  },
];

export const SKATE_UPGRADES: SkateUpgradeDef[] = [
  {
    id: 'bearings',
    name: 'Scrap Bearings',
    description: '+12% top roll speed and faster ramp launch momentum.',
    cost: 6,
    maxLevel: 3,
  },
  {
    id: 'springs',
    name: 'Coil Springs',
    description: '+10% ollie height and longer air-trick hangtime.',
    cost: 7,
    maxLevel: 3,
  },
  {
    id: 'magnet',
    name: 'Magnet Collar',
    description: 'Wider trick-unlock radius for catching tricky letters & cans.',
    cost: 5,
    maxLevel: 3,
  },
];

export const PAINT_COLORS = [
  { name: 'Rust Orange', hex: '#F97316' },
  { name: 'Teal Oxide', hex: '#14B8A6' },
  { name: 'Hazard Gold', hex: '#FACC15' },
  { name: 'Toxic Lime', hex: '#84CC16' },
  { name: 'Chrome White', hex: '#F8FAFC' },
  { name: 'Crimson Spray', hex: '#EF4444' },
  { name: 'Electric Sky', hex: '#38BDF8' },
  { name: 'Neon Coral', hex: '#FB7185' },
];
