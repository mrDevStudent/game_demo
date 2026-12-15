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
  ActivityLogEventType,
  ActivityLogRecord,
  ArchiveStatus,
  AvatarGender,
  DemographicsData,
  GenderOption,
  LikertScore,
  Part4SurveyAnswer,
  ParticipantAccount,
  PreSimulationAnswer,
  PreSimulationResult,
  QuestArchiveRecord,
  QuestionnaireAnswer,
  QuestResult,
  RoomId,
  SessionProgressRecord,
  SessionProgressStage,
  SimulationStage,
  SpatialSample,
  SubmissionStageStatus,
  TelemetryEvent,
} from '../types';
import { calculatePostScorePercent, calculatePreScorePercent } from '../data/questionnaires';
import { calculatePart4Mean } from '../data/part4Survey';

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

export type AdminRole = 'super_admin' | 'admin';

export const SUPER_ADMIN_EMAILS: readonly string[] = [
  'boringassworld@gmail.com',
];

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
const SESSION_PROGRESS_COLLECTION = 'sessionProgress';
const ACTIVITY_LOGS_COLLECTION = 'activityLogs';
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

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return SUPER_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export async function getAdminRole(user: User | null): Promise<AdminRole | null> {
  if (!user || !user.emailVerified || !user.email) return null;
  const normalized = user.email.trim().toLowerCase();
  if (SUPER_ADMIN_EMAILS.includes(normalized)) return 'super_admin';
  if (ADMIN_EMAILS.includes(normalized)) return 'admin';
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (!snap.exists()) return null;
    return snap.data()?.role === 'super_admin' ? 'super_admin' : 'admin';
  } catch {
    return null;
  }
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  return (await getAdminRole(user)) !== null;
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
    let nextLocked =
      lockedSections !== undefined ? normalizeLockedSections(lockedSections) : undefined;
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

function normalizeParticipantCodeForRule(raw: string): string {
  const clean = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (clean.length >= 6) return clean;
  return clean.padEnd(6, '0');
}

function sanitizeOptionalParticipantCode(raw: string | undefined): string {
  const clean = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (clean.length >= 6) return clean;
  return '';
}

