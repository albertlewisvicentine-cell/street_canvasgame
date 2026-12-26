import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Crown, Flame, Lock, Play, RotateCcw, Trophy } from 'lucide-react';
import { soundFX } from '../game/audio';
import { buildSkateDuelRounds } from '../game/levels';
import { DuelDifficulty, SequenceStep, SkateDuelRound } from '../game/types';
import { LiveHudSnapshot } from './SkateCanvas';

const SKATE_LETTERS = ['S', 'K', 'A', 'T', 'E'];
// Flat challenge fee: 5 cans per letter ('S', 'K', 'A', 'T', 'E')
const SKATE_CHALLENGE_COSTS = [5, 5, 5, 5, 5] as const;

function getChallengeCost(roundIndex: number): number {
  return SKATE_CHALLENGE_COSTS[Math.max(0, Math.min(roundIndex, SKATE_CHALLENGE_COSTS.length - 1))];
}

const DIFFICULTY_META: Record<
  DuelDifficulty,
  { label: string; minRequired: number; summary: string }
> = {
  easy: {
    label: 'Easy',
    minRequired: 3,
    summary: '3/5 letters min to win',
  },
  medium: {
    label: 'Medium',
    minRequired: 4,
    summary: '4/5 letters min to win',
  },
  hard: {
    label: 'Hard',
    minRequired: 5,
    summary: '5/5 to win +6 Cans',
  },
};

function stepHint(step: SequenceStep): string {
  switch (step) {
    case 'GRIND':
      return 'GRIND (S)';
    case 'SPIN':
      return 'SPIN (K/J)';
    case 'FLIP':
      return 'FLIP (F/L)';
    case 'JUMP':
      return 'JUMP (Space)';
  }
}

