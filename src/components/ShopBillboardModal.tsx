import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  Download,
  Eraser,
  Layers,
  Lock,
  Paintbrush,
  PenTool,
  RotateCcw,
  Save,
  ShoppingBag,
  Sparkles,
  Stamp,
  Trophy,
  Undo2,
} from 'lucide-react';
import { soundFX } from '../game/audio';
import {
  drawBillboardSurface,
  drawFreehandStroke,
  drawGraffitiGlyph,
} from '../game/graffitiRenderer';
import {
  BILLBOARD_SURFACES,
  BillboardPiece,
  BillboardStroke,
  BillboardSurfaceId,
  FreehandCapId,
  GRAFFITI_UPGRADES,
  GraffitiStyleId,
  PAINT_COLORS,
  PersistentProgress,
  RunSummary,
  SKATE_UPGRADES,
  SkateUpgradeId,
} from '../game/types';

const STYLE_SAMPLE_CHAR: Record<GraffitiStyleId, string> = {
  tag: 'S',
  block: 'K',
  bubble: 'A',
  wildstyle: 'e',
  oldenglish: 'G',
};

const STYLE_SAMPLE_COLOR: Record<GraffitiStyleId, string> = {
  tag: '#FACC15',
  block: '#38BDF8',
  bubble: '#F97316',
  wildstyle: '#84CC16',
  oldenglish: '#F8FAFC',
};

const SHADE_OUTLINE_COLORS = [
  { name: 'Electric Sky', hex: '#38BDF8' },
  { name: 'Hazard Gold', hex: '#FACC15' },
  { name: 'Chrome White', hex: '#F8FAFC' },
  { name: 'Crimson Spray', hex: '#EF4444' },
  { name: 'Toxic Lime', hex: '#84CC16' },
  { name: 'Rust Orange', hex: '#F97316' },
];

const StyleReferencePreview: React.FC<{
  styleId: GraffitiStyleId;
  color?: string;
  sampleChar?: string;
  fontsReady: boolean;
  shadedOutline?: boolean;
  shadeColor?: string;
  overlap?: boolean;
}> = ({ styleId, color, sampleChar, fontsReady, shadedOutline, shadeColor, overlap }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0D1117';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawGraffitiGlyph(
      ctx,
      sampleChar || STYLE_SAMPLE_CHAR[styleId],
      styleId,
      color || STYLE_SAMPLE_COLOR[styleId],
      canvas.width / 2,
      canvas.height / 2 + 1,
      30,
      styleId === 'tag' || styleId === 'wildstyle' ? -4 : 0,
      { shadedOutline, shadeColor, overlap }
    );
  }, [styleId, color, sampleChar, fontsReady, shadedOutline, shadeColor, overlap]);

  return (
    <canvas
      ref={ref}
      width={62}
      height={48}
      className="rounded border border-[#2C3340] shrink-0 bg-[#0D1117]"
    />
  );
};

const DOG_PORTRAIT_URL = '/src/assets/images/merchant_junkyard_dog_1796348165406.jpg';

