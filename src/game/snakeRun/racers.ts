import * as THREE from 'three';
import { KittenSkin } from '../types';

export interface RacerRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  wheels: THREE.Mesh[];
  tail?: THREE.Mesh;
  scarf?: THREE.Mesh;
  board?: THREE.Group;
  shadow: THREE.Mesh;
  dispose: () => void;
}

function createContactShadow(radiusX: number, radiusZ: number): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, 'rgba(6, 8, 12, 0.62)');
  grad.addColorStop(0.55, 'rgba(6, 8, 12, 0.28)');
  grad.addColorStop(1, 'rgba(6, 8, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const geo = new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.04;
  return mesh;
}

function disposeGroup(root: THREE.Group) {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !seenGeo.has(mesh.geometry)) {
        seenGeo.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && !seenMat.has(m)) {
          seenMat.add(m);
          const map = (m as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial).map;
          if (map) map.dispose();
          m.dispose();
        }
      }
    }
  });
}

// Forward direction in local racer space is -Z (matches track tangent integration)
export function buildKittenRacer(skin: KittenSkin): RacerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const shadow = createContactShadow(0.75, 1.05);
  root.add(shadow);

  const furPrimaryMat = new THREE.MeshStandardMaterial({
    color: skin.furPrimary,
    roughness: 0.78,
    metalness: 0.02,
  });
  const furSecondaryMat = new THREE.MeshStandardMaterial({
    color: skin.furSecondary,
    roughness: 0.82,
    metalness: 0.02,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: skin.helmetColor,
    roughness: 0.24,
    metalness: 0.22,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: '#0D1321',
    roughness: 0.08,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const skateBootMat = new THREE.MeshStandardMaterial({
    color: skin.skateColor,
    roughness: 0.32,
    metalness: 0.25,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: skin.accentColor,
    roughness: 0.45,
    metalness: 0.12,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: '#94A3B8',
    roughness: 0.28,
    metalness: 0.82,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: '#FACC15',
    roughness: 0.38,
    metalness: 0.05,
  });
  const wheelCoreMat = new THREE.MeshStandardMaterial({
    color: '#181C24',
    roughness: 0.5,
    metalness: 0.4,
  });
  const jacketMat = new THREE.MeshStandardMaterial({
    color: '#1E242E',
    roughness: 0.65,
    metalness: 0.1,
  });

  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.065, 12);
  wheelGeo.rotateZ(Math.PI / 2);

  // Left & Right Rollerblade Skates (y=0 sits right under wheels)
  for (const side of [-1, 1] as const) {
    const skateGroup = new THREE.Group();
    skateGroup.position.set(side * 0.28, 0, side * 0.08);
    body.add(skateGroup);

    // 4 inline urethane wheels per skate
    for (let w = 0; w < 4; w++) {
      const wz = -0.34 + w * 0.225;
      const wheel = new THREE.Mesh(wheelGeo, w === 0 || w === 3 ? accentMat : wheelMat);
      wheel.position.set(0, 0.11, wz);
      wheel.castShadow = true;
      skateGroup.add(wheel);

      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 0.072, 8).rotateZ(Math.PI / 2),
        wheelCoreMat
      );
      wheel.add(hub);
      wheels.push(wheel);
    }

    // Aluminum frame rail
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.88), chassisMat);
    frame.position.set(0, 0.21, 0);
    skateGroup.add(frame);

    // Boot shell + cuff
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.66), skateBootMat);
    boot.position.set(0, 0.36, -0.02);
    boot.castShadow = true;
    skateGroup.add(boot);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.115, 0.22, 10), accentMat);
    cuff.position.set(0, 0.56, 0.06);
    skateGroup.add(cuff);

    // Leg tucked in racing stance
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.4, 6, 10), furPrimaryMat);
    leg.position.set(0, 0.84, 0.06);
    leg.rotation.x = 0.22;
    leg.castShadow = true;
    skateGroup.add(leg);
  }

  // Torso jacket (low crouch leaning forward along -Z)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.54, 8, 12), jacketMat);
  torso.position.set(0, 1.38, -0.04);
  torso.rotation.x = -0.34;
  torso.castShadow = true;
  body.add(torso);

  // Chest stripe / fur tuft
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), furSecondaryMat);
  chest.position.set(0, 1.42, -0.26);
  chest.scale.set(0.85, 0.95, 0.5);
  body.add(chest);

  // Jacket racing stripe across back (clearly readable in chase cam!)
  const backStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.06), accentMat);
  backStripe.position.set(0, 1.38, 0.28);
  backStripe.rotation.x = -0.34;
  body.add(backStripe);

  // Arms pumped for balance
  for (const side of [-1, 1] as const) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.44, 6, 10), jacketMat);
    arm.position.set(side * 0.44, 1.42, -0.05);
    arm.rotation.z = side * 0.62;
    arm.rotation.x = 0.35;
    arm.castShadow = true;
    body.add(arm);

    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), furSecondaryMat);
    paw.position.set(side * 0.62, 1.24, 0.14);
    body.add(paw);
  }

  // Streaming scarf flying behind collar
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.88), accentMat);
  scarf.position.set(0, 1.72, 0.46);
  scarf.rotation.x = 0.16;
  body.add(scarf);

  // Curled cat tail streaming backward
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.72, 6, 10), furPrimaryMat);
  tail.position.set(0, 1.16, 0.62);
  tail.rotation.x = 1.18;
  tail.castShadow = true;
  body.add(tail);

  // Head + Skate Helmet + Visor + Ears
  const head = new THREE.Group();
  head.position.set(0, 1.98, -0.26);
  body.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 14), furPrimaryMat);
  cranium.scale.set(1.06, 0.94, 1.0);
  cranium.castShadow = true;
  head.add(cranium);

  // Cheek fluff
  for (const side of [-1, 1] as const) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), furSecondaryMat);
    cheek.position.set(side * 0.23, -0.1, -0.18);
    head.add(cheek);
  }

  // Skate helmet shell (dome slightly above ears)
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.39, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmetMat
  );
  helmet.position.set(0, 0.05, 0.01);
  helmet.rotation.x = -0.12;
  helmet.castShadow = true;
  head.add(helmet);

  // Helmet racing stripe
  const hStripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.66), accentMat);
  hStripe.position.set(0, 0.34, 0.02);
  head.add(hStripe);

  // Tinted helmet visor on front (-Z)
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.37, 16, 10, Math.PI * 0.66, Math.PI * 0.68, Math.PI * 0.3, Math.PI * 0.26),
    visorMat
  );
  visor.position.set(0, 0.01, -0.02);
  head.add(visor);

  // Pointed cat ears poking cleanly through helmet notches
  const earGeo = new THREE.ConeGeometry(0.12, 0.29, 4);
  const innerEarGeo = new THREE.ConeGeometry(0.065, 0.17, 4);
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, furPrimaryMat);
    ear.position.set(side * 0.24, 0.36, 0.02);
    ear.rotation.z = -side * 0.28;
    ear.rotation.y = side * 0.22;
    ear.castShadow = true;
    head.add(ear);

    const inner = new THREE.Mesh(innerEarGeo, furSecondaryMat);
    inner.position.set(0, -0.02, -0.045);
    ear.add(inner);
  }

  return {
    root,
    body,
    head,
    wheels,
    tail,
    scarf,
    shadow,
    dispose: () => disposeGroup(root),
  };
}

