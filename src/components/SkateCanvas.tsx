import React, { useEffect, useRef } from 'react';
import { soundFX } from '../game/audio';
import { drawBillboardSurface, drawFreehandStroke, drawGraffitiGlyph } from '../game/graffitiRenderer';
import { GROUND_Y, buildDuelArena } from '../game/levels';
import {
  drawCourseSpillwayBackdrop,
  drawCourseSpillwayFloor,
  drawSpillwayFloor,
  drawSpillwayHazard,
  drawSpillwayLedge,
  drawSpillwayRail,
  drawSpillwayRamp,
  drawSpillwaySkyAndParallax,
  drawSpillwayTireStack,
} from '../game/spillwayBackdrop';
import {
  BillboardPiece,
  BillboardStroke,
  BillboardSurfaceId,
  KITTEN_SKINS,
  KittenId,
  LevelConfig,
  Obstacle,
  RunSummary,
  SequenceStep,
  SkateDuelRound,
  SkateUpgradeId,
  SpecificTrickLock,
  TrickType,
  VirtualInputState,
} from '../game/types';

export interface LiveHudSnapshot {
  score: number;
  comboCount: number;
  comboMultiplier: number;
  activeTrickLabel: string;
  cansCollected: number;
  unlockedLetters: string[];
  progressPct: number;
  speedPct: number;
  trickFlowActive: boolean;
  roundTricksDone: TrickType[];
  duelRaceWinner: 'kitten' | 'dog' | null;
  dogLiveScore: number;
  duelSeqIndex: number;
}

interface SkateCanvasProps {
  mode: 'course' | 'duel';
  paused: boolean;
  levelConfig: LevelConfig;
  kittenId: KittenId;
  skateUpgrades: Record<SkateUpgradeId, number>;
  billboardPieces: BillboardPiece[];
  billboardSurface?: BillboardSurfaceId;
  billboardStrokes?: BillboardStroke[];
  duelRound?: SkateDuelRound;
  duelRoundActive?: boolean;
  duelRoundKey?: number;
  virtualInputRef?: React.MutableRefObject<VirtualInputState>;
  onHudUpdate: (hud: LiveHudSnapshot) => void;
  onLevelComplete: (summary: RunSummary) => void;
  onPauseToggle: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'spark' | 'paint' | 'dust';
}

interface FloatingCallout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

const VIRTUAL_W = 1280;
const VIRTUAL_H = 560;

