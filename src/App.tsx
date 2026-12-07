import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CampusCanvas, JoystickInput } from './scene/CampusCanvas';
import { DemographicsLanding } from './components/DemographicsLanding';
import { BriefingOverlay } from './components/BriefingOverlay';
import { PreCompletionSummary } from './components/PreCompletionSummary';
import { GameplayHud } from './components/GameplayHud';
import { QuestionnaireOverlay } from './components/QuestionnaireOverlay';
import { Part4SurveyOverlay } from './components/Part4SurveyOverlay';
import { CompletionSummary } from './components/CompletionSummary';
import { AreaFeedbackModal } from './components/AreaFeedbackCard';
import { AdminDashboard } from './components/AdminDashboard';
import { SessionRecoveryOverlay } from './components/SessionRecoveryOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AreaScoreResult, calculateSingleAreaFeedback } from './data/areaFeedback';
import {
  computeParticipantAccountKey,
  listParticipantAccounts,
  lookupParticipantAccount,
  markCloudRecoveryResolved,
  reportPendingSyncItemToCloud,
  savePostSimulationForAccount,
  savePreSimulationAccount,
  SimulationModeMeta,
  subscribeSimulationMode,
  wakeFirestoreNetwork,
} from './services/firebaseArchive';
import {
  CanvasProgressSnapshot,
  clearRecoverySnapshot,
  enqueuePendingSync,
  hasResumableProgress,
  isPendingSyncItemDueForAutoRetry,
  loadCachedAccounts,
  loadCachedLockedSections,
  loadCachedStageMode,
  loadPendingSyncQueue,
  loadRecoverySnapshot,
  mergeAccounts,
  removeCachedAccount,
  removePendingSyncItem,
  replaceCachedAccounts,
  saveCachedLockedSections,
  saveCachedStageMode,
  saveRecoverySnapshot,
  SessionRecoverySnapshot,
  updatePendingSyncItemError,
  upsertCachedAccount,
} from './services/offlineSafetyNet';
import { soundEngine } from './audio/soundEngine';
import {
  calculatePreScorePercent,
  TOTAL_PRE_QUESTIONS,
  TOTAL_QUESTIONNAIRES,
} from './data/questionnaires';
import {
  AvatarGender,
  CampusMode,
  DemographicsData,
  LikertScore,
  OptionLetter,
  Part4SurveyAnswer,
  ParticipantAccount,
  PatientQuestion,
  PreSimulationAnswer,
  PreSimulationResult,
  QuestionnaireAnswer,
  QuestResult,
  RoomId,
  RoomProgress,
  SimPhase,
  SimulationStage,
} from './types';

function generateParticipantCode(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

const ARCHIVE_TIMEOUT_MS = 30000;
const BACKGROUND_SYNC_TIMEOUT_MS = 30000;

class ArchiveTimeoutError extends Error {
  constructor() {
    super('Archive request timed out');
    this.name = 'ArchiveTimeoutError';
  }
}

function formatArchiveError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      return parsed.path ? `${parsed.error} (${parsed.path})` : parsed.error;
    }
  } catch {
    // Not a JSON-wrapped Firestore error
  }
  return raw;
}

