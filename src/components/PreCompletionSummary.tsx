import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  RefreshCw,
  RotateCcw,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { calculateAreaFeedbackResults } from '../data/areaFeedback';
import { AreaFeedbackCard } from './AreaFeedbackCard';
import { formatGenderDisplay, PreSimulationResult, RoomId } from '../types';

interface PreCompletionSummaryProps {
  preResult: PreSimulationResult;
  archiveState: 'saving' | 'saved' | 'offline_queued' | 'error';
  archiveError: string | null;
  onRetryArchive: () => void;
  onDoneForLater: () => void | Promise<void>;
}

function formatTime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const PreCompletionSummary: React.FC<PreCompletionSummaryProps> = ({
  preResult,
  archiveState,
  archiveError,
  onRetryArchive,
  onDoneForLater,
}) => {
  const [selectedArea, setSelectedArea] = useState<RoomId | 'all'>('classroom');
  const [confirmUnsavedExit, setConfirmUnsavedExit] = useState(false);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (archiveState === 'saved' || archiveState === 'saving') {
      setConfirmUnsavedExit(false);
    }
  }, [archiveState]);
  const areaFeedbackList = calculateAreaFeedbackResults('pre', preResult.preAnswers);
  const visibleFeedback =
    selectedArea === 'all'
      ? areaFeedbackList
      : areaFeedbackList.filter((item) => item.roomId === selectedArea);

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center px-3 pb-3 pt-16 sm:p-5 pointer-events-none">
      <div className="pointer-events-auto studio-sheet studio-scroll animate-deck-reveal w-full max-w-2xl max-h-[calc(100dvh-4.75rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] p-5 sm:p-6 lg:p-7 text-slate-900 dark:text-slate-100">
        <div className="text-center mb-5">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
            Stage 1 of 2 · Pre-Simulation (20 Items) Completed
          </p>
          <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-slate-950 dark:text-white">
            Pre-Simulation Complete
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 mt-1">
            Your name is now registered as your account for the Post-Simulation assessment.
          </p>

          {/* Clean Unboxed Sync Status */}
          <div className="mt-3 flex items-center justify-center">
            {archiveState === 'saving' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6D28D9] dark:text-violet-300">
                <CloudUpload className="w-4 h-4 animate-pulse shrink-0" />
                <span>Registering account &amp; saving Pre-Simulation…</span>
              </span>
            )}
            {archiveState === 'saved' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Account Registered &amp; Pre-Simulation Saved</span>
              </span>
            )}
            {archiveState === 'offline_queued' && (
              <div className="inline-flex flex-col items-center gap-1 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/30 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 max-w-md">
                <div className="inline-flex flex-wrap items-center justify-center gap-2">
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Saved locally on this device · Auto-syncs when internet returns</span>
                  <button
                    type="button"
                    onClick={onRetryArchive}
                    className="inline-flex items-center gap-1 font-semibold underline hover:text-amber-950 dark:hover:text-white"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Sync Now</span>
                  </button>
                </div>
                {archiveError && (
                  <span className="text-[11px] text-rose-700 dark:text-rose-300 break-words text-center">
                    Sync error: {archiveError}
                  </span>
                )}
              </div>
            )}
            {archiveState === 'error' && (
              <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-transparent dark:border-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-200">
                <span>Could not save automatically{archiveError ? ` (${archiveError})` : ''}.</span>
                <button
                  type="button"
                  onClick={onRetryArchive}
                  className="inline-flex items-center gap-1 font-semibold underline hover:text-rose-900 dark:hover:text-white"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Account & Metrics Showcase */}
        <div className="rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] border border-transparent dark:border-[#2A4078] p-4 mb-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-[#2A4078]">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-300">
                <UserCheck className="w-3.5 h-3.5 text-[#6D28D9] dark:text-violet-300 shrink-0" />
                <span>Registered Account Name</span>
              </span>
              <p className="font-display text-base font-bold text-slate-950 dark:text-white truncate">
                {preResult.demographics.name}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-300">
                Participant Code
              </span>
              <span className="font-mono-tabular text-xl font-bold tracking-[0.18em] text-[#6D28D9] dark:text-violet-300">
                {preResult.participant}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-300">Pre-Sim Score</span>
              <span className="font-mono-tabular text-2xl font-bold text-[#6D28D9] dark:text-violet-300">
                {preResult.preScorePercent}%
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-300">
                {preResult.preAnswers.length}/20 items · Keys hidden
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-300">Pre-Sim Time</span>
              <span className="font-mono-tabular text-2xl font-bold text-slate-950 dark:text-white">
                {formatTime(preResult.preDurationMs)}
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-300">
                {preResult.demographics.section}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/45 border border-transparent dark:border-amber-500/30 px-4 py-3 mb-4 text-xs text-amber-950 dark:text-amber-100 leading-relaxed">
          <strong>For Post-Simulation next week:</strong> Once your administrator switches the simulator to{' '}
          <strong>Post-Simulation mode</strong>, return to this app and enter your registered full name (
          <span className="font-semibold">{preResult.demographics.name}</span>).
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-300 pb-4 mb-4 border-b border-slate-100 dark:border-[#2A4078]">
          <span>
            Age <strong className="text-slate-800 dark:text-white">{preResult.demographics.age}</strong> ·{' '}
            <strong className="text-slate-800 dark:text-white">{preResult.demographics.section}</strong>
          </span>
          <span>
            <strong className="text-slate-800 dark:text-white">
              {formatGenderDisplay(preResult.demographics.gender, preResult.demographics.genderOther)}
            </strong>{' '}
            · Avatar: <span className="capitalize">{preResult.character}</span>
          </span>
        </div>

        {/* Per-Area Score & Automated System Feedback */}
        <div className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Pre-Test System Feedback by Area
            </p>
            <div className="inline-flex flex-wrap gap-1 rounded-xl bg-[#F2F4F8] dark:bg-[#162856] p-1 text-[11px] font-semibold">
              {areaFeedbackList.map((item) => (
                <button
                  key={item.roomId}
                  type="button"
                  onClick={() => setSelectedArea(item.roomId)}
                  className={`rounded-lg px-2 py-1 transition-colors whitespace-nowrap ${
                    selectedArea === item.roomId
                      ? 'bg-[#6D28D9] text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {item.areaLabel} ({item.percent}%)
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedArea('all')}
                className={`rounded-lg px-2 py-1 transition-colors whitespace-nowrap ${
                  selectedArea === 'all'
                    ? 'bg-[#111318] dark:bg-[#6D28D9] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                All 4
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {visibleFeedback.map((item) => (
              <AreaFeedbackCard key={item.roomId} result={item} compact />
            ))}
          </div>
        </div>

        <div className="mb-5">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
            Recorded Pre-Simulation Responses ({preResult.preAnswers.length})
          </p>
          <div className="studio-scroll max-h-40 overflow-y-auto rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] border border-transparent dark:border-[#2A4078] px-3.5 py-1 divide-y divide-slate-200/60 dark:divide-[#2A4078] text-xs">
            {preResult.preAnswers.map((ans) => (
              <div
                key={ans.questionId}
                className="flex items-center justify-between gap-3 py-2"
              >
                <span className="text-slate-700 dark:text-slate-200 truncate">
                  Q{ans.itemNumber} · {ans.areaTitle}
                </span>
                <span className="font-mono-tabular font-bold text-[#6D28D9] dark:text-violet-300 shrink-0">
                  Option {ans.selectedOption}
                </span>
              </div>
            ))}
          </div>
        </div>

        {(archiveState === 'offline_queued' || archiveState === 'error') && (
          <div className="mb-3 rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/45 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 space-y-2">
            <p className="font-semibold">
              Pre-Simulation has not synced to the cloud yet — it is queued on this device and sent to the Admin Recovery Queue.
            </p>
            {confirmUnsavedExit && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmUnsavedExit(false);
                    onRetryArchive();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Save Now</span>
                </button>
                <button
                  type="button"
                  disabled={exiting}
                  onClick={() => {
                    setExiting(true);
                    void Promise.resolve(onDoneForLater()).finally(() => setExiting(false));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 dark:border-amber-500/50 bg-white dark:bg-[#162856] px-3 py-1.5 text-xs font-semibold text-amber-950 dark:text-amber-100 hover:bg-amber-100/70 disabled:opacity-60 transition-colors"
                >
                  <span>{exiting ? 'Preparing recovery queue…' : 'Confirm Return to Start'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {(archiveState === 'offline_queued' || archiveState === 'error') && (
            <button
              type="button"
              onClick={() => {
                setConfirmUnsavedExit(false);
                onRetryArchive();
              }}
              className="tactile-tile flex-1 min-w-[160px] min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 border-b-[3px] border-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>Retry Save Now</span>
            </button>
          )}
          <button
            type="button"
            disabled={archiveState === 'saving' || exiting}
            onClick={() => {
              if (archiveState === 'saved') {
                setExiting(true);
                void Promise.resolve(onDoneForLater()).finally(() => setExiting(false));
              } else {
                setConfirmUnsavedExit(true);
              }
            }}
            className="tactile-tile flex-1 min-w-[160px] min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-[#111318] dark:bg-[#6D28D9] border-b-[3px] border-black dark:border-[#4C1D95] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E222D] dark:hover:bg-[#5B21B6] disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] focus-visible:ring-offset-2"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>
              {archiveState === 'saving'
                ? 'Saving Pre-Simulation…'
                : exiting
                  ? 'Saving to recovery queue…'
                  : 'Done · Return to Start'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
