export type SnakeCamMode = 'helmet' | 'chase';

export type SnakeZoneId = 'canyon' | 'viaduct' | 'spillway';

export interface SnakeZoneMeta {
  id: SnakeZoneId;
  name: string;
  startPct: number;
  endPct: number;
}

export const SNAKE_ZONES: SnakeZoneMeta[] = [
  { id: 'canyon', name: 'Sandstone Canyon', startPct: 0, endPct: 0.34 },
  { id: 'viaduct', name: 'Concrete Viaduct', startPct: 0.34, endPct: 0.67 },
  { id: 'spillway', name: 'Flood Spillway', startPct: 0.67, endPct: 1 },
];

export interface SnakeRamp {
  id: string;
  s: number; // start longitudinal distance
  length: number;
  uMin: number; // normalized lateral [-1..1]
  uMax: number;
  height: number; // peak launch height
  launchVy: number;
}

export interface SnakeRail {
  id: string;
  sStart: number;
  sEnd: number;
  u: number; // lateral lane [-0.72..0.72]
  height: number; // elevation above concrete floor
}

export interface SnakeSpeedPad {
  id: string;
  s: number;
  length: number;
  uMin: number;
  uMax: number;
}

export interface SnakeRaceSnapshot {
  elapsedSec: number;
  speedMph: number;
  boostCharge: number; // 0..100
  boostActive: boolean;
  playerPct: number; // 0..1
  dogPct: number; // 0..1
  gapMeters: number; // positive = kitten ahead, negative = dog ahead
  zoneName: string;
  zoneId: SnakeZoneId;
  activeTrickLabel: string;
  comboCount: number;
  tricksLanded: number;
  score: number;
  dogScore: number;
  cameraMode: SnakeCamMode;
  countdown: number; // 3, 2, 1, 0 = GO / racing
  raceWinner: 'kitten' | 'dog' | null;
  playerBankDeg: number; // subtle helmet visor tilt
  isGrinding: boolean;
  isAirborne: boolean;
}

export const INITIAL_SNAKE_SNAPSHOT: SnakeRaceSnapshot = {
  elapsedSec: 0,
  speedMph: 0,
  boostCharge: 35,
  boostActive: false,
  playerPct: 0,
  dogPct: 0,
  gapMeters: 0,
  zoneName: SNAKE_ZONES[0].name,
  zoneId: 'canyon',
  activeTrickLabel: '',
  comboCount: 0,
  tricksLanded: 0,
  score: 0,
  dogScore: 0,
  cameraMode: 'helmet',
  countdown: 3,
  raceWinner: null,
  playerBankDeg: 0,
  isGrinding: false,
  isAirborne: false,
};