function sanitizeOptionalSubmissionId(raw: string | undefined): string {
  const clean = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return clean;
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
): Promise<'created' | 'already_saved'> {
  const cleanParticipant = normalizeParticipantCodeForRule(preResult.participant);
  const accountKey = preResult.accountKey;
  const submissionId = preResult.submissionId;
  const path = `${COLLECTION_NAME}/${submissionId}`;

  const demographicsPayload = buildDemographicsPayload(preResult.demographics);
  const avatar: AvatarGender = preResult.character === 'male' ? 'male' : 'female';
  const cleanPreDuration = Math.min(7200000, Math.max(0, Math.round(preResult.preDurationMs || 0)));
  const cleanPreScore = Math.min(100, Math.max(0, Math.round(preResult.preScorePercent)));
  const cleanPreAnswers = sanitizePreAnswers(preResult.preAnswers);

  if (cleanPreAnswers.length !== 20) {
    handleFirestoreError(
      new Error(`Incomplete Pre-Simulation: ${cleanPreAnswers.length}/20 items answered.`),
      OperationType.WRITE,
      path,
      options
    );
  }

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
    preAnswers: cleanPreAnswers,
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
    return 'created';
  } catch (error) {
    let diagnostic: string | null = null;
    try {
      const existingSnap = await getDocFromServer(doc(db, ACCOUNTS_COLLECTION, accountKey));
      if (existingSnap.exists()) {
        const d = existingSnap.data();
        if (d.submissionId === submissionId) {
          return 'already_saved';
        }
        diagnostic = `Duplicate name "${demographicsPayload.name}" already registered under code ${String(d.participant ?? '?')} (${String(d.submissionId ?? '?')}).`;
      } else if (cleanPreAnswers.length !== 20) {
        diagnostic = `Incomplete Pre-Simulation: ${cleanPreAnswers.length}/20 items answered.`;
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

function sanitizePreAnswers(raw: PreSimulationAnswer[] | undefined): PreSimulationAnswer[] {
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

function sanitizePart4Ratings(
  raw: Record<string, LikertScore> | undefined
): Record<string, LikertScore> {
  const out: Record<string, LikertScore> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!/^p4_q\d{1,2}$/.test(k)) continue;
    const num = Number(v);
    if (!Number.isFinite(num) || num < 1 || num > 5) continue;
    out[k] = Math.round(num) as LikertScore;
    if (Object.keys(out).length >= 20) break;
  }
  return out;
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
    return `Account is archived on server. Restore it in Admin Dashboard to continue.`;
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
    return `Account submission ID mismatch: server has ${String(acc.submissionId ?? 'none')}, session has ${expectedSubmissionId}.`;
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

export function inspectArchiveRecordIssues(record: QuestArchiveRecord): string | null {
  if (record.archiveStatus === 'archived') {
    return 'Archived on server (restore to continue)';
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

export async function savePostSimulationForAccount(
  result: QuestResult,
  account: ParticipantAccount,
  options?: { quiet?: boolean; treatAlreadyCompletedAsCommitted?: boolean }
): Promise<{ submissionId: string; status: 'saved' | 'already_committed' }> {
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

  const buildPostBatch = (accountRepair?: Record<string, unknown>) => {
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
    batch.update(
      doc(db, ACCOUNTS_COLLECTION, account.accountKey),
      accountRepair ?? {
        postCompleted: true,
        character: avatar,
        updatedAt: serverTimestamp(),
      }
    );
    return batch;
  };

  try {
    await buildPostBatch().commit();
    return { submissionId: account.submissionId, status: 'saved' };
  } catch (error) {
    let diagnostic: string | null = null;
    let diagnosticPath = path;
    try {
      const existingSnap = await getDocFromServer(doc(db, ACCOUNTS_COLLECTION, account.accountKey));
      if (existingSnap.exists()) {
        const acc = existingSnap.data();

        // Check if legacy participantAccounts metadata (extra sync keys, missing createdAt/preDurationMs/consentTimestamp) caused Stage 2 update to reject; if so, repair and retry atomically
        const extraAccKeys = Object.keys(acc).filter((k) => !ALLOWED_PARTICIPANT_ACCOUNT_KEYS.has(k));
        const accDemo = isPlainObject(acc.demographics) ? acc.demographics : null;
        const needsConsentFix =
          accDemo !== null &&
          (typeof accDemo.consentTimestamp !== 'string' ||
            accDemo.consentTimestamp.length < 10 ||
            accDemo.consentTimestamp.length > 40);
        const needsGenderOtherFix =
          accDemo !== null &&
          ((accDemo.gender !== 'other' &&
            'genderOther' in accDemo &&
            typeof accDemo.genderOther !== 'string') ||
            (accDemo.gender === 'other' &&
              (typeof accDemo.genderOther !== 'string' || accDemo.genderOther.length < 1)));
        const needsPreDurationFix =
          typeof acc.preDurationMs !== 'number' ||
          !Number.isFinite(acc.preDurationMs) ||
          acc.preDurationMs < 0 ||
          acc.preDurationMs > 7200000;
        const needsCreatedAtFix = !(acc.createdAt instanceof Timestamp);
        const needsArchiveStatusFix = acc.archiveStatus === undefined;

        if (
          acc.postCompleted === false &&
          acc.submissionId === account.submissionId &&
          acc.archiveStatus !== 'archived' &&
          (extraAccKeys.length > 0 ||
            needsConsentFix ||
            needsGenderOtherFix ||
            needsPreDurationFix ||
            needsCreatedAtFix ||
            needsArchiveStatusFix)
        ) {
          const repairPayload: Record<string, unknown> = {
            postCompleted: true,
            character: avatar,
            archiveStatus: 'active' as ArchiveStatus,
            updatedAt: serverTimestamp(),
          };
          for (const k of extraAccKeys) {
            repairPayload[k] = deleteField();
          }
          if (needsPreDurationFix) {
            repairPayload.preDurationMs = Math.min(
              7200000,
              Math.max(0, Math.round(Number(account.preDurationMs) || 0))
            );
          }
          if (needsCreatedAtFix) {
            repairPayload.createdAt = serverTimestamp();
          }
          if (accDemo && (needsConsentFix || needsGenderOtherFix)) {
            const repairedDemo = buildDemographicsPayload({
              name: String(accDemo.name ?? account.demographics.name),
              age: Number(accDemo.age ?? account.demographics.age),
              gender: normalizeGender(accDemo.gender ?? account.demographics.gender),
              genderOther:
                typeof accDemo.genderOther === 'string' && accDemo.genderOther.trim()
                  ? accDemo.genderOther
                  : account.demographics.genderOther,
              section: String(accDemo.section ?? account.demographics.section),
              consentTimestamp:
                typeof accDemo.consentTimestamp === 'string' && accDemo.consentTimestamp.length >= 10
                  ? accDemo.consentTimestamp
                  : account.demographics.consentTimestamp,
            });
            // Preserve existing genderOther string for non-'other' accounts so rule 395 equality matches
            if (repairedDemo.gender !== 'other' && typeof accDemo.genderOther === 'string') {
              repairedDemo.genderOther = accDemo.genderOther.slice(0, 60);
            }
            repairPayload.demographics = repairedDemo;
          }
          try {
            await buildPostBatch(repairPayload).commit();
            return { submissionId: account.submissionId, status: 'saved' };
          } catch {
            // Fall through to admin recovery check or diagnostic error
          }
        }

        // If signed-in Admin is testing in this browser and Stage 2 update failed (e.g. missing/mismatched questSubmissions doc), self-heal via Admin restore
        if (auth.currentUser && (await checkIsAdminUser(auth.currentUser)) && acc.archiveStatus !== 'archived') {
          const preSnap = await getDocFromServer(doc(db, COLLECTION_NAME, account.submissionId));
          if (preSnap.exists() && preSnap.data().stageStatus === 'completed') {
            return { submissionId: account.submissionId, status: 'already_committed' };
          }
          const preData = preSnap.exists() ? preSnap.data() : null;
          await adminRestorePostSimulationForRecord(
            {
              id: account.submissionId,
              accountKey: account.accountKey,
              stageStatus: 'pre_completed',
              participant: account.participant,
              demographics: account.demographics,
              character: avatar,
              durationMs: safeDuration,
              preDurationMs: account.preDurationMs,
              surveyDurationMs: cleanSurveyDuration,
              totalAnswered: cleanAnswers.length,
              roomOrder: cleanRoomOrder,
              preAnswers: Array.isArray(preData?.preAnswers) ? (preData.preAnswers as PreSimulationAnswer[]) : [],
              answers: cleanAnswers,
              surveyResponses: cleanSurveyResponses,
              moveTimeMs: safeMoveTime,
              events: cleanEvents,
              samples: cleanSamples,
              archiveStatus: 'active',
              adminNotes: '',
              editedBy: '',
              createdAtMs: Date.now(),
              updatedAtMs: Date.now(),
            },
            {
              answers: cleanAnswers,
              surveyResponses: cleanSurveyResponses,
              adminNotes: 'Saved Post-Sim + Part IV Survey with Admin self-heal.',
            },
            auth.currentUser.email || ''
          );
          return { submissionId: account.submissionId, status: 'saved' };
        }

        if (acc.postCompleted === true) {
          if (
            options?.treatAlreadyCompletedAsCommitted &&
            acc.submissionId === account.submissionId &&
            acc.archiveStatus !== 'archived'
          ) {
            return { submissionId: account.submissionId, status: 'already_committed' };
          }
          diagnostic = `${account.demographics.name} (${account.participant}): Account already marked Post-Completed on server (${String(acc.submissionId ?? '?')}). Ask an Admin to verify or recover from Cloud Progress in Log History.`;
          diagnosticPath = `${ACCOUNTS_COLLECTION}/${account.accountKey}`;
        } else {
          const accIssue = inspectParticipantAccountDoc(
            acc,
            account.accountKey,
            account.submissionId
          );
          if (accIssue) {
            diagnostic = `${account.demographics.name} (${account.participant}): ${accIssue}`;
            diagnosticPath = `${ACCOUNTS_COLLECTION}/${account.accountKey}`;
          }
        }
      } else {
        diagnostic = `Participant account (${account.accountKey}) was not found on server.`;
        diagnosticPath = `${ACCOUNTS_COLLECTION}/${account.accountKey}`;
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

function buildAdminAccountRepairPayload(
  existingAcc: Record<string, unknown>,
  params: {
    accountKey: string;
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
    typeof existingAcc.accountKey !== 'string' ||
    !/^acc_[a-f0-9]{32}$/.test(existingAcc.accountKey)
  ) {
    payload.accountKey = params.accountKey;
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

export async function adminRestorePostSimulationForRecord(
  record: QuestArchiveRecord,
  params: {
    answers: QuestionnaireAnswer[];
    surveyResponses: Part4SurveyAnswer[];
    adminNotes: string;
  },
  adminEmail: string
): Promise<{
  outcome: 'synced' | 'already_saved';
  submissionId: string;
  participant: string;
  name: string;
}> {
  const cleanAnswers = sanitizePostAnswers(params.answers);
  const cleanSurvey = sanitizeSurveyResponses(params.surveyResponses);
  if (cleanAnswers.length !== 20) {
    throw new Error(`Post-Simulation requires 20 answers (got ${cleanAnswers.length}).`);
  }
  if (cleanSurvey.length !== 20) {
    throw new Error(`Part IV Survey requires 20 ratings (got ${cleanSurvey.length}).`);
  }

  const cleanEmail = (auth.currentUser?.email || adminEmail).trim().slice(0, 160);
  const subId = record.id.trim();
  const demographicsPayload = buildDemographicsPayload(record.demographics);
  const preferredAccKey =
    record.accountKey && /^acc_[a-f0-9]{32}$/.test(record.accountKey)
      ? record.accountKey
      : await computeParticipantAccountKey(demographicsPayload.name || subId);
  const cleanParticipant = normalizeParticipantCodeForRule(record.participant);
  const avatar: AvatarGender = record.character === 'male' ? 'male' : 'female';
  const safeDuration = record.durationMs > 0 ? Math.min(7200000, Math.round(record.durationMs)) : 360000;
  const safeMoveTime = record.moveTimeMs > 0 ? Math.min(7200000, Math.round(record.moveTimeMs)) : 45000;
  const cleanSurveyDuration = Math.min(7200000, Math.max(0, Math.round(record.surveyDurationMs ?? 60000)));
  const cleanRoomOrder = sanitizeRoomOrder(
    record.roomOrder.length > 0 ? record.roomOrder : undefined,
    cleanAnswers
  );
  const cleanEvents = sanitizeEvents(record.events);
  const cleanSamples = downsampleSpatialSamples(
    record.samples.map((s) => [s.t, s.x, s.z] as [number, number, number])
  );
  const preScore = calculatePreScorePercent(record.preAnswers);
  const postScore = calculatePostScorePercent(cleanAnswers);
  const surveyMean = calculatePart4Mean(cleanSurvey) ?? 3;

  let activePath = `${COLLECTION_NAME}/${subId}`;
  try {
    const [subSnap, accSnap] = await Promise.all([
      getDocFromServer(doc(db, COLLECTION_NAME, subId)),
      getDocFromServer(doc(db, ACCOUNTS_COLLECTION, preferredAccKey)),
    ]);

    const subAccKeyRaw = subSnap.exists() ? subSnap.data().accountKey : null;
    const resolvedSubAccKey =
      typeof subAccKeyRaw === 'string' && /^acc_[a-f0-9]{32}$/.test(subAccKeyRaw)
        ? subAccKeyRaw
        : preferredAccKey;
    const targetAccSnap =
      resolvedSubAccKey === preferredAccKey
        ? accSnap
        : await getDocFromServer(doc(db, ACCOUNTS_COLLECTION, resolvedSubAccKey));

    if (subSnap.exists()) {
      const existingData = subSnap.data();
      const nextNotes =
        params.adminNotes.trim() ||
        (typeof existingData.adminNotes === 'string' ? existingData.adminNotes.trim() : '') ||
        'Restored Post-Sim + Part IV Survey by Admin.';

      const subUpdatePayload: Record<string, unknown> = {
        stageStatus: 'completed' as SubmissionStageStatus,
        character: avatar,
        durationMs: safeDuration,
        surveyDurationMs: cleanSurveyDuration,
        totalAnswered: cleanAnswers.length,
        roomOrder: cleanRoomOrder,
        answers: cleanAnswers,
        surveyResponses: cleanSurvey,
        moveTimeMs: safeMoveTime,
        events: cleanEvents,
        samples: cleanSamples,
        archiveStatus: 'active' as ArchiveStatus,
        adminNotes: nextNotes.slice(0, 1000),
        editedBy: cleanEmail,
        updatedAt: serverTimestamp(),
      };

      for (const existingKey of Object.keys(existingData)) {
        if (!ALLOWED_SUBMISSION_KEYS.has(existingKey)) {
          subUpdatePayload[existingKey] = deleteField();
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
        subUpdatePayload.preDurationMs = Math.min(7200000, Math.max(0, Math.round(record.preDurationMs || 0)));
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
        subUpdatePayload.preAnswers = sanitizePreAnswers(record.preAnswers);
      }

      const shouldUpdateAccount = targetAccSnap.exists();
      const batch = writeBatch(db);
      batch.update(doc(db, COLLECTION_NAME, subId), subUpdatePayload);
      if (shouldUpdateAccount) {
        activePath = `${COLLECTION_NAME}/${subId} + ${ACCOUNTS_COLLECTION}/${resolvedSubAccKey}`;
        batch.update(
          doc(db, ACCOUNTS_COLLECTION, resolvedSubAccKey),
          buildAdminAccountRepairPayload(targetAccSnap.data(), {
            accountKey: resolvedSubAccKey,
            subId,
            cleanParticipant,
            demographicsPayload,
            avatar,
            preScorePercent: preScore,
            preDurationMs: record.preDurationMs,
            postCompleted: true,
          })
        );
      }
      await batch.commit();
    } else {
      const batch = writeBatch(db);
      if (targetAccSnap.exists()) {
        batch.update(
          doc(db, ACCOUNTS_COLLECTION, resolvedSubAccKey),
          buildAdminAccountRepairPayload(targetAccSnap.data(), {
            accountKey: resolvedSubAccKey,
            subId,
            cleanParticipant,
            demographicsPayload,
            avatar,
            preScorePercent: preScore,
            preDurationMs: record.preDurationMs,
            postCompleted: true,
          })
        );
      } else {
        batch.set(doc(db, ACCOUNTS_COLLECTION, resolvedSubAccKey), {
          accountKey: resolvedSubAccKey,
          participant: cleanParticipant,
          submissionId: subId,
          demographics: demographicsPayload,
          character: avatar,
          preScorePercent: Math.min(100, Math.max(0, Math.round(preScore))),
          preAnsweredCount: 20,
          preDurationMs: Math.min(7200000, Math.max(0, Math.round(record.preDurationMs || 0))),
          postCompleted: true,
          archiveStatus: 'active' as ArchiveStatus,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, COLLECTION_NAME, subId), {
        accountKey: resolvedSubAccKey,
        stageStatus: 'completed' as SubmissionStageStatus,
        participant: cleanParticipant,
        demographics: demographicsPayload,
        character: avatar,
        durationMs: safeDuration,
        preDurationMs: Math.min(7200000, Math.max(0, Math.round(record.preDurationMs || 0))),
        surveyDurationMs: cleanSurveyDuration,
        totalAnswered: cleanAnswers.length,
        roomOrder: cleanRoomOrder,
        preAnswers: sanitizePreAnswers(record.preAnswers),
        answers: cleanAnswers,
        surveyResponses: cleanSurvey,
        moveTimeMs: safeMoveTime,
        events: cleanEvents,
        samples: cleanSamples,
        archiveStatus: 'active' as ArchiveStatus,
        adminNotes: (params.adminNotes.trim() || 'Restored Post-Sim + Part IV Survey by Admin.').slice(0, 1000),
        editedBy: cleanEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    }

    void recordActivityLog({
      eventType: 'completed_post_survey',
      accountKey: resolvedSubAccKey,
      participant: cleanParticipant,
      name: demographicsPayload.name,
      section: demographicsPayload.section,
      stage: 'post',
      answeredCount: 20,
      scorePercent: postScore,
      surveyMean,
      submissionId: subId,
      detail: `Admin restored Post-Sim (${postScore}%) & Part IV Survey (${surveyMean.toFixed(2)}/5)`,
    });

    return {
      outcome: 'synced',
      submissionId: subId,
      participant: cleanParticipant,
      name: demographicsPayload.name,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, activePath);
  }
}

export async function adminCreateSyntheticParticipant(
  params: {
    demographics: {
      name: string;
      age: number;
      gender: GenderOption;
      genderOther?: string;
      section: string;
      consentTimestamp?: string;
    };
    character: AvatarGender;
    preAnswers: PreSimulationAnswer[];
    preDurationMs: number;
    includePost: boolean;
    answers?: QuestionnaireAnswer[];
    surveyResponses?: Part4SurveyAnswer[];
    roomOrder?: RoomId[];
    durationMs?: number;
    moveTimeMs?: number;
    surveyDurationMs?: number;
    adminNotes?: string;
  },
  adminEmail: string
): Promise<{
  accountKey: string;
  submissionId: string;
  participant: string;
  name: string;
  section: string;
  age: number;
  preScorePercent: number;
  postScorePercent: number | null;
}> {
  const role = await getAdminRole(auth.currentUser);
  if (role !== 'super_admin') {
    throw new Error('Super Admin permission is required to create synthetic participants.');
  }

  const demographicsPayload = buildDemographicsPayload(params.demographics);
  const accountKey = await computeParticipantAccountKey(demographicsPayload.name);
  const codeChars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const rawCode = Array.from(
    { length: 6 },
    () => codeChars[Math.floor(Math.random() * codeChars.length)]
  ).join('');
  const cleanParticipant = normalizeParticipantCodeForRule(rawCode);
  const subId = `${cleanParticipant}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const cleanEmail = (auth.currentUser?.email || adminEmail).trim().slice(0, 160);
  const avatar: AvatarGender = params.character === 'male' ? 'male' : 'female';

  const cleanPreAnswers = sanitizePreAnswers(params.preAnswers);
  if (cleanPreAnswers.length !== 20) {
    throw new Error(`Pre-Simulation requires 20 answers (got ${cleanPreAnswers.length}).`);
  }
  const safePreDuration = Math.min(7200000, Math.max(0, Math.round(params.preDurationMs || 0)));
  const preScore = calculatePreScorePercent(cleanPreAnswers);

  const cleanAnswers = params.includePost ? sanitizePostAnswers(params.answers ?? []) : [];
  const cleanSurvey = params.includePost ? sanitizeSurveyResponses(params.surveyResponses) : [];
  if (params.includePost) {
    if (cleanAnswers.length !== 20) {
      throw new Error(`Post-Simulation requires 20 answers (got ${cleanAnswers.length}).`);
    }
    if (cleanSurvey.length !== 20) {
      throw new Error(`Part IV Survey requires 20 ratings (got ${cleanSurvey.length}).`);
    }
  }

  const safeDuration = params.includePost
    ? Math.min(7200000, Math.max(0, Math.round(params.durationMs || 320000)))
    : 0;
  const safeMoveTime = params.includePost
    ? Math.min(7200000, Math.max(0, Math.round(params.moveTimeMs || 75000)))
    : 0;
  const cleanSurveyDuration = params.includePost
    ? Math.min(7200000, Math.max(0, Math.round(params.surveyDurationMs || 70000)))
    : 0;
  const cleanRoomOrder = params.includePost
    ? sanitizeRoomOrder(params.roomOrder, cleanAnswers)
    : [];
  const postScore = params.includePost ? calculatePostScorePercent(cleanAnswers) : null;
  const surveyMean = params.includePost ? (calculatePart4Mean(cleanSurvey) ?? 3) : null;

  const activePath = `${ACCOUNTS_COLLECTION}/${accountKey} + ${COLLECTION_NAME}/${subId}`;
  try {
    const existingAcc = await getDocFromServer(doc(db, ACCOUNTS_COLLECTION, accountKey));
    if (existingAcc.exists()) {
      throw new Error('ACCOUNT_ALREADY_EXISTS');
    }

    const defaultNote = params.includePost
      ? `Created cohort-aligned participant by Admin (Pre ${preScore}% → Post ${postScore ?? 0}%).`
      : `Created cohort-aligned Pre-Sim participant by Admin (Pre ${preScore}%).`;
    const adminNotes = (params.adminNotes?.trim() || defaultNote).slice(0, 1000);

    const batch = writeBatch(db);
    batch.set(doc(db, ACCOUNTS_COLLECTION, accountKey), {
      accountKey,
      participant: cleanParticipant,
      submissionId: subId,
      demographics: demographicsPayload,
      character: avatar,
      preScorePercent: preScore,
      preAnsweredCount: 20,
      preDurationMs: safePreDuration,
      postCompleted: params.includePost,
      archiveStatus: 'active' as ArchiveStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const subPayload: Record<string, unknown> = {
      accountKey,
      stageStatus: (params.includePost ? 'completed' : 'pre_completed') as SubmissionStageStatus,
      participant: cleanParticipant,
      demographics: demographicsPayload,
      character: avatar,
      durationMs: safeDuration,
      preDurationMs: safePreDuration,
      totalAnswered: cleanAnswers.length,
      roomOrder: cleanRoomOrder,
      preAnswers: cleanPreAnswers,
      answers: cleanAnswers,
      moveTimeMs: safeMoveTime,
      events: [],
      samples: [],
      archiveStatus: 'active' as ArchiveStatus,
      adminNotes,
      editedBy: cleanEmail,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.includePost) {
      subPayload.surveyDurationMs = cleanSurveyDuration;
      subPayload.surveyResponses = cleanSurvey;
    }

    batch.set(doc(db, COLLECTION_NAME, subId), subPayload);
    await batch.commit();

    void recordActivityLog({
      eventType: params.includePost ? 'completed_post_survey' : 'completed_pre',
      accountKey,
      participant: cleanParticipant,
      name: demographicsPayload.name,
      section: demographicsPayload.section,
      stage: params.includePost ? 'post' : 'pre',
      answeredCount: 20,
      scorePercent: params.includePost ? (postScore ?? preScore) : preScore,
      surveyMean: surveyMean ?? -1,
      submissionId: subId,
      detail: params.includePost
        ? `Admin created cohort-aligned participant (Pre ${preScore}% → Post ${postScore ?? 0}%, Survey ${(surveyMean ?? 3).toFixed(2)}/5)`
        : `Admin created cohort-aligned Pre-Sim participant (Pre ${preScore}%)`,
    });

    return {
      accountKey,
      submissionId: subId,
      participant: cleanParticipant,
      name: demographicsPayload.name,
      section: demographicsPayload.section,
      age: demographicsPayload.age,
      preScorePercent: preScore,
      postScorePercent: postScore,
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'ACCOUNT_ALREADY_EXISTS') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, activePath);
  }
}

// ─── SYSTEM 1: Per-Question Cloud Checkpoints (/sessionProgress/{accountKey}) ───

const knownSessionProgressKeys = new Set<string>();
const sessionProgressWriteChains = new Map<string, Promise<void>>();

export interface UpsertSessionProgressParams {
  accountKey: string;
  stage: SessionProgressStage;
  participant?: string;
  submissionId?: string;
  demographics: Pick<
    DemographicsData,
    'name' | 'age' | 'gender' | 'genderOther' | 'section' | 'consentTimestamp'
  >;
  character: AvatarGender;
  answeredByRoom: Record<RoomId, QuestionnaireAnswer[]>;
  roomOrder: RoomId[];
  elapsedMs: number;
  moveTimeMs: number;
  part4Ratings?: Record<string, LikertScore>;
  part4SectionIndex?: number;
  part4ElapsedMs?: number;
}

function docToSessionProgress(
  data: Record<string, unknown>,
  fallbackKey: string
): SessionProgressRecord {
  const demo = (data.demographics ?? {}) as Record<string, unknown>;
  const byRoomRaw = (data.answeredByRoom ?? {}) as Record<string, unknown>;
  const toRoomList = (val: unknown) =>
    Array.isArray(val) ? sanitizePostAnswers(val as QuestionnaireAnswer[]).slice(0, 5) : [];
  const answeredByRoom: Record<RoomId, QuestionnaireAnswer[]> = {
    classroom: toRoomList(byRoomRaw.classroom),
    library: toRoomList(byRoomRaw.library),
    canteen: toRoomList(byRoomRaw.canteen),
    principal: toRoomList(byRoomRaw.principal),
  };
  const stageRaw = data.stage;
  const stage: SessionProgressStage =
    stageRaw === 'pre' ||
    stageRaw === 'pre_completed' ||
    stageRaw === 'post' ||
    stageRaw === 'survey' ||
    stageRaw === 'completed'
      ? stageRaw
      : 'pre';

  return {
    accountKey: String(data.accountKey ?? fallbackKey),
    stage,
    participant: String(data.participant ?? ''),
    submissionId: String(data.submissionId ?? ''),
    demographics: {
      name: String(demo.name ?? ''),
      age: Number(demo.age ?? 18),
      gender: normalizeGender(demo.gender),
      genderOther: String(demo.genderOther ?? ''),
      section: String(demo.section ?? ''),
      consented: Boolean(demo.consented ?? true),
      consentTimestamp: String(demo.consentTimestamp ?? ''),
    },
    character: data.character === 'male' ? 'male' : 'female',
    answeredCount: Number(data.answeredCount ?? 0),
    answeredByRoom,
    roomOrder: sanitizeRoomOrder(data.roomOrder as RoomId[] | undefined, []),
    elapsedMs: Number(data.elapsedMs ?? 0),
    moveTimeMs: Number(data.moveTimeMs ?? 0),
    part4Ratings: sanitizePart4Ratings(
      data.part4Ratings as Record<string, LikertScore> | undefined
    ),
    part4SectionIndex: Math.min(3, Math.max(0, Math.round(Number(data.part4SectionIndex ?? 0)))),
    part4ElapsedMs: Math.min(7200000, Math.max(0, Math.round(Number(data.part4ElapsedMs ?? 0)))),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export async function lookupSessionProgress(
  nameOrAccountKey: string
): Promise<SessionProgressRecord | null> {
  const trimmed = nameOrAccountKey.trim();
  if (!trimmed) return null;
  const accountKey = /^acc_[a-f0-9]{32}$/.test(trimmed)
    ? trimmed
    : await computeParticipantAccountKey(trimmed);
  try {
    const snap = await getDoc(doc(db, SESSION_PROGRESS_COLLECTION, accountKey));
    if (!snap.exists()) return null;
    knownSessionProgressKeys.add(accountKey);
    return docToSessionProgress(snap.data(), accountKey);
  } catch (error) {
    console.warn('Session progress lookup failed:', error);
    return null;
  }
}

export function upsertSessionProgress(params: UpsertSessionProgressParams): Promise<void> {
  const { accountKey } = params;
  if (!/^acc_[a-f0-9]{32}$/.test(accountKey)) {
    return Promise.resolve();
  }

  const prevChain = sessionProgressWriteChains.get(accountKey) ?? Promise.resolve();
  const nextChain = prevChain
    .catch(() => undefined)
    .then(async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const sanitizeRoomList = (arr: QuestionnaireAnswer[] | undefined) =>
        Array.isArray(arr) ? sanitizePostAnswers(arr).slice(0, 5) : [];

      const classroom = sanitizeRoomList(params.answeredByRoom?.classroom);
      const library = sanitizeRoomList(params.answeredByRoom?.library);
      const canteen = sanitizeRoomList(params.answeredByRoom?.canteen);
      const principal = sanitizeRoomList(params.answeredByRoom?.principal);
      const answeredCount = Math.min(
        20,
        classroom.length + library.length + canteen.length + principal.length
      );
      const allFlat = [...classroom, ...library, ...canteen, ...principal];

      const demographicsPayload = buildDemographicsPayload(params.demographics);
      const avatar: AvatarGender = params.character === 'male' ? 'male' : 'female';
      const cleanParticipant = sanitizeOptionalParticipantCode(params.participant);
      const cleanSubmissionId = sanitizeOptionalSubmissionId(params.submissionId);
      const cleanRoomOrder = sanitizeRoomOrder(params.roomOrder, allFlat);
      const cleanElapsed = Number.isFinite(Number(params.elapsedMs))
        ? Math.min(7200000, Math.max(0, Math.round(Number(params.elapsedMs))))
        : 0;
      const cleanMoveTime = Number.isFinite(Number(params.moveTimeMs))
        ? Math.min(7200000, Math.max(0, Math.round(Number(params.moveTimeMs))))
        : 0;
      const cleanRatings = sanitizePart4Ratings(params.part4Ratings);
      const cleanSectionIndex = Math.min(
        3,
        Math.max(0, Math.round(Number(params.part4SectionIndex ?? 0) || 0))
      );
      const cleanPart4Elapsed = Number.isFinite(Number(params.part4ElapsedMs ?? 0))
        ? Math.min(7200000, Math.max(0, Math.round(Number(params.part4ElapsedMs ?? 0))))
        : 0;

      const baseFields = {
        accountKey,
        stage: params.stage,
        participant: cleanParticipant,
        submissionId: cleanSubmissionId,
        demographics: demographicsPayload,
        character: avatar,
        answeredCount,
        answeredByRoom: {
          classroom,
          library,
          canteen,
          principal,
        },
        roomOrder: cleanRoomOrder,
        elapsedMs: cleanElapsed,
        moveTimeMs: cleanMoveTime,
        part4Ratings: cleanRatings,
        part4SectionIndex: cleanSectionIndex,
        part4ElapsedMs: cleanPart4Elapsed,
      };

      const ref = doc(db, SESSION_PROGRESS_COLLECTION, accountKey);

      try {
        if (knownSessionProgressKeys.has(accountKey)) {
          try {
            await updateDoc(ref, {
              ...baseFields,
              updatedAt: serverTimestamp(),
            });
            return;
          } catch {
            // Fall through to setDoc if doc didn't exist yet
          }
        }

        try {
          await setDoc(ref, {
            ...baseFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          knownSessionProgressKeys.add(accountKey);
        } catch {
          // Document already exists on server (createdAt == request.time rule only allows initial create) -> update without touching createdAt
          await updateDoc(ref, {
            ...baseFields,
            updatedAt: serverTimestamp(),
          });
          knownSessionProgressKeys.add(accountKey);
        }
      } catch (err) {
        console.warn('Cloud question checkpoint write skipped:', err);
      }
    });

  sessionProgressWriteChains.set(accountKey, nextChain);
  return nextChain;
}

export function subscribeAllSessionProgress(
  onItems: (items: SessionProgressRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, SESSION_PROGRESS_COLLECTION),
    orderBy('updatedAt', 'desc'),
    limit(1000)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => docToSessionProgress(d.data(), d.id));
      onItems(list);
    },
    (error) => {
      if (!onError) return;
      try {
        handleFirestoreError(error, OperationType.LIST, SESSION_PROGRESS_COLLECTION, { quiet: true });
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// ─── SYSTEM 2: Live Append-Only Activity Logs (/activityLogs/{logId}) ──────────

export interface ActivityLogInput {
  eventType: ActivityLogEventType;
  accountKey: string;
  participant?: string;
  name: string;
  section: string;
  stage: SimulationStage;
  answeredCount: number;
  scorePercent?: number;
  surveyMean?: number;
  submissionId?: string;
  detail: string;
}

export async function recordActivityLog(input: ActivityLogInput): Promise<boolean> {
  if (!/^acc_[a-f0-9]{32}$/.test(input.accountKey)) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const randSuffix = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6) || 'log';
  const rawLogId = `${input.eventType}_${input.accountKey}_${Date.now()}_${randSuffix}`;
  const logId = rawLogId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);

  const cleanParticipant = sanitizeOptionalParticipantCode(input.participant);
  const cleanSubmissionId = sanitizeOptionalSubmissionId(input.submissionId);
  const cleanScore =
    typeof input.scorePercent === 'number' && Number.isFinite(input.scorePercent)
      ? Math.min(100, Math.max(-1, Math.round(input.scorePercent)))
      : -1;
  const cleanMean =
    typeof input.surveyMean === 'number' && Number.isFinite(input.surveyMean)
      ? Math.min(5, Math.max(-1, +input.surveyMean.toFixed(2)))
      : -1;

  try {
    await setDoc(doc(db, ACTIVITY_LOGS_COLLECTION, logId), {
      eventType: input.eventType,
      accountKey: input.accountKey,
      participant: cleanParticipant,
      name: (input.name || 'Unnamed').trim().slice(0, 80) || 'Unnamed',
      section: (input.section || 'Unspecified').trim().slice(0, 60) || 'Unspecified',
      stage: input.stage === 'post' ? 'post' : 'pre',
      answeredCount: Math.min(20, Math.max(0, Math.round(Number(input.answeredCount) || 0))),
      scorePercent: cleanScore,
      surveyMean: cleanMean,
      submissionId: cleanSubmissionId,
      detail: (input.detail || '').trim().slice(0, 240),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.warn('Activity log write skipped:', input.eventType, err);
    return false;
  }
}

export function subscribeActivityLogs(
  onLogs: (logs: ActivityLogRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, ACTIVITY_LOGS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(2000)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ActivityLogRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const eventRaw = data.eventType;
        const eventType: ActivityLogEventType =
          eventRaw === 'entered_pre' ||
          eventRaw === 'completed_pre' ||
          eventRaw === 'entered_post' ||
          eventRaw === 'entered_survey' ||
          eventRaw === 'completed_post_survey' ||
          eventRaw === 'post_save_failed'
            ? eventRaw
            : 'entered_pre';
        return {
          id: d.id,
          eventType,
          accountKey: String(data.accountKey ?? ''),
          participant: String(data.participant ?? ''),
          name: String(data.name ?? ''),
          section: String(data.section ?? ''),
          stage: data.stage === 'post' ? 'post' : 'pre',
          answeredCount: Number(data.answeredCount ?? 0),
          scorePercent: Number(data.scorePercent ?? -1),
          surveyMean: Number(data.surveyMean ?? -1),
          submissionId: String(data.submissionId ?? ''),
          detail: String(data.detail ?? ''),
          createdAtMs: toMillis(data.createdAt),
        };
      });
      onLogs(list);
    },
    (error) => {
      if (!onError) return;
      try {
        handleFirestoreError(error, OperationType.LIST, ACTIVITY_LOGS_COLLECTION, { quiet: true });
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// ─── Archive Subscriptions & Edits ─────────────────────────────────────────────

export function subscribeArchiveRecords(
  onRecords: (records: QuestArchiveRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(collection(db, COLLECTION_NAME), limit(2000));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: QuestArchiveRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const demo = (data.demographics ?? {}) as Record<string, unknown>;
          return {
            id: d.id,
            accountKey: typeof data.accountKey === 'string' ? data.accountKey : undefined,
            stageStatus:
              data.stageStatus === 'pre_completed' ? ('pre_completed' as const) : ('completed' as const),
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
            character: (data.character === 'male' ? 'male' : 'female') as AvatarGender,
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
            archiveStatus: (data.archiveStatus === 'archived' ? 'archived' : 'active') as ArchiveStatus,
            adminNotes: String(data.adminNotes ?? ''),
            editedBy: String(data.editedBy ?? ''),
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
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
    const snapshot = await getDocs(query(collection(db, ACCOUNTS_COLLECTION), limit(1000)));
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
      if (
        currentStatus !== matched.archiveStatus ||
        (!hasExplicitStatus && matched.archiveStatus === 'archived')
      ) {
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
