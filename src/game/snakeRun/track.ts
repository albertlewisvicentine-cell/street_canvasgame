import * as THREE from 'three';
import {
  SNAKE_ZONES,
  SnakeRail,
  SnakeRamp,
  SnakeSpeedPad,
  SnakeZoneId,
  SnakeZoneMeta,
} from './types';

// Calibrated for a thrilling ~3-minute (180s) marathon race at ~45 m/s avg pace
export const TOTAL_TRACK_LEN = 8100;
export const FINISH_S = 7980;
export const STATION_SPACING = 30;
export const STATION_COUNT = Math.floor(TOTAL_TRACK_LEN / STATION_SPACING) + 1;
export const CROSS_SEGS = 14; // U-channel cross-section quads per station

export interface TrackStation {
  s: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  halfWidth: number;
  wallRise: number;
  superelev: number; // subtle turn banking in radians
  slope: number; // dy/ds
}

export interface TrackSample {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  halfWidth: number;
  wallRise: number;
  superelev: number;
  slope: number;
}

export interface SnakeTrackData {
  stations: TrackStation[];
  ramps: SnakeRamp[];
  rails: SnakeRail[];
  speedPads: SnakeSpeedPad[];
  totalLength: number;
  finishS: number;
  sampleAt: (s: number, out: TrackSample) => TrackSample;
  surfacePoint: (
    sample: TrackSample,
    u: number,
    heightAboveDeck: number,
    outPos: THREE.Vector3,
    outNormal?: THREE.Vector3
  ) => void;
  getZoneAt: (s: number) => SnakeZoneMeta;
  getZoneIdAt: (s: number) => SnakeZoneId;
}

const _tmpV = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

