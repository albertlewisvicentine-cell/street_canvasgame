import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Cloud,
  CloudCheck,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  Save,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ShopBillboardModal } from './components/ShopBillboardModal';
import { LiveHudSnapshot, SkateCanvas } from './components/SkateCanvas';
import { SkateDuelOverlay } from './components/SkateDuelOverlay';
import { SnakeRun3DCanvas } from './components/SnakeRun3DCanvas';
import { TouchController } from './components/TouchController';
import {
  mergeProgress,
  savePlayerProgressToCloud,
  signInWithGoogleForSave,
  signOutFromCloud,
  subscribeToAuth,
  subscribeToPlayerProgress,
} from './firebase';
import { soundFX } from './game/audio';
import { buildLevel, buildSkateDuelRounds } from './game/levels';
import {
  INITIAL_SNAKE_SNAPSHOT,
  SnakeCamMode,
  SnakeRaceSnapshot,
} from './game/snakeRun/types';
import {
  BillboardPiece,
  BillboardStroke,
  BillboardSurfaceId,
  DuelDifficulty,
  GameScreen,
  GraffitiStyleId,
  KITTEN_SKINS,
  KittenId,
  PersistentProgress,
  RunSummary,
  SkateDuelRound,
  SkateUpgradeId,
  VirtualInputState,
} from './game/types';

const TITLE_BACKDROP_URL = '/src/assets/images/title_junkyard_backdrop_1796348164512.jpg';
const KITTEN_PORTRAIT_URL = '/src/assets/images/skater_kitten_portrait_1796348166446.jpg';
const STORAGE_KEY = 'scrapyard_shred_progress_v1';

const DEFAULT_PROGRESS: PersistentProgress = {
  sprayCans: 2,
  highScore: 0,
  dogHighScoreToBeat: 4200,
  currentLevel: 1,
  selectedKitten: 'ginger',
  unlockedLetterBank: {},
  unlockedStyles: ['tag'],
  defeatedDogAtSkate: false,
  skateBestScore: 0,
  skateChallengeLetters: [],
  skateUpgrades: {
    bearings: 0,
    springs: 0,
    magnet: 0,
  },
  billboardPieces: [],
  billboardSurface: 'panel',
  billboardStrokes: [],
  completedBonusWords: [],
};

const SKATE_ORDER = ['S', 'K', 'A', 'T', 'E'];