// Butch the Scrap Dog rival on a chunky street skateboard
export function buildDogRacer(): RacerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const shadow = createContactShadow(0.88, 1.38);
  root.add(shadow);

  const furMat = new THREE.MeshStandardMaterial({
    color: '#9A633C',
    roughness: 0.82,
    metalness: 0.02,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: '#E7D1B3',
    roughness: 0.86,
    metalness: 0.01,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: '#F97316',
    roughness: 0.56,
    metalness: 0.08,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: '#EF4444',
    roughness: 0.45,
    metalness: 0.2,
  });
  const shadesMat = new THREE.MeshPhysicalMaterial({
    color: '#090D16',
    roughness: 0.08,
    metalness: 0.5,
    clearcoat: 1,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: '#1E293B',
    roughness: 0.92,
    metalness: 0.05,
  });
  const deckGraphicMat = new THREE.MeshStandardMaterial({
    color: '#FACC15',
    roughness: 0.45,
    metalness: 0.1,
  });
  const truckMat = new THREE.MeshStandardMaterial({
    color: '#CBD5E1',
    roughness: 0.28,
    metalness: 0.85,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: '#38BDF8',
    roughness: 0.35,
    metalness: 0.08,
  });

  // Skateboard deck group
  const board = new THREE.Group();
  body.add(board);

  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.11, 14);
  wheelGeo.rotateZ(Math.PI / 2);

  for (const tz of [-0.72, 0.72]) {
    const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.11), truckMat);
    hanger.position.set(0, 0.17, tz);
    board.add(hanger);

    for (const wx of [-0.42, 0.42]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(wx, 0.14, tz);
      wheel.castShadow = true;
      board.add(wheel);
      wheels.push(wheel);
    }
  }

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.075, 2.05), deckMat);
  deck.position.set(0, 0.26, 0);
  deck.castShadow = true;
  board.add(deck);

  const deckBottom = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.03, 1.55), deckGraphicMat);
  deckBottom.position.set(0, 0.215, 0);
  board.add(deckBottom);

  // Kicked nose & tail
  for (const dir of [-1, 1]) {
    const kick = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.07, 0.38), deckMat);
    kick.position.set(0, 0.32, dir * 1.14);
    kick.rotation.x = dir * -0.34;
    board.add(kick);
  }

  // Stocky legs crouched on deck
  for (const side of [-1, 1] as const) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.34, 6, 10), furMat);
    leg.position.set(side * 0.2, 0.62, side * 0.42);
    leg.rotation.x = side * 0.12;
    leg.castShadow = true;
    body.add(leg);
  }

  // Chunky torso + orange safety vest
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.62, 8, 14), furMat);
  torso.position.set(0, 1.24, 0.02);
  torso.rotation.x = -0.38;
  torso.castShadow = true;
  body.add(torso);

  const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.46, 0.66, 14), vestMat);
  vest.position.set(0, 1.26, 0.02);
  vest.rotation.x = -0.38;
  vest.castShadow = true;
  body.add(vest);

  // Reflective stripe across vest back
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.11, 0.06),
    new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.32, metalness: 0.2 })
  );
  stripe.position.set(0, 1.38, 0.42);
  stripe.rotation.x = -0.38;
  body.add(stripe);

  // Arms out for carving balance
  for (const side of [-1, 1] as const) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.46, 6, 10), furMat);
    arm.position.set(side * 0.56, 1.3, -0.05);
    arm.rotation.z = side * 0.72;
    arm.castShadow = true;
    body.add(arm);
  }

  // Collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.065, 8, 16), collarMat);
  collar.position.set(0, 1.66, -0.2);
  collar.rotation.x = Math.PI / 2 - 0.3;
  body.add(collar);

  // Wagging tail
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.48, 6, 8), furMat);
  tail.position.set(0, 1.05, 0.66);
  tail.rotation.x = 1.05;
  body.add(tail);

  // Dog Head + Snout + Floppy Ears + Sunglasses
  const head = new THREE.Group();
  head.position.set(0, 1.88, -0.32);
  body.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 14), furMat);
  skull.scale.set(1.06, 0.96, 1.04);
  skull.castShadow = true;
  head.add(skull);

  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.42), bellyMat);
  muzzle.position.set(0, -0.08, -0.36);
  head.add(muzzle);

  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.22, metalness: 0.1 })
  );
  nose.position.set(0, -0.01, -0.58);
  head.add(nose);

  // Sunglasses across brow
  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.16, 0.14), shadesMat);
  shades.position.set(0, 0.09, -0.33);
  head.add(shades);

  // Floppy ears
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.22), furMat);
    ear.position.set(side * 0.38, -0.02, 0.04);
    ear.rotation.z = side * 0.42;
    ear.rotation.x = 0.2;
    ear.castShadow = true;
    head.add(ear);
  }

  return {
    root,
    body,
    head,
    wheels,
    tail,
    board,
    shadow,
    dispose: () => disposeGroup(root),
  };
}
