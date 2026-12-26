import { Obstacle } from './types';

function makeOffscreen(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

function drawPolygonRiprap(
  ctx: CanvasRenderingContext2D,
  startX: number,
  endX: number,
  topY: number,
  bottomY: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(startX, topY, endX - startX, bottomY - topY);
  ctx.clip();

  let seed = Math.round(startX * 13 + 71);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let x = startX - 10; x < endX + 10; x += 22) {
    for (let y = topY + 2; y < bottomY; y += 16) {
      const cx = x + (rand() - 0.5) * 10;
      const cy = y + (rand() - 0.5) * 6;
      const rx = 7 + rand() * 8;
      const ry = 4 + rand() * 4.5;
      ctx.beginPath();
      ctx.moveTo(cx - rx, cy);
      ctx.lineTo(cx - rx * 0.45, cy - ry);
      ctx.lineTo(cx + rx * 0.55, cy - ry * 0.85);
      ctx.lineTo(cx + rx, cy + ry * 0.25);
      ctx.lineTo(cx + rx * 0.2, cy + ry);
      ctx.lineTo(cx - rx * 0.7, cy + ry * 0.75);
      ctx.closePath();

      const shade = 38 + Math.round(rand() * 34);
      ctx.fillStyle = `rgb(${shade}, ${shade + 18}, ${shade + 32})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.34)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  ctx.restore();
}

interface SpillwayCache {
  virtualW: number;
  virtualH: number;
  groundY: number;
  skyCanvas: HTMLCanvasElement;
  gridCanvas: HTMLCanvasElement;
  farBridgeCanvas: HTMLCanvasElement;
  lampGlowSprite: HTMLCanvasElement;
  tunnelCanvas: HTMLCanvasElement;
  slopesCanvas: HTMLCanvasElement;
  floorCanvas: HTMLCanvasElement;
  floorWorldSpan: number;
  floorOffsetX: number;
}

let cached: SpillwayCache | null = null;
let lastGradientCtx: CanvasRenderingContext2D | null = null;
const cachedRampGrads = new Map<string, CanvasGradient>();
const cachedRailGrads = new Map<string, CanvasGradient>();
const cachedLedgeGrads = new Map<string, CanvasGradient>();

function ensureGradientCtx(ctx: CanvasRenderingContext2D) {
  if (lastGradientCtx !== ctx) {
    lastGradientCtx = ctx;
    cachedRampGrads.clear();
    cachedRailGrads.clear();
    cachedLedgeGrads.clear();
  }
}

function getOrBuildCache(
  virtualW: number,
  virtualH: number,
  groundY: number,
  worldSpan: number
): SpillwayCache | null {
  if (
    cached &&
    cached.virtualW === virtualW &&
    cached.virtualH === virtualH &&
    cached.groundY === groundY &&
    cached.floorWorldSpan >= worldSpan
  ) {
    return cached;
  }

  // 1. Static Sky + Horizon + Elevation Scale Ticks
  const skyPair = makeOffscreen(virtualW, virtualH);
  // 2. Tileable Blueprint Grid Strip (160px wider for seamless parallax)
  const gridPair = makeOffscreen(virtualW + 160, groundY);
  // 3. Far Highway Overpass & Tall Concrete Piers (N7/N8) across larger 2800px arena
  const farPair = makeOffscreen(2200, groundY + 10);
  // 4. Soft Lamp Radial Glow Sprite (no per-frame radial gradients!)
  const lampPair = makeOffscreen(190, 190);
  // 5. Multi-Bay Box-Culvert Tunnel Portals (N9/N10)
  const tunnelW = 780;
  const tunnelH = 190;
  const tunnelPair = makeOffscreen(tunnelW + 8, tunnelH + 8);
  // 6. Sloped Concrete Spillway Embankments + Wireframe Mesh + Mist
  const slopesPair = makeOffscreen(2600, 224);
  // 7. Full Floor Basin Apron + Expansion Joints + Riprap Pockets + Drainage Grate
  const floorOffsetX = 100;
  const floorW = Math.max(3000, worldSpan + floorOffsetX + 40);
  const floorH = virtualH - groundY + 40;
  const floorPair = makeOffscreen(floorW, floorH);

  if (!skyPair || !gridPair || !farPair || !lampPair || !tunnelPair || !slopesPair || !floorPair) {
    return null;
  }

  // --- Render Sky + Elevation Ticks ---
  {
    const [, sctx] = skyPair;
    const skyGrad = sctx.createLinearGradient(0, 0, 0, virtualH);
    skyGrad.addColorStop(0, '#071525');
    skyGrad.addColorStop(0.42, '#0E243C');
    skyGrad.addColorStop(0.76, '#173752');
    skyGrad.addColorStop(1, '#0F2538');
    sctx.fillStyle = skyGrad;
    sctx.fillRect(0, 0, virtualW, virtualH);

    const horizonGlow = sctx.createRadialGradient(
      virtualW * 0.5,
      groundY - 120,
      30,
      virtualW * 0.5,
      groundY - 90,
      virtualW * 0.65
    );
    horizonGlow.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    horizonGlow.addColorStop(0.55, 'rgba(20, 184, 166, 0.08)');
    horizonGlow.addColorStop(1, 'rgba(7, 21, 37, 0)');
    sctx.fillStyle = horizonGlow;
    sctx.fillRect(0, 0, virtualW, virtualH);

    // Elevation scale ticks on left & right frame borders
    sctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
    sctx.fillStyle = 'rgba(186, 230, 253, 0.36)';
    sctx.font = '600 9px "JetBrains Mono", monospace';
    sctx.textBaseline = 'middle';
    const marks = [
      { label: '25ft', y: groundY - 250 },
      { label: '20ft', y: groundY - 200 },
      { label: '10ft', y: groundY - 100 },
      { label: '5ft', y: groundY - 50 },
    ];
    for (const m of marks) {
      sctx.beginPath();
      sctx.moveTo(8, m.y);
      sctx.lineTo(22, m.y);
      sctx.moveTo(virtualW - 22, m.y);
      sctx.lineTo(virtualW - 8, m.y);
      sctx.stroke();
      sctx.textAlign = 'left';
      sctx.fillText(m.label, 26, m.y);
      sctx.textAlign = 'right';
      sctx.fillText(m.label, virtualW - 26, m.y);
    }
  }

  // --- Render Blueprint Grid Strip ---
  {
    const [gc, gctx] = gridPair;
    const gridMinor = 40;
    const gridMajor = 160;
    gctx.strokeStyle = 'rgba(103, 232, 249, 0.055)';
    gctx.lineWidth = 1;
    gctx.beginPath();
    for (let gx = 0; gx <= gc.width; gx += gridMinor) {
      gctx.moveTo(gx, 0);
      gctx.lineTo(gx, groundY);
    }
    for (let gy = 0; gy < groundY; gy += gridMinor) {
      gctx.moveTo(0, gy);
      gctx.lineTo(gc.width, gy);
    }
    gctx.stroke();

    gctx.strokeStyle = 'rgba(103, 232, 249, 0.12)';
    gctx.lineWidth = 1;
    gctx.beginPath();
    for (let gx = 0; gx <= gc.width; gx += gridMajor) {
      gctx.moveTo(gx, 0);
      gctx.lineTo(gx, groundY);
    }
    for (let gy = 0; gy < groundY; gy += gridMajor) {
      gctx.moveTo(0, gy);
      gctx.lineTo(gc.width, gy);
    }
    gctx.stroke();
  }

  // --- Render Far Highway Deck & Tall Concrete Piers (N7/N8) ---
  {
    const [fc, fctx] = farPair;
    const deckY = 118;
    const pierPositions = [180, 520, 900, 1280, 1660, 2020];
    for (const x of pierPositions) {
      const pierGrad = fctx.createLinearGradient(x - 22, deckY, x + 22, deckY);
      pierGrad.addColorStop(0, 'rgba(30, 58, 86, 0.78)');
      pierGrad.addColorStop(0.5, 'rgba(51, 88, 122, 0.78)');
      pierGrad.addColorStop(1, 'rgba(18, 39, 60, 0.88)');
      fctx.fillStyle = pierGrad;
      fctx.fillRect(x - 16, deckY + 22, 32, groundY - (deckY + 22));

      fctx.beginPath();
      fctx.moveTo(x - 42, deckY + 12);
      fctx.lineTo(x + 42, deckY + 12);
      fctx.lineTo(x + 28, deckY + 34);
      fctx.lineTo(x - 28, deckY + 34);
      fctx.closePath();
      fctx.fill();

      fctx.strokeStyle = 'rgba(103, 232, 249, 0.32)';
      fctx.lineWidth = 1.4;
      fctx.strokeRect(x - 16, deckY + 22, 32, groundY - (deckY + 22));
      fctx.stroke();

      fctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
      fctx.beginPath();
      fctx.moveTo(x, deckY + 34);
      fctx.lineTo(x, groundY);
      fctx.stroke();
    }

    fctx.fillStyle = 'rgba(20, 44, 68, 0.92)';
    fctx.fillRect(0, deckY, fc.width, 18);
    fctx.fillStyle = 'rgba(103, 232, 249, 0.28)';
    fctx.fillRect(0, deckY, fc.width, 2);
    fctx.fillRect(0, deckY + 18, fc.width, 2);

    fctx.strokeStyle = 'rgba(103, 232, 249, 0.2)';
    fctx.lineWidth = 1;
    fctx.beginPath();
    for (let rx = 0; rx < fc.width; rx += 48) {
      fctx.moveTo(rx, deckY - 12);
      fctx.lineTo(rx, deckY);
    }
    fctx.moveTo(0, deckY - 12);
    fctx.lineTo(fc.width, deckY - 12);
    fctx.stroke();

    for (let lx = 140; lx < 2100; lx += 300) {
      fctx.strokeStyle = 'rgba(148, 215, 245, 0.38)';
      fctx.lineWidth = 2;
      fctx.beginPath();
      fctx.moveTo(lx, deckY - 38);
      fctx.lineTo(lx, deckY - 12);
      fctx.stroke();
    }
  }

  // --- Render Lamp Glow Sprite ---
  {
    const [, lctx] = lampPair;
    const cone = lctx.createRadialGradient(95, 95, 2, 95, 95, 95);
    cone.addColorStop(0, 'rgba(186, 230, 253, 0.45)');
    cone.addColorStop(0.5, 'rgba(56, 189, 248, 0.14)');
    cone.addColorStop(1, 'rgba(56, 189, 248, 0)');
    lctx.fillStyle = cone;
    lctx.beginPath();
    lctx.arc(95, 95, 95, 0, Math.PI * 2);
    lctx.fill();
  }

  // --- Render Multi-Bay Concrete Box-Culvert Tunnel Portals ---
  {
    const [, tctx] = tunnelPair;
    const ox = 4;
    const oy = 4;
    const headGrad = tctx.createLinearGradient(0, oy, 0, oy + tunnelH);
    headGrad.addColorStop(0, 'rgba(38, 70, 99, 0.9)');
    headGrad.addColorStop(1, 'rgba(18, 36, 56, 0.96)');
    tctx.fillStyle = headGrad;
    tctx.fillRect(ox, oy, tunnelW, tunnelH);

    tctx.strokeStyle = 'rgba(103, 232, 249, 0.45)';
    tctx.lineWidth = 2;
    tctx.strokeRect(ox, oy, tunnelW, tunnelH);

    tctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
    tctx.lineWidth = 1.2;
    tctx.beginPath();
    tctx.moveTo(ox, oy + 34);
    tctx.lineTo(ox + tunnelW, oy + 34);
    tctx.stroke();

    const bays = 4;
    const padX = 28;
    const gap = 22;
    const bayW = (tunnelW - padX * 2 - gap * (bays - 1)) / bays;
    const bayTop = oy + 50;
    const bayH = tunnelH - 50;

    for (let i = 0; i < bays; i++) {
      const bx = ox + padX + i * (bayW + gap);
      const voidGrad = tctx.createLinearGradient(bx, bayTop, bx, bayTop + bayH);
      voidGrad.addColorStop(0, '#040C17');
      voidGrad.addColorStop(0.75, '#071728');
      voidGrad.addColorStop(1, '#0F3047');
      tctx.fillStyle = voidGrad;
      tctx.fillRect(bx, bayTop, bayW, bayH);

      tctx.strokeStyle = 'rgba(103, 232, 249, 0.16)';
      tctx.lineWidth = 1;
      const vx = bx + bayW * 0.5;
      const vy = bayTop + bayH * 0.48;
      tctx.beginPath();
      tctx.moveTo(bx, bayTop);
      tctx.lineTo(vx - 16, vy - 14);
      tctx.moveTo(bx + bayW, bayTop);
      tctx.lineTo(vx + 16, vy - 14);
      tctx.moveTo(bx, bayTop + bayH);
      tctx.lineTo(vx - 16, vy + 18);
      tctx.moveTo(bx + bayW, bayTop + bayH);
      tctx.lineTo(vx + 16, vy + 18);
      tctx.stroke();

      tctx.strokeStyle = 'rgba(103, 232, 249, 0.36)';
      tctx.lineWidth = 1.6;
      tctx.strokeRect(bx, bayTop, bayW, bayH);
    }
  }

  // --- Render Mid Sloped Concrete Spillway Embankments (18.5° grade mesh) ---
  {
    const [slc, slctx] = slopesPair;
    const baseY = slc.height;
    const crestY = baseY - 196;

    const drawSlopeWall = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      side: 'left' | 'right'
    ) => {
      const grad = slctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, 'rgba(56, 92, 126, 0.58)');
      grad.addColorStop(1, 'rgba(17, 36, 56, 0.82)');
      slctx.fillStyle = grad;
      slctx.beginPath();
      if (side === 'left') {
        slctx.moveTo(0, baseY);
        slctx.lineTo(0, y0);
        slctx.lineTo(x0, y0);
        slctx.lineTo(x1, y1);
        slctx.closePath();
      } else {
        slctx.moveTo(x0, y0);
        slctx.lineTo(x1, y1);
        slctx.lineTo(slc.width, y1);
        slctx.lineTo(slc.width, baseY);
        slctx.closePath();
      }
      slctx.fill();

      slctx.save();
      slctx.clip();
      slctx.strokeStyle = 'rgba(103, 232, 249, 0.18)';
      slctx.lineWidth = 1;
      const steps = 12;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const sx = x0 + (x1 - x0) * t;
        const sy = y0 + (y1 - y0) * t;
        slctx.beginPath();
        slctx.moveTo(sx, sy);
        slctx.lineTo(side === 'left' ? sx - 90 : sx + 90, baseY);
        slctx.stroke();
      }
      for (let ry = y0 + 28; ry < baseY; ry += 28) {
        slctx.beginPath();
        slctx.moveTo(side === 'left' ? 0 : x0, ry);
        slctx.lineTo(side === 'left' ? x1 : slc.width, ry);
        slctx.stroke();
      }
      slctx.restore();

      slctx.strokeStyle = 'rgba(103, 232, 249, 0.56)';
      slctx.lineWidth = 2;
      slctx.beginPath();
      if (side === 'left') {
        slctx.moveTo(0, y0);
        slctx.lineTo(x0, y0);
        slctx.lineTo(x1, y1);
      } else {
        slctx.moveTo(x0, y0);
        slctx.lineTo(x1, y1);
        slctx.lineTo(slc.width, y1);
      }
      slctx.stroke();
    };

    // Match the ~18.5° spillway chute angle in the background basin
    drawSlopeWall(240, crestY, 825, baseY, 'left');
    drawSlopeWall(1775, baseY, 2360, crestY, 'right');

    const mist = slctx.createLinearGradient(0, baseY - 50, 0, baseY);
    mist.addColorStop(0, 'rgba(56, 189, 248, 0)');
    mist.addColorStop(1, 'rgba(56, 189, 248, 0.14)');
    slctx.fillStyle = mist;
    slctx.fillRect(0, baseY - 50, slc.width, 50);
  }

  // --- Render Static Concrete Basin Floor + Pre-Baked Riprap Pockets (N11) ---
  {
    const [flc, flctx] = floorPair;
    flctx.save();
    flctx.translate(floorOffsetX, 0);

    const floorGrad = flctx.createLinearGradient(0, 0, 0, floorH);
    floorGrad.addColorStop(0, '#1B3146');
    floorGrad.addColorStop(0.18, '#132436');
    floorGrad.addColorStop(1, '#091522');
    flctx.fillStyle = floorGrad;
    flctx.fillRect(-floorOffsetX, 0, flc.width, floorH);

    // Coping rim at y=0 (GROUND_Y)
    flctx.fillStyle = '#38BDF8';
    flctx.fillRect(-floorOffsetX, 0, flc.width, 3);
    flctx.fillStyle = '#0F2538';
    flctx.fillRect(-floorOffsetX, 3, flc.width, 7);

    // Perspective expansion joints across full 2800px floor
    flctx.strokeStyle = 'rgba(103, 232, 249, 0.18)';
    flctx.lineWidth = 1.4;
    flctx.beginPath();
    for (let gx = -80; gx < worldSpan; gx += 110) {
      flctx.moveTo(gx, 10);
      flctx.lineTo(gx - 30, floorH);
    }
    for (const hy of [30, 66, 108]) {
      flctx.moveTo(-floorOffsetX, hy);
      flctx.lineTo(worldSpan, hy);
    }
    flctx.stroke();

    // Pre-baked foreground riprap stone embankments at spillway toes & outer aprons (0 per-frame cost!)
    drawPolygonRiprap(flctx, 40, 420, 18, floorH - 10);
    drawPolygonRiprap(flctx, 680, 860, 22, floorH - 10);
    drawPolygonRiprap(flctx, 1940, 2120, 22, floorH - 10);
    drawPolygonRiprap(flctx, 2380, 2760, 18, floorH - 10);

    // Wide steel storm-drain grate strip centered on basin pit (x = 1400)
    flctx.fillStyle = 'rgba(8, 20, 34, 0.72)';
    flctx.fillRect(1165, 14, 470, 10);
    flctx.strokeStyle = 'rgba(103, 232, 249, 0.36)';
    flctx.lineWidth = 1;
    flctx.strokeRect(1165, 14, 470, 10);
    flctx.beginPath();
    for (let dx = 1181; dx < 1630; dx += 16) {
      flctx.moveTo(dx, 14);
      flctx.lineTo(dx, 24);
    }
    flctx.stroke();

    flctx.restore();
  }

  cached = {
    virtualW,
    virtualH,
    groundY,
    skyCanvas: skyPair[0],
    gridCanvas: gridPair[0],
    farBridgeCanvas: farPair[0],
    lampGlowSprite: lampPair[0],
    tunnelCanvas: tunnelPair[0],
    slopesCanvas: slopesPair[0],
    floorCanvas: floorPair[0],
    floorWorldSpan: worldSpan,
    floorOffsetX,
  };
  return cached;
}

export function drawSpillwaySkyAndParallax(
  ctx: CanvasRenderingContext2D,
  virtualW: number,
  virtualH: number,
  groundY: number,
  cameraX: number,
  timeElapsed: number
) {
  const cache = getOrBuildCache(virtualW, virtualH, groundY, 3000);
  if (!cache) return;

  // 1. Single blit: Sky + Horizon Glow + Elevation Scale Ticks
  ctx.drawImage(cache.skyCanvas, 0, 0);

  // 2. Single blit: Parallax Blueprint Coordinate Grid
  const offMajorX = ((cameraX * 0.1) % 160 + 160) % 160;
  ctx.drawImage(cache.gridCanvas, -offMajorX, 0);

  // 3. Single blit: Far Highway Overpass Deck & Concrete Piers
  const farShift = -(cameraX * 0.18);
  ctx.drawImage(cache.farBridgeCanvas, farShift, 0);

  // Lightweight animated streetlamp halos using pre-rendered glow sprite
  const deckY = 118;
  for (let lx = 140; lx < 2100; lx += 300) {
    const sx = lx + farShift;
    if (sx < -95 || sx > virtualW + 95) continue;
    ctx.globalAlpha = 0.72 + Math.sin(timeElapsed * 1.4 + lx) * 0.16;
    ctx.drawImage(cache.lampGlowSprite, sx - 95, deckY - 129);
  }
  ctx.globalAlpha = 1;

  // 4. Single blit: Multi-Bay Box-Culvert Tunnel Portals (N9/N10) centered behind arena
  const tunnelShift = -(cameraX * 0.34);
  const tunnelX = 508 + tunnelShift;
  const tunnelTopY = groundY - 190;
  ctx.drawImage(cache.tunnelCanvas, tunnelX - 4, tunnelTopY - 4);

  // Lightweight animated culvert water shimmer
  const shimmer = 0.08 + Math.sin(timeElapsed * 1.8) * 0.035;
  ctx.fillStyle = `rgba(103, 232, 249, ${shimmer.toFixed(3)})`;
  const padX = 28;
  const gap = 22;
  const bayW = (780 - padX * 2 - gap * 3) / 4;
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(tunnelX + padX + i * (bayW + gap) + 2, groundY - 12, bayW - 4, 12);
  }

  // 5. Single blit: Sloped Concrete Spillway Embankments + Wireframe Mesh + Mist
  const midShift = -(cameraX * 0.52);
  ctx.drawImage(cache.slopesCanvas, midShift - 180, groundY - cache.slopesCanvas.height);
}

export function drawSpillwayFloor(
  ctx: CanvasRenderingContext2D,
  worldSpan: number,
  groundY: number,
  virtualH: number
) {
  const cache = getOrBuildCache(1280, virtualH, groundY, worldSpan);
  if (!cache) return;
  ctx.drawImage(cache.floorCanvas, -cache.floorOffsetX, groundY);
}

export function drawSpillwayRamp(
  ctx: CanvasRenderingContext2D,
  obs: Extract<Obstacle, { kind: 'ramp' }>
) {
  ensureGradientCtx(ctx);
  const gradKey = `${obs.y}_${obs.height}`;
  let rampGrad = cachedRampGrads.get(gradKey);
  if (!rampGrad) {
    rampGrad = ctx.createLinearGradient(0, obs.y - obs.height, 0, obs.y);
    rampGrad.addColorStop(0, '#365F84');
    rampGrad.addColorStop(0.55, '#1D354D');
    rampGrad.addColorStop(1, '#0F2030');
    cachedRampGrads.set(gradKey, rampGrad);
  }

  ctx.beginPath();
  if (obs.direction === 'right') {
    ctx.moveTo(obs.x, obs.y);
    ctx.lineTo(obs.x + obs.width, obs.y - obs.height);
    ctx.lineTo(obs.x + obs.width, obs.y);
  } else {
    ctx.moveTo(obs.x, obs.y - obs.height);
    ctx.lineTo(obs.x + obs.width, obs.y);
    ctx.lineTo(obs.x, obs.y);
  }
  ctx.closePath();
  ctx.fillStyle = rampGrad;
  ctx.fill();

  ctx.strokeStyle = '#061220';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Architectural spillway concrete expansion seams + horizontal mesh bars (no costly clip!)
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const colStep = obs.width > 300 ? 40 : 26;
  for (let gx = colStep; gx < obs.width - 10; gx += colStep) {
    const t = obs.direction === 'right' ? gx / obs.width : 1 - gx / obs.width;
    const topY = obs.y - t * obs.height;
    ctx.moveTo(obs.x + gx, topY + 2);
    ctx.lineTo(obs.x + gx, obs.y - 2);
  }
  for (let ry = 40; ry < obs.height - 10; ry += 40) {
    const t = ry / obs.height;
    if (obs.direction === 'right') {
      ctx.moveTo(obs.x + t * obs.width, obs.y - ry);
      ctx.lineTo(obs.x + obs.width, obs.y - ry);
    } else {
      ctx.moveTo(obs.x, obs.y - ry);
      ctx.lineTo(obs.x + (1 - t) * obs.width, obs.y - ry);
    }
  }
  ctx.stroke();

  // Glowing cyan spillway coping lip (no shadowBlur!)
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.24)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  if (obs.direction === 'right') {
    ctx.moveTo(obs.x, obs.y);
    ctx.lineTo(obs.x + obs.width, obs.y - obs.height);
  } else {
    ctx.moveTo(obs.x, obs.y - obs.height);
    ctx.lineTo(obs.x + obs.width, obs.y);
  }
  ctx.stroke();

  ctx.strokeStyle = '#67E8F9';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  if (obs.direction === 'right') {
    ctx.moveTo(obs.x, obs.y);
    ctx.lineTo(obs.x + obs.width, obs.y - obs.height);
  } else {
    ctx.moveTo(obs.x, obs.y - obs.height);
    ctx.lineTo(obs.x + obs.width, obs.y);
  }
  ctx.stroke();

  // Blueprint slope angle badge (e.g. "20 FT DROP · 18.5°")
  if (obs.label && obs.width >= 200) {
    const lx = obs.direction === 'left' ? obs.x + obs.width * 0.28 : obs.x + obs.width * 0.72;
    const ly = obs.y - obs.height * 0.26;
    ctx.fillStyle = 'rgba(6, 18, 32, 0.88)';
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.6)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(lx - 72, ly - 10, 144, 20, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#BAE6FD';
    ctx.font = '800 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(obs.label, lx, ly + 0.5);
  }
}

export function drawSpillwayLedge(
  ctx: CanvasRenderingContext2D,
  obs: Extract<Obstacle, { kind: 'ledge' }>
) {
  ensureGradientCtx(ctx);
  const topY = obs.y - obs.height;
  const gradKey = `ledge_${obs.y}_${obs.height}`;
  let ledgeGrad = cachedLedgeGrads.get(gradKey);
  if (!ledgeGrad) {
    ledgeGrad = ctx.createLinearGradient(0, topY, 0, obs.y);
    ledgeGrad.addColorStop(0, '#2F5272');
    ledgeGrad.addColorStop(0.22, '#1F3A54');
    ledgeGrad.addColorStop(1, '#0F2234');
    cachedLedgeGrads.set(gradKey, ledgeGrad);
  }

  // Concrete body
  ctx.fillStyle = ledgeGrad;
  ctx.fillRect(obs.x, topY, obs.width, obs.height);

  // Subtle vertical expansion joint lines & horizontal lift marks
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = obs.x + 48; gx < obs.x + obs.width - 12; gx += 48) {
    ctx.moveTo(gx, topY + 6);
    ctx.lineTo(gx, obs.y - 2);
  }
  for (let gy = topY + 48; gy < obs.y - 12; gy += 48) {
    ctx.moveTo(obs.x + 2, gy);
    ctx.lineTo(obs.x + obs.width - 2, gy);
  }
  ctx.stroke();

  // Outer blueprint frame stroke
  ctx.strokeStyle = '#061220';
  ctx.lineWidth = 3;
  ctx.strokeRect(obs.x, topY, obs.width, obs.height);

  // Top grindable coping glow + crisp cyan coping strip
  if (obs.grindable) {
    ctx.fillStyle = 'rgba(45, 212, 191, 0.2)';
    ctx.fillRect(obs.x, topY - 2, obs.width, 9);
    ctx.fillStyle = '#5EEAD4';
    ctx.fillRect(obs.x, topY, obs.width, 4);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(obs.x + 4, topY, obs.width - 8, 1.5);
  } else {
    ctx.fillStyle = '#67E8F9';
    ctx.fillRect(obs.x, topY, obs.width, 3);
  }

  // Dimension label badge ("5 FT LEDGE", "20 FT CREST")
  if (obs.label) {
    const cx = obs.x + obs.width * 0.5;
    const cy = obs.height >= 120 ? topY + 26 : topY + obs.height * 0.54;
    const badgeW = Math.min(obs.width - 16, 108);
    ctx.fillStyle = 'rgba(6, 18, 32, 0.88)';
    ctx.strokeStyle = '#2DD4BF';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - badgeW / 2, cy - 9, badgeW, 18, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#5EEAD4';
    ctx.font = '800 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(obs.label, cx, cy + 0.5);
  }
}

export function drawSpillwayRail(
  ctx: CanvasRenderingContext2D,
  obs: Extract<Obstacle, { kind: 'rail' }>,
  groundY: number,
  tier: 'low' | 'mid' | 'high'
) {
  ensureGradientCtx(ctx);
  const accent =
    tier === 'high' ? '#FACC15' : tier === 'mid' ? '#2DD4BF' : '#38BDF8';
  const glowColor =
    tier === 'high'
      ? 'rgba(250, 204, 21, 0.26)'
      : tier === 'mid'
      ? 'rgba(45, 212, 191, 0.22)'
      : 'rgba(56, 189, 248, 0.22)';

  const gradKey = `${obs.y}_${obs.height}_${tier}`;
  let railGrad = cachedRailGrads.get(gradKey);
  if (!railGrad) {
    railGrad = ctx.createLinearGradient(0, obs.y, 0, obs.y + obs.height);
    railGrad.addColorStop(0, '#F8FAFC');
    railGrad.addColorStop(0.35, accent);
    railGrad.addColorStop(1, '#0F2538');
    cachedRailGrads.set(gradKey, railGrad);
  }

  // Steel stanchions + concrete footing plates
  ctx.fillStyle = '#334E68';
  ctx.fillRect(obs.x + 18, obs.y + 8, 7, groundY - obs.y - 8);
  ctx.fillRect(obs.x + obs.width - 25, obs.y + 8, 7, groundY - obs.y - 8);
  ctx.fillStyle = '#67E8F9';
  ctx.fillRect(obs.x + 13, groundY - 4, 17, 4);
  ctx.fillRect(obs.x + obs.width - 30, groundY - 4, 17, 4);

  // Architectural X-truss bracing
  if (tier === 'high' || tier === 'mid') {
    ctx.strokeStyle =
      tier === 'high' ? 'rgba(250, 204, 21, 0.24)' : 'rgba(103, 232, 249, 0.2)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(obs.x + 21, obs.y + 18);
    ctx.lineTo(obs.x + obs.width - 21, groundY - 8);
    ctx.moveTo(obs.x + obs.width - 21, obs.y + 18);
    ctx.lineTo(obs.x + 21, groundY - 8);
    ctx.stroke();
  }

  // Fast zero-blur outer glow halo (replaces expensive shadowBlur!)
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = tier === 'high' ? 8 : 6;
  ctx.beginPath();
  ctx.roundRect(obs.x - 1, obs.y - 1, obs.width + 2, obs.height + 2, 6);
  ctx.stroke();

  // Main brushed steel rail bar
  ctx.fillStyle = railGrad;
  ctx.strokeStyle = '#061220';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(obs.x, obs.y, obs.width, obs.height, 5);
  ctx.fill();
  ctx.stroke();

  // Top brushed specular streak
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(obs.x + 6, obs.y + 2, obs.width - 12, 2.5);

  if (obs.label) {
    ctx.fillStyle = 'rgba(6, 18, 32, 0.92)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(obs.x + obs.width / 2 - 24, obs.y + 12, 48, 14, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = '800 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(obs.label, obs.x + obs.width / 2, obs.y + 19.5);
  }
}

export function drawSpillwayTireStack(
  ctx: CanvasRenderingContext2D,
  obs: Extract<Obstacle, { kind: 'tire_stack' }>
) {
  ctx.fillStyle = '#243B53';
  ctx.fillRect(obs.x - 6, obs.y - 5, obs.width + 12, 5);
  ctx.strokeStyle = '#67E8F9';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(obs.x - 6, obs.y - 5, obs.width + 12, 5);

  const stackCount = 3;
  const tireH = obs.height / stackCount;
  for (let i = 0; i < stackCount; i++) {
    const ty = obs.y - (i + 1) * tireH;
    ctx.fillStyle = i % 2 === 0 ? '#102131' : '#1A3147';
    ctx.strokeStyle = '#061220';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(obs.x + i * 3, ty, obs.width - i * 6, tireH, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = i === stackCount - 1 ? '#FACC15' : '#38BDF8';
    ctx.fillRect(obs.x + 12 + i * 3, ty + 5, obs.width - 24 - i * 6, 3);
  }
}

export function drawSpillwayHazard(
  ctx: CanvasRenderingContext2D,
  obs: Extract<Obstacle, { kind: 'scrap_hazard' }>
) {
  // Blueprint caution drain pit + glowing hazard spikes (zero shadowBlur!)
  ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
  ctx.fillRect(obs.x - 2, obs.y - 22, obs.width + 4, 24);

  // Dark recessed storm-grate pit base
  ctx.fillStyle = '#061220';
  ctx.fillRect(obs.x, obs.y - 6, obs.width, 10);
  ctx.strokeStyle = '#F87171';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(obs.x, obs.y - 6, obs.width, 10);

  // Caution stripe curb bar
  ctx.save();
  ctx.beginPath();
  ctx.rect(obs.x + 1, obs.y - 5, obs.width - 2, 8);
  ctx.clip();
  ctx.fillStyle = '#F97316';
  for (let sx = obs.x - 8; sx < obs.x + obs.width + 12; sx += 16) {
    ctx.beginPath();
    ctx.moveTo(sx, obs.y + 4);
    ctx.lineTo(sx + 6, obs.y - 6);
    ctx.lineTo(sx + 12, obs.y - 6);
    ctx.lineTo(sx + 6, obs.y + 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Sharp steel spillway rebar spikes
  ctx.fillStyle = '#EF4444';
  ctx.strokeStyle = '#061220';
  ctx.lineWidth = 1.8;
  for (let sxPos = obs.x + 8; sxPos < obs.x + obs.width - 10; sxPos += 18) {
    ctx.beginPath();
    ctx.moveTo(sxPos, obs.y - 2);
    ctx.lineTo(sxPos + 7, obs.y - 19);
    ctx.lineTo(sxPos + 14, obs.y - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bright edge highlight
    ctx.fillStyle = '#FCA5A5';
    ctx.fillRect(sxPos + 6, obs.y - 16, 1.8, 9);
    ctx.fillStyle = '#EF4444';
  }
}

interface CourseSpillwayTheme {
  skyTop: string;
  skyMid: string;
  skyLow: string;
  skyBottom: string;
  glowCore: string;
  glowMid: string;
  gridMinor: string;
  gridMajor: string;
  line: string;
  lineSoft: string;
  coping: string;
  lampCore: string;
  lampMid: string;
  floorTop: string;
  floorMid: string;
  floorBottom: string;
}

const COURSE_SPILLWAY_THEMES: CourseSpillwayTheme[] = [
  // Level 1: Classic Blueprint Spillway (Showdown Cyan)
  {
    skyTop: '#071525',
    skyMid: '#0E243C',
    skyLow: '#173752',
    skyBottom: '#0F2538',
    glowCore: 'rgba(56, 189, 248, 0.22)',
    glowMid: 'rgba(20, 184, 166, 0.08)',
    gridMinor: 'rgba(103, 232, 249, 0.055)',
    gridMajor: 'rgba(103, 232, 249, 0.12)',
    line: 'rgba(103, 232, 249, 0.36)',
    lineSoft: 'rgba(125, 211, 252, 0.18)',
    coping: '#38BDF8',
    lampCore: 'rgba(186, 230, 253, 0.45)',
    lampMid: 'rgba(56, 189, 248, 0.14)',
    floorTop: '#1B3146',
    floorMid: '#132436',
    floorBottom: '#091522',
  },
  // Level 2: Deep Teal Flood Channel
  {
    skyTop: '#05171F',
    skyMid: '#0B2A36',
    skyLow: '#124150',
    skyBottom: '#0B2732',
    glowCore: 'rgba(45, 212, 191, 0.22)',
    glowMid: 'rgba(14, 165, 233, 0.08)',
    gridMinor: 'rgba(94, 234, 212, 0.055)',
    gridMajor: 'rgba(94, 234, 212, 0.12)',
    line: 'rgba(94, 234, 212, 0.36)',
    lineSoft: 'rgba(94, 234, 212, 0.17)',
    coping: '#2DD4BF',
    lampCore: 'rgba(153, 246, 228, 0.44)',
    lampMid: 'rgba(45, 212, 191, 0.14)',
    floorTop: '#163540',
    floorMid: '#0F2630',
    floorBottom: '#08171E',
  },
  // Level 3: Steel Indigo Culvert Yard
  {
    skyTop: '#091224',
    skyMid: '#13223D',
    skyLow: '#1D3354',
    skyBottom: '#111F36',
    glowCore: 'rgba(96, 165, 250, 0.22)',
    glowMid: 'rgba(56, 189, 248, 0.08)',
    gridMinor: 'rgba(147, 197, 253, 0.055)',
    gridMajor: 'rgba(147, 197, 253, 0.12)',
    line: 'rgba(147, 197, 253, 0.36)',
    lineSoft: 'rgba(147, 197, 253, 0.18)',
    coping: '#60A5FA',
    lampCore: 'rgba(219, 234, 254, 0.42)',
    lampMid: 'rgba(96, 165, 250, 0.14)',
    floorTop: '#1D2F4A',
    floorMid: '#142238',
    floorBottom: '#0A1324',
  },
  // Level 4: Midnight Hydro Electric
  {
    skyTop: '#05101F',
    skyMid: '#0C203A',
    skyLow: '#11334C',
    skyBottom: '#0A1F33',
    glowCore: 'rgba(34, 211, 238, 0.24)',
    glowMid: 'rgba(132, 204, 22, 0.07)',
    gridMinor: 'rgba(103, 232, 249, 0.06)',
    gridMajor: 'rgba(103, 232, 249, 0.13)',
    line: 'rgba(34, 211, 238, 0.38)',
    lineSoft: 'rgba(103, 232, 249, 0.18)',
    coping: '#22D3EE',
    lampCore: 'rgba(165, 243, 252, 0.46)',
    lampMid: 'rgba(34, 211, 238, 0.15)',
    floorTop: '#153147',
    floorMid: '#0E2336',
    floorBottom: '#071422',
  },
];

interface CourseSpillwayCache {
  themeIdx: number;
  virtualW: number;
  virtualH: number;
  groundY: number;
  skyCanvas: HTMLCanvasElement;
  gridCanvas: HTMLCanvasElement;
  farBridgeTile: HTMLCanvasElement;
  lampGlowSprite: HTMLCanvasElement;
  midCulvertTile: HTMLCanvasElement;
  floorTile: HTMLCanvasElement;
}

const courseCacheMap = new Map<number, CourseSpillwayCache>();

function getOrBuildCourseCache(
  levelNumber: number,
  virtualW: number,
  virtualH: number,
  groundY: number
): CourseSpillwayCache | null {
  const themeIdx = (Math.max(1, levelNumber) - 1) % COURSE_SPILLWAY_THEMES.length;
  const existing = courseCacheMap.get(themeIdx);
  if (
    existing &&
    existing.virtualW === virtualW &&
    existing.virtualH === virtualH &&
    existing.groundY === groundY
  ) {
    return existing;
  }

  const theme = COURSE_SPILLWAY_THEMES[themeIdx];
  const skyPair = makeOffscreen(virtualW, virtualH);
  const gridPair = makeOffscreen(virtualW + 160, groundY);
  const farPair = makeOffscreen(960, groundY + 10);
  const lampPair = makeOffscreen(190, 190);
  const midPair = makeOffscreen(1280, 212);
  const floorH = virtualH - groundY + 40;
  const floorPair = makeOffscreen(960, floorH);

  if (!skyPair || !gridPair || !farPair || !lampPair || !midPair || !floorPair) {
    return null;
  }

  // 1. Sky + Horizon Glow + Elevation Scale Ticks
  {
    const [, sctx] = skyPair;
    const skyGrad = sctx.createLinearGradient(0, 0, 0, virtualH);
    skyGrad.addColorStop(0, theme.skyTop);
    skyGrad.addColorStop(0.42, theme.skyMid);
    skyGrad.addColorStop(0.76, theme.skyLow);
    skyGrad.addColorStop(1, theme.skyBottom);
    sctx.fillStyle = skyGrad;
    sctx.fillRect(0, 0, virtualW, virtualH);

    const horizonGlow = sctx.createRadialGradient(
      virtualW * 0.56,
      groundY - 125,
      30,
      virtualW * 0.56,
      groundY - 90,
      virtualW * 0.65
    );
    horizonGlow.addColorStop(0, theme.glowCore);
    horizonGlow.addColorStop(0.55, theme.glowMid);
    horizonGlow.addColorStop(1, 'rgba(7, 21, 37, 0)');
    sctx.fillStyle = horizonGlow;
    sctx.fillRect(0, 0, virtualW, virtualH);

    sctx.strokeStyle = theme.lineSoft;
    sctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
    sctx.font = '600 9px "JetBrains Mono", monospace';
    sctx.textBaseline = 'middle';
    const marks = [
      { label: '25ft', y: groundY - 250 },
      { label: '20ft', y: groundY - 200 },
      { label: '10ft', y: groundY - 100 },
      { label: '5ft', y: groundY - 50 },
    ];
    for (const m of marks) {
      sctx.beginPath();
      sctx.moveTo(8, m.y);
      sctx.lineTo(22, m.y);
      sctx.moveTo(virtualW - 22, m.y);
      sctx.lineTo(virtualW - 8, m.y);
      sctx.stroke();
      sctx.textAlign = 'left';
      sctx.fillText(m.label, 26, m.y);
      sctx.textAlign = 'right';
      sctx.fillText(m.label, virtualW - 26, m.y);
    }
  }

  // 2. Seamless Blueprint Coordinate Grid
  {
    const [gc, gctx] = gridPair;
    gctx.strokeStyle = theme.gridMinor;
    gctx.lineWidth = 1;
    gctx.beginPath();
    for (let gx = 0; gx <= gc.width; gx += 40) {
      gctx.moveTo(gx, 0);
      gctx.lineTo(gx, groundY);
    }
    for (let gy = 0; gy < groundY; gy += 40) {
      gctx.moveTo(0, gy);
      gctx.lineTo(gc.width, gy);
    }
    gctx.stroke();

    gctx.strokeStyle = theme.gridMajor;
    gctx.lineWidth = 1;
    gctx.beginPath();
    for (let gx = 0; gx <= gc.width; gx += 160) {
      gctx.moveTo(gx, 0);
      gctx.lineTo(gx, groundY);
    }
    for (let gy = 0; gy < groundY; gy += 160) {
      gctx.moveTo(0, gy);
      gctx.lineTo(gc.width, gy);
    }
    gctx.stroke();
  }

  // 3. Seamless Far Highway Overpass & Tall Concrete Piers (N7/N8)
  {
    const [fc, fctx] = farPair;
    const deckY = 122;
    const piers = [160, 480, 800];
    for (const x of piers) {
      const pierGrad = fctx.createLinearGradient(x - 22, deckY, x + 22, deckY);
      pierGrad.addColorStop(0, 'rgba(28, 55, 82, 0.78)');
      pierGrad.addColorStop(0.5, 'rgba(48, 86, 120, 0.78)');
      pierGrad.addColorStop(1, 'rgba(16, 36, 56, 0.88)');
      fctx.fillStyle = pierGrad;
      fctx.fillRect(x - 16, deckY + 22, 32, groundY - (deckY + 22));

      fctx.beginPath();
      fctx.moveTo(x - 42, deckY + 12);
      fctx.lineTo(x + 42, deckY + 12);
      fctx.lineTo(x + 28, deckY + 34);
      fctx.lineTo(x - 28, deckY + 34);
      fctx.closePath();
      fctx.fill();

      fctx.strokeStyle = theme.line;
      fctx.lineWidth = 1.3;
      fctx.strokeRect(x - 16, deckY + 22, 32, groundY - (deckY + 22));
      fctx.stroke();

      fctx.strokeStyle = theme.lineSoft;
      fctx.beginPath();
      fctx.moveTo(x, deckY + 34);
      fctx.lineTo(x, groundY);
      fctx.stroke();
    }

    fctx.fillStyle = 'rgba(20, 44, 68, 0.92)';
    fctx.fillRect(0, deckY, fc.width, 18);
    fctx.fillStyle = theme.line;
    fctx.fillRect(0, deckY, fc.width, 2);
    fctx.fillRect(0, deckY + 18, fc.width, 2);

    fctx.strokeStyle = theme.lineSoft;
    fctx.lineWidth = 1;
    fctx.beginPath();
    for (let rx = 0; rx < fc.width; rx += 48) {
      fctx.moveTo(rx, deckY - 12);
      fctx.lineTo(rx, deckY);
    }
    fctx.moveTo(0, deckY - 12);
    fctx.lineTo(fc.width, deckY - 12);
    fctx.stroke();

    // Seamless lamp posts (320px spacing divides 960px evenly!)
    for (let lx = 160; lx < fc.width; lx += 320) {
      fctx.strokeStyle = 'rgba(148, 215, 245, 0.38)';
      fctx.lineWidth = 2;
      fctx.beginPath();
      fctx.moveTo(lx, deckY - 38);
      fctx.lineTo(lx, deckY - 12);
      fctx.stroke();
    }
  }

  // 4. Lamp Glow Sprite
  {
    const [, lctx] = lampPair;
    const cone = lctx.createRadialGradient(95, 95, 2, 95, 95, 95);
    cone.addColorStop(0, theme.lampCore);
    cone.addColorStop(0.5, theme.lampMid);
    cone.addColorStop(1, 'rgba(56, 189, 248, 0)');
    lctx.fillStyle = cone;
    lctx.beginPath();
    lctx.arc(95, 95, 95, 0, Math.PI * 2);
    lctx.fill();
  }

  // 5. Seamless Mid Layer: Box-Culvert Tunnel Portals + Angled 18.5° Spillway Buttresses
  {
    const [mc, mctx] = midPair;
    const baseY = mc.height;

    // Angled concrete spillway embankment wing walls flanking the tunnel
    const slopeGrad = mctx.createLinearGradient(0, baseY - 172, 0, baseY);
    slopeGrad.addColorStop(0, 'rgba(46, 80, 112, 0.56)');
    slopeGrad.addColorStop(1, 'rgba(15, 34, 52, 0.82)');
    mctx.fillStyle = slopeGrad;

    // Left angled wing wall rising toward left edge
    mctx.beginPath();
    mctx.moveTo(0, baseY - 168);
    mctx.lineTo(290, baseY - 168);
    mctx.lineTo(520, baseY);
    mctx.lineTo(0, baseY);
    mctx.closePath();
    mctx.fill();

    // Right angled wing wall rising toward right edge (seamless match at x = 0 / 1280!)
    mctx.beginPath();
    mctx.moveTo(760, baseY);
    mctx.lineTo(990, baseY - 168);
    mctx.lineTo(1280, baseY - 168);
    mctx.lineTo(1280, baseY);
    mctx.closePath();
    mctx.fill();

    // Mesh lines on wing walls
    mctx.strokeStyle = theme.lineSoft;
    mctx.lineWidth = 1;
    mctx.beginPath();
    for (let gy = baseY - 140; gy < baseY; gy += 28) {
      mctx.moveTo(0, gy);
      mctx.lineTo(480, gy);
      mctx.moveTo(800, gy);
      mctx.lineTo(1280, gy);
    }
    for (let sx = 60; sx < 290; sx += 58) {
      mctx.moveTo(sx, baseY - 168);
      mctx.lineTo(sx - 45, baseY);
    }
    for (let sx = 990; sx < 1260; sx += 58) {
      mctx.moveTo(sx, baseY - 168);
      mctx.lineTo(sx + 45, baseY);
    }
    mctx.stroke();

    // Crisp cyan top crest lines
    mctx.strokeStyle = theme.line;
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.moveTo(0, baseY - 168);
    mctx.lineTo(290, baseY - 168);
    mctx.lineTo(520, baseY);
    mctx.moveTo(760, baseY);
    mctx.lineTo(990, baseY - 168);
    mctx.lineTo(1280, baseY - 168);
    mctx.stroke();

    // Center 3-bay box-culvert tunnel portal (x: 340..940)
    const tx = 340;
    const tw = 600;
    const th = 162;
    const ty = baseY - th;
    const headGrad = mctx.createLinearGradient(0, ty, 0, baseY);
    headGrad.addColorStop(0, 'rgba(38, 70, 99, 0.9)');
    headGrad.addColorStop(1, 'rgba(18, 36, 56, 0.96)');
    mctx.fillStyle = headGrad;
    mctx.fillRect(tx, ty, tw, th);
    mctx.strokeStyle = theme.line;
    mctx.lineWidth = 2;
    mctx.strokeRect(tx, ty, tw, th);

    mctx.strokeStyle = theme.lineSoft;
    mctx.lineWidth = 1.2;
    mctx.beginPath();
    mctx.moveTo(tx, ty + 30);
    mctx.lineTo(tx + tw, ty + 30);
    mctx.stroke();

    const bays = 3;
    const padX = 28;
    const gap = 24;
    const bayW = (tw - padX * 2 - gap * (bays - 1)) / bays;
    const bayTop = ty + 44;
    const bayH = th - 44;
    for (let i = 0; i < bays; i++) {
      const bx = tx + padX + i * (bayW + gap);
      const voidGrad = mctx.createLinearGradient(bx, bayTop, bx, bayTop + bayH);
      voidGrad.addColorStop(0, '#040C17');
      voidGrad.addColorStop(0.76, '#071728');
      voidGrad.addColorStop(1, '#0F3047');
      mctx.fillStyle = voidGrad;
      mctx.fillRect(bx, bayTop, bayW, bayH);

      mctx.strokeStyle = theme.lineSoft;
      mctx.lineWidth = 1;
      const vx = bx + bayW * 0.5;
      const vy = bayTop + bayH * 0.48;
      mctx.beginPath();
      mctx.moveTo(bx, bayTop);
      mctx.lineTo(vx - 16, vy - 12);
      mctx.moveTo(bx + bayW, bayTop);
      mctx.lineTo(vx + 16, vy - 12);
      mctx.moveTo(bx, bayTop + bayH);
      mctx.lineTo(vx - 16, vy + 16);
      mctx.moveTo(bx + bayW, bayTop + bayH);
      mctx.lineTo(vx + 16, vy + 16);
      mctx.stroke();

      mctx.strokeStyle = theme.line;
      mctx.lineWidth = 1.5;
      mctx.strokeRect(bx, bayTop, bayW, bayH);
    }

    // Soft atmospheric bottom mist
    const mist = mctx.createLinearGradient(0, baseY - 46, 0, baseY);
    mist.addColorStop(0, 'rgba(56, 189, 248, 0)');
    mist.addColorStop(1, theme.glowMid);
    mctx.fillStyle = mist;
    mctx.fillRect(0, baseY - 46, mc.width, 46);
  }

  // 6. Seamless Concrete Basin Floor Tile + Riprap Stones + Storm-Drain Grate
  {
    const [flc, flctx] = floorPair;
    const floorGrad = flctx.createLinearGradient(0, 0, 0, floorH);
    floorGrad.addColorStop(0, theme.floorTop);
    floorGrad.addColorStop(0.2, theme.floorMid);
    floorGrad.addColorStop(1, theme.floorBottom);
    flctx.fillStyle = floorGrad;
    flctx.fillRect(0, 0, flc.width, floorH);

    // Bright cyan coping rim along GROUND_Y
    flctx.fillStyle = theme.coping;
    flctx.fillRect(0, 0, flc.width, 3);
    flctx.fillStyle = '#0B1D2E';
    flctx.fillRect(0, 3, flc.width, 7);

    // Seamless vertical expansion joints (120px divides 960px evenly!)
    flctx.strokeStyle = theme.lineSoft;
    flctx.lineWidth = 1.3;
    flctx.beginPath();
    for (let gx = 0; gx < flc.width; gx += 120) {
      flctx.moveTo(gx, 10);
      flctx.lineTo(gx - 28, floorH);
    }
    for (const hy of [30, 68, 112]) {
      flctx.moveTo(0, hy);
      flctx.lineTo(flc.width, hy);
    }
    flctx.stroke();

    // Subtle pre-baked riprap pocket (0 per-frame cost!)
    drawPolygonRiprap(flctx, 28, 224, 34, floorH - 12);

    // Steel storm-drain grate strip
    flctx.fillStyle = 'rgba(6, 18, 30, 0.72)';
    flctx.fillRect(420, 14, 340, 10);
    flctx.strokeStyle = theme.line;
    flctx.lineWidth = 1;
    flctx.strokeRect(420, 14, 340, 10);
    flctx.beginPath();
    for (let dx = 436; dx < 756; dx += 16) {
      flctx.moveTo(dx, 14);
      flctx.lineTo(dx, 24);
    }
    flctx.stroke();
  }

  const built: CourseSpillwayCache = {
    themeIdx,
    virtualW,
    virtualH,
    groundY,
    skyCanvas: skyPair[0],
    gridCanvas: gridPair[0],
    farBridgeTile: farPair[0],
    lampGlowSprite: lampPair[0],
    midCulvertTile: midPair[0],
    floorTile: floorPair[0],
  };
  courseCacheMap.set(themeIdx, built);
  return built;
}

export function drawCourseSpillwayBackdrop(
  ctx: CanvasRenderingContext2D,
  levelNumber: number,
  virtualW: number,
  virtualH: number,
  groundY: number,
  cameraX: number,
  timeElapsed: number
) {
  const cache = getOrBuildCourseCache(levelNumber, virtualW, virtualH, groundY);
  if (!cache) return;

  // 1. Sky + horizon glow + elevation scale ticks
  ctx.drawImage(cache.skyCanvas, 0, 0);

  // 2. Seamless parallax blueprint grid
  const gridShift = ((cameraX * 0.1) % 160 + 160) % 160;
  ctx.drawImage(cache.gridCanvas, -gridShift, 0);

  // 3. Seamless far highway bridge & concrete piers (N7/N8)
  const farW = cache.farBridgeTile.width;
  const farOffset = ((cameraX * 0.18) % farW + farW) % farW;
  for (let fx = -farOffset; fx < virtualW; fx += farW) {
    ctx.drawImage(cache.farBridgeTile, fx, 0);
    // Animated streetlamp radial glow sprites (320px spacing)
    for (let lx = 160; lx < farW; lx += 320) {
      const sx = fx + lx;
      if (sx < -95 || sx > virtualW + 95) continue;
      ctx.globalAlpha = 0.68 + Math.sin(timeElapsed * 1.4 + sx * 0.02) * 0.14;
      ctx.drawImage(cache.lampGlowSprite, sx - 95, 122 - 129);
    }
  }
  ctx.globalAlpha = 1;

  // 4. Seamless mid box-culvert tunnel portals + 18.5° spillway wing walls
  const midW = cache.midCulvertTile.width;
  const midOffset = ((cameraX * 0.42) % midW + midW) % midW;
  const midY = groundY - cache.midCulvertTile.height;
  const shimmer = 0.07 + Math.sin(timeElapsed * 1.8) * 0.03;
  for (let mx = -midOffset; mx < virtualW; mx += midW) {
    ctx.drawImage(cache.midCulvertTile, mx, midY);
    // Subtle culvert water shimmer at tunnel exits
    ctx.fillStyle = `rgba(103, 232, 249, ${shimmer.toFixed(3)})`;
    const bayW = (600 - 56 - 48) / 3;
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(mx + 340 + 28 + i * (bayW + 24) + 2, groundY - 12, bayW - 4, 12);
    }
  }
}

export function drawCourseSpillwayFloor(
  ctx: CanvasRenderingContext2D,
  levelNumber: number,
  worldSpan: number,
  cameraX: number,
  virtualW: number,
  groundY: number,
  virtualH: number
) {
  const cache = getOrBuildCourseCache(levelNumber, virtualW, virtualH, groundY);
  if (!cache) return;
  const tileW = cache.floorTile.width;
  const startX = Math.floor((cameraX - 160) / tileW) * tileW;
  const endX = Math.min(worldSpan + tileW, cameraX + virtualW + 160);
  for (let x = startX; x < endX; x += tileW) {
    ctx.drawImage(cache.floorTile, x, groundY);
  }
}

