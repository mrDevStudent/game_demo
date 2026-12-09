import {
  AvatarGender,
  CanvasProgressSnapshot,
  DemographicsData,
  LikertScore,
  ParticipantAccount,
  PreSimulationAnswer,
  PreSimulationResult,
  QuestResult,
  SimPhase,
  SimulationStage,
} from '../types';

export type { CanvasProgressSnapshot };

const RECOVERY_KEY = 'campus_quest_session_recovery_v1';
const LEGACY_SYNC_QUEUE_KEY = 'campus_quest_pending_sync_v1';
const LEGACY_CLOUD_RECOVERY_KEY = 'campus_quest_cloud_recovery_ids_v1';
const ACCOUNTS_CACHE_KEY = 'campus_quest_accounts_cache_v1';
const STAGE_MODE_CACHE_KEY = 'campus_quest_stage_mode_v1';
const LOCKED_SECTIONS_CACHE_KEY = 'campus_quest_locked_sections_v1';

export interface SessionRecoverySnapshot {
  version: 1;
  savedAtMs: number;
  phase: SimPhase;
  activeStageMode: SimulationStage;
  selectedAvatar: AvatarGender;
  demographics: DemographicsData | null;
  activeAccount: ParticipantAccount | null;
  preParticipantCode?: string;
  preSubmissionId?: string;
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

function isStorageAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function clearLegacySyncStorage(): void {
  if (!isStorageAvailable()) return;
  try {
    window.localStorage.removeItem(LEGACY_SYNC_QUEUE_KEY);
    window.localStorage.removeItem(LEGACY_CLOUD_RECOVERY_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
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
  if (
    (snapshot.phase === 'pre_complete' || snapshot.phase === 'complete') &&
    snapshot.archiveConfirmed === true
  ) {
    return false;
  }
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
