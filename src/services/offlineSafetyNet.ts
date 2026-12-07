import {
  AvatarGender,
  DemographicsData,
  LikertScore,
  ParticipantAccount,
  PreSimulationAnswer,
  PreSimulationResult,
  QuestionnaireAnswer,
  QuestResult,
  RoomId,
  SimPhase,
  SimulationStage,
  TelemetryEvent,
} from '../types';

const RECOVERY_KEY = 'campus_quest_session_recovery_v1';
const SYNC_QUEUE_KEY = 'campus_quest_pending_sync_v1';
const ACCOUNTS_CACHE_KEY = 'campus_quest_accounts_cache_v1';
const STAGE_MODE_CACHE_KEY = 'campus_quest_stage_mode_v1';
const LOCKED_SECTIONS_CACHE_KEY = 'campus_quest_locked_sections_v1';

export interface CanvasProgressSnapshot {
  stage: SimulationStage;
  answeredByRoom: Record<RoomId, QuestionnaireAnswer[]>;
  roomOrder: RoomId[];
  elapsedMs: number;
  moveTimeMs: number;
  events: TelemetryEvent[];
  samples: [number, number, number][];
}

export interface SessionRecoverySnapshot {
  version: 1;
  savedAtMs: number;
  phase: SimPhase;
  activeStageMode: SimulationStage;
  selectedAvatar: AvatarGender;
  demographics: DemographicsData | null;
  activeAccount: ParticipantAccount | null;
  preAnswers: PreSimulationAnswer[];
  preDurationMs: number;
  preResult: PreSimulationResult | null;
  pendingPostResult: QuestResult | null;
  result: QuestResult | null;
  canvasProgress: CanvasProgressSnapshot | null;
  part4Ratings: Record<string, LikertScore>;
  part4SectionIndex: number;
  part4ElapsedMs: number;
  wasOfflineDuringSession: boolean;
  archiveConfirmed?: boolean;
}

export type PendingSyncItem =
  | {
      id: string;
      kind: 'pre';
      createdAtMs: number;
      payload: PreSimulationResult;
      lastError?: string;
      lastAttemptAtMs?: number;
      retryCount?: number;
      nextRetryAtMs?: number;
    }
  | {
      id: string;
      kind: 'post';
      createdAtMs: number;
      result: QuestResult;
      account: ParticipantAccount;
      lastError?: string;
      lastAttemptAtMs?: number;
      retryCount?: number;
      nextRetryAtMs?: number;
    };

function isStorageAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function saveRecoverySnapshot(snapshot: SessionRecoverySnapshot): void {
  if (!isStorageAvailable()) return;
  try {
    window.localStorage.setItem(RECOVERY_KEY, JSON.stringify(snapshot));
  } catch {
    // If storage quota is tight, strip heavy spatial samples and events while keeping answers intact
    try {
      const compact: SessionRecoverySnapshot = {
        ...snapshot,
        canvasProgress: snapshot.canvasProgress
          ? {
              ...snapshot.canvasProgress,
              events: [],
              samples: [],
            }
          : null,
        pendingPostResult: snapshot.pendingPostResult
          ? {
              ...snapshot.pendingPostResult,
              events: [],
              samples: [],
            }
          : null,
        result: snapshot.result
          ? {
              ...snapshot.result,
              events: [],
              samples: [],
            }
          : null,
      };
      window.localStorage.setItem(RECOVERY_KEY, JSON.stringify(compact));
    } catch {
      // Ignore unrecoverable storage quota errors
    }
  }
}

