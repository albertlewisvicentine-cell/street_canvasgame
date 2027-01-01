import * as THREE from 'three';

function applyTextureSharpness(
  tex: THREE.CanvasTexture,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createConcreteTrackTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#CFD4DA';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle poured concrete aggregate speckle
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 0.7 + Math.random() * 1.8;
    ctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(25,35,50,0.14)';
    ctx.fillRect(x, y, r, r);
  }

  // Painted bank apex / outer carving lane stripes
  ctx.fillStyle = 'rgba(249, 115, 22, 0.78)';
  ctx.fillRect(26, 0, 12, 512);
  ctx.fillRect(474, 0, 12, 512);

  // Teal mid-bank flow guide lines
  ctx.fillStyle = 'rgba(20, 184, 166, 0.52)';
  ctx.fillRect(108, 0, 7, 512);
  ctx.fillRect(397, 0, 7, 512);

  // Dashed center racing stripe
  ctx.fillStyle = 'rgba(250, 204, 21, 0.8)';
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(250, y, 12, 54);
  }

  // Horizontal concrete slab expansion seams
  ctx.strokeStyle = 'rgba(20, 28, 38, 0.42)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(512, 128);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.moveTo(0, 384);
  ctx.lineTo(512, 384);
  ctx.stroke();

  // Subtle skate urethane scuff streaks along center
  ctx.strokeStyle = 'rgba(25, 32, 42, 0.08)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 36; i++) {
    const sx = 120 + Math.random() * 272;
    ctx.beginPath();
    ctx.moveTo(sx, Math.random() * 512);
    ctx.lineTo(sx + (Math.random() - 0.5) * 28, Math.random() * 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  return applyTextureSharpness(tex, anisotropy, 1, 1);
}

export function createSpeedPadTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#07222B';
  ctx.fillRect(0, 0, 256, 512);

  // Side rails
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(0, 0, 16, 512);
  ctx.fillRect(240, 0, 16, 512);

  // Glowing forward chevrons
  for (let i = 0; i < 4; i++) {
    const cy = 64 + i * 124;
    ctx.strokeStyle = i % 2 === 0 ? '#14B8A6' : '#FACC15';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(46, cy + 44);
    ctx.lineTo(128, cy - 26);
    ctx.lineTo(210, cy + 44);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  return applyTextureSharpness(tex, anisotropy, 1, 1);
}

export function createRampTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#2A2F3A';
  ctx.fillRect(0, 0, 256, 256);

  // Hazard orange/gold stripes at top launch lip
  ctx.fillStyle = '#F97316';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#181C24';
  for (let x = -256; x < 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x + 128, 256);
    ctx.lineTo(x + 96, 256);
    ctx.closePath();
    ctx.fill();
  }

  // Top gold launch edge highlight
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(0, 0, 256, 24);

  const tex = new THREE.CanvasTexture(c);
  return applyTextureSharpness(tex, anisotropy, 1, 1);
}

export function createFinishStripTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const size = 32;
  for (let y = 0; y < 128; y += size) {
    for (let x = 0; x < 512; x += size) {
      ctx.fillStyle = ((x / size + y / size) % 2 === 0) ? '#F8FAFC' : '#0B0E14';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  return applyTextureSharpness(tex, anisotropy, 1, 1);
}

export function createFinishLetterTexture(letter: string, anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  // Subtle dark medallion disc backing so the letter reads sharply from hundreds of meters away
  const rad = ctx.createRadialGradient(256, 256, 40, 256, 256, 236);
  rad.addColorStop(0, 'rgba(12, 22, 36, 0.92)');
  rad.addColorStop(0.76, 'rgba(15, 23, 42, 0.85)');
  rad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
  ctx.fillStyle = rad;
  ctx.beginPath();
  ctx.arc(256, 256, 236, 0, Math.PI * 2);
  ctx.fill();

  // Outer gold ring
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(256, 256, 212, 0, Math.PI * 2);
  ctx.stroke();

  // Inner cyan ring
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(256, 256, 184, 0, Math.PI * 2);
  ctx.stroke();

  // Bold target S.K.A.T.E. letter
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 285px "Bricolage Grotesque", sans-serif';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#090B0E';
  ctx.lineWidth = 34;
  ctx.strokeText(letter, 256, 272);

  const grad = ctx.createLinearGradient(0, 110, 0, 400);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.32, '#FACC15');
  grad.addColorStop(1, '#F97316');
  ctx.fillStyle = grad;
  ctx.fillText(letter, 256, 272);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createFinishBannerTexture(letter: string, anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#091526';
  ctx.fillRect(0, 0, 1024, 192);
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 1008, 176);

  ctx.fillStyle = '#FACC15';
  ctx.font = '800 84px "Bricolage Grotesque", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`FINISH  ·  WIN '${letter}'`, 512, 98);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}
