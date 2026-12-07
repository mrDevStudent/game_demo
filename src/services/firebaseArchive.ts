import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ArchiveStatus,
  AvatarGender,
  GenderOption,
  Part4SurveyAnswer,
  ParticipantAccount,
  PreSimulationAnswer,
  PreSimulationResult,
  QuestArchiveRecord,
  QuestionnaireAnswer,
  QuestResult,
  RoomId,
  SimulationStage,
  SpatialSample,
  SubmissionStageStatus,
  TelemetryEvent,
} from '../types';
import { PendingSyncItem } from './offlineSafetyNet';
import { calculatePreScorePercent } from '../data/questionnaires';

const app = initializeApp(firebaseConfig);
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = getAuth(app);

export async function wakeFirestoreNetwork(): Promise<void> {
  try {
    await enableNetwork(db);
  } catch {
    // Ignore if network wake-up is unsupported or already active
  }
}

export const ADMIN_EMAILS: readonly string[] = [
  'boringassworld@gmail.com',
  'emmanuelroberttenorio@gmail.com',
  'tenoriovenusirish@gmail.com',
  'ashleysurnit@gmail.com',
  'ciaraaneorticio@gmail.com',
  'johnerictabigue@gmail.com',
  'febietangalin177@gmail.com',
];
const COLLECTION_NAME = 'questSubmissions';
const ACCOUNTS_COLLECTION = 'participantAccounts';
const APP_CONFIG_COLLECTION = 'appConfig';
const SYNC_RECOVERY_COLLECTION = 'syncRecoveryQueue';
const SIMULATION_MODE_DOC_ID = 'simulationMode';

export interface SimulationModeMeta {
  updatedBy?: string;
  updatedAtMs?: number;
  lockedSections?: string[];
}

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
  path: string | null,
  options?: { quiet?: boolean }
): never {
  if (error instanceof Error && error.message.startsWith('{')) {
    try {
      const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
      if (parsed && typeof parsed === 'object' && 'operationType' in parsed && 'authInfo' in parsed) {
        throw error;
      }
    } catch (rethrowOrParseErr) {
      if (rethrowOrParseErr === error) throw error;
    }
  }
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
  if (!options?.quiet) {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInAdminWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified || !user.email) return false;
  const normalized = user.email.trim().toLowerCase();
  if (ADMIN_EMAILS.includes(normalized)) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

function normalizeLockedSections(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 60);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 50) break;
  }
  return out;
}

export function subscribeSimulationMode(
  onUpdate: (stage: SimulationStage, meta?: SimulationModeMeta) => void,
  onReady?: () => void
): () => void {
  const ref = doc(db, APP_CONFIG_COLLECTION, SIMULATION_MODE_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate('pre', { lockedSections: [] });
      } else {
        const data = snap.data();
        const stage: SimulationStage = data.activeStage === 'post' ? 'post' : 'pre';
        const lockedSections = normalizeLockedSections(data.lockedSections);
        try {
          window.localStorage.setItem('campus_quest_stage_mode_v1', stage);
          window.localStorage.setItem(
            'campus_quest_locked_sections_v1',
            JSON.stringify(lockedSections)
          );
        } catch {
          // Ignore storage error
        }
        onUpdate(stage, {
          updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
          updatedAtMs: data.updatedAt ? toMillis(data.updatedAt) : undefined,
          lockedSections,
        });
      }
      onReady?.();
    },
    () => {
      let cached: SimulationStage = 'pre';
      let cachedLocked: string[] = [];
      try {
        if (window.localStorage.getItem('campus_quest_stage_mode_v1') === 'post') {
          cached = 'post';
        }
        const rawLocked = window.localStorage.getItem('campus_quest_locked_sections_v1');
        if (rawLocked) {
          cachedLocked = normalizeLockedSections(JSON.parse(rawLocked));
        }
      } catch {
        // Ignore storage error
      }
      onUpdate(cached, { lockedSections: cachedLocked });
      onReady?.();
    }
  );
}