function makeSeededRand(seed: number): () => number {
  let h = seed >>> 0;
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getZoneForFraction(pct: number): SnakeZoneMeta {
  const clamped = Math.max(0, Math.min(1, pct));
  for (const z of SNAKE_ZONES) {
    if (clamped >= z.startPct && clamped <= z.endPct) return z;
  }
  return SNAKE_ZONES[SNAKE_ZONES.length - 1];
}

// Curved U-channel cross-section height profile for u in [-1, 1]
export function bowlHeightLocal(u: number, wallRise: number): number {
  const a = Math.min(1.08, Math.abs(u));
  return wallRise * (a * a * 0.8 + Math.pow(a, 3.6) * 0.2);
}

// Derivative dy/du for surface normal and carving gravity physics
export function bowlSlopeDu(u: number, wallRise: number): number {
  const sign = u < 0 ? -1 : 1;
  const a = Math.min(1.08, Math.abs(u));
  return sign * wallRise * (1.6 * a + 0.72 * Math.pow(a, 2.6));
}

export function buildSnakeRunTrack(seed = 2026): SnakeTrackData {
  const rand = makeSeededRand(seed);
  const rawPositions: THREE.Vector3[] = [];
  const halfWidths: number[] = [];
  const wallRises: number[] = [];

  // Integrate smoothly curving canyon-to-spillway centerline
  let x = 0;
  let y = 540;
  let z = 0;
  let heading = 0; // radians; moving toward -Z initially

  for (let i = 0; i < STATION_COUNT; i++) {
    const s = i * STATION_SPACING;
    const t = s / TOTAL_TRACK_LEN;

    // Gentle launch straight, sweeping canyon bowls, tighter viaduct S-banks, spillway finish straight
    let curvature = 0;
    if (t > 0.015 && t < 0.96) {
      const canyonMix = Math.max(0, 1 - t * 2.4);
      const viaductMix = Math.exp(-Math.pow((t - 0.52) / 0.22, 2));
      const spillwayMix = Math.max(0, (t - 0.65) / 0.35);

      const wave1 = Math.sin(s * 0.0044) * 0.0052 * (0.7 + canyonMix * 0.65);
      const wave2 = Math.sin(s * 0.0096 + 1.1) * 0.0044 * (0.45 + viaductMix * 0.95);
      const wave3 = Math.cos(s * 0.0023 + 0.4) * 0.0026 * (1 - spillwayMix * 0.55);
      const finishFade = t > 0.9 ? Math.max(0, 1 - (t - 0.9) / 0.06) : 1;
      curvature = (wave1 + wave2 + wave3) * finishFade;
    }

    heading += curvature * STATION_SPACING;
    // Clamp heading so the canyon flows reliably downhill without looping back on itself
    heading = Math.max(-0.92, Math.min(0.92, heading));

    // Downhill grade profile: steep start drop, rolling canyon, viaduct flow, dramatic 20 ft spillway drop
    let grade = -0.064;
    if (t < 0.032) {
      grade = -0.15; // steep launch drop-in chute
    } else if (t > 0.91 && t < 0.955) {
      grade = -0.145; // signature flood-channel spillway drop before finish basin
    } else if (t >= 0.955) {
      grade = -0.01; // flat spillway finish apron
    } else {
      grade = -0.062 + Math.sin(s * 0.0085) * 0.022 + Math.cos(s * 0.018) * 0.012;
    }

    const horizStep = STATION_SPACING * Math.cos(Math.atan(grade));
    const vertStep = STATION_SPACING * Math.sin(Math.atan(grade));

    rawPositions.push(new THREE.Vector3(x, y, z));

    // Breathing trough width: wider bowls in canyon & finish basin, snappier viaduct chutes
    let hw = 10.2 + Math.sin(s * 0.0065) * 1.4;
    if (t > 0.36 && t < 0.66) hw -= 0.8;
    if (t > 0.93) hw = THREE.MathUtils.lerp(hw, 14.0, (t - 0.93) / 0.07);
    halfWidths.push(hw);

    let wr = 4.9 + Math.cos(s * 0.0052) * 0.55;
    if (t > 0.36 && t < 0.66) wr += 0.65;
    if (t > 0.95) wr = THREE.MathUtils.lerp(wr, 3.8, (t - 0.95) / 0.05);
    wallRises.push(wr);

    x += Math.sin(heading) * horizStep;
    z -= Math.cos(heading) * horizStep;
    y += vertStep;
  }

  // Compute twist-free orthonormal frames & subtle curve superelevation
  const stations: TrackStation[] = [];
  for (let i = 0; i < STATION_COUNT; i++) {
    const prev = rawPositions[Math.max(0, i - 1)];
    const next = rawPositions[Math.min(STATION_COUNT - 1, i + 1)];
    const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, _worldUp).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    // Estimate signed curvature for subtle dynamic turn banking
    let superelev = 0;
    if (i > 0 && i < STATION_COUNT - 1) {
      const p0 = rawPositions[i - 1];
      const p1 = rawPositions[i];
      const p2 = rawPositions[i + 1];
      const tA = _tmpV.subVectors(p1, p0).normalize();
      const dX = p2.x - p1.x - (p1.x - p0.x);
      const dZ = p2.z - p1.z - (p1.z - p0.z);
      const turnCross = tA.x * dZ - tA.z * dX;
      superelev = THREE.MathUtils.clamp(turnCross * 0.055, -0.18, 0.18);
    }

    // Apply superelevation roll around tangent
    if (Math.abs(superelev) > 0.0005) {
      right.applyAxisAngle(tangent, superelev).normalize();
      up.crossVectors(right, tangent).normalize();
    }

    const dy = next.y - prev.y;
    const ds = Math.max(1, prev.distanceTo(next));

    stations.push({
      s: i * STATION_SPACING,
      pos: rawPositions[i],
      tangent,
      right,
      up,
      halfWidth: halfWidths[i],
      wallRise: wallRises[i],
      superelev,
      slope: dy / ds,
    });
  }

  // Place jump ramps, grind rails, and speed pads across the entire 3-minute course
  const ramps: SnakeRamp[] = [];
  const rails: SnakeRail[] = [];
  const speedPads: SnakeSpeedPad[] = [];

  for (let s = 260; s < FINISH_S - 180; s += 195) {
    const t = s / TOTAL_TRACK_LEN;
    const pick = rand();

    if (t < 0.9) {
      // Speed pad every ~200m to keep downhill speed punchy and exciting
      if (pick < 0.85) {
        const laneCenter = (rand() - 0.5) * 0.95;
        speedPads.push({
          id: `pad_${s}`,
          s: s + (rand() - 0.5) * 35,
          length: 22,
          uMin: Math.max(-0.78, laneCenter - 0.24),
          uMax: Math.min(0.78, laneCenter + 0.24),
        });
      }
    }

    // Jump ramps (frequent across canyon, viaduct, and spillway)
    if (s > 320 && (pick > 0.22 || t > 0.65)) {
      const rampOffset = 75 + rand() * 55;
      const laneType = rand();
      const uMin = laneType < 0.35 ? -0.45 : laneType < 0.7 ? -0.26 : 0.05;
      const uMax = laneType < 0.35 ? -0.05 : laneType < 0.7 ? 0.26 : 0.45;
      ramps.push({
        id: `ramp_${s}`,
        s: Math.min(FINISH_S - 210, s + rampOffset),
        length: 18,
        uMin,
        uMax,
        height: 2.35 + (t > 0.34 && t < 0.68 ? 0.45 : 0),
        launchVy: 15.8 + (t > 0.34 && t < 0.68 ? 2.2 : 0),
      });
    }

    // Grind rails (more common in Zone 2 Viaduct & Zone 3 Spillway)
    const railChance = t > 0.34 ? 0.68 : 0.48;
    if (s > 400 && rand() < railChance) {
      const railStart = s + 95 + rand() * 35;
      const railLen = 68 + rand() * 52;
      if (railStart + railLen < FINISH_S - 180) {
        const lanes = [-0.52, -0.18, 0.18, 0.52];
        const u = lanes[Math.floor(rand() * lanes.length)];
        rails.push({
          id: `rail_${s}`,
          sStart: railStart,
          sEnd: railStart + railLen,
          u,
          height: 1.55 + rand() * 0.55,
        });
      }
    }
  }

  // Signature final sprint speed pads & twin victory rails inside the spillway drop!
  speedPads.push(
    { id: 'pad_final_1', s: FINISH_S - 540, length: 28, uMin: -0.35, uMax: 0.35 },
    { id: 'pad_final_2', s: FINISH_S - 320, length: 28, uMin: -0.55, uMax: -0.1 },
    { id: 'pad_final_3', s: FINISH_S - 320, length: 28, uMin: 0.1, uMax: 0.55 },
    { id: 'pad_final_4', s: FINISH_S - 150, length: 24, uMin: -0.32, uMax: 0.32 }
  );

  const sampleAt = (s: number, out: TrackSample): TrackSample => {
    const clamped = Math.max(0, Math.min(TOTAL_TRACK_LEN, s));
    const f = clamped / STATION_SPACING;
    const i0 = Math.min(STATION_COUNT - 2, Math.floor(f));
    const i1 = i0 + 1;
    const alpha = f - i0;
    const a = stations[i0];
    const b = stations[i1];

    out.pos.lerpVectors(a.pos, b.pos, alpha);
    out.tangent.lerpVectors(a.tangent, b.tangent, alpha).normalize();
    out.right.lerpVectors(a.right, b.right, alpha).normalize();
    out.up.crossVectors(out.right, out.tangent).normalize();
    out.halfWidth = THREE.MathUtils.lerp(a.halfWidth, b.halfWidth, alpha);
    out.wallRise = THREE.MathUtils.lerp(a.wallRise, b.wallRise, alpha);
    out.superelev = THREE.MathUtils.lerp(a.superelev, b.superelev, alpha);
    out.slope = THREE.MathUtils.lerp(a.slope, b.slope, alpha);
    return out;
  };

  const surfacePoint = (
    sample: TrackSample,
    u: number,
    heightAboveDeck: number,
    outPos: THREE.Vector3,
    outNormal?: THREE.Vector3
  ) => {
    const lat = u * sample.halfWidth;
    const localY = bowlHeightLocal(u, sample.wallRise);

    if (outNormal) {
      const slopeDu = bowlSlopeDu(u, sample.wallRise);
      const slopeDx = slopeDu / sample.halfWidth;
      // Normal in local (right, up) plane is (-slopeDx, 1) normalized
      const invLen = 1 / Math.hypot(slopeDx, 1);
      const nx = -slopeDx * invLen;
      const ny = 1 * invLen;
      outNormal
        .set(0, 0, 0)
        .addScaledVector(sample.right, nx)
        .addScaledVector(sample.up, ny)
        .normalize();
    }

    outPos
      .copy(sample.pos)
      .addScaledVector(sample.right, lat)
      .addScaledVector(sample.up, localY);
    if (heightAboveDeck !== 0) {
      outPos.addScaledVector(sample.up, heightAboveDeck);
    }
  };

  const getZoneAt = (s: number) => getZoneForFraction(s / TOTAL_TRACK_LEN);
  const getZoneIdAt = (s: number) => getZoneAt(s).id;

  return {
    stations,
    ramps,
    rails,
    speedPads,
    totalLength: TOTAL_TRACK_LEN,
    finishS: FINISH_S,
    sampleAt,
    surfacePoint,
    getZoneAt,
    getZoneIdAt,
  };
}