function withArchiveTimeout<T>(promise: Promise<T>, ms = ARCHIVE_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new ArchiveTimeoutError());
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export default function App() {
  const [phase, setPhase] = useState<SimPhase>('landing');
  const [activeStageMode, setActiveStageMode] = useState<SimulationStage>(
    () => loadCachedStageMode() ?? 'pre'
  );
  const [lockedSections, setLockedSections] = useState<string[]>(
    () => loadCachedLockedSections()
  );
  const [stageModeMeta, setStageModeMeta] = useState<SimulationModeMeta | undefined>(undefined);
  const [stageConfigReady, setStageConfigReady] = useState(false);

  const [selectedAvatar, setSelectedAvatar] = useState<AvatarGender>('female');
  const [demographics, setDemographics] = useState<DemographicsData | null>(null);
  const [activeAccount, setActiveAccount] = useState<ParticipantAccount | null>(null);
  const [preAnswers, setPreAnswers] = useState<PreSimulationAnswer[]>([]);
  const [preDurationMs, setPreDurationMs] = useState(0);
  const [preResult, setPreResult] = useState<PreSimulationResult | null>(null);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  const [rooms, setRooms] = useState<RoomProgress[]>([]);
  const [campusMode, setCampusMode] = useState<CampusMode>('outdoor');
  const [activeRoomId, setActiveRoomId] = useState<RoomId | null>(null);
  const [activeQuestion, setActiveQuestion] = useState<PatientQuestion | null>(null);
  const [roomCounter, setRoomCounter] = useState<{
    roomName: string;
    current: number;
    total: number;
  } | null>(null);

  const [elapsedMs, setElapsedMs] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingPostResult, setPendingPostResult] = useState<QuestResult | null>(null);
  const [result, setResult] = useState<QuestResult | null>(null);
  const [completedAreaFeedback, setCompletedAreaFeedback] = useState<{
    result: AreaScoreResult;
    completedAreasCount: number;
    isFinalArea: boolean;
  } | null>(null);
  const [archiveState, setArchiveState] = useState<'saving' | 'saved' | 'offline_queued' | 'error'>(
    'saving'
  );
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archiveConfirmed, setArchiveConfirmed] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(
    () => loadPendingSyncQueue().length
  );
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [recoveryPrompt, setRecoveryPrompt] = useState<{
    mode: 'startup_recovery' | 'connection_interrupted';
    snapshot: SessionRecoverySnapshot;
  } | null>(() => {
    const saved = loadRecoverySnapshot();
    return hasResumableProgress(saved) && saved
      ? { mode: 'startup_recovery', snapshot: saved }
      : null;
  });
  const [part4InitialDraft, setPart4InitialDraft] = useState<{
    ratings: Record<string, LikertScore>;
    sectionIndex: number;
    elapsedMs: number;
  }>({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });

  const [sessionResetKey, setSessionResetKey] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [followCamera, setFollowCamera] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    try {
      return window.localStorage.getItem('campus_quest_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('campus_quest_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    soundEngine.playSfx('click');
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const joystickRef = useRef<JoystickInput>({ active: false, x: 0, y: 0 });
  const controlsFrameRef = useRef<HTMLDivElement | null>(null);
  const restoreProgressRef = useRef<CanvasProgressSnapshot | null>(null);
  const canvasProgressRef = useRef<CanvasProgressSnapshot | null>(null);
  const part4DraftRef = useRef<{
    ratings: Record<string, LikertScore>;
    sectionIndex: number;
    elapsedMs: number;
  }>({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });
  const wasOfflineDuringSessionRef = useRef(false);
  const archiveConfirmedRef = useRef(false);
  const flushingSyncRef = useRef(false);
  const pendingCloudMirrorRef = useRef<Promise<unknown> | null>(null);
  const submitAnswerRef = useRef<
    ((option: OptionLetter, responseTimeMsOverride?: number) => void) | null
  >(null);
  const leaveRoomRef = useRef<(() => void) | null>(null);
  const retryModelsRef = useRef<(() => void) | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const docEl = typeof document !== 'undefined' ? document.documentElement : null;
  const fullscreenSupported = Boolean(
    docEl &&
      (docEl.requestFullscreen ||
        (docEl as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> })
          .webkitRequestFullscreen)
  );

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const toggleFollowCamera = useCallback(() => {
    soundEngine.playSfx('click');
    setFollowCamera((prev) => {
      const next = !prev;
      showToast(next ? 'Follow Facing Camera: ON' : 'Follow Facing Camera: OFF');
      return next;
    });
  }, [showToast]);

  const toggleFullscreen = useCallback(() => {
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element;
        webkitExitFullscreen?: () => Promise<void>;
      };
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      const orientation = window.screen?.orientation as
        | (ScreenOrientation & { lock?: (type: string) => Promise<void>; unlock?: () => void })
        | undefined;

      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        try {
          orientation?.unlock?.();
        } catch {
          // Ignore unsupported orientation unlock
        }
        (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc);
      } else {
        const req = (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
        const isTouchOrNarrow =
          window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 1024;
        if (req && typeof req.then === 'function') {
          req
            .then(() => {
              if (isTouchOrNarrow && orientation?.lock) {
                orientation.lock('landscape').catch(() => {
                  // iOS Safari / desktop browsers disallow programmatic lock
                });
              }
            })
            .catch(() => showToast('Fullscreen not available here'));
        }
      }
    } catch {
      showToast('Fullscreen not available here');
    }
  }, [showToast]);

  useEffect(() => {
    const unsub = subscribeSimulationMode(
      (stage, meta) => {
        setActiveStageMode(stage);
        saveCachedStageMode(stage);
        const nextLocked = meta?.lockedSections ?? [];
        setLockedSections(nextLocked);
        saveCachedLockedSections(nextLocked);
        setStageModeMeta(meta);
      },
      () => {
        setStageConfigReady(true);
      }
    );
    return unsub;
  }, []);

  const buildCurrentSnapshot = useCallback((): SessionRecoverySnapshot => {
    return {
      version: 1,
      savedAtMs: Date.now(),
      phase,
      activeStageMode,
      selectedAvatar,
      demographics,
      activeAccount,
      preAnswers,
      preDurationMs,
      preResult,
      pendingPostResult,
      result,
      canvasProgress: canvasProgressRef.current,
      part4Ratings: part4DraftRef.current.ratings,
      part4SectionIndex: part4DraftRef.current.sectionIndex,
      part4ElapsedMs: part4DraftRef.current.elapsedMs,
      wasOfflineDuringSession: wasOfflineDuringSessionRef.current,
      archiveConfirmed: archiveConfirmedRef.current,
    };
  }, [
    activeAccount,
    activeStageMode,
    demographics,
    pendingPostResult,
    phase,
    preAnswers,
    preDurationMs,
    preResult,
    result,
    selectedAvatar,
  ]);

  // Continuously save recovery checkpoint whenever session state changes
  useEffect(() => {
    if (phase === 'landing') return;
    if (!demographics && !activeAccount && !preResult && !result) return;
    saveRecoverySnapshot(buildCurrentSnapshot());
  }, [activeAccount, archiveConfirmed, buildCurrentSnapshot, demographics, phase, preResult, result]);

  const flushPendingSyncQueue = useCallback(async (forceAll = false): Promise<{
    syncedCount: number;
    remainingCount: number;
    lastError: string | null;
  }> => {
    const initialQueue = loadPendingSyncQueue();
    if (initialQueue.length === 0) {
      setPendingSyncCount(0);
      setLastSyncError(null);
      return { syncedCount: 0, remainingCount: 0, lastError: null };
    }
    if (flushingSyncRef.current) {
      return {
        syncedCount: 0,
        remainingCount: initialQueue.length,
        lastError: lastSyncError,
      };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        syncedCount: 0,
        remainingCount: initialQueue.length,
        lastError: 'Device appears offline.',
      };
    }

    const now = Date.now();
    const dueQueue = forceAll
      ? initialQueue
      : initialQueue.filter((item) => isPendingSyncItemDueForAutoRetry(item, now));
    if (dueQueue.length === 0) {
      return {
        syncedCount: 0,
        remainingCount: initialQueue.length,
        lastError: lastSyncError,
      };
    }

    flushingSyncRef.current = true;
    setSyncingQueue(true);
    let syncedCount = 0;
    let latestErr: string | null = null;
    const syncedIds = new Set<string>();
    try {
      await wakeFirestoreNetwork();
      for (const item of dueQueue) {
        const writePromise: Promise<unknown> =
          item.kind === 'pre'
            ? savePreSimulationAccount(item.payload, { quiet: !forceAll })
            : savePostSimulationForAccount(item.result, item.account, { quiet: !forceAll });
        try {
          await withArchiveTimeout(writePromise, BACKGROUND_SYNC_TIMEOUT_MS);
          removePendingSyncItem(item.id);
          if (item.kind === 'post') {
            upsertCachedAccount({
              ...item.account,
              character: item.result.character,
              postCompleted: true,
              updatedAtMs: Date.now(),
            });
          }
          void markCloudRecoveryResolved(
            item.kind === 'pre'
              ? item.payload.submissionId
              : item.account.submissionId || item.id,
            item.kind,
            'resolved'
          );
          syncedIds.add(item.id);
          syncedCount += 1;
        } catch (err) {
          const msg =
            err instanceof ArchiveTimeoutError
              ? 'Upload timed out waiting for server response.'
              : formatArchiveError(err);
          latestErr = msg;
          const prevErr = item.lastError ?? '';
          updatePendingSyncItemError(item.id, msg);
          if (msg !== prevErr || forceAll) {
            pendingCloudMirrorRef.current = reportPendingSyncItemToCloud({
              ...item,
              lastError: msg,
              lastAttemptAtMs: Date.now(),
            });
          }
          if (err instanceof ArchiveTimeoutError) {
            void writePromise
              .then(() => {
                removePendingSyncItem(item.id);
                if (item.kind === 'post') {
                  upsertCachedAccount({
                    ...item.account,
                    character: item.result.character,
                    postCompleted: true,
                    updatedAtMs: Date.now(),
                  });
                }
                void markCloudRecoveryResolved(
                  item.kind === 'pre'
                    ? item.payload.submissionId
                    : item.account.submissionId || item.id,
                  item.kind,
                  'resolved'
                );
                setPendingSyncCount(loadPendingSyncQueue().length);
              })
              .catch((lateErr) => {
                const lateMsg = formatArchiveError(lateErr);
                updatePendingSyncItemError(item.id, lateMsg);
                pendingCloudMirrorRef.current = reportPendingSyncItemToCloud({
                  ...item,
                  lastError: lateMsg,
                  lastAttemptAtMs: Date.now(),
                });
              });
          }
        }
      }
      const remaining = loadPendingSyncQueue();
      setPendingSyncCount(remaining.length);
      setLastSyncError(remaining.length === 0 ? null : latestErr);
      if (syncedCount > 0) {
        if (
          (preResult && syncedIds.has(preResult.submissionId)) ||
          (result &&
            syncedIds.has(
              result.submissionId ??
                activeAccount?.submissionId ??
                `post_${activeAccount?.accountKey ?? result.participant}`
            ))
        ) {
          archiveConfirmedRef.current = true;
          setArchiveConfirmed(true);
          setArchiveState('saved');
          setArchiveError(null);
        }
        showToast(
          `Connection restored · Synced ${syncedCount} offline record${syncedCount > 1 ? 's' : ''}`
        );
      }
      return {
        syncedCount,
        remainingCount: remaining.length,
        lastError: remaining.length === 0 ? null : latestErr,
      };
    } finally {
      flushingSyncRef.current = false;
      setSyncingQueue(false);
    }
  }, [activeAccount?.accountKey, activeAccount?.submissionId, lastSyncError, preResult, result, showToast]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void flushPendingSyncQueue(false);
    }
  }, [flushPendingSyncQueue]);

  useEffect(() => {
    if (pendingSyncCount === 0 || !isOnline) return;
    const interval = window.setInterval(() => {
      void flushPendingSyncQueue(false);
    }, 15000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void flushPendingSyncQueue(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushPendingSyncQueue, isOnline, pendingSyncCount]);

  useEffect(() => {
    const onOffline = () => {
      setIsOnline(false);
      if (phase !== 'landing') {
        wasOfflineDuringSessionRef.current = true;
        const snap = buildCurrentSnapshot();
        saveRecoverySnapshot(snap);
        setRecoveryPrompt((prev) =>
          prev?.mode === 'startup_recovery'
            ? prev
            : { mode: 'connection_interrupted', snapshot: snap }
        );
      }
    };

    const onOnline = () => {
      setIsOnline(true);
      void flushPendingSyncQueue(true);
      if (phase !== 'landing' && wasOfflineDuringSessionRef.current) {
        showToast('Internet restored · Participant progress preserved');
      }
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [buildCurrentSnapshot, flushPendingSyncQueue, phase, showToast]);

  useEffect(() => {
    const onFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element };
      const active = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        try {
          window.screen?.orientation?.unlock?.();
        } catch {
          // Ignore unsupported orientation unlock
        }
      }
    };
    const onVisibilityChange = () => {
      soundEngine.handleVisibilityChange(document.hidden);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'KeyM') toggleMute();
      if (e.code === 'KeyF' && fullscreenSupported) toggleFullscreen();
      if (
        e.code === 'KeyC' &&
        (phase === 'pre_playing' || phase === 'post_playing') &&
        campusMode !== 'seated_first_person'
      ) {
        toggleFollowCamera();
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('contextmenu', onContextMenu, { capture: true });

    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('contextmenu', onContextMenu, { capture: true });
    };
  }, [campusMode, fullscreenSupported, phase, toggleFollowCamera, toggleFullscreen, toggleMute]);

  useEffect(() => {
    if (!controlsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (controlsFrameRef.current && !controlsFrameRef.current.contains(e.target as Node)) {
        setControlsOpen(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setControlsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onEscape);
    };
  }, [controlsOpen]);

  const handleModelsLoaded = useCallback(() => {
    setModelsLoaded(true);
    setModelsError(null);
  }, []);

  const handleModelsError = useCallback((err: string) => {
    setModelsError(err);
  }, []);

  const handleRetryModels = useCallback(() => {
    setModelsError(null);
    setModelsLoaded(false);
    retryModelsRef.current?.();
  }, []);

  const handleAvatarChange = useCallback((avatar: AvatarGender) => {
    soundEngine.playSfx('click');
    setSelectedAvatar(avatar);
  }, []);

  const handleDemographicsSubmit = useCallback((data: DemographicsData) => {
    soundEngine.playSfx('click');
    soundEngine.startMusic();
    canvasProgressRef.current = null;
    restoreProgressRef.current = null;
    part4DraftRef.current = { ratings: {}, sectionIndex: 0, elapsedMs: 0 };
    setPart4InitialDraft({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });
    wasOfflineDuringSessionRef.current = false;
    archiveConfirmedRef.current = false;
    setArchiveConfirmed(false);
    setCompletedAreaFeedback(null);
    setActiveAccount(null);
    setPreResult(null);
    setDemographics(data);
    setSelectedAvatar(data.avatar);
    setPhase('pre_briefing');
  }, []);

  const handleResumePostAccount = useCallback((account: ParticipantAccount) => {
    soundEngine.playSfx('click');
    soundEngine.startMusic();
    canvasProgressRef.current = null;
    restoreProgressRef.current = null;
    part4DraftRef.current = { ratings: {}, sectionIndex: 0, elapsedMs: 0 };
    setPart4InitialDraft({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });
    wasOfflineDuringSessionRef.current = false;
    archiveConfirmedRef.current = false;
    setArchiveConfirmed(false);
    setCompletedAreaFeedback(null);
    setActiveAccount(account);
    setPreAnswers([]);
    setPreDurationMs(account.preDurationMs);
    setDemographics({
      ...account.demographics,
      avatar: account.character,
    });
    setSelectedAvatar(account.character);
    setPhase('post_briefing');
  }, []);

  const handleBeginPreSim = useCallback(() => {
    soundEngine.playSfx('click');
    soundEngine.startMusic();
    setElapsedMs(0);
    setPhase('pre_playing');
  }, []);

  const persistPreSimulation = useCallback(async (payload: PreSimulationResult): Promise<boolean> => {
    upsertCachedAccount({
      accountKey: payload.accountKey,
      participant: payload.participant,
      submissionId: payload.submissionId,
      demographics: payload.demographics,
      character: payload.character,
      preScorePercent: payload.preScorePercent,
      preAnsweredCount: payload.preAnswers.length,
      preDurationMs: payload.preDurationMs,
      postCompleted: false,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });

    enqueuePendingSync({
      id: payload.submissionId,
      kind: 'pre',
      createdAtMs: Date.now(),
      payload,
    });
    setPendingSyncCount(loadPendingSyncQueue().length);

    archiveConfirmedRef.current = false;
    setArchiveConfirmed(false);
    setArchiveState('saving');
    setArchiveError(null);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setArchiveState('offline_queued');
      return false;
    }

    void wakeFirestoreNetwork();
    const writePromise = savePreSimulationAccount(payload);

    try {
      await withArchiveTimeout(writePromise, ARCHIVE_TIMEOUT_MS);
      removePendingSyncItem(payload.submissionId);
      void markCloudRecoveryResolved(payload.submissionId, 'pre', 'resolved');
      setPendingSyncCount(loadPendingSyncQueue().length);
      archiveConfirmedRef.current = true;
      setArchiveConfirmed(true);
      setArchiveState('saved');
      setArchiveError(null);
      return true;
    } catch (err) {
      const queuedAtMs = Date.now();
      setPendingSyncCount(loadPendingSyncQueue().length);
      setArchiveState('offline_queued');
      if (err instanceof ArchiveTimeoutError) {
        const timeoutMsg = 'Upload timed out waiting for server response.';
        updatePendingSyncItemError(payload.submissionId, timeoutMsg);
        pendingCloudMirrorRef.current = reportPendingSyncItemToCloud({
          id: payload.submissionId,
          kind: 'pre',
          createdAtMs: queuedAtMs,
          payload,
          lastError: timeoutMsg,
          lastAttemptAtMs: queuedAtMs,
        });
        setArchiveError(timeoutMsg);
        void writePromise
          .then(() => {
            removePendingSyncItem(payload.submissionId);
            void markCloudRecoveryResolved(payload.submissionId, 'pre', 'resolved');
            setPendingSyncCount(loadPendingSyncQueue().length);
            archiveConfirmedRef.current = true;
            setArchiveConfirmed(true);
            setArchiveState('saved');
            setArchiveError(null);
          })
          .catch((lateErr) => {
            const lateMsg = formatArchiveError(lateErr);
            updatePendingSyncItemError(payload.submissionId, lateMsg);
            pendingCloudMirrorRef.current = reportPendingSyncItemToCloud({
              id: payload.submissionId,
              kind: 'pre',
              createdAtMs: queuedAtMs,
              payload,
              lastError: lateMsg,
              lastAttemptAtMs: Date.now(),
            });
            setArchiveError(lateMsg);
          });
      } else {
        const msg = formatArchiveError(err);
        updatePendingSyncItemError(payload.submissionId, msg);
        pendingCloudMirrorRef.current = reportPendingSyncItemToCloud({
          id: payload.submissionId,
          kind: 'pre',
          createdAtMs: queuedAtMs,
          payload,
          lastError: msg,
          lastAttemptAtMs: queuedAtMs,
        });
        setArchiveError(msg);
      }
      return false;
    }
  }, []);

  const handlePreSimComplete = useCallback(
    async (answers: PreSimulationAnswer[], durationMs: number) => {
      soundEngine.playSfx('complete');
      soundEngine.softenMusic();
      canvasProgressRef.current = null;
      restoreProgressRef.current = null;
      setPreAnswers(answers);
      setPreDurationMs(durationMs);
      setActiveQuestion(null);
      setRoomCounter(null);
      setElapsedMs(0);

      const demo = demographics;
      if (!demo) {
        setPhase('landing');
        return;
      }
      const participantCode = generateParticipantCode();
      const submissionId = `${participantCode}_${Date.now()}`;
      const accountKey = await computeParticipantAccountKey(demo.name);
      const preScorePercent = calculatePreScorePercent(answers);

      const nextPreResult: PreSimulationResult = {
        accountKey,
        submissionId,
        participant: participantCode,
        demographics: {
          name: demo.name.trim(),
          age: demo.age,
          gender: demo.gender,
          genderOther: demo.gender === 'other' ? demo.genderOther.trim() : '',
          section: demo.section,
          consented: demo.consented,
          consentTimestamp: demo.consentTimestamp,
        },
        character: selectedAvatar,
        preDurationMs: durationMs,
        preAnswers: answers,
        preScorePercent,
      };

      setPreResult(nextPreResult);
      setActiveAccount({
        accountKey,
        participant: participantCode,
        submissionId,
        demographics: nextPreResult.demographics,
        character: selectedAvatar,
        preScorePercent,
        preAnsweredCount: answers.length,
        preDurationMs: durationMs,
        postCompleted: false,
      });
      setPhase('pre_complete');
      void persistPreSimulation(nextPreResult);
    },
    [demographics, persistPreSimulation, selectedAvatar]
  );

  const handleBeginQuest = useCallback(() => {
    soundEngine.playSfx('click');
    soundEngine.startMusic();
    setElapsedMs(0);
    setPhase('post_playing');
  }, []);

  const handleModeChange = useCallback((mode: CampusMode, roomId: RoomId | null) => {
    setCampusMode(mode);
    setActiveRoomId(roomId);
  }, []);

  const handleActiveQuestionChange = useCallback(
    (
      question: PatientQuestion | null,
      counter: { roomName: string; current: number; total: number } | null
    ) => {
      setActiveQuestion(question);
      setRoomCounter(counter);
    },
    []
  );

  const handleSelectOption = useCallback(
    (option: OptionLetter, responseTimeMsOverride?: number) => {
      if (submitAnswerRef.current) {
        submitAnswerRef.current(option, responseTimeMsOverride);
      }
    },
    []
  );

  const persistPostResult = useCallback(
    async (questResult: QuestResult, account: ParticipantAccount): Promise<boolean> => {
      const syncId = account.submissionId || `post_${account.accountKey}`;

      enqueuePendingSync({
        id: syncId,
        kind: 'post',
        createdAtMs: Date.now(),
        result: questResult,
        account,
      });
      setPendingSyncCount(loadPendingSyncQueue().length);

      archiveConfirmedRef.current = false;
      setArchiveConfirmed(false);
      setArchiveState('saving');
      setArchiveError(null);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setArchiveState('offline_queued');
        return false;
      }

      void wakeFirestoreNetwork();
      const attemptPostSave = async (): Promise<string> => {
        try {
          return await savePostSimulationForAccount(questResult, account);
        } catch (firstErr) {
          // If Pre-Sim was still queued locally and not yet in Firestore, upload Pre-Sim first and retry Post-Sim automatically
          const pendingPre = loadPendingSyncQueue().find(
            (item): item is Extract<typeof item, { kind: 'pre' }> =>
              item.kind === 'pre' &&
              (item.payload.accountKey === account.accountKey ||
                item.payload.submissionId === account.submissionId)
          );
          if (pendingPre) {
            try {
              await savePreSimulationAccount(pendingPre.payload, { quiet: true });
              removePendingSyncItem(pendingPre.id);
              return await savePostSimulationForAccount(questResult, account);
            } catch {
              throw firstErr;
            }
          }
          throw firstErr;
        }
      };

      const writePromise = attemptPostSave();

      try {
        await withArchiveTimeout(writePromise, ARCHIVE_TIMEOUT_MS);
        removePendingSyncItem(syncId);
        upsertCachedAccount({
          ...account,
          character: questResult.character,
          postCompleted: true,
          updatedAtMs: Date.now(),
        });
        void markCloudRecoveryResolved(account.submissionId || syncId, 'post', 'resolved');
        setPendingSyncCount(loadPendingSyncQueue().length);
        archiveConfirmedRef.current = true;
        setArchiveConfirmed(true);
        setArchiveState('saved');
        setArchiveError(null);
        return true;
      } catch (err) {
        const queuedAtMs = Date.now();
        setPendingSyncCount(loadPendingSyncQueue().length);
        setArchiveState('offline_queued');
        if (err instanceof ArchiveTimeoutError) {
          const timeoutMsg = 'Upload timed out waiting for server response.';
          updatePendingSyncItemError(syncId, timeoutMsg);
          pendingCloudMirrorRef.current = reportPendingSyncItemToCloud({
            id: syncId,
            kind: 'post',
            createdAtMs: queuedAtMs,
            result: questResult,
            account,
            lastError: timeoutMsg,
            lastAttemptAtMs: queuedAtMs,
          });
          setArchiveError(timeoutMsg);
          void writePromise
            .then(() => {
              removePendingSyncItem(syncId);
              upsertCachedAccount({
                ...account,
                character: questResult.character,
                postCompleted: true,
                updatedAtMs: Date.now(),
              });
              void markCloudRecoveryResolved(account.submissionId || syncId, 'post', 'resolved');
              setPendingSyncCount(loadPendingSyncQueue().length);
              archiveConfirmedRef.current = true;
              setArchiveConfirmed(true);
              setArchiveState('saved');
              setArchiveError(null);
            })
            .catch((lateErr) => {
              const lateMsg = formatArchiveError(lateErr);
              updatePendingSyncItemError(syncId, lateMsg);
              pendingCloudMirrorRef.current = reportPendingSyncItemToCloud({
                id: syncId,
                kind: 'post',
                createdAtMs: queuedAtMs,
                result: questResult,
                account,
                lastError: lateMsg,
                lastAttemptAtMs: Date.now(),
              });
              setArchiveError(lateMsg);
            });
        } else {
          const msg = formatArchiveError(err);
          updatePendingSyncItemError(syncId, msg);
          pendingCloudMirrorRef.current = reportPendingSyncItemToCloud({
            id: syncId,
            kind: 'post',
            createdAtMs: queuedAtMs,
            result: questResult,
            account,
            lastError: msg,
            lastAttemptAtMs: queuedAtMs,
          });
          setArchiveError(msg);
        }
        return false;
      }
    },
    []
  );

  const handleQuestComplete = useCallback(
    (questResult: QuestResult) => {
      soundEngine.playSfx('click');
      soundEngine.softenMusic();
      canvasProgressRef.current = null;
      restoreProgressRef.current = null;
      part4DraftRef.current = { ratings: {}, sectionIndex: 0, elapsedMs: 0 };
      setPart4InitialDraft({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });
      const account = activeAccount;
      const mergedResult: QuestResult = {
        ...questResult,
        accountKey: account?.accountKey,
        submissionId: account?.submissionId,
        stageStatus: 'completed',
        participant: account?.participant ?? questResult.participant,
        demographics: account?.demographics ?? questResult.demographics,
        preAnswers,
        preDurationMs: account?.preDurationMs ?? preDurationMs,
        preScorePercentOverride: account?.preScorePercent,
        preAnsweredCountOverride: account?.preAnsweredCount ?? 20,
      };
      setPendingPostResult(mergedResult);
      setPhase('part4_survey');
    },
    [activeAccount, preAnswers, preDurationMs]
  );

  const handlePart4SurveyComplete = useCallback(
    (surveyResponses: Part4SurveyAnswer[], surveyDurationMs: number) => {
      if (!pendingPostResult) return;
      soundEngine.playSfx('complete');
      soundEngine.softenMusic();
      part4DraftRef.current = { ratings: {}, sectionIndex: 0, elapsedMs: 0 };
      setPart4InitialDraft({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });
      const finalResult: QuestResult = {
        ...pendingPostResult,
        surveyResponses,
        surveyDurationMs,
      };
      const account = activeAccount;
      setPendingPostResult(null);
      setResult(finalResult);
      setPhase('complete');
      if (account) {
        void persistPostResult(finalResult, account);
      } else {
        const fallbackKey = finalResult.accountKey || '';
        const fallbackSubId =
          finalResult.submissionId || `${finalResult.participant}_${Date.now()}`;
        const fallbackMsg =
          'Missing participant account reference — queued for Admin Force Sync.';
        const fallbackAccount: ParticipantAccount = {
          accountKey: fallbackKey,
          participant: finalResult.participant,
          submissionId: fallbackSubId,
          demographics: finalResult.demographics,
          character: finalResult.character,
          preScorePercent:
            finalResult.preScorePercentOverride ?? calculatePreScorePercent(finalResult.preAnswers),
          preAnsweredCount: finalResult.preAnsweredCountOverride ?? 20,
          preDurationMs: finalResult.preDurationMs,
          postCompleted: false,
        };
        const queuedItem = {
          id: fallbackSubId,
          kind: 'post' as const,
          createdAtMs: Date.now(),
          result: finalResult,
          account: fallbackAccount,
          lastError: fallbackMsg,
          lastAttemptAtMs: Date.now(),
        };
        enqueuePendingSync(queuedItem);
        setPendingSyncCount(loadPendingSyncQueue().length);
        setArchiveState('offline_queued');
        setArchiveError(fallbackMsg);
        pendingCloudMirrorRef.current = reportPendingSyncItemToCloud(queuedItem);
      }
    },
    [activeAccount, pendingPostResult, persistPostResult]
  );

  const resetToLanding = useCallback(() => {
    soundEngine.playSfx('click');
    clearRecoverySnapshot();
    canvasProgressRef.current = null;
    restoreProgressRef.current = null;
    part4DraftRef.current = { ratings: {}, sectionIndex: 0, elapsedMs: 0 };
    setPart4InitialDraft({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });
    wasOfflineDuringSessionRef.current = false;
    archiveConfirmedRef.current = false;
    pendingCloudMirrorRef.current = null;
    setArchiveConfirmed(false);
    setCompletedAreaFeedback(null);
    setRecoveryPrompt(null);
    setPendingPostResult(null);
    setResult(null);
    setPreResult(null);
    setActiveAccount(null);
    setDemographics(null);
    setPreAnswers([]);
    setPreDurationMs(0);
    setElapsedMs(0);
    setToastMessage(null);
    setActiveQuestion(null);
    setRoomCounter(null);
    setArchiveState('saving');
    setArchiveError(null);
    setSessionResetKey((k) => k + 1);
    setPhase('landing');
  }, []);

  const handleEnsureCloudMirrorAndReset = useCallback(async () => {
    if (!archiveConfirmedRef.current && pendingCloudMirrorRef.current) {
      try {
        await withArchiveTimeout(pendingCloudMirrorRef.current, 3500);
      } catch {
        // Proceed after brief cloud-mirror flush attempt
      }
    }
    resetToLanding();
  }, [resetToLanding]);

  const handleAreaComplete = useCallback(
    (
      stage: SimulationStage,
      roomId: RoomId,
      roomAnswers: QuestionnaireAnswer[],
      completedAreasCount: number,
      isFinalArea: boolean
    ) => {
      const areaResult = calculateSingleAreaFeedback(stage, roomId, roomAnswers);
      setCompletedAreaFeedback({
        result: areaResult,
        completedAreasCount,
        isFinalArea,
      });
    },
    []
  );

  const handleProgressSnapshot = useCallback(
    (snap: CanvasProgressSnapshot) => {
      canvasProgressRef.current = snap;
      if (phase === 'pre_playing' || phase === 'post_playing') {
        saveRecoverySnapshot({
          version: 1,
          savedAtMs: Date.now(),
          phase,
          activeStageMode,
          selectedAvatar,
          demographics,
          activeAccount,
          preAnswers,
          preDurationMs,
          preResult,
          pendingPostResult,
          result,
          canvasProgress: snap,
          part4Ratings: part4DraftRef.current.ratings,
          part4SectionIndex: part4DraftRef.current.sectionIndex,
          part4ElapsedMs: part4DraftRef.current.elapsedMs,
          wasOfflineDuringSession: wasOfflineDuringSessionRef.current,
          archiveConfirmed: archiveConfirmedRef.current,
        });
      }
    },
    [
      activeAccount,
      activeStageMode,
      demographics,
      pendingPostResult,
      phase,
      preAnswers,
      preDurationMs,
      preResult,
      result,
      selectedAvatar,
    ]
  );

  const handlePart4DraftChange = useCallback(
    (ratings: Record<string, LikertScore>, sectionIndex: number, draftElapsedMs: number) => {
      part4DraftRef.current = { ratings, sectionIndex, elapsedMs: draftElapsedMs };
      if (phase === 'part4_survey') {
        saveRecoverySnapshot({
          version: 1,
          savedAtMs: Date.now(),
          phase,
          activeStageMode,
          selectedAvatar,
          demographics,
          activeAccount,
          preAnswers,
          preDurationMs,
          preResult,
          pendingPostResult,
          result,
          canvasProgress: canvasProgressRef.current,
          part4Ratings: ratings,
          part4SectionIndex: sectionIndex,
          part4ElapsedMs: draftElapsedMs,
          wasOfflineDuringSession: wasOfflineDuringSessionRef.current,
          archiveConfirmed: archiveConfirmedRef.current,
        });
      }
    },
    [
      activeAccount,
      activeStageMode,
      demographics,
      pendingPostResult,
      phase,
      preAnswers,
      preDurationMs,
      preResult,
      result,
      selectedAvatar,
    ]
  );

  const handleContinueRecoveredSession = useCallback(() => {
    soundEngine.playSfx('click');
    const prompt = recoveryPrompt;
    setRecoveryPrompt(null);
    if (!prompt) return;

    if (prompt.mode === 'connection_interrupted') {
      // Live in-memory session was never lost; continue seamlessly
      return;
    }

    const snap = prompt.snapshot;
    soundEngine.startMusic();
    wasOfflineDuringSessionRef.current = snap.wasOfflineDuringSession;
    setActiveStageMode(snap.activeStageMode);
    setSelectedAvatar(snap.selectedAvatar);
    setDemographics(snap.demographics);
    setActiveAccount(snap.activeAccount);
    setPreAnswers(snap.preAnswers ?? []);
    setPreDurationMs(snap.preDurationMs ?? 0);
    setPreResult(snap.preResult ?? null);
    setPendingPostResult(snap.pendingPostResult ?? null);
    setResult(snap.result ?? null);

    const restoredDraft = {
      ratings: snap.part4Ratings ?? {},
      sectionIndex: snap.part4SectionIndex ?? 0,
      elapsedMs: snap.part4ElapsedMs ?? 0,
    };
    part4DraftRef.current = restoredDraft;
    setPart4InitialDraft(restoredDraft);

    if (snap.canvasProgress && (snap.phase === 'pre_playing' || snap.phase === 'post_playing')) {
      canvasProgressRef.current = snap.canvasProgress;
      restoreProgressRef.current = snap.canvasProgress;
      setElapsedMs(snap.canvasProgress.elapsedMs);
    }

    if (snap.phase === 'pre_complete' && snap.preResult) {
      const queued = loadPendingSyncQueue().some((q) => q.id === snap.preResult?.submissionId);
      if (snap.archiveConfirmed && !queued) {
        archiveConfirmedRef.current = true;
        setArchiveConfirmed(true);
        setArchiveState('saved');
      } else {
        void persistPreSimulation(snap.preResult);
      }
    } else if (snap.phase === 'complete' && snap.result) {
      const syncId =
        snap.result.submissionId ??
        snap.activeAccount?.submissionId ??
        `post_${snap.activeAccount?.accountKey ?? snap.result.participant}`;
      const queued = loadPendingSyncQueue().some((q) => q.id === syncId);
      if (snap.archiveConfirmed && !queued) {
        archiveConfirmedRef.current = true;
        setArchiveConfirmed(true);
        setArchiveState('saved');
      } else if (snap.activeAccount) {
        void persistPostResult(snap.result, snap.activeAccount);
      } else {
        setArchiveState(queued ? (isOnline ? 'saving' : 'offline_queued') : 'offline_queued');
        if (queued && isOnline) {
          void flushPendingSyncQueue(true);
        }
      }
    }

    setPhase(snap.phase);
    showToast('Resumed saved participant progress');
  }, [flushPendingSyncQueue, isOnline, persistPostResult, persistPreSimulation, recoveryPrompt, showToast]);

  const handleListAccountsSafe = useCallback(async (): Promise<ParticipantAccount[]> => {
    const cachedActive = loadCachedAccounts().filter(
      (acc) => acc.archiveStatus !== 'archived'
    );
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return cachedActive;
    }
    try {
      const remoteActive = await listParticipantAccounts();
      const pendingQueue = loadPendingSyncQueue();
      const pendingPreKeys = new Set(
        pendingQueue
          .filter((item) => item.kind === 'pre')
          .map((item) => item.payload.accountKey)
      );
      const pendingPostAccounts = pendingQueue
        .filter(
          (item): item is Extract<typeof item, { kind: 'post' }> =>
            item.kind === 'post' && !item.lastError
        )
        .map((item) => ({ ...item.account, postCompleted: true }));
      const pendingLocalAccounts = [
        ...cachedActive.filter((acc) => pendingPreKeys.has(acc.accountKey)),
        ...pendingPostAccounts,
      ];
      const merged = mergeAccounts(pendingLocalAccounts, remoteActive);
      replaceCachedAccounts(merged);
      return merged;
    } catch {
      return cachedActive;
    }
  }, []);

  const handleLookupAccountSafe = useCallback(
    async (
      name: string,
      options?: { includeArchived?: boolean }
    ): Promise<ParticipantAccount | null> => {
      const includeArchived = Boolean(options?.includeArchived);
      const normalized = name.trim().replace(/\s+/g, ' ').toLowerCase();
      const cached = loadCachedAccounts();
      const cachedMatch =
        cached.find(
          (acc) => acc.demographics.name.trim().replace(/\s+/g, ' ').toLowerCase() === normalized
        ) ?? null;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!cachedMatch) return null;
        if (!includeArchived && cachedMatch.archiveStatus === 'archived') return null;
        return cachedMatch;
      }

      try {
        const remote = await lookupParticipantAccount(name, { includeArchived: true });
        if (remote) {
          if (remote.archiveStatus === 'archived') {
            removeCachedAccount(remote.accountKey);
            return includeArchived ? remote : null;
          }
          const hasPendingPostWithoutError = loadPendingSyncQueue().some(
            (item) =>
              item.kind === 'post' &&
              !item.lastError &&
              (item.account.accountKey === remote.accountKey ||
                item.account.submissionId === remote.submissionId)
          );
          const finalAcc =
            hasPendingPostWithoutError && !remote.postCompleted
              ? { ...remote, postCompleted: true }
              : remote;
          upsertCachedAccount(finalAcc);
          return finalAcc;
        }
        if (cachedMatch) {
          const isPendingPre = loadPendingSyncQueue().some(
            (item) => item.kind === 'pre' && item.payload.accountKey === cachedMatch.accountKey
          );
          if (isPendingPre && (includeArchived || cachedMatch.archiveStatus !== 'archived')) {
            return cachedMatch;
          }
          removeCachedAccount(cachedMatch.accountKey);
        }
        return null;
      } catch {
        if (!cachedMatch) return null;
        if (!includeArchived && cachedMatch.archiveStatus === 'archived') return null;
        return cachedMatch;
      }
    },
    []
  );

  const handlePickupSfx = useCallback(() => {
    soundEngine.playSfx('pickup');
  }, []);

  const totalAnswered = rooms.reduce((sum, r) => sum + r.completedCount, 0);
  const isPlayingPhase = phase === 'pre_playing' || phase === 'post_playing';
  const activeStage: SimulationStage = phase === 'pre_playing' ? 'pre' : 'post';
  const simulationInputPaused = Boolean(completedAreaFeedback || adminOpen || recoveryPrompt);

  return (
    <ErrorBoundary>
      <div
        onContextMenu={(e) => e.preventDefault()}
        className="relative w-screen h-screen overflow-hidden bg-[#c2daef] dark:bg-[#07112a] select-none"
      >
        {/* Unobstructed 3D Campus & Room Viewport */}
        <CampusCanvas
          phase={phase}
          selectedAvatar={selectedAvatar}
          demographicsSnapshot={demographics}
          sessionResetKey={sessionResetKey}
          followCamera={followCamera}
          inputPaused={simulationInputPaused}
          joystickRef={joystickRef}
          submitAnswerRef={submitAnswerRef}
          leaveRoomRef={leaveRoomRef}
          retryModelsRef={retryModelsRef}
          restoreProgressRef={restoreProgressRef}
          onModelsLoaded={handleModelsLoaded}
          onModelsError={handleModelsError}
          onRoomProgressChange={setRooms}
          onModeChange={handleModeChange}
          onActiveQuestionChange={handleActiveQuestionChange}
          onTimerTick={setElapsedMs}
          onToast={showToast}
          onPickupSfx={handlePickupSfx}
          onProgressSnapshot={handleProgressSnapshot}
          onAreaComplete={handleAreaComplete}
          onPreSimComplete={handlePreSimComplete}
          onQuestComplete={handleQuestComplete}
        />

        {/* Single Hidable Global Controls Frame (Theme, Sound, Camera, Fullscreen, Admin) */}
        <div
          ref={controlsFrameRef}
          className="fixed right-3 top-3 sm:right-4 sm:top-4 z-30 flex flex-col items-end"
        >
          {!controlsOpen ? (
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('click');
                setControlsOpen(true);
              }}
              aria-expanded={false}
              aria-label="Show screen controls (theme, sound, camera, fullscreen, admin)"
              title="Show controls"
              className="h-10 px-3 flex items-center gap-2 rounded-xl hud-obsidian text-xs font-semibold text-slate-800 dark:text-white/95 hover:text-slate-950 dark:hover:text-white hover:bg-white dark:hover:bg-[#162856] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] dark:focus-visible:ring-violet-400"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#6D28D9] dark:text-violet-300 shrink-0" />
              <span className="hidden sm:inline">Controls</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 shrink-0" />
            </button>
          ) : (
            <div className="w-[216px] rounded-2xl hud-obsidian p-2.5 text-slate-900 dark:text-slate-100 animate-deck-reveal">
              <div className="flex items-center justify-between gap-2 px-1 pb-2 mb-1.5 border-b border-slate-200/80 dark:border-[#2A4078]">
                <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-slate-600 dark:text-slate-300">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#6D28D9] dark:text-violet-300 shrink-0" />
                  <span>Quick Controls</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setControlsOpen(false);
                  }}
                  aria-expanded={true}
                  aria-label="Hide controls"
                  title="Hide controls"
                  className="h-6 px-1.5 flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#162856] text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#223972] hover:text-slate-950 dark:hover:text-white transition-colors"
                >
                  <span>Hide</span>
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="w-full h-9 px-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#F4F6FB] dark:bg-[#162856] border border-slate-200/80 dark:border-[#2A4078] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E346E] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {theme === 'dark' ? (
                      <Moon className="w-4 h-4 text-violet-300 shrink-0" />
                    ) : (
                      <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    <span>Theme</span>
                  </span>
                  <span className="text-[11px] font-bold text-[#6D28D9] dark:text-violet-300">
                    {theme === 'dark' ? 'Dark' : 'Light'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleMute}
                  title={muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="w-full h-9 px-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#F4F6FB] dark:bg-[#162856] border border-slate-200/80 dark:border-[#2A4078] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E346E] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {muted ? (
                      <VolumeX className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                    <span>Sound</span>
                  </span>
                  <span
                    className={`text-[11px] font-bold ${
                      muted
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {muted ? 'Muted' : 'On'}
                  </span>
                </button>

                {isPlayingPhase && campusMode !== 'seated_first_person' && (
                  <button
                    type="button"
                    onClick={toggleFollowCamera}
                    aria-pressed={followCamera}
                    title={
                      followCamera
                        ? 'Camera follows player facing: ON (C)'
                        : 'Camera follows player facing: OFF (C)'
                    }
                    aria-label={
                      followCamera ? 'Follow facing camera on' : 'Follow facing camera off'
                    }
                    className={`w-full h-9 px-2.5 flex items-center justify-between gap-2 rounded-xl border text-xs font-semibold transition-colors ${
                      followCamera
                        ? 'bg-[#6D28D9] border-violet-500 text-white hover:bg-[#5B21B6]'
                        : 'bg-[#F4F6FB] dark:bg-[#162856] border-slate-200/80 dark:border-[#2A4078] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E346E]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {followCamera ? (
                        <Camera className="w-4 h-4 shrink-0" />
                      ) : (
                        <VideoOff className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
                      )}
                      <span>Camera</span>
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        followCamera
                          ? 'text-white/90'
                          : 'text-slate-500 dark:text-slate-300'
                      }`}
                    >
                      {followCamera ? 'Follow' : 'Free'}
                    </span>
                  </button>
                )}

                {fullscreenSupported && (
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    title={isFullscreen ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                    className="w-full h-9 px-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#F4F6FB] dark:bg-[#162856] border border-slate-200/80 dark:border-[#2A4078] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E346E] transition-colors"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {isFullscreen ? (
                        <Minimize2 className="w-4 h-4 text-[#6D28D9] dark:text-violet-300 shrink-0" />
                      ) : (
                        <Maximize2 className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                      )}
                      <span>Screen</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {isFullscreen ? 'Exit' : 'Full'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setControlsOpen(false);
                    setAdminOpen(true);
                  }}
                  className="w-full h-9 px-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#F4F6FB] dark:bg-[#162856] border border-slate-200/80 dark:border-[#2A4078] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E346E] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="w-4 h-4 text-[#6D28D9] dark:text-violet-300 shrink-0" />
                    <span>Admin</span>
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Open
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Phase 1: Landing Page (Stage Controlled Exclusively via Admin Panel) */}
        {phase === 'landing' && (
          <DemographicsLanding
            activeStage={activeStageMode}
            stageConfigReady={stageConfigReady}
            lockedSections={lockedSections}
            modelsLoaded={modelsLoaded}
            modelsError={modelsError}
            selectedAvatar={selectedAvatar}
            initialData={demographics}
            onAvatarChange={handleAvatarChange}
            onListAccounts={handleListAccountsSafe}
            onLookupAccount={handleLookupAccountSafe}
            onSubmitPreRegistration={handleDemographicsSubmit}
            onResumePostAccount={handleResumePostAccount}
            onRetryModels={handleRetryModels}
          />
        )}

        {/* Phase 2: Part II Pre-Simulation Briefing (3D Campus Simulation) */}
        {phase === 'pre_briefing' && demographics && (
          <BriefingOverlay
            stage="pre"
            demographics={demographics}
            preAnsweredCount={0}
            onBack={() => {
              soundEngine.playSfx('click');
              clearRecoverySnapshot();
              setPhase('landing');
            }}
            onBegin={handleBeginPreSim}
          />
        )}

        {/* Phase 2b: Pre-Simulation Complete (Saves Account & Score before returning later for Post-Sim) */}
        {phase === 'pre_complete' && preResult && !completedAreaFeedback && (
          <PreCompletionSummary
            preResult={preResult}
            archiveState={archiveState}
            archiveError={archiveError}
            onRetryArchive={() => {
              if (preResult) {
                void persistPreSimulation(preResult).then((ok) => {
                  if (ok && loadPendingSyncQueue().length > 0) {
                    return flushPendingSyncQueue(true);
                  }
                });
              } else {
                void flushPendingSyncQueue(true);
              }
            }}
            onDoneForLater={() => {
              void handleEnsureCloudMirrorAndReset();
            }}
          />
        )}

        {/* Phase 3: Part III Post-Simulation Briefing (Returning Registered Account) */}
        {phase === 'post_briefing' && demographics && (
          <BriefingOverlay
            stage="post"
            demographics={demographics}
            preAnsweredCount={activeAccount?.preAnsweredCount ?? preAnswers.length}
            preScorePercent={
              activeAccount?.preScorePercent ?? calculatePreScorePercent(preAnswers)
            }
            participantCode={activeAccount?.participant}
            onBegin={handleBeginQuest}
          />
        )}

        {/* Active 3D Simulation HUD & Room Questionnaires (Pre-Sim 20 Items / Post-Sim 20 Items) */}
        {isPlayingPhase && demographics && (
          <>
            <GameplayHud
              stage={activeStage}
              rooms={rooms}
              campusMode={campusMode}
              activeRoomId={activeRoomId}
              elapsedMs={elapsedMs}
              demographics={demographics}
              toastMessage={toastMessage}
              inputPaused={simulationInputPaused}
              joystickRef={joystickRef}
            />

            {campusMode === 'seated_first_person' && (
              <QuestionnaireOverlay
                stage={activeStage}
                question={activeQuestion}
                roomCounter={roomCounter}
                totalAnswered={totalAnswered}
                totalQuestionnaires={
                  activeStage === 'pre' ? TOTAL_PRE_QUESTIONS : TOTAL_QUESTIONNAIRES
                }
                onSelectOption={handleSelectOption}
              />
            )}
          </>
        )}

        {/* Phase 4: Part IV Survey Questionnaire (20 Likert Items across CE, RO, AC, AE) */}
        {phase === 'part4_survey' && pendingPostResult && !completedAreaFeedback && (
          <Part4SurveyOverlay
            participantName={pendingPostResult.demographics.name || 'Participant'}
            participantCode={pendingPostResult.participant}
            initialRatings={part4InitialDraft.ratings}
            initialSectionIndex={part4InitialDraft.sectionIndex}
            initialElapsedMs={part4InitialDraft.elapsedMs}
            onDraftChange={handlePart4DraftChange}
            onComplete={handlePart4SurveyComplete}
          />
        )}

        {/* Phase 5: End-Player Completion Summary (No Download / Copy Controls) */}
        {phase === 'complete' && result && (
          <CompletionSummary
            result={result}
            archiveState={archiveState}
            archiveError={archiveError}
            onRetryArchive={() => {
              if (result && activeAccount) {
                void persistPostResult(result, activeAccount).then((ok) => {
                  if (ok && loadPendingSyncQueue().length > 0) {
                    return flushPendingSyncQueue(true);
                  }
                });
              } else {
                void flushPendingSyncQueue(true);
              }
            }}
            onRestart={() => {
              void handleEnsureCloudMirrorAndReset();
            }}
          />
        )}

        {/* Immediate Per-Area Score & Automated System Feedback Modal */}
        {completedAreaFeedback && !adminOpen && !recoveryPrompt && (
          <AreaFeedbackModal
            result={completedAreaFeedback.result}
            completedAreasCount={completedAreaFeedback.completedAreasCount}
            isFinalArea={completedAreaFeedback.isFinalArea}
            onContinue={() => {
              soundEngine.playSfx('click');
              setCompletedAreaFeedback(null);
            }}
          />
        )}

        {/* Offline Safety Net Recovery Modal (Continue or New Participant) */}
        {recoveryPrompt && !adminOpen && (
          <SessionRecoveryOverlay
            mode={recoveryPrompt.mode}
            isOnline={isOnline}
            snapshot={recoveryPrompt.snapshot}
            pendingSyncCount={pendingSyncCount}
            syncingQueue={syncingQueue}
            lastSyncError={lastSyncError}
            onSyncNow={() => {
              void flushPendingSyncQueue(true);
            }}
            onContinue={handleContinueRecoveredSession}
            onStartNew={resetToLanding}
          />
        )}

        {/* Admin Dashboard Overlay (Active Stage Switch, Archive, Edit, SVG Download & Copy — No Delete) */}
        <AdminDashboard
          open={adminOpen}
          activeStage={activeStageMode}
          lockedSections={lockedSections}
          stageModeMeta={stageModeMeta}
          pendingSyncCount={pendingSyncCount}
          onFlushPendingSync={flushPendingSyncQueue}
          onPendingQueueChanged={() => {
            const remaining = loadPendingSyncQueue();
            setPendingSyncCount(remaining.length);
            if (remaining.length === 0) {
              setLastSyncError(null);
            }
          }}
          onClose={() => setAdminOpen(false)}
        />
      </div>
    </ErrorBoundary>
  );
}
