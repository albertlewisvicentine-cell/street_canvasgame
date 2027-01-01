import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { soundFX } from '../game/audio';
import { buildDogRacer, buildKittenRacer, RacerRig } from '../game/snakeRun/racers';
import {
  createConcreteTrackTexture,
  createFinishBannerTexture,
  createFinishLetterTexture,
  createFinishStripTexture,
  createRampTexture,
  createSpeedPadTexture,
} from '../game/snakeRun/textures';
import {
  buildCopingTubeGeometry,
  buildSnakeRunTrack,
  buildTrackTroughGeometry,
  FINISH_S,
  TOTAL_TRACK_LEN,
  TrackSample,
} from '../game/snakeRun/track';
import {
  INITIAL_SNAKE_SNAPSHOT,
  SnakeCamMode,
  SnakeRaceSnapshot,
} from '../game/snakeRun/types';
import {
  DuelDifficulty,
  KITTEN_SKINS,
  KittenId,
  SkateUpgradeId,
  VirtualInputState,
} from '../game/types';

interface SnakeRun3DCanvasProps {
  kittenId: KittenId;
  skateUpgrades: Record<SkateUpgradeId, number>;
  targetLetter: string;
  difficulty: DuelDifficulty;
  raceActive: boolean;
  raceKey: number;
  cameraMode: SnakeCamMode;
  onToggleCamera: () => void;
  virtualInputRef: React.MutableRefObject<VirtualInputState>;
  onSnapshot: (snap: SnakeRaceSnapshot) => void;
}

function makeSample(): TrackSample {
  return {
    pos: new THREE.Vector3(),
    tangent: new THREE.Vector3(0, 0, -1),
    right: new THREE.Vector3(1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    halfWidth: 10,
    wallRise: 5,
    superelev: 0,
    slope: 0,
  };
}

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const str = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      if (/swiftshader|llvmpipe|software|mesa|microsoft basic render/i.test(str)) {
        return true;
      }
    }
    const base = String(gl.getParameter(gl.RENDERER) || '');
    return /swiftshader|llvmpipe|software/i.test(base);
  } catch {
    return false;
  }
}

