import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  LogOut,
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
import { AuthorizedEntryGate } from './components/AuthorizedEntryGate';
import { SessionRecoveryOverlay } from './components/SessionRecoveryOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AreaScoreResult, calculateSingleAreaFeedback } from './data/areaFeedback';
import {
  computeParticipantAccountKey,
  listParticipantAccounts,
  lookupParticipantAccount,
  lookupSessionProgress,
  recordActivityLog,
  savePostSimulationForAccount,
  savePreSimulationAccount,
  signOutAdmin,
  SimulationModeMeta,
  subscribeSimulationMode,
  upsertSessionProgress,
  wakeFirestoreNetwork,
} from './services/firebaseArchive';
import {
  CanvasProgressSnapshot,
  clearLegacySyncStorage,
  clearRecoverySnapshot,
  hasResumableProgress,
  loadCachedAccounts,
  loadCachedLockedSections,
  loadCachedStageMode,
  loadRecoverySnapshot,
  removeCachedAccount,
  replaceCachedAccounts,
  saveCachedLockedSections,
  saveCachedStageMode,
  saveRecoverySnapshot,
  SessionRecoverySnapshot,
  upsertCachedAccount,
} from './services/offlineSafetyNet';
import { soundEngine } from './audio/soundEngine';
import {
  calculatePostScorePercent,
  calculatePreScorePercent,
  PRE_SIMULATION_QUESTIONS,
  TOTAL_PRE_QUESTIONS,
  TOTAL_QUESTIONNAIRES,
} from './data/questionnaires';
import { calculatePart4Mean } from './data/part4Survey';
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
  SessionProgressRecord,
  SimPhase,
  SimulationStage,
} from './types';