export function loadRecoverySnapshot(): SessionRecoverySnapshot | null {
  if (!isStorageAvailable()) return null;
  try {
    const raw = window.localStorage.getItem(RECOVERY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionRecoverySnapshot>;
    if (!parsed || parsed.version !== 1 || !parsed.phase) return null;
    return parsed as SessionRecoverySnapshot;
  } catch {
    return null;
  }
}

export function clearRecoverySnapshot(): void {
  if (!isStorageAvailable()) return;
  try {
    window.localStorage.removeItem(RECOVERY_KEY);
  } catch {
    // Ignore
  }
}

export function hasResumableProgress(snapshot: SessionRecoverySnapshot | null): boolean {
  if (!snapshot) return false;
  if (snapshot.phase === 'landing') return false;
  return Boolean(snapshot.demographics || snapshot.activeAccount || snapshot.preResult || snapshot.result);
}

export function countRecoveryProgress(snapshot: SessionRecoverySnapshot): {
  answered: number;
  total: number;
  stageLabel: string;
} {
  if (snapshot.phase === 'part4_survey') {
    return {
      answered: Object.keys(snapshot.part4Ratings ?? {}).length,
      total: 20,
      stageLabel: 'Survey',
    };
  }
  if (snapshot.phase === 'pre_complete') {
    return {
      answered: snapshot.preResult?.preAnswers.length ?? 20,
      total: 20,
      stageLabel: 'Pre-Simulation Complete',
    };
  }
  if (snapshot.phase === 'complete') {
    return {
      answered: 20,
      total: 20,
      stageLabel: 'Simulation Complete',
    };
  }
  const byRoom = snapshot.canvasProgress?.answeredByRoom;
  const answered = byRoom
    ? (byRoom.classroom?.length ?? 0) +
      (byRoom.library?.length ?? 0) +
      (byRoom.canteen?.length ?? 0) +
      (byRoom.principal?.length ?? 0)
    : 0;
  const stageLabel =
    snapshot.phase === 'pre_briefing' || snapshot.phase === 'pre_playing'
      ? 'Pre-Simulation'
      : 'Post-Simulation';
  return { answered, total: 20, stageLabel };
}

export function loadPendingSyncQueue(): PendingSyncItem[] {
  if (!isStorageAvailable()) return [];
  try {
    const raw = window.localStorage.getItem(SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as PendingSyncItem[]).sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'pre' ? -1 : 1;
      return a.createdAtMs - b.createdAtMs;
    });
  } catch {
    return [];
  }
}

export function enqueuePendingSync(item: PendingSyncItem): void {
  if (!isStorageAvailable()) return;
  try {
    const existing = loadPendingSyncQueue().filter((x) => x.id !== item.id);
    existing.push(item);
    window.localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage error
  }
}

function isStructuralSyncError(errorMessage?: string): boolean {
  if (!errorMessage) return false;
  const lower = errorMessage.toLowerCase();
  return (
    lower.includes('missing or insufficient permissions') ||
    lower.includes('duplicate name') ||
    lower.includes('already registered') ||
    lower.includes('was not found on server') ||
    lower.includes('already marked completed') ||
    lower.includes('already marked post-completed') ||
    lower.includes('disallowed') ||
    lower.includes('archived on server') ||
    lower.includes('only recorded') ||
    lower.includes('invalid accountkey') ||
    lower.includes('invalid submissionid')
  );
}

export function isPendingSyncItemDueForAutoRetry(
  item: PendingSyncItem,
  now = Date.now()
): boolean {
  if (typeof item.nextRetryAtMs !== 'number') return true;
  return now >= item.nextRetryAtMs;
}

export function updatePendingSyncItemError(id: string, errorMessage?: string): void {
  if (!isStorageAvailable()) return;
  try {
    const queue = loadPendingSyncQueue();
    let changed = false;
    const now = Date.now();
    const next = queue.map((item) => {
      if (item.id !== id) return item;
      changed = true;
      const nextRetryCount = (item.retryCount ?? 0) + 1;
      const backoffMs = isStructuralSyncError(errorMessage)
        ? 10 * 60 * 1000
        : Math.min(5 * 60 * 1000, 15 * 1000 * Math.pow(2, Math.min(4, nextRetryCount - 1)));
      return {
        ...item,
        lastAttemptAtMs: now,
        retryCount: nextRetryCount,
        nextRetryAtMs: now + backoffMs,
        lastError: errorMessage ? errorMessage.slice(0, 300) : undefined,
      };
    });
    if (changed) {
      window.localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage error
  }
}

export function removePendingSyncItem(id: string): void {
  if (!isStorageAvailable()) return;
  try {
    const filtered = loadPendingSyncQueue().filter((x) => x.id !== id);
    if (filtered.length === 0) {
      window.localStorage.removeItem(SYNC_QUEUE_KEY);
    } else {
      window.localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(filtered));
    }
  } catch {
    // Ignore
  }
}

