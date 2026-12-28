import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  BillboardPiece,
  BillboardStroke,
  BillboardSurfaceId,
  FreehandCapId,
  GraffitiStyleId,
  KittenId,
  PersistentProgress,
} from './game/types';

const app = initializeApp(firebaseConfig);

function createFirestoreDb() {
  try {
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreDb();
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const VALID_KITTENS: KittenId[] = ['ginger', 'tuxedo', 'calico'];
const VALID_STYLES: GraffitiStyleId[] = ['tag', 'block', 'bubble', 'wildstyle', 'oldenglish'];
const VALID_SURFACES: BillboardSurfaceId[] = ['panel', 'brick', 'rolldown'];
const VALID_CAPS: FreehandCapId[] = ['spray', 'marker', 'drip'];
const VALID_SKATE_LETTERS = ['S', 'K', 'A', 'T', 'E'] as const;

function normalizeSkateLetters(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<string>(
    raw.filter((l): l is string => typeof l === 'string' && VALID_SKATE_LETTERS.includes(l as 'S' | 'K' | 'A' | 'T' | 'E'))
  );
  return VALID_SKATE_LETTERS.filter((l) => set.has(l));
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function sanitizeProgressForCloud(
  progress: PersistentProgress,
  uid: string
) {
  const safeBank: Record<string, number> = {};
  const bankEntries = Object.entries(progress.unlockedLetterBank || {}).slice(0, 52);
  for (const [ch, cnt] of bankEntries) {
    if (typeof ch === 'string' && ch.length === 1 && typeof cnt === 'number' && cnt > 0) {
      safeBank[ch] = clampInt(cnt, 1, 999, 1);
    }
  }

  const rawStyles = Array.isArray(progress.unlockedStyles)
    ? progress.unlockedStyles.filter((s): s is GraffitiStyleId => VALID_STYLES.includes(s))
    : [];
  const dedupedStyles = Array.from(new Set<GraffitiStyleId>(['tag', ...rawStyles])).slice(0, 5);

  const safePieces: BillboardPiece[] = (Array.isArray(progress.billboardPieces)
    ? progress.billboardPieces
    : []
  )
    .slice(0, 120)
    .map((p, idx) => ({
      id: typeof p.id === 'string' ? p.id.slice(0, 64) : `gp_${idx}`,
      char: typeof p.char === 'string' ? p.char.slice(0, 1) || 'A' : 'A',
      style: VALID_STYLES.includes(p.style) ? p.style : 'tag',
      color: typeof p.color === 'string' ? p.color.slice(0, 24) : '#F97316',
      x: typeof p.x === 'number' && Number.isFinite(p.x) ? Math.max(0, Math.min(1, p.x)) : 0.5,
      y: typeof p.y === 'number' && Number.isFinite(p.y) ? Math.max(0, Math.min(1, p.y)) : 0.5,
      scale:
        typeof p.scale === 'number' && Number.isFinite(p.scale)
          ? Math.max(0.5, Math.min(2, p.scale))
          : 1,
      rotation:
        typeof p.rotation === 'number' && Number.isFinite(p.rotation)
          ? Math.max(-45, Math.min(45, p.rotation))
          : 0,
      ...(p.shadedOutline ? { shadedOutline: true } : {}),
      ...(typeof p.shadeColor === 'string' && p.shadeColor.length > 0
        ? { shadeColor: p.shadeColor.slice(0, 24) }
        : {}),
      ...(p.overlap ? { overlap: true } : {}),
      ...(typeof p.extraCanCost === 'number' && Number.isFinite(p.extraCanCost) && p.extraCanCost > 0
        ? { extraCanCost: clampInt(p.extraCanCost, 0, 10, 0) }
        : {}),
    }));

  const safeSurface: BillboardSurfaceId =
    typeof progress.billboardSurface === 'string' &&
    VALID_SURFACES.includes(progress.billboardSurface)
      ? progress.billboardSurface
      : 'panel';

  const safeStrokes: BillboardStroke[] = (Array.isArray(progress.billboardStrokes)
    ? progress.billboardStrokes
    : []
  )
    .slice(0, 80)
    .map((s, idx) => {
      const cleanPts: number[] = [];
      if (Array.isArray(s.pts)) {
        const limit = Math.min(s.pts.length, 240);
        for (let i = 0; i + 1 < limit; i += 2) {
          const px = s.pts[i];
          const py = s.pts[i + 1];
          if (typeof px === 'number' && typeof py === 'number' && Number.isFinite(px) && Number.isFinite(py)) {
            cleanPts.push(
              Math.round(Math.max(0, Math.min(1, px)) * 10000) / 10000,
              Math.round(Math.max(0, Math.min(1, py)) * 10000) / 10000
            );
          }
        }
      }
      return {
        id: typeof s.id === 'string' ? s.id.slice(0, 64) : `st_${idx}`,
        color: typeof s.color === 'string' ? s.color.slice(0, 24) : '#F97316',
        size:
          typeof s.size === 'number' && Number.isFinite(s.size)
            ? Math.max(2, Math.min(60, Math.round(s.size)))
            : 14,
        cap: VALID_CAPS.includes(s.cap) ? s.cap : 'spray',
        ...(s.under ? { under: true } : {}),
        pts: cleanPts,
      };
    })
    .filter((s) => s.pts.length >= 2);

  const safeBonusWords = (Array.isArray(progress.completedBonusWords)
    ? progress.completedBonusWords
    : []
  )
    .filter((w): w is string => typeof w === 'string' && w.length > 0 && w.length <= 24)
    .slice(0, 50);

  const selectedKitten: KittenId = VALID_KITTENS.includes(progress.selectedKitten)
    ? progress.selectedKitten
    : 'ginger';

  return {
    ownerId: uid,
    sprayCans: clampInt(progress.sprayCans, 0, 100000, 2),
    highScore: clampInt(progress.highScore, 0, 100000000, 0),
    dogHighScoreToBeat: clampInt(progress.dogHighScoreToBeat, 0, 100000000, 4200),
    currentLevel: clampInt(progress.currentLevel, 1, 999, 1),
    selectedKitten,
    unlockedLetterBank: safeBank,
    unlockedStyles: dedupedStyles,
    defeatedDogAtSkate: Boolean(progress.defeatedDogAtSkate),
    skateBestScore: clampInt(progress.skateBestScore, 0, 100000000, 0),
    skateChallengeLetters: normalizeSkateLetters(progress.skateChallengeLetters),
    skateUpgrades: {
      bearings: clampInt(progress.skateUpgrades?.bearings, 0, 3, 0),
      springs: clampInt(progress.skateUpgrades?.springs, 0, 3, 0),
      magnet: clampInt(progress.skateUpgrades?.magnet, 0, 3, 0),
    },
    billboardPieces: safePieces,
    billboardSurface: safeSurface,
    billboardStrokes: safeStrokes,
    completedBonusWords: safeBonusWords,
  };
}

export function cloudDocToProgress(data: Record<string, unknown>): PersistentProgress {
  const styles = Array.isArray(data.unlockedStyles)
    ? data.unlockedStyles.filter((s): s is GraffitiStyleId =>
        VALID_STYLES.includes(s as GraffitiStyleId)
      )
    : (['tag'] as GraffitiStyleId[]);

  const defeated = Boolean(data.defeatedDogAtSkate);
  const finalStyles =
    styles.length > 0 ? styles : (['tag'] as GraffitiStyleId[]);

  const upgradesRaw = (data.skateUpgrades as Record<string, unknown>) || {};

  return {
    sprayCans: clampInt(data.sprayCans, 0, 100000, 2),
    highScore: clampInt(data.highScore, 0, 100000000, 0),
    dogHighScoreToBeat: clampInt(data.dogHighScoreToBeat, 0, 100000000, 4200),
    currentLevel: clampInt(data.currentLevel, 1, 999, 1),
    selectedKitten: VALID_KITTENS.includes(data.selectedKitten as KittenId)
      ? (data.selectedKitten as KittenId)
      : 'ginger',
    unlockedLetterBank:
      data.unlockedLetterBank && typeof data.unlockedLetterBank === 'object'
        ? (data.unlockedLetterBank as Record<string, number>)
        : {},
    unlockedStyles: finalStyles,
    defeatedDogAtSkate: defeated,
    skateBestScore: clampInt(data.skateBestScore, 0, 100000000, 0),
    skateChallengeLetters: defeated
      ? [...VALID_SKATE_LETTERS]
      : normalizeSkateLetters(data.skateChallengeLetters),
    skateUpgrades: {
      bearings: clampInt(upgradesRaw.bearings, 0, 3, 0),
      springs: clampInt(upgradesRaw.springs, 0, 3, 0),
      magnet: clampInt(upgradesRaw.magnet, 0, 3, 0),
    },
    billboardPieces: Array.isArray(data.billboardPieces)
      ? (data.billboardPieces as BillboardPiece[])
      : [],
    billboardSurface:
      typeof data.billboardSurface === 'string' &&
      VALID_SURFACES.includes(data.billboardSurface as BillboardSurfaceId)
        ? (data.billboardSurface as BillboardSurfaceId)
        : 'panel',
    billboardStrokes: Array.isArray(data.billboardStrokes)
      ? (data.billboardStrokes as BillboardStroke[])
      : [],
    completedBonusWords: Array.isArray(data.completedBonusWords)
      ? (data.completedBonusWords as string[])
      : [],
  };
}

export function mergeProgress(
  local: PersistentProgress,
  cloud: PersistentProgress
): PersistentProgress {
  const mergedBank: Record<string, number> = { ...cloud.unlockedLetterBank };
  for (const [ch, cnt] of Object.entries(local.unlockedLetterBank)) {
    mergedBank[ch] = Math.max(mergedBank[ch] || 0, cnt);
  }

  const mergedStyles = Array.from(
    new Set<GraffitiStyleId>([...cloud.unlockedStyles, ...local.unlockedStyles])
  );

  const pieceMap = new Map<string, BillboardPiece>();
  for (const p of [...cloud.billboardPieces, ...local.billboardPieces]) {
    pieceMap.set(p.id, p);
  }

  const strokeMap = new Map<string, BillboardStroke>();
  for (const s of [...(cloud.billboardStrokes || []), ...(local.billboardStrokes || [])]) {
    strokeMap.set(s.id, s);
  }

  return {
    sprayCans: Math.max(local.sprayCans, cloud.sprayCans),
    highScore: Math.max(local.highScore, cloud.highScore),
    dogHighScoreToBeat: Math.max(local.dogHighScoreToBeat, cloud.dogHighScoreToBeat),
    currentLevel: Math.max(local.currentLevel, cloud.currentLevel),
    selectedKitten: cloud.currentLevel >= local.currentLevel ? cloud.selectedKitten : local.selectedKitten,
    unlockedLetterBank: mergedBank,
    unlockedStyles: mergedStyles,
    defeatedDogAtSkate: local.defeatedDogAtSkate || cloud.defeatedDogAtSkate,
    skateBestScore: Math.max(local.skateBestScore, cloud.skateBestScore),
    skateChallengeLetters: normalizeSkateLetters([
      ...(cloud.skateChallengeLetters || []),
      ...(local.skateChallengeLetters || []),
    ]),
    skateUpgrades: {
      bearings: Math.max(local.skateUpgrades.bearings, cloud.skateUpgrades.bearings),
      springs: Math.max(local.skateUpgrades.springs, cloud.skateUpgrades.springs),
      magnet: Math.max(local.skateUpgrades.magnet, cloud.skateUpgrades.magnet),
    },
    billboardPieces: Array.from(pieceMap.values()).slice(0, 120),
    billboardSurface: local.billboardSurface || cloud.billboardSurface || 'panel',
    billboardStrokes: Array.from(strokeMap.values()).slice(0, 80),
    completedBonusWords: Array.from(
      new Set([...cloud.completedBonusWords, ...local.completedBonusWords])
    ).slice(0, 50),
  };
}

export async function signInWithGoogleForSave(): Promise<User | null> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFromCloud(): Promise<void> {
  await signOut(auth);
}

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export function subscribeToPlayerProgress(
  uid: string,
  onData: (data: PersistentProgress | null, updatedAtMs: number | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `players/${uid}`;
  const ref = doc(db, 'players', uid);
  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null, null);
        return;
      }
      const raw = snapshot.data() as Record<string, unknown>;
      const updatedTs = raw.updatedAt instanceof Timestamp ? raw.updatedAt.toMillis() : null;
      onData(cloudDocToProgress(raw), updatedTs);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function savePlayerProgressToCloud(
  uid: string,
  progress: PersistentProgress,
  hasExistingDoc: boolean
): Promise<void> {
  const path = `players/${uid}`;
  const ref = doc(db, 'players', uid);
  const payload = sanitizeProgressForCloud(progress, uid);

  if (hasExistingDoc) {
    try {
      const { ownerId: _ignoredOwner, ...updateFields } = payload;
      void _ignoredOwner;
      await updateDoc(ref, {
        ...updateFields,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}