interface ShopBillboardModalProps {
  progress: PersistentProgress;
  lastRun: RunSummary | null;
  cloudSignedIn: boolean;
  cloudSaveStatus: 'local' | 'saving' | 'saved' | 'error';
  onSaveProgress: () => void;
  onPaintPiece: (piece: BillboardPiece, placement?: 'front' | 'back' | 'weave') => void;
  onUndoLastPiece: () => void;
  onShiftBillboardLayer: (direction: 'tuck' | 'bring_top') => void;
  onChangeBillboardSurface: (surface: BillboardSurfaceId) => void;
  onAddBillboardStroke: (stroke: BillboardStroke) => void;
  onUndoLastStroke: () => void;
  onClearBillboardStrokes: () => void;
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
  onShiftBillboardLayer,
  onChangeBillboardSurface,
  onAddBillboardStroke,
  onUndoLastStroke,
  onClearBillboardStrokes,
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
  const [paintMode, setPaintMode] = useState<'stencil' | 'freehand'>('stencil');
  const [freehandCap, setFreehandCap] = useState<FreehandCapId>('spray');
  const [brushSize, setBrushSize] = useState<number>(16);
  const [freehandUnder, setFreehandUnder] = useState<boolean>(false);
  const [draftStroke, setDraftStroke] = useState<BillboardStroke | null>(null);
  const draftStrokeRef = useRef<BillboardStroke | null>(null);
  const isDrawingRef = useRef<boolean>(false);
  const [selectedChar, setSelectedChar] = useState<string>('');
  const [selectedStyle, setSelectedStyle] = useState<GraffitiStyleId>('tag');
  const [selectedColor, setSelectedColor] = useState<string>(PAINT_COLORS[0].hex);
  const [letterScale, setLetterScale] = useState<number>(1.0);
  const [letterTilt, setLetterTilt] = useState<number>(0);
  const [bubbleShaded, setBubbleShaded] = useState<boolean>(false);
  const [bubbleShadeColor, setBubbleShadeColor] = useState<string>('#38BDF8');
  const [stackMode, setStackMode] = useState<'front' | 'weave' | 'back'>('front');
  const [wildOverlapRim, setWildOverlapRim] = useState<boolean>(true);
  const [overlapTightness, setOverlapTightness] = useState<number>(0.55); // 0.35 tight -> 0.9 wide
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [dogMessage, setDogMessage] = useState<string>(
    lastRun?.bonusWordHit
      ? `Clean line, kitten! Bonus word "${lastRun.unlockedLetters.slice(0, 3).join('')}" scored +3 extra Spray Cans.`
      : 'Pick a wall (Steel, Brick, or Roll-Down), then use your unlocked stencils or spray Freehand!'
  );
  const [imgError, setImgError] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const activeSurface: BillboardSurfaceId = progress.billboardSurface || 'panel';
  const savedStrokes: BillboardStroke[] = useMemo(
    () => progress.billboardStrokes || [],
    [progress.billboardStrokes]
  );
  const hasAnyArt = progress.billboardPieces.length > 0 || savedStrokes.length > 0;