interface SkateDuelOverlayProps {
  levelNumber: number;
  dogHighScoreToBeat: number;
  sprayCans: number;
  recordedChallengeLetters: string[];
  hud: LiveHudSnapshot;
  roundActive: boolean;
  roundKey: number;
  onRoundChange: (round: SkateDuelRound) => void;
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
  levelNumber,
  sprayCans,
  recordedChallengeLetters,
  hud,
  roundActive,
  onRoundChange,
  onSetRoundActive,
  onTriggerRoundReset,
  onRecordChallengeLetter,
  onSpendChallengeCans,
  onDuelFinished,
  onExitToShop,
}) => {
  const [difficulty, setDifficulty] = useState<DuelDifficulty>('medium');
  const rounds = React.useMemo(
    () => buildSkateDuelRounds(levelNumber, difficulty),
    [levelNumber, difficulty]
  );
  const [roundIdx, setRoundIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(rounds[0].duration);
  const [letterOwners, setLetterOwners] = useState<Array<'pending' | 'kitten' | 'dog'>>([
    'pending',
    'pending',
    'pending',
    'pending',
    'pending',
  ]);
  const [roundPlayerScores, setRoundPlayerScores] = useState<number[]>([0, 0, 0, 0, 0]);
  const [roundDogScores, setRoundDogScores] = useState<number[]>([0, 0, 0, 0, 0]);
  const [sessionCansSpent, setSessionCansSpent] = useState(0);
  const [phase, setPhase] = useState<'READY' | 'SKATING' | 'ROUND_RESULT' | 'MATCH_END'>('READY');
  const [lastRoundMsg, setLastRoundMsg] = useState('');
  const [lastRoundWon, setLastRoundWon] = useState(false);

  const recordedRoundRef = React.useRef<number>(-1);

  const currentRound = rounds[Math.min(roundIdx, rounds.length - 1)];
  const minRequired = DIFFICULTY_META[difficulty].minRequired;
  const kittenCollectedCount = letterOwners.filter((o) => o === 'kitten').length;
  const dogCollectedCount = letterOwners.filter((o) => o === 'dog').length;

  const currentRoundCost = getChallengeCost(roundIdx);
  const entryCost = getChallengeCost(0); // 5 cans for 'S'
  const isLastRound = roundIdx >= rounds.length - 1;
  const nextRound = !isLastRound ? rounds[roundIdx + 1] : null;
  const nextRoundCost = nextRound ? getChallengeCost(roundIdx + 1) : 0;

  const canAffordSelected = sprayCans >= currentRoundCost;
  const canAffordRetry = sprayCans >= currentRoundCost;
  const canAffordAdvance = isLastRound || sprayCans >= nextRoundCost;

  const completedPlayerTotal = roundPlayerScores.reduce((sum, s, idx) => {
    if (phase === 'SKATING' && idx === roundIdx) return sum;
    return sum + s;
  }, 0);
  const completedDogTotal = roundDogScores.reduce((sum, s, idx) => {
    if (phase === 'SKATING' && idx === roundIdx) return sum;
    return sum + s;
  }, 0);

  const livePlayerTotal = completedPlayerTotal + (phase === 'SKATING' ? hud.score : 0);
  const liveDogTotal = completedDogTotal + (phase === 'SKATING' ? hud.dogLiveScore : 0);

  useEffect(() => {
    onRoundChange(currentRound);
  }, [currentRound, onRoundChange]);

  // Immediately update tracker & record letter when claimed by either player or dog
  useEffect(() => {
    if (phase !== 'SKATING' || !roundActive || hud.duelRaceWinner === null) return;

    if (recordedRoundRef.current !== roundIdx) {
      recordedRoundRef.current = roundIdx;
      const winner = hud.duelRaceWinner;
      setLetterOwners((prev) => {
        const next = [...prev];
        next[roundIdx] = winner;
        return next;
      });
      if (winner === 'kitten') {
        onRecordChallengeLetter(currentRound.targetLetter);
      }
    }

    if (timeLeft > 1) {
      setTimeLeft(1);
    }
  }, [
    phase,
    roundActive,
    hud.duelRaceWinner,
    roundIdx,
    currentRound.targetLetter,
    onRecordChallengeLetter,
    timeLeft,
  ]);

  // Countdown timer during active round -> transitions to ROUND_RESULT for Retry or Advance
  useEffect(() => {
    if (phase !== 'SKATING' || !roundActive) return;
    if (timeLeft <= 0) {
      onSetRoundActive(false);

      const roundDogScore = Math.max(hud.dogLiveScore, Math.round(currentRound.dogScore * 0.75));
      setRoundPlayerScores((prev) => {
        const next = [...prev];
        next[roundIdx] = hud.score;
        return next;
      });
      setRoundDogScores((prev) => {
        const next = [...prev];
        next[roundIdx] = roundDogScore;
        return next;
      });

      const kittenWonRace = hud.duelRaceWinner === 'kitten';
      const nextOwners = [...letterOwners];
      nextOwners[roundIdx] = kittenWonRace ? 'kitten' : 'dog';
      setLetterOwners(nextOwners);

      if (kittenWonRace) {
        setLastRoundWon(true);
        setLastRoundMsg(
          `You nailed ${currentRound.requiredSequence.join(' → ')} and collected '${currentRound.targetLetter}' first on ${currentRound.heightLabel}!`
        );
        soundFX.roundWin();
      } else {
        setLastRoundWon(false);
        setLastRoundMsg(
          hud.duelRaceWinner === 'dog'
            ? `The Skateboarding Dog reached '${currentRound.targetLetter}' first on ${currentRound.heightLabel}.`
            : `Time expired before collecting '${currentRound.targetLetter}' with ${currentRound.requiredSequence.join(' → ')}.`
        );
        soundFX.roundLose();
      }

      setPhase('ROUND_RESULT');
      return;
    }

    const timer = window.setTimeout(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [
    phase,
    roundActive,
    timeLeft,
    currentRound,
    hud.duelRaceWinner,
    hud.score,
    hud.dogLiveScore,
    letterOwners,
    roundIdx,
    onSetRoundActive,
  ]);

  const selectLetterChallenge = (idx: number) => {
    const safeIdx = Math.max(0, Math.min(idx, rounds.length - 1));
    soundFX.unlock();
    soundFX.ollie();
    setRoundIdx(safeIdx);
    setTimeLeft(rounds[safeIdx].duration);
  };

  const startRound = () => {
    if (sprayCans < currentRoundCost) {
      soundFX.lockedClank();
      return;
    }
    recordedRoundRef.current = -1;
    onSpendChallengeCans(currentRoundCost);
    setSessionCansSpent((c) => c + currentRoundCost);
    setLetterOwners((prev) => {
      const next = [...prev];
      next[roundIdx] = 'pending';
      return next;
    });
    soundFX.unlock();
    soundFX.ollie();
    onTriggerRoundReset();
    setTimeLeft(currentRound.duration);
    onSetRoundActive(true);
    setPhase('SKATING');
  };

  const retryRound = () => {
    if (sprayCans < currentRoundCost) {
      soundFX.lockedClank();
      return;
    }
    recordedRoundRef.current = -1;
    onSpendChallengeCans(currentRoundCost);
    setSessionCansSpent((c) => c + currentRoundCost);
    setLetterOwners((prev) => {
      const next = [...prev];
      next[roundIdx] = 'pending';
      return next;
    });
    setRoundPlayerScores((prev) => {
      const next = [...prev];
      next[roundIdx] = 0;
      return next;
    });
    setRoundDogScores((prev) => {
      const next = [...prev];
      next[roundIdx] = 0;
      return next;
    });
    soundFX.unlock();
    soundFX.ollie();
    onTriggerRoundReset();
    setTimeLeft(currentRound.duration);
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
    if (sprayCans < nextRoundCost) {
      soundFX.lockedClank();
      return;
    }
    recordedRoundRef.current = -1;
    onSpendChallengeCans(nextRoundCost);
    setSessionCansSpent((c) => c + nextRoundCost);
    const nextIdx = roundIdx + 1;
    setRoundIdx(nextIdx);
    setTimeLeft(rounds[nextIdx].duration);
    soundFX.unlock();
    soundFX.ollie();
    onTriggerRoundReset();
    onSetRoundActive(true);
    setPhase('SKATING');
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
    setRoundDogScores([0, 0, 0, 0, 0]);
    setSessionCansSpent(0);
    setTimeLeft(rounds[0].duration);
    onTriggerRoundReset();
    onSetRoundActive(false);
    setPhase('READY');
  };

  const startWithDifficulty = (selectedDiff: DuelDifficulty) => {
    if (sprayCans < currentRoundCost) {
      soundFX.lockedClank();
      return;
    }
    recordedRoundRef.current = -1;
    onSpendChallengeCans(currentRoundCost);
    setDifficulty(selectedDiff);
    setLetterOwners((prev) => {
      const next = [...prev];
      next[roundIdx] = 'pending';
      return next;
    });
    setSessionCansSpent((c) => c + currentRoundCost);
    const diffRounds = buildSkateDuelRounds(levelNumber, selectedDiff);
    onRoundChange(diffRounds[roundIdx]);
    soundFX.unlock();
    soundFX.ollie();
    onTriggerRoundReset();
    setTimeLeft(diffRounds[roundIdx].duration);
    onSetRoundActive(true);
    setPhase('SKATING');
  };

  useEffect(() => {
    if (phase !== 'READY' && phase !== 'ROUND_RESULT') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (phase === 'READY') {
          if (canAffordSelected) startRound();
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

  const formatSequence = (seq: SequenceStep[]) =>
    seq.length === 1 ? `${seq[0]} ONLY` : seq.join(' → ');

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-3 sm:p-4 overflow-y-auto">
      {/* Top S.K.A.T.E. Showdown Scoreboard */}
      <div className="pointer-events-auto shrink-0 max-w-5xl w-full mx-auto bg-[#12151B]/95 border border-[#2C3340] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xl">
        <div className="flex items-center gap-5">
          <div>
            <div className="text-[11px] text-[#94A3B8]">
              S.K.A.T.E. COLLECTED ({kittenCollectedCount}/5 · Need {minRequired}/5{' '}
              {DIFFICULTY_META[difficulty].label})
            </div>
            <div className="flex items-center gap-1.5 font-display font-extrabold text-lg">
              {SKATE_LETTERS.map((ltr, i) => {
                const owner = letterOwners[i];
                return (
                  <span
                    key={ltr}
                    className={`w-7 h-7 rounded flex items-center justify-center border text-sm ${
                      owner === 'kitten'
                        ? 'bg-[#84CC16]/20 border-[#84CC16] text-[#84CC16]'
                        : owner === 'dog'
                        ? 'bg-[#EF4444]/15 border-[#EF4444]/60 text-[#EF4444]'
                        : i === roundIdx
                        ? 'bg-[#FACC15]/15 border-[#FACC15] text-[#FACC15]'
                        : 'bg-[#181C24] border-[#2C3340] text-[#475569]'
                    }`}
                  >
                    {ltr}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="hidden sm:block border-l border-[#2C3340] pl-4 text-xs">
            <div className="text-[#94A3B8]">
              Kitten{' '}
              <span className="font-mono-num text-[#FACC15] font-bold">
                {livePlayerTotal.toLocaleString()}
              </span>{' '}
              · Your Cans{' '}
              <span className="font-mono-num text-[#14B8A6] font-bold">{sprayCans}</span>
            </div>
            <div className="text-[#94A3B8]">
              Dog{' '}
              <span className="font-mono-num text-[#F97316] font-bold">
                {liveDogTotal.toLocaleString()}
              </span>{' '}
              ({dogCollectedCount}/5)
            </div>
          </div>
        </div>

        {/* Live Round Target, Challenge Cost & Clock */}
        <div className="flex items-center gap-4 text-sm">
          <div>
            <div className="text-[11px] text-[#94A3B8]">
              Letter {currentRound.roundNumber}/5 · {currentRound.heightLabel} ·{' '}
              <span className="text-[#F97316] font-semibold">Fee: {currentRoundCost} Cans</span>
            </div>
            <div className="font-mono-num font-bold text-[#FACC15]">
              &apos;{currentRound.targetLetter}&apos; · {formatSequence(currentRound.requiredSequence)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#94A3B8]">Clock</div>
            <div className="font-mono-num font-bold text-lg text-[#F97316]">{timeLeft}s</div>
          </div>
          <button
            type="button"
            onClick={onExitToShop}
            className="px-3 py-1.5 rounded-md bg-[#232934] hover:bg-[#2F3746] text-xs font-semibold text-[#E2E8F0] cursor-pointer"
          >
            Back to Shop
          </button>
        </div>
      </div>

      {/* Live Ordered Trick Sequence Progress Strip */}
      {phase === 'SKATING' && (
        <div className="mx-auto bg-[#12151B]/90 border border-[#2C3340] rounded-lg px-4 py-2 flex flex-wrap items-center gap-2.5 text-xs">
          {hud.duelRaceWinner === 'kitten' ? (
            <span className="font-semibold text-[#84CC16]">
              ✓ COLLECTED &apos;{currentRound.targetLetter}&apos; FIRST!
            </span>
          ) : hud.duelRaceWinner === 'dog' ? (
            <span className="font-semibold text-[#EF4444]">
              DOG GRABBED &apos;{currentRound.targetLetter}&apos; FIRST — Retry or advance!
            </span>
          ) : (
            <>
              <span className="text-[#94A3B8] font-medium">
                To collect &apos;{currentRound.targetLetter}&apos;:
              </span>
              <div className="flex items-center gap-1.5">
                {currentRound.requiredSequence.map((step, idx) => {
                  const done = idx < hud.duelSeqIndex;
                  const active = idx === hud.duelSeqIndex;
                  return (
                    <React.Fragment key={`${step}_${idx}`}>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono-num font-bold ${
                          done
                            ? 'bg-[#84CC16]/20 text-[#84CC16] border border-[#84CC16]/50'
                            : active
                            ? 'bg-[#FACC15]/20 text-[#FACC15] border border-[#FACC15]'
                            : 'bg-[#1C212B] text-[#64748B] border border-[#2C3340]'
                        }`}
                      >
                        {done && <Check className="w-3 h-3" />}
                        {stepHint(step)}
                      </span>
                      {idx < currentRound.requiredSequence.length - 1 && (
                        <span className="text-[#475569]">→</span>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Center Modal: Letter Selector & Showdown Rules / Round Result / Final Check */}
      {phase !== 'SKATING' && (
        <div className="pointer-events-auto m-auto my-2 max-w-xl w-full max-h-[calc(100vh-110px)] overflow-y-auto bg-[#15181E] border border-[#2C3340] rounded-xl p-4 sm:p-5 shadow-2xl space-y-3">
          {phase === 'READY' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#F97316]/15 text-[#F97316] shrink-0">
                    <Flame className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg sm:text-xl font-bold text-[#F5EFE6]">
                      Skateboarding Dog S.K.A.T.E. Showdown
                    </h3>
                    <div className="text-xs text-[#94A3B8]">
                      20 ft Drops (18.5°) · 5 ft Ledges · All letters at Center Top (H9)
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
                    Select Letter (All at Center Top · Unique Trick Combo)
                  </span>
                  <span className="text-[11px] font-mono-num text-[#F97316] font-bold">
                    &apos;{currentRound.targetLetter}&apos; Fee: {currentRoundCost} Cans
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {rounds.map((r, idx) => {
                    const selected = roundIdx === idx;
                    const cost = getChallengeCost(idx);
                    const affordable = sprayCans >= cost;
                    const wonInSession = letterOwners[idx] === 'kitten';
                    return (
                      <button
                        key={r.targetLetter}
                        type="button"
                        onClick={() => selectLetterChallenge(idx)}
                        className={`py-2 px-1.5 rounded-lg border text-center transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#F97316]/20 border-[#F97316] text-[#F5EFE6]'
                            : wonInSession
                            ? 'bg-[#84CC16]/10 border-[#84CC16]/50 text-[#84CC16] hover:border-[#84CC16]'
                            : 'bg-[#101318] border-[#2C3340] text-[#CBD5E1] hover:border-[#475569]'
                        }`}
                      >
                        <div className="font-display font-extrabold text-base leading-none">
                          {r.targetLetter}
                        </div>
                        <div
                          className={`font-mono-num text-[10px] mt-1 font-bold ${
                            affordable ? 'text-[#FACC15]' : 'text-[#EF4444]'
                          }`}
                        >
                          {cost}c
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick-Start Difficulty Starter Buttons */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#94A3B8]">Showdown Difficulty</span>
                  <span className="text-[11px] text-[#FACC15] font-mono-num">
                    {DIFFICULTY_META[difficulty].label} ({minRequired}/5 min)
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
                        onClick={() => setDifficulty(modeKey)}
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

              {!canAffordSelected && (
                <div className="bg-[#EF4444]/10 border border-[#EF4444]/40 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#FCA5A5] font-medium">
                    Need {currentRoundCost} Spray Cans to challenge Dog for &apos;
                    {currentRound.targetLetter}&apos; (you have {sprayCans}).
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

              {/* Primary Starter Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canAffordSelected}
                  onClick={startRound}
                  className="flex-1 min-w-[200px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:bg-[#232934] disabled:text-[#64748B] text-[#111317] font-bold text-sm transition-colors cursor-pointer"
                >
                  {canAffordSelected ? (
                    <Play className="w-4 h-4 fill-current" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>
                    {canAffordSelected
                      ? `Challenge '${currentRound.targetLetter}' (${currentRoundCost} Cans · ${DIFFICULTY_META[difficulty].label})`
                      : `Need ${currentRoundCost} Cans for '${currentRound.targetLetter}'`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!canAffordSelected}
                  onClick={() => startWithDifficulty('easy')}
                  className="px-3 py-2.5 rounded-lg bg-[#232934] hover:bg-[#2F3746] disabled:opacity-45 text-[#84CC16] text-xs font-bold cursor-pointer"
                >
                  Quick Easy ({currentRoundCost}c)
                </button>
                <button
                  type="button"
                  disabled={!canAffordSelected}
                  onClick={() => startWithDifficulty('hard')}
                  className="px-3 py-2.5 rounded-lg bg-[#232934] hover:bg-[#2F3746] disabled:opacity-45 text-[#FACC15] text-xs font-bold cursor-pointer"
                >
                  Quick Hard ({currentRoundCost}c)
                </button>
              </div>

              {/* All 5 Letters at Center Top — differing by trick combination */}
              <div className="bg-[#101318] border border-[#2C3340] rounded-lg p-2.5 space-y-1 text-[11px]">
                <div className="flex items-center justify-between px-2 pb-1 border-b border-[#232934] text-[#94A3B8]">
                  <span>Center Top (H9 Rail) · Trick Combo to Collect</span>
                  <span className="font-mono-num font-bold text-[#84CC16]">
                    {recordedChallengeLetters.length}/5 Recorded
                  </span>
                </div>
                {rounds.map((r, idx) => {
                  const recorded = recordedChallengeLetters.includes(r.targetLetter);
                  const roundCost = getChallengeCost(idx);
                  const active = idx === roundIdx;
                  return (
                    <button
                      key={r.roundNumber}
                      type="button"
                      onClick={() => selectLetterChallenge(idx)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1F2733] ring-1 ring-[#F97316]/60 text-[#F5EFE6]'
                          : 'hover:bg-[#161B23] text-[#94A3B8]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-mono-num font-bold text-[#FACC15]">
                        <span
                          className={`inline-flex w-4 h-4 items-center justify-center rounded text-[10px] ${
                            recorded
                              ? 'bg-[#84CC16]/25 text-[#84CC16]'
                              : 'bg-[#1C212B] text-[#475569]'
                          }`}
                        >
                          {recorded ? '✓' : r.roundNumber}
                        </span>
                        &apos;{r.targetLetter}&apos;
                        <span className="text-[10px] font-normal text-[#64748B]">
                          Center Top
                        </span>
                      </span>
                      <span className="flex items-center gap-2 font-mono-num">
                        <span className="text-[#14B8A6] font-semibold">
                          {formatSequence(r.requiredSequence)}
                        </span>
                        <span className="text-[#F97316] font-bold">{roundCost} Cans</span>
                      </span>
                    </button>
                  );
                })}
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
                {lastRoundWon
                  ? `Collected '${currentRound.targetLetter}' First!`
                  : `Dog Took '${currentRound.targetLetter}'`}
              </h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">{lastRoundMsg}</p>

              {/* Current Spray Can Balance */}
              <div className="bg-[#101318] border border-[#2C3340] rounded-lg px-3.5 py-2 flex items-center justify-between text-xs">
                <span className="text-[#94A3B8]">Remaining Spray Cans</span>
                <span className="font-mono-num font-bold text-[#14B8A6]">
                  {sprayCans} Cans Available
                </span>
              </div>

              {/* Next Challenge Fee & Requirement Box */}
              {nextRound ? (
                <div className="bg-[#101318] border border-[#2C3340] rounded-lg p-3 text-xs space-y-1">
                  <div className="text-[#94A3B8]">
                    Next Challenge: Letter {nextRound.roundNumber}/5 ·{' '}
                    <span className="text-[#FACC15] font-bold">
                      &apos;{nextRound.targetLetter}&apos;
                    </span>{' '}
                    ({nextRound.heightLabel})
                  </div>
                  <div className="font-mono-num font-bold text-[#14B8A6]">
                    Required: {formatSequence(nextRound.requiredSequence)} ·{' '}
                    <span className="text-[#F97316]">
                      Entry Fee: {nextRoundCost} Cans
                      {nextRoundCost > currentRoundCost
                        ? ` (+${nextRoundCost - currentRoundCost} Cans)`
                        : ''}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="bg-[#101318] border border-[#2C3340] rounded-lg p-3 text-xs space-y-1">
                  <div className="text-[#94A3B8]">
                    Final Showdown Tally:{' '}
                    <span className="font-mono-num font-bold text-[#FACC15]">
                      {kittenCollectedCount}/5 Collected
                    </span>{' '}
                    ({DIFFICULTY_META[difficulty].label} needs {minRequired}/5)
                  </div>
                  <div className="font-mono-num font-semibold text-[#84CC16]">
                    {kittenCollectedCount === 5
                      ? 'All 5/5 collected — Finish for +6 Bonus Cans! Wild Style ready for 50 Cans in Shop.'
                      : kittenCollectedCount >= minRequired
                      ? 'Showdown won! Finish for +3 Bonus Cans, or Retry E (5 Cans) for 5/5.'
                      : `Retry 'E' (5 Cans), pick another letter, or finish this Showdown.`}
                  </div>
                </div>
              )}

              {/* Action Controls: Retry Current Letter OR Advance / Pick Another Letter */}
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={!canAffordRetry}
                  onClick={retryRound}
                  className="flex-1 min-w-[155px] flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#232934] hover:bg-[#2F3746] disabled:opacity-45 border border-[#334155] text-[#F5EFE6] font-bold text-sm transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-[#FACC15]" />
                  <span>
                    Retry &apos;{currentRound.targetLetter}&apos; ({currentRoundCost}c)
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!canAffordAdvance}
                  onClick={advanceRound}
                  className="flex-[1.35] min-w-[190px] flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] disabled:bg-[#232934] disabled:text-[#64748B] text-[#091214] font-bold text-sm transition-colors cursor-pointer"
                >
                  <span>
                    {nextRound
                      ? canAffordAdvance
                        ? `Challenge '${nextRound.targetLetter}' (${nextRoundCost} Cans)`
                        : `Need ${nextRoundCost} Cans for '${nextRound.targetLetter}'`
                      : 'Finish Showdown & Claim Bonus'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={openLetterPickerFromResult}
                  className="flex-1 py-2 rounded-lg bg-[#1B2029] hover:bg-[#252C38] border border-[#2C3340] text-xs font-semibold text-[#CBD5E1] cursor-pointer"
                >
                  Select Another S.K.A.T.E. Letter
                </button>
                {(!canAffordRetry || !canAffordAdvance) && (
                  <button
                    type="button"
                    onClick={finishMatch}
                    className="flex-1 py-2 rounded-lg bg-[#1F242D] hover:bg-[#2A313D] border border-[#334155] text-xs font-semibold text-[#FACC15] cursor-pointer"
                  >
                    End Showdown &amp; Earn Cans
                  </button>
                )}
              </div>

              <div className="text-[11px] text-[#64748B] font-mono-num">
                R Retry &apos;{currentRound.targetLetter}&apos; ({currentRoundCost}c) · Enter/Space{' '}
                {nextRound ? `Challenge '${nextRound.targetLetter}' (${nextRoundCost}c)` : 'Finish'}
              </div>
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
                        ? '5/5 S.K.A.T.E. Sweep!'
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
                      </span>{' '}
                      on challenges).
                      {unlockedWild
                        ? ' All 5 out of 5 earned +6 Bonus Cans! Lowercase Wild Style can be unlocked for 50 Cans in the Shop.'
                        : wonMatch
                        ? ` Beat the Dog on ${DIFFICULTY_META[difficulty].label} Mode (+3 Bonus Cans)! Lowercase Wild Style unlocks in the Shop for 50 Cans with 1+ S.K.A.T.E. letter.`
                        : kittenCollectedCount >= 1
                        ? ` Collect at least ${minRequired}/5 to win ${DIFFICULTY_META[difficulty].label} Mode. You earned a letter — Wild Style is ready to buy for 50 Cans in the Shop!`
                        : ` Collect at least ${minRequired}/5 to win ${DIFFICULTY_META[difficulty].label} Mode, or win 1+ letter to unlock Wild Style (50 Cans).`}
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

      <div className="h-2" />
    </div>
  );
};