function loadProgress(): PersistentProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<PersistentProgress>;
    const recordedSet = new Set<string>(
      Array.isArray(parsed.skateChallengeLetters)
        ? parsed.skateChallengeLetters.filter((ch) => SKATE_ORDER.includes(ch))
        : []
    );
    if (parsed.defeatedDogAtSkate) {
      SKATE_ORDER.forEach((ch) => recordedSet.add(ch));
    }
    return {
      ...DEFAULT_PROGRESS,
      ...parsed,
      skateUpgrades: {
        ...DEFAULT_PROGRESS.skateUpgrades,
        ...(parsed.skateUpgrades || {}),
      },
      unlockedLetterBank: parsed.unlockedLetterBank || {},
      skateChallengeLetters: SKATE_ORDER.filter((ch) => recordedSet.has(ch)),
      unlockedStyles:
        Array.isArray(parsed.unlockedStyles) && parsed.unlockedStyles.length > 0
          ? parsed.unlockedStyles
          : ['tag'],
      billboardPieces: Array.isArray(parsed.billboardPieces) ? parsed.billboardPieces : [],
      billboardSurface:
        parsed.billboardSurface === 'brick' || parsed.billboardSurface === 'rolldown'
          ? parsed.billboardSurface
          : 'panel',
      billboardStrokes: Array.isArray(parsed.billboardStrokes) ? parsed.billboardStrokes : [],
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

const INITIAL_HUD: LiveHudSnapshot = {
  score: 0,
  comboCount: 0,
  comboMultiplier: 1,
  activeTrickLabel: '',
  cansCollected: 0,
  unlockedLetters: [],
  progressPct: 0,
  speedPct: 0,
  trickFlowActive: false,
  roundTricksDone: [],
  duelRaceWinner: null,
  dogLiveScore: 0,
  duelSeqIndex: 0,
};

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [progress, setProgress] = useState<PersistentProgress>(() => loadProgress());
  const [hud, setHud] = useState<LiveHudSnapshot>(INITIAL_HUD);
  const [lastRun, setLastRun] = useState<RunSummary | null>(null);
  const [runSeed, setRunSeed] = useState<number>(1);
  const [muted, setMuted] = useState<boolean>(false);
  const [backdropErr, setBackdropErr] = useState<boolean>(false);
  const [kittenImgErr, setKittenImgErr] = useState<boolean>(false);

  // Firebase Auth & Cloud Save state
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudReady, setCloudReady] = useState<boolean>(false);
  const [cloudSaveStatus, setCloudSaveStatus] = useState<
    'local' | 'saving' | 'saved' | 'error'
  >('local');
  const [cloudNotice, setCloudNotice] = useState<string>('');
  const hasCloudDocRef = useRef<boolean>(false);
  const suppressNextCloudPushRef = useRef<boolean>(false);
  const progressRef = useRef<PersistentProgress>(progress);
  progressRef.current = progress;

  // S.K.A.T.E. duel & 3D snake run state
  const [duelRoundActive, setDuelRoundActive] = useState<boolean>(false);
  const [duelRoundKey, setDuelRoundKey] = useState<number>(0);
  const activeDuelRound = useMemo<SkateDuelRound>(() => buildSkateDuelRounds(1)[0], []);
  const [snakeSnapshot, setSnakeSnapshot] = useState<SnakeRaceSnapshot>(INITIAL_SNAKE_SNAPSHOT);
  const [snakeCamMode, setSnakeCamMode] = useState<SnakeCamMode>('helmet');
  const [snakeTargetLetter, setSnakeTargetLetter] = useState<string>('S');
  const [snakeDifficulty, setSnakeDifficulty] = useState<DuelDifficulty>('medium');

  const handleToggleSnakeCam = useCallback(() => {
    setSnakeCamMode((prev) => (prev === 'helmet' ? 'chase' : 'helmet'));
  }, []);

  const virtualInputRef = useRef<VirtualInputState>({
    held: { left: false, right: false, grind: false },
    queuedPresses: new Set(),
  });

  useEffect(() => {
    if (screen !== 'PLAYING' && !(screen === 'SKATE_DUEL' && duelRoundActive)) {
      virtualInputRef.current.held = { left: false, right: false, grind: false };
      virtualInputRef.current.queuedPresses.clear();
    }
  }, [screen, duelRoundActive]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // Ignore storage quota errors
    }
  }, [progress]);

  // Auth listener
  useEffect(() => {
    const unsub = subscribeToAuth((user) => {
      setCloudUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudReady(false);
        hasCloudDocRef.current = false;
        setCloudSaveStatus('local');
        setCloudNotice('');
      }
    });
    return unsub;
  }, []);

  // Firestore real-time cloud save listener (only when authenticated)
  useEffect(() => {
    if (!authReady || !cloudUser) return;
    let initialLoadHandled = false;
    setCloudSaveStatus('saving');

    const unsub = subscribeToPlayerProgress(
      cloudUser.uid,
      (cloudData) => {
        if (!initialLoadHandled) {
          initialLoadHandled = true;
          if (!cloudData) {
            hasCloudDocRef.current = false;
            setCloudReady(true);
            void savePlayerProgressToCloud(cloudUser.uid, progressRef.current, false)
              .then(() => {
                hasCloudDocRef.current = true;
                setCloudSaveStatus('saved');
              })
              .catch(() => {
                setCloudSaveStatus('error');
                setCloudNotice('Could not write initial cloud save.');
              });
          } else {
            hasCloudDocRef.current = true;
            const merged = mergeProgress(progressRef.current, cloudData);
            suppressNextCloudPushRef.current = true;
            setProgress(merged);
            setCloudReady(true);

            if (JSON.stringify(merged) !== JSON.stringify(cloudData)) {
              void savePlayerProgressToCloud(cloudUser.uid, merged, true)
                .then(() => setCloudSaveStatus('saved'))
                .catch(() => setCloudSaveStatus('error'));
            } else {
              setCloudSaveStatus('saved');
            }
          }
          return;
        }

        if (cloudData) {
          hasCloudDocRef.current = true;
          suppressNextCloudPushRef.current = true;
          setProgress(cloudData);
          setCloudSaveStatus('saved');
        }
      },
      (err) => {
        setCloudSaveStatus('error');
        setCloudNotice(err.message);
      }
    );

    return unsub;
  }, [authReady, cloudUser]);

  // Auto-save changes to Firestore whenever progress updates while signed in
  useEffect(() => {
    if (!authReady || !cloudUser || !cloudReady) return;
    if (suppressNextCloudPushRef.current) {
      suppressNextCloudPushRef.current = false;
      return;
    }

    setCloudSaveStatus('saving');
    const timer = window.setTimeout(() => {
      void savePlayerProgressToCloud(
        cloudUser.uid,
        progressRef.current,
        hasCloudDocRef.current
      )
        .then(() => {
          hasCloudDocRef.current = true;
          setCloudSaveStatus('saved');
          setCloudNotice('');
        })
        .catch(() => {
          setCloudSaveStatus('error');
          setCloudNotice('Cloud save sync failed.');
        });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [progress, authReady, cloudUser, cloudReady]);

  const handleSaveProgressAction = useCallback(async () => {
    soundFX.unlock();
    if (!cloudUser) {
      try {
        setCloudSaveStatus('saving');
        setCloudNotice('');
        await signInWithGoogleForSave();
        soundFX.collectCan();
      } catch (err) {
        setCloudSaveStatus('error');
        setCloudNotice(
          err instanceof Error ? err.message : 'Google Sign-In was cancelled.'
        );
      }
      return;
    }

    try {
      setCloudSaveStatus('saving');
      await savePlayerProgressToCloud(
        cloudUser.uid,
        progressRef.current,
        hasCloudDocRef.current
      );
      hasCloudDocRef.current = true;
      setCloudSaveStatus('saved');
      setCloudNotice('');
      soundFX.collectCan();
    } catch (err) {
      setCloudSaveStatus('error');
      setCloudNotice(err instanceof Error ? err.message : 'Cloud save failed.');
    }
  }, [cloudUser]);

  const handleSignOutCloud = useCallback(async () => {
    await signOutFromCloud();
    setCloudSaveStatus('local');
    setCloudNotice('');
  }, []);

  const currentLevelConfig = useMemo(
    () => buildLevel(progress.currentLevel),
    [progress.currentLevel, runSeed]
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundFX.setMuted(next);
      return next;
    });
  }, []);

  const startRun = useCallback(() => {
    soundFX.unlock();
    soundFX.ollie();
    setHud(INITIAL_HUD);
    setRunSeed((s) => s + 1);
    setScreen('PLAYING');
  }, []);

  // Enter / Space starts game from Title Screen
  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        startRun();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, startRun]);

  const handlePauseToggle = useCallback(() => {
    setScreen((prev) => {
      if (prev === 'PLAYING') return 'PAUSED';
      if (prev === 'PAUSED') return 'PLAYING';
      return prev;
    });
  }, []);

  const handleLevelComplete = useCallback((summary: RunSummary) => {
    soundFX.roundWin();
    setLastRun(summary);
    setProgress((prev) => {
      const nextBank = { ...prev.unlockedLetterBank };
      for (const ch of summary.unlockedLetters) {
        nextBank[ch] = (nextBank[ch] || 0) + 1;
      }
      return {
        ...prev,
        sprayCans: prev.sprayCans + summary.cansCollected,
        highScore: Math.max(prev.highScore, summary.score),
        unlockedLetterBank: nextBank,
      };
    });
    setScreen('SHOP_BILLBOARD');
  }, []);

  const handlePaintPiece = useCallback(
    (piece: BillboardPiece, placement: 'front' | 'back' | 'weave' = 'front') => {
      setProgress((prev) => {
        const count = prev.unlockedLetterBank[piece.char] || 0;
        if (count <= 0) return prev;
        const extraCost = Math.max(0, piece.extraCanCost || 0);
        if (prev.sprayCans < extraCost) return prev;
        const nextBank = { ...prev.unlockedLetterBank };
        if (count <= 1) {
          delete nextBank[piece.char];
        } else {
          nextBank[piece.char] = count - 1;
        }
        let nextPieces: BillboardPiece[];
        if (placement === 'back') {
          nextPieces = [piece, ...prev.billboardPieces];
        } else if (placement === 'weave' && prev.billboardPieces.length >= 1) {
          nextPieces = [
            ...prev.billboardPieces.slice(0, -1),
            piece,
            prev.billboardPieces[prev.billboardPieces.length - 1],
          ];
        } else {
          nextPieces = [...prev.billboardPieces, piece];
        }
        return {
          ...prev,
          sprayCans: prev.sprayCans - extraCost,
          unlockedLetterBank: nextBank,
          billboardPieces: nextPieces,
        };
      });
    },
    []
  );

  const handleUndoLastPiece = useCallback(() => {
    setProgress((prev) => {
      if (prev.billboardPieces.length === 0) return prev;
      const removed = prev.billboardPieces[prev.billboardPieces.length - 1];
      const nextBank = { ...prev.unlockedLetterBank };
      nextBank[removed.char] = (nextBank[removed.char] || 0) + 1;
      const refund = Math.max(0, removed.extraCanCost || 0);
      return {
        ...prev,
        sprayCans: prev.sprayCans + refund,
        unlockedLetterBank: nextBank,
        billboardPieces: prev.billboardPieces.slice(0, -1),
      };
    });
  }, []);

  const handleShiftBillboardLayer = useCallback((direction: 'tuck' | 'bring_top') => {
    setProgress((prev) => {
      if (prev.billboardPieces.length < 2) return prev;
      const nextPieces = [...prev.billboardPieces];
      if (direction === 'tuck') {
        const last = nextPieces.pop()!;
        nextPieces.unshift(last);
      } else {
        const first = nextPieces.shift()!;
        nextPieces.push(first);
      }
      return {
        ...prev,
        billboardPieces: nextPieces,
      };
    });
  }, []);

  const handleChangeBillboardSurface = useCallback((surface: BillboardSurfaceId) => {
    setProgress((prev) => ({
      ...prev,
      billboardSurface: surface,
    }));
  }, []);

  const handleAddBillboardStroke = useCallback((stroke: BillboardStroke) => {
    setProgress((prev) => ({
      ...prev,
      billboardStrokes: [...(prev.billboardStrokes || []), stroke].slice(-80),
    }));
  }, []);

  const handleUndoLastStroke = useCallback(() => {
    setProgress((prev) => {
      const list = prev.billboardStrokes || [];
      if (list.length === 0) return prev;
      return {
        ...prev,
        billboardStrokes: list.slice(0, -1),
      };
    });
  }, []);

  const handleClearBillboardStrokes = useCallback(() => {
    setProgress((prev) => {
      if (!prev.billboardStrokes || prev.billboardStrokes.length === 0) return prev;
      return {
        ...prev,
        billboardStrokes: [],
      };
    });
  }, []);

  const handleClearBillboard = useCallback(() => {
    setProgress((prev) => {
      const hasPieces = prev.billboardPieces.length > 0;
      const hasStrokes = (prev.billboardStrokes || []).length > 0;
      if (!hasPieces && !hasStrokes) return prev;
      const nextBank = { ...prev.unlockedLetterBank };
      let refund = 0;
      for (const p of prev.billboardPieces) {
        nextBank[p.char] = (nextBank[p.char] || 0) + 1;
        refund += Math.max(0, p.extraCanCost || 0);
      }
      return {
        ...prev,
        sprayCans: prev.sprayCans + refund,
        unlockedLetterBank: nextBank,
        billboardPieces: [],
        billboardStrokes: [],
      };
    });
  }, []);

  const handleTradeLettersForCans = useCallback((chars: string[]) => {
    setProgress((prev) => {
      const nextBank = { ...prev.unlockedLetterBank };
      for (const ch of chars) {
        const cur = nextBank[ch] || 0;
        if (cur <= 0) return prev;
        if (cur === 1) delete nextBank[ch];
        else nextBank[ch] = cur - 1;
      }
      return {
        ...prev,
        sprayCans: prev.sprayCans + 1,
        unlockedLetterBank: nextBank,
      };
    });
  }, []);

  const handleBuyGraffitiStyle = useCallback(
    (styleId: GraffitiStyleId, cost: number) => {
      setProgress((prev) => {
        if (prev.unlockedStyles.includes(styleId) || prev.sprayCans < cost) {
          return prev;
        }
        if (
          styleId === 'wildstyle' &&
          prev.skateChallengeLetters.length < 1 &&
          !prev.defeatedDogAtSkate
        ) {
          return prev;
        }
        return {
          ...prev,
          sprayCans: prev.sprayCans - cost,
          unlockedStyles: [...prev.unlockedStyles, styleId],
        };
      });
    },
    []
  );

  const handleBuySkateUpgrade = useCallback(
    (upgradeId: SkateUpgradeId, cost: number) => {
      setProgress((prev) => {
        const curLvl = prev.skateUpgrades[upgradeId] || 0;
        if (curLvl >= 3 || prev.sprayCans < cost) return prev;
        return {
          ...prev,
          sprayCans: prev.sprayCans - cost,
          skateUpgrades: {
            ...prev.skateUpgrades,
            [upgradeId]: curLvl + 1,
          },
        };
      });
    },
    []
  );

  const handleStartSkateDuel = useCallback(() => {
    setDuelRoundActive(false);
    setDuelRoundKey((k) => k + 1);
    setHud(INITIAL_HUD);
    setSnakeSnapshot(INITIAL_SNAKE_SNAPSHOT);
    setScreen('SKATE_DUEL');
  }, []);

  const handleRecordChallengeLetter = useCallback((letter: string) => {
    const upper = letter.toUpperCase();
    if (!SKATE_ORDER.includes(upper)) return;
    setProgress((prev) => {
      if (prev.skateChallengeLetters.includes(upper)) return prev;
      const nextSet = new Set([...prev.skateChallengeLetters, upper]);
      const nextLetters = SKATE_ORDER.filter((ch) => nextSet.has(ch));
      return {
        ...prev,
        skateChallengeLetters: nextLetters,
      };
    });
  }, []);

  const handleSpendChallengeCans = useCallback((cost: number) => {
    if (cost <= 0) return;
    soundFX.sprayPaint();
    setProgress((prev) => {
      if (prev.sprayCans < cost) return prev;
      return {
        ...prev,
        sprayCans: prev.sprayCans - cost,
      };
    });
  }, []);

  const handleDuelFinished = useCallback(
    (
      wonShowdown: boolean,
      playerTotalScore: number,
      unlockedWildStyle: boolean,
      _collectedCount: number
    ) => {
      if (wonShowdown || unlockedWildStyle) {
        soundFX.roundWin();
      }
      setProgress((prev) => {
        const canBonus = unlockedWildStyle ? 6 : wonShowdown ? 3 : 0;
        const nextRecorded = unlockedWildStyle ? [...SKATE_ORDER] : prev.skateChallengeLetters;
        return {
          ...prev,
          defeatedDogAtSkate: prev.defeatedDogAtSkate || unlockedWildStyle,
          skateChallengeLetters: nextRecorded,
          skateBestScore: Math.max(prev.skateBestScore, playerTotalScore),
          sprayCans: prev.sprayCans + canBonus,
          dogHighScoreToBeat: unlockedWildStyle
            ? Math.max(prev.dogHighScoreToBeat, playerTotalScore + 400)
            : prev.dogHighScoreToBeat,
        };
      });
    },
    []
  );

  const handleNextLevel = useCallback(() => {
    soundFX.ollie();
    setProgress((prev) => ({
      ...prev,
      currentLevel: prev.currentLevel + 1,
    }));
    setHud(INITIAL_HUD);
    setRunSeed((s) => s + 1);
    setScreen('PLAYING');
  }, []);

  const handleReplayLevel = useCallback(() => {
    soundFX.ollie();
    setHud(INITIAL_HUD);
    setRunSeed((s) => s + 1);
    setScreen('PLAYING');
  }, []);

  const handleSelectKitten = useCallback((id: KittenId) => {
    soundFX.ollie();
    setProgress((prev) => ({ ...prev, selectedKitten: id }));
  }, []);

  return (
    <div className="relative w-screen h-screen bg-[#111317] overflow-hidden flex items-center justify-center">
      {/* TITLE SCREEN */}
      {screen === 'TITLE_MENU' && (
        <div className="relative w-full h-full flex items-center">
          {/* Illustrated Key-Art Backdrop */}
          {!backdropErr ? (
            <img
              src={TITLE_BACKDROP_URL}
              alt="Sunset junkyard skatepark backdrop"
              referrerPolicy="no-referrer"
              onError={() => setBackdropErr(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#161B26] via-[#3B2829] to-[#D97736]" />
          )}

          {/* Measured left-side scrim for WCAG AA contrast over calm negative space */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D11]/95 via-[#0B0D11]/75 to-transparent" />

          {/* Top-right Sound Toggle */}
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="absolute top-5 right-5 z-20 p-2.5 rounded-lg bg-[#15181E]/90 border border-[#2C3340] text-[#F5EFE6] hover:bg-[#1F242D] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          {/* Left Hero Lockup & Controls */}
          <div className="relative z-10 max-w-xl w-full max-h-full overflow-y-auto px-7 sm:px-12 py-6 flex flex-col gap-4">
            {/* Bespoke SVG Title Lockup */}
            <div className="space-y-2.5">
              <svg
                viewBox="0 0 460 118"
                className="w-full max-w-[380px] h-auto overflow-visible"
                role="img"
                aria-label="Street Canvas!"
              >
                <defs>
                  <linearGradient id="shredGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FACC15" />
                    <stop offset="55%" stopColor="#F97316" />
                    <stop offset="100%" stopColor="#EA580C" />
                  </linearGradient>
                </defs>
                <text
                  x="4"
                  y="54"
                  fill="#090B0E"
                  stroke="#090B0E"
                  strokeWidth="10"
                  strokeLinejoin="round"
                  fontFamily="'Bricolage Grotesque', sans-serif"
                  fontWeight="800"
                  fontSize="52"
                  letterSpacing="-1.5"
                >
                  STREET
                </text>
                <text
                  x="0"
                  y="50"
                  fill="#F5EFE6"
                  fontFamily="'Bricolage Grotesque', sans-serif"
                  fontWeight="800"
                  fontSize="52"
                  letterSpacing="-1.5"
                >
                  STREET
                </text>
                <text
                  x="6"
                  y="104"
                  fill="#090B0E"
                  stroke="#090B0E"
                  strokeWidth="10"
                  strokeLinejoin="round"
                  fontFamily="'Bricolage Grotesque', sans-serif"
                  fontWeight="800"
                  fontSize="54"
                  letterSpacing="-1"
                >
                  CANVAS!
                </text>
                <text
                  x="2"
                  y="100"
                  fill="url(#shredGrad)"
                  fontFamily="'Bricolage Grotesque', sans-serif"
                  fontWeight="800"
                  fontSize="54"
                  letterSpacing="-1"
                >
                  CANVAS!
                </text>
                {/* Inline wheel accent */}
                <circle cx="292" cy="84" r="9" fill="#14B8A6" stroke="#090B0E" strokeWidth="3" />
                <circle cx="318" cy="84" r="9" fill="#14B8A6" stroke="#090B0E" strokeWidth="3" />
                <line x1="280" y1="95" x2="332" y2="95" stroke="#F5EFE6" strokeWidth="3" strokeLinecap="round" />
              </svg>

              <p className="text-sm sm:text-base text-[#CBD5E1] max-w-md leading-relaxed">
                Rollerblade across rusted car ramps and steel rails, pull tricks to unlock{' '}
                <span className="text-[#FACC15] font-semibold">Capital</span> &amp;{' '}
                <span className="text-[#14B8A6] font-semibold">lowercase</span> letters, and face the Junkyard Dog at S.K.A.T.E. to paint the shop billboard.
              </p>
            </div>

            {/* Kitten Skater Selector */}
            <div className="flex items-center gap-3.5 bg-[#15181E]/90 border border-[#2C3340] rounded-xl p-3">
              <div className="w-14 h-14 rounded-lg overflow-hidden border border-[#334155] shrink-0 bg-[#111317]">
                {!kittenImgErr ? (
                  <img
                    src={KITTEN_PORTRAIT_URL}
                    alt="Rollerblading kitten"
                    referrerPolicy="no-referrer"
                    onError={() => setKittenImgErr(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-[#F97316]" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs text-[#94A3B8] mb-1.5">Choose Kitten Skater</div>
                <div className="flex flex-wrap gap-1.5">
                  {KITTEN_SKINS.map((skin) => {
                    const active = progress.selectedKitten === skin.id;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        onClick={() => handleSelectKitten(skin.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#F97316] text-[#111317]'
                            : 'bg-[#1F242D] text-[#E2E8F0] hover:bg-[#2A313D]'
                        }`}
                      >
                        {skin.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Primary Starter Buttons: Park Run, S.K.A.T.E. Showdown, & Dog Shop */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={startRun}
                className="flex items-center gap-2 px-6 py-3 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] font-display font-extrabold text-base tracking-tight transition-transform active:scale-95 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Start Park Run (Lv {progress.currentLevel})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFX.unlock();
                  handleStartSkateDuel();
                }}
                className="flex items-center gap-2 px-4 py-3 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#091214] font-display font-extrabold text-sm transition-transform active:scale-95 cursor-pointer"
              >
                <Trophy className="w-4 h-4" />
                <span>S.K.A.T.E. Showdown</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFX.unlock();
                  setScreen('SHOP_BILLBOARD');
                }}
                className="px-4 py-3 rounded-lg bg-[#1F242D] hover:bg-[#2A313D] border border-[#334155] text-sm font-semibold text-[#F5EFE6] transition-colors cursor-pointer"
              >
                Dog Shop &amp; Billboard
              </button>
            </div>

            {/* S.K.A.T.E. Challenge Letter Progression Tracker */}
            <div className="flex items-center justify-between gap-3 bg-[#15181E]/90 border border-[#2C3340] rounded-xl px-4 py-2">
              <span className="text-xs font-medium text-[#94A3B8]">
                S.K.A.T.E. Challenge Tracker ({progress.skateChallengeLetters.length}/5)
              </span>
              <div className="flex items-center gap-1.5">
                {SKATE_ORDER.map((ltr) => {
                  const recorded = progress.skateChallengeLetters.includes(ltr);
                  return (
                    <span
                      key={ltr}
                      className={`w-6 h-6 rounded border font-display font-extrabold text-xs flex items-center justify-center ${
                        recorded
                          ? 'bg-[#84CC16]/20 border-[#84CC16] text-[#84CC16]'
                          : 'bg-[#1B2029] border-[#2C3340] text-[#475569]'
                      }`}
                    >
                      {ltr}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Cloud Save Account Strip */}
            <div className="flex flex-wrap items-center gap-3 bg-[#15181E]/90 border border-[#2C3340] rounded-xl px-4 py-2.5">
              {cloudUser ? (
                <>
                  <div className="flex items-center gap-2 text-xs text-[#E2E8F0] min-w-0">
                    <CloudCheck className="w-4 h-4 text-[#84CC16] shrink-0" />
                    <span className="truncate font-medium">
                      {cloudUser.displayName || 'Skater'} ·{' '}
                      <span className="text-[#84CC16]">
                        {cloudSaveStatus === 'saving'
                          ? 'Saving...'
                          : cloudSaveStatus === 'error'
                          ? 'Sync Error'
                          : 'Cloud Saved'}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => void handleSaveProgressAction()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#14B8A6] hover:bg-[#0D9488] text-[#091214] text-xs font-bold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Progress</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSignOutCloud()}
                      aria-label="Sign out of cloud save"
                      className="p-1.5 rounded-md bg-[#232934] hover:bg-[#2F3746] text-[#94A3B8] hover:text-[#F5EFE6] cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                    <Cloud className="w-4 h-4 text-[#38BDF8] shrink-0" />
                    <span>Saved locally on device. Sign in to save across devices.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSaveProgressAction()}
                    className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#1F242D] hover:bg-[#2A313D] border border-[#38BDF8]/50 text-[#F5EFE6] text-xs font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>Save Progress (Google)</span>
                  </button>
                </>
              )}
              {cloudNotice && (
                <div className="w-full text-[11px] text-[#FCA5A5]">{cloudNotice}</div>
              )}
            </div>

            {/* Single Flat Control Hint Line */}
            <div className="text-xs text-[#94A3B8] font-mono-num">
              A/D Skate · Space Jump · F/L Flip (2× Jump) · S Grind · K/J Spin · Esc Pause
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY OR 3D S.K.A.T.E. SNAKE RUN */}
      {screen !== 'TITLE_MENU' && (
        <div className="relative w-full h-full flex items-center justify-center bg-[#0B0D11]">
          {screen === 'SKATE_DUEL' ? (
            <div className="w-full h-full relative">
              <SnakeRun3DCanvas
                kittenId={progress.selectedKitten}
                skateUpgrades={progress.skateUpgrades}
                targetLetter={snakeTargetLetter}
                difficulty={snakeDifficulty}
                raceActive={duelRoundActive}
                raceKey={duelRoundKey}
                cameraMode={snakeCamMode}
                onToggleCamera={handleToggleSnakeCam}
                virtualInputRef={virtualInputRef}
                onSnapshot={setSnakeSnapshot}
              />
            </div>
          ) : (
            <div className="w-full h-full max-w-[1600px] max-h-[820px] aspect-[1280/560] relative">
              <SkateCanvas
                mode="course"
                paused={screen === 'PAUSED' || screen === 'SHOP_BILLBOARD'}
                levelConfig={currentLevelConfig}
                kittenId={progress.selectedKitten}
                skateUpgrades={progress.skateUpgrades}
                billboardPieces={progress.billboardPieces}
                billboardSurface={progress.billboardSurface || 'panel'}
                billboardStrokes={progress.billboardStrokes || []}
                duelRound={activeDuelRound}
                duelRoundActive={false}
                duelRoundKey={duelRoundKey}
                virtualInputRef={virtualInputRef}
                onHudUpdate={setHud}
                onLevelComplete={handleLevelComplete}
                onPauseToggle={handlePauseToggle}
              />
            </div>
          )}

          {/* LOW-OCCLUSION COURSE HUD (>85% viewport unobstructed) */}
          {(screen === 'PLAYING' || screen === 'PAUSED') && (
            <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4">
              {/* Top Edge Cluster */}
              <div className="flex items-start justify-between gap-4">
                {/* Left Score & Combo */}
                <div className="bg-[#12151B]/90 border border-[#2C3340] rounded-lg px-3.5 py-2 flex items-center gap-4">
                  <div>
                    <div className="text-[11px] text-[#94A3B8]">
                      Lv {currentLevelConfig.levelNumber} · {currentLevelConfig.name}
                    </div>
                    <div className="font-mono-num text-xl font-bold text-[#F5EFE6]">
                      {hud.score.toLocaleString()}
                    </div>
                  </div>

                  {hud.comboCount > 0 && (
                    <div className="border-l border-[#2C3340] pl-3">
                      <div className="text-[11px] text-[#F97316] font-semibold">
                        COMBO ×{hud.comboMultiplier}
                      </div>
                      <div className="text-xs font-medium text-[#FACC15] whitespace-nowrap">
                        {hud.activeTrickLabel || `${hud.comboCount} Tricks`}
                      </div>
                    </div>
                  )}
                </div>

                {/* Center Course Progress */}
                <div className="hidden md:flex flex-col items-center gap-1 bg-[#12151B]/90 border border-[#2C3340] rounded-lg px-4 py-2 min-w-[240px]">
                  <div className="w-full flex items-center justify-between text-[11px] text-[#94A3B8]">
                    <span>To Dog&apos;s Shop</span>
                    <span className="font-mono-num text-[#F5EFE6]">{hud.progressPct}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#232934] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#F97316] transition-all duration-100"
                      style={{ width: `${hud.progressPct}%` }}
                    />
                  </div>
                </div>

                {/* Right Cans, Letters & Utility Buttons */}
                <div className="flex items-center gap-2.5">
                  <div className="bg-[#12151B]/90 border border-[#2C3340] rounded-lg px-3.5 py-2 flex items-center gap-4 text-xs">
                    <div>
                      <span className="text-[#94A3B8]">Cans </span>
                      <span className="font-mono-num font-bold text-[#F97316]">
                        {progress.sprayCans + hud.cansCollected}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#94A3B8]">Letters </span>
                      <span className="font-mono-num font-bold text-[#14B8A6]">
                        {hud.unlockedLetters.length}
                      </span>
                    </div>
                    <div className="hidden sm:block text-[#94A3B8]">
                      Bonus:{' '}
                      <span className="font-mono-num font-bold text-[#FACC15]">
                        {currentLevelConfig.bonusWord}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                    className="pointer-events-auto p-2.5 rounded-lg bg-[#12151B]/90 border border-[#2C3340] text-[#F5EFE6] hover:bg-[#1F242D] cursor-pointer"
                  >
                    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={handlePauseToggle}
                    aria-label="Pause game"
                    className="pointer-events-auto p-2.5 rounded-lg bg-[#12151B]/90 border border-[#2C3340] text-[#F5EFE6] hover:bg-[#1F242D] cursor-pointer"
                  >
                    <Pause className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Bottom Strip: Collected Letters Preview & Trick Hint */}
              <div className="flex items-end justify-between gap-4">
                <div className="bg-[#12151B]/90 border border-[#2C3340] rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs">
                  <span className="text-[#94A3B8]">Unlocked:</span>
                  {hud.unlockedLetters.length === 0 ? (
                    <span className="text-[#64748B]">Pull tricks through letters!</span>
                  ) : (
                    <div className="flex items-center gap-1 font-display font-bold text-sm">
                      {hud.unlockedLetters.slice(-12).map((ch, i) => (
                        <span
                          key={`${ch}_${i}`}
                          className={
                            ch === ch.toUpperCase() ? 'text-[#FACC15]' : 'text-[#14B8A6]'
                          }
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="hidden sm:block bg-[#12151B]/90 border border-[#2C3340] rounded-lg px-3 py-1.5 text-[11px] text-[#94A3B8] font-mono-num">
                  Space Jump · F/L Flip 2× · S Grind · K/J Spin
                </div>
              </div>
            </div>
          )}

          {/* ON-SCREEN TOUCH / BUTTON CONTROLLER (4 Actions + Carve Pad) */}
          {(screen === 'PLAYING' || (screen === 'SKATE_DUEL' && duelRoundActive)) && (
            <TouchController inputRef={virtualInputRef} />
          )}

          {/* PAUSE MODAL */}
          {screen === 'PAUSED' && (
            <div className="fixed inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
              <div className="max-w-sm w-full bg-[#15181E] border border-[#2C3340] rounded-xl p-6 space-y-4 text-center">
                <h2 className="font-display text-2xl font-bold text-[#F5EFE6]">
                  Run Paused
                </h2>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  Use Jump, Flip (Double Jump), Grind, or Spin while passing through Capital or lowercase letters to unlock them for the Overhead Billboard.
                </p>
                <div className="flex flex-col gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setScreen('PLAYING')}
                    className="w-full py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] font-bold text-sm cursor-pointer"
                  >
                    Resume Run
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveProgressAction()}
                    className="w-full py-2.5 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#091214] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>
                      {cloudUser
                        ? cloudSaveStatus === 'saving'
                          ? 'Saving Progress...'
                          : 'Save Progress to Cloud'
                        : 'Sign in with Google to Save Progress'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReplayLevel}
                    className="w-full py-2.5 rounded-lg bg-[#232934] hover:bg-[#2F3746] text-[#F5EFE6] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restart Level</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen('TITLE_MENU')}
                    className="w-full py-2 rounded-lg text-[#94A3B8] hover:text-[#F5EFE6] text-xs font-medium cursor-pointer"
                  >
                    Return to Title Screen
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* END-OF-LEVEL JUNKYARD DOG SHOP & BILLBOARD */}
          {screen === 'SHOP_BILLBOARD' && (
            <ShopBillboardModal
              progress={progress}
              lastRun={lastRun}
              cloudSignedIn={!!cloudUser}
              cloudSaveStatus={cloudSaveStatus}
              onSaveProgress={() => void handleSaveProgressAction()}
              onPaintPiece={handlePaintPiece}
              onUndoLastPiece={handleUndoLastPiece}
              onShiftBillboardLayer={handleShiftBillboardLayer}
              onChangeBillboardSurface={handleChangeBillboardSurface}
              onAddBillboardStroke={handleAddBillboardStroke}
              onUndoLastStroke={handleUndoLastStroke}
              onClearBillboardStrokes={handleClearBillboardStrokes}
              onClearBillboard={handleClearBillboard}
              onTradeLettersForCans={handleTradeLettersForCans}
              onBuyGraffitiStyle={handleBuyGraffitiStyle}
              onBuySkateUpgrade={handleBuySkateUpgrade}
              onStartSkateDuel={handleStartSkateDuel}
              onNextLevel={handleNextLevel}
              onReplayLevel={handleReplayLevel}
            />
          )}

          {/* 3D S.K.A.T.E. SNAKE RUN OVERLAY */}
          {screen === 'SKATE_DUEL' && (
            <SkateDuelOverlay
              sprayCans={progress.sprayCans}
              recordedChallengeLetters={progress.skateChallengeLetters}
              snapshot={snakeSnapshot}
              roundActive={duelRoundActive}
              difficulty={snakeDifficulty}
              cameraMode={snakeCamMode}
              onDifficultyChange={setSnakeDifficulty}
              onTargetLetterChange={setSnakeTargetLetter}
              onToggleCamera={handleToggleSnakeCam}
              onSetRoundActive={setDuelRoundActive}
              onTriggerRoundReset={() => {
                setDuelRoundKey((k) => k + 1);
                setSnakeSnapshot({
                  ...INITIAL_SNAKE_SNAPSHOT,
                  cameraMode: snakeCamMode,
                  countdown: 3,
                });
              }}
              onRecordChallengeLetter={handleRecordChallengeLetter}
              onSpendChallengeCans={handleSpendChallengeCans}
              onDuelFinished={handleDuelFinished}
              onExitToShop={() => {
                setDuelRoundActive(false);
                setScreen('SHOP_BILLBOARD');
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
