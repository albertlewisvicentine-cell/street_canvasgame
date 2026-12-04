import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  Eraser,
  Lock,
  Paintbrush,
  RotateCcw,
  Save,
  ShoppingBag,
  Sparkles,
  Trophy,
  Undo2,
} from 'lucide-react';
import { soundFX } from '../game/audio';
import { drawGraffitiGlyph } from '../game/graffitiRenderer';
import {
  BillboardPiece,
  GRAFFITI_UPGRADES,
  GraffitiStyleId,
  PAINT_COLORS,
  PersistentProgress,
  RunSummary,
  SKATE_UPGRADES,
  SkateUpgradeId,
} from '../game/types';

const DOG_PORTRAIT_URL = '/src/assets/images/merchant_junkyard_dog_1796348165406.jpg';

interface ShopBillboardModalProps {
  progress: PersistentProgress;
  lastRun: RunSummary | null;
  cloudSignedIn: boolean;
  cloudSaveStatus: 'local' | 'saving' | 'saved' | 'error';
  onSaveProgress: () => void;
  onPaintPiece: (piece: BillboardPiece) => void;
  onUndoLastPiece: () => void;
  onClearBillboard: () => void;
  onTradeLettersForCans: (chars: string[]) => void;
  onBuyGraffitiStyle: (styleId: GraffitiStyleId, cost: number) => void;
  onBuySkateUpgrade: (upgradeId: SkateUpgradeId, cost: number) => void;
  onStartSkateDuel: () => void;
  onNextLevel: () => void;
  onReplayLevel: () => void;
}

