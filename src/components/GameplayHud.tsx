import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  RotateCw,
  X,
} from 'lucide-react';
import { TOTAL_PRE_QUESTIONS, TOTAL_QUESTIONNAIRES } from '../data/questionnaires';
import {
  CampusMode,
  DemographicsData,
  formatGenderDisplay,
  RoomId,
  RoomProgress,
  SimulationStage,
} from '../types';
import { JoystickInput } from '../scene/CampusCanvas';

interface GameplayHudProps {
  stage: SimulationStage;
  rooms: RoomProgress[];
  campusMode: CampusMode;
  activeRoomId: RoomId | null;
  elapsedMs: number;
  demographics: DemographicsData;
  toastMessage: string | null;
  inputPaused?: boolean;
  joystickRef: React.MutableRefObject<JoystickInput>;
}

function formatTime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const GameplayHud: React.FC<GameplayHudProps> = ({
  stage,
  rooms,
  campusMode,
  activeRoomId,
  elapsedMs,
  demographics,
  toastMessage,
  inputPaused = false,
  joystickRef,
}) => {
  const isPre = stage === 'pre';
  const stageLabel = isPre ? 'Pre-Sim' : 'Post-Sim';
  const totalQuestions = isPre ? TOTAL_PRE_QUESTIONS : TOTAL_QUESTIONNAIRES;
  const [progressHidden, setProgressHidden] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [landscapeHintDismissed, setLandscapeHintDismissed] = useState(false);
  const stickRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    const checkViewport = () => {
      const hasTouch =
        window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 768;
      setIsPortraitMobile(hasTouch && portrait);
      if (hasTouch) setShowTouchPad(true);
    };

    checkViewport();
    const enableOnTouch = () => {
      setShowTouchPad(true);
      checkViewport();
    };
    window.addEventListener('resize', checkViewport);
    window.addEventListener('orientationchange', checkViewport);
    window.addEventListener('touchstart', enableOnTouch, { passive: true, once: true });
    return () => {
      window.removeEventListener('resize', checkViewport);
      window.removeEventListener('orientationchange', checkViewport);
      window.removeEventListener('touchstart', enableOnTouch);
    };
  }, []);

  const totalDone = rooms.reduce((sum, r) => sum + r.completedCount, 0);
  const progressRatio = totalQuestions > 0 ? Math.min(1, totalDone / totalQuestions) : 0;

  const resetStick = () => {
    pointerIdRef.current = null;
    joystickRef.current.active = false;
    joystickRef.current.x = 0;
    joystickRef.current.y = 0;
    if (knobRef.current) {
      knobRef.current.style.left = '40px';
      knobRef.current.style.top = '40px';
    }
  };

  const moveStick = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let x = (e.clientX - rect.left - 60) / 50;
    let y = (e.clientY - rect.top - 60) / 50;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    if (len < 0.12) {
      x = 0;
      y = 0;
    }
    joystickRef.current.active = true;
    joystickRef.current.x = x;
    joystickRef.current.y = -y;
    if (knobRef.current) {
      knobRef.current.style.left = `${40 + x * 40}px`;
      knobRef.current.style.top = `${40 + y * 40}px`;
    }
  };

  useEffect(() => {
    const onBlur = () => {
      resetStick();
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      resetStick();
    };
  }, [joystickRef]);

  useEffect(() => {
    if (campusMode === 'seated_first_person' || inputPaused) {
      resetStick();
    }
  }, [campusMode, inputPaused]);

  const instructionText =
    campusMode === 'outdoor'
      ? 'Walk into any area entrance to begin.'
      : campusMode === 'room_walk'
        ? 'Follow the arrow to the consultation chair.'
        : 'Answer all 5 client scenarios to unlock the exit.';

  const accentBarClass = isPre
    ? 'bg-[#6D28D9] dark:bg-violet-500'
    : 'bg-emerald-600 dark:bg-emerald-500';
  const accentTextClass = isPre
    ? 'text-[#6D28D9] dark:text-violet-300'
    : 'text-emerald-700 dark:text-emerald-300';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Top-Left Quest / Progress HUD */}
      <div className="pointer-events-auto fixed left-3 top-3 sm:left-4 sm:top-4 flex flex-col items-start gap-2">
        {progressHidden ? (
          <button
            type="button"
            onClick={() => setProgressHidden(false)}
            title="Show quest progress"
            aria-label="Show quest progress"
            className="h-10 px-3.5 flex items-center gap-2 rounded-xl hud-obsidian text-xs font-semibold text-slate-800 dark:text-white hover:bg-white dark:hover:bg-[#162856] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] dark:focus-visible:ring-violet-400"
          >
            <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
            <span className="text-slate-600 dark:text-slate-300">{stageLabel}</span>
            <span className="font-mono-tabular font-bold text-slate-950 dark:text-white">
              {totalDone}/{totalQuestions}
            </span>
            <span className="text-slate-300 dark:text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className={`font-mono-tabular font-bold ${accentTextClass}`}>
              {formatTime(elapsedMs)}
            </span>
          </button>
        ) : (
          <div className="w-[272px] sm:w-[304px] max-h-[calc(100dvh-2rem)] overflow-y-auto studio-scroll rounded-[20px] hud-obsidian p-4 text-slate-900 dark:text-slate-100 animate-deck-reveal">
            {/* Header Row */}
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="min-w-0">
                <h2 className="font-display text-xs sm:text-sm font-bold tracking-tight text-slate-950 dark:text-white truncate">
                  {isPre ? 'Pre-Sim Missions' : 'Post-Sim Missions'}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`font-mono-tabular text-xs font-bold ${accentTextClass}`}>
                  {formatTime(elapsedMs)}
                </span>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Active
                </span>
                <button
                  type="button"
                  onClick={() => setProgressHidden(true)}
                  title="Minimize quest progress"
                  aria-label="Minimize quest progress"
                  className="h-6 w-6 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-[#162856] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#223972] hover:text-slate-950 dark:hover:text-white transition-colors"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Overall Progress Header + Rail */}
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold mb-1.5">
              <span className="text-slate-500 dark:text-slate-300 tracking-wide">
                Overall Progress
              </span>
              <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                {totalDone} / {totalQuestions}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-[#1A2D5C] overflow-hidden mb-3.5">
              <div
                style={{ transform: `scaleX(${progressRatio})` }}
                className={`h-full w-full origin-left rounded-full transition-transform duration-300 ${accentBarClass}`}
              />
            </div>

            {/* 4 Mission Cards */}
            <ul className="space-y-2">
              {rooms.map((room, idx) => {
                const isActive = room.id === activeRoomId;
                const numCode = String(idx + 1).padStart(2, '0');
                return (
                  <li
                    key={room.id}
                    className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 transition-colors ${
                      room.completed
                        ? 'bg-emerald-50/75 border-emerald-200/80 dark:bg-[#12264D] dark:border-emerald-500/35'
                        : isActive
                          ? isPre
                            ? 'bg-violet-50/85 border-[#6D28D9]/45 dark:bg-[#1A2D60] dark:border-violet-400/60'
                            : 'bg-emerald-50/85 border-emerald-600/45 dark:bg-[#1A2D60] dark:border-emerald-400/60'
                          : 'bg-[#F4F6FB] border-slate-200/80 dark:bg-[#162856] dark:border-[#2A4078]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`font-mono-tabular w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                          room.completed
                            ? 'bg-emerald-600 text-white dark:bg-emerald-600 dark:text-white'
                            : isActive
                              ? isPre
                                ? 'bg-[#6D28D9] text-white'
                                : 'bg-emerald-600 text-white'
                              : 'bg-white border border-slate-200 text-slate-700 dark:bg-[#253B73] dark:border-[#365196] dark:text-slate-100'
                        }`}
                      >
                        {room.completed ? <Check className="w-4 h-4" /> : numCode}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs font-semibold leading-tight truncate ${
                            room.completed
                              ? 'text-slate-500 dark:text-slate-300 line-through'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {room.subtitle}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-300/80 truncate mt-0.5">
                          {room.name} ·{' '}
                          {room.completed
                            ? 'Completed'
                            : isActive
                              ? 'In progress'
                              : 'Mission progress'}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`font-mono-tabular text-xs font-bold shrink-0 ${
                        room.completed
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : accentTextClass
                      }`}
                    >
                      {room.completedCount}/{room.totalCount}
                    </span>
                  </li>
                );
              })}
            </ul>

            {/* Footer Guidance */}
            <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-[#2A4078] space-y-1">
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                Complete all 4 areas to finish your assessment.
              </p>
              <p className={`text-[11px] font-medium leading-snug ${accentTextClass}`}>
                {instructionText}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {demographics.section} ·{' '}
                {formatGenderDisplay(demographics.gender, demographics.genderOther)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Top-Center Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          className="fixed top-16 sm:top-4 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100vw-1.5rem)] truncate rounded-xl hud-obsidian text-slate-900 dark:text-white px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap animate-deck-reveal"
        >
          {toastMessage}
        </div>
      )}

      {/* Portrait-Mode Landscape Guide */}
      {isPortraitMobile &&
        !landscapeHintDismissed &&
        !toastMessage &&
        campusMode !== 'seated_first_person' && (
          <div className="pointer-events-auto fixed top-28 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-xl hud-obsidian text-slate-900 dark:text-white px-3.5 py-2 text-xs font-medium whitespace-nowrap">
            <RotateCw className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
            <span>Rotate to landscape for best view</span>
            <button
              type="button"
              onClick={() => setLandscapeHintDismissed(true)}
              aria-label="Dismiss landscape tip"
              className="ml-0.5 p-0.5 rounded text-slate-500 dark:text-white/60 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

      {/* Virtual Joystick on Touch Devices */}
      {campusMode !== 'seated_first_person' && !inputPaused && showTouchPad && (
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            e.preventDefault();
            pointerIdRef.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            moveStick(e);
          }}
          onPointerMove={(e) => {
            if (e.pointerId === pointerIdRef.current) moveStick(e);
          }}
          onPointerUp={(e) => {
            if (e.pointerId === pointerIdRef.current) resetStick();
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === pointerIdRef.current) resetStick();
          }}
          onLostPointerCapture={(e) => {
            if (e.pointerId === pointerIdRef.current) resetStick();
          }}
          className="pointer-events-auto no-select-touch fixed left-4 bottom-5 sm:left-5 sm:bottom-6 w-[120px] h-[120px] rounded-full bg-white/55 dark:bg-[#0D1B3E]/70 backdrop-blur-md border border-slate-300/70 dark:border-[#365196] shadow-lg"
        >
          <div
            ref={knobRef}
            style={{ left: '40px', top: '40px' }}
            className="absolute w-10 h-10 rounded-full bg-white shadow-md border-2 border-[#6D28D9]"
          />
        </div>
      )}
    </div>
  );
};
