import { BillboardStroke, BillboardSurfaceId, GraffitiStyleId } from './types';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(249,115,22,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// Deterministic pseudo-random generator so overspray mist and drips never flicker
function makeSeededRand(seedInput: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedInput.length; i++) {
    h ^= seedInput.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawOversprayMist(
  ctx: CanvasRenderingContext2D,
  color: string,
  radius: number,
  count: number,
  alpha: number,
  rand: () => number
) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = radius * (0.35 + Math.pow(rand(), 0.7) * 0.75);
    const r = Math.max(0.8, (1 - dist / (radius * 1.3)) * (radius * 0.045) + rand() * 1.4);
    ctx.fillStyle = hexToRgba(color, alpha * (0.35 + rand() * 0.65));
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * dist, Math.sin(angle) * dist * 0.85, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPaintDrips(
  ctx: CanvasRenderingContext2D,
  color: string,
  size: number,
  count: number,
  rand: () => number
) {
  ctx.save();
  ctx.fillStyle = hexToRgba(color, 0.92);
  for (let i = 0; i < count; i++) {
    const dx = (rand() - 0.5) * size * 0.58;
    const dy = size * (0.24 + rand() * 0.14);
    const width = Math.max(2, size * (0.045 + rand() * 0.032));
    const len = size * (0.12 + rand() * 0.24);
    ctx.beginPath();
    ctx.roundRect(dx - width / 2, dy, width, len, width / 2);
    ctx.fill();

    // Bead droplet at the bottom tip
    ctx.beginPath();
    ctx.arc(dx, dy + len, width * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export interface BillboardSurfaceOptions {
  surface?: BillboardSurfaceId;
  emptyPrompt?: boolean;
  emptySubtitle?: string;
  watermarkText?: string;
}

function drawBrickWallSurface(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Deep mortar backing
  ctx.fillStyle = '#2A2220';
  ctx.fillRect(0, 0, w, h);

  const brickH = Math.max(12, Math.round(h / 9));
  const brickW = Math.round(brickH * 2.55);
  const mortar = Math.max(2, Math.round(brickH * 0.13));
  const rand = makeSeededRand(`brick_${Math.round(w)}_${Math.round(h)}`);

  const palette = [
    [138, 62, 46],
    [122, 54, 42],
    [152, 72, 52],
    [108, 49, 41],
    [144, 68, 56],
    [94, 46, 42],
  ];

  const rows = Math.ceil(h / brickH) + 1;
  const cols = Math.ceil(w / brickW) + 2;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? -Math.round(brickW * 0.5) : 0;
    const by = r * brickH;
    for (let c = 0; c < cols; c++) {
      const bx = offset + c * brickW;
      const base = palette[Math.floor(rand() * palette.length)];
      const shift = Math.round((rand() - 0.5) * 20);
      const red = Math.max(40, Math.min(200, base[0] + shift));
      const grn = Math.max(28, Math.min(135, base[1] + Math.round(shift * 0.6)));
      const blu = Math.max(26, Math.min(120, base[2] + Math.round(shift * 0.5)));

      const innerX = bx + mortar / 2;
      const innerY = by + mortar / 2;
      const innerW = brickW - mortar;
      const innerH = brickH - mortar;

      ctx.fillStyle = `rgb(${red}, ${grn}, ${blu})`;
      ctx.fillRect(innerX, innerY, innerW, innerH);

      // Subtle top bevel & bottom shadow per brick for tactile masonry relief
      ctx.fillStyle = 'rgba(255, 224, 198, 0.08)';
      ctx.fillRect(innerX, innerY, innerW, Math.max(1.5, innerH * 0.16));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fillRect(innerX, innerY + innerH - Math.max(1.5, innerH * 0.2), innerW, Math.max(1.5, innerH * 0.2));

      // Occasional weathered chip/grime patch
      if (rand() > 0.62) {
        ctx.fillStyle = `rgba(22, 16, 15, ${0.12 + rand() * 0.22})`;
        ctx.fillRect(
          innerX + rand() * innerW * 0.65,
          innerY + rand() * innerH * 0.6,
          innerW * (0.14 + rand() * 0.24),
          innerH * (0.2 + rand() * 0.3)
        );
      }
    }
  }

  // Subtle gritty speckle pass across bricks + mortar
  for (let i = 0; i < 160; i++) {
    const gx = rand() * w;
    const gy = rand() * h;
    ctx.fillStyle =
      rand() > 0.55
        ? `rgba(255,245,230,${0.03 + rand() * 0.05})`
        : `rgba(12,10,10,${0.08 + rand() * 0.16})`;
    ctx.fillRect(gx, gy, 1.5 + rand() * 2, 1.2 + rand() * 1.6);
  }

  // Streetlamp warm top glow + gritty bottom alley vignette
  const lamp = ctx.createRadialGradient(w * 0.5, -h * 0.2, h * 0.1, w * 0.5, h * 0.2, w * 0.65);
  lamp.addColorStop(0, 'rgba(253, 186, 116, 0.16)');
  lamp.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, w, h);

  const bottomShade = ctx.createLinearGradient(0, h * 0.65, 0, h);
  bottomShade.addColorStop(0, 'rgba(0,0,0,0)');
  bottomShade.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);
}

function drawRollDownShutterSurface(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Base brushed aluminum/galvanized metal fill
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, '#334155');
  baseGrad.addColorStop(0.5, '#475569');
  baseGrad.addColorStop(1, '#1E293B');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  const rand = makeSeededRand(`rolldown_${Math.round(w)}_${Math.round(h)}`);

  // Horizontal interlocking corrugated shutter slats
  const slatH = Math.max(9, Math.round(h / 17));
  for (let sy = 0; sy < h; sy += slatH) {
    // Curved metallic gradient per slat
    const sg = ctx.createLinearGradient(0, sy, 0, sy + slatH);
    sg.addColorStop(0, 'rgba(15, 23, 42, 0.72)');
    sg.addColorStop(0.24, 'rgba(226, 232, 240, 0.18)');
    sg.addColorStop(0.52, 'rgba(148, 163, 184, 0.08)');
    sg.addColorStop(0.84, 'rgba(15, 23, 42, 0.44)');
    sg.addColorStop(1, 'rgba(2, 6, 23, 0.85)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, sy, w, slatH);

    // Subtle weathering streak variation per slat
    if (rand() > 0.5) {
      ctx.fillStyle = `rgba(15, 23, 42, ${0.06 + rand() * 0.12})`;
      ctx.fillRect(0, sy + 1, w, slatH - 2);
    }
  }

  // Subtle vertical brushed streaks & rust dust flecks
  for (let i = 0; i < 120; i++) {
    const gx = rand() * w;
    const gy = rand() * h;
    ctx.fillStyle =
      rand() > 0.35
        ? `rgba(255,255,255,${0.02 + rand() * 0.035})`
        : `rgba(180,83,9,${0.06 + rand() * 0.1})`;
    ctx.fillRect(gx, gy, 1.5 + rand() * 5, 1 + rand() * 2);
  }

  // Left & Right side steel guide tracks
  const trackW = Math.max(10, Math.round(w * 0.022));
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, trackW, h);
  ctx.fillRect(w - trackW, 0, trackW, h);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.18)';
  ctx.fillRect(trackW - 2, 0, 2, h);
  ctx.fillRect(w - trackW, 0, 2, h);

  // Subtle vertical center seam & security lock bar near bottom
  const seamX = Math.round(w * 0.5);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.4)';
  ctx.fillRect(seamX - 2, 0, 4, h);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
  ctx.fillRect(seamX + 2, 0, 1.5, h);

  // Center lock plate + keyhole accent
  const lockW = Math.max(20, Math.round(w * 0.032));
  const lockH = Math.max(14, Math.round(h * 0.11));
  const lockY = h - Math.max(24, Math.round(h * 0.18));
  ctx.fillStyle = '#1E293B';
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = Math.max(1, h * 0.008);
  ctx.beginPath();
  ctx.roundRect(seamX - lockW / 2, lockY, lockW, lockH, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#020617';
  ctx.beginPath();
  ctx.arc(seamX, lockY + lockH * 0.5, Math.max(2.2, lockW * 0.16), 0, Math.PI * 2);
  ctx.fill();

  // Top roll-up housing hood + drop shadow
  const hoodH = Math.max(10, Math.round(h * 0.075));
  const hoodGrad = ctx.createLinearGradient(0, 0, 0, hoodH);
  hoodGrad.addColorStop(0, '#0F172A');
  hoodGrad.addColorStop(0.75, '#1E293B');
  hoodGrad.addColorStop(1, '#334155');
  ctx.fillStyle = hoodGrad;
  ctx.fillRect(0, 0, w, hoodH);
  const drop = ctx.createLinearGradient(0, hoodH, 0, hoodH + Math.max(14, h * 0.11));
  drop.addColorStop(0, 'rgba(0,0,0,0.55)');
  drop.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = drop;
  ctx.fillRect(0, hoodH, w, Math.max(14, h * 0.11));

  // Bottom rubber weather-strip apron
  const apronH = Math.max(6, Math.round(h * 0.036));
  ctx.fillStyle = '#090D16';
  ctx.fillRect(0, h - apronH, w, apronH);
}