  useEffect(() => {
    let active = true;
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        if (active) setFontsReady(true);
      });
    } else {
      setFontsReady(true);
    }
    return () => {
      active = false;
    };
  }, []);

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
    if (selectedStyle === 'wildstyle' && !progress.unlockedStyles.includes('wildstyle')) {
      return 'Collect 1+ S.K.A.T.E. letter in Showdown and unlock Wild Style for 50 Cans!';
    }
    return null;
  }, [selectedChar, selectedStyle, progress.unlockedStyles]);

  // Draw the live interactive Overhead Billboard canvas
  useEffect(() => {
    const canvas = billboardCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    drawBillboardSurface(ctx, w, h, {
      surface: activeSurface,
      emptyPrompt: !hasAnyArt && !draftStroke,
      emptySubtitle:
        paintMode === 'freehand'
          ? 'Drag right across the wall to spray Freehand with Spray, Marker, or Drip cap!'
          : 'Click to stamp unlocked graffiti stencils, or switch to Freehand spray!',
      watermarkText: hasAnyArt ? 'STREET CANVAS!' : undefined,
    });

    // Under-layer freehand strokes (painted behind stencils)
    for (const st of savedStrokes) {
      if (st.under) {
        drawFreehandStroke(ctx, st, w, h);
      }
    }
    if (draftStroke && draftStroke.under) {
      drawFreehandStroke(ctx, draftStroke, w, h);
    }

    for (const piece of progress.billboardPieces) {
      drawGraffitiGlyph(
        ctx,
        piece.char,
        piece.style,
        piece.color,
        piece.x * w,
        piece.y * h,
        54 * piece.scale,
        piece.rotation,
        {
          shadedOutline: piece.shadedOutline,
          shadeColor: piece.shadeColor,
          overlap: piece.overlap,
        }
      );
    }

    // Over-layer freehand strokes (painted on top of stencils)
    for (const st of savedStrokes) {
      if (!st.under) {
        drawFreehandStroke(ctx, st, w, h);
      }
    }
    if (draftStroke && !draftStroke.under) {
      drawFreehandStroke(ctx, draftStroke, w, h);
    }

    // Ghost cursor preview when hovering in Paint mode
    if (activeTab === 'paint' && hoverPos) {
      if (paintMode === 'freehand') {
        ctx.save();
        ctx.strokeStyle = selectedColor;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(hoverPos.x * w, hoverPos.y * h, Math.max(4, brushSize * 0.6), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (
        selectedChar &&
        !styleRestrictionError &&
        progress.unlockedStyles.includes(selectedStyle)
      ) {
        ctx.save();
        ctx.globalAlpha = 0.58;
        drawGraffitiGlyph(
          ctx,
          selectedChar,
          selectedStyle,
          selectedColor,
          hoverPos.x * w,
          hoverPos.y * h,
          54 * letterScale,
          letterTilt,
          {
            shadedOutline: selectedStyle === 'bubble' && bubbleShaded,
            shadeColor: bubbleShadeColor,
            overlap: selectedStyle === 'wildstyle' && wildOverlapRim,
          }
        );
        ctx.restore();
      }
    }
  }, [
    activeSurface,
    savedStrokes,
    draftStroke,
    hasAnyArt,
    progress.billboardPieces,
    activeTab,
    paintMode,
    brushSize,
    hoverPos,
    selectedChar,
    selectedStyle,
    selectedColor,
    letterScale,
    letterTilt,
    bubbleShaded,
    bubbleShadeColor,
    wildOverlapRim,
    styleRestrictionError,
    fontsReady,
  ]);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTab !== 'paint' || paintMode !== 'freehand') return;
    if (savedStrokes.length >= 80) {
      setDogMessage('Max 80 freehand strokes reached — Undo or Clear Paint to add more.');
      return;
    }
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
    const pt = getNormalizedPoint(e);
    const stroke: BillboardStroke = {
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      color: selectedColor,
      size: brushSize,
      cap: freehandCap,
      ...(freehandUnder ? { under: true } : {}),
      pts: [pt.x, pt.y],
    };
    isDrawingRef.current = true;
    draftStrokeRef.current = stroke;
    setDraftStroke(stroke);
    soundFX.sprayPaint();
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getNormalizedPoint(e);
    setHoverPos(pt);
    if (!isDrawingRef.current || !draftStrokeRef.current) return;
    const prevPts = draftStrokeRef.current.pts;
    if (prevPts.length >= 240) return;
    const lx = prevPts[prevPts.length - 2];
    const ly = prevPts[prevPts.length - 1];
    const dist = Math.hypot(pt.x - lx, pt.y - ly);
    if (dist < 0.004) return;
    const updated: BillboardStroke = {
      ...draftStrokeRef.current,
      pts: [...prevPts, pt.x, pt.y],
    };
    draftStrokeRef.current = updated;
    setDraftStroke(updated);
  };

  const finishFreehandStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const finished = draftStrokeRef.current;
    draftStrokeRef.current = null;
    setDraftStroke(null);
    if (finished && finished.pts.length >= 2) {
      onAddBillboardStroke(finished);
      setDogMessage(
        `Added freehand ${finished.cap} stroke ${finished.under ? 'behind stencils' : 'on top'}!`
      );
    }
  };

  const handleBillboardClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (activeTab !== 'paint' || paintMode !== 'stencil') return;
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

    const extraCanCost = selectedStyle === 'bubble' && bubbleShaded ? 1 : 0;
    if (extraCanCost > 0 && progress.sprayCans < extraCanCost) {
      setDogMessage('Need +1 Spray Can to add the Bubble 3D Shading Outline (or turn it off).');
      soundFX.lockedClank();
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.16, Math.min(0.84, (e.clientY - rect.top) / rect.height));
    const placement = selectedStyle === 'wildstyle' ? stackMode : 'front';

    soundFX.sprayPaint();
    onPaintPiece(
      {
        id: `gp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        char: selectedChar,
        style: selectedStyle,
        color: selectedColor,
        x,
        y,
        scale: letterScale,
        rotation: letterTilt,
        ...(selectedStyle === 'bubble' && bubbleShaded
          ? { shadedOutline: true, shadeColor: bubbleShadeColor, extraCanCost: 1 }
          : {}),
        ...(selectedStyle === 'wildstyle' && wildOverlapRim ? { overlap: true } : {}),
      },
      placement
    );
    setDogMessage(
      selectedStyle === 'bubble' && bubbleShaded
        ? `Sprayed shaded 3D bubble '${selectedChar}' (-1 extra Spray Can)!`
        : selectedStyle === 'wildstyle'
        ? `Stacked '${selectedChar}' in Wild Style (${placement === 'weave' ? 'woven under top' : placement === 'back' ? 'sent back' : 'layered front'})!`
        : `Sprayed '${selectedChar}' in ${selectedStyle.toUpperCase()} right onto the billboard!`
    );
  };

  const handleQuickAutoPlace = () => {
    if (!selectedChar || (progress.unlockedLetterBank[selectedChar] || 0) <= 0) return;
    if (!progress.unlockedStyles.includes(selectedStyle) || styleRestrictionError) {
      if (styleRestrictionError) setDogMessage(styleRestrictionError);
      return;
    }
    const extraCanCost = selectedStyle === 'bubble' && bubbleShaded ? 1 : 0;
    if (extraCanCost > 0 && progress.sprayCans < extraCanCost) {
      setDogMessage('Need +1 Spray Can for the Bubble 3D Shading Outline!');
      soundFX.lockedClank();
      return;
    }

    const idx = progress.billboardPieces.length;
    let x: number;
    let y: number;
    let rotation = letterTilt;

    if (selectedStyle === 'wildstyle' && idx > 0) {
      // Tight overlapping Wild Style burner stacking anchored to the last piece
      const prev = progress.billboardPieces[idx - 1];
      const stepX = 0.085 * overlapTightness;
      x = prev.x + stepX;
      if (x > 0.88) x = 0.14;
      y = Math.max(0.24, Math.min(0.76, prev.y + (idx % 2 === 0 ? -0.05 : 0.05)));
      if (rotation === 0) rotation = idx % 2 === 0 ? -6 : 6;
    } else {
      const col = idx % 9;
      const row = Math.floor(idx / 9) % 2;
      x = 0.12 + col * 0.095;
      y = row === 0 ? 0.36 : 0.7;
    }

    const placement = selectedStyle === 'wildstyle' ? stackMode : 'front';

    soundFX.sprayPaint();
    onPaintPiece(
      {
        id: `gp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        char: selectedChar,
        style: selectedStyle,
        color: selectedColor,
        x,
        y,
        scale: letterScale,
        rotation,
        ...(selectedStyle === 'bubble' && bubbleShaded
          ? { shadedOutline: true, shadeColor: bubbleShadeColor, extraCanCost: 1 }
          : {}),
        ...(selectedStyle === 'wildstyle' && wildOverlapRim ? { overlap: true } : {}),
      },
      placement
    );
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

  const handleSaveBillboardPicture = async () => {
    if (!hasAnyArt) {
      setDogMessage('Paint a stencil letter or freehand stroke before saving a picture!');
      return;
    }

    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
    } catch {
      // Proceed even if font readiness promise fails
    }

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = 1400;
    exportCanvas.height = 320;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    // Outer frame border matching selected wall aesthetic
    ctx.fillStyle =
      activeSurface === 'brick'
        ? '#451A14'
        : activeSurface === 'rolldown'
        ? '#334155'
        : '#EA580C';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    const pad = 8;
    const innerW = exportCanvas.width - pad * 2;
    const innerH = exportCanvas.height - pad * 2;

    const surfaceLabel =
      BILLBOARD_SURFACES.find((s) => s.id === activeSurface)?.name.toUpperCase() || 'PANEL';

    ctx.save();
    ctx.translate(pad, pad);
    drawBillboardSurface(ctx, innerW, innerH, {
      surface: activeSurface,
      watermarkText: `STREET CANVAS! · ${surfaceLabel} · ${progress.billboardPieces.length} PCS`,
    });

    for (const st of savedStrokes) {
      if (st.under) {
        drawFreehandStroke(ctx, st, innerW, innerH);
      }
    }

    for (const piece of progress.billboardPieces) {
      drawGraffitiGlyph(
        ctx,
        piece.char,
        piece.style,
        piece.color,
        piece.x * innerW,
        piece.y * innerH,
        Math.round(74 * piece.scale),
        piece.rotation,
        {
          shadedOutline: piece.shadedOutline,
          shadeColor: piece.shadeColor,
          overlap: piece.overlap,
        }
      );
    }

    for (const st of savedStrokes) {
      if (!st.under) {
        drawFreehandStroke(ctx, st, innerW, innerH);
      }
    }
    ctx.restore();

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `street-canvas-billboard-${stamp}.png`;

    const triggerDownload = (url: string, revokeAfter: boolean) => {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (revokeAfter) {
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    };

    if (exportCanvas.toBlob) {
      exportCanvas.toBlob((blob) => {
        if (!blob) {
          triggerDownload(exportCanvas.toDataURL('image/png'), false);
        } else {
          const url = URL.createObjectURL(blob);
          triggerDownload(url, true);
        }
      }, 'image/png');
    } else {
      triggerDownload(exportCanvas.toDataURL('image/png'), false);
    }

    soundFX.collectCan();
    setSavedNotice(true);
    setDogMessage(`Saved your ${progress.billboardPieces.length}-letter billboard piece as a PNG picture!`);
    window.setTimeout(() => setSavedNotice(false), 2600);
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
          <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
            <div className="flex items-center gap-2.5 text-xs text-[#94A3B8] flex-wrap">
              <span className="font-semibold text-[#F5EFE6]">Overhead Billboard</span>
              <span aria-hidden="true">·</span>
              <span>
                {progress.billboardPieces.length} Stencils
                {savedStrokes.length > 0 ? ` · ${savedStrokes.length} Strokes` : ''}
              </span>
              {/* Wall Surface Picker: Steel Panel / Brick Wall / Roll-Down Shutter */}
              <div className="flex items-center gap-1 p-0.5 bg-[#191E26] border border-[#2C3340] rounded-md ml-1">
                {BILLBOARD_SURFACES.map((surf) => {
                  const selected = activeSurface === surf.id;
                  return (
                    <button
                      key={surf.id}
                      type="button"
                      onClick={() => {
                        soundFX.ollie();
                        onChangeBillboardSurface(surf.id);
                        setDogMessage(`Switched wall surface to ${surf.name} (${surf.tagline}).`);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#F97316] text-[#111317]'
                          : 'text-[#94A3B8] hover:text-[#F5EFE6]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm border border-black/30 shrink-0"
                        style={{
                          background:
                            surf.id === 'brick'
                              ? 'linear-gradient(135deg, #9A3412 50%, #7C2D12 50%)'
                              : surf.id === 'rolldown'
                              ? 'repeating-linear-gradient(0deg, #94A3B8 0px, #475569 2px, #1E293B 4px)'
                              : '#1E293B',
                        }}
                      />
                      <span>{surf.name}</span>
                    </button>
                  );
                })}
              </div>
              {progress.defeatedDogAtSkate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#84CC16] font-medium">
                    S.K.A.T.E. Champion ({progress.skateBestScore.toLocaleString()} pts)
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => void handleSaveBillboardPicture()}
                disabled={!hasAnyArt}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer disabled:opacity-40 ${
                  savedNotice
                    ? 'bg-[#84CC16] text-[#0A1205]'
                    : 'bg-[#F97316] hover:bg-[#EA580C] text-[#111317]'
                }`}
              >
                {savedNotice ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{savedNotice ? 'Saved PNG!' : 'Save Picture'}</span>
              </button>
              {progress.billboardPieces.length >= 2 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.ollie();
                      onShiftBillboardLayer('tuck');
                    }}
                    title="Send front letter to back of stack"
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#1F242D] text-[#CBD5E1] hover:bg-[#2A313D] transition-colors cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>Tuck Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFX.ollie();
                      onShiftBillboardLayer('bring_top');
                    }}
                    title="Bring back letter to front of stack"
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#1F242D] text-[#CBD5E1] hover:bg-[#2A313D] transition-colors cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#FACC15]" />
                    <span>Pull Front</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  soundFX.ollie();
                  if (paintMode === 'freehand' && savedStrokes.length > 0) {
                    onUndoLastStroke();
                  } else if (progress.billboardPieces.length > 0) {
                    onUndoLastPiece();
                  } else if (savedStrokes.length > 0) {
                    onUndoLastStroke();
                  }
                }}
                disabled={!hasAnyArt}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1F242D] text-[#E2E8F0] hover:bg-[#2A313D] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>{paintMode === 'freehand' && savedStrokes.length > 0 ? 'Undo Stroke' : 'Undo'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundFX.ollie();
                  onClearBillboard();
                }}
                disabled={!hasAnyArt}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1F242D] text-[#E2E8F0] hover:bg-[#2A313D] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div
            className={`relative rounded-lg overflow-hidden border-2 shadow-inner ${
              activeSurface === 'brick'
                ? 'border-[#9A3412]/80'
                : activeSurface === 'rolldown'
                ? 'border-[#64748B]/90'
                : 'border-[#EA580C]/70'
            }`}
          >
            <canvas
              ref={billboardCanvasRef}
              width={1040}
              height={210}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={finishFreehandStroke}
              onPointerCancel={finishFreehandStroke}
              onPointerLeave={() => {
                setHoverPos(null);
                finishFreehandStroke();
              }}
              onClick={handleBillboardClick}
              className={`w-full h-[155px] md:h-[185px] block ${
                activeTab === 'paint'
                  ? paintMode === 'freehand'
                    ? 'cursor-crosshair touch-none'
                    : 'cursor-crosshair'
                  : 'cursor-default'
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
                {progress.unlockedStyles.includes('wildstyle')
                  ? 'Lowercase Wild Style is unlocked for your billboard! Rematch for bonus Spray Cans.'
                  : progress.skateChallengeLetters.length >= 1 || progress.defeatedDogAtSkate
                  ? 'S.K.A.T.E. letter recorded! Unlock Lowercase Wild Style in Graffiti Styles for 50 Cans.'
                  : 'Challenge fee: 5 Cans per letter (S, K, A, T, E). Win 1+ letter + 50 Cans to unlock Lowercase Wild Style!'}
              </p>
              <button
                type="button"
                onClick={onStartSkateDuel}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-[#111317] font-bold text-sm transition-colors cursor-pointer"
              >
                <Trophy className="w-4 h-4" />
                <span>
                  {progress.defeatedDogAtSkate
                    ? 'Rematch S.K.A.T.E. (5 Cans/Letter)'
                    : 'Challenge Dog to S.K.A.T.E. (5 Cans/Letter)'}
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
                {/* Paint Tool Mode Switch: Use Stencils vs Freehand */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-[#101318] border border-[#2C3340]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPaintMode('stencil');
                        setDogMessage('Stencil mode: click the wall to stamp unlocked graffiti letters.');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                        paintMode === 'stencil'
                          ? 'bg-[#F97316] text-[#111317]'
                          : 'bg-[#1D222B] text-[#94A3B8] hover:text-[#F5EFE6]'
                      }`}
                    >
                      <Stamp className="w-3.5 h-3.5" />
                      <span>Use Stencils</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaintMode('freehand');
                        setDogMessage('Freehand mode: drag directly on the wall to spray your own lines!');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                        paintMode === 'freehand'
                          ? 'bg-[#14B8A6] text-[#081214]'
                          : 'bg-[#1D222B] text-[#94A3B8] hover:text-[#F5EFE6]'
                      }`}
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>Freehand</span>
                    </button>
                  </div>
                  <span className="text-[11px] text-[#94A3B8]">
                    {paintMode === 'freehand'
                      ? 'Drag on billboard · Free paint (no stencils spent)'
                      : 'Stamp unlocked letters using your graffiti styles'}
                  </span>
                </div>

                {/* Freehand Spray Workbench */}
                {paintMode === 'freehand' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3.5 rounded-lg bg-[#101318] border border-[#2C3340]">
                    <div className="space-y-3">
                      <div>
                        <span className="block text-xs font-medium text-[#94A3B8] mb-2">
                          Nozzle / Cap Style
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'spray', label: 'Spray Can', hint: 'Soft Mist' },
                              { id: 'marker', label: 'Fat Marker', hint: 'Crisp Line' },
                              { id: 'drip', label: 'Drip Cap', hint: 'Wet Runs' },
                            ] as const
                          ).map((cap) => (
                            <button
                              key={cap.id}
                              type="button"
                              onClick={() => setFreehandCap(cap.id)}
                              className={`py-2 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                                freehandCap === cap.id
                                  ? 'bg-[#14B8A6]/20 border-[#14B8A6] text-[#F5EFE6]'
                                  : 'bg-[#181C24] border-[#2C3340] text-[#94A3B8] hover:border-[#475569]'
                              }`}
                            >
                              <div className="text-xs font-bold">{cap.label}</div>
                              <div className="text-[10px] opacity-75">{cap.hint}</div>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-xs text-[#94A3B8]">Paint Layer</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setFreehandUnder(false)}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                              !freehandUnder
                                ? 'bg-[#F97316]/20 border-[#F97316] text-[#F5EFE6]'
                                : 'bg-[#181C24] border-[#2C3340] text-[#94A3B8]'
                            }`}
                          >
                            Over Stencils
                          </button>
                          <button
                            type="button"
                            onClick={() => setFreehandUnder(true)}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                              freehandUnder
                                ? 'bg-[#F97316]/20 border-[#F97316] text-[#F5EFE6]'
                                : 'bg-[#181C24] border-[#2C3340] text-[#94A3B8]'
                            }`}
                          >
                            Behind Stencils
                          </button>
                        </div>
                      </div>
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

                      <label className="text-xs text-[#94A3B8] flex flex-col gap-1">
                        <span>Brush Size ({brushSize}px)</span>
                        <input
                          type="range"
                          min="4"
                          max="42"
                          step="2"
                          value={brushSize}
                          onChange={(e) => setBrushSize(parseInt(e.target.value, 10))}
                          className="accent-[#14B8A6]"
                        />
                      </label>

                      <div className="flex items-center justify-between text-[11px] text-[#94A3B8] pt-0.5">
                        <span>{savedStrokes.length}/80 strokes saved</span>
                        <button
                          type="button"
                          onClick={() => {
                            soundFX.ollie();
                            onClearBillboardStrokes();
                            setDogMessage('Cleared freehand paint (kept your stamped stencils).');
                          }}
                          disabled={savedStrokes.length === 0}
                          className="text-[#FCA5A5] hover:text-[#FECACA] disabled:opacity-40 font-semibold cursor-pointer"
                        >
                          Clear Paint Only
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Unlocked Letters Picker (Stencil Mode) */}
                {paintMode === 'stencil' && (
                <>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-[#94A3B8]">
                      Unlocked Stencil Letters (Capital &amp; lowercase from your runs)
                    </span>
                    {selectedChar && (
                      <button
                        type="button"
                        onClick={handleQuickAutoPlace}
                        disabled={
                          !!styleRestrictionError ||
                          !progress.unlockedStyles.includes(selectedStyle) ||
                          (selectedStyle === 'bubble' && bubbleShaded && progress.sprayCans < 1)
                        }
                        className="px-2.5 py-1 rounded bg-[#232934] hover:bg-[#2F3746] disabled:opacity-40 text-xs font-semibold text-[#14B8A6] cursor-pointer"
                      >
                        {selectedStyle === 'wildstyle'
                          ? `Overlap Stack '${selectedChar}'`
                          : selectedStyle === 'bubble' && bubbleShaded
                          ? `Stamp Shaded '${selectedChar}' (+1c)`
                          : `Quick Stamp '${selectedChar}'`}
                      </button>
                    )}
                  </div>
                  {availableLetters.length === 0 ? (
                    <div className="p-4 rounded-lg bg-[#101318] border border-[#2C3340] text-xs text-[#94A3B8]">
                      No letters in your stencil bag right now. Skate the course and pull tricks (Grind, Grab, 360 Spin) through floating letters to unlock Capital and lowercase tokens — or switch to Freehand!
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
                        const usable = owned;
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
                            className={`p-2 rounded-lg border text-left transition-colors cursor-pointer flex items-center gap-2 ${
                              st.id === 'oldenglish' ? 'col-span-2 ' : ''
                            }${
                              active
                                ? 'bg-[#F97316]/15 border-[#F97316] text-[#F5EFE6]'
                                : usable
                                ? 'bg-[#101318] border-[#2C3340] text-[#E2E8F0] hover:border-[#475569]'
                                : 'bg-[#101318]/60 border-[#232934] text-[#64748B]'
                            }`}
                          >
                            <StyleReferencePreview
                              styleId={st.id}
                              color={active ? selectedColor : undefined}
                              sampleChar={selectedChar && usable ? selectedChar : undefined}
                              fontsReady={fontsReady}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                                <span className="truncate">{st.name}</span>
                                {!usable && <Lock className="w-3 h-3 text-[#94A3B8] shrink-0" />}
                              </div>
                              <div className="text-[10px] text-[#94A3B8] mt-0.5">
                                {st.caseRestriction === 'upper'
                                  ? 'CAPS A–Z'
                                  : st.caseRestriction === 'lower'
                                  ? 'lower a–z'
                                  : 'All Letters'}
                              </div>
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

                    {/* Bubble Throw-Up: 3D Extrusion + Forcefield Shading Outline (+1 Spray Can) */}
                    {selectedStyle === 'bubble' && (
                      <div className="p-2.5 rounded-lg bg-[#101318] border border-[#2C3340] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <StyleReferencePreview
                              styleId="bubble"
                              color={selectedColor}
                              sampleChar={selectedChar && selectedChar === selectedChar.toUpperCase() ? selectedChar : 'A'}
                              fontsReady={fontsReady}
                              shadedOutline={bubbleShaded}
                              shadeColor={bubbleShadeColor}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#F5EFE6]">
                                Shading Outline
                              </div>
                              <div className="text-[10px] text-[#94A3B8]">
                                3D block shadow + forcefield + inner shade
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setBubbleShaded((v) => !v)}
                            className={`shrink-0 px-2.5 py-1.5 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                              bubbleShaded
                                ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#7DD3FC]'
                                : 'bg-[#1D222B] border-[#334155] text-[#CBD5E1] hover:border-[#64748B]'
                            }`}
                          >
                            {bubbleShaded ? 'ON (+1 Can)' : 'OFF (+1c)'}
                          </button>
                        </div>

                        {bubbleShaded && (
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span className="text-[11px] text-[#94A3B8]">Outline Tint</span>
                            <div className="flex items-center gap-1.5">
                              {SHADE_OUTLINE_COLORS.map((sc) => (
                                <button
                                  key={sc.hex}
                                  type="button"
                                  aria-label={`Outline ${sc.name}`}
                                  onClick={() => setBubbleShadeColor(sc.hex)}
                                  style={{ backgroundColor: sc.hex }}
                                  className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                                    bubbleShadeColor === sc.hex
                                      ? 'ring-2 ring-white scale-110'
                                      : 'opacity-80 hover:opacity-100'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {bubbleShaded && progress.sprayCans < 1 && (
                          <div className="text-[11px] text-[#FCA5A5]">
                            Need at least 1 Spray Can to stamp with shading outline.
                          </div>
                        )}
                      </div>
                    )}

                    {/* Wild Style: Overlapping Letter Stack & Over-Under Weaving Controls */}
                    {selectedStyle === 'wildstyle' && (
                      <div className="p-2.5 rounded-lg bg-[#101318] border border-[#2C3340] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#F5EFE6] flex items-center gap-1.5">
                            <Layers className="w-3.5 h-3.5 text-[#84CC16]" />
                            Overlap Stack Mode
                          </span>
                          <button
                            type="button"
                            onClick={() => setWildOverlapRim((v) => !v)}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                              wildOverlapRim
                                ? 'bg-[#84CC16]/20 border-[#84CC16] text-[#BEF264]'
                                : 'bg-[#1D222B] border-[#334155] text-[#94A3B8]'
                            }`}
                          >
                            Cutout Rim: {wildOverlapRim ? 'ON' : 'OFF'}
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'front', label: 'Over Front' },
                              { id: 'weave', label: 'Weave Under' },
                              { id: 'back', label: 'Send Back' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setStackMode(opt.id)}
                              className={`py-1.5 rounded text-[11px] font-semibold border transition-colors cursor-pointer ${
                                stackMode === opt.id
                                  ? 'bg-[#F97316]/20 border-[#F97316] text-[#F5EFE6]'
                                  : 'bg-[#181C24] border-[#2C3340] text-[#94A3B8] hover:border-[#475569]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <label className="text-[11px] text-[#94A3B8] flex items-center justify-between gap-3">
                          <span className="shrink-0">
                            Stack Spacing ({Math.round(overlapTightness * 100)}%)
                          </span>
                          <input
                            type="range"
                            min="0.35"
                            max="0.95"
                            step="0.05"
                            value={overlapTightness}
                            onChange={(e) => setOverlapTightness(parseFloat(e.target.value))}
                            className="flex-1 accent-[#84CC16]"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
                </>
                )}
              </div>
            )}

            {activeTab === 'graffiti' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {GRAFFITI_UPGRADES.map((up) => {
                  const owned = progress.unlockedStyles.includes(up.id);
                  const skateOk =
                    !up.requiresSkateVictory ||
                    progress.skateChallengeLetters.length >= 1 ||
                    progress.defeatedDogAtSkate;
                  const canAfford = progress.sprayCans >= up.cost;
                  return (
                    <div
                      key={up.id}
                      className={`p-3.5 rounded-lg bg-[#101318] border border-[#2C3340] flex flex-col justify-between gap-3 ${
                        up.id === 'oldenglish' ? 'sm:col-span-2' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <StyleReferencePreview styleId={up.id} fontsReady={fontsReady} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-display text-sm font-bold text-[#F5EFE6]">
                              {up.name}
                            </h4>
                            <span className="font-mono-num text-xs text-[#F97316] shrink-0">
                              {up.requiresSkateVictory
                                ? `1+ S.K.A.T.E. · ${up.cost} Cans`
                                : up.cost === 0
                                ? 'Starter'
                                : `${up.cost} Cans`}
                            </span>
                          </div>
                          <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">
                            {up.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#94A3B8]">
                          {up.caseRestriction === 'upper'
                            ? 'Capital Letters Only'
                            : up.caseRestriction === 'lower'
                            ? skateOk
                              ? `Lowercase · 1+ Letter Won`
                              : 'Requires 1+ S.K.A.T.E. Letter'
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
                              ? 'Win 1 S.K.A.T.E. Letter'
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
