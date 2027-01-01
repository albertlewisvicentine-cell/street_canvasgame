import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Crown,
  Flame,
  Lock,
  Play,
  RotateCcw,
  Trophy,
  Zap,
} from 'lucide-react';
import { soundFX } from '../game/audio';
import { SNAKE_ZONES, SnakeCamMode, SnakeRaceSnapshot } from '../game/snakeRun/types';
import { DuelDifficulty } from '../game/types';

const SKATE_LETTERS = ['S', 'K', 'A', 'T', 'E'] as const;
const SKATE_CHALLENGE_COSTS = [5, 5, 5, 5, 5] as const;

function getChallengeCost(roundIndex: number): number {
  return SKATE_CHALLENGE_COSTS[Math.max(0, Math.min(roundIndex, SKATE_CHALLENGE_COSTS.length - 1))];
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

const DIFFICULTY_META: Record<
  DuelDifficulty,
  { label: string; minRequired: number; parLabel: string; summary: string }
> = {
  easy: {
    label: 'Easy',
    minRequired: 3,
    parLabel: '~3:20 dog pace',
    summary: '3/5 letters min to win',
  },
  medium: {
    label: 'Medium',
    minRequired: 4,
    parLabel: '~3:00 dog pace',
    summary: '4/5 letters min to win',
  },
  hard: {
    label: 'Hard',
    minRequired: 5,
    parLabel: '~2:46 dog pace',
    summary: '5/5 to win +6 Cans',
  },
};

interface SkateDuelOverlayProps {
  sprayCans: number;
  recordedChallengeLetters: string[];
  snapshot: SnakeRaceSnapshot;
  roundActive: boolean;
  difficulty: DuelDifficulty;
  cameraMode: SnakeCamMode;
  onDifficultyChange: (diff: DuelDifficulty) => void;
  onTargetLetterChange: (letter: string) => void;
  onToggleCamera: () => void;
  onSetRoundActive: (active: boolean) => void;
  onTriggerRoundReset: () => void;
  onRecordChallengeLetter: (letter: string) => void;
  onSpendChallengeCans: (cost: number) => void;
  onDuelFinished: (
    wonShowdown: boolean,
    playerTotalScore: number,
    unlockedWildStyle: boolean,
    collectedCount: number
  ) => void;
  onExitToShop: () => void;
}

export const SkateDuelOverlay: React.FC<SkateDuelOverlayProps> = ({
  sprayCans,
  recordedChallengeLetters,
  snapshot,
  roundActive,
  difficulty,
  cameraMode,
  onDifficultyChange,
  onTargetLetterChange,
  onToggleCamera,
  onSetRoundActive,
  onTriggerRoundReset,
  onRecordChallengeLetter,
  onSpendChallengeCans,
  onDuelFinished,
  onExitToShop,
}) => {
  const [roundIdx, setRoundIdx] = useState(0);
  const [letterOwners, setLetterOwners] = useState<Array<'pending' | 'kitten' | 'dog'>>([
    'pending',
    'pending',
    'pending',
    'pending',
    'pending',
  ]);
  const [roundPlayerScores, setRoundPlayerScores] = useState<number[]>([0, 0, 0, 0, 0]);
  const [sessionCansSpent, setSessionCansSpent] = useState(0);
  const [phase, setPhase] = useState<'READY' | 'SKATING' | 'ROUND_RESULT' | 'MATCH_END'>('READY');
  const [lastRoundMsg, setLastRoundMsg] = useState('');
  const [lastRoundWon, setLastRoundWon] = useState(false);
  const [finishTimeSec, setFinishTimeSec] = useState(0);
  const [showGoFlash, setShowGoFlash] = useState(false);

  const recordedRoundRef = useRef<number>(-1);
  const finishTimerRef = useRef<number | null>(null);
  const prevCountdownRef = useRef<number>(3);

  const targetLetter = SKATE_LETTERS[Math.min(roundIdx, SKATE_LETTERS.length - 1)];
  const minRequired = DIFFICULTY_META[difficulty].minRequired;
  const kittenCollectedCount = letterOwners.filter((o) => o === 'kitten').length;

  const currentRoundCost = getChallengeCost(roundIdx);
  const entryCost = getChallengeCost(0);
  const isLastRound = roundIdx >= SKATE_LETTERS.length - 1;
  const nextLetter = !isLastRound ? SKATE_LETTERS[roundIdx + 1] : null;
  const nextRoundCost = nextLetter ? getChallengeCost(roundIdx + 1) : 0;

  const canAffordSelected = sprayCans >= currentRoundCost;
  const canAffordRetry = sprayCans >= currentRoundCost;
  const canAffordAdvance = isLastRound || sprayCans >= nextRoundCost;

  // Keep 3D finish gantry trophy letter synced with selected round
  useEffect(() => {
    onTargetLetterChange(targetLetter);
  }, [targetLetter, onTargetLetterChange]);

  // Brief "GO!" flash right after 3-2-1 countdown hits zero
  useEffect(() => {
    if (phase === 'SKATING' && prevCountdownRef.current > 0 && snapshot.countdown === 0) {
      setShowGoFlash(true);
      const t = window.setTimeout(() => setShowGoFlash(false), 750);
      prevCountdownRef.current = 0;
      return () => window.clearTimeout(t);
    }
    prevCountdownRef.current = snapshot.countdown;
  }, [phase, snapshot.countdown]);

  // Clear pending finish timer on unmount
  useEffect(() => {
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
    };
  }, []);

  // Immediately record winner and transition to Round Result modal after short celebration beat
  useEffect(() => {
    if (phase !== 'SKATING' || !roundActive || snapshot.raceWinner === null) return;
    if (recordedRoundRef.current === roundIdx) return;

    recordedRoundRef.current = roundIdx;
    const winner = snapshot.raceWinner;
    const elapsed = snapshot.elapsedSec;
    const roundScore = snapshot.score;
    const tricks = snapshot.tricksLanded;

    setFinishTimeSec(elapsed);
    setRoundPlayerScores((prev) => {
      const next = [...prev];
      next[roundIdx] = roundScore;
      return next;
    });
    setLetterOwners((prev) => {
      const next = [...prev];
      next[roundIdx] = winner;
      return next;
    });

    if (winner === 'kitten') {
      onRecordChallengeLetter(targetLetter);
      setLastRoundWon(true);
      setLastRoundMsg(
        `Crossed the Flood Spillway first in ${formatClock(elapsed)} with ${tricks} boost trick${tricks === 1 ? '' : 's'} to claim '${targetLetter}'!`
      );
    } else {
      setLastRoundWon(false);
      setLastRoundMsg(
        `Butch the Skateboarding Dog crossed the Flood Spillway gantry first ahead of you (${formatClock(elapsed)}). Chain more ramp & rail boosts to take '${targetLetter}'!`
      );
    }

    finishTimerRef.current = window.setTimeout(() => {
      onSetRoundActive(false);
      setPhase('ROUND_RESULT');
    }, 1250);
  }, [
    phase,
    roundActive,
    snapshot.raceWinner,
    snapshot.elapsedSec,
    snapshot.score,
    snapshot.tricksLanded,
    roundIdx,
    targetLetter,
    onRecordChallengeLetter,
    onSetRoundActive,
  ]);

  const selectLetterChallenge = (idx: number) => {
    const safeIdx = Math.max(0, Math.min(idx, SKATE_LETTERS.length - 1));
    soundFX.unlock();
    soundFX.ollie();
    setRoundIdx(safeIdx);
  };

  const launchRace = (idx: number, diffOverride?: DuelDifficulty) => {
    const cost = getChallengeCost(idx);
    if (sprayCans < cost) {
      soundFX.lockedClank();
      return;
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    recordedRoundRef.current = -1;
    prevCountdownRef.current = 3;
    setShowGoFlash(false);

    if (diffOverride) onDifficultyChange(diffOverride);
    onSpendChallengeCans(cost);
    setSessionCansSpent((c) => c + cost);
    setRoundIdx(idx);
    setLetterOwners((prev) => {
      const next = [...prev];
      next[idx] = 'pending';
      return next;
    });
    soundFX.unlock();
    soundFX.ollie();
    onTriggerRoundReset();
    onSetRoundActive(true);
    setPhase('SKATING');
  };

  const finishMatch = () => {
    const finalKittenCount = letterOwners.filter((o) => o === 'kitten').length;
    const wonShowdown = finalKittenCount >= minRequired;
    const unlockedWildStyle = finalKittenCount === 5;
    const finalScore = roundPlayerScores.reduce((sum, s) => sum + s, 0);
    setPhase('MATCH_END');
    onDuelFinished(wonShowdown, finalScore, unlockedWildStyle, finalKittenCount);
  };

  const advanceRound = () => {
    if (isLastRound) {
      finishMatch();
      return;
    }
    launchRace(roundIdx + 1);
  };

  const retryRound = () => {
    setRoundPlayerScores((prev) => {
      const next = [...prev];
      next[roundIdx] = 0;
      return next;
    });
    launchRace(roundIdx);
  };

  const openLetterPickerFromResult = () => {
    onSetRoundActive(false);
    setPhase('READY');
  };

  const restartMatch = () => {
    recordedRoundRef.current = -1;
    setRoundIdx(0);
    setLetterOwners(['pending', 'pending', 'pending', 'pending', 'pending']);
    setRoundPlayerScores([0, 0, 0, 0, 0]);
    setSessionCansSpent(0);
    onTriggerRoundReset();
    onSetRoundActive(false);
    setPhase('READY');
  };

  useEffect(() => {
    if (phase !== 'READY' && phase !== 'ROUND_RESULT') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (phase === 'READY') {
          if (canAffordSelected) launchRace(roundIdx);
        } else if (canAffordAdvance) {
          advanceRound();
        }
      } else if (phase === 'ROUND_RESULT' && e.code === 'KeyR') {
        e.preventDefault();
        if (canAffordRetry) retryRound();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const gapAhead = snapshot.gapMeters >= 0;
  const gapText =
    snapshot.gapMeters === 0
      ? 'Even'
      : gapAhead
      ? `+${snapshot.gapMeters}m`
      : `${snapshot.gapMeters}m`;

  const visorTilt = Math.max(-9, Math.min(9, snapshot.playerBankDeg * 0.45));

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between overflow-hidden">
      {/* Subtle First-Person Helmet Visor Peripheral Frame (never blocks central sightline) */}
      {phase === 'SKATING' && cameraMode === 'helmet' && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-10 transition-transform duration-75"
          style={{
            boxShadow: 'inset 0 26px 48px -18px rgba(8,10,14,0.82), inset 0 -22px 44px -20px rgba(8,10,14,0.68), inset 24px 0 42px -22px rgba(8,10,14,0.65), inset -24px 0 42px -22px rgba(8,10,14,0.65)',
          }}
        >
          <div
            className="absolute inset-x-0 top-0 h-5 bg-[#090B0F]/75 rounded-b-[48%]"
            style={{ transform: `rotate(${visorTilt * 0.15}deg)` }}
          />
          <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[10px] font-mono-num tracking-wider text-[#94A3B8]/55 uppercase">
            <span>HELMET CAM</span>
            <span>C TO SWITCH VIEW</span>
          </div>
        </div>
      )}

      {/* Top Compact Edge Race HUD (solid translucent surface, zero backdrop-blur) */}
      <div className="relative z-20 pointer-events-auto shrink-0 max-w-6xl w-full mx-auto px-3 pt-2.5 sm:pt-3">
        <div className="bg-[#0E1117]/90 border border-[#2C3340] rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 shadow-lg">
          {/* Left: S.K.A.T.E. Letters & Race Clock */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1 font-display font-extrabold text-sm">
              {SKATE_LETTERS.map((ltr, i) => {
                const owner = letterOwners[i];
                return (
                  <span
                    key={ltr}
                    className={`w-6 h-6 rounded flex items-center justify-center border text-xs ${
                      owner === 'kitten'
                        ? 'bg-[#84CC16]/20 border-[#84CC16] text-[#84CC16]'
                        : owner === 'dog'
                        ? 'bg-[#EF4444]/15 border-[#EF4444]/60 text-[#EF4444]'
                        : i === roundIdx
                        ? 'bg-[#FACC15]/20 border-[#FACC15] text-[#FACC15]'
                        : 'bg-[#181C24] border-[#2C3340] text-[#475569]'
                    }`}
                  >
                    {ltr}
                  </span>
                );
              })}
            </div>

            <div className="text-xs leading-tight">
              <div className="font-mono-num font-bold text-[#F5EFE6] text-sm">
                {formatClock(snapshot.elapsedSec)}
                <span className="text-[#64748B] font-normal text-xs"> · {snapshot.zoneName}</span>
              </div>
              <div className="text-[11px] text-[#94A3B8] font-mono-num">
                Target &apos;{targetLetter}&apos; ·{' '}
                <span className={gapAhead ? 'text-[#84CC16] font-bold' : 'text-[#F97316] font-bold'}>
                  {gapText}
                </span>{' '}
                vs Dog · Cans <span className="text-[#14B8A6] font-bold">{sprayCans}</span>
              </div>
            </div>
          </div>

          {/* Center: 3-Zone Head-to-Head Track Progress Bar */}
          {phase === 'SKATING' && (
            <div className="hidden md:flex flex-col gap-1 min-w-[240px] flex-1 max-w-[340px]">
              <div className="flex items-center justify-between text-[10px] font-mono-num text-[#94A3B8]">
                {SNAKE_ZONES.map((z) => (
                  <span
                    key={z.id}
                    className={snapshot.zoneId === z.id ? 'text-[#FACC15] font-bold' : ''}
                  >
                    {z.id === 'canyon' ? 'Canyon' : z.id === 'viaduct' ? 'Viaduct' : 'Spillway'}
                  </span>
                ))}
              </div>
              <div className="relative h-2 bg-[#1D232E] rounded-full border border-[#2C3340]">
                <div className="absolute left-[34%] top-0 bottom-0 w-px bg-[#475569]" />
                <div className="absolute left-[67%] top-0 bottom-0 w-px bg-[#475569]" />
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#F97316] border border-[#090B0F]"
                  style={{ left: `${Math.round(snapshot.dogPct * 100)}%` }}
                  title="Butch the Dog"
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#84CC16] border border-white shadow"
                  style={{ left: `${Math.round(snapshot.playerPct * 100)}%` }}
                  title="You"
                />
              </div>
            </div>
          )}

          {/* Right: Speed, Boost Meter, Camera Toggle & Exit */}
          <div className="flex items-center gap-2.5">
            {phase === 'SKATING' && (
              <>
                <div className="text-right font-mono-num leading-tight">
                  <div className="text-sm font-extrabold text-[#F5EFE6]">
                    {snapshot.speedMph} <span className="text-[10px] text-[#94A3B8]">MPH</span>
                  </div>
                  <div className="flex items-center gap-1 justify-end">
                    <Zap
                      className={`w-3 h-3 ${
                        snapshot.boostActive ? 'text-[#FACC15]' : 'text-[#14B8A6]'
                      }`}
                    />
                    <div className="w-14 h-1.5 bg-[#1D232E] rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-100 ${
                          snapshot.boostActive ? 'bg-[#FACC15]' : 'bg-[#14B8A6]'
                        }`}
                        style={{ width: `${snapshot.boostCharge}%` }}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onToggleCamera}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#1D232E] hover:bg-[#2A3342] border border-[#334155] text-xs font-semibold text-[#F5EFE6] cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>{cameraMode === 'helmet' ? 'Helmet' : 'Chase'}</span>
                  <span className="text-[10px] font-mono-num text-[#94A3B8]">C</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onExitToShop}
              className="px-2.5 py-1.5 rounded-md bg-[#232934] hover:bg-[#2F3746] text-xs font-semibold text-[#E2E8F0] cursor-pointer"
            >
              Shop
            </button>
          </div>
        </div>

        {/* Non-blocking trick boost toast / finish banner */}
        {phase === 'SKATING' && (snapshot.activeTrickLabel || snapshot.raceWinner) && (
          <div className="mt-2 flex justify-center pointer-events-none">
            <div className="bg-[#0E1117]/90 border border-[#FACC15]/70 rounded-lg px-3.5 py-1 font-display font-extrabold text-sm text-[#FACC15] tracking-wide">
              {snapshot.raceWinner === 'kitten'
                ? `FIRST TO '${targetLetter}'!`
                : snapshot.raceWinner === 'dog'
                ? `DOG REACHED '${targetLetter}' FIRST`
                : snapshot.activeTrickLabel}
            </div>
          </div>
        )}
      </div>

      {/* Center Countdown (3 - 2 - 1 - GO!) */}
      {phase === 'SKATING' && (snapshot.countdown > 0 || showGoFlash) && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="font-display font-extrabold text-7xl sm:text-8xl text-[#FACC15] drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]">
            {snapshot.countdown > 0 ? snapshot.countdown : 'GO!'}
          </div>
        </div>
      )}

      {/* Center Modal: Ready / Round Result / Match End */}
      {phase !== 'SKATING' && (
        <div className="pointer-events-auto relative z-30 m-auto my-2 max-w-xl w-[calc(100%-24px)] max-h-[calc(100vh-100px)] overflow-y-auto bg-[#15181E] border border-[#2C3340] rounded-xl p-4 sm:p-5 shadow-2xl space-y-3">
          {phase === 'READY' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#F97316]/15 text-[#F97316] shrink-0">
                    <Flame className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5EFE6]">
                      3D Snake Run S.K.A.T.E. Showdown
                    </h3>
                    <div className="text-xs text-[#94A3B8]">
                      3-Min Canyon-to-Spillway Race · Tricks Build Boost · First Wins Letter
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 bg-[#101318] border border-[#2C3340] rounded-lg px-2.5 py-1.5">
                  <div className="text-[10px] text-[#94A3B8]">Your Cans</div>
                  <div className="font-mono-num text-sm font-bold text-[#14B8A6]">{sprayCans}</div>
                </div>
              </div>

              {/* Selectable S.K.A.T.E. Letter Picker */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#94A3B8]">
                    Finish-Line Letter ({recordedChallengeLetters.length}/5 Saved)
                  </span>
                  <span className="text-[11px] font-mono-num text-[#F97316] font-bold">
                    &apos;{targetLetter}&apos; Fee: {currentRoundCost} Cans
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {SKATE_LETTERS.map((ltr, idx) => {
                    const selected = roundIdx === idx;
                    const cost = getChallengeCost(idx);
                    const affordable = sprayCans >= cost;
                    const wonInSession = letterOwners[idx] === 'kitten';
                    const recorded = recordedChallengeLetters.includes(ltr);
                    return (
                      <button
                        key={ltr}
                        type="button"
                        onClick={() => selectLetterChallenge(idx)}
                        className={`py-2 px-1.5 rounded-lg border text-center transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#F97316]/20 border-[#F97316] text-[#F5EFE6]'
                            : wonInSession || recorded
                            ? 'bg-[#84CC16]/10 border-[#84CC16]/50 text-[#84CC16] hover:border-[#84CC16]'
                            : 'bg-[#101318] border-[#2C3340] text-[#CBD5E1] hover:border-[#475569]'
                        }`}
                      >
                        <div className="font-display font-extrabold text-base leading-none">
                          {ltr}
                        </div>
                        <div
                          className={`font-mono-num text-[10px] mt-1 font-bold ${
                            affordable ? 'text-[#FACC15]' : 'text-[#EF4444]'
                          }`}
                        >
                          {recorded ? '✓ ' : ''}
                          {cost}c
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Difficulty Tier Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#94A3B8]">Rival Dog Pace</span>
                  <span className="text-[11px] text-[#FACC15] font-mono-num">
                    {DIFFICULTY_META[difficulty].label} ({DIFFICULTY_META[difficulty].parLabel})
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['easy', 'medium', 'hard'] as DuelDifficulty[]).map((modeKey) => {
                    const meta = DIFFICULTY_META[modeKey];
                    const selected = difficulty === modeKey;
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        onClick={() => onDifficultyChange(modeKey)}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#F97316]/15 border-[#F97316] text-[#F5EFE6]'
                            : 'bg-[#101318] border-[#2C3340] text-[#94A3B8] hover:border-[#475569]'
                        }`}
                      >
                        <div className="text-xs font-bold text-[#F5EFE6]">{meta.label}</div>
                        <div className="text-[11px] font-mono-num text-[#FACC15] mt-0.5">
                          {meta.summary}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Starting Camera Toggle */}
              <div className="flex items-center justify-between bg-[#101318] border border-[#2C3340] rounded-lg px-3 py-2 text-xs">
                <span className="text-[#94A3B8]">
                  Camera View <span className="text-[#64748B]">(press C mid-race to swap)</span>
                </span>
                <button
                  type="button"
                  onClick={onToggleCamera}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1F2530] hover:bg-[#2B3342] text-[#F5EFE6] font-semibold cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>{cameraMode === 'helmet' ? 'Helmet Cam' : 'Chase Cam'}</span>
                </button>
              </div>

              {!canAffordSelected && (
                <div className="bg-[#EF4444]/10 border border-[#EF4444]/40 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#FCA5A5] font-medium">
                    Need {currentRoundCost} Spray Cans to race for &apos;{targetLetter}&apos; (you
                    have {sprayCans}).
                  </span>
                  <button
                    type="button"
                    onClick={onExitToShop}
                    className="shrink-0 px-2.5 py-1 rounded bg-[#232934] hover:bg-[#2F3746] text-[#F5EFE6] font-semibold cursor-pointer"
                  >
                    Earn Cans
                  </button>
                </div>
              )}

              {/* Primary Race Starters */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canAffordSelected}
                  onClick={() => launchRace(roundIdx)}
                  className="flex-1 min-w-[210px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:bg-[#232934] disabled:text-[#64748B] text-[#111317] font-bold text-sm transition-colors cursor-pointer"
                >
                  {canAffordSelected ? (
                    <Play className="w-4 h-4 fill-current" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>
                    {canAffordSelected
                      ? `Race for '${targetLetter}' (${currentRoundCost} Cans · ${DIFFICULTY_META[difficulty].label})`
                      : `Need ${currentRoundCost} Cans for '${targetLetter}'`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!canAffordSelected}
                  onClick={() => launchRace(roundIdx, 'easy')}
                  className="px-3 py-2.5 rounded-lg bg-[#232934] hover:bg-[#2F3746] disabled:opacity-45 text-[#84CC16] text-xs font-bold cursor-pointer"
                >
                  Quick Easy ({currentRoundCost}c)
                </button>
                <button
                  type="button"
                  disabled={!canAffordSelected}
                  onClick={() => launchRace(roundIdx, 'hard')}
                  className="px-3 py-2.5 rounded-lg bg-[#232934] hover:bg-[#2F3746] disabled:opacity-45 text-[#FACC15] text-xs font-bold cursor-pointer"
                >
                  Quick Hard ({currentRoundCost}c)
                </button>
              </div>

              <div className="text-[11px] font-mono-num text-[#64748B] text-center">
                A/D Carve · Space Jump · F Flip · K Spin · S Grind · Shift Boost · C Camera
              </div>
            </>
          )}

          {phase === 'ROUND_RESULT' && (
            <div className="text-center space-y-3.5">
              <div className="flex items-center justify-center gap-2">
                {SKATE_LETTERS.map((ltr, i) => {
                  const owner = letterOwners[i];
                  return (
                    <span
                      key={ltr}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center font-display font-extrabold text-sm border ${
                        owner === 'kitten'
                          ? 'bg-[#84CC16]/20 border-[#84CC16] text-[#84CC16]'
                          : owner === 'dog'
                          ? 'bg-[#EF4444]/15 border-[#EF4444]/60 text-[#EF4444]'
                          : i === roundIdx
                          ? 'bg-[#FACC15]/15 border-[#FACC15] text-[#FACC15]'
                          : 'bg-[#101318] border-[#2C3340] text-[#475569]'
                      }`}
                    >
                      {ltr}
                    </span>
                  );
                })}
              </div>

              <h3
                className={`font-display text-2xl font-bold ${
                  lastRoundWon ? 'text-[#84CC16]' : 'text-[#F97316]'
                }`}
              >
                {lastRoundWon ? `Claimed '${targetLetter}' First!` : `Dog Took '${targetLetter}'`}
              </h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">{lastRoundMsg}</p>

              <div className="bg-[#101318] border border-[#2C3340] rounded-lg px-3.5 py-2 flex items-center justify-between text-xs font-mono-num">
                <span className="text-[#94A3B8]">
                  Finish Time <strong className="text-[#F5EFE6]">{formatClock(finishTimeSec)}</strong>
                </span>
                <span className="text-[#94A3B8]">
                  Tricks <strong className="text-[#FACC15]">{snapshot.tricksLanded}</strong>
                </span>
                <span className="text-[#14B8A6] font-bold">{sprayCans} Cans Left</span>
              </div>

              {nextLetter ? (
                <div className="bg-[#101318] border border-[#2C3340] rounded-lg p-3 text-xs space-y-1">
                  <div className="text-[#94A3B8]">
                    Next Race: Letter {roundIdx + 2}/5 ·{' '}
                    <span className="text-[#FACC15] font-bold">&apos;{nextLetter}&apos;</span> ·
                    Fee <span className="text-[#F97316] font-bold">{nextRoundCost} Cans</span>
                  </div>
                </div>
              ) : (
                <div className="bg-[#101318] border border-[#2C3340] rounded-lg p-3 text-xs space-y-1">
                  <div className="text-[#94A3B8]">
                    Final Tally:{' '}
                    <span className="font-mono-num font-bold text-[#FACC15]">
                      {kittenCollectedCount}/5 Letters
                    </span>{' '}
                    ({DIFFICULTY_META[difficulty].label} needs {minRequired}/5)
                  </div>
                  <div className="font-mono-num font-semibold text-[#84CC16]">
                    {kittenCollectedCount === 5
                      ? 'All 5/5 swept — Finish for +6 Bonus Cans! Wild Style unlocks for 50 Cans in Shop.'
                      : kittenCollectedCount >= minRequired
                      ? 'Showdown won! Finish for +3 Bonus Cans, or Retry E (5c) for 5/5.'
                      : `Retry 'E' (5c), pick another letter, or finish this Showdown.`}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={!canAffordRetry}
                  onClick={retryRound}
                  className="flex-1 min-w-[150px] flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#232934] hover:bg-[#2F3746] disabled:opacity-45 border border-[#334155] text-[#F5EFE6] font-bold text-sm cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-[#FACC15]" />
                  <span>
                    Retry &apos;{targetLetter}&apos; ({currentRoundCost}c)
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!canAffordAdvance}
                  onClick={advanceRound}
                  className="flex-[1.35] min-w-[190px] flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] disabled:bg-[#232934] disabled:text-[#64748B] text-[#091214] font-bold text-sm cursor-pointer"
                >
                  <span>
                    {nextLetter
                      ? canAffordAdvance
                        ? `Race '${nextLetter}' (${nextRoundCost} Cans)`
                        : `Need ${nextRoundCost} Cans for '${nextLetter}'`
                      : 'Finish Showdown & Claim Bonus'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={openLetterPickerFromResult}
                className="w-full py-2 rounded-lg bg-[#1B2029] hover:bg-[#252C38] border border-[#2C3340] text-xs font-semibold text-[#CBD5E1] cursor-pointer"
              >
                Pick Another S.K.A.T.E. Letter
              </button>
            </div>
          )}

          {phase === 'MATCH_END' && (
            <div className="text-center space-y-4">
              {(() => {
                const wonMatch = kittenCollectedCount >= minRequired;
                const unlockedWild = kittenCollectedCount === 5;
                return (
                  <>
                    <div
                      className={`inline-flex items-center justify-center w-12 h-12 rounded-lg ${
                        unlockedWild
                          ? 'bg-[#84CC16]/20 text-[#84CC16]'
                          : wonMatch
                          ? 'bg-[#14B8A6]/20 text-[#14B8A6]'
                          : 'bg-[#F97316]/20 text-[#F97316]'
                      }`}
                    >
                      {unlockedWild ? <Crown className="w-6 h-6" /> : <Trophy className="w-6 h-6" />}
                    </div>
                    <h3 className="font-display text-2xl font-bold text-[#F5EFE6]">
                      {unlockedWild
                        ? '5/5 Snake Run Sweep!'
                        : wonMatch
                        ? `${DIFFICULTY_META[difficulty].label} Showdown Won!`
                        : `Showdown Short (${kittenCollectedCount}/${minRequired} Needed)`}
                    </h3>
                    <div className="flex items-center justify-center gap-2 py-1">
                      {SKATE_LETTERS.map((ltr, i) => (
                        <span
                          key={ltr}
                          className={`w-9 h-9 rounded-lg flex items-center justify-center font-display font-extrabold text-base border ${
                            letterOwners[i] === 'kitten'
                              ? 'bg-[#84CC16]/20 border-[#84CC16] text-[#84CC16]'
                              : 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
                          }`}
                        >
                          {ltr}
                        </span>
                      ))}
                    </div>
                    <p className="text-sm text-[#94A3B8] leading-relaxed">
                      Collected{' '}
                      <span className="font-mono-num font-bold text-[#FACC15]">
                        {kittenCollectedCount}/5
                      </span>{' '}
                      letters (spent{' '}
                      <span className="font-mono-num font-bold text-[#F97316]">
                        {sessionCansSpent} Cans
                      </span>
                      ).{' '}
                      {unlockedWild
                        ? 'All 5 out of 5 earned +6 Bonus Cans! Lowercase Wild Style unlocks in the Shop for 50 Cans.'
                        : wonMatch
                        ? `Beat the Dog on ${DIFFICULTY_META[difficulty].label} Mode (+3 Bonus Cans)! Lowercase Wild Style unlocks in the Shop for 50 Cans with 1+ S.K.A.T.E. letter.`
                        : kittenCollectedCount >= 1
                        ? `Collect at least ${minRequired}/5 to win ${DIFFICULTY_META[difficulty].label} Mode. You earned a letter — Wild Style is ready to buy for 50 Cans in the Shop!`
                        : `Collect at least ${minRequired}/5 to win ${DIFFICULTY_META[difficulty].label} Mode, or win 1+ letter to unlock Wild Style (50 Cans).`}
                    </p>
                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={restartMatch}
                        className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#232934] hover:bg-[#2F3746] text-[#F5EFE6] text-xs font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Pick Letter ({entryCost}c)</span>
                      </button>
                      <button
                        type="button"
                        onClick={onExitToShop}
                        className="flex-[1.4] px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] text-sm font-bold cursor-pointer"
                      >
                        Return to Shop &amp; Billboard
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Quiet bottom margin spacer */}
      <div className="h-2 shrink-0" />
    </div>
  );
};