export function drawBillboardSurface(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  options: BillboardSurfaceOptions = {}
) {
  const surface: BillboardSurfaceId = options.surface || 'panel';

  if (surface === 'brick') {
    drawBrickWallSurface(ctx, w, h);
  } else if (surface === 'rolldown') {
    drawRollDownShutterSurface(ctx, w, h);
  } else {
    // Weathered steel billboard backing gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#1B2028');
    bgGrad.addColorStop(0.5, '#12161D');
    bgGrad.addColorStop(1, '#0C0F14');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle corrugated steel vertical ribs
    for (let rx = 0; rx < w; rx += Math.max(20, Math.round(w / 38))) {
      ctx.fillStyle = 'rgba(255,255,255,0.024)';
      ctx.fillRect(rx, 0, 4, h);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(rx + 4, 0, 2, h);
    }

    // Subtle concrete/rust overhead spotlight wash
    const glow = ctx.createRadialGradient(w * 0.5, -h * 0.25, h * 0.1, w * 0.5, h * 0.25, w * 0.62);
    glow.addColorStop(0, 'rgba(251, 146, 60, 0.13)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Deterministic subtle grime/paint dust flecks across metal wall
    const wallRand = makeSeededRand(`billboard_wall_${Math.round(w)}_${Math.round(h)}`);
    for (let i = 0; i < 85; i++) {
      const gx = wallRand() * w;
      const gy = wallRand() * h;
      const gr = 0.7 + wallRand() * 1.8;
      ctx.fillStyle =
        wallRand() > 0.5
          ? `rgba(255,255,255,${0.015 + wallRand() * 0.03})`
          : `rgba(234,88,12,${0.02 + wallRand() * 0.045})`;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Industrial rivet border frame (subtle on brick & roll-down so texture shines)
  const inset = Math.max(7, Math.round(Math.min(w, h) * 0.038));
  if (surface === 'panel') {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(2, Math.round(h * 0.014));
    ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);

    const rivetInset = inset + 7;
    const corners = [
      [rivetInset, rivetInset],
      [w - rivetInset, rivetInset],
      [rivetInset, h - rivetInset],
      [w - rivetInset, h - rivetInset],
    ];
    ctx.fillStyle = '#64748B';
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2.2, h * 0.012), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (options.emptyPrompt) {
    ctx.save();
    ctx.fillStyle =
      surface === 'rolldown' ? 'rgba(15, 23, 42, 0.55)' : 'rgba(11, 14, 20, 0.42)';
    const boxW = Math.min(w * 0.8, 660);
    const boxH = Math.max(52, h * 0.34);
    ctx.beginPath();
    ctx.roundRect((w - boxW) / 2, (h - boxH) / 2, boxW, boxH, 8);
    ctx.fill();

    ctx.fillStyle = 'rgba(245, 239, 230, 0.72)';
    ctx.font = `700 ${Math.round(h * 0.088)}px "Bricolage Grotesque", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CLICK OR DRAG TO PAINT YOUR WALL', w / 2, h / 2 - 10);
    ctx.font = `500 ${Math.round(h * 0.06)}px "DM Sans", sans-serif`;
    ctx.fillText(
      options.emptySubtitle ||
        'Use unlocked graffiti stencils or switch to Freehand spray — then Save Picture!',
      w / 2,
      h / 2 + 16
    );
    ctx.restore();
  }

  if (options.watermarkText) {
    ctx.save();
    ctx.fillStyle = 'rgba(245, 239, 230, 0.65)';
    ctx.font = `700 ${Math.max(11, Math.round(h * 0.044))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(options.watermarkText, w - inset - 10, h - inset - 7);
    ctx.restore();
  }
}

export function drawFreehandStroke(
  ctx: CanvasRenderingContext2D,
  stroke: BillboardStroke,
  w: number,
  h: number
) {
  const pts = stroke.pts;
  if (!pts || pts.length < 2) return;

  const scaleFactor = w / 1040;
  const brushPx = Math.max(1.5, stroke.size * scaleFactor);
  const rand = makeSeededRand(`stroke_${stroke.id}_${pts.length}`);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawPath = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0] * w, pts[1] * h);
    if (pts.length === 2) {
      ctx.lineTo(pts[0] * w + 0.1, pts[1] * h + 0.1);
      return;
    }
    for (let i = 2; i < pts.length; i += 2) {
      const px = pts[i] * w;
      const py = pts[i + 1] * h;
      ctx.lineTo(px, py);
    }
  };

  if (stroke.cap === 'spray') {
    // Soft feathered outer aerosol haze
    ctx.strokeStyle = hexToRgba(stroke.color, 0.18);
    ctx.lineWidth = brushPx * 2.25;
    drawPath();
    ctx.stroke();

    // Mid spray body
    ctx.strokeStyle = hexToRgba(stroke.color, 0.42);
    ctx.lineWidth = brushPx * 1.35;
    drawPath();
    ctx.stroke();

    // Saturated spray core
    ctx.strokeStyle = hexToRgba(stroke.color, 0.86);
    ctx.lineWidth = brushPx * 0.72;
    drawPath();
    ctx.stroke();

    // Deterministic overspray dust specks along path
    const step = pts.length > 80 ? 4 : 2;
    for (let i = 0; i < pts.length; i += step) {
      const cx = pts[i] * w;
      const cy = pts[i + 1] * h;
      const specks = 4;
      for (let s = 0; s < specks; s++) {
        const ang = rand() * Math.PI * 2;
        const rad = brushPx * (0.4 + rand() * 0.95);
        const dotR = Math.max(0.7, (0.6 + rand() * 1.35) * Math.max(0.55, scaleFactor));
        ctx.fillStyle = hexToRgba(stroke.color, 0.2 + rand() * 0.35);
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (stroke.cap === 'drip') {
    // Wet heavy paint body
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = brushPx * 1.15;
    ctx.save();
    ctx.translate(Math.max(1, 2 * scaleFactor), Math.max(1, 2 * scaleFactor));
    drawPath();
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = brushPx;
    drawPath();
    ctx.stroke();

    // Specular wet sheen center highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = Math.max(1, brushPx * 0.26);
    drawPath();
    ctx.stroke();

    // Deterministic vertical paint runs/drips hanging down from wet stroke
    ctx.fillStyle = hexToRgba(stroke.color, 0.94);
    const dripInterval = Math.max(8, Math.round(pts.length / 8));
    for (let i = 0; i < pts.length; i += dripInterval) {
      if (rand() > 0.65 && i !== 0) continue;
      const dx = pts[i] * w;
      const dy = pts[i + 1] * h;
      const dw = Math.max(1.8, brushPx * (0.22 + rand() * 0.16));
      const dl = Math.max(6, (12 + rand() * 28) * Math.max(0.5, scaleFactor));
      ctx.beginPath();
      ctx.roundRect(dx - dw / 2, dy, dw, dl, dw / 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(dx, dy + dl, dw * 0.66, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Crisp flat fat-cap acrylic marker line
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = brushPx;
    drawPath();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = Math.max(1, brushPx * 0.22);
    drawPath();
    ctx.stroke();
  }

  ctx.restore();
}

export interface GlyphRenderOptions {
  shadedOutline?: boolean;
  shadeColor?: string;
  overlap?: boolean;
}

export function drawGraffitiGlyph(
  ctx: CanvasRenderingContext2D,
  char: string,
  style: GraffitiStyleId,
  color: string,
  x: number,
  y: number,
  size: number,
  rotationDeg = 0,
  options: GlyphRenderOptions = {}
) {
  const rand = makeSeededRand(`${char}_${style}_${Math.round(x)}_${Math.round(y)}_${color}`);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (style === 'tag') {
    // Real-world Street Tag / Handstyle: aggressive forward lean, flared marker,
    // overspray mist, halo accent above, tapered underline swish, and wet paint drips.
    ctx.save();
    ctx.transform(1, -0.04, -0.16, 1, 0, 0);

    // Subtle spray-cap mist around tag
    drawOversprayMist(ctx, color, size * 0.58, 22, 0.24, rand);

    // Handstyle halo above character (classic street tagging accent)
    ctx.strokeStyle = hexToRgba(color, 0.85);
    ctx.lineWidth = Math.max(1.5, size * 0.045);
    ctx.beginPath();
    ctx.ellipse(size * 0.04, -size * 0.56, size * 0.22, size * 0.068, -0.08, 0, Math.PI * 2);
    ctx.stroke();

    // Sweeping underline swoosh + flick arrow
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(3, size * 0.11);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-size * 0.34, size * 0.42);
    ctx.quadraticCurveTo(0, size * 0.31, size * 0.38, size * 0.39);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.8, size * 0.055);
    ctx.beginPath();
    ctx.moveTo(-size * 0.34, size * 0.41);
    ctx.quadraticCurveTo(0, size * 0.3, size * 0.38, size * 0.38);
    // Arrowhead flick
    ctx.moveTo(size * 0.28, size * 0.31);
    ctx.lineTo(size * 0.39, size * 0.38);
    ctx.lineTo(size * 0.27, size * 0.46);
    ctx.stroke();

    // Flared handstyle marker stroke
    ctx.font = `400 ${size * 1.12}px "Permanent Marker", "Sedgwick Ave Display", "Bricolage Grotesque", sans-serif`;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#07090C';
    ctx.lineWidth = Math.max(3, size * 0.12);
    ctx.strokeText(char, size * 0.04, size * 0.05);

    const tagGrad = ctx.createLinearGradient(0, -size * 0.45, 0, size * 0.42);
    tagGrad.addColorStop(0, '#FFFFFF');
    tagGrad.addColorStop(0.22, color);
    tagGrad.addColorStop(1, hexToRgba(color, 0.92));
    ctx.fillStyle = tagGrad;
    ctx.fillText(char, 0, 0);

    // Raw marker quote ticks on top-right
    ctx.strokeStyle = hexToRgba('#FFFFFF', 0.65);
    ctx.lineWidth = Math.max(1.2, size * 0.032);
    ctx.beginPath();
    ctx.moveTo(size * 0.36, -size * 0.36);
    ctx.lineTo(size * 0.43, -size * 0.48);
    ctx.moveTo(size * 0.44, -size * 0.31);
    ctx.lineTo(size * 0.51, -size * 0.42);
    ctx.stroke();

    ctx.restore();
    drawPaintDrips(ctx, color, size, 2, rand);
  } else if (style === 'block') {
    // Real-world Cut Stencil (cardboard/metal street template):
    // physical stencil bridges (via Black Ops One + micro cut), overspray rectangle fog,
    // registration corner brackets, and halftone mist grit.
    const boxW = size * 0.96;
    const boxH = size * 1.04;

    // Soft spray-can overspray halo trapped by stencil card edge
    const fogGrad = ctx.createRadialGradient(0, 0, size * 0.12, 0, 0, size * 0.62);
    fogGrad.addColorStop(0, hexToRgba(color, 0.24));
    fogGrad.addColorStop(0.75, hexToRgba(color, 0.08));
    fogGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(-boxW * 0.68, -boxH * 0.68, boxW * 1.36, boxH * 1.36);

    // Subtle registration bracket corners from physical stencil template
    const tickLen = size * 0.14;
    ctx.strokeStyle = hexToRgba(color, 0.48);
    ctx.lineWidth = Math.max(1.2, size * 0.028);
    ctx.beginPath();
    // Top-left
    ctx.moveTo(-boxW * 0.5, -boxH * 0.5 + tickLen);
    ctx.lineTo(-boxW * 0.5, -boxH * 0.5);
    ctx.lineTo(-boxW * 0.5 + tickLen, -boxH * 0.5);
    // Top-right
    ctx.moveTo(boxW * 0.5 - tickLen, -boxH * 0.5);
    ctx.lineTo(boxW * 0.5, -boxH * 0.5);
    ctx.lineTo(boxW * 0.5, -boxH * 0.5 + tickLen);
    // Bottom-left
    ctx.moveTo(-boxW * 0.5, boxH * 0.5 - tickLen);
    ctx.lineTo(-boxW * 0.5, boxH * 0.5);
    ctx.lineTo(-boxW * 0.5 + tickLen, boxH * 0.5);
    // Bottom-right
    ctx.moveTo(boxW * 0.5 - tickLen, boxH * 0.5);
    ctx.lineTo(boxW * 0.5, boxH * 0.5);
    ctx.lineTo(boxW * 0.5, boxH * 0.5 - tickLen);
    ctx.stroke();

    // Halftone stencil mist specks
    drawOversprayMist(ctx, color, size * 0.52, 26, 0.28, rand);

    // Black Ops One natively includes authentic physical stencil bridges!
    ctx.font = `400 ${size * 1.08}px "Black Ops One", "Bricolage Grotesque", sans-serif`;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 2;

    // Slight spray shadow offset
    ctx.fillStyle = 'rgba(7, 9, 12, 0.9)';
    ctx.fillText(char, size * 0.06, size * 0.065);

    // Crisp dark stencil backing edge
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(2.5, size * 0.07);
    ctx.strokeText(char, 0, 0);

    // Two-coat spray gradient across cut stencil
    const blockGrad = ctx.createLinearGradient(0, -size * 0.45, 0, size * 0.48);
    blockGrad.addColorStop(0, '#FFFFFF');
    blockGrad.addColorStop(0.22, color);
    blockGrad.addColorStop(0.84, color);
    blockGrad.addColorStop(1, '#18181B');
    ctx.fillStyle = blockGrad;
    ctx.fillText(char, 0, 0);

    // Subtle top-left bevel highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = Math.max(1, size * 0.02);
    ctx.strokeText(char, -size * 0.015, -size * 0.015);
  } else if (style === 'bubble') {
    // Real-world 90s Bubble Throw-Up ("Throwie") for Capitals:
    // Top-left light source -> bottom-right 3D extruded block shadow, unified outer forcefield,
    // thick black keyline, internal ambient occlusion shading, and glossy vinyl highlights.
    ctx.font = `400 ${size * 1.12}px "Titan One", "Bricolage Grotesque", sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const hasShadingOutline = Boolean(options.shadedOutline);
    const forcefieldColor = options.shadeColor || '#38BDF8';

    if (hasShadingOutline) {
      // 1. Extruded 3D drop-shadow block (consistent top-left -> bottom-right light angle)
      const extrudeSteps = Math.max(5, Math.round(size * 0.14));
      for (let i = extrudeSteps; i >= 1; i--) {
        ctx.strokeStyle = i === extrudeSteps ? '#05070A' : i > extrudeSteps * 0.45 ? '#111827' : '#1E293B';
        ctx.lineWidth = Math.max(8.5, size * 0.28);
        ctx.strokeText(char, i * 1.05, i * 1.15);
      }

      // 2. Contrasting forcefield outer outline hugging the whole bubble silhouette
      ctx.strokeStyle = forcefieldColor;
      ctx.lineWidth = Math.max(12, size * 0.37);
      ctx.strokeText(char, 0, 0);

      // Subtle sprayed mist aura outside the forcefield
      drawOversprayMist(ctx, forcefieldColor, size * 0.62, 16, 0.18, rand);
    } else {
      // Base throw-up: soft translucent cloud aura + simple lower-right drop shadow
      ctx.strokeStyle = hexToRgba('#FFFFFF', 0.22);
      ctx.lineWidth = Math.max(11, size * 0.36);
      ctx.strokeText(char, 0, 0);

      ctx.fillStyle = '#07090C';
      ctx.strokeStyle = '#07090C';
      ctx.lineWidth = Math.max(8, size * 0.27);
      ctx.strokeText(char, size * 0.08, size * 0.09);
      ctx.fillText(char, size * 0.08, size * 0.09);
    }

    // 3. Bold black outer throwie keyline
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(7.2, size * 0.245);
    ctx.strokeText(char, 0, 0);

    // 4. Inner bright color puff rim
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(4, size * 0.12);
    ctx.strokeText(char, 0, 0);

    // 5. Fast chrome/gloss bubble fade
    const puffGrad = ctx.createLinearGradient(-size * 0.22, -size * 0.48, size * 0.25, size * 0.5);
    puffGrad.addColorStop(0, '#FFFFFF');
    puffGrad.addColorStop(0.26, color);
    puffGrad.addColorStop(0.66, hexToRgba(color, 0.96));
    puffGrad.addColorStop(1, hasShadingOutline ? '#0F172A' : '#1E293B');
    ctx.fillStyle = puffGrad;
    ctx.fillText(char, 0, 0);

    if (hasShadingOutline) {
      // 6. Internal ambient-occlusion shading contour along bottom-right curve
      ctx.save();
      ctx.globalAlpha = 0.38;
      ctx.strokeStyle = '#090B0E';
      ctx.lineWidth = Math.max(2.6, size * 0.068);
      ctx.strokeText(char, size * 0.032, size * 0.036);
      ctx.restore();

      // Secondary inner rim highlight on top-left curve for glossy balloon volume
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.2, size * 0.025);
      ctx.strokeText(char, -size * 0.022, -size * 0.026);
      ctx.restore();
    }

    // 7. Double glossy shine streaks (balloon highlight anatomy)
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.ellipse(-size * 0.17, -size * 0.23, size * 0.11, size * 0.042, -0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-size * 0.27, -size * 0.13, size * 0.032, 0, Math.PI * 2);
    ctx.fill();

    // Inner dark keyline crack detail
    ctx.strokeStyle = 'rgba(9, 11, 14, 0.58)';
    ctx.lineWidth = Math.max(1.2, size * 0.028);
    ctx.beginPath();
    ctx.arc(size * 0.12, size * 0.14, size * 0.14, 0.35, 1.45);
    ctx.stroke();

    drawPaintDrips(ctx, hasShadingOutline ? forcefieldColor : color, size, hasShadingOutline ? 2 : 1, rand);
  } else if (style === 'wildstyle') {
    // Real-world Lowercase Wild Style:
    // razor-sharp interlocking arrows/whips, 3D extrusion fan, electric force-field outline,
    // angular cut-out slash bars, chrome-neon gradient, spray splatter, and drips.
    ctx.save();
    ctx.transform(1, -0.05, -0.15, 1, 0, 0);

    // Background splatter mist
    drawOversprayMist(ctx, '#FACC15', size * 0.68, 18, 0.26, rand);
    drawOversprayMist(ctx, color, size * 0.62, 18, 0.32, rand);

    // Three interlocking directional wildstyle arrows shooting from letter corners
    ctx.save();
    ctx.fillStyle = '#090B0E';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = Math.max(1.8, size * 0.042);

    // Top-right spear arrow
    ctx.beginPath();
    ctx.moveTo(size * 0.08, -size * 0.14);
    ctx.lineTo(size * 0.54, -size * 0.52);
    ctx.lineTo(size * 0.4, -size * 0.58);
    ctx.lineTo(size * 0.68, -size * 0.64);
    ctx.lineTo(size * 0.55, -size * 0.34);
    ctx.lineTo(size * 0.47, -size * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bottom-left whip arrow
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(-size * 0.08, size * 0.16);
    ctx.lineTo(-size * 0.54, size * 0.48);
    ctx.lineTo(-size * 0.4, size * 0.54);
    ctx.lineTo(-size * 0.66, size * 0.6);
    ctx.lineTo(-size * 0.54, size * 0.31);
    ctx.lineTo(-size * 0.46, size * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crown serif spike on top-left
    ctx.strokeStyle = '#14B8A6';
    ctx.beginPath();
    ctx.moveTo(-size * 0.16, -size * 0.26);
    ctx.lineTo(-size * 0.44, -size * 0.56);
    ctx.lineTo(-size * 0.28, -size * 0.42);
    ctx.lineTo(-size * 0.22, -size * 0.58);
    ctx.lineTo(-size * 0.1, -size * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.font = `400 ${size * 1.18}px "Sedgwick Ave Display", "Permanent Marker", "Bricolage Grotesque", sans-serif`;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 3;

    // 3D extrusion fan
    const depth = Math.max(4, Math.round(size * 0.11));
    for (let i = depth; i >= 1; i--) {
      ctx.strokeStyle = i === depth ? '#07090C' : '#1E293B';
      ctx.lineWidth = Math.max(6, size * 0.18);
      ctx.strokeText(char, i * 0.9, i * 1.05);
    }

    // Extra dark isolation cut when overlapping/stacking Wild Style letters so edges stay legible
    if (options.overlap) {
      ctx.strokeStyle = '#05070A';
      ctx.lineWidth = Math.max(8, size * 0.23);
      ctx.strokeText(char, 0, 0);
    }

    // Electric contrast outer force-field
    ctx.strokeStyle = options.overlap ? '#FFFFFF' : '#FACC15';
    ctx.lineWidth = Math.max(options.overlap ? 4.8 : 3.8, size * (options.overlap ? 0.125 : 0.1));
    ctx.strokeText(char, 0, 0);

    // Secondary gold wildstyle rim when stacked
    if (options.overlap) {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = Math.max(3, size * 0.078);
      ctx.strokeText(char, 0, 0);
    }

    // Inner black keyline
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(2, size * 0.048);
    ctx.strokeText(char, 0, 0);

    // Neon chrome multi-stop wildstyle fill
    const wildGrad = ctx.createLinearGradient(-size * 0.38, -size * 0.44, size * 0.38, size * 0.44);
    wildGrad.addColorStop(0, '#FFFFFF');
    wildGrad.addColorStop(0.28, color);
    wildGrad.addColorStop(0.65, '#14B8A6');
    wildGrad.addColorStop(1, '#F97316');
    ctx.fillStyle = wildGrad;
    ctx.fillText(char, 0, 0);

    // Sharp interlocking slash bars / cut-outs
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(1.8, size * 0.04);
    ctx.beginPath();
    ctx.moveTo(-size * 0.28, size * 0.06);
    ctx.lineTo(size * 0.3, -size * 0.14);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, size * 0.022);
    ctx.beginPath();
    ctx.moveTo(-size * 0.24, -size * 0.2);
    ctx.lineTo(size * 0.16, -size * 0.34);
    ctx.stroke();

    ctx.restore();
    drawPaintDrips(ctx, color, size, 3, rand);
  } else if (style === 'oldenglish') {
    // Classic West Coast / Street Old English Blackletter:
    // razor-sharp Gothic serifs (UnifrakturMaguntia), calligraphic side flourishes & diamonds,
    // 3D bottom-right block shadow, antique gold inline pinstripe, satin metallic gradient, and crisp bevel.
    drawOversprayMist(ctx, '#FACC15', size * 0.56, 14, 0.16, rand);
    drawOversprayMist(ctx, color, size * 0.58, 16, 0.2, rand);

    // Subtle symmetrical calligraphic flourishes & diamond pips
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = Math.max(1.2, size * 0.032);
    ctx.lineCap = 'round';

    // Top crown filigree curve
    ctx.beginPath();
    ctx.moveTo(-size * 0.28, -size * 0.44);
    ctx.quadraticCurveTo(0, -size * 0.62, size * 0.28, -size * 0.44);
    ctx.stroke();

    // Bottom scroll underscore
    ctx.beginPath();
    ctx.moveTo(-size * 0.34, size * 0.42);
    ctx.quadraticCurveTo(0, size * 0.54, size * 0.34, size * 0.42);
    ctx.stroke();

    // Small Gothic diamond lozenges (top center, left, right, bottom)
    ctx.fillStyle = '#FACC15';
    const drawDiamond = (dx: number, dy: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(dx, dy - r);
      ctx.lineTo(dx + r * 0.78, dy);
      ctx.lineTo(dx, dy + r);
      ctx.lineTo(dx - r * 0.78, dy);
      ctx.closePath();
      ctx.fill();
    };
    const dr = Math.max(2.2, size * 0.062);
    drawDiamond(0, -size * 0.56, dr);
    drawDiamond(0, size * 0.52, dr * 0.9);
    drawDiamond(-size * 0.44, 0, dr * 0.78);
    drawDiamond(size * 0.44, 0, dr * 0.78);
    ctx.restore();

    ctx.font = `400 ${size * 1.24}px "UnifrakturMaguntia", "Old English Text MT", Georgia, serif`;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 3D drop-shadow extrusion to bottom-right
    const depth = Math.max(4, Math.round(size * 0.11));
    for (let i = depth; i >= 1; i--) {
      ctx.strokeStyle = i === depth ? '#05070A' : i > depth * 0.5 ? '#0F172A' : '#1E293B';
      ctx.lineWidth = Math.max(5.5, size * 0.16);
      ctx.strokeText(char, i * 0.85, i * 1.0);
    }

    // Heavy black Gothic outer border
    ctx.strokeStyle = '#07090C';
    ctx.lineWidth = Math.max(6.8, size * 0.21);
    ctx.strokeText(char, 0, 0);

    // Antique gold inline pinstripe rim for high contrast on steel, brick & shutter walls
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = Math.max(2.8, size * 0.088);
    ctx.strokeText(char, 0, 0);

    // Crisp inner dark separation keyline
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(1.5, size * 0.038);
    ctx.strokeText(char, 0, 0);

    // Satin metallic calligraphic fill
    const oeGrad = ctx.createLinearGradient(0, -size * 0.46, 0, size * 0.44);
    oeGrad.addColorStop(0, '#FFFFFF');
    oeGrad.addColorStop(0.28, color);
    oeGrad.addColorStop(0.68, hexToRgba(color, 0.92));
    oeGrad.addColorStop(1, '#111827');
    ctx.fillStyle = oeGrad;
    ctx.fillText(char, 0, 0);

    // Fine white highlight bevel shifted top-left
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(0.9, size * 0.018);
    ctx.strokeText(char, -size * 0.015, -size * 0.018);
    ctx.restore();

    // Subtle crisp wet paint drip
    drawPaintDrips(ctx, color, size, 1, rand);
  }

  ctx.restore();
}
