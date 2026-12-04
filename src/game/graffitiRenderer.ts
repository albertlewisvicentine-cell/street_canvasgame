import { GraffitiStyleId } from './types';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(249,115,22,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function drawGraffitiGlyph(
  ctx: CanvasRenderingContext2D,
  char: string,
  style: GraffitiStyleId,
  color: string,
  x: number,
  y: number,
  size: number,
  rotationDeg = 0
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (style === 'tag') {
    // Handstyle street marker with raw tilt and paint drips
    ctx.font = `italic 800 ${size}px "Bricolage Grotesque", sans-serif`;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0B0D10';
    ctx.lineWidth = Math.max(3, size * 0.11);
    ctx.strokeText(char, 2, 2);

    ctx.fillStyle = color;
    ctx.fillText(char, 0, 0);

    // Paint drip
    ctx.fillStyle = hexToRgba(color, 0.85);
    ctx.beginPath();
    ctx.roundRect(-size * 0.08, size * 0.28, size * 0.09, size * 0.26, 4);
    ctx.fill();
  } else if (style === 'block') {
    // Industrial extruded 3D block letters
    ctx.font = `800 ${size}px "Bricolage Grotesque", sans-serif`;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 2;

    // 3D extrusion layers
    const depth = Math.max(4, Math.round(size * 0.12));
    for (let i = depth; i >= 1; i--) {
      ctx.fillStyle = i === depth ? '#090B0E' : '#1E242E';
      ctx.strokeStyle = '#090B0E';
      ctx.lineWidth = Math.max(4, size * 0.12);
      ctx.strokeText(char, i, i);
      ctx.fillText(char, i, i);
    }

    // Thick outline + industrial gradient fill
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(5, size * 0.14);
    ctx.strokeText(char, 0, 0);

    const grad = ctx.createLinearGradient(0, -size * 0.45, 0, size * 0.45);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.25, color);
    grad.addColorStop(1, '#18181B');
    ctx.fillStyle = grad;
    ctx.fillText(char, 0, 0);

    // Stencil inner highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = Math.max(1.5, size * 0.03);
    ctx.strokeText(char, -1, -1);
  } else if (style === 'bubble') {
    // Puffy 90s Bubble Throw-Up (designed for Capital letters)
    ctx.font = `800 ${size * 1.06}px "Bricolage Grotesque", sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Chunky drop shadow
    ctx.fillStyle = '#090B0E';
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(9, size * 0.28);
    ctx.strokeText(char, size * 0.07, size * 0.08);
    ctx.fillText(char, size * 0.07, size * 0.08);

    // Outer thick bubble ink border
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = Math.max(8, size * 0.25);
    ctx.strokeText(char, 0, 0);

    // Inner bright color puff
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(5, size * 0.14);
    ctx.strokeText(char, 0, 0);

    const puffGrad = ctx.createRadialGradient(-size * 0.15, -size * 0.2, size * 0.05, 0, 0, size * 0.65);
    puffGrad.addColorStop(0, '#FFFFFF');
    puffGrad.addColorStop(0.35, color);
    puffGrad.addColorStop(1, hexToRgba(color, 0.85));
    ctx.fillStyle = puffGrad;
    ctx.fillText(char, 0, 0);

    // Glossy bubble shine streaks
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(-size * 0.18, -size * 0.22, size * 0.1, size * 0.045, -0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'wildstyle') {
    // Razor-sharp interlocking Wild Style (Lowercase showcase!)
    ctx.font = `italic 800 ${size * 1.08}px "Bricolage Grotesque", sans-serif`;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 3;

    // Jagged wildstyle flare arrows shooting out behind letter
    ctx.save();
    ctx.fillStyle = '#090B0E';
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, size * 0.05);

    // Top-right arrow flare
    ctx.beginPath();
    ctx.moveTo(size * 0.1, -size * 0.15);
    ctx.lineTo(size * 0.56, -size * 0.52);
    ctx.lineTo(size * 0.42, -size * 0.58);
    ctx.lineTo(size * 0.64, -size * 0.62);
    ctx.lineTo(size * 0.56, -size * 0.36);
    ctx.lineTo(size * 0.48, -size * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bottom-left arrow flare
    ctx.beginPath();
    ctx.moveTo(-size * 0.1, size * 0.18);
    ctx.lineTo(-size * 0.55, size * 0.48);
    ctx.lineTo(-size * 0.41, size * 0.54);
    ctx.lineTo(-size * 0.63, size * 0.58);
    ctx.lineTo(-size * 0.54, size * 0.33);
    ctx.lineTo(-size * 0.47, size * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Heavy skewed 3D outline
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(7, size * 0.22);
    ctx.strokeText(char, size * 0.06, size * 0.06);

    // Electric contrast halo
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = Math.max(4, size * 0.11);
    ctx.strokeText(char, 0, 0);

    // Dual-tone wildstyle fill
    const wildGrad = ctx.createLinearGradient(-size * 0.35, -size * 0.4, size * 0.35, size * 0.4);
    wildGrad.addColorStop(0, '#FFFFFF');
    wildGrad.addColorStop(0.32, color);
    wildGrad.addColorStop(0.68, '#14B8A6');
    wildGrad.addColorStop(1, '#F97316');
    ctx.fillStyle = wildGrad;
    ctx.fillText(char, 0, 0);

    // Crisp inner slash highlight + spray drips
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(1.5, size * 0.035);
    ctx.beginPath();
    ctx.moveTo(-size * 0.25, size * 0.05);
    ctx.lineTo(size * 0.28, -size * 0.12);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(size * 0.12, size * 0.26, size * 0.07, size * 0.28, 3);
    ctx.roundRect(-size * 0.18, size * 0.3, size * 0.055, size * 0.2, 3);
    ctx.fill();
  }

  ctx.restore();
}
