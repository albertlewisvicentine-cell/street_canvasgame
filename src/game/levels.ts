import {
  LetterToken,
  LevelConfig,
  Obstacle,
  SkateDuelRound,
  SprayCanPickup,
  PAINT_COLORS,
} from './types';

export const GROUND_Y = 420; // virtual canvas coordinate ground baseline

const LEVEL_THEMES = [
  {
    name: 'Rustbelt Lot',
    subtitle: 'Multi-tier grind rails & car-hood kickers',
    skyTop: '#161B26',
    skyMid: '#3B2829',
    skyBottom: '#D97736',
    bonusWord: 'CAT',
  },
  {
    name: 'Tire Stack Alley',
    subtitle: 'Sky-beam rails & bouncy rubber towers',
    skyTop: '#131A24',
    skyMid: '#2D2A3E',
    skyBottom: '#EA580C',
    bonusWord: 'SHRED',
  },
  {
    name: 'Crusher Yard',
    subtitle: 'Stacked rebar stairs & crane girders',
    skyTop: '#0F172A',
    skyMid: '#312338',
    skyBottom: '#F59E0B',
    bonusWord: 'SKATE',
  },
  {
    name: 'Neon Scrapyard',
    subtitle: 'After-hours quarter-pipes & high-wire grinds',
    skyTop: '#0B111E',
    skyMid: '#1F2937',
    skyBottom: '#0D9488',
    bonusWord: 'MEOW',
  },
];

function mulberry32(seed: number) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UPPER_POOL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER_POOL = 'abcdefghijklmnopqrstuvwxyz';
const VOWEL_MIX_UPPER = ['A', 'E', 'I', 'O', 'U', 'S', 'K', 'T', 'C', 'R', 'M', 'P', 'B', 'D', 'G', 'N', 'L'];
const VOWEL_MIX_LOWER = ['a', 'e', 'i', 'o', 'u', 's', 'k', 't', 'c', 'r', 'm', 'p', 'b', 'd', 'g', 'n', 'l'];