const SkateCanvasInner: React.FC<SkateCanvasProps> = ({
  mode,
  paused,
  levelConfig,
  kittenId,
  skateUpgrades,
  billboardPieces,
  billboardSurface = 'panel',
  billboardStrokes = [],
  duelRound,
  duelRoundActive = false,
  duelRoundKey = 0,
  virtualInputRef,
  onHudUpdate,
  onLevelComplete,
  onPauseToggle,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const billboardRef = useRef(billboardPieces);
  billboardRef.current = billboardPieces;

  const billboardSurfaceRef = useRef(billboardSurface);
  billboardSurfaceRef.current = billboardSurface;

  const billboardStrokesRef = useRef(billboardStrokes);
  billboardStrokesRef.current = billboardStrokes;

  const duelActiveRef = useRef(duelRoundActive);
  duelActiveRef.current = duelRoundActive;

  const duelRoundRef = useRef(duelRound);
  duelRoundRef.current = duelRound;

  const callbacksRef = useRef({ onHudUpdate, onLevelComplete, onPauseToggle });
  callbacksRef.current = { onHudUpdate, onLevelComplete, onPauseToggle };

  // Reset trigger for duel rounds
  const duelResetSignalRef = useRef(duelRoundKey);

  useEffect(() => {
    duelResetSignalRef.current = duelRoundKey;
  }, [duelRoundKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const skin = KITTEN_SKINS.find((k) => k.id === kittenId) || KITTEN_SKINS[0];
    const bearingsBonus = 1 + (skateUpgrades.bearings || 0) * 0.12;
    const springsBonus = 1 + (skateUpgrades.springs || 0) * 0.1;
    const magnetBonus = (skateUpgrades.magnet || 0) * 16;

    const duelArena = buildDuelArena();
    const obstacles: Obstacle[] =
      mode === 'course'
        ? levelConfig.obstacles.map((o) => ({ ...o }))
        : duelArena.obstacles.map((o) => ({ ...o }));
    const letters =
      mode === 'course' ? levelConfig.letters.map((l) => ({ ...l })) : [];
    const cans =
      mode === 'course' ? levelConfig.cans.map((c) => ({ ...c })) : [];

    // Player physics state (in duel, start on the left 5 ft ledge facing Center Top)
    const duelCenterX = duelArena.width * 0.5;
    const duelPlayerStartX = duelCenterX - 480;
    const duelDogStartX = duelCenterX + 480;

    const player = {
      x: mode === 'course' ? 140 : duelPlayerStartX,
      y: mode === 'course' ? GROUND_Y : GROUND_Y - 50,
      vx: mode === 'course' ? 260 : 0,
      vy: 0,
      facing: 1 as 1 | -1,
      grounded: true,
      grinding: false,
      grindRailId: '' as string,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      doubleJumpAvailable: true,
      trickFlowTimer: 0,
      recentSpecificTrick: null as SpecificTrickLock | null,
      recentSpecificTimer: 0,
      activeAirTrick: null as TrickType | null,
      airTrickTimer: 0,
      spinAngle: 0,
      squashX: 1,
      squashY: 1,
      hurtStunTimer: 0,
      tailPhase: 0,
      skateWheelAngle: 0,
    };

    // Skateboarding Dog opponent state (active in Duel mode, symmetric on right 5 ft ledge)
    const dog = {
      x: duelDogStartX,
      y: GROUND_Y - 50,
      vx: 0,
      vy: 0,
      facing: -1 as 1 | -1,
      grounded: true,
      grinding: false,
      grindRailId: '' as string,
      doubleJumpAvailable: true,
      flipAngle: 0,
      activeTrick: null as 'GRIND' | 'FLIP' | 'SPIN' | null,
      trickTimer: 0,
      jumpCooldown: 0.4,
      score: 0,
    };

    const stats = {
      score: 0,
      comboCount: 0,
      comboMultiplier: 1,
      comboDecayTimer: 0,
      bestCombo: 0,
      tricksLanded: 0,
      cansCollected: 0,
      unlockedLetters: [] as string[],
      activeTrickLabel: '',
      activeTrickLabelTimer: 0,
      completed: false,
      roundTricksDone: new Set<TrickType>(),
      duelRaceWinner: null as 'kitten' | 'dog' | null,
      duelSeqIndex: 0,
      duelArmTimer: 0,
      duelGroundResetTimer: 0,
    };

    let lastDuelRoundKey = duelResetSignalRef.current;
    let cameraX =
      mode === 'duel'
        ? Math.max(0, Math.min(duelArena.width - VIRTUAL_W, duelCenterX - VIRTUAL_W * 0.5))
        : 0;
    let shakeTimer = 0;
    let shakeMag = 0;
    let hitstopTimer = 0;
    let timeElapsed = 0;
    let lastHudPush = 0;

    const particles: Particle[] = [];
    const callouts: FloatingCallout[] = [];

    const heldKeys = new Set<string>();
    const justPressed = new Set<string>();

    const spawnParticles = (
      x: number,
      y: number,
      count: number,
      color: string,
      kind: Particle['kind'],
      speed = 180
    ) => {
      for (let i = 0; i < count; i++) {
        if (particles.length > 180) particles.shift();
        const angle = Math.random() * Math.PI * 2;
        const mag = speed * (0.35 + Math.random() * 0.8);
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag - (kind === 'spark' ? 90 : 40),
          life: 0.35 + Math.random() * 0.35,
          maxLife: 0.7,
          size: kind === 'paint' ? 4 + Math.random() * 5 : 2.5 + Math.random() * 3,
          color,
          kind,
        });
      }
    };

    const addCallout = (
      x: number,
      y: number,
      text: string,
      color = '#FACC15',
      scale = 1
    ) => {
      if (callouts.length > 16) callouts.shift();
      callouts.push({
        x,
        y,
        text,
        color,
        life: 0.95,
        maxLife: 0.95,
        scale,
      });
    };

    const registerTrick = (trick: TrickType, label: string, basePts: number) => {
      stats.comboCount += 1;
      stats.comboMultiplier = Math.min(8, 1 + Math.floor(stats.comboCount / 2));
      stats.comboDecayTimer = 2.4;
      stats.tricksLanded += 1;
      if (stats.comboCount > stats.bestCombo) {
        stats.bestCombo = stats.comboCount;
      }
      const gained = basePts * stats.comboMultiplier;
      stats.score += gained;
      stats.activeTrickLabel = `${label} +${gained}`;
      stats.activeTrickLabelTimer = 1.2;
      stats.roundTricksDone.add(trick);
      player.trickFlowTimer = 1.05;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'Escape' || code === 'KeyP') {
        if (mode === 'course') {
          e.preventDefault();
          callbacksRef.current.onPauseToggle();
        }
        return;
      }
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)
      ) {
        e.preventDefault();
      }
      soundFX.unlock();
      if (!heldKeys.has(code)) {
        justPressed.add(code);
      }
      heldKeys.add(code);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      heldKeys.delete(e.code);
    };

    const handleBlur = () => {
      heldKeys.clear();
      justPressed.clear();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    let lastHudSignature = '';
    const pushHud = (force = false) => {
      const now = performance.now();
      if (!force && now - lastHudPush < 95) return;
      const progressPct =
        mode === 'course'
          ? Math.max(0, Math.min(100, Math.round((player.x / (levelConfig.length - 160)) * 100)))
          : 0;
      const roundedScore = Math.round(stats.score);
      const roundedDog = Math.round(dog.score);
      const label = stats.activeTrickLabelTimer > 0 ? stats.activeTrickLabel : '';
      const trickFlow =
        player.grinding || player.activeAirTrick !== null || player.trickFlowTimer > 0;
      const speedPct = Math.min(100, Math.round((Math.abs(player.vx) / (560 * bearingsBonus)) * 100));

      const sig = `${roundedScore}|${stats.comboCount}|${stats.comboMultiplier}|${label}|${stats.cansCollected}|${stats.unlockedLetters.length}|${progressPct}|${speedPct}|${trickFlow ? 1 : 0}|${stats.duelRaceWinner ?? ''}|${roundedDog}|${stats.duelSeqIndex}`;
      if (!force && sig === lastHudSignature) return;
      lastHudSignature = sig;
      lastHudPush = now;

      callbacksRef.current.onHudUpdate({
        score: roundedScore,
        comboCount: stats.comboCount,
        comboMultiplier: stats.comboMultiplier,
        activeTrickLabel: label,
        cansCollected: stats.cansCollected,
        unlockedLetters: [...stats.unlockedLetters],
        progressPct,
        speedPct,
        trickFlowActive: trickFlow,
        roundTricksDone: Array.from(stats.roundTricksDone),
        duelRaceWinner: stats.duelRaceWinner,
        dogLiveScore: roundedDog,
        duelSeqIndex: stats.duelSeqIndex,
      });
    };

    let rafId = 0;
    let lastTime = performance.now();

    const matchesTrick = (
      required: SpecificTrickLock,
      isGrinding: boolean,
      airTrick: TrickType | null,
      recentSpecific: SpecificTrickLock | null,
      recentTimer: number,
      flowTimer: number
    ): boolean => {
      if (required === 'ANY') {
        return isGrinding || airTrick !== null || flowTimer > 0;
      }
      if (required === 'GRIND') {
        return isGrinding || (recentSpecific === 'GRIND' && recentTimer > 0);
      }
      if (required === 'FLIP') {
        return airTrick === 'KICK_BLADE' || (recentSpecific === 'FLIP' && recentTimer > 0);
      }
      if (required === 'SPIN') {
        return (
          airTrick === 'SPIN_360' ||
          airTrick === 'GRAB' ||
          (recentSpecific === 'SPIN' && recentTimer > 0)
        );
      }
      return false;
    };

    const trickLabelForLock = (req: SpecificTrickLock): string => {
      if (req === 'GRIND') return 'NEEDS GRIND!';
      if (req === 'FLIP') return 'NEEDS FLIP 2×!';
      if (req === 'SPIN') return 'NEEDS SPIN 360°!';
      return 'DO A TRICK!';
    };

    const advanceDuelSequence = (action: SequenceStep) => {
      const round = duelRoundRef.current;
      if (mode !== 'duel' || !round || !duelActiveRef.current || stats.duelRaceWinner !== null) {
        return;
      }
      const seq = round.requiredSequence;
      if (seq.length <= 1) {
        stats.duelSeqIndex = action === seq[0] ? 1 : 0;
        return;
      }
      // Allow re-arming final step if player grinds a higher rail after an earlier jump/flip
      if (
        action === 'GRIND' &&
        stats.duelSeqIndex === seq.length &&
        seq[seq.length - 2] === 'GRIND'
      ) {
        stats.duelSeqIndex = seq.length - 1;
        stats.duelArmTimer = 0;
        return;
      }
      const expected = seq[stats.duelSeqIndex];
      if (action === expected) {
        stats.duelSeqIndex += 1;
        stats.duelGroundResetTimer = 0;
        if (stats.duelSeqIndex >= seq.length) {
          stats.duelArmTimer = 1.65;
          addCallout(player.x, player.y - 82, `HIT '${round.targetLetter}' NOW!`, '#84CC16', 1.12);
        } else {
          addCallout(
            player.x,
            player.y - 78,
            `${action} ✓ → ${seq[stats.duelSeqIndex]}`,
            '#38BDF8',
            0.98
          );
        }
      }
    };

    const stepSimulation = (dt: number) => {
      // Check if S.K.A.T.E. duel round reset occurred
      if (mode === 'duel' && duelResetSignalRef.current !== lastDuelRoundKey) {
        lastDuelRoundKey = duelResetSignalRef.current;
        player.x = duelPlayerStartX;
        player.y = GROUND_Y - 50;
        player.vx = 0;
        player.vy = 0;
        player.facing = 1;
        player.grounded = true;
        player.grinding = false;
        player.doubleJumpAvailable = true;
        player.activeAirTrick = null;
        player.spinAngle = 0;
        player.recentSpecificTrick = null;
        player.recentSpecificTimer = 0;

        dog.x = duelDogStartX;
        dog.y = GROUND_Y - 50;
        dog.vx = 0;
        dog.vy = 0;
        dog.facing = -1;
        dog.grounded = true;
        dog.grinding = false;
        dog.doubleJumpAvailable = true;
        dog.flipAngle = 0;
        dog.activeTrick = null;
        dog.trickTimer = 0;
        dog.jumpCooldown = 0.35;
        dog.score = 0;

        stats.score = 0;
        stats.comboCount = 0;
        stats.comboMultiplier = 1;
        stats.activeTrickLabel = '';
        stats.roundTricksDone.clear();
        stats.duelRaceWinner = null;
        stats.duelSeqIndex = 0;
        stats.duelArmTimer = 0;
        stats.duelGroundResetTimer = 0;
        pushHud(true);
      }

      if (hitstopTimer > 0) {
        hitstopTimer -= dt;
        return;
      }

      if (shakeTimer > 0) {
        shakeTimer = Math.max(0, shakeTimer - dt);
      }

      timeElapsed += dt;
      player.tailPhase += dt * (7 + Math.abs(player.vx) * 0.015);
      player.skateWheelAngle += (player.vx * dt) * 0.08;

      // Squash & stretch recovery
      player.squashX += (1 - player.squashX) * Math.min(1, dt * 14);
      player.squashY += (1 - player.squashY) * Math.min(1, dt * 14);

      if (player.trickFlowTimer > 0) player.trickFlowTimer = Math.max(0, player.trickFlowTimer - dt);
      if (player.recentSpecificTimer > 0) player.recentSpecificTimer = Math.max(0, player.recentSpecificTimer - dt);
      if (player.hurtStunTimer > 0) player.hurtStunTimer = Math.max(0, player.hurtStunTimer - dt);
      if (stats.duelArmTimer > 0) stats.duelArmTimer = Math.max(0, stats.duelArmTimer - dt);
      if (stats.activeTrickLabelTimer > 0) stats.activeTrickLabelTimer -= dt;

      if (stats.comboCount > 0 && !player.grinding && player.grounded) {
        stats.comboDecayTimer -= dt;
        if (stats.comboDecayTimer <= 0) {
          stats.comboCount = 0;
          stats.comboMultiplier = 1;
        }
      }

      const controlsLocked =
        stats.completed || (mode === 'duel' && !duelActiveRef.current);

      const vInput = virtualInputRef?.current;
      const vJump = vInput?.queuedPresses.has('jump') ?? false;
      const vFlip = vInput?.queuedPresses.has('flip') ?? false;
      const vGrind = vInput?.queuedPresses.has('grind') ?? false;
      const vSpin = vInput?.queuedPresses.has('spin') ?? false;

      // Edge-triggered jump buffering
      if (
        !controlsLocked &&
        (justPressed.has('Space') ||
          justPressed.has('KeyW') ||
          justPressed.has('ArrowUp') ||
          vJump)
      ) {
        player.jumpBufferTimer = 0.13;
      } else if (player.jumpBufferTimer > 0) {
        player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
      }

      // Horizontal propulsion
      const maxSpeed = 540 * bearingsBonus;
      const cruiseSpeed = 310 * bearingsBonus;
      const moveRight =
        !controlsLocked &&
        (heldKeys.has('KeyD') || heldKeys.has('ArrowRight') || (vInput?.held.right ?? false));
      const moveLeft =
        !controlsLocked &&
        (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft') || (vInput?.held.left ?? false));

      if (mode === 'course') {
        if (controlsLocked) {
          player.vx *= Math.pow(0.05, dt);
        } else if (moveRight) {
          player.facing = 1;
          player.vx = Math.min(maxSpeed, player.vx + 720 * dt);
        } else if (moveLeft) {
          player.facing = -1;
          player.vx = Math.max(-240, player.vx - 760 * dt);
        } else {
          // Gentle skate roll forward toward cruise speed
          const target = player.hurtStunTimer > 0 ? 170 : cruiseSpeed;
          player.vx += (target - player.vx) * Math.min(1, dt * 2.2);
        }
      } else {
        // Duel arena: snappy bidirectional bowl skating
        if (controlsLocked) {
          player.vx *= Math.pow(0.05, dt);
        } else if (moveRight) {
          player.facing = 1;
          player.vx = Math.min(maxSpeed, player.vx + 980 * dt);
        } else if (moveLeft) {
          player.facing = -1;
          player.vx = Math.max(-maxSpeed, player.vx - 980 * dt);
        } else {
          player.vx *= Math.pow(0.28, dt);
        }
      }

      // Coyote time
      if (player.grounded || player.grinding) {
        player.coyoteTimer = 0.12;
      } else if (player.coyoteTimer > 0) {
        player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
      }

      // Execute jump / ollie
      if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
        player.vy = -590 * springsBonus;
        player.grounded = false;
        player.grinding = false;
        player.grindRailId = '';
        player.jumpBufferTimer = 0;
        player.coyoteTimer = 0;
        player.doubleJumpAvailable = true;
        player.squashX = 0.78;
        player.squashY = 1.26;
        player.trickFlowTimer = Math.max(player.trickFlowTimer, 0.45);
        soundFX.ollie();
        spawnParticles(player.x, player.y, 7, '#E2E8F0', 'dust', 110);
        if (mode === 'duel') {
          registerTrick('OLLIE', 'Ollie', 60);
          advanceDuelSequence('JUMP');
        }
      }

      // Action 3: Grind Snap / Fast-fall & Grind Switch (S / ArrowDown / Touch Grind)
      const grindHeld =
        !controlsLocked &&
        (heldKeys.has('KeyS') || heldKeys.has('ArrowDown') || (vInput?.held.grind ?? false));
      const grindPressed =
        !controlsLocked &&
        (justPressed.has('KeyS') || justPressed.has('ArrowDown') || vGrind);

      if (!player.grounded && !player.grinding && grindHeld) {
        player.vy += 1250 * dt;
        player.trickFlowTimer = Math.max(player.trickFlowTimer, 0.35);
      } else if (player.grinding && grindPressed) {
        registerTrick('GRIND', 'Royale Switch', 110);
        soundFX.grindTick();
        spawnParticles(player.x, player.y, 8, '#F97316', 'spark', 180);
        addCallout(player.x, player.y - 58, 'ROYALE GRIND!', '#F97316', 1.04);
      }

      // Action 2: Flip (Double Jump) & Action 4: Spin (360° / Grab)
      const flipPressed =
        !controlsLocked && (justPressed.has('KeyF') || justPressed.has('KeyL') || vFlip);
      const spinPressed =
        !controlsLocked && (justPressed.has('KeyK') || justPressed.has('KeyJ') || vSpin);

      if (flipPressed) {
        if (!player.grounded && !player.grinding && player.doubleJumpAvailable) {
          // Mid-air Flip Double Jump!
          player.doubleJumpAvailable = false;
          player.vy = -515 * springsBonus;
          player.activeAirTrick = 'KICK_BLADE';
          player.airTrickTimer = 0.48;
          player.recentSpecificTrick = 'FLIP';
          player.recentSpecificTimer = 0.65;
          player.spinAngle = 0;
          player.squashX = 0.82;
          player.squashY = 1.24;
          registerTrick('KICK_BLADE', 'Flip 2× Jump', 210);
          advanceDuelSequence('FLIP');
          soundFX.ollie();
          soundFX.airTrick(2);
          addCallout(player.x, player.y - 74, 'FLIP DOUBLE JUMP!', '#84CC16', 1.12);
          spawnParticles(player.x, player.y - 12, 12, '#84CC16', 'paint', 180);
        } else if (player.grounded || player.grinding) {
          // Ground / rail launch flip
          player.vy = -565 * springsBonus;
          player.grounded = false;
          player.grinding = false;
          player.grindRailId = '';
          player.doubleJumpAvailable = false;
          player.activeAirTrick = 'KICK_BLADE';
          player.airTrickTimer = 0.48;
          player.recentSpecificTrick = 'FLIP';
          player.recentSpecificTimer = 0.65;
          player.spinAngle = 0;
          player.squashX = 0.8;
          player.squashY = 1.24;
          registerTrick('KICK_BLADE', 'Flip Hop', 180);
          advanceDuelSequence('FLIP');
          soundFX.ollie();
          soundFX.airTrick(2);
          addCallout(player.x, player.y - 68, 'FLIP LAUNCH!', '#84CC16', 1.08);
          spawnParticles(player.x, player.y - 12, 10, '#84CC16', 'paint', 165);
        }
      }

      if (spinPressed && !player.grounded && !player.grinding) {
        if (justPressed.has('KeyJ')) {
          player.activeAirTrick = 'GRAB';
          player.airTrickTimer = 0.48;
          player.recentSpecificTrick = 'SPIN';
          player.recentSpecificTimer = 0.65;
          player.squashX = 1.16;
          player.squashY = 0.84;
          registerTrick('GRAB', 'Mute Grab', 160);
          advanceDuelSequence('SPIN');
          soundFX.airTrick(0);
          addCallout(player.x, player.y - 68, 'MUTE GRAB!', '#38BDF8', 1.05);
          spawnParticles(player.x, player.y - 20, 8, '#38BDF8', 'paint', 150);
        } else {
          player.activeAirTrick = 'SPIN_360';
          player.airTrickTimer = 0.52;
          player.recentSpecificTrick = 'SPIN';
          player.recentSpecificTimer = 0.65;
          registerTrick('SPIN_360', '360° Bio-Spin', 220);
          advanceDuelSequence('SPIN');
          stats.roundTricksDone.add('GRAB');
          soundFX.airTrick(1);
          addCallout(player.x, player.y - 72, '360° BIO-SPIN!', '#14B8A6', 1.1);
          spawnParticles(player.x, player.y - 24, 10, '#14B8A6', 'paint', 170);
        }
      }

      if (player.activeAirTrick) {
        player.airTrickTimer -= dt;
        if (player.activeAirTrick === 'SPIN_360') {
          player.spinAngle += (Math.PI * 2 * dt) / 0.46;
        } else if (player.activeAirTrick === 'KICK_BLADE') {
          player.spinAngle -= (Math.PI * 2 * dt) / 0.48;
        }
        if (player.airTrickTimer <= 0) {
          player.activeAirTrick = null;
          player.spinAngle = 0;
        }
      } else {
        player.spinAngle *= Math.pow(0.01, dt);
      }

      // Gravity & integration
      const prevY = player.y;
      if (!player.grinding) {
        player.vy += 1480 * dt;
      } else {
        player.vy = 0;
      }

      player.x += player.vx * dt;
      player.y += player.vy * dt;

      // Clamp course bounds
      if (mode === 'course') {
        if (player.x < 50) {
          player.x = 50;
          player.vx = Math.max(0, player.vx);
        }
      } else {
        // Duel arena bounds
        if (player.x < 60) {
          player.x = 60;
          player.vx = Math.abs(player.vx) * 0.8;
          player.facing = 1;
        } else if (player.x > duelArena.width - 60) {
          player.x = duelArena.width - 60;
          player.vx = -Math.abs(player.vx) * 0.8;
          player.facing = -1;
        }
      }

      // Obstacle collisions
      let onRail = false;
      let onRamp = false;
      let onLedge = false;

      for (const obs of obstacles) {
        if (obs.kind === 'rail') {
          const withinX = player.x >= obs.x - 10 && player.x <= obs.x + obs.width + 10;
          const fallingOntoRail =
            player.vy >= -40 && prevY <= obs.y + 12 && player.y >= obs.y - 6;
          if (
            withinX &&
            (fallingOntoRail || (player.grinding && player.grindRailId === obs.id))
          ) {
            const wasGrinding = player.grinding;
            player.y = obs.y;
            player.vy = 0;
            player.grinding = true;
            player.grounded = true;
            player.doubleJumpAvailable = true;
            player.grindRailId = obs.id;
            player.activeAirTrick = null;
            player.spinAngle = 0;
            player.recentSpecificTrick = 'GRIND';
            player.recentSpecificTimer = 0.5;
            onRail = true;

            if (!wasGrinding) {
              registerTrick('GRIND', 'Soul Grind', 140);
              soundFX.land(false);
              addCallout(player.x, player.y - 54, 'SOUL GRIND!', '#FACC15', 1);
            }
            if (
              !wasGrinding ||
              duelRoundRef.current?.requiredSequence[stats.duelSeqIndex] === 'GRIND'
            ) {
              advanceDuelSequence('GRIND');
            }
            // Continuous grind sparks & score
            stats.score += 120 * stats.comboMultiplier * dt;
            player.trickFlowTimer = 0.7;
            soundFX.grindTick();
            if (Math.random() < 0.65) {
              spawnParticles(player.x - player.facing * 8, player.y + 2, 2, '#FACC15', 'spark', 150);
            }
          }
        } else if (obs.kind === 'ledge') {
          const topY = obs.y - obs.height;
          const withinTopX = player.x >= obs.x - 10 && player.x <= obs.x + obs.width + 10;
          const landingOnTop =
            player.vy >= -60 && prevY <= topY + 24 && player.y >= topY - 6;
          if (withinTopX && landingOnTop) {
            if (!player.grounded && player.vy > 180) {
              soundFX.land(player.vy > 520);
              player.squashX = 1.22;
              player.squashY = 0.78;
              spawnParticles(player.x, topY, 5, '#CBD5E1', 'dust', 95);
            }
            player.y = topY;
            player.vy = 0;
            player.grounded = true;
            player.doubleJumpAvailable = true;
            player.activeAirTrick = null;
            player.spinAngle = 0;
            onLedge = true;

            // Grindable cyan coping on the 5 ft ledge & 20 ft crest deck
            const nearLip =
              player.x - obs.x < 28 || obs.x + obs.width - player.x < 28;
            const wantsCopingGrind =
              Boolean(obs.grindable) && (grindHeld || (nearLip && Math.abs(player.vx) > 150));
            if (wantsCopingGrind) {
              const wasGrinding = player.grinding;
              player.grinding = true;
              player.grindRailId = obs.id;
              player.recentSpecificTrick = 'GRIND';
              player.recentSpecificTimer = 0.5;
              onRail = true;
              if (!wasGrinding) {
                registerTrick('GRIND', 'Coping Grind', 130);
                addCallout(player.x, player.y - 52, 'COPING GRIND!', '#5EEAD4', 0.98);
              }
              if (
                !wasGrinding ||
                duelRoundRef.current?.requiredSequence[stats.duelSeqIndex] === 'GRIND'
              ) {
                advanceDuelSequence('GRIND');
              }
              stats.score += 105 * stats.comboMultiplier * dt;
              player.trickFlowTimer = 0.65;
              if (Math.random() < 0.55) {
                spawnParticles(player.x - player.facing * 8, topY + 2, 2, '#5EEAD4', 'spark', 135);
              }
            }
          } else if (
            player.y > topY + 22 &&
            player.y <= obs.y + 4 &&
            player.x > obs.x - 12 &&
            player.x < obs.x + obs.width + 12
          ) {
            // Solid vertical face on the 5 ft concrete ledge / crest deck
            if (player.x < obs.x + obs.width * 0.5) {
              player.x = obs.x - 12;
              player.vx = Math.min(0, player.vx);
            } else {
              player.x = obs.x + obs.width + 12;
              player.vx = Math.max(0, player.vx);
            }
          }
        } else if (obs.kind === 'ramp') {
          if (player.x >= obs.x && player.x <= obs.x + obs.width) {
            const t =
              obs.direction === 'right'
                ? (player.x - obs.x) / obs.width
                : 1 - (player.x - obs.x) / obs.width;
            const surfaceY = obs.y - t * obs.height;
            if (player.y >= surfaceY - 10 && prevY <= surfaceY + 28 && player.vy >= -120) {
              player.y = surfaceY;
              player.vy = 0;
              player.grounded = true;
              player.doubleJumpAvailable = true;
              onRamp = true;

              // Downhill gravity boost on steep 20 ft (18.5°) spillway drop-ins!
              if (obs.height >= 150) {
                const slopeDir = obs.direction === 'left' ? 1 : -1;
                player.vx += slopeDir * 310 * dt;
                const maxDropSpeed = maxSpeed * 1.24;
                player.vx = Math.max(-maxDropSpeed, Math.min(maxDropSpeed, player.vx));
              }

              // Launch smoothly off the lip when riding fast up the ramp
              const movingUpRamp =
                (obs.direction === 'right' && player.vx > 200 && t > 0.88) ||
                (obs.direction === 'left' && player.vx < -200 && t > 0.88);
              if (movingUpRamp) {
                player.vy = -Math.max(460, Math.abs(player.vx) * 0.96) * springsBonus;
                player.grounded = false;
                player.squashX = 0.82;
                player.squashY = 1.22;
                player.trickFlowTimer = 0.85;
                soundFX.ollie();
                addCallout(player.x, player.y - 58, 'BIG AIR!', '#67E8F9', 1.05);
              }
            }
          }
        } else if (obs.kind === 'tire_stack') {
          const hitX = Math.abs(player.x - (obs.x + obs.width / 2)) < obs.width * 0.56;
          const hitY = player.y >= obs.y - obs.height - 6 && prevY <= obs.y - obs.height + 24;
          if (hitX && hitY && player.vy >= 0) {
            player.y = obs.y - obs.height - 4;
            player.vy = -obs.bouncePower * springsBonus;
            player.grounded = false;
            player.grinding = false;
            player.doubleJumpAvailable = true;
            player.squashX = 1.3;
            player.squashY = 0.72;
            player.trickFlowTimer = 1.1;
            soundFX.bounce();
            registerTrick('OLLIE', 'Tire Launch', 120);
            advanceDuelSequence('JUMP');
            spawnParticles(player.x, player.y + 8, 10, '#F97316', 'dust', 160);
            addCallout(player.x, player.y - 44, 'TIRE BOUNCE!', '#FACC15', 1);
          }
        } else if (obs.kind === 'scrap_hazard') {
          const inX = player.x > obs.x + 8 && player.x < obs.x + obs.width - 8;
          const onGround = player.y >= obs.y - 10 && !player.grinding;
          if (inX && onGround && player.hurtStunTimer <= 0) {
            player.hurtStunTimer = 0.85;
            player.vx *= 0.45;
            stats.comboCount = 0;
            stats.comboMultiplier = 1;
            shakeTimer = 0.22;
            shakeMag = 7;
            soundFX.bail();
            spawnParticles(player.x, player.y - 8, 12, '#EF4444', 'spark', 190);
            addCallout(player.x, player.y - 48, 'SCRAP SNAG!', '#EF4444', 1.05);
          }
        }
      }

      if (player.grinding && !onRail) {
        player.grinding = false;
        player.grindRailId = '';
        player.trickFlowTimer = 0.75;
      }

      // Ground landing
      if (!onRamp && !onRail && !onLedge && player.y >= GROUND_Y) {
        if (!player.grounded && player.vy > 180) {
          soundFX.land(player.vy > 520);
          player.squashX = 1.24;
          player.squashY = 0.76;
          spawnParticles(player.x, GROUND_Y, 6, '#CBD5E1', 'dust', 110);
        }
        player.y = GROUND_Y;
        player.vy = 0;
        player.grounded = true;
        player.doubleJumpAvailable = true;
        player.activeAirTrick = null;
        player.spinAngle = 0;

        if (mode === 'duel' && duelRoundRef.current && stats.duelRaceWinner === null) {
          const seq = duelRoundRef.current.requiredSequence;
          if (seq.length === 1) {
            stats.duelSeqIndex = 0;
          } else if (stats.duelSeqIndex > 0) {
            stats.duelGroundResetTimer += dt;
            if (stats.duelGroundResetTimer > 0.45) {
              stats.duelSeqIndex = 0;
              stats.duelArmTimer = 0;
              stats.duelGroundResetTimer = 0;
            }
          }
        }
      } else if (!onRamp && !onRail && !onLedge && player.y < GROUND_Y) {
        player.grounded = false;
        stats.duelGroundResetTimer = 0;
      }

      // Letter Token pickups (requires specific trick match!)
      const trickActive =
        player.grinding || player.activeAirTrick !== null || player.trickFlowTimer > 0;
      const pickupRadius = 42 + magnetBonus;

      for (const tok of letters) {
        if (tok.bounceTimer > 0) tok.bounceTimer = Math.max(0, tok.bounceTimer - dt);
        if (tok.collected) continue;
        const dx = player.x - tok.x;
        const dy = player.y - 26 - tok.y;
        if (dx * dx + dy * dy <= pickupRadius * pickupRadius) {
          const valid = matchesTrick(
            tok.requiredTrick,
            player.grinding,
            player.activeAirTrick,
            player.recentSpecificTrick,
            player.recentSpecificTimer,
            player.trickFlowTimer
          );
          if (valid) {
            tok.collected = true;
            stats.unlockedLetters.push(tok.char);
            const bonus = tok.isUpper ? 340 : 280;
            stats.score += bonus * stats.comboMultiplier;
            hitstopTimer = 0.036;
            shakeTimer = 0.14;
            shakeMag = 4;
            soundFX.unlockLetter(tok.isUpper);
            const burstColor = tok.isUpper ? '#FACC15' : '#14B8A6';
            spawnParticles(tok.x, tok.y, 16, burstColor, 'paint', 220);
            addCallout(
              tok.x,
              tok.y - 28,
              `UNLOCKED '${tok.char}'!`,
              burstColor,
              1.18
            );
          } else if (tok.bounceTimer <= 0) {
            tok.bounceTimer = 0.65;
            soundFX.lockedClank();
            addCallout(tok.x, tok.y - 32, trickLabelForLock(tok.requiredTrick), '#FCA5A5', 0.98);
          }
        }
      }

      // Live Skateboarding Dog AI & S.K.A.T.E. Letter Race in Duel Mode
      const activeDuelRound = duelRoundRef.current;
      if (mode === 'duel' && activeDuelRound && duelActiveRef.current) {
        if (dog.jumpCooldown > 0) dog.jumpCooldown -= dt;
        if (dog.trickTimer > 0) {
          dog.trickTimer -= dt;
          if (dog.activeTrick === 'FLIP' || dog.activeTrick === 'SPIN') {
            dog.flipAngle += (Math.PI * 2 * dt) / 0.45;
          }
          if (dog.trickTimer <= 0) {
            dog.activeTrick = null;
            dog.flipAngle = 0;
          }
        }

        // Dog navigates toward the active S.K.A.T.E. target letter (or shreds the 20 ft spillways after)
        const targetX =
          stats.duelRaceWinner === null
            ? activeDuelRound.targetX
            : duelCenterX + Math.sin(timeElapsed * 1.15) * 860;
        const targetY =
          stats.duelRaceWinner === null ? activeDuelRound.targetY : GROUND_Y - 140;

        const dxTarget = targetX - dog.x;
        if (Math.abs(dxTarget) > 16) {
          const desiredDir = dxTarget > 0 ? 1 : -1;
          dog.facing = desiredDir;
          dog.vx += (desiredDir * activeDuelRound.dogSpeed - dog.vx) * Math.min(1, dt * 5.2);
        }

        // Dog jumps onto rails / double-jumps for elevated letters
        const needsClimb = targetY < dog.y - 45;
        if (
          dog.grounded &&
          dog.jumpCooldown <= 0 &&
          (needsClimb || Math.abs(dxTarget) < 180)
        ) {
          dog.vy = -590;
          dog.grounded = false;
          dog.grinding = false;
          dog.grindRailId = '';
          dog.doubleJumpAvailable = true;
          dog.jumpCooldown = 0.65;
          dog.score += 90;
        } else if (
          !dog.grounded &&
          !dog.grinding &&
          dog.doubleJumpAvailable &&
          dog.vy > -70 &&
          targetY < dog.y - 35
        ) {
          dog.doubleJumpAvailable = false;
          dog.vy = -515;
          dog.activeTrick =
            activeDuelRound.requiredTrick === 'SPIN' ? 'SPIN' : 'FLIP';
          dog.trickTimer = 0.48;
          dog.score += 180;
          spawnParticles(dog.x, dog.y, 8, '#F97316', 'paint', 150);
        } else if (
          !dog.grounded &&
          !dog.grinding &&
          activeDuelRound.requiredTrick === 'SPIN' &&
          Math.abs(dxTarget) < 110 &&
          dog.activeTrick === null
        ) {
          dog.activeTrick = 'SPIN';
          dog.trickTimer = 0.45;
          dog.score += 170;
        }

        const prevDogY = dog.y;
        if (!dog.grinding) {
          dog.vy += 1480 * dt;
        } else {
          dog.vy = 0;
        }
        dog.x = Math.max(80, Math.min(duelArena.width - 80, dog.x + dog.vx * dt));
        dog.y += dog.vy * dt;

        let dogOnRail = false;
        let dogOnSurface = false;
        for (const obs of obstacles) {
          if (obs.kind === 'rail') {
            const withinX = dog.x >= obs.x - 8 && dog.x <= obs.x + obs.width + 8;
            const fallingOnto =
              dog.vy >= -30 && prevDogY <= obs.y + 12 && dog.y >= obs.y - 6;
            // Dog hops up higher ladder rails cleanly rather than camping on lower rungs
            const stayOnThisRail =
              targetY <= obs.y + 15 &&
              (targetY >= obs.y - 95 || dog.jumpCooldown > 0);
            if (
              withinX &&
              (fallingOnto || (dog.grinding && dog.grindRailId === obs.id)) &&
              (stayOnThisRail || !dog.grinding)
            ) {
              if (!dog.grinding) {
                dog.score += 120;
                if (targetY < obs.y - 60) {
                  dog.jumpCooldown = Math.min(dog.jumpCooldown, 0.14);
                }
              }
              dog.y = obs.y;
              dog.vy = 0;
              dog.grinding = true;
              dog.grounded = true;
              dog.doubleJumpAvailable = true;
              dog.grindRailId = obs.id;
              dog.activeTrick = 'GRIND';
              dogOnRail = true;
              dogOnSurface = true;
              dog.score += 95 * dt;
              if (Math.random() < 0.45) {
                spawnParticles(dog.x, dog.y + 2, 1, '#F97316', 'spark', 120);
              }
            }
          } else if (obs.kind === 'ledge') {
            const topY = obs.y - obs.height;
            const withinX = dog.x >= obs.x - 8 && dog.x <= obs.x + obs.width + 8;
            if (withinX && dog.vy >= -30 && prevDogY <= topY + 22 && dog.y >= topY - 6) {
              dog.y = topY;
              dog.vy = 0;
              dog.grounded = true;
              dog.doubleJumpAvailable = true;
              dogOnSurface = true;
            }
          } else if (obs.kind === 'ramp') {
            if (dog.x >= obs.x && dog.x <= obs.x + obs.width) {
              const t =
                obs.direction === 'right'
                  ? (dog.x - obs.x) / obs.width
                  : 1 - (dog.x - obs.x) / obs.width;
              const surfaceY = obs.y - t * obs.height;
              if (dog.y >= surfaceY - 8 && prevDogY <= surfaceY + 24 && dog.vy >= -80) {
                dog.y = surfaceY;
                dog.vy = 0;
                dog.grounded = true;
                dog.doubleJumpAvailable = true;
                dogOnSurface = true;
              }
            }
          } else if (obs.kind === 'tire_stack') {
            const hitX = Math.abs(dog.x - (obs.x + obs.width / 2)) < obs.width * 0.55;
            const hitY = dog.y >= obs.y - obs.height - 6 && prevDogY <= obs.y - obs.height + 24;
            if (hitX && hitY && dog.vy >= 0) {
              dog.y = obs.y - obs.height - 4;
              dog.vy = -obs.bouncePower;
              dog.grounded = false;
              dog.grinding = false;
              dog.doubleJumpAvailable = true;
              dog.score += 110;
            }
          }
        }
        if (dog.grinding && !dogOnRail) {
          dog.grinding = false;
          dog.grindRailId = '';
        }
        if (!dogOnSurface && dog.y >= GROUND_Y) {
          dog.y = GROUND_Y;
          dog.vy = 0;
          dog.grounded = true;
          dog.doubleJumpAvailable = true;
          dog.activeTrick = null;
          dog.flipAngle = 0;
        }

        // Check Race Capture of S.K.A.T.E. Target Letter!
        if (stats.duelRaceWinner === null) {
          const kDistSq =
            (player.x - activeDuelRound.targetX) ** 2 +
            (player.y - 26 - activeDuelRound.targetY) ** 2;
          if (kDistSq <= 54 * 54) {
            const seq = activeDuelRound.requiredSequence;
            let kittenQualified = false;
            if (seq.length === 1) {
              const onlyStep = seq[0];
              if (onlyStep === 'GRIND') {
                kittenQualified = player.grinding;
              } else if (onlyStep === 'SPIN') {
                kittenQualified =
                  player.activeAirTrick === 'SPIN_360' || player.activeAirTrick === 'GRAB';
              } else if (onlyStep === 'FLIP') {
                kittenQualified = player.activeAirTrick === 'KICK_BLADE';
              }
            } else {
              // Ordered multi-step trick chain ('T': FLIP->GRIND->JUMP, 'E': JUMP->SPIN->GRIND->FLIP)
              const finalStep = seq[seq.length - 1];
              const finalActive =
                finalStep === 'FLIP'
                  ? player.activeAirTrick === 'KICK_BLADE' || stats.duelArmTimer > 0
                  : !player.grounded || stats.duelArmTimer > 0;
              kittenQualified = stats.duelSeqIndex >= seq.length && finalActive;
            }

            if (kittenQualified) {
              stats.duelRaceWinner = 'kitten';
              stats.score += 650;
              hitstopTimer = 0.045;
              shakeTimer = 0.2;
              shakeMag = 6;
              soundFX.roundWin();
              spawnParticles(activeDuelRound.targetX, activeDuelRound.targetY, 24, '#84CC16', 'paint', 250);
              addCallout(
                activeDuelRound.targetX,
                activeDuelRound.targetY - 36,
                `KITTEN CLAIMED '${activeDuelRound.targetLetter}'! +650`,
                '#84CC16',
                1.25
              );
            } else if (Math.random() < 0.12) {
              const hint =
                seq.length === 1
                  ? `${seq[0]} ONLY!`
                  : `NEED: ${seq.slice(stats.duelSeqIndex).join(' → ')}`;
              addCallout(
                activeDuelRound.targetX,
                activeDuelRound.targetY - 34,
                hint,
                '#FCA5A5',
                0.98
              );
            }
          }

          if (stats.duelRaceWinner === null) {
            const dDistSq =
              (dog.x - activeDuelRound.targetX) ** 2 +
              (dog.y - 26 - activeDuelRound.targetY) ** 2;
            const seq = activeDuelRound.requiredSequence;
            const dogFinalStep = seq[seq.length - 1];
            const dogHasTrick =
              (dogFinalStep === 'GRIND' && dog.grinding) ||
              (dogFinalStep === 'FLIP' && (dog.activeTrick === 'FLIP' || !dog.grounded)) ||
              (dogFinalStep === 'SPIN' && (dog.activeTrick === 'SPIN' || !dog.grounded)) ||
              (dogFinalStep === 'JUMP' && !dog.grounded);
            if (dDistSq <= 48 * 48 && dogHasTrick) {
              stats.duelRaceWinner = 'dog';
              dog.score += 450;
              soundFX.roundLose();
              spawnParticles(activeDuelRound.targetX, activeDuelRound.targetY, 20, '#EF4444', 'paint', 210);
              addCallout(
                activeDuelRound.targetX,
                activeDuelRound.targetY - 36,
                `DOG GRABBED '${activeDuelRound.targetLetter}'!`,
                '#EF4444',
                1.2
              );
            }
          }
        }
      }

      // Spray Can pickups (always collectable!)
      const canRadius = 38 + magnetBonus;
      for (const can of cans) {
        if (can.collected) continue;
        const dx = player.x - can.x;
        const dy = player.y - 24 - can.y;
        if (dx * dx + dy * dy <= canRadius * canRadius) {
          can.collected = true;
          stats.cansCollected += can.value;
          stats.score += 100 * can.value;
          soundFX.collectCan();
          spawnParticles(can.x, can.y, 12, can.color, 'paint', 180);
          addCallout(
            can.x,
            can.y - 24,
            `+${can.value} SPRAY CAN`,
            can.color,
            1.0
          );
        }
      }

      // Update particles & callouts
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        p.vy += (p.kind === 'paint' ? 240 : 480) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.life -= dt;
        if (c.life <= 0) {
          callouts.splice(i, 1);
          continue;
        }
        c.y -= 34 * dt;
      }

      // Camera follow
      if (mode === 'course') {
        const targetCamX = Math.max(0, Math.min(levelConfig.length - VIRTUAL_W + 120, player.x - 320));
        cameraX += (targetCamX - cameraX) * Math.min(1, dt * 8);
      } else {
        const targetCamX = Math.max(0, Math.min(duelArena.width - VIRTUAL_W, player.x - VIRTUAL_W * 0.5));
        cameraX += (targetCamX - cameraX) * Math.min(1, dt * 7);
      }

      // Finish line -> Junkyard Dog Shop & Billboard
      if (mode === 'course' && !stats.completed && player.x >= levelConfig.length - 170) {
        stats.completed = true;
        pushHud(true);

        // Check if bonus word letters were unlocked
        const upperUnlocked = new Set(stats.unlockedLetters.map((c) => c.toUpperCase()));
        const bonusWordHit = levelConfig.bonusWord
          .split('')
          .every((ch) => upperUnlocked.has(ch));

        callbacksRef.current.onLevelComplete({
          levelNumber: levelConfig.levelNumber,
          levelName: levelConfig.name,
          score: Math.round(stats.score),
          bestCombo: stats.bestCombo,
          tricksLanded: stats.tricksLanded,
          cansCollected: stats.cansCollected + (bonusWordHit ? 3 : 0),
          unlockedLetters: [...stats.unlockedLetters],
          bonusWordHit,
        });
      }

      justPressed.clear();
      vInput?.queuedPresses.clear();
      pushHud(false);
    };

    const drawWorld = () => {
      if (mode === 'duel') {
        drawSpillwaySkyAndParallax(ctx, VIRTUAL_W, VIRTUAL_H, GROUND_Y, cameraX, timeElapsed);
      } else {
        drawCourseSpillwayBackdrop(
          ctx,
          levelConfig.levelNumber,
          VIRTUAL_W,
          VIRTUAL_H,
          GROUND_Y,
          cameraX,
          timeElapsed
        );
      }

      // Apply camera & screen shake
      ctx.save();
      const sx = shakeTimer > 0 ? (Math.random() * 2 - 1) * shakeMag : 0;
      const sy = shakeTimer > 0 ? (Math.random() * 2 - 1) * shakeMag : 0;
      ctx.translate(-cameraX + sx, sy);

      // Spillway Basin Concrete Apron (tiled for long courses, full cache for duel)
      const worldSpan = mode === 'course' ? levelConfig.length + 600 : duelArena.width + 200;
      if (mode === 'duel') {
        drawSpillwayFloor(ctx, worldSpan, GROUND_Y, VIRTUAL_H);
      } else {
        drawCourseSpillwayFloor(
          ctx,
          levelConfig.levelNumber,
          worldSpan,
          cameraX,
          VIRTUAL_W,
          GROUND_Y,
          VIRTUAL_H
        );
      }

      // Draw End-of-Level Junkyard Dog Shop & Overhead Billboard in Course Mode (Spillway Steel Style)
      if (mode === 'course') {
        const shopX = levelConfig.length - 360;
        // Brushed steel billboard I-beams + footing plates
        ctx.fillStyle = '#243B53';
        ctx.fillRect(shopX + 25, GROUND_Y - 315, 14, 315);
        ctx.fillRect(shopX + 295, GROUND_Y - 315, 14, 315);
        ctx.fillStyle = '#67E8F9';
        ctx.fillRect(shopX + 19, GROUND_Y - 5, 26, 5);
        ctx.fillRect(shopX + 289, GROUND_Y - 5, 26, 5);

        // Overhead Steel Billboard Frame (zero shadowBlur glow halo)
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.roundRect(shopX + 10, GROUND_Y - 325, 316, 130, 8);
        ctx.stroke();

        ctx.fillStyle = '#071525';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.roundRect(shopX + 10, GROUND_Y - 325, 316, 130, 8);
        ctx.fill();
        ctx.stroke();

        // Corner blueprint registration ticks on billboard frame
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(shopX + 18, GROUND_Y - 317);
        ctx.lineTo(shopX + 30, GROUND_Y - 317);
        ctx.moveTo(shopX + 18, GROUND_Y - 317);
        ctx.lineTo(shopX + 18, GROUND_Y - 305);
        ctx.moveTo(shopX + 318, GROUND_Y - 317);
        ctx.lineTo(shopX + 306, GROUND_Y - 317);
        ctx.moveTo(shopX + 318, GROUND_Y - 317);
        ctx.lineTo(shopX + 318, GROUND_Y - 305);
        ctx.stroke();

        // Render live player billboard wall surface, freehand strokes, and graffiti stencils!
        ctx.save();
        ctx.beginPath();
        ctx.rect(shopX + 16, GROUND_Y - 319, 304, 118);
        ctx.clip();
        ctx.translate(shopX + 16, GROUND_Y - 319);
        const curSurface = billboardSurfaceRef.current || 'panel';
        const curStrokes = billboardStrokesRef.current || [];
        const hasArt = billboardRef.current.length > 0 || curStrokes.length > 0;

        if (curSurface !== 'panel' || hasArt) {
          drawBillboardSurface(ctx, 304, 118, { surface: curSurface });
        }

        if (!hasArt) {
          ctx.fillStyle =
            curSurface === 'panel' ? 'rgba(186, 230, 253, 0.36)' : 'rgba(245, 239, 230, 0.65)';
          ctx.font = '700 18px "Bricolage Grotesque", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('JUNKYARD BILLBOARD', 152, 55);
          ctx.font = '500 13px "DM Sans", sans-serif';
          ctx.fillText('Turn in letters to paint here!', 152, 79);
        } else {
          // Under-layer freehand strokes
          for (const st of curStrokes) {
            if (st.under) {
              drawFreehandStroke(ctx, st, 304, 118);
            }
          }
          // Stencil / Graffiti letter pieces
          for (const piece of billboardRef.current) {
            drawGraffitiGlyph(
              ctx,
              piece.char,
              piece.style,
              piece.color,
              piece.x * 304,
              piece.y * 118,
              28 * piece.scale,
              piece.rotation,
              {
                shadedOutline: piece.shadedOutline,
                shadeColor: piece.shadeColor,
                overlap: piece.overlap,
              }
            );
          }
          // Over-layer freehand strokes
          for (const st of curStrokes) {
            if (!st.under) {
              drawFreehandStroke(ctx, st, 304, 118);
            }
          }
        }
        ctx.restore();

        // Concrete & steel Shop Shack below Billboard
        ctx.fillStyle = '#13273A';
        ctx.fillRect(shopX + 42, GROUND_Y - 140, 250, 140);
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.38)';
        ctx.lineWidth = 2;
        ctx.strokeRect(shopX + 42, GROUND_Y - 140, 250, 140);
        // Subtle architectural seam
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(shopX + 92, GROUND_Y - 140);
        ctx.lineTo(shopX + 92, GROUND_Y);
        ctx.moveTo(shopX + 242, GROUND_Y - 140);
        ctx.lineTo(shopX + 242, GROUND_Y);
        ctx.stroke();

        // Illuminated Spillway Awning
        ctx.fillStyle = '#0D9488';
        ctx.beginPath();
        ctx.moveTo(shopX + 28, GROUND_Y - 140);
        ctx.lineTo(shopX + 306, GROUND_Y - 140);
        ctx.lineTo(shopX + 292, GROUND_Y - 115);
        ctx.lineTo(shopX + 42, GROUND_Y - 115);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#67E8F9';
        ctx.fillRect(shopX + 28, GROUND_Y - 140, 278, 3);

        // Shop Counter Sign Plaque
        ctx.fillStyle = 'rgba(6, 18, 32, 0.9)';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(shopX + 77, GROUND_Y - 166, 180, 22, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#BAE6FD';
        ctx.font = '800 13px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText("DOG'S SCRAP SHOP", shopX + 167, GROUND_Y - 155);

        // Stylized Junkyard Dog waiting by the counter
        const dogX = shopX + 167;
        const dogY = GROUND_Y - 42;
        ctx.fillStyle = '#92400E';
        ctx.beginPath();
        ctx.roundRect(dogX - 24, dogY - 38, 48, 44, 12);
        ctx.fill();
        // Vest
        ctx.fillStyle = '#18181B';
        ctx.fillRect(dogX - 22, dogY - 20, 44, 24);
        // Bulldog head
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.arc(dogX, dogY - 46, 20, 0, Math.PI * 2);
        ctx.fill();
        // Snout & tusks
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.ellipse(dogX, dogY - 40, 12, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        // Beanie
        ctx.fillStyle = '#3F6212';
        ctx.beginPath();
        ctx.arc(dogX, dogY - 56, 17, Math.PI, 0);
        ctx.fill();
        // Spray can in paw
        ctx.fillStyle = '#14B8A6';
        ctx.fillRect(dogX + 22, dogY - 34, 10, 20);
      }

      // Draw Obstacles (unified Showdown blueprint spillway aesthetic across all modes)
      for (const obs of obstacles) {
        if (obs.x + obs.width < cameraX - 100 || obs.x > cameraX + VIRTUAL_W + 100) {
          continue;
        }
        if (obs.kind === 'ramp') {
          drawSpillwayRamp(ctx, obs);
        } else if (obs.kind === 'rail') {
          const tier =
            obs.heightTier ||
            (obs.y < GROUND_Y - 170 ? 'high' : obs.y < GROUND_Y - 105 ? 'mid' : 'low');
          drawSpillwayRail(ctx, obs, GROUND_Y, tier);
        } else if (obs.kind === 'tire_stack') {
          drawSpillwayTireStack(ctx, obs);
        } else if (obs.kind === 'ledge') {
          drawSpillwayLedge(ctx, obs);
        } else if (obs.kind === 'scrap_hazard') {
          drawSpillwayHazard(ctx, obs);
        }
      }

      // Draw Spray Paint Can Pickups
      for (const can of cans) {
        if (can.collected) continue;
        if (can.x < cameraX - 60 || can.x > cameraX + VIRTUAL_W + 60) continue;
        const bobY = can.y + Math.sin(timeElapsed * 4.2 + can.bobOffset) * 6;
        ctx.save();
        ctx.translate(can.x, bobY);
        // Glow halo
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();

        // Can cylinder
        ctx.fillStyle = can.color;
        ctx.strokeStyle = '#090B0E';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-9, -13, 18, 26, 3);
        ctx.fill();
        ctx.stroke();
        // Nozzle cap
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(-5, -18, 10, 5);
        ctx.fillStyle = '#090B0E';
        ctx.fillRect(-2, -16, 4, 2);
        // Label stripe
        ctx.fillStyle = '#18181B';
        ctx.fillRect(-8, -4, 16, 9);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = '700 8px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`+${can.value}`, 0, 3);
        ctx.restore();
      }

      // Draw Letter Tokens (Capital & Lowercase with specific trick tags!)
      const trickActive =
        player.grinding || player.activeAirTrick !== null || player.trickFlowTimer > 0;
      for (const tok of letters) {
        if (tok.collected) continue;
        if (tok.x < cameraX - 80 || tok.x > cameraX + VIRTUAL_W + 80) continue;

        const bobY =
          tok.y +
          Math.sin(timeElapsed * 3.6 + tok.bobOffset) * 6 -
          (tok.bounceTimer > 0 ? Math.sin(tok.bounceTimer * 16) * 8 : 0);

        const trickReady = matchesTrick(
          tok.requiredTrick,
          player.grinding,
          player.activeAirTrick,
          player.recentSpecificTrick,
          player.recentSpecificTimer,
          player.trickFlowTimer
        );

        const trickColor =
          tok.requiredTrick === 'GRIND'
            ? '#F97316'
            : tok.requiredTrick === 'FLIP'
            ? '#84CC16'
            : '#14B8A6';

        ctx.save();
        ctx.translate(tok.x, bobY);

        // Trick-lock ring
        const ringColor = tok.isUpper ? '#FACC15' : '#14B8A6';
        ctx.strokeStyle = trickReady ? '#84CC16' : trickColor;
        ctx.lineWidth = trickReady ? 4 : 2.5;
        ctx.setLineDash(trickReady ? [] : [6, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Token backing badge
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.fill();

        // Letter glyph
        ctx.fillStyle = ringColor;
        ctx.font = `800 26px "Bricolage Grotesque", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tok.char, 0, 1);

        // Specific required trick label above token
        ctx.fillStyle = trickReady ? '#BEF264' : trickColor;
        ctx.font = '800 10px "JetBrains Mono", monospace';
        ctx.fillText(trickReady ? 'READY!' : tok.requiredHint, 0, -33);
        ctx.restore();
      }

      // Draw Active S.K.A.T.E. Target Letter + Skateboarding Dog in Duel Mode
      const activeDuelRound = duelRoundRef.current;
      if (mode === 'duel' && activeDuelRound) {
        if (stats.duelRaceWinner === null) {
          const tx = activeDuelRound.targetX;
          const ty = activeDuelRound.targetY + Math.sin(timeElapsed * 4) * 6;
          const reqColor =
            activeDuelRound.requiredTrick === 'GRIND'
              ? '#F97316'
              : activeDuelRound.requiredTrick === 'FLIP'
              ? '#84CC16'
              : '#14B8A6';

          // Vertical height coordinate beacon line
          ctx.save();
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.36)';
          ctx.setLineDash([6, 6]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(tx, ty + 28);
          ctx.lineTo(tx, GROUND_Y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Ground coordinate target ring
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.48)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(tx, GROUND_Y + 2, 24, 6, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.translate(tx, ty);

          // Outer blueprint crosshair ticks
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.55)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-48, 0);
          ctx.lineTo(-34, 0);
          ctx.moveTo(34, 0);
          ctx.lineTo(48, 0);
          ctx.stroke();

          ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
          ctx.beginPath();
          ctx.arc(0, 0, 39 + Math.sin(timeElapsed * 6) * 4, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = reqColor;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, 29, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#061220';
          ctx.beginPath();
          ctx.arc(0, 0, 25, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FACC15';
          ctx.font = '800 32px "Bricolage Grotesque", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(activeDuelRound.targetLetter, 0, 2);

          const seqText =
            activeDuelRound.requiredSequence.length === 1
              ? `${activeDuelRound.requiredSequence[0]} ONLY`
              : activeDuelRound.requiredSequence.join(' → ');
          ctx.fillStyle = reqColor;
          ctx.font = '800 11px "JetBrains Mono", monospace';
          ctx.fillText(seqText, 0, -40);

          ctx.fillStyle = 'rgba(186, 230, 253, 0.9)';
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.fillText('CENTER TOP', 0, 42);
          ctx.restore();
        }

        // Draw Skateboarding Dog Opponent!
        ctx.save();
        ctx.translate(dog.x, dog.y);

        // Shadow
        const dogAir = Math.max(0, GROUND_Y - dog.y);
        const dogShadow = Math.max(0.35, 1 - dogAir / 320);
        ctx.save();
        ctx.translate(0, GROUND_Y - dog.y + 4);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 28 * dogShadow, 7 * dogShadow, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.scale(dog.facing, 1);
        ctx.rotate(dog.flipAngle);

        // Skateboard Deck & Wheels
        ctx.fillStyle = '#D97706';
        ctx.strokeStyle = '#090B0E';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-24, -10, 48, 6, 3);
        ctx.fill();
        ctx.stroke();
        // Skateboard wheels
        for (const wx of [-14, 14]) {
          ctx.fillStyle = '#F97316';
          ctx.beginPath();
          ctx.arc(wx, -2, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Bulldog legs & leather vest torso
        ctx.fillStyle = '#92400E';
        ctx.fillRect(-10, -24, 7, 14);
        ctx.fillRect(4, -24, 7, 14);

        ctx.fillStyle = '#18181B';
        ctx.strokeStyle = '#090B0E';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-15, -48, 30, 26, 8);
        ctx.fill();
        ctx.stroke();

        // Orange Bandana
        ctx.fillStyle = '#EA580C';
        ctx.beginPath();
        ctx.moveTo(-12, -48);
        ctx.lineTo(12, -48);
        ctx.lineTo(0, -37);
        ctx.closePath();
        ctx.fill();

        // Bulldog Head
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.arc(2, -57, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Snout & tusks
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.ellipse(9, -53, 8, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Green Beanie
        ctx.fillStyle = '#3F6212';
        ctx.beginPath();
        ctx.arc(1, -63, 14, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.restore();
      }

      // Draw Rollerblading Kitten!
      ctx.save();
      ctx.translate(player.x, player.y);

      // Ground shadow
      const distFromGround = Math.max(0, GROUND_Y - player.y);
      const shadowScale = Math.max(0.35, 1 - distFromGround / 320);
      ctx.save();
      ctx.translate(0, GROUND_Y - player.y + 4);
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 24 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Trick Flow aura ring when ready to unlock letters
      if (trickActive) {
        ctx.save();
        ctx.strokeStyle = 'rgba(132, 204, 22, 0.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -28, 36, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.scale(player.facing * player.squashX, player.squashY);
      ctx.rotate(player.spinAngle * player.facing);
      if (player.activeAirTrick === 'GRAB') {
        ctx.rotate(-0.22);
      } else if (player.activeAirTrick === 'KICK_BLADE') {
        ctx.rotate(0.28);
      }

      // Tail
      ctx.strokeStyle = skin.furPrimary;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-12, -24);
      ctx.quadraticCurveTo(
        -30,
        -30 + Math.sin(player.tailPhase) * 9,
        -34,
        -44 + Math.cos(player.tailPhase) * 7
      );
      ctx.stroke();

      // Inline Rollerblades (chassis + glowing wheels!)
      const drawBlade = (bx: number, by: number, tilt: number) => {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(tilt);
        // Boot
        ctx.fillStyle = skin.skateColor;
        ctx.strokeStyle = '#090B0E';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-10, -14, 20, 10, 3);
        ctx.fill();
        ctx.stroke();
        // Frame
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(-11, -5, 22, 3);
        // 3 inline wheels
        for (const wx of [-7, 0, 7]) {
          ctx.fillStyle = skin.accentColor;
          ctx.beginPath();
          ctx.arc(wx, 0, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090B0E';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.restore();
      };

      if (player.activeAirTrick === 'KICK_BLADE') {
        drawBlade(-14, -10, -0.5);
        drawBlade(16, -24, 0.45);
      } else if (player.grinding) {
        drawBlade(-9, -3, -0.15);
        drawBlade(10, -3, 0.15);
      } else {
        drawBlade(-8, -3, 0);
        drawBlade(9, -3, 0);
      }

      // Legs & Hoodie Body
      ctx.fillStyle = skin.furPrimary;
      ctx.fillRect(-9, -22, 6, 12);
      ctx.fillRect(3, -22, 6, 12);

      // Skate hoodie torso
      ctx.fillStyle = skin.skateColor;
      ctx.strokeStyle = '#090B0E';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-13, -40, 26, 22, 7);
      ctx.fill();
      ctx.stroke();

      // Kitten Head
      ctx.fillStyle = skin.furPrimary;
      ctx.beginPath();
      ctx.arc(2, -50, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Belly/Cheek fur patch
      ctx.fillStyle = skin.furSecondary;
      ctx.beginPath();
      ctx.ellipse(7, -46, 7, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cat Ears poking out of helmet
      ctx.fillStyle = skin.furPrimary;
      ctx.beginPath();
      ctx.moveTo(-7, -59);
      ctx.lineTo(-12, -71);
      ctx.lineTo(-1, -63);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(5, -61);
      ctx.lineTo(10, -73);
      ctx.lineTo(14, -59);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Skate Helmet
      ctx.fillStyle = skin.helmetColor;
      ctx.beginPath();
      ctx.arc(1, -54, 14.5, Math.PI * 1.05, Math.PI * 1.98);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Skate Goggles
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#090B0E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(3, -55, 11, 7, 3);
      ctx.fill();
      ctx.stroke();

      ctx.restore(); // end player

      // Particles (no per-particle save/restore for smooth 60fps)
      if (particles.length > 0) {
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Floating Callouts
      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, (c.life / c.maxLife) * 1.3);
        ctx.font = `800 ${Math.round(16 * c.scale)}px "Bricolage Grotesque", sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090B0E';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore(); // end camera

      // Offscreen directional arrow toward CENTER TOP target letter in the larger 2800px spillway arena
      if (mode === 'duel' && activeDuelRound && stats.duelRaceWinner === null) {
        const screenTx = activeDuelRound.targetX - cameraX;
        if (screenTx < 40 || screenTx > VIRTUAL_W - 40) {
          const isLeft = screenTx < 40;
          const ax = isLeft ? 64 : VIRTUAL_W - 64;
          const ay = Math.max(96, Math.min(VIRTUAL_H - 96, activeDuelRound.targetY + 12));
          ctx.save();
          ctx.translate(ax, ay);
          ctx.fillStyle = 'rgba(6, 18, 32, 0.9)';
          ctx.strokeStyle = '#67E8F9';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-42, -19, 84, 38, 8);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#FACC15';
          ctx.font = '800 13px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            isLeft ? `◀ '${activeDuelRound.targetLetter}'` : `'${activeDuelRound.targetLetter}' ▶`,
            0,
            -4
          );
          ctx.fillStyle = '#BAE6FD';
          ctx.font = '700 8px "JetBrains Mono", monospace';
          ctx.fillText('CENTER TOP', 0, 10);
          ctx.restore();
        }
      }
    };

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      if (!pausedRef.current) {
        stepSimulation(dt);
      }
      drawWorld();
      rafId = requestAnimationFrame(tick);
    };

    pushHud(true);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [mode, levelConfig, kittenId, skateUpgrades]);

  return (
    <canvas
      ref={canvasRef}
      width={VIRTUAL_W}
      height={VIRTUAL_H}
      className="w-full h-full object-contain block"
    />
  );
};

export const SkateCanvas = React.memo(SkateCanvasInner);
