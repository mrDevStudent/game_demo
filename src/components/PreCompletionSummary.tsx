import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CloudUpload,
  RefreshCw,
  RotateCcw,
  UserCheck,
} from 'lucide-react';
import { formatGenderDisplay, PreSimulationResult } from '../types';

interface PreCompletionSummaryProps {
  preResult: PreSimulationResult;
  archiveState: 'saving' | 'saved' | 'error';
  archiveError: string | null;
  onRetryArchive: () => void;
  onDoneForLater: () => void;
  onGoToPostSignIn: () => void;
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
  onGoToPostSignIn,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-3 sm:p-4 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white shadow-xl border border-slate-200 p-4 sm:p-6 lg:p-7 text-slate-900">
        <div className="text-center mb-5">
          <p className="text-xs font-medium text-emerald-700 mb-1">
            Stage 1 of 2 · Pre-Simulation (20 Items) Completed
          </p>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Pre-Simulation Complete
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Your name is now registered as your account for the Post-Simulation assessment.
          </p>

          <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-left flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Registered Account Name</span>
              </span>
              <p className="font-display text-base font-bold text-slate-900 truncate">
                {preResult.demographics.name}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="block text-[11px] font-medium text-slate-500">
                Participant Code
              </span>
              <span className="font-mono-tabular text-xl font-bold tracking-[0.18em] text-blue-700">
                {preResult.participant}
              </span>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-center">
            {archiveState === 'saving' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-medium text-blue-700">
                <CloudUpload className="w-3.5 h-3.5 animate-pulse shrink-0" />
                <span>Registering account &amp; saving Pre-Simulation…</span>
              </span>
            )}
            {archiveState === 'saved' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Account Registered &amp; Pre-Simulation Saved</span>
              </span>
            )}
            {archiveState === 'error' && (
              <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-1.5 text-xs text-rose-700">
                <span>Could not save automatically{archiveError ? ` (${archiveError})` : ''}.</span>
                <button
                  type="button"
                  onClick={onRetryArchive}
                  className="inline-flex items-center gap-1 font-semibold underline hover:text-rose-900"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 mb-4">
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
            <span className="block text-[11px] font-medium text-blue-800">Pre-Sim Score</span>
            <span className="font-mono-tabular text-2xl font-bold text-blue-900">
              {preResult.preScorePercent}%
            </span>
            <span className="block text-[10px] text-blue-700 mt-0.5">
              {preResult.preAnswers.length}/20 items · Answer keys hidden
            </span>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="block text-[11px] text-slate-500">Pre-Sim Time</span>
            <span className="font-mono-tabular text-2xl font-bold text-slate-900">
              {formatTime(preResult.preDurationMs)}
            </span>
            <span className="block text-[10px] text-slate-500 mt-0.5">
              {preResult.demographics.section}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 mb-4 text-xs text-amber-950 leading-relaxed">
          <strong>For Post-Simulation next week:</strong> Return to this app, open the{' '}
          <strong>Post-Simulation Sign In</strong> tab, and enter your registered full name (
          <span className="font-semibold">{preResult.demographics.name}</span>).
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 mb-4 text-xs text-slate-600 space-y-1">
          <div className="flex justify-between">
            <span>Age / Course &amp; Section</span>
            <span className="font-semibold text-slate-900">
              {preResult.demographics.age} · {preResult.demographics.section}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Gender / 3D Model</span>
            <span className="font-semibold text-slate-900">
              {formatGenderDisplay(preResult.demographics.gender, preResult.demographics.genderOther)} ({preResult.character})
            </span>
          </div>
        </div>

        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">
            Recorded Pre-Simulation Responses ({preResult.preAnswers.length})
          </p>
          <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
            {preResult.preAnswers.map((ans) => (
              <div
                key={ans.questionId}
                className="flex items-center justify-between gap-3 py-1 border-b border-slate-200/70 last:border-b-0"
              >
                <span className="text-slate-700 truncate">
                  Q{ans.itemNumber} · {ans.areaTitle}
                </span>
                <span className="font-mono-tabular font-bold text-blue-700 shrink-0">
                  Option {ans.selectedOption}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            disabled={archiveState === 'saving'}
            onClick={onDoneForLater}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>Done · Return to Start</span>
          </button>
          <button
            type="button"
            disabled={archiveState === 'saving'}
            onClick={onGoToPostSignIn}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <span>Post-Sim Sign In</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
};