export function buildLevel(levelNumber: number): LevelConfig {
  const theme = LEVEL_THEMES[(levelNumber - 1) % LEVEL_THEMES.length];
  const rand = mulberry32(levelNumber * 7919 + 42);
  const length = 5800 + Math.min(levelNumber - 1, 5) * 900;

  const obstacles: Obstacle[] = [];
  const letters: LetterToken[] = [];
  const cans: SprayCanPickup[] = [];

  const bonusChars: string[] = [];
  for (const ch of theme.bonusWord) {
    bonusChars.push(ch);
    bonusChars.push(ch.toLowerCase());
  }

  let cursorX = 500;
  let letterIdx = 0;
  let canIdx = 0;
  let obsIdx = 0;

  const pickLetterChar = (forceUpper?: boolean): { char: string; isUpper: boolean } => {
    if (letterIdx < bonusChars.length && rand() < 0.58) {
      const ch = bonusChars[letterIdx];
      return { char: ch, isUpper: ch === ch.toUpperCase() };
    }
    const isUpper = forceUpper !== undefined ? forceUpper : letterIdx % 2 === 0;
    if (rand() < 0.6) {
      const arr = isUpper ? VOWEL_MIX_UPPER : VOWEL_MIX_LOWER;
      return { char: arr[Math.floor(rand() * arr.length)], isUpper };
    }
    const pool = isUpper ? UPPER_POOL : LOWER_POOL;
    return { char: pool[Math.floor(rand() * pool.length)], isUpper };
  };

  while (cursorX < length - 780) {
    const patternRoll = rand();

    if (patternRoll < 0.27) {
      // Pattern A: Staircase Grind Rails (Low -> Mid -> High Sky-Beam!)
      const lowW = 195;
      const midW = 210;
      const highW = 200;

      // Low Rail (68px up)
      obstacles.push({
        id: `obs_${obsIdx++}`,
        kind: 'rail',
        x: cursorX,
        y: GROUND_Y - 68,
        width: lowW,
        height: 11,
        material: 'rust',
        heightTier: 'low',
      });

      const pickLow = pickLetterChar(false);
      letters.push({
        id: `let_${letterIdx++}`,
        char: pickLow.char,
        isUpper: pickLow.isUpper,
        x: cursorX + lowW * 0.5,
        y: GROUND_Y - 114,
        requiredTrick: 'GRIND',
        requiredHint: 'GRIND',
        collected: false,
        bounceTimer: 0,
        bobOffset: rand() * Math.PI * 2,
      });

      // Mid Rail (138px up)
      const midX = cursorX + lowW + 55;
      obstacles.push({
        id: `obs_${obsIdx++}`,
        kind: 'rail',
        x: midX,
        y: GROUND_Y - 138,
        width: midW,
        height: 11,
        material: 'chrome',
        heightTier: 'mid',
      });

      // High Sky-Beam Rail (212px up - requires Flip 2x Jump or Mid Rail jump!)
      const highX = midX + midW + 55;
      obstacles.push({
        id: `obs_${obsIdx++}`,
        kind: 'rail',
        x: highX,
        y: GROUND_Y - 212,
        width: highW,
        height: 12,
        material: 'hood',
        heightTier: 'high',
      });

      const pickHigh = pickLetterChar(true);
      letters.push({
        id: `let_${letterIdx++}`,
        char: pickHigh.char,
        isUpper: pickHigh.isUpper,
        x: highX + highW * 0.52,
        y: GROUND_Y - 258,
        requiredTrick: 'GRIND',
        requiredHint: 'HIGH GRIND',
        collected: false,
        bounceTimer: 0,
        bobOffset: rand() * Math.PI * 2,
      });

      cans.push({
        id: `can_${canIdx++}`,
        x: midX + midW * 0.5,
        y: GROUND_Y - 182,
        color: PAINT_COLORS[canIdx % PAINT_COLORS.length].hex,
        value: 1,
        collected: false,
        bobOffset: rand() * Math.PI * 2,
      });

      cans.push({
        id: `can_${canIdx++}`,
        x: highX + highW - 20,
        y: GROUND_Y - 256,
        color: PAINT_COLORS[(canIdx + 1) % PAINT_COLORS.length].hex,
        value: 2,
        collected: false,
        bobOffset: rand() * Math.PI * 2,
      });

      cursorX = highX + highW + 210;
    } else if (patternRoll < 0.53) {
      // Pattern B: Car-Hood Ramp -> High Sky Letters requiring Spin or Flip 2x
      const rampW = 145;
      const rampH = 78 + Math.floor(rand() * 22);
      obstacles.push({
        id: `obs_${obsIdx++}`,
        kind: 'ramp',
        x: cursorX,
        y: GROUND_Y,
        width: rampW,
        height: rampH,
        direction: 'right',
        label: 'HOOD',
      });

      const pickSpin = pickLetterChar(true);
      letters.push({
        id: `let_${letterIdx++}`,
        char: pickSpin.char,
        isUpper: pickSpin.isUpper,
        x: cursorX + rampW + 100,
        y: GROUND_Y - rampH - 115,
        requiredTrick: 'SPIN',
        requiredHint: 'SPIN 360°',
        collected: false,
        bounceTimer: 0,
        bobOffset: rand() * Math.PI * 2,
      });

      // Second extra-high letter reachable via Flip Double Jump!
      const pickFlip = pickLetterChar(false);
      letters.push({
        id: `let_${letterIdx++}`,
        char: pickFlip.char,
        isUpper: pickFlip.isUpper,
        x: cursorX + rampW + 225,
        y: GROUND_Y - rampH - 185,
        requiredTrick: 'FLIP',
        requiredHint: 'FLIP 2×',
        collected: false,
        bounceTimer: 0,
        bobOffset: rand() * Math.PI * 2,
      });

      cans.push({
        id: `can_${canIdx++}`,
        x: cursorX + rampW + 165,
        y: GROUND_Y - rampH - 150,
        color: PAINT_COLORS[canIdx % PAINT_COLORS.length].hex,
        value: 1,
        collected: false,
        bobOffset: rand() * Math.PI * 2,
      });

      cursorX += 560;
    } else if (patternRoll < 0.77) {
      // Pattern C: Tire Stack Bounce -> High Sky Rail & Double-Height Letters
      const tireW = 86;
      const tireH = 56;
      obstacles.push({
        id: `obs_${obsIdx++}`,
        kind: 'tire_stack',
        x: cursorX,
        y: GROUND_Y,
        width: tireW,
        height: tireH,
        bouncePower: 790,
      });

      const pick1 = pickLetterChar(true);
      letters.push({
        id: `let_${letterIdx++}`,
        char: pick1.char,
        isUpper: pick1.isUpper,
        x: cursorX + 125,
        y: GROUND_Y - 235,
        requiredTrick: 'FLIP',
        requiredHint: 'FLIP 2×',
        collected: false,
        bounceTimer: 0,
        bobOffset: rand() * Math.PI * 2,
      });

      // Elevated Mid/High Rail to catch after tire bounce!
      const catchRailX = cursorX + 200;
      obstacles.push({
        id: `obs_${obsIdx++}`,
        kind: 'rail',
        x: catchRailX,
        y: GROUND_Y - 150,
        width: 220,
        height: 11,
        material: 'chrome',
        heightTier: 'mid',
      });

      const pick2 = pickLetterChar(false);
      letters.push({
        id: `let_${letterIdx++}`,
        char: pick2.char,
        isUpper: pick2.isUpper,
        x: catchRailX + 110,
        y: GROUND_Y - 196,
        requiredTrick: 'GRIND',
        requiredHint: 'GRIND',
        collected: false,
        bounceTimer: 0,
        bobOffset: rand() * Math.PI * 2,
      });

      cans.push({
        id: `can_${canIdx++}`,
        x: catchRailX + 195,
        y: GROUND_Y - 196,
        color: PAINT_COLORS[canIdx % PAINT_COLORS.length].hex,
        value: 2,
        collected: false,
        bobOffset: rand() * Math.PI * 2,
      });

      cursorX = catchRailX + 410;
    } else {
      // Pattern D: Scrap Hazard Jump + Dual-Height Split Rails (Low vs High)
      const hazW = 105;
      obstacles.push({
        id: `obs_${obsIdx++}`,
        kind: 'scrap_hazard',
        x: cursorX,
        y: GROUND_Y,
        width: hazW,
        height: 22,
      });

      const pickAir = pickLetterChar();
      letters.push({
        id: `let_${letterIdx++}`,
        char: pickAir.char,
        isUpper: pickAir.isUpper,
        x: cursorX + hazW * 0.5,
        y: GROUND_Y - 122,
        requiredTrick: 'SPIN',
        requiredHint: 'SPIN 360°',
        collected: false,
        bounceTimer: 0,
        bobOffset: rand() * Math.PI * 2,
      });

      const splitX = cursorX + hazW + 100;
      // Lower rail
      obstacles.push({
        id: `obs_${obsIdx++}`,
        kind: 'rail',
        x: splitX,
        y: GROUND_Y - 72,
        width: 240,
        height: 11,
        material: 'rust',
        heightTier: 'low',
      });
      // Upper sky rail directly above!
      obstacles.push({
        id: `obs_${obsIdx++}`,
        kind: 'rail',
        x: splitX + 35,
        y: GROUND_Y - 195,
        width: 205,
        height: 12,
        material: 'hood',
        heightTier: 'high',
      });

      const pickHigh = pickLetterChar(true);
      letters.push({
        id: `let_${letterIdx++}`,
        char: pickHigh.char,
        isUpper: pickHigh.isUpper,
        x: splitX + 140,
        y: GROUND_Y - 242,
        requiredTrick: 'GRIND',
        requiredHint: 'HIGH GRIND',
        collected: false,
        bounceTimer: 0,
        bobOffset: rand() * Math.PI * 2,
      });

      cans.push({
        id: `can_${canIdx++}`,
        x: splitX + 120,
        y: GROUND_Y - 118,
        color: PAINT_COLORS[canIdx % PAINT_COLORS.length].hex,
        value: 1,
        collected: false,
        bobOffset: rand() * Math.PI * 2,
      });

      cursorX = splitX + 430;
    }
  }

  return {
    levelNumber,
    name: theme.name,
    subtitle: theme.subtitle,
    length,
    skyTop: theme.skyTop,
    skyMid: theme.skyMid,
    skyBottom: theme.skyBottom,
    obstacles,
    letters,
    cans,
    bonusWord: theme.bonusWord,
  };
}