function makeSeededRand(seed: number): () => number {
  let h = seed >>> 0;
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pre-allocated math helpers outside the render loop to eliminate per-frame GC
const _sPlayer = makeSample();
const _sDog = makeSample();
const _sLook = makeSample();
const _sTmp = makeSample();
const _vPos = new THREE.Vector3();
const _vNorm = new THREE.Vector3();
const _vLookPos = new THREE.Vector3();
const _vCamGoal = new THREE.Vector3();
const _vCamLookGoal = new THREE.Vector3();
const _vUp = new THREE.Vector3();
const _vForward = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _vMat = new THREE.Matrix4();
const _vQuat = new THREE.Quaternion();
const _vScale = new THREE.Vector3(1, 1, 1);
const _vColor = new THREE.Color();

const _skyCanyon = new THREE.Color('#D8B18A');
const _skyViaduct = new THREE.Color('#7C93AA');
const _skySpillway = new THREE.Color('#1C3B59');
const _skyBlend = new THREE.Color();

const DIFF_PAR_SPEED: Record<DuelDifficulty, number> = {
  easy: 40.2,
  medium: 44.5,
  hard: 47.8,
};

export const SnakeRun3DCanvas: React.FC<SnakeRun3DCanvasProps> = ({
  kittenId,
  skateUpgrades,
  targetLetter,
  difficulty,
  raceActive,
  raceKey,
  cameraMode,
  onToggleCamera,
  virtualInputRef,
  onSnapshot,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Refs for latest React props inside the single WebGL lifecycle effect
  const propsRef = useRef({
    kittenId,
    skateUpgrades,
    targetLetter,
    difficulty,
    raceActive,
    raceKey,
    cameraMode,
    onToggleCamera,
    onSnapshot,
  });
  propsRef.current = {
    kittenId,
    skateUpgrades,
    targetLetter,
    difficulty,
    raceActive,
    raceKey,
    cameraMode,
    onToggleCamera,
    onSnapshot,
  };

  // Expose live update hooks from the Three.js mount closure
  const hooksRef = useRef<{
    rebuildKitten?: (id: KittenId) => void;
    updateLetter?: (letter: string) => void;
    resetRace?: () => void;
  }>({});

  useEffect(() => {
    hooksRef.current.rebuildKitten?.(kittenId);
  }, [kittenId]);

  useEffect(() => {
    hooksRef.current.updateLetter?.(targetLetter);
  }, [targetLetter]);

  useEffect(() => {
    hooksRef.current.resetRace?.();
  }, [raceKey, raceActive]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const isSoftwareGl = detectSoftwareWebGL(renderer);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(320, container.clientWidth);
    const initH = Math.max(240, container.clientHeight);
    renderer.setSize(initW, initH, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // Scene, Fog, and RoomEnvironment IBL
    const scene = new THREE.Scene();
    scene.background = _skyCanyon.clone();
    scene.fog = new THREE.FogExp2(_skyCanyon.getHex(), 0.0022);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(68, initW / initH, 0.25, 1100);

    // Warm sunlit key + cool sky hemisphere + subtle silhouette rim
    const hemiLight = new THREE.HemisphereLight('#E6F0FA', '#6F5844', 0.95);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#FFEAD1', 2.25);
    sunLight.position.set(160, 290, 120);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 20;
      sunLight.shadow.camera.far = 420;
      sunLight.shadow.camera.left = -90;
      sunLight.shadow.camera.right = 90;
      sunLight.shadow.camera.top = 90;
      sunLight.shadow.camera.bottom = -90;
      sunLight.shadow.bias = -0.0005;
    }
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight('#38BDF8', 0.72);
    rimLight.position.set(-140, 120, -240);
    scene.add(rimLight);

    // Build deterministic 3-minute canyon-to-spillway snake run
    const track = buildSnakeRunTrack(2026);
    const disposables: { dispose: () => void }[] = [];
    const trackDisposable = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    // Procedural textures
    const concreteTex = trackDisposable(createConcreteTrackTexture(maxAniso));
    const speedPadTex = trackDisposable(createSpeedPadTexture(maxAniso));
    const rampTex = trackDisposable(createRampTexture(maxAniso));
    const finishStripTex = trackDisposable(createFinishStripTexture(maxAniso));

    // Swept concrete U-channel trough
    const troughGeo = trackDisposable(buildTrackTroughGeometry(track));
    const troughMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        map: concreteTex,
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.06,
      })
    );
    const troughMesh = new THREE.Mesh(troughGeo, troughMat);
    troughMesh.receiveShadow = true;
    scene.add(troughMesh);

    // Raised outer coping rails flanking both sides
    const copingMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: '#CBD5E1',
        roughness: 0.34,
        metalness: 0.76,
      })
    );
    for (const side of [-1, 1] as const) {
      const copingGeo = trackDisposable(buildCopingTubeGeometry(track, side));
      const copingMesh = new THREE.Mesh(copingGeo, copingMat);
      copingMesh.receiveShadow = true;
      copingMesh.castShadow = !isSoftwareGl;
      scene.add(copingMesh);
    }

    // Track speed pads (polygonOffset prevents Z-fighting with concrete slab)
    const padMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        map: speedPadTex,
        emissive: '#0D9488',
        emissiveMap: speedPadTex,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    const padBaseGeo = trackDisposable(new THREE.PlaneGeometry(1, 1));
    padBaseGeo.rotateX(-Math.PI / 2);

    for (const pad of track.speedPads) {
      const midS = pad.s + pad.length * 0.5;
      const midU = (pad.uMin + pad.uMax) * 0.5;
      track.sampleAt(midS, _sTmp);
      track.surfacePoint(_sTmp, midU, 0.08, _vPos, _vNorm);

      const width = Math.max(2.2, (pad.uMax - pad.uMin) * _sTmp.halfWidth);
      const mesh = new THREE.Mesh(padBaseGeo, padMat);
      mesh.position.copy(_vPos);
      _vForward.copy(_sTmp.tangent);
      _vUp.copy(_vNorm);
      _vRight.crossVectors(_vForward, _vUp).normalize();
      _vForward.crossVectors(_vUp, _vRight).normalize();
      _vMat.makeBasis(_vRight, _vUp, _vForward.negate());
      mesh.quaternion.setFromRotationMatrix(_vMat);
      mesh.scale.set(width, 1, pad.length);
      scene.add(mesh);
    }

    // Jump ramps (wedge geometry seated flush on curved concrete bank)
    const rampGeo = trackDisposable(new THREE.BoxGeometry(1, 1, 1));
    const rampMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        map: rampTex,
        roughness: 0.48,
        metalness: 0.22,
      })
    );
    for (const ramp of track.ramps) {
      const midS = ramp.s + ramp.length * 0.5;
      const midU = (ramp.uMin + ramp.uMax) * 0.5;
      track.sampleAt(midS, _sTmp);
      track.surfacePoint(_sTmp, midU, 0.05, _vPos, _vNorm);

      const width = Math.max(2.8, (ramp.uMax - ramp.uMin) * _sTmp.halfWidth);
      const slopeAngle = Math.atan2(ramp.height, ramp.length);
      const mesh = new THREE.Mesh(rampGeo, rampMat);
      mesh.position.copy(_vPos).addScaledVector(_vNorm, ramp.height * 0.34);

      _vForward.copy(_sTmp.tangent);
      _vUp.copy(_vNorm);
      _vRight.crossVectors(_vForward, _vUp).normalize();
      _vForward.crossVectors(_vUp, _vRight).normalize();
      _vMat.makeBasis(_vRight, _vUp, _vForward.negate());
      mesh.quaternion.setFromRotationMatrix(_vMat);
      mesh.rotateX(slopeAngle);
      mesh.scale.set(width, 0.42, ramp.length);
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }

    // Elevated steel tubular grind rails with concrete support stanchions
    const railMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: '#FACC15',
        roughness: 0.24,
        metalness: 0.85,
        emissive: '#854D0E',
        emissiveIntensity: 0.25,
      })
    );
    const postMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: '#475569',
        roughness: 0.48,
        metalness: 0.72,
      })
    );
    const postGeo = trackDisposable(new THREE.CylinderGeometry(0.11, 0.14, 1, 8));

    for (const rail of track.rails) {
      const pts: THREE.Vector3[] = [];
      const steps = Math.max(4, Math.floor((rail.sEnd - rail.sStart) / 14));
      for (let i = 0; i <= steps; i++) {
        const rs = THREE.MathUtils.lerp(rail.sStart, rail.sEnd, i / steps);
        track.sampleAt(rs, _sTmp);
        track.surfacePoint(_sTmp, rail.u, rail.height, _vPos);
        pts.push(_vPos.clone());

        if (i === 0 || i === steps || i % 2 === 0) {
          const post = new THREE.Mesh(postGeo, postMat);
          post.scale.set(1, rail.height, 1);
          track.surfacePoint(_sTmp, rail.u, rail.height * 0.5, _vPos);
          post.position.copy(_vPos);
          post.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _sTmp.up);
          scene.add(post);
        }
      }
      const railCurve = new THREE.CatmullRomCurve3(pts);
      const railGeo = trackDisposable(new THREE.TubeGeometry(railCurve, steps * 2, 0.19, 8, false));
      const railMesh = new THREE.Mesh(railGeo, railMat);
      railMesh.castShadow = !isSoftwareGl;
      scene.add(railMesh);
    }

    // Instanced zone scenery flanking the entire 8.1 km run
    const rand = makeSeededRand(9104);

    // 1. Sandstone Canyon cliffs & boulders (0% - 38%)
    const canyonRockGeo = trackDisposable(new THREE.DodecahedronGeometry(1, 1));
    const canyonRockMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: '#B8784F',
        roughness: 0.92,
        metalness: 0.02,
      })
    );
    const canyonCount = 190;
    const canyonInst = new THREE.InstancedMesh(canyonRockGeo, canyonRockMat, canyonCount);
    let cIdx = 0;
    for (let i = 0; i < track.stations.length && cIdx < canyonCount - 1; i += 1) {
      const st = track.stations[i];
      const t = st.s / TOTAL_TRACK_LEN;
      if (t > 0.42) break;
      for (const side of [-1, 1]) {
        if (cIdx >= canyonCount) break;
        const distOut = st.halfWidth + 14 + rand() * 44;
        const sx = 8 + rand() * 20;
        const sy = 14 + rand() * 38;
        const sz = 10 + rand() * 26;
        _vPos
          .copy(st.pos)
          .addScaledVector(st.right, side * distOut)
          .addScaledVector(st.up, sy * 0.25 - 6);
        _vQuat.setFromEuler(new THREE.Euler(rand() * 0.3, rand() * Math.PI, rand() * 0.25));
        _vScale.set(sx, sy, sz);
        _vMat.compose(_vPos, _vQuat, _vScale);
        canyonInst.setMatrixAt(cIdx, _vMat);
        _vColor.set('#B47349').offsetHSL((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.12);
        canyonInst.setColorAt(cIdx, _vColor);
        cIdx++;
      }
    }
    canyonInst.count = cIdx;
    canyonInst.instanceMatrix.needsUpdate = true;
    if (canyonInst.instanceColor) canyonInst.instanceColor.needsUpdate = true;
    canyonInst.computeBoundingSphere();
    scene.add(canyonInst);

    // 2. Concrete Viaduct piers & overhead highway arches (34% - 69%)
    const viaductPierGeo = trackDisposable(new THREE.BoxGeometry(5.5, 58, 7));
    const viaductPierMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: '#64748B',
        roughness: 0.85,
        metalness: 0.12,
      })
    );
    const viaductArchGeo = trackDisposable(new THREE.BoxGeometry(36, 3.6, 5.5));
    const viaductArchMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: '#475569',
        roughness: 0.72,
        metalness: 0.28,
      })
    );
    const pierCount = 120;
    const archCount = 42;
    const pierInst = new THREE.InstancedMesh(viaductPierGeo, viaductPierMat, pierCount);
    const archInst = new THREE.InstancedMesh(viaductArchGeo, viaductArchMat, archCount);
    let pIdx = 0;
    let aIdx = 0;
    for (let i = 0; i < track.stations.length; i += 2) {
      const st = track.stations[i];
      const t = st.s / TOTAL_TRACK_LEN;
      if (t < 0.3 || t > 0.72) continue;
      for (const side of [-1, 1]) {
        if (pIdx < pierCount) {
          _vPos.copy(st.pos).addScaledVector(st.right, side * (st.halfWidth + 8.5));
          _vPos.y -= 10;
          _vMat.makeBasis(st.right, new THREE.Vector3(0, 1, 0), st.tangent.clone().negate());
          _vQuat.setFromRotationMatrix(_vMat);
          _vScale.set(1, 1, 1);
          _vMat.compose(_vPos, _vQuat, _vScale);
          pierInst.setMatrixAt(pIdx++, _vMat);
        }
      }
      if (i % 6 === 0 && aIdx < archCount) {
        _vPos.copy(st.pos).addScaledVector(st.up, 20.5);
        _vMat.makeBasis(st.right, st.up, st.tangent.clone().negate());
        _vQuat.setFromRotationMatrix(_vMat);
        _vScale.set(1, 1, 1);
        _vMat.compose(_vPos, _vQuat, _vScale);
        archInst.setMatrixAt(aIdx++, _vMat);
      }
    }
    pierInst.count = pIdx;
    archInst.count = aIdx;
    pierInst.instanceMatrix.needsUpdate = true;
    archInst.instanceMatrix.needsUpdate = true;
    pierInst.computeBoundingSphere();
    archInst.computeBoundingSphere();
    scene.add(pierInst);
    scene.add(archInst);

    // 3. Flood Spillway retaining buttresses & cyan floodlight gantries (66% - 100%)
    const buttressGeo = trackDisposable(new THREE.BoxGeometry(4.5, 28, 18));
    const buttressMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: '#2B4C6D',
        roughness: 0.76,
        metalness: 0.18,
      })
    );
    const gantryGeo = trackDisposable(new THREE.BoxGeometry(30, 1.4, 1.4));
    const gantryMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#0284C7',
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.65,
      })
    );
    const buttressCount = 130;
    const gantryCount = 36;
    const buttressInst = new THREE.InstancedMesh(buttressGeo, buttressMat, buttressCount);
    const gantryInst = new THREE.InstancedMesh(gantryGeo, gantryMat, gantryCount);
    let bIdx = 0;
    let gIdx = 0;
    for (let i = 0; i < track.stations.length; i += 2) {
      const st = track.stations[i];
      const t = st.s / TOTAL_TRACK_LEN;
      if (t < 0.64) continue;
      for (const side of [-1, 1]) {
        if (bIdx < buttressCount) {
          _vPos
            .copy(st.pos)
            .addScaledVector(st.right, side * (st.halfWidth + 7.2))
            .addScaledVector(st.up, 7.5);
          _vMat.makeBasis(st.right, st.up, st.tangent.clone().negate());
          _vQuat.setFromRotationMatrix(_vMat);
          _vScale.set(1, 1, 1);
          _vMat.compose(_vPos, _vQuat, _vScale);
          buttressInst.setMatrixAt(bIdx++, _vMat);
        }
      }
      if (i % 6 === 0 && gIdx < gantryCount) {
        _vPos.copy(st.pos).addScaledVector(st.up, 18.5);
        _vMat.makeBasis(st.right, st.up, st.tangent.clone().negate());
        _vQuat.setFromRotationMatrix(_vMat);
        _vScale.set(1, 1, 1);
        _vMat.compose(_vPos, _vQuat, _vScale);
        gantryInst.setMatrixAt(gIdx++, _vMat);
      }
    }
    buttressInst.count = bIdx;
    gantryInst.count = gIdx;
    buttressInst.instanceMatrix.needsUpdate = true;
    gantryInst.instanceMatrix.needsUpdate = true;
    buttressInst.computeBoundingSphere();
    gantryInst.computeBoundingSphere();
    scene.add(buttressInst);
    scene.add(gantryInst);

    // Finish Gantry & Rotating 3D Target Letter Trophy at FINISH_S
    const finishGroup = new THREE.Group();
    track.sampleAt(FINISH_S, _sTmp);
    finishGroup.position.copy(_sTmp.pos);
    _vMat.makeBasis(_sTmp.right, _sTmp.up, _sTmp.tangent.clone().negate());
    finishGroup.quaternion.setFromRotationMatrix(_vMat);
    scene.add(finishGroup);

    // Checkered ground finish strip
    const finishStripGeo = trackDisposable(new THREE.PlaneGeometry(_sTmp.halfWidth * 1.9, 6.5));
    finishStripGeo.rotateX(-Math.PI / 2);
    const finishStripMat = trackDisposable(
      new THREE.MeshBasicMaterial({
        map: finishStripTex,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    const finishStrip = new THREE.Mesh(finishStripGeo, finishStripMat);
    finishStrip.position.set(0, 0.22, 0);
    finishGroup.add(finishStrip);

    // Twin steel towers
    const towerGeo = trackDisposable(new THREE.BoxGeometry(2.2, 24, 2.2));
    const towerMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: '#F97316',
        roughness: 0.35,
        metalness: 0.65,
      })
    );
    for (const side of [-1, 1]) {
      const tower = new THREE.Mesh(towerGeo, towerMat);
      tower.position.set(side * (_sTmp.halfWidth + 0.8), 11, 0);
      finishGroup.add(tower);
    }

    // Overhead banner displaying FINISH · WIN '{letter}'
    let currentBannerTex = createFinishBannerTexture(propsRef.current.targetLetter, maxAniso);
    const bannerMat = trackDisposable(
      new THREE.MeshBasicMaterial({ map: currentBannerTex, side: THREE.DoubleSide })
    );
    const bannerGeo = trackDisposable(new THREE.PlaneGeometry(_sTmp.halfWidth * 2.15, 5.2));
    const bannerMesh = new THREE.Mesh(bannerGeo, bannerMat);
    bannerMesh.position.set(0, 20.5, 0);
    finishGroup.add(bannerMesh);

    // Giant rotating 3D medallion holding the target S.K.A.T.E. letter
    let currentLetterTex = createFinishLetterTexture(propsRef.current.targetLetter, maxAniso);
    const letterMat = trackDisposable(
      new THREE.MeshBasicMaterial({
        map: currentLetterTex,
        transparent: true,
        side: THREE.DoubleSide,
      })
    );
    const letterGeo = trackDisposable(new THREE.PlaneGeometry(11, 11));
    const letterTrophy = new THREE.Mesh(letterGeo, letterMat);
    letterTrophy.position.set(0, 9.8, 0);
    finishGroup.add(letterTrophy);

    hooksRef.current.updateLetter = (letter: string) => {
      const nextLetterTex = createFinishLetterTexture(letter, maxAniso);
      letterMat.map = nextLetterTex;
      letterMat.needsUpdate = true;
      currentLetterTex.dispose();
      currentLetterTex = nextLetterTex;

      const nextBannerTex = createFinishBannerTexture(letter, maxAniso);
      bannerMat.map = nextBannerTex;
      bannerMat.needsUpdate = true;
      currentBannerTex.dispose();
      currentBannerTex = nextBannerTex;
    };

    // Pooled golden grind spark meshes (zero allocations per frame)
    const SPARK_COUNT = 28;
    const sparkGeo = trackDisposable(new THREE.OctahedronGeometry(0.16, 0));
    const sparkMat = trackDisposable(
      new THREE.MeshBasicMaterial({ color: '#FACC15', transparent: true, opacity: 0.92 })
    );
    const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
    sparkInst.frustumCulled = false;
    const sparkState = Array.from({ length: SPARK_COUNT }, () => ({
      active: false,
      life: 0,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
    }));
    scene.add(sparkInst);

    // Racers: Kitten Skater (dynamic skin rebuild) + Butch the Dog rival
    let currentKittenSkinId: KittenId = propsRef.current.kittenId;
    let kittenRig: RacerRig = buildKittenRacer(
      KITTEN_SKINS.find((k) => k.id === currentKittenSkinId) || KITTEN_SKINS[0]
    );
    scene.add(kittenRig.root);

    hooksRef.current.rebuildKitten = (id: KittenId) => {
      if (id === currentKittenSkinId) return;
      currentKittenSkinId = id;
      scene.remove(kittenRig.root);
      kittenRig.dispose();
      const skin = KITTEN_SKINS.find((k) => k.id === id) || KITTEN_SKINS[0];
      kittenRig = buildKittenRacer(skin);
      scene.add(kittenRig.root);
    };

    const dogRig: RacerRig = buildDogRacer();
    scene.add(dogRig.root);

    // Pre-compile shaders for instant smooth startup on real GPUs
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Track-space simulation state
    const sim = {
      countdownTimer: 3.0,
      lastCountdownBeep: 4,
      elapsed: 0,
      // Player state
      ps: 36,
      pu: -0.22,
      pvu: 0,
      pspeed: 0,
      py: 0,
      pvy: 0,
      jumpsLeft: 2,
      airFlip: 0,
      airSpin: 0,
      trickPitch: 0,
      pendingTricks: 0,
      trickLabel: '',
      trickLabelTimer: 0,
      comboCount: 0,
      tricksLanded: 0,
      score: 0,
      boostCharge: 40,
      boostTimer: 0,
      isGrinding: false,
      activeRailId: '' as string,
      lastPadId: '' as string,
      // Dog state
      ds: 36,
      du: 0.24,
      dTargetU: 0.24,
      dspeed: 0,
      dy: 0,
      dvy: 0,
      dScore: 0,
      dNextSteer: 1.5,
      dLastPadId: '' as string,
      // Race flags
      winner: null as 'kitten' | 'dog' | null,
      wheelAngle: 0,
      camPos: new THREE.Vector3(),
      camLook: new THREE.Vector3(),
      camReady: false,
      lastHudPush: 0,
      sparkCursor: 0,
    };

    const resetRaceState = () => {
      sim.countdownTimer = propsRef.current.raceActive ? 3.0 : 0;
      sim.lastCountdownBeep = 4;
      sim.elapsed = 0;
      sim.ps = 36;
      sim.pu = -0.22;
      sim.pvu = 0;
      sim.pspeed = 0;
      sim.py = 0;
      sim.pvy = 0;
      sim.jumpsLeft = 2;
      sim.airFlip = 0;
      sim.airSpin = 0;
      sim.trickPitch = 0;
      sim.pendingTricks = 0;
      sim.trickLabel = '';
      sim.trickLabelTimer = 0;
      sim.comboCount = 0;
      sim.tricksLanded = 0;
      sim.score = 0;
      sim.boostCharge = 40;
      sim.boostTimer = 0;
      sim.isGrinding = false;
      sim.activeRailId = '';
      sim.lastPadId = '';

      sim.ds = 36;
      sim.du = 0.24;
      sim.dTargetU = 0.24;
      sim.dspeed = 0;
      sim.dy = 0;
      sim.dvy = 0;
      sim.dScore = 0;
      sim.dNextSteer = 1.6;
      sim.dLastPadId = '';

      sim.winner = null;
      sim.camReady = false;
      propsRef.current.onSnapshot({
        ...INITIAL_SNAKE_SNAPSHOT,
        cameraMode: propsRef.current.cameraMode,
        countdown: propsRef.current.raceActive ? 3 : 0,
      });
    };

    hooksRef.current.resetRace = resetRaceState;
    resetRaceState();

    // Keyboard input tracking
    const keys = {
      left: false,
      right: false,
      grind: false,
      boost: false,
    };

    const triggerJump = () => {
      if (!propsRef.current.raceActive || sim.countdownTimer > 0 || sim.winner) return;
      const springsBonus = 1 + (propsRef.current.skateUpgrades.springs || 0) * 0.08;
      if (sim.isGrinding) {
        sim.isGrinding = false;
        sim.activeRailId = '';
        sim.pvy = 13.8 * springsBonus;
        sim.jumpsLeft = 1;
        soundFX.ollie();
        return;
      }
      if (sim.py <= 0.12) {
        sim.pvy = 13.2 * springsBonus;
        sim.jumpsLeft = 1;
        soundFX.ollie();
      } else if (sim.jumpsLeft > 0) {
        sim.pvy = Math.max(sim.pvy + 4.5, 11.4 * springsBonus);
        sim.jumpsLeft -= 1;
        sim.airFlip += Math.PI * 2;
        sim.pendingTricks += 1;
        sim.trickLabel = 'DOUBLE FLIP!';
        sim.trickLabelTimer = 1.2;
        soundFX.airTrick(1);
      }
    };

    const triggerFlip = () => {
      if (!propsRef.current.raceActive || sim.countdownTimer > 0 || sim.winner) return;
      const springsBonus = 1 + (propsRef.current.skateUpgrades.springs || 0) * 0.08;
      if (sim.py <= 0.12 && !sim.isGrinding) {
        sim.pvy = 12.6 * springsBonus;
        sim.jumpsLeft = 1;
      }
      sim.isGrinding = false;
      sim.activeRailId = '';
      sim.airFlip += Math.PI * 2;
      sim.pendingTricks += 1;
      sim.trickLabel = 'KICK FLIP!';
      sim.trickLabelTimer = 1.2;
      sim.score += 180;
      sim.boostCharge = Math.min(100, sim.boostCharge + 14);
      soundFX.airTrick(sim.trickPitch++);
    };

    const triggerSpin = () => {
      if (!propsRef.current.raceActive || sim.countdownTimer > 0 || sim.winner) return;
      const springsBonus = 1 + (propsRef.current.skateUpgrades.springs || 0) * 0.08;
      if (sim.py <= 0.12 && !sim.isGrinding) {
        sim.pvy = 12.2 * springsBonus;
        sim.jumpsLeft = 1;
      }
      sim.isGrinding = false;
      sim.activeRailId = '';
      sim.airSpin += Math.PI * 2;
      sim.pendingTricks += 1;
      sim.trickLabel = '360° SPIN!';
      sim.trickLabelTimer = 1.2;
      sim.score += 220;
      sim.boostCharge = Math.min(100, sim.boostCharge + 16);
      soundFX.airTrick(sim.trickPitch++);
    };

    const triggerManualBoost = () => {
      if (!propsRef.current.raceActive || sim.countdownTimer > 0 || sim.winner) return;
      if (sim.boostCharge >= 25 && sim.boostTimer < 0.8) {
        sim.boostCharge = Math.max(0, sim.boostCharge - 28);
        sim.boostTimer = Math.max(sim.boostTimer, 2.2);
        sim.trickLabel = 'BOOST SURGE!';
        sim.trickLabelTimer = 1.3;
        soundFX.boostSurge();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyC' && !e.repeat) {
        propsRef.current.onToggleCamera();
        return;
      }
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = true;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = true;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.grind = true;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') {
        if (!e.repeat) triggerManualBoost();
        keys.boost = true;
      }
      if ((e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') && !e.repeat) {
        if (propsRef.current.raceActive) e.preventDefault();
        triggerJump();
      }
      if ((e.code === 'KeyF' || e.code === 'KeyL') && !e.repeat) triggerFlip();
      if ((e.code === 'KeyK' || e.code === 'KeyJ') && !e.repeat) triggerSpin();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
      if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.grind = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') {
        keys.boost = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // ResizeObserver for crisp responsive viewport filling
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = Math.max(240, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    ro.observe(container);

    const emitSparks = (origin: THREE.Vector3, count: number) => {
      for (let i = 0; i < count; i++) {
        const s = sparkState[sim.sparkCursor % SPARK_COUNT];
        sim.sparkCursor++;
        s.active = true;
        s.life = 0.25 + Math.random() * 0.22;
        s.pos.copy(origin);
        s.vel.set(
          (Math.random() - 0.5) * 9,
          2.5 + Math.random() * 6,
          (Math.random() - 0.5) * 9
        );
      }
    };

    // Main simulation & rendering step
    let disposed = false;
    let rafId = 0;
    let lastNow = performance.now();

    const stepFrame = (dt: number, nowMs: number) => {
      const {
        raceActive: isActive,
        difficulty: diff,
        skateUpgrades: upgrades,
        cameraMode: camMode,
      } = propsRef.current;

      const bearingsMult = 1 + (upgrades.bearings || 0) * 0.045;

      // Consume queued TouchController actions
      const vq = virtualInputRef.current.queuedPresses;
      if (vq.size > 0) {
        if (vq.has('jump')) triggerJump();
        if (vq.has('flip')) triggerFlip();
        if (vq.has('spin')) triggerSpin();
        vq.clear();
      }

      const steerLeft = keys.left || virtualInputRef.current.held.left;
      const steerRight = keys.right || virtualInputRef.current.held.right;
      const holdGrind = keys.grind || virtualInputRef.current.held.grind;

      // Slowly rotate finish line target letter medallion
      letterTrophy.rotation.y += dt * 0.9;
      letterTrophy.position.y = 9.8 + Math.sin(nowMs * 0.0028) * 0.48;

      if (isActive && !sim.winner) {
        if (sim.countdownTimer > 0) {
          const prevCeil = Math.ceil(sim.countdownTimer);
          sim.countdownTimer = Math.max(0, sim.countdownTimer - dt);
          const nextCeil = Math.ceil(sim.countdownTimer);
          if (nextCeil !== prevCeil && nextCeil > 0 && nextCeil < sim.lastCountdownBeep) {
            sim.lastCountdownBeep = nextCeil;
            soundFX.countdownTick(false);
          }
          if (sim.countdownTimer === 0) {
            soundFX.countdownTick(true);
            sim.pspeed = 18;
            sim.dspeed = 18;
          }
        } else {
          sim.elapsed += dt;

          // --- PLAYER TRACK-SPACE PHYSICS ---
          track.sampleAt(sim.ps, _sPlayer);

          // Carving lateral control + bank gravity restoring pull
          const steerInput = (steerRight ? 1 : 0) - (steerLeft ? 1 : 0);
          const bankGravity = -sim.pu * 1.48;
          sim.pvu += (steerInput * 3.1 + bankGravity) * dt;
          sim.pvu *= Math.exp(-3.2 * dt);
          sim.pu += sim.pvu * dt;

          if (sim.pu < -0.9) {
            sim.pu = -0.9;
            sim.pvu = Math.max(0, sim.pvu * -0.2);
          } else if (sim.pu > 0.9) {
            sim.pu = 0.9;
            sim.pvu = Math.min(0, sim.pvu * -0.2);
          }

          // Carving pump bonus when diving inward from high banks
          const carvingPump =
            Math.abs(sim.pu) > 0.35 && sim.pu * sim.pvu < 0
              ? Math.abs(sim.pvu) * 3.4
              : 0;

          if (sim.boostTimer > 0) {
            sim.boostTimer = Math.max(0, sim.boostTimer - dt);
          }
          const boostAdd = sim.boostTimer > 0 ? 11.5 : 0;
          const grindAdd = sim.isGrinding ? 5.2 : 0;
          const downhillSlopeBonus = Math.max(-0.5, -_sPlayer.slope) * 28;
          const targetBaseSpeed =
            (41.2 + downhillSlopeBonus + carvingPump + grindAdd + boostAdd) * bearingsMult;

          sim.pspeed = THREE.MathUtils.damp(sim.pspeed, targetBaseSpeed, 1.85, dt);
          sim.ps = Math.min(track.totalLength - 40, sim.ps + sim.pspeed * dt);
          sim.wheelAngle += sim.pspeed * dt * 2.1;

          // Speed pad detection
          for (let i = 0; i < track.speedPads.length; i++) {
            const pad = track.speedPads[i];
            if (
              sim.ps >= pad.s &&
              sim.ps <= pad.s + pad.length &&
              sim.pu >= pad.uMin - 0.08 &&
              sim.pu <= pad.uMax + 0.08 &&
              sim.py < 0.7 &&
              sim.lastPadId !== pad.id
            ) {
              sim.lastPadId = pad.id;
              sim.boostTimer = Math.max(sim.boostTimer, 1.85);
              sim.pspeed = Math.max(sim.pspeed + 7.5, 56);
              sim.boostCharge = Math.min(100, sim.boostCharge + 12);
              sim.trickLabel = 'SPEED PAD!';
              sim.trickLabelTimer = 1.05;
              soundFX.speedPad();
            }
          }

          // Jump ramp detection
          for (let i = 0; i < track.ramps.length; i++) {
            const ramp = track.ramps[i];
            if (
              sim.ps >= ramp.s &&
              sim.ps <= ramp.s + ramp.length &&
              sim.pu >= ramp.uMin - 0.08 &&
              sim.pu <= ramp.uMax + 0.08 &&
              sim.py <= ramp.height * 0.85 &&
              !sim.isGrinding
            ) {
              const frac = (sim.ps - ramp.s) / ramp.length;
              if (frac > 0.72 && sim.pvy < ramp.launchVy * 0.65) {
                sim.pvy = ramp.launchVy * (1 + (upgrades.springs || 0) * 0.06);
                sim.jumpsLeft = 1;
                sim.trickLabel = 'RAMP AIR!';
                sim.trickLabelTimer = 1.1;
                soundFX.ollie();
              } else {
                sim.py = Math.max(sim.py, frac * ramp.height);
              }
            }
          }

          // Grind rail snapping & spark emission
          let snappedRail = null;
          if (holdGrind || sim.isGrinding) {
            for (let i = 0; i < track.rails.length; i++) {
              const rail = track.rails[i];
              if (
                sim.ps >= rail.sStart - 2 &&
                sim.ps <= rail.sEnd &&
                Math.abs(sim.pu - rail.u) < 0.14 &&
                sim.py <= rail.height + 1.9 &&
                sim.py >= rail.height - 1.4
              ) {
                snappedRail = rail;
                break;
              }
            }
          }

          if (snappedRail) {
            if (!sim.isGrinding) {
              sim.isGrinding = true;
              sim.activeRailId = snappedRail.id;
              sim.pendingTricks += 1;
              sim.trickLabel = 'RAIL GRIND!';
              sim.trickLabelTimer = 1.1;
            }
            sim.pu = THREE.MathUtils.damp(sim.pu, snappedRail.u, 14, dt);
            sim.py = snappedRail.height;
            sim.pvy = 0;
            sim.boostCharge = Math.min(100, sim.boostCharge + dt * 24);
            sim.score += Math.round(dt * 320);
            soundFX.grindTick();

            track.surfacePoint(_sPlayer, sim.pu, sim.py, _vPos);
            emitSparks(_vPos, 2);
          } else {
            if (sim.isGrinding) {
              sim.isGrinding = false;
              sim.activeRailId = '';
              sim.pvy = 7.5;
              // Clean rail dismount pops a mini boost
              sim.boostTimer = Math.max(sim.boostTimer, 1.35);
              sim.comboCount += 1;
              sim.tricksLanded += 1;
              soundFX.boostSurge();
            }

            // Airborne gravity & landing boost conversion
            if (sim.py > 0 || sim.pvy > 0) {
              sim.pvy -= 26.5 * dt;
              sim.py += sim.pvy * dt;
              if (sim.py <= 0) {
                sim.py = 0;
                const heavy = sim.pvy < -14;
                sim.pvy = 0;
                sim.jumpsLeft = 2;
                sim.trickPitch = 0;
                soundFX.land(heavy);

                if (sim.pendingTricks > 0) {
                  sim.comboCount += sim.pendingTricks;
                  sim.tricksLanded += sim.pendingTricks;
                  sim.boostTimer = Math.max(sim.boostTimer, 1.45 + sim.pendingTricks * 0.45);
                  sim.score += sim.pendingTricks * 180;
                  sim.trickLabel =
                    sim.pendingTricks >= 2 ? 'TRICK BOOST ×2!' : 'LANDING BOOST!';
                  sim.trickLabelTimer = 1.25;
                  sim.pendingTricks = 0;
                  soundFX.boostSurge();
                }
              }
            }
          }

          // Smoothly decay visual air trick angles
          sim.airFlip = THREE.MathUtils.damp(sim.airFlip, 0, 7.5, dt);
          sim.airSpin = THREE.MathUtils.damp(sim.airSpin, 0, 7.5, dt);
          if (sim.trickLabelTimer > 0) {
            sim.trickLabelTimer = Math.max(0, sim.trickLabelTimer - dt);
            if (sim.trickLabelTimer === 0) sim.trickLabel = '';
          }

          // --- COMPETITIVE DOG RIVAL AI ---
          track.sampleAt(sim.ds, _sDog);
          sim.dNextSteer -= dt;
          if (sim.dNextSteer <= 0) {
            sim.dNextSteer = 1.4 + Math.random() * 2.1;
            sim.dTargetU = (Math.random() - 0.5) * 1.15;
          }
          sim.du = THREE.MathUtils.damp(sim.du, sim.dTargetU, 1.8, dt);

          const parSpeed = DIFF_PAR_SPEED[diff];
          const gap = sim.ps - sim.ds; // positive = kitten ahead
          const rubberBand = THREE.MathUtils.clamp(gap * 0.022, -2.2, 2.5);
          const dogSlopeBonus = Math.max(-0.3, -_sDog.slope) * 18;
          const dogTargetSpeed = parSpeed + rubberBand + dogSlopeBonus * 0.16;

          sim.dspeed = THREE.MathUtils.damp(sim.dspeed, dogTargetSpeed, 1.4, dt);
          sim.ds = Math.min(track.totalLength - 40, sim.ds + sim.dspeed * dt);
          sim.dScore += Math.round(dt * (diff === 'hard' ? 68 : diff === 'medium' ? 52 : 38));

          // Dog speed pad bump
          for (let i = 0; i < track.speedPads.length; i++) {
            const pad = track.speedPads[i];
            if (
              sim.ds >= pad.s &&
              sim.ds <= pad.s + pad.length &&
              Math.abs(sim.du - (pad.uMin + pad.uMax) * 0.5) < 0.35 &&
              sim.dLastPadId !== pad.id
            ) {
              sim.dLastPadId = pad.id;
              sim.dspeed += 4.5;
            }
          }

          // Check finish line!
          if (sim.ps >= FINISH_S && !sim.winner) {
            sim.winner = 'kitten';
            soundFX.finishHorn();
          } else if (sim.ds >= FINISH_S && !sim.winner) {
            sim.winner = 'dog';
            soundFX.roundLose();
          }
        }
      } else if (sim.winner) {
        // Victory / Finish coast-down
        sim.pspeed = THREE.MathUtils.damp(sim.pspeed, 8, 1.4, dt);
        sim.dspeed = THREE.MathUtils.damp(sim.dspeed, 8, 1.4, dt);
        sim.ps = Math.min(track.totalLength - 18, sim.ps + sim.pspeed * dt);
        sim.ds = Math.min(track.totalLength - 18, sim.ds + sim.dspeed * dt);
        sim.wheelAngle += sim.pspeed * dt * 1.4;
      }

      // Position & orient Kitten Skater on curved U-channel surface
      track.sampleAt(sim.ps, _sPlayer);
      track.surfacePoint(_sPlayer, sim.pu, 0, _vPos, _vNorm);
      kittenRig.root.position.copy(_vPos).addScaledVector(_sPlayer.up, sim.py);

      _vForward.copy(_sPlayer.tangent);
      _vUp.copy(_vNorm);
      _vRight.crossVectors(_vForward, _vUp).normalize();
      _vForward.crossVectors(_vUp, _vRight).normalize();
      _vMat.makeBasis(_vRight, _vUp, _vForward.negate());
      kittenRig.root.quaternion.setFromRotationMatrix(_vMat);

      kittenRig.body.rotation.set(-sim.airFlip, sim.airSpin, -sim.pvu * 0.24);
      kittenRig.shadow.position.y = Math.max(0.04, 0.04 - sim.py);
      kittenRig.shadow.scale.setScalar(Math.max(0.45, 1 - sim.py * 0.08));
      if (kittenRig.scarf) {
        kittenRig.scarf.rotation.x = 0.16 + Math.sin(nowMs * 0.018) * 0.09;
      }
      if (kittenRig.tail) {
        kittenRig.tail.rotation.y = Math.sin(nowMs * 0.011) * 0.22;
      }
      for (let i = 0; i < kittenRig.wheels.length; i++) {
        kittenRig.wheels[i].rotation.x = -sim.wheelAngle;
      }

      // Position & orient Dog rival
      track.sampleAt(sim.ds, _sDog);
      track.surfacePoint(_sDog, sim.du, 0, _vPos, _vNorm);
      dogRig.root.position.copy(_vPos).addScaledVector(_sDog.up, sim.dy);
      _vForward.copy(_sDog.tangent);
      _vUp.copy(_vNorm);
      _vRight.crossVectors(_vForward, _vUp).normalize();
      _vForward.crossVectors(_vUp, _vRight).normalize();
      _vMat.makeBasis(_vRight, _vUp, _vForward.negate());
      dogRig.root.quaternion.setFromRotationMatrix(_vMat);
      for (let i = 0; i < dogRig.wheels.length; i++) {
        dogRig.wheels[i].rotation.x = -sim.wheelAngle * 0.92;
      }

      // Update pooled grind sparks
      for (let i = 0; i < SPARK_COUNT; i++) {
        const sp = sparkState[i];
        if (!sp.active) {
          _vScale.set(0, 0, 0);
          _vMat.compose(sp.pos, _vQuat.identity(), _vScale);
          sparkInst.setMatrixAt(i, _vMat);
          continue;
        }
        sp.life -= dt;
        if (sp.life <= 0) {
          sp.active = false;
          _vScale.set(0, 0, 0);
        } else {
          sp.vel.y -= 18 * dt;
          sp.pos.addScaledVector(sp.vel, dt);
          const sc = Math.max(0.15, sp.life * 2.8);
          _vScale.set(sc, sc, sc);
        }
        _vMat.compose(sp.pos, _vQuat.identity(), _vScale);
        sparkInst.setMatrixAt(i, _vMat);
      }
      sparkInst.instanceMatrix.needsUpdate = true;

      // Dynamic zone sky & fog blend (Canyon -> Viaduct -> Flood Spillway)
      const pct = sim.ps / TOTAL_TRACK_LEN;
      if (pct < 0.38) {
        _skyBlend.copy(_skyCanyon).lerp(_skyViaduct, THREE.MathUtils.smoothstep(pct, 0.24, 0.38));
      } else if (pct < 0.72) {
        _skyBlend.copy(_skyViaduct).lerp(_skySpillway, THREE.MathUtils.smoothstep(pct, 0.56, 0.72));
      } else {
        _skyBlend.copy(_skySpillway);
      }
      (scene.background as THREE.Color).copy(_skyBlend);
      (scene.fog as THREE.FogExp2).color.copy(_skyBlend);
      sunLight.position.set(_sPlayer.pos.x + 120, _sPlayer.pos.y + 185, _sPlayer.pos.z + 90);
      sunLight.target.position.copy(_sPlayer.pos);

      // Camera Rig: Helmet Cam (first-person) vs Close Behind-the-Kitten Chase Cam
      const isHelmet = camMode === 'helmet' && isActive && !sim.winner;
      kittenRig.root.visible = !isHelmet;

      const lookDist = isHelmet ? 36 : 26;
      track.sampleAt(Math.min(track.totalLength - 1, sim.ps + lookDist), _sLook);
      track.surfacePoint(_sLook, sim.pu * 0.55, isHelmet ? 2.0 : 2.3, _vLookPos);

      if (isHelmet) {
        track.surfacePoint(_sPlayer, sim.pu, sim.py + 2.05, _vCamGoal);
        _vCamGoal.addScaledVector(_sPlayer.tangent, 0.35);
        _vCamLookGoal.copy(_vLookPos);
      } else {
        track.surfacePoint(_sPlayer, sim.pu * 0.88, sim.py + 4.45, _vCamGoal);
        _vCamGoal.addScaledVector(_sPlayer.tangent, -8.8);
        _vCamLookGoal.copy(_vLookPos);
      }

      if (!sim.camReady) {
        sim.camPos.copy(_vCamGoal);
        sim.camLook.copy(_vCamLookGoal);
        sim.camReady = true;
      } else {
        const smoothPos = isHelmet ? 18 : 8.5;
        const smoothLook = isHelmet ? 16 : 10;
        sim.camPos.x = THREE.MathUtils.damp(sim.camPos.x, _vCamGoal.x, smoothPos, dt);
        sim.camPos.y = THREE.MathUtils.damp(sim.camPos.y, _vCamGoal.y, smoothPos, dt);
        sim.camPos.z = THREE.MathUtils.damp(sim.camPos.z, _vCamGoal.z, smoothPos, dt);
        sim.camLook.x = THREE.MathUtils.damp(sim.camLook.x, _vCamLookGoal.x, smoothLook, dt);
        sim.camLook.y = THREE.MathUtils.damp(sim.camLook.y, _vCamLookGoal.y, smoothLook, dt);
        sim.camLook.z = THREE.MathUtils.damp(sim.camLook.z, _vCamLookGoal.z, smoothLook, dt);
      }

      camera.position.copy(sim.camPos);
      camera.up.lerp(_sPlayer.up, 0.35).normalize();
      camera.lookAt(sim.camLook);

      // Subtle carve roll in helmet cam
      const bankDeg = THREE.MathUtils.clamp((_sPlayer.superelev * 57.3) + sim.pvu * 6.5, -14, 14);
      if (isHelmet) {
        camera.rotateZ(THREE.MathUtils.degToRad(-bankDeg * 0.55));
      }

      // Dynamic speed FOV kick during boost surge
      const targetFov = (isHelmet ? 72 : 66) + (sim.boostTimer > 0 ? 11 : Math.min(7, sim.pspeed * 0.08));
      if (Math.abs(camera.fov - targetFov) > 0.15) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
        camera.updateProjectionMatrix();
      }

      // Throttle React HUD snapshot pushes (~14 Hz)
      if (nowMs - sim.lastHudPush > 72 || sim.winner !== null) {
        sim.lastHudPush = nowMs;
        const zone = track.getZoneAt(sim.ps);
        propsRef.current.onSnapshot({
          elapsedSec: sim.elapsed,
          speedMph: Math.round(sim.pspeed * 1.15),
          boostCharge: Math.round(sim.boostCharge),
          boostActive: sim.boostTimer > 0,
          playerPct: Math.min(1, Math.max(0, sim.ps / FINISH_S)),
          dogPct: Math.min(1, Math.max(0, sim.ds / FINISH_S)),
          gapMeters: Math.round(sim.ps - sim.ds),
          zoneName: zone.name,
          zoneId: zone.id,
          activeTrickLabel: sim.trickLabel,
          comboCount: sim.comboCount,
          tricksLanded: sim.tricksLanded,
          score: sim.score,
          dogScore: sim.dScore,
          cameraMode: camMode,
          countdown: Math.ceil(sim.countdownTimer),
          raceWinner: sim.winner,
          playerBankDeg: bankDeg,
          isGrinding: sim.isGrinding,
          isAirborne: sim.py > 0.25,
        });
      }

      renderer.render(scene, camera);
    };

    // Frame pacing helper for software WebGL stability
    const afterDraw = (next: () => void) => {
      if (!isSoftwareGl) {
        rafId = window.requestAnimationFrame(next);
        return;
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        window.setTimeout(() => {
          if (!disposed) rafId = window.requestAnimationFrame(next);
        }, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
          gl.deleteSync(sync);
          rafId = window.requestAnimationFrame(next);
        } else {
          window.setTimeout(poll, 16);
        }
      };
      window.setTimeout(poll, 80);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      stepFrame(dt, now);
      afterDraw(tick);
    };

    stepFrame(0.016, lastNow);
    afterDraw(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      kittenRig.dispose();
      dogRig.dispose();
      currentLetterTex.dispose();
      currentBannerTex.dispose();
      envTarget.dispose();
      for (const d of disposables) {
        d.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#15181E]">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0F131A]/92 text-[#F5EFE6] text-sm font-semibold p-4">
          3D graphics context interrupted — restoring race track...
        </div>
      )}
    </div>
  );
};