export async function setActiveSimulationStage(
  stage: SimulationStage,
  adminEmail: string,
  lockedSections?: string[]
): Promise<void> {
  const cleanStage: SimulationStage = stage === 'post' ? 'post' : 'pre';
  const cleanEmail = adminEmail.trim().slice(0, 160);
  const path = `${APP_CONFIG_COLLECTION}/${SIMULATION_MODE_DOC_ID}`;
  try {
    let nextLocked = lockedSections !== undefined ? normalizeLockedSections(lockedSections) : undefined;
    if (nextLocked === undefined) {
      const existingSnap = await getDoc(doc(db, APP_CONFIG_COLLECTION, SIMULATION_MODE_DOC_ID));
      nextLocked = existingSnap.exists()
        ? normalizeLockedSections(existingSnap.data().lockedSections)
        : [];
    }
    await setDoc(doc(db, APP_CONFIG_COLLECTION, SIMULATION_MODE_DOC_ID), {
      activeStage: cleanStage,
      lockedSections: nextLocked,
      updatedBy: cleanEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setLockedSectionsConfig(
  lockedSections: string[],
  activeStage: SimulationStage,
  adminEmail: string
): Promise<void> {
  const cleanStage: SimulationStage = activeStage === 'post' ? 'post' : 'pre';
  const cleanSections = normalizeLockedSections(lockedSections);
  const cleanEmail = adminEmail.trim().slice(0, 160);
  const path = `${APP_CONFIG_COLLECTION}/${SIMULATION_MODE_DOC_ID}`;
  try {
    await setDoc(doc(db, APP_CONFIG_COLLECTION, SIMULATION_MODE_DOC_ID), {
      activeStage: cleanStage,
      lockedSections: cleanSections,
      updatedBy: cleanEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function normalizeParticipantName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function sha256HexFallback(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

export async function computeParticipantAccountKey(name: string): Promise<string> {
  const normalized = normalizeParticipantName(name);
  let hex = '';
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    const encoded = new TextEncoder().encode(normalized);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } else {
    hex = sha256HexFallback(normalized);
  }
  return `acc_${hex.slice(0, 32)}`;
}

function downsampleSpatialSamples(raw: [number, number, number][]): SpatialSample[] {
  if (!Array.isArray(raw)) return [];
  const maxItems = 1400;
  const toSample = (entry: [number, number, number]): SpatialSample => {
    const [t, x, z] = Array.isArray(entry) ? entry : [0, 0, 0];
    const tNum = Number(t);
    const xNum = Number(x);
    const zNum = Number(z);
    return {
      t: Number.isFinite(tNum) ? Math.max(0, Math.round(tNum)) : 0,
      x: Number.isFinite(xNum) ? +xNum.toFixed(2) : 0,
      z: Number.isFinite(zNum) ? +zNum.toFixed(2) : 0,
    };
  };
  if (raw.length <= maxItems) {
    return raw.map(toSample);
  }
  const stride = Math.ceil(raw.length / maxItems);
  const out: SpatialSample[] = [];
  for (let i = 0; i < raw.length; i += stride) {
    out.push(toSample(raw[i]));
  }
  return out;
}

function normalizeGender(raw: unknown): GenderOption {
  if (raw === 'male') return 'male';
  if (raw === 'other') return 'other';
  return 'female';
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function docToParticipantAccount(
  data: Record<string, unknown>,
  fallbackKey: string
): ParticipantAccount {
  const demo = (data.demographics ?? {}) as Record<string, unknown>;
  return {
    accountKey: String(data.accountKey ?? fallbackKey),
    participant: String(data.participant ?? ''),
    submissionId: String(data.submissionId ?? ''),
    demographics: {
      name: String(demo.name ?? ''),
      age: Number(demo.age ?? 18),
      gender: normalizeGender(demo.gender),
      genderOther: String(demo.genderOther ?? ''),
      section: String(demo.section ?? ''),
      consented: Boolean(demo.consented),
      consentTimestamp: String(demo.consentTimestamp ?? ''),
    },
    character: data.character === 'male' ? 'male' : 'female',
    preScorePercent: Number(data.preScorePercent ?? 0),
    preAnsweredCount: Number(data.preAnsweredCount ?? 20),
    preDurationMs: Number(data.preDurationMs ?? 0),
    postCompleted: Boolean(data.postCompleted),
    archiveStatus: data.archiveStatus === 'archived' ? 'archived' : 'active',
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export async function lookupParticipantAccount(
  name: string,
  options?: { includeArchived?: boolean }
): Promise<ParticipantAccount | null> {
  const normalized = normalizeParticipantName(name);
  if (!normalized) return null;
  const accountKey = await computeParticipantAccountKey(normalized);
  const path = `${ACCOUNTS_COLLECTION}/${accountKey}`;
  try {
    const snap = await getDoc(doc(db, ACCOUNTS_COLLECTION, accountKey));
    if (!snap.exists()) return null;
    const account = docToParticipantAccount(snap.data(), accountKey);
    if (!options?.includeArchived && account.archiveStatus === 'archived') {
      return null;
    }
    return account;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listParticipantAccounts(): Promise<ParticipantAccount[]> {
  const q = query(
    collection(db, ACCOUNTS_COLLECTION),
    where('preAnsweredCount', '==', 20),
    limit(1000)
  );
  try {
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => docToParticipantAccount(d.data(), d.id))
      .filter((acc) => acc.archiveStatus !== 'archived')
      .sort((a, b) =>
        a.demographics.name.localeCompare(b.demographics.name, undefined, {
          sensitivity: 'base',
        })
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ACCOUNTS_COLLECTION);
  }
}

export async function savePreSimulationAccount(
  preResult: PreSimulationResult,
  options?: { quiet?: boolean }
): Promise<void> {
  const cleanParticipant = normalizeParticipantCodeForRule(preResult.participant);
  const accountKey = preResult.accountKey;
  const submissionId = preResult.submissionId;
  const path = `${COLLECTION_NAME}/${submissionId}`;

  const gender = normalizeGender(preResult.demographics.gender);
  const genderOther =
    gender === 'other'
      ? (preResult.demographics.genderOther || 'Unspecified').trim().slice(0, 60)
      : '';
  const demographicsPayload = {
    name: preResult.demographics.name.trim().slice(0, 80) || 'Unnamed',
    age: Math.min(99, Math.max(7, Math.round(preResult.demographics.age || 18))),
    gender,
    genderOther,
    section: (preResult.demographics.section || 'Unspecified').trim().slice(0, 60),
    consented: true,
    consentTimestamp: (
      preResult.demographics.consentTimestamp || new Date().toISOString()
    ).slice(0, 40),
  };
  const avatar: AvatarGender = preResult.character === 'male' ? 'male' : 'female';
  const cleanPreDuration = Math.min(7200000, Math.max(0, Math.round(preResult.preDurationMs || 0)));
  const cleanPreScore = Math.min(100, Math.max(0, Math.round(preResult.preScorePercent)));

  const batch = writeBatch(db);

  batch.set(doc(db, ACCOUNTS_COLLECTION, accountKey), {
    accountKey,
    participant: cleanParticipant,
    submissionId,
    demographics: demographicsPayload,
    character: avatar,
    preScorePercent: cleanPreScore,
    preAnsweredCount: 20,
    preDurationMs: cleanPreDuration,
    postCompleted: false,
    archiveStatus: 'active' as ArchiveStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, COLLECTION_NAME, submissionId), {
    accountKey,
    stageStatus: 'pre_completed' as SubmissionStageStatus,
    participant: cleanParticipant,
    demographics: demographicsPayload,
    character: avatar,
    durationMs: 0,
    preDurationMs: cleanPreDuration,
    totalAnswered: 0,
    roomOrder: [],
    preAnswers: preResult.preAnswers.slice(0, 20),
    answers: [],
    moveTimeMs: 0,
    events: [],
    samples: [],
    archiveStatus: 'active' as ArchiveStatus,
    adminNotes: '',
    editedBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    void markCloudRecoveryResolved(submissionId, 'pre', 'resolved');
  } catch (error) {
    let diagnostic: string | null = null;
    try {
      const existingSnap = await getDocFromServer(doc(db, ACCOUNTS_COLLECTION, accountKey));
      if (existingSnap.exists()) {
        const d = existingSnap.data();
        if (d.submissionId === submissionId) {
          void markCloudRecoveryResolved(submissionId, 'pre', 'resolved');
          return;
        }
        diagnostic = `Duplicate name "${demographicsPayload.name}" already registered under code ${String(d.participant ?? '?')} (${String(d.submissionId ?? '?')}).`;
      } else if (preResult.preAnswers.length !== 20) {
        diagnostic = `Incomplete Pre-Simulation: ${preResult.preAnswers.length}/20 items answered.`;
      }
    } catch {
      // Ignore verification lookup error and fall back to original write error
    }
    if (diagnostic) {
      handleFirestoreError(new Error(diagnostic), OperationType.WRITE, path, options);
    }
    handleFirestoreError(error, OperationType.WRITE, path, options);
  }
}

function sanitizeEvents(raw: TelemetryEvent[]): TelemetryEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 500).map((ev) => {
    const tNum = Number(ev?.t);
    const clean: TelemetryEvent = {
      t: Number.isFinite(tNum) ? Math.max(0, Math.round(tNum)) : 0,
      type: String(ev?.type ?? 'event'),
    };
    if (ev?.roomId !== undefined) clean.roomId = ev.roomId;
    if (ev?.questionId !== undefined) clean.questionId = ev.questionId;
    if (ev?.selectedOption !== undefined) clean.selectedOption = ev.selectedOption;
    if (ev?.character !== undefined) clean.character = ev.character;
    if (ev?.gender !== undefined) clean.gender = ev.gender;
    if (typeof ev?.section === 'string' && ev.section.trim().length > 0) {
      clean.section = ev.section.trim().slice(0, 60);
    }
    return clean;
  });
}

function sanitizeRoomOrder(
  rawOrder: RoomId[] | undefined,
  answers: QuestionnaireAnswer[]
): RoomId[] {
  const fromRaw = Array.isArray(rawOrder)
    ? rawOrder.filter((r): r is RoomId => typeof r === 'string' && r.trim().length > 0)
    : [];
  const base =
    fromRaw.length > 0
      ? fromRaw
      : Array.from(
          new Set(
            (Array.isArray(answers) ? answers : [])
              .map((a) => a?.roomId)
              .filter((r): r is RoomId => typeof r === 'string' && r.trim().length > 0)
          )
        );
  return base.slice(0, 4);
}

function sanitizePostAnswers(raw: QuestionnaireAnswer[]): QuestionnaireAnswer[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).map((a, idx) => {
    const patientIndexNum = Number(a?.patientIndex);
    const responseTimeNum = Number(a?.responseTimeMs);
    const answeredAtNum = Number(a?.answeredAtMs);
    return {
      questionId: String(a?.questionId ?? `q_${idx + 1}`),
      roomId: (a?.roomId ?? 'classroom') as RoomId,
      roomName: String(a?.roomName ?? ''),
      patientIndex: Number.isFinite(patientIndexNum) ? Math.max(0, Math.round(patientIndexNum)) : idx,
      patientName: String(a?.patientName ?? ''),
      selectedOption: (a?.selectedOption ?? 'A') as QuestionnaireAnswer['selectedOption'],
      selectedText: String(a?.selectedText ?? ''),
      responseTimeMs: Number.isFinite(responseTimeNum) ? Math.max(0, Math.round(responseTimeNum)) : 0,
      answeredAtMs: Number.isFinite(answeredAtNum) ? Math.max(0, Math.round(answeredAtNum)) : 0,
    };
  });
}

function sanitizeSurveyResponses(raw: Part4SurveyAnswer[] | undefined): Part4SurveyAnswer[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).map((s, idx) => {
    const itemNum = Number(s?.itemNumber);
    const ratingNum = Number(s?.rating);
    const safeRating = (
      Number.isFinite(ratingNum) ? Math.min(5, Math.max(1, Math.round(ratingNum))) : 3
    ) as Part4SurveyAnswer['rating'];
    return {
      questionId: String(s?.questionId ?? `part4_${idx + 1}`),
      itemNumber: Number.isFinite(itemNum) ? Math.max(1, Math.round(itemNum)) : idx + 1,
      sectionId: (s?.sectionId ?? 'CE') as Part4SurveyAnswer['sectionId'],
      sectionTitle: String(s?.sectionTitle ?? ''),
      rating: safeRating,
      ratingLabel: String(s?.ratingLabel ?? ''),
    };
  });
}

function buildDemographicsPayload(demo: {
  name: string;
  age: number;
  gender: GenderOption;
  genderOther?: string;
  section: string;
  consentTimestamp?: string;
}) {
  const gender = normalizeGender(demo.gender);
  const genderOther =
    gender === 'other' ? (demo.genderOther || 'Unspecified').trim().slice(0, 60) : '';
  const ts = (demo.consentTimestamp || '').trim();
  return {
    name: (demo.name || '').trim().slice(0, 80) || 'Unnamed',
    age: Math.min(99, Math.max(7, Math.round(Number(demo.age) || 18))),
    gender,
    genderOther,
    section: (demo.section || 'Unspecified').trim().slice(0, 60) || 'Unspecified',
    consented: true,
    consentTimestamp: (ts.length >= 10 ? ts : new Date().toISOString()).slice(0, 40),
  };
}

function inspectDemographicsIssue(d: unknown): string | null {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return 'demographics is missing or invalid';
  const obj = d as Record<string, unknown>;
  const allowed = new Set([
    'name',
    'age',
    'gender',
    'genderOther',
    'section',
    'consented',
    'consentTimestamp',
  ]);
  for (const k of Object.keys(obj)) {
    if (!allowed.has(k)) return `unexpected demographics field "${k}"`;
  }
  if (typeof obj.name !== 'string' || obj.name.length < 1 || obj.name.length > 80) {
    return 'demographics.name invalid';
  }
  if (typeof obj.age !== 'number' || !Number.isFinite(obj.age) || obj.age < 7 || obj.age > 99) {
    return `demographics.age invalid (${String(obj.age)})`;
  }
  if (obj.gender !== 'female' && obj.gender !== 'male' && obj.gender !== 'other') {
    return `demographics.gender invalid (${String(obj.gender)})`;
  }
  if ('genderOther' in obj && (typeof obj.genderOther !== 'string' || obj.genderOther.length > 60)) {
    return `demographics.genderOther invalid (${typeof obj.genderOther})`;
  }
  if (
    obj.gender === 'other' &&
    (typeof obj.genderOther !== 'string' || obj.genderOther.length < 1 || obj.genderOther.length > 60)
  ) {
    return 'demographics.genderOther invalid for other gender';
  }
  if (typeof obj.section !== 'string' || obj.section.length < 1 || obj.section.length > 60) {
    return 'demographics.section invalid';
  }
  if (obj.consented !== true) return 'demographics.consented is not true';
  if (
    typeof obj.consentTimestamp !== 'string' ||
    obj.consentTimestamp.length < 10 ||
    obj.consentTimestamp.length > 40
  ) {
    return `demographics.consentTimestamp invalid (${String(obj.consentTimestamp)})`;
  }
  return null;
}

const ALLOWED_SUBMISSION_KEYS = new Set([
  'accountKey',
  'stageStatus',
  'participant',
  'demographics',
  'character',
  'durationMs',
  'preDurationMs',
  'surveyDurationMs',
  'totalAnswered',
  'roomOrder',
  'preAnswers',
  'answers',
  'surveyResponses',
  'distance',
  'moveTimeMs',
  'events',
  'samples',
  'archiveStatus',
  'adminNotes',
  'editedBy',
  'createdAt',
  'updatedAt',
]);

const ALLOWED_PARTICIPANT_ACCOUNT_KEYS = new Set([
  'accountKey',
  'participant',
  'submissionId',
  'demographics',
  'character',
  'preScorePercent',
  'preAnsweredCount',
  'preDurationMs',
  'postCompleted',
  'archiveStatus',
  'createdAt',
  'updatedAt',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function inspectParticipantAccountDoc(
  acc: Record<string, unknown>,
  expectedAccountKey: string,
  expectedSubmissionId: string
): string | null {
  const extraKeys = Object.keys(acc).filter((k) => !ALLOWED_PARTICIPANT_ACCOUNT_KEYS.has(k));
  if (extraKeys.length > 0) {
    return `Account has disallowed field(s): ${extraKeys.join(', ')}.`;
  }
  if (acc.archiveStatus === 'archived') {
    return `Account is archived on server. Restore it in Admin Dashboard to sync.`;
  }
  if (acc.archiveStatus !== undefined && acc.archiveStatus !== 'active') {
    return `Account archiveStatus is "${String(acc.archiveStatus)}".`;
  }
  if (acc.accountKey !== expectedAccountKey || !/^acc_[a-f0-9]{32}$/.test(String(acc.accountKey ?? ''))) {
    return `Account key mismatch (${String(acc.accountKey ?? 'missing')}).`;
  }
  if (
    typeof acc.participant !== 'string' ||
    acc.participant.length < 6 ||
    acc.participant.length > 12 ||
    !/^[A-Z0-9]+$/.test(acc.participant)
  ) {
    return `Account participant code invalid (${String(acc.participant ?? 'missing')}).`;
  }
  if (acc.submissionId !== expectedSubmissionId) {
    return `Account submission ID mismatch: server has ${String(acc.submissionId ?? 'none')}, queue has ${expectedSubmissionId}.`;
  }
  if (acc.postCompleted === true) {
    return `Account already marked Post-Completed on server under ${String(acc.submissionId ?? '?')}.`;
  }
  if (acc.postCompleted !== false) {
    return `Account postCompleted is ${String(acc.postCompleted ?? 'missing')}.`;
  }
  if (acc.character !== 'female' && acc.character !== 'male') {
    return `Account character is invalid (${String(acc.character ?? 'missing')}).`;
  }
  if (
    typeof acc.preScorePercent !== 'number' ||
    !Number.isFinite(acc.preScorePercent) ||
    acc.preScorePercent < 0 ||
    acc.preScorePercent > 100
  ) {
    return `Account preScorePercent out of range (${String(acc.preScorePercent ?? 'missing')}).`;
  }
  if (acc.preAnsweredCount !== 20) {
    return `Account preAnsweredCount is ${String(acc.preAnsweredCount ?? 'missing')} instead of 20.`;
  }
  if (
    typeof acc.preDurationMs !== 'number' ||
    !Number.isFinite(acc.preDurationMs) ||
    acc.preDurationMs < 0 ||
    acc.preDurationMs > 7200000
  ) {
    return `Account preDurationMs out of range (${String(acc.preDurationMs ?? 'missing')}).`;
  }
  if (!(acc.createdAt instanceof Timestamp)) {
    return `Account is missing valid server createdAt timestamp.`;
  }
  const demoIssue = inspectDemographicsIssue(acc.demographics);
  if (demoIssue) {
    return `Account ${demoIssue}.`;
  }
  return null;
}

export function inspectExistingSubmissionIssues(
  s: Record<string, unknown>,
  account: ParticipantAccount,
  checkStage2Fields: boolean
): string | null {
  const extraKeys = Object.keys(s).filter((k) => !ALLOWED_SUBMISSION_KEYS.has(k));
  if (extraKeys.length > 0) {
    return `Submission has disallowed legacy field(s): ${extraKeys.join(', ')}.`;
  }
  if (!(s.createdAt instanceof Timestamp)) {
    return 'Submission is missing valid server createdAt timestamp.';
  }
  if (
    typeof s.participant !== 'string' ||
    s.participant.length < 6 ||
    s.participant.length > 12 ||
    !/^[A-Z0-9]+$/.test(s.participant)
  ) {
    return `Submission participant code invalid (${String(s.participant ?? 'none')}).`;
  }
  if (s.participant !== account.participant) {
    return `Submission participant code (${s.participant}) does not match ${account.participant}.`;
  }
  if (s.accountKey !== account.accountKey || !/^acc_[a-f0-9]{32}$/.test(String(s.accountKey ?? ''))) {
    return `Submission accountKey (${String(s.accountKey ?? 'none')}) does not match ${account.accountKey}.`;
  }
  if (s.stageStatus === 'completed') {
    return `Submission (${account.submissionId}) is already marked completed on server.`;
  }
  if (checkStage2Fields && s.stageStatus !== 'pre_completed') {
    return `Submission stageStatus is "${String(s.stageStatus ?? 'missing')}" instead of "pre_completed". Use Force Sync (Admin) to recover.`;
  }
  if (s.archiveStatus === 'archived') {
    return `Submission (${account.submissionId}) is archived on server.`;
  }
  if (s.archiveStatus !== 'active') {
    return `Submission archiveStatus is "${String(s.archiveStatus ?? 'missing')}".`;
  }
  if (typeof s.adminNotes !== 'string' || s.adminNotes.length > 1000) {
    return 'Submission adminNotes is missing or exceeds 1000 characters.';
  }
  if (typeof s.editedBy !== 'string' || s.editedBy.length > 160) {
    return 'Submission editedBy is missing or exceeds 160 characters.';
  }
  if (s.character !== 'female' && s.character !== 'male') {
    return `Submission character invalid (${String(s.character ?? 'missing')}).`;
  }
  const demoIssue = inspectDemographicsIssue(s.demographics);
  if (demoIssue) {
    return `Submission ${demoIssue}.`;
  }
  if (
    s.preDurationMs !== undefined &&
    (typeof s.preDurationMs !== 'number' ||
      !Number.isFinite(s.preDurationMs) ||
      s.preDurationMs < 0 ||
      s.preDurationMs > 7200000)
  ) {
    return `Submission preDurationMs out of range (${String(s.preDurationMs)}).`;
  }
  if (
    s.preAnswers !== undefined &&
    (!Array.isArray(s.preAnswers) ||
      s.preAnswers.length > 20 ||
      (s.preAnswers.length > 0 && !isPlainObject(s.preAnswers[0])))
  ) {
    return `Submission preAnswers invalid (${Array.isArray(s.preAnswers) ? s.preAnswers.length : typeof s.preAnswers}).`;
  }
  if (
    s.distance !== undefined &&
    (typeof s.distance !== 'number' || !Number.isFinite(s.distance) || s.distance < 0 || s.distance > 50000)
  ) {
    return `Submission distance out of range (${String(s.distance)}).`;
  }
  if (
    s.surveyDurationMs !== undefined &&
    (typeof s.surveyDurationMs !== 'number' ||
      !Number.isFinite(s.surveyDurationMs) ||
      s.surveyDurationMs < 0 ||
      s.surveyDurationMs > 7200000)
  ) {
    return `Submission surveyDurationMs out of range (${String(s.surveyDurationMs)}).`;
  }
  if (
    s.surveyResponses !== undefined &&
    (!Array.isArray(s.surveyResponses) ||
      s.surveyResponses.length > 20 ||
      (s.surveyResponses.length > 0 && !isPlainObject(s.surveyResponses[0])))
  ) {
    return `Submission surveyResponses invalid (${Array.isArray(s.surveyResponses) ? s.surveyResponses.length : typeof s.surveyResponses}).`;
  }
  return null;
}

export function inspectArchiveRecordIssues(record: QuestArchiveRecord): string | null {
  if (record.archiveStatus === 'archived') {
    return 'Archived on server (restore to sync)';
  }
  if (!/^[A-Z0-9]{6,12}$/.test(record.participant)) {
    return `Invalid participant code "${record.participant}"`;
  }
  if (!record.accountKey || !/^acc_[a-f0-9]{32}$/.test(record.accountKey)) {
    return `Missing/invalid accountKey on server record`;
  }
  const demoIssue = inspectDemographicsIssue(record.demographics);
  if (demoIssue) {
    return demoIssue;
  }
  if (record.preDurationMs < 0 || record.preDurationMs > 7200000) {
    return `Invalid preDurationMs (${record.preDurationMs})`;
  }
  if (record.preAnswers.length > 20) {
    return `preAnswers exceeds 20 items (${record.preAnswers.length})`;
  }
  if (record.adminNotes.length > 1000 || record.editedBy.length > 160) {
    return `adminNotes or editedBy exceeds max length`;
  }
  return null;
}

const REQUIRED_SUBMISSION_KEYS = [
  'participant',
  'demographics',
  'character',
  'durationMs',
  'totalAnswered',
  'roomOrder',
  'answers',
  'moveTimeMs',
  'events',
  'samples',
  'archiveStatus',
  'adminNotes',
  'editedBy',
  'createdAt',
  'updatedAt',
] as const;

function inspectMergedSubmissionRuleIssues(
  merged: Record<string, unknown>,
  existingData: Record<string, unknown>,
  expectedEmail: string
): string | null {
  for (const reqKey of REQUIRED_SUBMISSION_KEYS) {
    if (!(reqKey in merged)) {
      return `Merged submission missing required field "${reqKey}".`;
    }
  }
  const extraKeys = Object.keys(merged).filter((k) => !ALLOWED_SUBMISSION_KEYS.has(k));
  if (extraKeys.length > 0) {
    return `Merged submission has disallowed field(s): ${extraKeys.join(', ')}.`;
  }
  if (
    'accountKey' in merged &&
    (typeof merged.accountKey !== 'string' || !/^acc_[a-f0-9]{32}$/.test(merged.accountKey))
  ) {
    return `Merged accountKey invalid (${String(merged.accountKey)}).`;
  }
  if (merged.stageStatus !== 'completed') {
    return `Merged stageStatus invalid (${String(merged.stageStatus)}).`;
  }
  const existingParticipantValid =
    typeof existingData.participant === 'string' &&
    /^[A-Z0-9]{6,12}$/.test(existingData.participant);
  if (
    typeof merged.participant !== 'string' ||
    !/^[A-Z0-9]{6,12}$/.test(merged.participant) ||
    (existingParticipantValid && merged.participant !== existingData.participant)
  ) {
    return `Merged participant mismatch (${String(merged.participant)} vs ${String(existingData.participant)}).`;
  }
  const demoIssue = inspectDemographicsIssue(merged.demographics);
  if (demoIssue) {
    return `Merged ${demoIssue}.`;
  }
  if (merged.character !== 'female' && merged.character !== 'male') {
    return `Merged character invalid (${String(merged.character)}).`;
  }
  for (const numKey of ['durationMs', 'preDurationMs', 'surveyDurationMs', 'moveTimeMs'] as const) {
    if (numKey in merged) {
      const val = merged[numKey];
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 7200000) {
        return `Merged ${numKey} out of range (${String(val)}).`;
      }
    }
  }
  if (
    typeof merged.totalAnswered !== 'number' ||
    !Number.isFinite(merged.totalAnswered) ||
    merged.totalAnswered < 0 ||
    merged.totalAnswered > 20
  ) {
    return `Merged totalAnswered out of range (${String(merged.totalAnswered)}).`;
  }
  if (
    !Array.isArray(merged.roomOrder) ||
    merged.roomOrder.length > 4 ||
    (merged.roomOrder.length > 0 && typeof merged.roomOrder[0] !== 'string')
  ) {
    return `Merged roomOrder invalid.`;
  }
  for (const listCheck of [
    { key: 'preAnswers', max: 20, optional: true },
    { key: 'answers', max: 20, optional: false },
    { key: 'surveyResponses', max: 20, optional: true },
    { key: 'events', max: 500, optional: false },
    { key: 'samples', max: 1500, optional: false },
  ] as const) {
    if (listCheck.key in merged) {
      const val = merged[listCheck.key];
      if (
        !Array.isArray(val) ||
        val.length > listCheck.max ||
        (val.length > 0 && !isPlainObject(val[0]))
      ) {
        return `Merged ${listCheck.key} invalid (${Array.isArray(val) ? val.length : typeof val}).`;
      }
    } else if (!listCheck.optional) {
      return `Merged ${listCheck.key} missing.`;
    }
  }
  if (
    'distance' in merged &&
    (typeof merged.distance !== 'number' ||
      !Number.isFinite(merged.distance) ||
      merged.distance < 0 ||
      merged.distance > 50000)
  ) {
    return `Merged distance invalid (${String(merged.distance)}).`;
  }
  if (merged.archiveStatus !== 'active' && merged.archiveStatus !== 'archived') {
    return `Merged archiveStatus invalid (${String(merged.archiveStatus)}).`;
  }
  if (typeof merged.adminNotes !== 'string' || merged.adminNotes.length > 1000) {
    return `Merged adminNotes invalid.`;
  }
  if (
    typeof merged.editedBy !== 'string' ||
    merged.editedBy.length > 160 ||
    merged.editedBy.toLowerCase() !== expectedEmail.toLowerCase()
  ) {
    return `Merged editedBy (${String(merged.editedBy)}) does not match signed-in admin (${expectedEmail}).`;
  }
  const existingCreatedAtValid = existingData.createdAt instanceof Timestamp;
  if (
    !(merged.createdAt instanceof Timestamp) ||
    (existingCreatedAtValid && merged.createdAt !== existingData.createdAt)
  ) {
    return `Merged createdAt missing or mutated.`;
  }
  return null;
}

export async function savePostSimulationForAccount(
  result: QuestResult,
  account: ParticipantAccount,
  options?: { quiet?: boolean }
): Promise<string> {
  const path = `${COLLECTION_NAME}/${account.submissionId}`;
  const avatar: AvatarGender = result.character === 'male' ? 'male' : 'female';
  const safeDuration = Number.isFinite(Number(result.durationMs))
    ? Math.min(7200000, Math.max(0, Math.round(Number(result.durationMs))))
    : 0;
  const safeMoveTime = Number.isFinite(Number(result.moveTimeMs))
    ? Math.min(7200000, Math.max(0, Math.round(Number(result.moveTimeMs))))
    : 0;
  const rawSurveyDuration = Number(result.surveyDurationMs ?? 0);
  const cleanSurveyDuration = Number.isFinite(rawSurveyDuration)
    ? Math.min(7200000, Math.max(0, Math.round(rawSurveyDuration)))
    : 0;
  const cleanAnswers = sanitizePostAnswers(result.answers);
  const cleanRoomOrder = sanitizeRoomOrder(result.roomOrder, cleanAnswers);
  const cleanSurveyResponses = sanitizeSurveyResponses(result.surveyResponses);
  const cleanEvents = sanitizeEvents(result.events);
  const cleanSamples = downsampleSpatialSamples(result.samples);

  if (!/^acc_[a-f0-9]{32}$/.test(account.accountKey)) {
    handleFirestoreError(
      new Error(`Invalid accountKey "${String(account.accountKey)}" for ${account.participant}.`),
      OperationType.UPDATE,
      `${ACCOUNTS_COLLECTION}/${account.accountKey}`,
      options
    );
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(account.submissionId)) {
    handleFirestoreError(
      new Error(`Invalid submissionId "${String(account.submissionId)}".`),
      OperationType.UPDATE,
      path,
      options
    );
  }
  if (cleanAnswers.length !== 20) {
    handleFirestoreError(
      new Error(`Post-Simulation only recorded ${cleanAnswers.length}/20 items.`),
      OperationType.UPDATE,
      path,
      options
    );
  }
  if (cleanSurveyResponses.length !== 20) {
    handleFirestoreError(
      new Error(`Part IV Survey only recorded ${cleanSurveyResponses.length}/20 items.`),
      OperationType.UPDATE,
      path,
      options
    );
  }
  if (cleanRoomOrder.length === 0) {
    handleFirestoreError(
      new Error(`Room visit order is empty.`),
      OperationType.UPDATE,
      path,
      options
    );
  }

  const batch = writeBatch(db);

  batch.update(doc(db, COLLECTION_NAME, account.submissionId), {
    accountKey: account.accountKey,
    stageStatus: 'completed' as SubmissionStageStatus,
    character: avatar,
    durationMs: safeDuration,
    surveyDurationMs: cleanSurveyDuration,
    totalAnswered: cleanAnswers.length,
    roomOrder: cleanRoomOrder,
    answers: cleanAnswers,
    surveyResponses: cleanSurveyResponses,
    moveTimeMs: safeMoveTime,
    events: cleanEvents,
    samples: cleanSamples,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, ACCOUNTS_COLLECTION, account.accountKey), {
    postCompleted: true,
    character: avatar,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    void markCloudRecoveryResolved(account.submissionId, 'post', 'resolved');
    return account.submissionId;
  } catch (error) {
    let diagnostic: string | null = null;
    let diagnosticPath = path;
    try {
      const existingSnap = await getDocFromServer(doc(db, ACCOUNTS_COLLECTION, account.accountKey));
      if (existingSnap.exists()) {
        const acc = existingSnap.data();
        if (acc.postCompleted === true && acc.submissionId === account.submissionId) {
          void markCloudRecoveryResolved(account.submissionId, 'post', 'resolved');
          return account.submissionId;
        }
        const accIssue = inspectParticipantAccountDoc(
          acc,
          account.accountKey,
          account.submissionId
        );
        if (accIssue) {
          diagnostic = `${account.demographics.name} (${account.participant}): ${accIssue}`;
          diagnosticPath = `${ACCOUNTS_COLLECTION}/${account.accountKey}`;
        }
      } else {
        diagnostic = `Participant account (${account.accountKey}) was not found on server.`;
        diagnosticPath = `${ACCOUNTS_COLLECTION}/${account.accountKey}`;
      }

      if (!diagnostic && auth.currentUser) {
        try {
          const subSnap = await getDocFromServer(doc(db, COLLECTION_NAME, account.submissionId));
          if (!subSnap.exists()) {
            diagnostic = `Submission record (${account.submissionId}) does not exist on server.`;
          } else {
            diagnostic = inspectExistingSubmissionIssues(subSnap.data(), account, true);
          }
        } catch {
          // Ignore admin-only submission inspection errors for non-admin sessions
        }
      }
    } catch {
      // Ignore verification lookup error and fall back to original write error
    }
    if (diagnostic) {
      handleFirestoreError(new Error(diagnostic), OperationType.UPDATE, diagnosticPath, options);
    }
    handleFirestoreError(error, OperationType.UPDATE, path, options);
  }
}

export interface AdminRecoveryResult {
  outcome: 'synced' | 'already_saved';
  submissionId: string;
  participant: string;
  name: string;
  kind: 'pre' | 'post';
}

function buildAdminAccountRepairPayload(
  existingAcc: Record<string, unknown>,
  params: {
    subId: string;
    cleanParticipant: string;
    demographicsPayload: ReturnType<typeof buildDemographicsPayload>;
    avatar: AvatarGender;
    preScorePercent: number;
    preDurationMs: number;
    postCompleted: boolean;
  }
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    postCompleted: params.postCompleted,
    archiveStatus: 'active' as ArchiveStatus,
    character: params.avatar,
    updatedAt: serverTimestamp(),
  };

  for (const key of Object.keys(existingAcc)) {
    if (!ALLOWED_PARTICIPANT_ACCOUNT_KEYS.has(key)) {
      payload[key] = deleteField();
    }
  }

  if (
    typeof existingAcc.participant !== 'string' ||
    !/^[A-Z0-9]{6,12}$/.test(existingAcc.participant)
  ) {
    payload.participant = params.cleanParticipant;
  }
  if (
    typeof existingAcc.submissionId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(existingAcc.submissionId)
  ) {
    payload.submissionId = params.subId;
  }
  if (inspectDemographicsIssue(existingAcc.demographics)) {
    payload.demographics = params.demographicsPayload;
  }
  if (
    typeof existingAcc.preScorePercent !== 'number' ||
    !Number.isFinite(existingAcc.preScorePercent) ||
    existingAcc.preScorePercent < 0 ||
    existingAcc.preScorePercent > 100
  ) {
    payload.preScorePercent = Math.min(
      100,
      Math.max(0, Math.round(Number(params.preScorePercent) || 0))
    );
  }
  if (existingAcc.preAnsweredCount !== 20) {
    payload.preAnsweredCount = 20;
  }
  if (
    typeof existingAcc.preDurationMs !== 'number' ||
    !Number.isFinite(existingAcc.preDurationMs) ||
    existingAcc.preDurationMs < 0 ||
    existingAcc.preDurationMs > 7200000
  ) {
    payload.preDurationMs = Math.min(
      7200000,
      Math.max(0, Math.round(Number(params.preDurationMs) || 0))
    );
  }
  if (!(existingAcc.createdAt instanceof Timestamp)) {
    payload.createdAt = serverTimestamp();
  }

  return payload;
}

async function resolveAccountSlotForSubmission(
  baseName: string,
  subId: string,
  preferredKey: string
): Promise<{ accountKey: string; existingData: Record<string, unknown> | null }> {
  const candidates: string[] = [];
  if (/^acc_[a-f0-9]{32}$/.test(preferredKey)) {
    candidates.push(preferredKey);
  }
  candidates.push(await computeParticipantAccountKey(`${baseName}__${subId}`));
  for (let i = 2; i <= 8; i += 1) {
    candidates.push(await computeParticipantAccountKey(`${baseName}__${subId}__${i}`));
  }

  const tried = new Set<string>();
  for (const key of candidates) {
    if (tried.has(key)) continue;
    tried.add(key);
    const snap = await getDocFromServer(doc(db, ACCOUNTS_COLLECTION, key));
    if (!snap.exists()) {
      return { accountKey: key, existingData: null };
    }
    const data = snap.data();
    if (data.submissionId === subId) {
      return { accountKey: key, existingData: data };
    }
  }
  const fallbackKey = await computeParticipantAccountKey(`${baseName}__${subId}__${Date.now()}`);
  return { accountKey: fallbackKey, existingData: null };
}

export async function adminRecoverQueuedItem(
  item: PendingSyncItem,
  adminEmail: string,
  options?: { overrideAdminNotes?: string }
): Promise<AdminRecoveryResult> {
  const cleanEmail = (auth.currentUser?.email || adminEmail).trim().slice(0, 160);
  const executeRecovery = async (): Promise<AdminRecoveryResult> => {
    if (item.kind === 'pre') {
      const pre = item.payload;
      const subId = (pre.submissionId || item.id).trim();
      let activePath = `${COLLECTION_NAME}/${subId}`;
      try {
        const cleanParticipant = normalizeParticipantCodeForRule(pre.participant);
        const demographicsPayload = buildDemographicsPayload(pre.demographics);
        const avatar: AvatarGender = pre.character === 'male' ? 'male' : 'female';
        const cleanPreDuration = Math.min(
          7200000,
          Math.max(0, Math.round(pre.preDurationMs || 0))
        );
        const cleanPreScore = Math.min(100, Math.max(0, Math.round(pre.preScorePercent || 0)));
        const preferredAccKey = /^acc_[a-f0-9]{32}$/.test(pre.accountKey)
          ? pre.accountKey
          : await computeParticipantAccountKey(demographicsPayload.name || subId);

        const [existingSubSnap, accSnap] = await Promise.all([
          getDocFromServer(doc(db, COLLECTION_NAME, subId)),
          getDocFromServer(doc(db, ACCOUNTS_COLLECTION, preferredAccKey)),
        ]);

        if (existingSubSnap.exists()) {
          const subAccKey =
            typeof existingSubSnap.data().accountKey === 'string' &&
            /^acc_[a-f0-9]{32}$/.test(existingSubSnap.data().accountKey)
              ? existingSubSnap.data().accountKey
              : preferredAccKey;
          const targetAccSnap =
            subAccKey === preferredAccKey
              ? accSnap
              : await getDocFromServer(doc(db, ACCOUNTS_COLLECTION, subAccKey));
          if (targetAccSnap.exists() && targetAccSnap.data().submissionId === subId) {
            const accData = targetAccSnap.data();
            const needsRepair =
              accData.archiveStatus === 'archived' ||
              inspectParticipantAccountDoc(
                { ...accData, postCompleted: false },
                subAccKey,
                subId
              ) !== null;
            if (needsRepair) {
              activePath = `${ACCOUNTS_COLLECTION}/${subAccKey}`;
              const repairPayload = buildAdminAccountRepairPayload(accData, {
                subId,
                cleanParticipant,
                demographicsPayload,
                avatar,
                preScorePercent: cleanPreScore,
                preDurationMs: cleanPreDuration,
                postCompleted: accData.postCompleted === true,
              });
              await updateDoc(doc(db, ACCOUNTS_COLLECTION, subAccKey), repairPayload);
            }
          }
          return {
            outcome: 'already_saved',
            submissionId: subId,
            participant: cleanParticipant,
            name: demographicsPayload.name,
            kind: 'pre',
          };
        }

        const cleanPreAnswers = sanitizePreAnswersForRecovery(pre.preAnswers);
        const slot = await resolveAccountSlotForSubmission(
          demographicsPayload.name,
          subId,
          preferredAccKey
        );
        const isSplitAccount = slot.accountKey !== preferredAccKey;

        const subCreatePayload = {
          accountKey: slot.accountKey,
          stageStatus: 'pre_completed' as SubmissionStageStatus,
          participant: cleanParticipant,
          demographics: demographicsPayload,
          character: avatar,
          durationMs: 0,
          preDurationMs: cleanPreDuration,
          totalAnswered: 0,
          roomOrder: [],
          preAnswers: cleanPreAnswers,
          answers: [],
          moveTimeMs: 0,
          events: [],
          samples: [],
          archiveStatus: 'active' as ArchiveStatus,
          adminNotes: isSplitAccount
            ? 'Recovered by Admin from sync recovery queue (separate record from earlier name match).'
            : 'Recovered by Admin from sync recovery queue.',
          editedBy: cleanEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        const batch = writeBatch(db);
        if (slot.existingData) {
          const accRepairPayload = buildAdminAccountRepairPayload(slot.existingData, {
            subId,
            cleanParticipant,
            demographicsPayload,
            avatar,
            preScorePercent: cleanPreScore,
            preDurationMs: cleanPreDuration,
            postCompleted: slot.existingData.postCompleted === true,
          });
          batch.update(doc(db, ACCOUNTS_COLLECTION, slot.accountKey), accRepairPayload);
        } else {
          batch.set(doc(db, ACCOUNTS_COLLECTION, slot.accountKey), {
            accountKey: slot.accountKey,
            participant: cleanParticipant,
            submissionId: subId,
            demographics: demographicsPayload,
            character: avatar,
            preScorePercent: cleanPreScore,
            preAnsweredCount: 20,
            preDurationMs: cleanPreDuration,
            postCompleted: false,
            archiveStatus: 'active' as ArchiveStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        batch.set(doc(db, COLLECTION_NAME, subId), subCreatePayload);

        try {
          await batch.commit();
        } catch (batchErr) {
          // Isolate whether submission doc or account doc failed
          activePath = `${COLLECTION_NAME}/${subId}`;
          await setDoc(doc(db, COLLECTION_NAME, subId), subCreatePayload);

          activePath = `${ACCOUNTS_COLLECTION}/${slot.accountKey}`;
          if (slot.existingData) {
            const accRepairPayload = buildAdminAccountRepairPayload(slot.existingData, {
              subId,
              cleanParticipant,
              demographicsPayload,
              avatar,
              preScorePercent: cleanPreScore,
              preDurationMs: cleanPreDuration,
              postCompleted: slot.existingData.postCompleted === true,
            });
            await updateDoc(doc(db, ACCOUNTS_COLLECTION, slot.accountKey), accRepairPayload);
          } else {
            await setDoc(doc(db, ACCOUNTS_COLLECTION, slot.accountKey), {
              accountKey: slot.accountKey,
              participant: cleanParticipant,
              submissionId: subId,
              demographics: demographicsPayload,
              character: avatar,
              preScorePercent: cleanPreScore,
              preAnsweredCount: 20,
              preDurationMs: cleanPreDuration,
              postCompleted: false,
              archiveStatus: 'active' as ArchiveStatus,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          if (batchErr instanceof Error && !existingSubSnap.exists()) {
            // Both single-doc writes succeeded
          }
        }

        return {
          outcome: 'synced',
          submissionId: subId,
          participant: cleanParticipant,
          name: demographicsPayload.name,
          kind: 'pre',
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, activePath);
      }
    }

    // Post-Sim + Survey Admin recovery
    const { result, account } = item;
    const subId = (account.submissionId || result.submissionId || item.id).trim();
    const demographicsPayload = buildDemographicsPayload(account.demographics);
    const preferredAccKey = /^acc_[a-f0-9]{32}$/.test(account.accountKey)
      ? account.accountKey
      : await computeParticipantAccountKey(demographicsPayload.name || subId);
    const cleanParticipant = normalizeParticipantCodeForRule(
      result.participant || account.participant
    );
    let activePath = `${COLLECTION_NAME}/${subId}`;
    try {
      const [subSnap, accSnap] = await Promise.all([
        getDocFromServer(doc(db, COLLECTION_NAME, subId)),
        getDocFromServer(doc(db, ACCOUNTS_COLLECTION, preferredAccKey)),
      ]);

      const avatar: AvatarGender = result.character === 'male' ? 'male' : 'female';
      const safeDuration = Number.isFinite(Number(result.durationMs))
        ? Math.min(7200000, Math.max(0, Math.round(Number(result.durationMs))))
        : 0;
      const safeMoveTime = Number.isFinite(Number(result.moveTimeMs))
        ? Math.min(7200000, Math.max(0, Math.round(Number(result.moveTimeMs))))
        : 0;
      const rawSurveyDuration = Number(result.surveyDurationMs ?? 0);
      const cleanSurveyDuration = Number.isFinite(rawSurveyDuration)
        ? Math.min(7200000, Math.max(0, Math.round(rawSurveyDuration)))
        : 0;
      const cleanAnswers = sanitizePostAnswers(result.answers);
      const cleanRoomOrder = sanitizeRoomOrder(result.roomOrder, cleanAnswers);
      const cleanSurveyResponses = sanitizeSurveyResponses(result.surveyResponses);
      const cleanEvents = sanitizeEvents(result.events);
      const cleanSamples = downsampleSpatialSamples(result.samples);

      const subAccKeyRaw = subSnap.exists() ? subSnap.data().accountKey : null;
      const resolvedSubAccKey =
        typeof subAccKeyRaw === 'string' && /^acc_[a-f0-9]{32}$/.test(subAccKeyRaw)
          ? subAccKeyRaw
          : preferredAccKey;
      const targetAccSnap =
        resolvedSubAccKey === preferredAccKey
          ? accSnap
          : await getDocFromServer(doc(db, ACCOUNTS_COLLECTION, resolvedSubAccKey));

      if (
        subSnap.exists() &&
        subSnap.data().stageStatus === 'completed' &&
        Array.isArray(subSnap.data().answers) &&
        subSnap.data().answers.length >= 20
      ) {
        if (
          targetAccSnap.exists() &&
          (targetAccSnap.data().postCompleted !== true ||
            targetAccSnap.data().archiveStatus === 'archived') &&
          targetAccSnap.data().submissionId === subId
        ) {
          activePath = `${ACCOUNTS_COLLECTION}/${resolvedSubAccKey}`;
          const repairBatch = writeBatch(db);
          repairBatch.update(
            doc(db, ACCOUNTS_COLLECTION, resolvedSubAccKey),
            buildAdminAccountRepairPayload(targetAccSnap.data(), {
              subId,
              cleanParticipant,
              demographicsPayload,
              avatar,
              preScorePercent: account.preScorePercent,
              preDurationMs: account.preDurationMs,
              postCompleted: true,
            })
          );
          await repairBatch.commit();
        }
        return {
          outcome: 'already_saved',
          submissionId: subId,
          participant: cleanParticipant,
          name: demographicsPayload.name,
          kind: 'post',
        };
      }

      if (subSnap.exists()) {
        const existingData = subSnap.data();
        const overrideNote = (options?.overrideAdminNotes ?? '').trim();
        const existingNotes =
          typeof existingData.adminNotes === 'string' ? existingData.adminNotes.trim() : '';
        const nextNotes =
          overrideNote || existingNotes || 'Completed Post-Sim + Survey synced via Admin recovery.';

        const subUpdatePayload: Record<string, unknown> = {
          stageStatus: 'completed' as SubmissionStageStatus,
          character: avatar,
          durationMs: safeDuration,
          surveyDurationMs: cleanSurveyDuration,
          totalAnswered: cleanAnswers.length,
          roomOrder: cleanRoomOrder,
          answers: cleanAnswers,
          surveyResponses: cleanSurveyResponses,
          moveTimeMs: safeMoveTime,
          events: cleanEvents,
          samples: cleanSamples,
          archiveStatus: 'active' as ArchiveStatus,
          adminNotes: nextNotes.slice(0, 1000),
          editedBy: cleanEmail,
          updatedAt: serverTimestamp(),
        };

        // Strip any disallowed legacy fields or invalid distance via deleteField()
        const removedKeys = new Set<string>();
        for (const existingKey of Object.keys(existingData)) {
          if (!ALLOWED_SUBMISSION_KEYS.has(existingKey)) {
            subUpdatePayload[existingKey] = deleteField();
            removedKeys.add(existingKey);
          }
        }
        if (
          existingData.distance !== undefined &&
          (typeof existingData.distance !== 'number' ||
            !Number.isFinite(existingData.distance) ||
            existingData.distance < 0 ||
            existingData.distance > 50000)
        ) {
          subUpdatePayload.distance = deleteField();
          removedKeys.add('distance');
        }

        if (
          typeof existingData.participant !== 'string' ||
          !/^[A-Z0-9]{6,12}$/.test(existingData.participant)
        ) {
          subUpdatePayload.participant = cleanParticipant;
        }
        if (!(existingData.createdAt instanceof Timestamp)) {
          subUpdatePayload.createdAt = serverTimestamp();
        }
        if (
          typeof existingData.accountKey !== 'string' ||
          !/^acc_[a-f0-9]{32}$/.test(existingData.accountKey)
        ) {
          subUpdatePayload.accountKey = resolvedSubAccKey;
        }
        if (
          typeof existingData.preDurationMs !== 'number' ||
          !Number.isFinite(existingData.preDurationMs) ||
          existingData.preDurationMs < 0 ||
          existingData.preDurationMs > 7200000
        ) {
          subUpdatePayload.preDurationMs = Math.min(
            7200000,
            Math.max(0, Math.round(account.preDurationMs || 0))
          );
        }
        if (inspectDemographicsIssue(existingData.demographics)) {
          subUpdatePayload.demographics = demographicsPayload;
        }
        if (
          existingData.preAnswers !== undefined &&
          (!Array.isArray(existingData.preAnswers) ||
            existingData.preAnswers.length > 20 ||
            (existingData.preAnswers.length > 0 && !isPlainObject(existingData.preAnswers[0])))
        ) {
          subUpdatePayload.preAnswers = sanitizePreAnswersForRecovery(
            result.preAnswers.length > 0
              ? result.preAnswers
              : Array.isArray(existingData.preAnswers)
                ? (existingData.preAnswers as PreSimulationAnswer[])
                : []
          );
        }

        const shouldUpdateAccount =
          targetAccSnap.exists() && targetAccSnap.data().submissionId === subId;
        const accUpdatePayload = shouldUpdateAccount
          ? buildAdminAccountRepairPayload(targetAccSnap.data(), {
              subId,
              cleanParticipant,
              demographicsPayload,
              avatar,
              preScorePercent: account.preScorePercent,
              preDurationMs: account.preDurationMs,
              postCompleted: true,
            })
          : null;

        const batch = writeBatch(db);
        batch.update(doc(db, COLLECTION_NAME, subId), subUpdatePayload);
        if (shouldUpdateAccount && accUpdatePayload) {
          batch.update(doc(db, ACCOUNTS_COLLECTION, resolvedSubAccKey), accUpdatePayload);
        }

        const simulatedMerged: Record<string, unknown> = { ...existingData };
        for (const [k, v] of Object.entries(subUpdatePayload)) {
          if (removedKeys.has(k)) {
            delete simulatedMerged[k];
          } else {
            simulatedMerged[k] = v;
          }
        }
        simulatedMerged.updatedAt = Timestamp.now();
        if (!(existingData.createdAt instanceof Timestamp)) {
          simulatedMerged.createdAt = Timestamp.now();
        }

        try {
          await batch.commit();
          return {
            outcome: 'synced',
            submissionId: subId,
            participant: cleanParticipant,
            name: demographicsPayload.name,
            kind: 'post',
          };
        } catch (batchErr) {
          // Isolate which document failed and surface exact diagnostic
          try {
            const singleSubBatch = writeBatch(db);
            singleSubBatch.update(doc(db, COLLECTION_NAME, subId), subUpdatePayload);
            await singleSubBatch.commit();
          } catch (subErr) {
            if (!auth.currentUser || !auth.currentUser.emailVerified || !cleanEmail) {
              handleFirestoreError(
                new Error('Admin Google account is not signed in or email is unverified.'),
                OperationType.UPDATE,
                activePath
              );
            }
            const mergedIssue = inspectMergedSubmissionRuleIssues(
              simulatedMerged,
              existingData,
              cleanEmail
            );
            if (mergedIssue) {
              handleFirestoreError(new Error(mergedIssue), OperationType.UPDATE, activePath);
            }
            const issue = inspectExistingSubmissionIssues(existingData, account, false);
            if (issue) {
              handleFirestoreError(new Error(issue), OperationType.UPDATE, activePath);
            }
            handleFirestoreError(subErr, OperationType.UPDATE, activePath);
          }

          if (shouldUpdateAccount && accUpdatePayload) {
            activePath = `${ACCOUNTS_COLLECTION}/${resolvedSubAccKey}`;
            try {
              const singleAccBatch = writeBatch(db);
              singleAccBatch.update(doc(db, ACCOUNTS_COLLECTION, resolvedSubAccKey), accUpdatePayload);
              await singleAccBatch.commit();
              return {
                outcome: 'synced',
                submissionId: subId,
                participant: cleanParticipant,
                name: demographicsPayload.name,
                kind: 'post',
              };
            } catch (accErr) {
              const accIssue = inspectParticipantAccountDoc(
                { ...targetAccSnap.data(), postCompleted: false },
                resolvedSubAccKey,
                subId
              );
              if (accIssue) {
                handleFirestoreError(new Error(accIssue), OperationType.UPDATE, activePath);
              }
              handleFirestoreError(accErr, OperationType.UPDATE, activePath);
            }
          }
          throw batchErr;
        }
      } else {
        const slot = await resolveAccountSlotForSubmission(
          demographicsPayload.name,
          subId,
          preferredAccKey
        );

        const subCreatePayload = {
          accountKey: slot.accountKey,
          stageStatus: 'completed' as SubmissionStageStatus,
          participant: cleanParticipant,
          demographics: demographicsPayload,
          character: avatar,
          durationMs: safeDuration,
          preDurationMs: Math.min(7200000, Math.max(0, Math.round(account.preDurationMs || 0))),
          surveyDurationMs: cleanSurveyDuration,
          totalAnswered: cleanAnswers.length,
          roomOrder: cleanRoomOrder,
          preAnswers: sanitizePreAnswersForRecovery(result.preAnswers),
          answers: cleanAnswers,
          surveyResponses: cleanSurveyResponses,
          moveTimeMs: safeMoveTime,
          events: cleanEvents,
          samples: cleanSamples,
          archiveStatus: 'active' as ArchiveStatus,
          adminNotes: 'Recovered complete record by Admin from sync recovery queue.',
          editedBy: cleanEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        const batch = writeBatch(db);
        if (slot.existingData) {
          batch.update(
            doc(db, ACCOUNTS_COLLECTION, slot.accountKey),
            buildAdminAccountRepairPayload(slot.existingData, {
              subId,
              cleanParticipant,
              demographicsPayload,
              avatar,
              preScorePercent: account.preScorePercent,
              preDurationMs: account.preDurationMs,
              postCompleted: true,
            })
          );
        } else {
          batch.set(doc(db, ACCOUNTS_COLLECTION, slot.accountKey), {
            accountKey: slot.accountKey,
            participant: cleanParticipant,
            submissionId: subId,
            demographics: demographicsPayload,
            character: avatar,
            preScorePercent: Math.min(100, Math.max(0, Math.round(account.preScorePercent || 0))),
            preAnsweredCount: 20,
            preDurationMs: Math.min(7200000, Math.max(0, Math.round(account.preDurationMs || 0))),
            postCompleted: true,
            archiveStatus: 'active' as ArchiveStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        batch.set(doc(db, COLLECTION_NAME, subId), subCreatePayload);

        await batch.commit();
        return {
          outcome: 'synced',
          submissionId: subId,
          participant: cleanParticipant,
          name: demographicsPayload.name,
          kind: 'post',
        };
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, activePath);
    }
  };
  const recovered = await executeRecovery();
  await markCloudRecoveryResolved(recovered.submissionId, recovered.kind, 'resolved', cleanEmail);
  return recovered;
}

export async function adminRestorePostSimulationForRecord(
  record: QuestArchiveRecord,
  params: {
    answers: QuestionnaireAnswer[];
    surveyResponses: Part4SurveyAnswer[];
    adminNotes: string;
  },
  adminEmail: string
): Promise<AdminRecoveryResult> {
  const cleanAnswers = sanitizePostAnswers(params.answers);
  const cleanSurvey = sanitizeSurveyResponses(params.surveyResponses);
  if (cleanAnswers.length !== 20) {
    throw new Error(`Post-Simulation requires 20 answers (got ${cleanAnswers.length}).`);
  }
  if (cleanSurvey.length !== 20) {
    throw new Error(`Part IV Survey requires 20 ratings (got ${cleanSurvey.length}).`);
  }
  const cleanAccountKey =
    record.accountKey && /^acc_[a-f0-9]{32}$/.test(record.accountKey)
      ? record.accountKey
      : await computeParticipantAccountKey(record.demographics.name || record.id);
  const preCorrectCount = record.preAnswers.length;
  const syntheticItem: PendingSyncItem = {
    id: record.id,
    kind: 'post',
    createdAtMs: Date.now(),
    account: {
      accountKey: cleanAccountKey,
      participant: record.participant,
      submissionId: record.id,
      demographics: record.demographics,
      character: record.character,
      preScorePercent: calculatePreScorePercent(record.preAnswers),
      preAnsweredCount: preCorrectCount,
      preDurationMs: record.preDurationMs,
      postCompleted: false,
      archiveStatus: record.archiveStatus,
    },
    result: {
      accountKey: cleanAccountKey,
      submissionId: record.id,
      stageStatus: 'completed',
      participant: record.participant,
      demographics: record.demographics,
      character: record.character,
      durationMs: record.durationMs > 0 ? record.durationMs : 360000,
      preDurationMs: record.preDurationMs,
      surveyDurationMs: record.surveyDurationMs ?? 60000,
      totalAnswered: 20,
      roomOrder: sanitizeRoomOrder(
        record.roomOrder.length > 0 ? record.roomOrder : undefined,
        cleanAnswers
      ),
      preAnswers: record.preAnswers,
      answers: cleanAnswers,
      surveyResponses: cleanSurvey,
      moveTimeMs: record.moveTimeMs > 0 ? record.moveTimeMs : 45000,
      events: record.events,
      samples: record.samples.map(
        (s) => [s.t, s.x, s.z] as [number, number, number]
      ),
    },
  };
  return adminRecoverQueuedItem(syntheticItem, adminEmail, {
    overrideAdminNotes: params.adminNotes.trim(),
  });
}

export interface SyncRecoveryRecord {
  recoveryId: string;
  kind: 'pre' | 'post';
  status: 'pending' | 'resolved' | 'dismissed';
  submissionId: string;
  accountKey: string;
  participant: string;
  section: string;
  name: string;
  lastError: string;
  lastAttemptAtMs: number;
  queuedAtMs: number;
  reportedDeviceLabel: string;
  resolvedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
  item: PendingSyncItem;
}

export function getSyncRecoveryDocId(kind: 'pre' | 'post', submissionOrItemId: string): string {
  const cleanSub =
    submissionOrItemId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 118) || 'SUB_UNKNOWN';
  return `${kind}_${cleanSub}`.slice(0, 128);
}

function getReportingDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser';
  const ua = navigator.userAgent || '';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPad|iPhone|iPod/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac/i.test(ua)
          ? 'Mac'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Device';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${os} · ${browser}`.slice(0, 80);
}

function sanitizePreAnswersForRecovery(
  raw: PreSimulationAnswer[] | undefined
): PreSimulationAnswer[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).map((a, idx) => {
    const itemNum = Number(a?.itemNumber);
    const rtNum = Number(a?.responseTimeMs);
    const atNum = Number(a?.answeredAtMs);
    return {
      questionId: String(a?.questionId ?? `pre_${idx + 1}`),
      itemNumber: Number.isFinite(itemNum) ? Math.max(1, Math.round(itemNum)) : idx + 1,
      areaTitle: String(a?.areaTitle ?? ''),
      selectedOption: (a?.selectedOption ?? 'A') as PreSimulationAnswer['selectedOption'],
      selectedText: String(a?.selectedText ?? ''),
      responseTimeMs: Number.isFinite(rtNum) ? Math.max(0, Math.round(rtNum)) : 0,
      answeredAtMs: Number.isFinite(atNum) ? Math.max(0, Math.round(atNum)) : 0,
    };
  });
}

function normalizeParticipantCodeForRule(raw: string): string {
  const clean = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (clean.length >= 6) return clean;
  return clean.padEnd(6, '0');
}

function clampEpochMs(raw: unknown, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return Math.min(9999999999999, Math.max(0, Math.round(fallback)));
  return Math.min(9999999999999, Math.round(num));
}

export interface CloudMirrorResult {
  ok: boolean;
  recoveryId: string;
  error?: string;
}

const KNOWN_CLOUD_RECOVERY_KEY = 'campus_quest_cloud_recovery_ids_v1';
const knownCloudRecoveryIds = new Set<string>((() => {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(KNOWN_CLOUD_RECOVERY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
})());

function rememberCloudRecoveryId(recoveryId: string): void {
  knownCloudRecoveryIds.add(recoveryId);
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const tail = Array.from(knownCloudRecoveryIds).slice(-100);
    window.localStorage.setItem(KNOWN_CLOUD_RECOVERY_KEY, JSON.stringify(tail));
  } catch {
    // Ignore storage quota errors
  }
}

export async function reportPendingSyncItemToCloud(
  item: PendingSyncItem
): Promise<CloudMirrorResult> {
  const rawSubId =
    item.kind === 'pre'
      ? item.payload.submissionId
      : item.account.submissionId || item.result.submissionId || item.id;
  const cleanSubId = rawSubId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'SUB_UNKNOWN';
  const recoveryId = getSyncRecoveryDocId(item.kind, cleanSubId);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, recoveryId, error: 'Device is offline.' };
  }

  try {
    await wakeFirestoreNetwork();
    const ref = doc(db, SYNC_RECOVERY_COLLECTION, recoveryId);
    const lastError = (item.lastError ?? '').trim().slice(0, 450);
    const lastAttemptAtMs = clampEpochMs(item.lastAttemptAtMs, Date.now());
    const reportedDeviceLabel = getReportingDeviceLabel();

    const tryUpdateExisting = async () => {
      await updateDoc(ref, {
        status: 'pending',
        resolvedBy: '',
        lastError,
        lastAttemptAtMs,
        reportedDeviceLabel,
        updatedAt: serverTimestamp(),
      });
      rememberCloudRecoveryId(recoveryId);
    };

    if (knownCloudRecoveryIds.has(recoveryId)) {
      try {
        await tryUpdateExisting();
        return { ok: true, recoveryId };
      } catch {
        // Fall through to full create/set if doc wasn't found or needs full payload
      }
    }

    const demoRaw = item.kind === 'pre' ? item.payload.demographics : item.account.demographics;
    const demographicsPayload = buildDemographicsPayload(demoRaw);
    const rawAccountKey = item.kind === 'pre' ? item.payload.accountKey : item.account.accountKey;
    const accountKey = /^acc_[a-f0-9]{32}$/.test(rawAccountKey)
      ? rawAccountKey
      : await computeParticipantAccountKey(demographicsPayload.name || cleanSubId);

    const participant = normalizeParticipantCodeForRule(
      item.kind === 'pre'
        ? item.payload.participant
        : item.result.participant || item.account.participant
    );
    const character: AvatarGender =
      (item.kind === 'pre' ? item.payload.character : item.result.character) === 'male'
        ? 'male'
        : 'female';

    const preScorePercent = Math.min(
      100,
      Math.max(
        0,
        Math.round(
          Number(
            item.kind === 'pre'
              ? item.payload.preScorePercent
              : item.account.preScorePercent ?? item.result.preScorePercentOverride ?? 0
          ) || 0
        )
      )
    );
    const preAnsweredCount = Math.min(
      20,
      Math.max(
        0,
        Math.round(
          Number(
            item.kind === 'pre'
              ? item.payload.preAnswers.length
              : item.account.preAnsweredCount ?? item.result.preAnsweredCountOverride ?? 20
          ) || 0
        )
      )
    );
    const preDurationMs = Math.min(
      7200000,
      Math.max(
        0,
        Math.round(
          Number(
            item.kind === 'pre'
              ? item.payload.preDurationMs
              : item.account.preDurationMs ?? item.result.preDurationMs ?? 0
          ) || 0
        )
      )
    );
    const preAnswers = sanitizePreAnswersForRecovery(
      item.kind === 'pre' ? item.payload.preAnswers : item.result.preAnswers
    );

    const cleanAnswers = item.kind === 'post' ? sanitizePostAnswers(item.result.answers) : [];
    const cleanRoomOrder =
      item.kind === 'post' ? sanitizeRoomOrder(item.result.roomOrder, cleanAnswers) : [];
    const cleanSurveyResponses =
      item.kind === 'post' ? sanitizeSurveyResponses(item.result.surveyResponses) : [];
    const cleanEvents = item.kind === 'post' ? sanitizeEvents(item.result.events) : [];
    const cleanSamples = item.kind === 'post' ? downsampleSpatialSamples(item.result.samples) : [];
    const durationMs =
      item.kind === 'post'
        ? Math.min(7200000, Math.max(0, Math.round(Number(item.result.durationMs) || 0)))
        : 0;
    const surveyDurationMs =
      item.kind === 'post'
        ? Math.min(7200000, Math.max(0, Math.round(Number(item.result.surveyDurationMs) || 0)))
        : 0;
    const moveTimeMs =
      item.kind === 'post'
        ? Math.min(7200000, Math.max(0, Math.round(Number(item.result.moveTimeMs) || 0)))
        : 0;
    const queuedAtMs = clampEpochMs(item.createdAtMs, Date.now());

    try {
      await setDoc(ref, {
        recoveryId,
        kind: item.kind,
        status: 'pending',
        submissionId: cleanSubId,
        accountKey,
        participant,
        demographics: demographicsPayload,
        character,
        preScorePercent,
        preAnsweredCount,
        preDurationMs,
        preAnswers,
        durationMs,
        surveyDurationMs,
        totalAnswered: cleanAnswers.length,
        roomOrder: cleanRoomOrder,
        answers: cleanAnswers,
        surveyResponses: cleanSurveyResponses,
        moveTimeMs,
        events: cleanEvents,
        samples: cleanSamples,
        lastError,
        lastAttemptAtMs,
        queuedAtMs,
        reportedDeviceLabel,
        resolvedBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      rememberCloudRecoveryId(recoveryId);
      return { ok: true, recoveryId };
    } catch (createErr) {
      try {
        await tryUpdateExisting();
        return { ok: true, recoveryId };
      } catch (updateErr) {
        const msg =
          updateErr instanceof Error
            ? updateErr.message
            : createErr instanceof Error
              ? createErr.message
              : String(updateErr);
        console.warn('Cloud recovery mirror failed:', recoveryId, msg);
        return { ok: false, recoveryId, error: msg };
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('Cloud recovery mirror failed:', recoveryId, msg);
    return { ok: false, recoveryId, error: msg };
  }
}

export async function markCloudRecoveryResolved(
  submissionOrItemId: string,
  kind: 'pre' | 'post',
  status: 'resolved' | 'dismissed',
  adminEmail?: string
): Promise<void> {
  if (!submissionOrItemId) return;
  try {
    const recoveryId = getSyncRecoveryDocId(kind, submissionOrItemId);
    const resolvedBy = adminEmail
      ? (auth.currentUser?.email || adminEmail).trim().slice(0, 160)
      : 'auto_sync';
    await updateDoc(doc(db, SYNC_RECOVERY_COLLECTION, recoveryId), {
      status,
      resolvedBy,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if recovery doc does not exist or rules disallow client resolve before completion
  }
}

export function subscribeSyncRecoveryQueue(
  onItems: (items: SyncRecoveryRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, SYNC_RECOVERY_COLLECTION),
    where('status', '==', 'pending'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: SyncRecoveryRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const kind: 'pre' | 'post' = data.kind === 'pre' ? 'pre' : 'post';
        const submissionId = String(data.submissionId ?? d.id);
        const accountKey = String(data.accountKey ?? '');
        const participant = String(data.participant ?? '');
        const demo = (data.demographics ?? {}) as Record<string, unknown>;
        const demographics = {
          name: String(demo.name ?? ''),
          age: Number(demo.age ?? 18),
          gender: normalizeGender(demo.gender),
          genderOther: String(demo.genderOther ?? ''),
          section: String(demo.section ?? ''),
          consented: Boolean(demo.consented),
          consentTimestamp: String(demo.consentTimestamp ?? ''),
        };
        const character: AvatarGender = data.character === 'male' ? 'male' : 'female';
        const preScorePercent = Number(data.preScorePercent ?? 0);
        const preAnsweredCount = Number(data.preAnsweredCount ?? 20);
        const preDurationMs = Number(data.preDurationMs ?? 0);
        const preAnswers = (
          Array.isArray(data.preAnswers) ? data.preAnswers : []
        ) as PreSimulationAnswer[];
        const queuedAtMs = Number(data.queuedAtMs ?? toMillis(data.createdAt));
        const lastAttemptAtMs = Number(data.lastAttemptAtMs ?? queuedAtMs);
        const lastError = String(data.lastError ?? '');

        const item: PendingSyncItem =
          kind === 'pre'
            ? {
                id: submissionId,
                kind: 'pre',
                createdAtMs: queuedAtMs,
                lastError: lastError || undefined,
                lastAttemptAtMs,
                payload: {
                  accountKey,
                  submissionId,
                  participant,
                  demographics,
                  character,
                  preDurationMs,
                  preAnswers,
                  preScorePercent,
                },
              }
            : {
                id: submissionId,
                kind: 'post',
                createdAtMs: queuedAtMs,
                lastError: lastError || undefined,
                lastAttemptAtMs,
                account: {
                  accountKey,
                  participant,
                  submissionId,
                  demographics,
                  character,
                  preScorePercent,
                  preAnsweredCount,
                  preDurationMs,
                  postCompleted: false,
                  archiveStatus: 'active',
                },
                result: {
                  accountKey,
                  submissionId,
                  stageStatus: 'completed',
                  participant,
                  demographics,
                  character,
                  durationMs: Number(data.durationMs ?? 0),
                  preDurationMs,
                  surveyDurationMs: Number(data.surveyDurationMs ?? 0),
                  preScorePercentOverride: preScorePercent,
                  preAnsweredCountOverride: preAnsweredCount,
                  totalAnswered: Number(data.totalAnswered ?? 0),
                  roomOrder: (Array.isArray(data.roomOrder) ? data.roomOrder : []) as RoomId[],
                  preAnswers,
                  answers: (
                    Array.isArray(data.answers) ? data.answers : []
                  ) as QuestionnaireAnswer[],
                  surveyResponses: (
                    Array.isArray(data.surveyResponses) ? data.surveyResponses : []
                  ) as Part4SurveyAnswer[],
                  moveTimeMs: Number(data.moveTimeMs ?? 0),
                  events: (Array.isArray(data.events) ? data.events : []) as TelemetryEvent[],
                  samples: (Array.isArray(data.samples) ? data.samples : []).map((s) => {
                    const pt = s as Partial<SpatialSample>;
                    return [Number(pt?.t ?? 0), Number(pt?.x ?? 0), Number(pt?.z ?? 0)] as [
                      number,
                      number,
                      number,
                    ];
                  }),
                },
              };

        return {
          recoveryId: d.id,
          kind,
          status:
            data.status === 'resolved' || data.status === 'dismissed'
              ? data.status
              : 'pending',
          submissionId,
          accountKey,
          participant,
          section: demographics.section,
          name: demographics.name,
          lastError,
          lastAttemptAtMs,
          queuedAtMs,
          reportedDeviceLabel: String(data.reportedDeviceLabel ?? ''),
          resolvedBy: String(data.resolvedBy ?? ''),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
          item,
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onItems(list);
    },
    (error) => {
      if (!onError) return;
      try {
        handleFirestoreError(error, OperationType.LIST, SYNC_RECOVERY_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeArchiveRecords(
  onRecords: (records: QuestArchiveRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(collection(db, COLLECTION_NAME), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: QuestArchiveRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const demo = (data.demographics ?? {}) as Record<string, unknown>;
        return {
          id: d.id,
          accountKey: typeof data.accountKey === 'string' ? data.accountKey : undefined,
          stageStatus:
            data.stageStatus === 'pre_completed' ? 'pre_completed' : 'completed',
          participant: String(data.participant ?? d.id),
          demographics: {
            name: String(demo.name ?? ''),
            age: Number(demo.age ?? 0),
            gender: normalizeGender(demo.gender),
            genderOther: String(demo.genderOther ?? ''),
            section: String(demo.section ?? ''),
            consented: Boolean(demo.consented),
            consentTimestamp: String(demo.consentTimestamp ?? ''),
          },
          character: data.character === 'male' ? 'male' : 'female',
          durationMs: Number(data.durationMs ?? 0),
          preDurationMs: Number(data.preDurationMs ?? 0),
          surveyDurationMs:
            typeof data.surveyDurationMs === 'number' ? data.surveyDurationMs : undefined,
          totalAnswered: Number(data.totalAnswered ?? 0),
          roomOrder: (Array.isArray(data.roomOrder) ? data.roomOrder : []) as RoomId[],
          preAnswers: (Array.isArray(data.preAnswers) ? data.preAnswers : []) as PreSimulationAnswer[],
          answers: (Array.isArray(data.answers) ? data.answers : []) as QuestionnaireAnswer[],
          surveyResponses: (Array.isArray(data.surveyResponses)
            ? data.surveyResponses
            : []) as Part4SurveyAnswer[],
          moveTimeMs: Number(data.moveTimeMs ?? 0),
          events: (Array.isArray(data.events) ? data.events : []) as TelemetryEvent[],
          samples: (Array.isArray(data.samples) ? data.samples : []) as SpatialSample[],
          archiveStatus: data.archiveStatus === 'archived' ? 'archived' : 'active',
          adminNotes: String(data.adminNotes ?? ''),
          editedBy: String(data.editedBy ?? ''),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      });
      onRecords(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function toggleArchiveRecordStatus(
  id: string,
  archiveStatus: ArchiveStatus,
  editorEmail: string,
  accountKey?: string
): Promise<void> {
  const path = `${COLLECTION_NAME}/${id}`;
  try {
    let shouldUpdateAccount = false;
    if (accountKey) {
      const accountSnap = await getDoc(doc(db, ACCOUNTS_COLLECTION, accountKey));
      shouldUpdateAccount = accountSnap.exists();
    }

    const batch = writeBatch(db);
    batch.update(doc(db, COLLECTION_NAME, id), {
      archiveStatus,
      editedBy: editorEmail.trim().slice(0, 160),
      updatedAt: serverTimestamp(),
    });
    if (shouldUpdateAccount && accountKey) {
      batch.update(doc(db, ACCOUNTS_COLLECTION, accountKey), {
        archiveStatus,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncArchivedParticipantAccounts(
  records: QuestArchiveRecord[]
): Promise<void> {
  if (records.length === 0) return;
  const byAccountKey = new Map<string, QuestArchiveRecord>();
  const bySubmissionId = new Map<string, QuestArchiveRecord>();
  for (const r of records) {
    if (r.accountKey) byAccountKey.set(r.accountKey, r);
    bySubmissionId.set(r.id, r);
  }

  try {
    const snapshot = await getDocs(
      query(collection(db, ACCOUNTS_COLLECTION), limit(1000))
    );
    const updates: Array<{ accountKey: string; archiveStatus: ArchiveStatus }> = [];
    for (const d of snapshot.docs) {
      const data = d.data();
      const matched =
        byAccountKey.get(d.id) ??
        (typeof data.submissionId === 'string'
          ? bySubmissionId.get(data.submissionId)
          : undefined);
      if (!matched) continue;
      const currentStatus: ArchiveStatus =
        data.archiveStatus === 'archived' ? 'archived' : 'active';
      const hasExplicitStatus =
        data.archiveStatus === 'active' || data.archiveStatus === 'archived';
      if (currentStatus !== matched.archiveStatus || (!hasExplicitStatus && matched.archiveStatus === 'archived')) {
        updates.push({
          accountKey: d.id,
          archiveStatus: matched.archiveStatus,
        });
      }
    }

    for (let i = 0; i < updates.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of updates.slice(i, i + 400)) {
        batch.update(doc(db, ACCOUNTS_COLLECTION, item.accountKey), {
          archiveStatus: item.archiveStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch {
    // Best-effort admin backfill; ignore transient errors
  }
}

export async function updateArchiveRecord(
  id: string,
  updates: {
    demographics: QuestArchiveRecord['demographics'];
    character: AvatarGender;
    preAnswers?: PreSimulationAnswer[];
    answers: QuestionnaireAnswer[];
    surveyResponses?: Part4SurveyAnswer[];
    archiveStatus: ArchiveStatus;
    adminNotes: string;
    accountKey?: string;
  },
  editorEmail: string
): Promise<void> {
  const path = `${COLLECTION_NAME}/${id}`;
  const gender = normalizeGender(updates.demographics.gender);
  const genderOther =
    gender === 'other'
      ? (updates.demographics.genderOther || 'Unspecified').trim().slice(0, 60)
      : '';
  const safeConsentTimestamp =
    updates.demographics.consentTimestamp.trim().length >= 10
      ? updates.demographics.consentTimestamp.trim().slice(0, 40)
      : new Date().toISOString().slice(0, 40);
  const normalizedDemographics = {
    name: (updates.demographics.name.trim() || 'Anonymous').slice(0, 80),
    age: Math.min(99, Math.max(7, Math.round(updates.demographics.age || 18))),
    gender,
    genderOther,
    section: (updates.demographics.section.trim() || 'Legacy').slice(0, 60),
    consented: true,
    consentTimestamp: safeConsentTimestamp,
  };

  const payload: Record<string, unknown> = {
    demographics: normalizedDemographics,
    character: updates.character,
    answers: updates.answers,
    archiveStatus: updates.archiveStatus,
    adminNotes: updates.adminNotes.trim().slice(0, 1000),
    editedBy: editorEmail.trim().slice(0, 160),
    updatedAt: serverTimestamp(),
  };

  if (updates.preAnswers && updates.preAnswers.length > 0) {
    payload.preAnswers = updates.preAnswers;
  }
  if (updates.surveyResponses && updates.surveyResponses.length > 0) {
    payload.surveyResponses = updates.surveyResponses;
  }

  let shouldUpdateAccount = false;
  if (updates.accountKey) {
    try {
      const accountSnap = await getDoc(doc(db, ACCOUNTS_COLLECTION, updates.accountKey));
      shouldUpdateAccount = accountSnap.exists();
    } catch {
      shouldUpdateAccount = false;
    }
  }

  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTION_NAME, id), payload);
  if (shouldUpdateAccount && updates.accountKey) {
    batch.update(doc(db, ACCOUNTS_COLLECTION, updates.accountKey), {
      demographics: normalizedDemographics,
      character: updates.character,
      archiveStatus: updates.archiveStatus,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