export function buildDuelArena(): { width: number; obstacles: Obstacle[] } {
  // Expanded Combined Flood Channel & Spillway Arena (1 ft ≈ 10 px):
  // - Total Width: 2800 px (centered at x = 1400)
  // - 20 ft Crest Decks: height 200 px (GROUND_Y - 200)
  // - 20 ft Spillway Drop-In Ramps: 200 px rise / 600 px run (~18.4° ≈ 18.5° blueprint slope)
  // - 5 ft Concrete Basin Ledges (N5): height 50 px (exact 1:4 ratio to the 20 ft drop!)
  // - Multi-height H2–H9 rail ladder climbing outward from center and converging back at H9 TOP.
  return {
    width: 2800,
    obstacles: [
      // --- LEFT 20 FT SPILLWAY CREST & 18.5° DROP-IN ---
      {
        id: 'duel_crest_l',
        kind: 'ledge',
        x: 0,
        y: GROUND_Y,
        width: 160,
        height: 200,
        grindable: true,
        label: '20 FT CREST',
      },
      {
        id: 'duel_ramp_l',
        kind: 'ramp',
        x: 160,
        y: GROUND_Y,
        width: 600,
        height: 200,
        direction: 'left',
        label: '20 FT DROP · 18.5°',
      },

      // --- LEFT 5 FT CONCRETE BASIN LEDGE (exact 1:4 ratio to 20 ft drop) ---
      {
        id: 'duel_ledge_5ft_l',
        kind: 'ledge',
        x: 840,
        y: GROUND_Y,
        width: 320,
        height: 50,
        grindable: true,
        label: '5 FT LEDGE',
      },

      // --- CENTER TIRE STACK (Height 1 base launch at x = 1400) ---
      {
        id: 'duel_tire_c',
        kind: 'tire_stack',
        x: 1355,
        y: GROUND_Y,
        width: 90,
        height: 56,
        bouncePower: 820,
      },

      // --- RIGHT 5 FT CONCRETE BASIN LEDGE (exact 1:4 ratio to 20 ft drop) ---
      {
        id: 'duel_ledge_5ft_r',
        kind: 'ledge',
        x: 1640,
        y: GROUND_Y,
        width: 320,
        height: 50,
        grindable: true,
        label: '5 FT LEDGE',
      },

      // --- OUTWARD LADDER (Center -> Sides): Heights 2, 3, 4 ---
      // Height 2 (56px) flanking the center basin pit
      {
        id: 'duel_rail_h2_l',
        kind: 'rail',
        x: 1180,
        y: GROUND_Y - 56,
        width: 155,
        height: 11,
        material: 'rust',
        heightTier: 'low',
        label: 'H2',
      },
      {
        id: 'duel_rail_h2_r',
        kind: 'rail',
        x: 1465,
        y: GROUND_Y - 56,
        width: 155,
        height: 11,
        material: 'rust',
        heightTier: 'low',
        label: 'H2',
      },

      // Height 3 (90px) hovering cleanly above the 5 ft concrete basin ledges
      {
        id: 'duel_rail_h3_l',
        kind: 'rail',
        x: 910,
        y: GROUND_Y - 90,
        width: 225,
        height: 11,
        material: 'rust',
        heightTier: 'low',
        label: 'H3',
      },
      {
        id: 'duel_rail_h3_r',
        kind: 'rail',
        x: 1665,
        y: GROUND_Y - 90,
        width: 225,
        height: 11,
        material: 'rust',
        heightTier: 'low',
        label: 'H3',
      },

      // Height 4 (122px) outer basin toe transition
      {
        id: 'duel_rail_h4_l',
        kind: 'rail',
        x: 690,
        y: GROUND_Y - 122,
        width: 220,
        height: 11,
        material: 'chrome',
        heightTier: 'mid',
        label: 'H4',
      },
      {
        id: 'duel_rail_h4_r',
        kind: 'rail',
        x: 1890,
        y: GROUND_Y - 122,
        width: 220,
        height: 11,
        material: 'chrome',
        heightTier: 'mid',
        label: 'H4',
      },

      // --- RETURN LADDER (Spillway Slopes -> Back to Center Top): Heights 5, 6, 7, 8, 9 ---
      // Height 5 (154px) poised directly over the 20 ft spillway drop slopes
      {
        id: 'duel_rail_h5_l',
        kind: 'rail',
        x: 540,
        y: GROUND_Y - 154,
        width: 220,
        height: 11,
        material: 'chrome',
        heightTier: 'mid',
        label: 'H5',
      },
      {
        id: 'duel_rail_h5_r',
        kind: 'rail',
        x: 2040,
        y: GROUND_Y - 154,
        width: 220,
        height: 11,
        material: 'chrome',
        heightTier: 'mid',
        label: 'H5',
      },

      // Height 6 (186px) inner-mid return
      {
        id: 'duel_rail_h6_l',
        kind: 'rail',
        x: 780,
        y: GROUND_Y - 186,
        width: 230,
        height: 11,
        material: 'chrome',
        heightTier: 'mid',
        label: 'H6',
      },
      {
        id: 'duel_rail_h6_r',
        kind: 'rail',
        x: 1790,
        y: GROUND_Y - 186,
        width: 230,
        height: 11,
        material: 'chrome',
        heightTier: 'mid',
        label: 'H6',
      },

      // Height 7 (216px) upper approach
      {
        id: 'duel_rail_h7_l',
        kind: 'rail',
        x: 980,
        y: GROUND_Y - 216,
        width: 220,
        height: 12,
        material: 'hood',
        heightTier: 'high',
        label: 'H7',
      },
      {
        id: 'duel_rail_h7_r',
        kind: 'rail',
        x: 1600,
        y: GROUND_Y - 216,
        width: 220,
        height: 12,
        material: 'hood',
        heightTier: 'high',
        label: 'H7',
      },

      // Height 8 (242px) high crown flanks
      {
        id: 'duel_rail_h8_l',
        kind: 'rail',
        x: 1150,
        y: GROUND_Y - 242,
        width: 195,
        height: 12,
        material: 'hood',
        heightTier: 'high',
        label: 'H8',
      },
      {
        id: 'duel_rail_h8_r',
        kind: 'rail',
        x: 1455,
        y: GROUND_Y - 242,
        width: 195,
        height: 12,
        material: 'hood',
        heightTier: 'high',
        label: 'H8',
      },

      // Height 9 (268px) Top Center Apex Sky-Beam Rail
      {
        id: 'duel_rail_h9_top',
        kind: 'rail',
        x: 1230,
        y: GROUND_Y - 268,
        width: 340,
        height: 12,
        material: 'hood',
        heightTier: 'high',
        label: 'H9 TOP',
      },

      // --- RIGHT 20 FT SPILLWAY DROP-IN (18.5°) & CREST ---
      {
        id: 'duel_ramp_r',
        kind: 'ramp',
        x: 2040,
        y: GROUND_Y,
        width: 600,
        height: 200,
        direction: 'right',
        label: '20 FT DROP · 18.5°',
      },
      {
        id: 'duel_crest_r',
        kind: 'ledge',
        x: 2640,
        y: GROUND_Y,
        width: 160,
        height: 200,
        grindable: true,
        label: '20 FT CREST',
      },
    ],
  };
}