// Builds the continuous swept U-channel concrete snake-run BufferGeometry with vertex zone tinting
export function buildTrackTroughGeometry(track: SnakeTrackData): THREE.BufferGeometry {
  const numStations = track.stations.length;
  const cols = CROSS_SEGS + 1;
  const vertCount = numStations * cols;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const sample: TrackSample = {
    pos: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(),
    halfWidth: 10,
    wallRise: 5,
    superelev: 0,
    slope: 0,
  };
  const p = new THREE.Vector3();

  const canyonColor = new THREE.Color('#D6B89C'); // sunlit warm concrete dust
  const viaductColor = new THREE.Color('#A8B3C0'); // cool poured overpass concrete
  const spillwayColor = new THREE.Color('#476A8A'); // deep blueprint flood-channel concrete
  const rimAccentCanyon = new THREE.Color('#F97316');
  const rimAccentSpillway = new THREE.Color('#38BDF8');
  const tmpColor = new THREE.Color();
  const rimColor = new THREE.Color();

  for (let i = 0; i < numStations; i++) {
    const st = track.stations[i];
    sample.pos.copy(st.pos);
    sample.tangent.copy(st.tangent);
    sample.right.copy(st.right);
    sample.up.copy(st.up);
    sample.halfWidth = st.halfWidth;
    sample.wallRise = st.wallRise;
    sample.superelev = st.superelev;
    sample.slope = st.slope;

    const t = st.s / track.totalLength;
    if (t < 0.38) {
      tmpColor.copy(canyonColor).lerp(viaductColor, THREE.MathUtils.smoothstep(t, 0.24, 0.38));
    } else if (t < 0.72) {
      tmpColor.copy(viaductColor).lerp(spillwayColor, THREE.MathUtils.smoothstep(t, 0.58, 0.72));
    } else {
      tmpColor.copy(spillwayColor);
    }

    rimColor.copy(rimAccentCanyon).lerp(rimAccentSpillway, THREE.MathUtils.smoothstep(t, 0.5, 0.75));

    for (let j = 0; j < cols; j++) {
      const u = (j / CROSS_SEGS) * 2 - 1; // -1..1
      track.surfacePoint(sample, u, 0, p);
      const vi = i * cols + j;
      positions[vi * 3] = p.x;
      positions[vi * 3 + 1] = p.y;
      positions[vi * 3 + 2] = p.z;

      uvs[vi * 2] = j / CROSS_SEGS;
      uvs[vi * 2 + 1] = st.s / 36;

      // Subtle painted bank stripe near coping edges
      if (j === 0 || j === CROSS_SEGS) {
        colors[vi * 3] = rimColor.r;
        colors[vi * 3 + 1] = rimColor.g;
        colors[vi * 3 + 2] = rimColor.b;
      } else {
        const edgeShade = 0.88 + 0.12 * (1 - Math.abs(u));
        colors[vi * 3] = tmpColor.r * edgeShade;
        colors[vi * 3 + 1] = tmpColor.g * edgeShade;
        colors[vi * 3 + 2] = tmpColor.b * edgeShade;
      }
    }
  }

  for (let i = 0; i < numStations - 1; i++) {
    for (let j = 0; j < CROSS_SEGS; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      // Front-facing upward inside the U-channel trough
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// Builds raised outer coping rails flanking both sides of the snake run trough
export function buildCopingTubeGeometry(
  track: SnakeTrackData,
  side: -1 | 1
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const p = new THREE.Vector3();
  const sample: TrackSample = {
    pos: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(),
    halfWidth: 10,
    wallRise: 5,
    superelev: 0,
    slope: 0,
  };
  for (let i = 0; i < track.stations.length; i += 2) {
    const st = track.stations[i];
    sample.pos.copy(st.pos);
    sample.tangent.copy(st.tangent);
    sample.right.copy(st.right);
    sample.up.copy(st.up);
    sample.halfWidth = st.halfWidth;
    sample.wallRise = st.wallRise;
    sample.superelev = st.superelev;
    sample.slope = st.slope;
    track.surfacePoint(sample, side * 1.01, 0.14, p);
    pts.push(p.clone());
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, Math.floor(track.stations.length * 1.3), 0.28, 7, false);
}