function generateParticipantCode(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

function emptyRoomAnswers(): Record<RoomId, QuestionnaireAnswer[]> {
  return {
    classroom: [],
    library: [],
    canteen: [],
    principal: [],
  };
}

function groupAnswersByRoom(answers: QuestionnaireAnswer[]): Record<RoomId, QuestionnaireAnswer[]> {
  const grouped = emptyRoomAnswers();
  for (const ans of answers) {
    if (
      ans.roomId === 'classroom' ||
      ans.roomId === 'library' ||
      ans.roomId === 'canteen' ||
      ans.roomId === 'principal'
    ) {
      grouped[ans.roomId].push(ans);
    }
  }
  return grouped;
}

function flattenUniqueProgressAnswers(progress: SessionProgressRecord): QuestionnaireAnswer[] {
  const orderedRooms: RoomId[] = [];
  for (const r of progress.roomOrder ?? []) {
    if (
      (r === 'classroom' || r === 'library' || r === 'canteen' || r === 'principal') &&
      !orderedRooms.includes(r)
    ) {
      orderedRooms.push(r);
    }
  }
  for (const r of ['classroom', 'library', 'canteen', 'principal'] as RoomId[]) {
    if (!orderedRooms.includes(r)) orderedRooms.push(r);
  }
  const seen = new Set<string>();
  const flat: QuestionnaireAnswer[] = [];
  for (const roomId of orderedRooms) {
    for (const ans of progress.answeredByRoom?.[roomId] ?? []) {
      if (ans?.questionId && !seen.has(ans.questionId)) {
        seen.add(ans.questionId);
        flat.push(ans);
      }
    }
  }
  return flat.sort((a, b) => a.answeredAtMs - b.answeredAtMs);
}

function buildPreAnswersFromProgress(flatAnswers: QuestionnaireAnswer[]): PreSimulationAnswer[] {
  const preMeta = new Map(PRE_SIMULATION_QUESTIONS.map((q) => [q.id, q]));
  return flatAnswers
    .map((a, idx) => {
      const meta = preMeta.get(a.questionId);
      return {
        questionId: a.questionId,
        itemNumber: meta?.itemNumber ?? (a.patientIndex || idx + 1),
        areaTitle: meta?.areaTitle ?? a.roomName ?? 'Counseling Area',
        selectedOption: a.selectedOption,
        selectedText: a.selectedText,
        responseTimeMs: a.responseTimeMs,
        answeredAtMs: a.answeredAtMs,
      };
    })
    .sort((a, b) => a.itemNumber - b.itemNumber);
}

const ARCHIVE_TIMEOUT_MS = 30000;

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

interface CampusQuestAppProps {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}

function CampusQuestApp({ theme, toggleTheme }: CampusQuestAppProps) {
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
  const [archiveState, setArchiveState] = useState<'saving' | 'saved' | 'error'>('saving');
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archiveConfirmed, setArchiveConfirmed] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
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
  const preSessionIdentityRef = useRef<{
    accountKey: string;
    participant: string;
    submissionId: string;
  } | null>(null);
  const part4CloudSaveTimerRef = useRef<number | null>(null);
  const submitAnswerRef = useRef<
    ((option: OptionLetter, responseTimeMsOverride?: number) => void) | null
  >(null);
  const leaveRoomRef = useRef<(() => void) | null>(null);
  const retryModelsRef = useRef<(() => void) | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const persistingPreRef = useRef<{ submissionId: string; promise: Promise<boolean> } | null>(null);
  const persistingPostRef = useRef<{ submissionId: string; promise: Promise<boolean> } | null>(null);
  const timedOutPostSubIdsRef = useRef<Set<string>>(new Set());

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
        if (stage === 'post') {
          setRecoveryPrompt((prev) => {
            if (
              prev?.mode === 'startup_recovery' &&
              (prev.snapshot.phase === 'pre_complete' || prev.snapshot.phase === 'pre_briefing')
            ) {
              clearRecoverySnapshot();
              return null;
            }
            return prev;
          });
        }
      },
      () => {
        setStageConfigReady(true);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    clearLegacySyncStorage();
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
      preParticipantCode: preSessionIdentityRef.current?.participant,
      preSubmissionId: preSessionIdentityRef.current?.submissionId,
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
      void wakeFirestoreNetwork();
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
  }, [buildCurrentSnapshot, phase, showToast]);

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

  const ensurePreSessionIdentity = useCallback(
    async (name: string) => {
      if (preSessionIdentityRef.current) {
        return preSessionIdentityRef.current;
      }
      const participant = generateParticipantCode();
      const submissionId = `${participant}_${Date.now()}`;
      const accountKey = await computeParticipantAccountKey(name);
      const next = { accountKey, participant, submissionId };
      preSessionIdentityRef.current = next;
      return next;
    },
    []
  );

  const handleDemographicsSubmit = useCallback(
    async (data: DemographicsData) => {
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
      preSessionIdentityRef.current = null;
      void ensurePreSessionIdentity(data.name);
      setDemographics(data);
      setSelectedAvatar(data.avatar);
      setPhase('pre_briefing');
    },
    [ensurePreSessionIdentity]
  );

  const persistPreSimulation = useCallback(async (payload: PreSimulationResult): Promise<boolean> => {
    if (persistingPreRef.current?.submissionId === payload.submissionId) {
      return persistingPreRef.current.promise;
    }

    const run = (async (): Promise<boolean> => {
      archiveConfirmedRef.current = false;
      setArchiveConfirmed(false);
      setArchiveState('saving');
      setArchiveError(null);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setArchiveState('error');
        setArchiveError('Device is offline. Reconnect and tap Retry.');
        return false;
      }

      void wakeFirestoreNetwork();

      try {
        let outcome: 'created' | 'already_saved';
        try {
          outcome = await withArchiveTimeout(
            savePreSimulationAccount(payload),
            ARCHIVE_TIMEOUT_MS
          );
        } catch (firstErr) {
          const msg = formatArchiveError(firstErr).toLowerCase();
          const isPermanent =
            msg.includes('archived') ||
            msg.includes('only recorded') ||
            msg.includes('already registered under a different');
          if (isPermanent || (typeof navigator !== 'undefined' && !navigator.onLine)) {
            throw firstErr;
          }
          await new Promise<void>((resolve) => window.setTimeout(resolve, 1600));
          void wakeFirestoreNetwork();
          outcome = await withArchiveTimeout(
            savePreSimulationAccount(payload),
            ARCHIVE_TIMEOUT_MS
          );
        }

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

        let shouldWritePreCompletedProgress = outcome === 'created';
        if (outcome === 'already_saved') {
          const existingProgress = await lookupSessionProgress(payload.accountKey).catch(() => null);
          shouldWritePreCompletedProgress =
            !existingProgress || existingProgress.stage === 'pre';
        }

        if (shouldWritePreCompletedProgress) {
          void upsertSessionProgress({
            accountKey: payload.accountKey,
            stage: 'pre_completed',
            participant: payload.participant,
            submissionId: payload.submissionId,
            demographics: payload.demographics,
            character: payload.character,
            answeredByRoom: emptyRoomAnswers(),
            roomOrder: [],
            elapsedMs: payload.preDurationMs,
            moveTimeMs: 0,
          });
          void recordActivityLog({
            eventType: 'completed_pre',
            accountKey: payload.accountKey,
            participant: payload.participant,
            name: payload.demographics.name,
            section: payload.demographics.section,
            stage: 'pre',
            answeredCount: payload.preAnswers.length,
            scorePercent: payload.preScorePercent,
            submissionId: payload.submissionId,
            detail: `Completed Pre-Simulation (${payload.preScorePercent}%, ${payload.preAnswers.length}/20 items)`,
          });
        }

        archiveConfirmedRef.current = true;
        setArchiveConfirmed(true);
        setArchiveState('saved');
        setArchiveError(null);
        return true;
      } catch (err) {
        const msg =
          err instanceof ArchiveTimeoutError
            ? 'Upload timed out waiting for server response.'
            : formatArchiveError(err);
        setArchiveState('error');
        setArchiveError(msg);
        return false;
      } finally {
        if (persistingPreRef.current?.submissionId === payload.submissionId) {
          persistingPreRef.current = null;
        }
      }
    })();

    persistingPreRef.current = { submissionId: payload.submissionId, promise: run };
    return run;
  }, []);

  const handleResumeInProgressPre = useCallback(
    (progress: SessionProgressRecord) => {
      soundEngine.playSfx('click');
      soundEngine.startMusic();
      const participant = progress.participant || generateParticipantCode();
      const submissionId = progress.submissionId || `${participant}_${Date.now()}`;
      preSessionIdentityRef.current = {
        accountKey: progress.accountKey,
        participant,
        submissionId,
      };
      const flatAnswers = flattenUniqueProgressAnswers(progress);
      if (flatAnswers.length >= 20) {
        const reconstructedPreAnswers = buildPreAnswersFromProgress(flatAnswers.slice(0, 20));
        const preScorePercent = calculatePreScorePercent(reconstructedPreAnswers);
        const cleanDemo: DemographicsData = {
          name: progress.demographics.name.trim(),
          age: progress.demographics.age,
          gender: progress.demographics.gender,
          genderOther:
            progress.demographics.gender === 'other'
              ? progress.demographics.genderOther.trim()
              : '',
          section: progress.demographics.section,
          consented: progress.demographics.consented,
          consentTimestamp: progress.demographics.consentTimestamp,
          avatar: progress.character,
        };
        const nextPreResult: PreSimulationResult = {
          accountKey: progress.accountKey,
          submissionId,
          participant,
          demographics: cleanDemo,
          character: progress.character,
          preDurationMs: progress.elapsedMs,
          preAnswers: reconstructedPreAnswers,
          preScorePercent,
        };
        canvasProgressRef.current = null;
        restoreProgressRef.current = null;
        part4DraftRef.current = { ratings: {}, sectionIndex: 0, elapsedMs: 0 };
        setPart4InitialDraft({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });
        wasOfflineDuringSessionRef.current = false;
        archiveConfirmedRef.current = false;
        setArchiveConfirmed(false);
        setCompletedAreaFeedback(null);
        setDemographics(cleanDemo);
        setSelectedAvatar(progress.character);
        setPreAnswers(reconstructedPreAnswers);
        setPreDurationMs(progress.elapsedMs);
        setPreResult(nextPreResult);
        setActiveAccount({
          accountKey: progress.accountKey,
          participant,
          submissionId,
          demographics: cleanDemo,
          character: progress.character,
          preScorePercent,
          preAnsweredCount: reconstructedPreAnswers.length,
          preDurationMs: progress.elapsedMs,
          postCompleted: false,
        });
        setPhase('pre_complete');
        void persistPreSimulation(nextPreResult);
        showToast('Restored completed Pre-Simulation Q1–Q20 · Saving score…');
        return;
      }

      const restoredSnapshot: CanvasProgressSnapshot = {
        stage: 'pre',
        answeredByRoom: progress.answeredByRoom,
        roomOrder: progress.roomOrder,
        elapsedMs: progress.elapsedMs,
        moveTimeMs: progress.moveTimeMs,
        events: [],
        samples: [],
      };
      canvasProgressRef.current = restoredSnapshot;
      restoreProgressRef.current = restoredSnapshot;
      part4DraftRef.current = { ratings: {}, sectionIndex: 0, elapsedMs: 0 };
      setPart4InitialDraft({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });
      wasOfflineDuringSessionRef.current = false;
      archiveConfirmedRef.current = false;
      setArchiveConfirmed(false);
      setCompletedAreaFeedback(null);
      setActiveAccount(null);
      setPreResult(null);
      setDemographics({
        ...progress.demographics,
        avatar: progress.character,
      });
      setSelectedAvatar(progress.character);
      setElapsedMs(progress.elapsedMs);
      setPhase('pre_playing');

      void recordActivityLog({
        eventType: 'entered_pre',
        accountKey: progress.accountKey,
        participant,
        name: progress.demographics.name,
        section: progress.demographics.section,
        stage: 'pre',
        answeredCount: flatAnswers.length,
        submissionId,
        detail: `Resumed Pre-Simulation (${flatAnswers.length}/20 answered · ${Math.max(0, 20 - flatAnswers.length)} left)`,
      });

      const left = Math.max(0, 20 - flatAnswers.length);
      showToast(`Resumed Pre-Simulation (${left} question${left === 1 ? '' : 's'} left)`);
    },
    [persistPreSimulation, showToast]
  );

  const handleResumePostAccount = useCallback(
    (account: ParticipantAccount, progress?: SessionProgressRecord | null) => {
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

      const allPostAnswers = progress ? flattenUniqueProgressAnswers(progress) : [];

      if (
        progress &&
        (progress.stage === 'survey' || (progress.stage === 'post' && allPostAnswers.length >= 20)) &&
        allPostAnswers.length >= 20
      ) {
        const finalPostAnswers = allPostAnswers.slice(0, 20);
        const mergedResult: QuestResult = {
          accountKey: account.accountKey,
          submissionId: account.submissionId,
          stageStatus: 'completed',
          participant: account.participant,
          demographics: account.demographics,
          character: account.character,
          durationMs: progress.elapsedMs,
          preDurationMs: account.preDurationMs,
          totalAnswered: finalPostAnswers.length,
          roomOrder: progress.roomOrder,
          preAnswers: [],
          answers: finalPostAnswers,
          moveTimeMs: progress.moveTimeMs,
          events: [],
          samples: [],
          preScorePercentOverride: account.preScorePercent,
          preAnsweredCountOverride: account.preAnsweredCount,
        };
        const restoredDraft = {
          ratings: progress.part4Ratings ?? {},
          sectionIndex: progress.part4SectionIndex ?? 0,
          elapsedMs: progress.part4ElapsedMs ?? 0,
        };
        part4DraftRef.current = restoredDraft;
        setPart4InitialDraft(restoredDraft);
        setPendingPostResult(mergedResult);
        setPhase('part4_survey');

        const ratedCount = Object.keys(restoredDraft.ratings).length;
        if (progress.stage === 'post') {
          void upsertSessionProgress({
            accountKey: account.accountKey,
            stage: 'survey',
            participant: account.participant,
            submissionId: account.submissionId,
            demographics: account.demographics,
            character: account.character,
            answeredByRoom: groupAnswersByRoom(finalPostAnswers),
            roomOrder: progress.roomOrder,
            elapsedMs: progress.elapsedMs,
            moveTimeMs: progress.moveTimeMs,
            part4Ratings: restoredDraft.ratings,
            part4SectionIndex: restoredDraft.sectionIndex,
            part4ElapsedMs: restoredDraft.elapsedMs,
          });
        }
        void recordActivityLog({
          eventType: 'entered_survey',
          accountKey: account.accountKey,
          participant: account.participant,
          name: account.demographics.name,
          section: account.demographics.section,
          stage: 'post',
          answeredCount: 20,
          scorePercent: calculatePostScorePercent(mergedResult.answers),
          submissionId: account.submissionId,
          detail: `Resumed Part IV Survey (${ratedCount}/20 rated · ${Math.max(0, 20 - ratedCount)} left)`,
        });
        showToast(`Resumed Part IV Survey (${Math.max(0, 20 - ratedCount)} items left)`);
        return;
      }

      if (progress && progress.stage === 'post' && allPostAnswers.length > 0 && allPostAnswers.length < 20) {
        const restoredSnapshot: CanvasProgressSnapshot = {
          stage: 'post',
          answeredByRoom: progress.answeredByRoom,
          roomOrder: progress.roomOrder,
          elapsedMs: progress.elapsedMs,
          moveTimeMs: progress.moveTimeMs,
          events: [],
          samples: [],
        };
        canvasProgressRef.current = restoredSnapshot;
        restoreProgressRef.current = restoredSnapshot;
        setElapsedMs(progress.elapsedMs);
        setPhase('post_playing');

        void recordActivityLog({
          eventType: 'entered_post',
          accountKey: account.accountKey,
          participant: account.participant,
          name: account.demographics.name,
          section: account.demographics.section,
          stage: 'post',
          answeredCount: allPostAnswers.length,
          submissionId: account.submissionId,
          detail: `Resumed Post-Simulation (${allPostAnswers.length}/20 answered · ${Math.max(0, 20 - allPostAnswers.length)} left)`,
        });
        const left = Math.max(0, 20 - allPostAnswers.length);
        showToast(`Resumed Post-Simulation (${left} question${left === 1 ? '' : 's'} left)`);
        return;
      }

      setPhase('post_briefing');
    },
    [showToast]
  );

  const handleBeginPreSim = useCallback(() => {
    soundEngine.playSfx('click');
    soundEngine.startMusic();
    setElapsedMs(0);
    setPhase('pre_playing');

    const demo = demographics;
    if (!demo) return;
    void ensurePreSessionIdentity(demo.name).then((identity) => {
      void upsertSessionProgress({
        accountKey: identity.accountKey,
        stage: 'pre',
        participant: identity.participant,
        submissionId: identity.submissionId,
        demographics: demo,
        character: selectedAvatar,
        answeredByRoom: emptyRoomAnswers(),
        roomOrder: [],
        elapsedMs: 0,
        moveTimeMs: 0,
      });
      void recordActivityLog({
        eventType: 'entered_pre',
        accountKey: identity.accountKey,
        participant: identity.participant,
        name: demo.name,
        section: demo.section,
        stage: 'pre',
        answeredCount: 0,
        submissionId: identity.submissionId,
        detail: 'Entered Pre-Simulation (0/20 answered)',
      });
    });
  }, [demographics, ensurePreSessionIdentity, selectedAvatar]);

  const handlePreSimComplete = useCallback(
    async (answers: PreSimulationAnswer[], durationMs: number) => {
      soundEngine.playSfx('complete');
      soundEngine.softenMusic();
      const lastSnap = canvasProgressRef.current;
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
      const identity = await ensurePreSessionIdentity(demo.name);
      const participantCode = identity.participant;
      const submissionId = identity.submissionId;
      const accountKey = identity.accountKey;
      const preScorePercent = calculatePreScorePercent(answers);

      const cleanDemo = {
        name: demo.name.trim(),
        age: demo.age,
        gender: demo.gender,
        genderOther: demo.gender === 'other' ? demo.genderOther.trim() : '',
        section: demo.section,
        consented: demo.consented,
        consentTimestamp: demo.consentTimestamp,
      };

      const nextPreResult: PreSimulationResult = {
        accountKey,
        submissionId,
        participant: participantCode,
        demographics: cleanDemo,
        character: selectedAvatar,
        preDurationMs: durationMs,
        preAnswers: answers,
        preScorePercent,
      };

      void upsertSessionProgress({
        accountKey,
        stage: 'pre',
        participant: participantCode,
        submissionId,
        demographics: cleanDemo,
        character: selectedAvatar,
        answeredByRoom: lastSnap?.answeredByRoom ?? emptyRoomAnswers(),
        roomOrder: lastSnap?.roomOrder ?? [],
        elapsedMs: durationMs,
        moveTimeMs: lastSnap?.moveTimeMs ?? 0,
      });

      setPreResult(nextPreResult);
      setActiveAccount({
        accountKey,
        participant: participantCode,
        submissionId,
        demographics: cleanDemo,
        character: selectedAvatar,
        preScorePercent,
        preAnsweredCount: answers.length,
        preDurationMs: durationMs,
        postCompleted: false,
      });
      setPhase('pre_complete');
      void persistPreSimulation(nextPreResult);
    },
    [demographics, ensurePreSessionIdentity, persistPreSimulation, selectedAvatar]
  );

  const handleBeginQuest = useCallback(() => {
    soundEngine.playSfx('click');
    soundEngine.startMusic();
    setElapsedMs(0);
    setPhase('post_playing');

    const account = activeAccount;
    const demo = account?.demographics ?? demographics;
    if (!account || !demo) return;
    void upsertSessionProgress({
      accountKey: account.accountKey,
      stage: 'post',
      participant: account.participant,
      submissionId: account.submissionId,
      demographics: demo,
      character: selectedAvatar,
      answeredByRoom: emptyRoomAnswers(),
      roomOrder: [],
      elapsedMs: 0,
      moveTimeMs: 0,
    });
    void recordActivityLog({
      eventType: 'entered_post',
      accountKey: account.accountKey,
      participant: account.participant,
      name: demo.name,
      section: demo.section,
      stage: 'post',
      answeredCount: 0,
      submissionId: account.submissionId,
      detail: 'Entered Post-Simulation (0/20 answered)',
    });
  }, [activeAccount, demographics, selectedAvatar]);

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
      if (persistingPostRef.current?.submissionId === account.submissionId) {
        return persistingPostRef.current.promise;
      }

      const run = (async (): Promise<boolean> => {
        archiveConfirmedRef.current = false;
        setArchiveConfirmed(false);
        setArchiveState('saving');
        setArchiveError(null);

        const postScore = calculatePostScorePercent(questResult.answers);
        const surveyResponses = questResult.surveyResponses ?? [];
        const surveyMean = calculatePart4Mean(surveyResponses) ?? 0;
        const finalRatings: Record<string, LikertScore> = {};
        for (const s of surveyResponses) {
          finalRatings[s.questionId] = s.rating;
        }

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const offlineMsg = 'Device is offline. Reconnect and tap Retry Save to Database.';
          setArchiveState('error');
          setArchiveError(offlineMsg);
          return false;
        }

        void wakeFirestoreNetwork();

        const isTransientSaveError = (err: unknown): boolean => {
          if (err instanceof ArchiveTimeoutError) return true;
          const m = formatArchiveError(err).toLowerCase();
          return (
            m.includes('timed out') ||
            m.includes('timeout') ||
            m.includes('unavailable') ||
            m.includes('deadline') ||
            m.includes('network') ||
            m.includes('offline') ||
            m.includes('failed to get document')
          );
        };

        const tryCommit = async (quiet: boolean) => {
          return withArchiveTimeout(
            savePostSimulationForAccount(questResult, account, {
              quiet,
              treatAlreadyCompletedAsCommitted: timedOutPostSubIdsRef.current.has(
                account.submissionId
              ),
            }),
            ARCHIVE_TIMEOUT_MS
          );
        };

        try {
          try {
            await tryCommit(true);
          } catch (firstErr) {
            if (isTransientSaveError(firstErr)) {
              timedOutPostSubIdsRef.current.add(account.submissionId);
            }
            const firstMsg = formatArchiveError(firstErr).toLowerCase();
            const isHardBlock =
              firstMsg.includes('archived') ||
              (firstMsg.includes('already marked post-completed') &&
                !timedOutPostSubIdsRef.current.has(account.submissionId)) ||
              firstMsg.includes('not found');
            if (isHardBlock || (typeof navigator !== 'undefined' && !navigator.onLine)) {
              throw firstErr;
            }
            await new Promise<void>((resolve) => window.setTimeout(resolve, 1600));
            void wakeFirestoreNetwork();
            await tryCommit(false);
          }

          timedOutPostSubIdsRef.current.delete(account.submissionId);
          upsertCachedAccount({
            ...account,
            character: questResult.character,
            postCompleted: true,
            updatedAtMs: Date.now(),
          });
          archiveConfirmedRef.current = true;
          setArchiveConfirmed(true);
          setArchiveState('saved');
          setArchiveError(null);

          void upsertSessionProgress({
            accountKey: account.accountKey,
            stage: 'completed',
            participant: account.participant,
            submissionId: account.submissionId,
            demographics: account.demographics,
            character: questResult.character,
            answeredByRoom: groupAnswersByRoom(questResult.answers),
            roomOrder: questResult.roomOrder,
            elapsedMs: questResult.durationMs,
            moveTimeMs: questResult.moveTimeMs,
            part4Ratings: finalRatings,
            part4SectionIndex: 3,
            part4ElapsedMs: questResult.surveyDurationMs ?? 0,
          });

          void recordActivityLog({
            eventType: 'completed_post_survey',
            accountKey: account.accountKey,
            participant: account.participant,
            name: account.demographics.name,
            section: account.demographics.section,
            stage: 'post',
            answeredCount: 20,
            scorePercent: postScore,
            surveyMean,
            submissionId: account.submissionId,
            detail: `Saved Post-Sim (${postScore}%) & Part IV Survey (Mean ${surveyMean.toFixed(2)}/5) to Database`,
          });
          return true;
        } catch (err) {
          if (isTransientSaveError(err)) {
            timedOutPostSubIdsRef.current.add(account.submissionId);
          }
          const msg =
            err instanceof ArchiveTimeoutError
              ? 'Upload timed out waiting for server response.'
              : formatArchiveError(err);

          if (msg.toLowerCase().includes('already marked post-completed')) {
            const existingProg = await lookupSessionProgress(account.accountKey).catch(() => null);
            if (existingProg?.stage === 'completed') {
              timedOutPostSubIdsRef.current.delete(account.submissionId);
              upsertCachedAccount({
                ...account,
                character: questResult.character,
                postCompleted: true,
                updatedAtMs: Date.now(),
              });
              archiveConfirmedRef.current = true;
              setArchiveConfirmed(true);
              setArchiveState('saved');
              setArchiveError(null);
              return true;
            }
          }

          setArchiveState('error');
          setArchiveError(msg);

          if (!msg.toLowerCase().includes('already marked post-completed')) {
            // Preserve all 20 Post-Sim + 20 Survey responses in Cloud Progress at 'survey' stage so participant & admin can recover seamlessly
            void upsertSessionProgress({
              accountKey: account.accountKey,
              stage: 'survey',
              participant: account.participant,
              submissionId: account.submissionId,
              demographics: account.demographics,
              character: questResult.character,
              answeredByRoom: groupAnswersByRoom(questResult.answers),
              roomOrder: questResult.roomOrder,
              elapsedMs: questResult.durationMs,
              moveTimeMs: questResult.moveTimeMs,
              part4Ratings: finalRatings,
              part4SectionIndex: 3,
              part4ElapsedMs: questResult.surveyDurationMs ?? 0,
            });
          }

          void recordActivityLog({
            eventType: 'post_save_failed',
            accountKey: account.accountKey,
            participant: account.participant,
            name: account.demographics.name,
            section: account.demographics.section,
            stage: 'post',
            answeredCount: 20,
            scorePercent: postScore,
            surveyMean,
            submissionId: account.submissionId,
            detail: `Finished Survey (Mean ${surveyMean.toFixed(2)}/5 · Post ${postScore}%) — Archive Save Failed: ${msg}`.slice(
              0,
              240
            ),
          });
          return false;
        } finally {
          if (persistingPostRef.current?.submissionId === account.submissionId) {
            persistingPostRef.current = null;
          }
        }
      })();

      persistingPostRef.current = { submissionId: account.submissionId, promise: run };
      return run;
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

      if (account) {
        const postScore = calculatePostScorePercent(mergedResult.answers);
        void upsertSessionProgress({
          accountKey: account.accountKey,
          stage: 'survey',
          participant: account.participant,
          submissionId: account.submissionId,
          demographics: account.demographics,
          character: mergedResult.character,
          answeredByRoom: groupAnswersByRoom(mergedResult.answers),
          roomOrder: mergedResult.roomOrder,
          elapsedMs: mergedResult.durationMs,
          moveTimeMs: mergedResult.moveTimeMs,
          part4Ratings: {},
          part4SectionIndex: 0,
          part4ElapsedMs: 0,
        });
        void recordActivityLog({
          eventType: 'entered_survey',
          accountKey: account.accountKey,
          participant: account.participant,
          name: account.demographics.name,
          section: account.demographics.section,
          stage: 'post',
          answeredCount: mergedResult.answers.length,
          scorePercent: postScore,
          submissionId: account.submissionId,
          detail: `Completed Post-Sim Q1–Q20 (${postScore}%) · Entered Part IV Survey`,
        });
      }
    },
    [activeAccount, preAnswers, preDurationMs]
  );

  const handlePart4SurveyComplete = useCallback(
    (surveyResponses: Part4SurveyAnswer[], surveyDurationMs: number) => {
      if (!pendingPostResult) return;
      if (part4CloudSaveTimerRef.current) {
        window.clearTimeout(part4CloudSaveTimerRef.current);
        part4CloudSaveTimerRef.current = null;
      }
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

      const finalRatings: Record<string, LikertScore> = {};
      for (const s of surveyResponses) {
        finalRatings[s.questionId] = s.rating;
      }

      if (account) {
        // Keep stage at 'survey' with full 20 Post + 20 Survey ratings until savePostSimulationForAccount confirms committed
        void upsertSessionProgress({
          accountKey: account.accountKey,
          stage: 'survey',
          participant: account.participant,
          submissionId: account.submissionId,
          demographics: account.demographics,
          character: finalResult.character,
          answeredByRoom: groupAnswersByRoom(finalResult.answers),
          roomOrder: finalResult.roomOrder,
          elapsedMs: finalResult.durationMs,
          moveTimeMs: finalResult.moveTimeMs,
          part4Ratings: finalRatings,
          part4SectionIndex: 3,
          part4ElapsedMs: surveyDurationMs,
        });
        void persistPostResult(finalResult, account);
      } else {
        setArchiveState('error');
        setArchiveError('Participant account reference is missing for this session.');
      }
    },
    [activeAccount, pendingPostResult, persistPostResult]
  );

  const resetToLanding = useCallback(() => {
    soundEngine.playSfx('click');
    if (part4CloudSaveTimerRef.current) {
      window.clearTimeout(part4CloudSaveTimerRef.current);
      part4CloudSaveTimerRef.current = null;
    }
    clearRecoverySnapshot();
    canvasProgressRef.current = null;
    restoreProgressRef.current = null;
    preSessionIdentityRef.current = null;
    part4DraftRef.current = { ratings: {}, sectionIndex: 0, elapsedMs: 0 };
    setPart4InitialDraft({ ratings: {}, sectionIndex: 0, elapsedMs: 0 });
    wasOfflineDuringSessionRef.current = false;
    archiveConfirmedRef.current = false;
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
    (snap: CanvasProgressSnapshot, immediate?: boolean) => {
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
          preParticipantCode: preSessionIdentityRef.current?.participant,
          preSubmissionId: preSessionIdentityRef.current?.submissionId,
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

        if (immediate) {
          if (phase === 'pre_playing' && demographics) {
            void ensurePreSessionIdentity(demographics.name).then((identity) => {
              void upsertSessionProgress({
                accountKey: identity.accountKey,
                stage: 'pre',
                participant: identity.participant,
                submissionId: identity.submissionId,
                demographics,
                character: selectedAvatar,
                answeredByRoom: snap.answeredByRoom,
                roomOrder: snap.roomOrder,
                elapsedMs: snap.elapsedMs,
                moveTimeMs: snap.moveTimeMs,
              });
            });
          } else if (phase === 'post_playing' && activeAccount) {
            void upsertSessionProgress({
              accountKey: activeAccount.accountKey,
              stage: 'post',
              participant: activeAccount.participant,
              submissionId: activeAccount.submissionId,
              demographics: activeAccount.demographics,
              character: selectedAvatar,
              answeredByRoom: snap.answeredByRoom,
              roomOrder: snap.roomOrder,
              elapsedMs: snap.elapsedMs,
              moveTimeMs: snap.moveTimeMs,
            });
          }
        }
      }
    },
    [
      activeAccount,
      activeStageMode,
      demographics,
      ensurePreSessionIdentity,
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

        if (activeAccount && pendingPostResult) {
          if (part4CloudSaveTimerRef.current) {
            window.clearTimeout(part4CloudSaveTimerRef.current);
          }
          part4CloudSaveTimerRef.current = window.setTimeout(() => {
            void upsertSessionProgress({
              accountKey: activeAccount.accountKey,
              stage: 'survey',
              participant: activeAccount.participant,
              submissionId: activeAccount.submissionId,
              demographics: activeAccount.demographics,
              character: pendingPostResult.character,
              answeredByRoom: groupAnswersByRoom(pendingPostResult.answers),
              roomOrder: pendingPostResult.roomOrder,
              elapsedMs: pendingPostResult.durationMs,
              moveTimeMs: pendingPostResult.moveTimeMs,
              part4Ratings: ratings,
              part4SectionIndex: sectionIndex,
              part4ElapsedMs: draftElapsedMs,
            });
          }, 300);
        }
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
      return;
    }

    const snap = prompt.snapshot;
    if (
      snap.archiveConfirmed &&
      (snap.phase === 'pre_complete' || snap.phase === 'complete')
    ) {
      clearRecoverySnapshot();
      setPhase('landing');
      showToast('Session is already saved in the database.');
      return;
    }

    soundEngine.startMusic();
    wasOfflineDuringSessionRef.current = snap.wasOfflineDuringSession;
    setSelectedAvatar(snap.selectedAvatar);
    setDemographics(snap.demographics);
    setActiveAccount(snap.activeAccount);
    setPreAnswers(snap.preAnswers ?? []);
    setPreDurationMs(snap.preDurationMs ?? 0);
    setPreResult(snap.preResult ?? null);
    setPendingPostResult(snap.pendingPostResult ?? null);
    setResult(snap.result ?? null);

    if (snap.demographics?.name && snap.preParticipantCode && snap.preSubmissionId) {
      void computeParticipantAccountKey(snap.demographics.name).then((accountKey) => {
        preSessionIdentityRef.current = {
          accountKey,
          participant: snap.preParticipantCode!,
          submissionId: snap.preSubmissionId!,
        };
      });
    }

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
      if (snap.archiveConfirmed) {
        archiveConfirmedRef.current = true;
        setArchiveConfirmed(true);
        setArchiveState('saved');
      } else {
        void persistPreSimulation(snap.preResult);
      }
    } else if (snap.phase === 'complete' && snap.result) {
      if (snap.archiveConfirmed) {
        archiveConfirmedRef.current = true;
        setArchiveConfirmed(true);
        setArchiveState('saved');
      } else if (snap.activeAccount) {
        void persistPostResult(snap.result, snap.activeAccount);
      } else {
        setArchiveState('error');
        setArchiveError('Missing participant account reference.');
      }
    }

    setPhase(snap.phase);
    showToast('Resumed saved participant progress');
  }, [persistPostResult, persistPreSimulation, recoveryPrompt, showToast]);

  const handleListAccountsSafe = useCallback(async (): Promise<ParticipantAccount[]> => {
    const cachedActive = loadCachedAccounts().filter(
      (acc) => acc.archiveStatus !== 'archived'
    );
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return cachedActive;
    }
    try {
      const remoteActive = await listParticipantAccounts();
      replaceCachedAccounts(remoteActive);
      return remoteActive;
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
          upsertCachedAccount(remote);
          return remote;
        }
        if (cachedMatch) {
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

  useEffect(() => {
    if (!isOnline || archiveState !== 'error') return;
    if (phase === 'complete' && result && activeAccount) {
      void persistPostResult(result, activeAccount);
    } else if (phase === 'pre_complete' && preResult) {
      void persistPreSimulation(preResult);
    }
  }, [activeAccount, archiveState, isOnline, persistPostResult, persistPreSimulation, phase, preResult, result]);

  const handlePickupSfx = useCallback(() => {
    soundEngine.playSfx('pickup');
  }, []);

  const totalAnswered = rooms.reduce((sum, r) => sum + r.completedCount, 0);
  const isPlayingPhase = phase === 'pre_playing' || phase === 'post_playing';
  const activeStage: SimulationStage = phase === 'pre_playing' ? 'pre' : 'post';
  const simulationInputPaused = Boolean(completedAreaFeedback || adminOpen || recoveryPrompt);

  return (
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

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('click');
                    setControlsOpen(false);
                    void signOutAdmin();
                  }}
                  className="w-full h-9 px-2.5 flex items-center justify-between gap-2 rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-500/35 text-xs font-semibold text-rose-700 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <LogOut className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0" />
                    <span>Sign Out</span>
                  </span>
                  <span className="text-[11px] font-semibold text-rose-600/80 dark:text-rose-300/80">
                    Lock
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
            onLookupSessionProgress={lookupSessionProgress}
            onSubmitPreRegistration={handleDemographicsSubmit}
            onResumeInProgressPre={handleResumeInProgressPre}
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
                void persistPreSimulation(preResult);
              }
            }}
            onDoneForLater={resetToLanding}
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
              if (!result) return;
              const fallbackAccount: ParticipantAccount | null =
                activeAccount ??
                (result.accountKey && result.submissionId
                  ? {
                      accountKey: result.accountKey,
                      participant: result.participant,
                      submissionId: result.submissionId,
                      demographics: result.demographics,
                      character: result.character,
                      preScorePercent:
                        result.preScorePercentOverride ??
                        calculatePreScorePercent(result.preAnswers),
                      preAnsweredCount: result.preAnsweredCountOverride ?? 20,
                      preDurationMs: result.preDurationMs,
                      postCompleted: false,
                    }
                  : null);
              if (fallbackAccount) {
                void persistPostResult(result, fallbackAccount);
              }
            }}
            onRestart={resetToLanding}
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

        {/* Local Session Continuity Recovery Modal */}
        {recoveryPrompt && !adminOpen && (
          <SessionRecoveryOverlay
            mode={recoveryPrompt.mode}
            isOnline={isOnline}
            snapshot={recoveryPrompt.snapshot}
            onContinue={handleContinueRecoveredSession}
            onStartNew={resetToLanding}
          />
        )}

        {/* Admin Dashboard Console (Sidebar Navigation, Live Activity Logs, Participants Archive & Exports) */}
        <AdminDashboard
          open={adminOpen}
          activeStage={activeStageMode}
          lockedSections={lockedSections}
          stageModeMeta={stageModeMeta}
          onClose={() => setAdminOpen(false)}
        />
      </div>
  );
}

export default function App() {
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

  return (
    <ErrorBoundary>
      <AuthorizedEntryGate theme={theme} onToggleTheme={toggleTheme}>
        <CampusQuestApp theme={theme} toggleTheme={toggleTheme} />
      </AuthorizedEntryGate>
    </ErrorBoundary>
  );
}