export function buildSkateDuelRounds(
  levelNumber: number,
  difficulty: 'easy' | 'medium' | 'hard' = 'medium'
): SkateDuelRound[] {
  const diffSpeed = difficulty === 'easy' ? -42 : difficulty === 'hard' ? 42 : 0;
  const scale = 1 + (levelNumber - 1) * 0.14;
  // All S.K.A.T.E. letters default to the center top of the spillway basin (above H9 TOP rail).
  // The difference between each letter is the trick combination required to collect it.
  const centerTopX = 1400;
  const centerTopY = GROUND_Y - 316;
  const centerTopLabel = 'Center Top · H9 Rail';

  return [
    {
      roundNumber: 1,
      railTier: 9,
      targetLetter: 'S',
      targetX: centerTopX,
      targetY: centerTopY,
      heightLabel: centerTopLabel,
      requiredTrick: 'GRIND',
      requiredSequence: ['GRIND'],
      dogTrickCall: "Center Top 'S' — Grind only on the H9 Top Rail to collect!",
      requiredTricks: ['GRIND'],
      dogScore: Math.round(600 * scale),
      dogSpeed: Math.max(210, 275 + diffSpeed),
      duration: 18,
    },
    {
      roundNumber: 2,
      railTier: 9,
      targetLetter: 'K',
      targetX: centerTopX,
      targetY: centerTopY,
      heightLabel: centerTopLabel,
      requiredTrick: 'SPIN',
      requiredSequence: ['SPIN'],
      dogTrickCall: "Center Top 'K' — Spin only (K/J) into 'K' first!",
      requiredTricks: ['SPIN_360'],
      dogScore: Math.round(850 * scale),
      dogSpeed: Math.max(225, 290 + diffSpeed),
      duration: 18,
    },
    {
      roundNumber: 3,
      railTier: 9,
      targetLetter: 'A',
      targetX: centerTopX,
      targetY: centerTopY,
      heightLabel: centerTopLabel,
      requiredTrick: 'FLIP',
      requiredSequence: ['FLIP'],
      dogTrickCall: "Center Top 'A' — Flip only (F/L) into 'A' first!",
      requiredTricks: ['KICK_BLADE'],
      dogScore: Math.round(1100 * scale),
      dogSpeed: Math.max(240, 305 + diffSpeed),
      duration: 19,
    },
    {
      roundNumber: 4,
      railTier: 9,
      targetLetter: 'T',
      targetX: centerTopX,
      targetY: centerTopY,
      heightLabel: centerTopLabel,
      requiredTrick: 'FLIP',
      requiredSequence: ['FLIP', 'GRIND', 'JUMP'],
      dogTrickCall: "Center Top 'T' — Flip → Grind → Jump into 'T' first!",
      requiredTricks: ['KICK_BLADE', 'GRIND', 'OLLIE'],
      dogScore: Math.round(1450 * scale),
      dogSpeed: Math.max(255, 320 + diffSpeed),
      duration: 20,
    },
    {
      roundNumber: 5,
      railTier: 9,
      targetLetter: 'E',
      targetX: centerTopX,
      targetY: centerTopY,
      heightLabel: centerTopLabel,
      requiredTrick: 'FLIP',
      requiredSequence: ['JUMP', 'SPIN', 'GRIND', 'FLIP'],
      dogTrickCall: "Center Top 'E' — Jump → Spin → Grind → Flip into 'E'!",
      requiredTricks: ['OLLIE', 'SPIN_360', 'GRIND', 'KICK_BLADE'],
      dogScore: Math.round(1800 * scale),
      dogSpeed: Math.max(270, 335 + diffSpeed),
      duration: 21,
    },
  ];
}
