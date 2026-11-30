import React from 'react';
import { ArrowLeft, CheckCircle2, Compass, Play } from 'lucide-react';
import { getRoomsForStage, TOTAL_PRE_QUESTIONS, TOTAL_QUESTIONNAIRES } from '../data/questionnaires';
import { DemographicsData, formatGenderDisplay, SimulationStage } from '../types';

interface BriefingOverlayProps {
  stage: SimulationStage;
  demographics: DemographicsData;
  preAnsweredCount: number;
  preScorePercent?: number;
  participantCode?: string;
  onBack?: () => void;
  onBegin: () => void;
}

export const BriefingOverlay: React.FC<BriefingOverlayProps> = ({
  stage,
  demographics,
  preAnsweredCount,
  preScorePercent = 0,
  participantCode,
  onBack,
  onBegin,
}) => {
  const genderLabel = formatGenderDisplay(demographics.gender, demographics.genderOther);
  const avatarLabel = demographics.avatar === 'female' ? 'Female' : 'Male';
  const stageRooms = getRoomsForStage(stage);
  const totalForStage = stage === 'pre' ? TOTAL_PRE_QUESTIONS : TOTAL_QUESTIONNAIRES;

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center px-3 pb-3 pt-16 sm:p-5 pointer-events-none">
      <div className="pointer-events-auto studio-sheet studio-scroll animate-deck-reveal w-full max-w-lg max-h-[calc(100dvh-4.75rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] p-5 sm:p-6 lg:p-7 text-slate-900 dark:text-slate-100">
        {/* Unboxed Meta Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-300 mb-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Compass className="w-4 h-4 text-[#6D28D9] dark:text-violet-300 shrink-0" />
            <span className="truncate font-medium">
              {demographics.name ? demographics.name : 'Anonymous'} · Age {demographics.age} ·{' '}
              {demographics.section}
            </span>
          </div>
          {stage === 'post' ? (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 font-mono-tabular">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {participantCode ? `${participantCode} · ` : ''}Pre {preScorePercent}%
              </span>
            </span>
          ) : (
            <span className="font-semibold text-[#6D28D9] dark:text-violet-300 shrink-0">
              Stage 1 of 2 · {totalForStage} Items
            </span>
          )}
        </div>

        <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white mb-2">
          {stage === 'pre'
            ? 'Part II · Pre-Simulation Briefing'
            : 'Part III · Post-Simulation Briefing'}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
          Gender: <span className="font-semibold text-slate-900 dark:text-white">{genderLabel}</span> · 3D Avatar:{' '}
          <span className="font-semibold text-slate-900 dark:text-white">{avatarLabel}</span>.{' '}
          {stage === 'pre'
            ? `Explore Area 1 through Area 4 in any order inside the 3D campus to complete all ${totalForStage} Pre-Simulation client scenarios.`
            : `Welcome back! Revisit Area 1 through Area 4 in the 3D campus to complete all ${totalForStage} Post-Simulation client scenarios under your registered account.`}
        </p>

        {stage === 'post' && (
          <div className="mb-4 rounded-2xl bg-emerald-50/90 dark:bg-[#14374E] border border-transparent dark:border-emerald-500/35 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-100">
                Recorded Pre-Simulation Score
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-300 leading-snug">
                Completed {preAnsweredCount}/{TOTAL_PRE_QUESTIONS} scenarios · Answer keys remain hidden
              </p>
            </div>
            <span className="font-mono-tabular text-2xl font-bold text-emerald-800 dark:text-emerald-300 shrink-0">
              {preScorePercent}%
            </span>
          </div>
        )}

        {/* Clean Hairline Area Checklist */}
        <div className="mb-4 rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] border border-transparent dark:border-[#2A4078] px-4 py-1.5 divide-y divide-slate-200/70 dark:divide-[#2A4078] text-xs sm:text-sm">
          {stageRooms.map((room, idx) => (
            <div key={room.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono-tabular inline-flex items-center justify-center w-6 h-6 rounded-lg bg-white dark:bg-[#253B73] text-[11px] font-bold text-slate-700 dark:text-white shadow-xs shrink-0">
                  {idx + 1}
                </span>
                <div className="min-w-0 truncate">
                  <span className="font-semibold text-slate-900 dark:text-white">{room.name}</span>
                  <span className="text-slate-500 dark:text-slate-300"> · {room.subtitle}</span>
                </div>
              </div>
              <span className="text-xs font-mono-tabular font-semibold text-slate-500 dark:text-slate-300 shrink-0">
                {room.questions.length} Qs
              </span>
            </div>
          ))}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-300 mb-5 leading-relaxed">
          {stage === 'pre'
            ? 'Inside each area, follow the floor arrow to the consultation chair and complete all 5 A/B/C/D client scenarios before exiting.'
            : 'Follow the same flow across Area 1 through Area 4—take a seat at each consultation desk and answer all 5 client scenarios.'}
        </p>

        <div className="flex items-center gap-2.5">
          {stage === 'pre' && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-2xl bg-[#F2F4F8] dark:bg-[#162856] border border-transparent dark:border-[#2A4078] px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#223972] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Profile</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBegin}
            className={`tactile-tile flex-1 min-h-[46px] flex items-center justify-center gap-2 rounded-2xl border-b-[3px] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              stage === 'pre'
                ? 'bg-[#6D28D9] border-[#4C1D95] hover:bg-[#5B21B6] focus-visible:ring-[#6D28D9]'
                : 'bg-emerald-600 border-emerald-800 hover:bg-emerald-700 focus-visible:ring-emerald-600'
            }`}
          >
            <Play className="w-4 h-4 shrink-0" />
            <span>
              {stage === 'pre' ? 'Begin Pre-Simulation' : 'Begin Post-Simulation'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