export const ShopBillboardModal: React.FC<ShopBillboardModalProps> = ({
  progress,
  lastRun,
  cloudSignedIn,
  cloudSaveStatus,
  onSaveProgress,
  onPaintPiece,
  onUndoLastPiece,
  onClearBillboard,
  onTradeLettersForCans,
  onBuyGraffitiStyle,
  onBuySkateUpgrade,
  onStartSkateDuel,
  onNextLevel,
  onReplayLevel,
}) => {
  const billboardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeTab, setActiveTab] = useState<'paint' | 'graffiti' | 'gear'>('paint');
  const [selectedChar, setSelectedChar] = useState<string>('');
  const [selectedStyle, setSelectedStyle] = useState<GraffitiStyleId>('tag');
  const [selectedColor, setSelectedColor] = useState<string>(PAINT_COLORS[0].hex);
  const [letterScale, setLetterScale] = useState<number>(1.0);
  const [letterTilt, setLetterTilt] = useState<number>(0);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [dogMessage, setDogMessage] = useState<string>(
    lastRun?.bonusWordHit
      ? `Clean line, kitten! Bonus word "${lastRun.unlockedLetters.slice(0, 3).join('')}" scored +3 extra Spray Cans.`
      : 'Turn in your unlocked letters to paint my overhead billboard, or spend Spray Cans on fresh styles.'
  );
  const [imgError, setImgError] = useState(false);

  const availableLetters = useMemo(() => {
    const entries = Object.entries(progress.unlockedLetterBank).filter(([, count]) => count > 0);
    // Sort uppercase first A-Z, then lowercase a-z
    return entries.sort(([a], [b]) => {
      const aUpper = a === a.toUpperCase();
      const bUpper = b === b.toUpperCase();
      if (aUpper !== bUpper) return aUpper ? -1 : 1;
      return a.localeCompare(b);
    });
  }, [progress.unlockedLetterBank]);

  const totalBankCount = useMemo(
    () => availableLetters.reduce((sum, [, count]) => sum + count, 0),
    [availableLetters]
  );

  // Auto-select first available letter if current selection ran out
  useEffect(() => {
    if (!selectedChar || (progress.unlockedLetterBank[selectedChar] || 0) <= 0) {
      if (availableLetters.length > 0) {
        setSelectedChar(availableLetters[0][0]);
      } else {
        setSelectedChar('');
      }
    }
  }, [availableLetters, progress.unlockedLetterBank, selectedChar]);

  // Style compatibility check
  const styleRestrictionError = useMemo(() => {
    if (!selectedChar) return null;
    const isUpper = selectedChar === selectedChar.toUpperCase();
    const def = GRAFFITI_UPGRADES.find((g) => g.id === selectedStyle);
    if (!def) return null;
    if (def.caseRestriction === 'upper' && !isUpper) {
      return 'Bubble Throw-Up only paints CAPITAL letters (A–Z). Switch to a Capital letter or another style.';
    }
    if (def.caseRestriction === 'lower' && isUpper) {
      return 'Wild Style only paints lowercase letters (a–z). Switch to a lowercase letter or another style.';
    }
    if (selectedStyle === 'wildstyle' && !progress.defeatedDogAtSkate) {
      return 'Collect 5/5 S.K.A.T.E. letters in the Showdown vs Dog to unlock Wild Style!';
    }
    return null;
  }, [selectedChar, selectedStyle, progress.defeatedDogAtSkate]);

  // Draw the live interactive Overhead Billboard canvas
  useEffect(() => {
    const canvas = billboardCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    // Weathered steel billboard backing
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#161B22');
    bgGrad.addColorStop(1, '#0D1117');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle corrugated metal ribs
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 2;
    for (let rx = 0; rx < w; rx += 28) {
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx, h);
      ctx.stroke();
    }

    // Rivet border frame
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    if (progress.billboardPieces.length === 0) {
      ctx.fillStyle = 'rgba(245, 239, 230, 0.25)';
      ctx.font = '700 18px "Bricolage Grotesque", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CLICK ANYWHERE TO SPRAY YOUR UNLOCKED LETTERS', w / 2, h / 2 - 10);
      ctx.font = '500 13px "DM Sans", sans-serif';
      ctx.fillText('Your graffiti stays painted above the shop on every run!', w / 2, h / 2 + 16);
    }

    for (const piece of progress.billboardPieces) {
      drawGraffitiGlyph(
        ctx,
        piece.char,
        piece.style,
        piece.color,
        piece.x * w,
        piece.y * h,
        52 * piece.scale,
        piece.rotation
      );
    }

    // Ghost cursor preview when hovering in Paint mode
    if (
      activeTab === 'paint' &&
      hoverPos &&
      selectedChar &&
      !styleRestrictionError &&
      progress.unlockedStyles.includes(selectedStyle)
    ) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      drawGraffitiGlyph(
        ctx,
        selectedChar,
        selectedStyle,
        selectedColor,
        hoverPos.x * w,
        hoverPos.y * h,
        52 * letterScale,
        letterTilt
      );
      ctx.restore();
    }
  }, [
    progress.billboardPieces,
    activeTab,
    hoverPos,
    selectedChar,
    selectedStyle,
    selectedColor,
    letterScale,
    letterTilt,
    styleRestrictionError,
  ]);

  const handleBillboardClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (activeTab !== 'paint') return;
    if (!selectedChar || (progress.unlockedLetterBank[selectedChar] || 0) <= 0) {
      setDogMessage('You need an unlocked letter from the skatepark first! Hit ramps & rails with tricks.');
      return;
    }
    if (!progress.unlockedStyles.includes(selectedStyle)) {
      setDogMessage('Unlock that graffiti style with Spray Paint Cans first!');
      return;
    }
    if (styleRestrictionError) {
      setDogMessage(styleRestrictionError);
      soundFX.lockedClank();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.16, Math.min(0.84, (e.clientY - rect.top) / rect.height));

    soundFX.sprayPaint();
    onPaintPiece({
      id: `gp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      char: selectedChar,
      style: selectedStyle,
      color: selectedColor,
      x,
      y,
      scale: letterScale,
      rotation: letterTilt,
    });
    setDogMessage(`Sprayed '${selectedChar}' in ${selectedStyle.toUpperCase()} right onto the billboard!`);
  };

  const handleQuickAutoPlace = () => {
    if (!selectedChar || (progress.unlockedLetterBank[selectedChar] || 0) <= 0) return;
    if (!progress.unlockedStyles.includes(selectedStyle) || styleRestrictionError) {
      if (styleRestrictionError) setDogMessage(styleRestrictionError);
      return;
    }
    const idx = progress.billboardPieces.length;
    const col = idx % 9;
    const row = Math.floor(idx / 9) % 2;
    const x = 0.12 + col * 0.095;
    const y = row === 0 ? 0.36 : 0.7;

    soundFX.sprayPaint();
    onPaintPiece({
      id: `gp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      char: selectedChar,
      style: selectedStyle,
      color: selectedColor,
      x,
      y,
      scale: letterScale,
      rotation: letterTilt,
    });
  };

  const handleTradeTwoForCan = () => {
    const pool: string[] = [];
    for (const [ch, cnt] of availableLetters) {
      for (let i = 0; i < cnt && pool.length < 2; i++) {
        pool.push(ch);
      }
      if (pool.length >= 2) break;
    }
    if (pool.length < 2) {
      setDogMessage('Bring me at least 2 letters to trade for a Spray Paint Can.');
      return;
    }
    soundFX.collectCan();
    onTradeLettersForCans(pool);
    setDogMessage(`Traded '${pool[0]}' + '${pool[1]}' for +1 Spray Paint Can!`);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 md:p-5 overflow-y-auto">
      <div className="w-full max-w-6xl bg-[#15181E] border border-[#2C3340] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
        {/* Top Run Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 bg-[#1B2028] border-b border-[#2C3340]">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-xl font-bold tracking-tight text-[#F5EFE6]">
              Junkyard Dog&apos;s Shop &amp; Overhead Billboard
            </h2>
            {lastRun && (
              <div className="hidden sm:flex items-center gap-2 text-xs text-[#94A3B8]">
                <span>Level {lastRun.levelNumber}: {lastRun.levelName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-[#FACC15]">
                  Score {lastRun.score.toLocaleString()}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-[#14B8A6]">
                  +{lastRun.unlockedLetters.length} Letters
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-[#94A3B8]">Spray Cans</span>
              <span className="font-mono-num text-base font-bold text-[#F97316]">
                {progress.sprayCans}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-[#94A3B8]">Stencils</span>
              <span className="font-mono-num text-base font-bold text-[#14B8A6]">
                {totalBankCount}
              </span>
            </div>
            <button
              type="button"
              onClick={onSaveProgress}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                cloudSignedIn && cloudSaveStatus === 'saved'
                  ? 'bg-[#84CC16]/20 border border-[#84CC16]/60 text-[#84CC16] hover:bg-[#84CC16]/30'
                  : 'bg-[#232934] border border-[#38BDF8]/50 text-[#F5EFE6] hover:bg-[#2F3746]'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {!cloudSignedIn
                  ? 'Save Progress (Google)'
                  : cloudSaveStatus === 'saving'
                  ? 'Saving...'
                  : cloudSaveStatus === 'saved'
                  ? 'Cloud Saved'
                  : 'Retry Save'}
              </span>
            </button>
          </div>
        </div>

        {/* Overhead Billboard Zone */}
        <div className="px-5 pt-4 pb-3 bg-[#101318] border-b border-[#2C3340]">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3 text-xs text-[#94A3B8]">
              <span className="font-semibold text-[#F5EFE6]">Overhead Shop Billboard</span>
              <span aria-hidden="true">·</span>
              <span>{progress.billboardPieces.length} Letters Painted</span>
              {progress.defeatedDogAtSkate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#84CC16] font-medium">
                    S.K.A.T.E. Champion ({progress.skateBestScore.toLocaleString()} pts)
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundFX.ollie();
                  onUndoLastPiece();
                }}
                disabled={progress.billboardPieces.length === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1F242D] text-[#E2E8F0] hover:bg-[#2A313D] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundFX.ollie();
                  onClearBillboard();
                }}
                disabled={progress.billboardPieces.length === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1F242D] text-[#E2E8F0] hover:bg-[#2A313D] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div className="relative rounded-lg overflow-hidden border-2 border-[#EA580C]/70 shadow-inner">
            <canvas
              ref={billboardCanvasRef}
              width={1040}
              height={210}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setHoverPos({
                  x: (e.clientX - rect.left) / rect.width,
                  y: (e.clientY - rect.top) / rect.height,
                });
              }}
              onMouseLeave={() => setHoverPos(null)}
              onClick={handleBillboardClick}
              className={`w-full h-[155px] md:h-[185px] block ${
                activeTab === 'paint' ? 'cursor-crosshair' : 'cursor-default'
              }`}
            />
          </div>
        </div>

        {/* Lower Split: Dog Merchant Counter (Left) + Active Workbench (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-y-auto">
          {/* Junkyard Dog Merchant Panel */}
          <div className="lg:col-span-4 p-4 bg-[#181C23] border-b lg:border-b-0 lg:border-r border-[#2C3340] flex flex-col justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-20 h-20 rounded-lg overflow-hidden border border-[#334155] shrink-0 bg-[#111317] flex items-center justify-center">
                {!imgError ? (
                  <img
                    src={DOG_PORTRAIT_URL}
                    alt="Junkyard Dog Shop Merchant"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Trophy className="w-8 h-8 text-[#F97316]" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-[#F5EFE6]">
                  Butch the Scrap Dog
                </h3>
                <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">
                  &ldquo;{dogMessage}&rdquo;
                </p>
              </div>
            </div>

            {/* S.K.A.T.E. Challenge Callout & Letter Tracker */}
            <div className="p-3.5 rounded-lg bg-[#111419] border border-[#2C3340] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#F5EFE6]">
                  Game of S.K.A.T.E.
                </span>
                <span className="font-mono-num text-xs text-[#84CC16] font-semibold">
                  Tracker: {progress.skateChallengeLetters.length}/5
                </span>
              </div>

              {/* Recorded S.K.A.T.E. Letter Progression Strip */}
              <div className="flex items-center gap-1.5">
                {['S', 'K', 'A', 'T', 'E'].map((ltr) => {
                  const collected = progress.skateChallengeLetters.includes(ltr);
                  return (
                    <span
                      key={ltr}
                      className={`flex-1 h-8 rounded-md border font-display font-extrabold text-sm flex items-center justify-center ${
                        collected
                          ? 'bg-[#84CC16]/20 border-[#84CC16] text-[#84CC16]'
                          : 'bg-[#181C24] border-[#2C3340] text-[#475569]'
                      }`}
                    >
                      {ltr}
                    </span>
                  );
                })}
              </div>

              <p className="text-xs text-[#94A3B8] leading-relaxed">
                {progress.defeatedDogAtSkate
                  ? '5/5 S.K.A.T.E. Sweep completed! Lowercase Wild Style is unlocked for your billboard.'
                  : 'Challenge fees: S (20), K (30), A (45), T (60), E (100) Cans. Collect 5/5 letters to unlock Lowercase Wild Style +6 Cans!'}
              </p>
              <button
                type="button"
                onClick={onStartSkateDuel}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] font-bold text-sm transition-colors cursor-pointer"
              >
                <Trophy className="w-4 h-4" />
                <span>
                  {progress.defeatedDogAtSkate
                    ? 'Rematch S.K.A.T.E. (From 20 Cans)'
                    : 'Challenge Dog to S.K.A.T.E. (From 20 Cans)'}
                </span>
              </button>
            </div>

            {/* Run Actions */}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onReplayLevel}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#232934] hover:bg-[#2F3746] text-[#F5EFE6] text-xs font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Replay Lot</span>
              </button>
              <button
                type="button"
                onClick={onNextLevel}
                className="flex-[1.5] flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#091214] text-sm font-bold transition-colors cursor-pointer"
              >
                <span>Next Park Level</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right Workbench: Tabs for Paint Billboard / Graffiti Upgrades / Skate Gear */}
          <div className="lg:col-span-8 p-4 flex flex-col gap-4">
            {/* Segmented Tab Bar */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#101318] rounded-lg border border-[#2C3340]">
                <button
                  type="button"
                  onClick={() => setActiveTab('paint')}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    activeTab === 'paint'
                      ? 'bg-[#F97316] text-[#111317]'
                      : 'text-[#94A3B8] hover:text-[#F5EFE6]'
                  }`}
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  <span>Paint Billboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('graffiti')}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    activeTab === 'graffiti'
                      ? 'bg-[#F97316] text-[#111317]'
                      : 'text-[#94A3B8] hover:text-[#F5EFE6]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Graffiti Styles</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('gear')}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    activeTab === 'gear'
                      ? 'bg-[#F97316] text-[#111317]'
                      : 'text-[#94A3B8] hover:text-[#F5EFE6]'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Skate Gear</span>
                </button>
              </div>

              {activeTab === 'paint' && (
                <button
                  type="button"
                  onClick={handleTradeTwoForCan}
                  disabled={totalBankCount < 2}
                  className="px-3 py-1.5 rounded-md bg-[#232934] hover:bg-[#2F3746] disabled:opacity-40 text-xs font-medium text-[#FACC15] transition-colors cursor-pointer"
                >
                  Trade 2 Letters → +1 Spray Can
                </button>
              )}
            </div>

            {activeTab === 'paint' && (
              <div className="space-y-4">
                {/* Unlocked Letters Picker */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-[#94A3B8]">
                      Unlocked Stencil Letters (Capital &amp; lowercase from your runs)
                    </span>
                    {selectedChar && (
                      <button
                        type="button"
                        onClick={handleQuickAutoPlace}
                        disabled={!!styleRestrictionError || !progress.unlockedStyles.includes(selectedStyle)}
                        className="px-2.5 py-1 rounded bg-[#232934] hover:bg-[#2F3746] disabled:opacity-40 text-xs font-semibold text-[#14B8A6] cursor-pointer"
                      >
                        Quick Stamp &apos;{selectedChar}&apos;
                      </button>
                    )}
                  </div>
                  {availableLetters.length === 0 ? (
                    <div className="p-4 rounded-lg bg-[#101318] border border-[#2C3340] text-xs text-[#94A3B8]">
                      No letters in your stencil bag right now. Skate the course and pull tricks (Grind, Grab, 360 Spin) through floating letters to unlock Capital and lowercase tokens!
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 rounded-lg bg-[#101318] border border-[#2C3340]">
                      {availableLetters.map(([ch, count]) => {
                        const isUpper = ch === ch.toUpperCase();
                        const active = selectedChar === ch;
                        return (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => setSelectedChar(ch)}
                            className={`min-w-[42px] h-10 px-2 rounded-md font-display font-bold text-base flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#F97316] text-[#111317]'
                                : 'bg-[#1D222B] text-[#F5EFE6] hover:bg-[#282F3B]'
                            }`}
                          >
                            <span className={active ? 'text-[#111317]' : isUpper ? 'text-[#FACC15]' : 'text-[#14B8A6]'}>
                              {ch}
                            </span>
                            <span className="font-mono-num text-[10px] opacity-75">×{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Graffiti Style Selector + Color + Size/Tilt */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <span className="block text-xs font-medium text-[#94A3B8] mb-2">
                      Select Graffiti Style
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {GRAFFITI_UPGRADES.map((st) => {
                        const owned = progress.unlockedStyles.includes(st.id);
                        const usable =
                          owned && (!st.requiresSkateVictory || progress.defeatedDogAtSkate);
                        const active = selectedStyle === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              if (usable) {
                                setSelectedStyle(st.id);
                              } else {
                                setActiveTab('graffiti');
                              }
                            }}
                            className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#F97316]/15 border-[#F97316] text-[#F5EFE6]'
                                : usable
                                ? 'bg-[#101318] border-[#2C3340] text-[#E2E8F0] hover:border-[#475569]'
                                : 'bg-[#101318]/60 border-[#232934] text-[#64748B]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span>{st.name}</span>
                              {!usable && <Lock className="w-3 h-3 text-[#94A3B8]" />}
                            </div>
                            <div className="text-[11px] text-[#94A3B8] mt-0.5">
                              {st.caseRestriction === 'upper'
                                ? 'CAPS A–Z'
                                : st.caseRestriction === 'lower'
                                ? 'lower a–z'
                                : 'All Letters'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {styleRestrictionError && (
                      <p className="mt-2 text-xs text-[#FCA5A5]">{styleRestrictionError}</p>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div>
                      <span className="block text-xs font-medium text-[#94A3B8] mb-2">
                        Spray Can Color
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {PAINT_COLORS.map((col) => (
                          <button
                            key={col.hex}
                            type="button"
                            aria-label={col.name}
                            onClick={() => setSelectedColor(col.hex)}
                            style={{ backgroundColor: col.hex }}
                            className={`w-7 h-7 rounded-md transition-transform cursor-pointer ${
                              selectedColor === col.hex
                                ? 'ring-2 ring-white scale-110'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <label className="text-xs text-[#94A3B8] flex flex-col gap-1">
                        <span>Size ({Math.round(letterScale * 100)}%)</span>
                        <input
                          type="range"
                          min="0.7"
                          max="1.5"
                          step="0.05"
                          value={letterScale}
                          onChange={(e) => setLetterScale( parseFloat(e.target.value) )}
                          className="accent-[#F97316]"
                        />
                      </label>
                      <label className="text-xs text-[#94A3B8] flex flex-col gap-1">
                        <span>Tilt ({letterTilt}°)</span>
                        <input
                          type="range"
                          min="-22"
                          max="22"
                          step="2"
                          value={letterTilt}
                          onChange={(e) => setLetterTilt(parseInt(e.target.value, 10))}
                          className="accent-[#F97316]"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'graffiti' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {GRAFFITI_UPGRADES.map((up) => {
                  const owned = progress.unlockedStyles.includes(up.id);
                  const skateOk = !up.requiresSkateVictory || progress.defeatedDogAtSkate;
                  const canAfford = progress.sprayCans >= up.cost;
                  return (
                    <div
                      key={up.id}
                      className="p-3.5 rounded-lg bg-[#101318] border border-[#2C3340] flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-display text-sm font-bold text-[#F5EFE6]">
                            {up.name}
                          </h4>
                          <span className="font-mono-num text-xs text-[#F97316]">
                            {up.requiresSkateVictory
                              ? '5/5 S.K.A.T.E.'
                              : up.cost === 0
                              ? 'Starter'
                              : `${up.cost} Cans`}
                          </span>
                        </div>
                        <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">
                          {up.description}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#94A3B8]">
                          {up.caseRestriction === 'upper'
                            ? 'Capital Letters Only'
                            : up.caseRestriction === 'lower'
                            ? skateOk
                              ? 'Lowercase · 5/5 Won'
                              : 'Requires 5/5 S.K.A.T.E.'
                            : 'Capital & Lowercase'}
                        </span>

                        {owned ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#84CC16]">
                            <Check className="w-3.5 h-3.5" />
                            <span>Unlocked</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford || !skateOk}
                            onClick={() => {
                              soundFX.unlockLetter(true);
                              onBuyGraffitiStyle(up.id, up.cost);
                              setSelectedStyle(up.id);
                              setDogMessage(`Unlocked ${up.name}! Pick a matching letter and paint the billboard.`);
                            }}
                            className="px-3 py-1.5 rounded-md bg-[#F97316] hover:bg-[#EA580C] disabled:bg-[#232934] disabled:text-[#64748B] text-[#111317] text-xs font-bold transition-colors cursor-pointer"
                          >
                            {!skateOk
                              ? 'Get 5/5 in S.K.A.T.E.'
                              : canAfford
                              ? `Buy (${up.cost} Cans)`
                              : `Need ${up.cost} Cans`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === 'gear' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {SKATE_UPGRADES.map((gear) => {
                  const lvl = progress.skateUpgrades[gear.id] || 0;
                  const maxed = lvl >= gear.maxLevel;
                  const nextCost = gear.cost + lvl * 4;
                  const canAfford = progress.sprayCans >= nextCost;
                  return (
                    <div
                      key={gear.id}
                      className="p-3.5 rounded-lg bg-[#101318] border border-[#2C3340] flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <h4 className="font-display text-sm font-bold text-[#F5EFE6]">
                            {gear.name}
                          </h4>
                          <span className="font-mono-num text-xs text-[#14B8A6]">
                            Lv {lvl}/{gear.maxLevel}
                          </span>
                        </div>
                        <p className="text-xs text-[#94A3B8] mt-1.5 leading-relaxed">
                          {gear.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={maxed || !canAfford}
                        onClick={() => {
                          soundFX.collectCan();
                          onBuySkateUpgrade(gear.id, nextCost);
                          setDogMessage(`Upgraded ${gear.name} to Level ${lvl + 1}!`);
                        }}
                        className="w-full px-3 py-2 rounded-md bg-[#14B8A6] hover:bg-[#0D9488] disabled:bg-[#232934] disabled:text-[#64748B] text-[#091214] text-xs font-bold transition-colors cursor-pointer"
                      >
                        {maxed ? (
                          <span className="inline-flex items-center gap-1">
                            <Award className="w-3.5 h-3.5" /> Maxed Out
                          </span>
                        ) : canAfford ? (
                          `Upgrade (${nextCost} Cans)`
                        ) : (
                          `Need ${nextCost} Cans`
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