export function loadCachedAccounts(): ParticipantAccount[] {
  if (!isStorageAvailable()) return [];
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ParticipantAccount[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedAccounts(accounts: ParticipantAccount[]): void {
  if (!isStorageAvailable()) return;
  try {
    const merged = mergeAccounts(loadCachedAccounts(), accounts);
    window.localStorage.setItem(ACCOUNTS_CACHE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore
  }
}

export function replaceCachedAccounts(accounts: ParticipantAccount[]): void {
  if (!isStorageAvailable()) return;
  try {
    const sorted = [...accounts].sort((a, b) =>
      a.demographics.name.localeCompare(b.demographics.name, undefined, { sensitivity: 'base' })
    );
    window.localStorage.setItem(ACCOUNTS_CACHE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore
  }
}

export function removeCachedAccount(accountKey: string): void {
  if (!isStorageAvailable()) return;
  try {
    const remaining = loadCachedAccounts().filter((a) => a.accountKey !== accountKey);
    window.localStorage.setItem(ACCOUNTS_CACHE_KEY, JSON.stringify(remaining));
  } catch {
    // Ignore
  }
}

export function upsertCachedAccount(account: ParticipantAccount): void {
  if (!isStorageAvailable()) return;
  try {
    const existing = loadCachedAccounts().filter((a) => a.accountKey !== account.accountKey);
    existing.push(account);
    existing.sort((a, b) =>
      a.demographics.name.localeCompare(b.demographics.name, undefined, { sensitivity: 'base' })
    );
    window.localStorage.setItem(ACCOUNTS_CACHE_KEY, JSON.stringify(existing));
  } catch {
    // Ignore
  }
}

export function mergeAccounts(
  localList: ParticipantAccount[],
  remoteList: ParticipantAccount[]
): ParticipantAccount[] {
  const map = new Map<string, ParticipantAccount>();
  for (const item of localList) {
    map.set(item.accountKey, item);
  }
  for (const item of remoteList) {
    const prev = map.get(item.accountKey);
    if (!prev) {
      map.set(item.accountKey, item);
    } else {
      // Preserve postCompleted if either source already completed it locally
      map.set(item.accountKey, {
        ...item,
        postCompleted: item.postCompleted || prev.postCompleted,
        archiveStatus: item.archiveStatus ?? prev.archiveStatus ?? 'active',
      });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.demographics.name.localeCompare(b.demographics.name, undefined, { sensitivity: 'base' })
  );
}

export function saveCachedStageMode(stage: SimulationStage): void {
  if (!isStorageAvailable()) return;
  try {
    window.localStorage.setItem(STAGE_MODE_CACHE_KEY, stage);
  } catch {
    // Ignore
  }
}

export function loadCachedStageMode(): SimulationStage | null {
  if (!isStorageAvailable()) return null;
  try {
    const val = window.localStorage.getItem(STAGE_MODE_CACHE_KEY);
    return val === 'post' ? 'post' : val === 'pre' ? 'pre' : null;
  } catch {
    return null;
  }
}

export function saveCachedLockedSections(sections: string[]): void {
  if (!isStorageAvailable()) return;
  try {
    window.localStorage.setItem(LOCKED_SECTIONS_CACHE_KEY, JSON.stringify(sections));
  } catch {
    // Ignore
  }
}

export function loadCachedLockedSections(): string[] {
  if (!isStorageAvailable()) return [];
  try {
    const raw = window.localStorage.getItem(LOCKED_SECTIONS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}
