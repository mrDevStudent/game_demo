import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Maximize2, Minimize2, ShieldCheck, VideoOff, Volume2, VolumeX } from 'lucide-react';
import { CampusCanvas, JoystickInput } from './scene/CampusCanvas';
import { DemographicsLanding } from './components/DemographicsLanding';
import { BriefingOverlay } from './components/BriefingOverlay';
import { PreCompletionSummary } from './components/PreCompletionSummary';
import { GameplayHud } from './components/GameplayHud';
import { QuestionnaireOverlay } from './components/QuestionnaireOverlay';
import { CompletionSummary } from './components/CompletionSummary';
import { AdminDashboard } from './components/AdminDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  computeParticipantAccountKey,
  lookupParticipantAccount,
  savePostSimulationForAccount,
  savePreSimulationAccount,
  SimulationModeMeta,
  subscribeSimulationMode,
} from './services/firebaseArchive';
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
  OptionLetter,
  ParticipantAccount,
  PatientQuestion,
  PreSimulationAnswer,
  PreSimulationResult,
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

export default function App() {
  const [phase, setPhase] = useState<SimPhase>('landing');
  const [activeStageMode, setActiveStageMode] = useState<SimulationStage>('pre');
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
  const [result, setResult] = useState<QuestResult | null>(null);
  const [archiveState, setArchiveState] = useState<'saving' | 'saved' | 'error'>('saving');
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);

  const [sessionResetKey, setSessionResetKey] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [followCamera, setFollowCamera] = useState(false);

  const joystickRef = useRef<JoystickInput>({ active: false, x: 0, y: 0 });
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
        setStageModeMeta(meta);
      },
      () => {
        setStageConfigReady(true);
      }
    );
    return unsub;
  }, []);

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
    setActiveAccount(null);
    setPreResult(null);
    setDemographics(data);
    setSelectedAvatar(data.avatar);
    setPhase('pre_briefing');
  }, []);

  const handleResumePostAccount = useCallback((account: ParticipantAccount) => {
    soundEngine.playSfx('click');
    soundEngine.startMusic();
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

  const persistPreSimulation = useCallback(async (payload: PreSimulationResult) => {
    setArchiveState('saving');
    setArchiveError(null);
    try {
      await savePreSimulationAccount(payload);
      setArchiveState('saved');
    } catch (err) {
      setArchiveState('error');
      setArchiveError(err instanceof Error ? 'Save failed' : 'Save failed');
    }
  }, []);

  const handlePreSimComplete = useCallback(
    async (answers: PreSimulationAnswer[], durationMs: number) => {
      soundEngine.playSfx('complete');
      soundEngine.softenMusic();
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
    async (questResult: QuestResult, account: ParticipantAccount) => {
      setArchiveState('saving');
      setArchiveError(null);
      try {
        await savePostSimulationForAccount(questResult, account);
        setArchiveState('saved');
      } catch (err) {
        setArchiveState('error');
        setArchiveError(err instanceof Error ? 'Save failed' : 'Save failed');
      }
    },
    []
  );

  const handleQuestComplete = useCallback(
    (questResult: QuestResult) => {
      soundEngine.playSfx('complete');
      soundEngine.softenMusic();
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
      setResult(mergedResult);
      setPhase('complete');
      if (account) {
        void persistPostResult(mergedResult, account);
      }
    },
    [activeAccount, persistPostResult, preAnswers, preDurationMs]
  );

  const resetToLanding = useCallback(() => {
    soundEngine.playSfx('click');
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

  const handlePickupSfx = useCallback(() => {
    soundEngine.playSfx('pickup');
  }, []);

  const totalAnswered = rooms.reduce((sum, r) => sum + r.completedCount, 0);
  const isPlayingPhase = phase === 'pre_playing' || phase === 'post_playing';
  const activeStage: SimulationStage = phase === 'pre_playing' ? 'pre' : 'post';

  return (
    <ErrorBoundary>
      <div
        onContextMenu={(e) => e.preventDefault()}
        className="relative w-screen h-screen overflow-hidden bg-[#c2daef] select-none"
      >
        {/* Unobstructed 3D Campus & Room Viewport */}
        <CampusCanvas
          phase={phase}
          selectedAvatar={selectedAvatar}
          demographicsSnapshot={demographics}
          sessionResetKey={sessionResetKey}
          followCamera={followCamera}
          joystickRef={joystickRef}
          submitAnswerRef={submitAnswerRef}
          leaveRoomRef={leaveRoomRef}
          retryModelsRef={retryModelsRef}
          onModelsLoaded={handleModelsLoaded}
          onModelsError={handleModelsError}
          onRoomProgressChange={setRooms}
          onModeChange={handleModeChange}
          onActiveQuestionChange={handleActiveQuestionChange}
          onTimerTick={setElapsedMs}
          onToast={showToast}
          onPickupSfx={handlePickupSfx}
          onPreSimComplete={handlePreSimComplete}
          onQuestComplete={handleQuestComplete}
        />

        {/* Top-Right Global Controls (Camera Toggle, Admin, Audio, Fullscreen) */}
        <div className="fixed right-3 top-3 sm:right-4 sm:top-4 z-30 flex items-center gap-1.5 sm:gap-2">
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
              className={`h-10 px-2.5 sm:px-3.5 flex items-center gap-1.5 rounded-xl border shadow-sm text-xs font-semibold transition-colors whitespace-nowrap ${
                followCamera
                  ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
                  : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {followCamera ? (
                <Camera className="w-4 h-4 shrink-0" />
              ) : (
                <VideoOff className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {followCamera ? 'Cam: On' : 'Cam: Off'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('click');
              setAdminOpen(true);
            }}
            className="h-10 px-2.5 sm:px-3.5 flex items-center gap-1.5 rounded-xl bg-white/95 border border-slate-200 shadow-sm text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
          >
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Admin</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
            title={muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="h-10 w-10 flex items-center justify-center rounded-xl bg-white/95 border border-slate-200 shadow-sm text-slate-700 hover:bg-slate-50 transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {fullscreenSupported && (
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="h-10 w-10 flex items-center justify-center rounded-xl bg-white/95 border border-slate-200 shadow-sm text-slate-700 hover:bg-slate-50 transition-colors"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Phase 1: Landing Page (Stage Controlled Exclusively via Admin Panel) */}
        {phase === 'landing' && (
          <DemographicsLanding
            activeStage={activeStageMode}
            stageConfigReady={stageConfigReady}
            modelsLoaded={modelsLoaded}
            modelsError={modelsError}
            selectedAvatar={selectedAvatar}
            initialData={demographics}
            onAvatarChange={handleAvatarChange}
            onLookupAccount={lookupParticipantAccount}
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
              setPhase('landing');
            }}
            onBegin={handleBeginPreSim}
          />
        )}

        {/* Phase 2b: Pre-Simulation Complete (Saves Account & Score before returning later for Post-Sim) */}
        {phase === 'pre_complete' && preResult && (
          <PreCompletionSummary
            preResult={preResult}
            archiveState={archiveState}
            archiveError={archiveError}
            onRetryArchive={() => {
              if (preResult) void persistPreSimulation(preResult);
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

        {/* Phase 5: End-Player Completion Summary (No Download / Copy Controls) */}
        {phase === 'complete' && result && (
          <CompletionSummary
            result={result}
            archiveState={archiveState}
            archiveError={archiveError}
            onRetryArchive={() => {
              if (result && activeAccount) void persistPostResult(result, activeAccount);
            }}
            onRestart={resetToLanding}
          />
        )}

        {/* Admin Dashboard Overlay (Active Stage Switch, Archive, Edit, SVG Download & Copy — No Delete) */}
        <AdminDashboard
          open={adminOpen}
          activeStage={activeStageMode}
          stageModeMeta={stageModeMeta}
          onClose={() => setAdminOpen(false)}
        />
      </div>
    </ErrorBoundary>
  );
}
