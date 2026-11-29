import React, { useState } from 'react';
import { CheckCircle2, CloudUpload, Lock, RefreshCw, RotateCcw } from 'lucide-react';
import {
  calculatePostScorePercent,
  calculatePreScorePercent,
  CAMPUS_ROOMS,
} from '../data/questionnaires';
import { formatGenderDisplay, QuestResult } from '../types';

interface CompletionSummaryProps {
  result: QuestResult;
  archiveState: 'saving' | 'saved' | 'error';
  archiveError: string | null;
  onRetryArchive: () => void;
  onRestart: () => void;
}

function formatTime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const CompletionSummary: React.FC<CompletionSummaryProps> = ({
  result,
  archiveState,
  archiveError,
  onRetryArchive,
  onRestart,
}) => {
  const [responseTab, setResponseTab] = useState<'pre' | 'post'>('post');
  const preScorePercent =
    result.preScorePercentOverride ?? calculatePreScorePercent(result.preAnswers);
  const preAnsweredCount =
    result.preAnswers.length > 0
      ? result.preAnswers.length
      : (result.preAnsweredCountOverride ?? 20);
  const postScorePercent = calculatePostScorePercent(result.answers);

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-3 sm:p-4 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white shadow-xl border border-slate-200 p-4 sm:p-6 lg:p-7 text-slate-900">
        <div className="text-center mb-5">
          <p className="text-xs font-medium text-emerald-700 mb-1">
            Pre-Simulation (20) &amp; Post-Simulation (20) Completed
          </p>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Simulation Complete
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Share the participant code below with your researcher or instructor.
          </p>

          <div className="mt-4 inline-block rounded-xl bg-slate-50 border border-slate-200 px-6 py-3">
            <span className="block text-[11px] font-medium text-slate-500 mb-0.5">
              Participant Code
            </span>
            <span className="font-mono-tabular text-3xl font-bold tracking-[0.22em] text-blue-700">
              {result.participant}
            </span>
          </div>

          <div className="mt-3 flex items-center justify-center">
            {archiveState === 'saving' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-medium text-blue-700">
                <CloudUpload className="w-3.5 h-3.5 animate-pulse shrink-0" />
                <span>Archiving session record…</span>
              </span>
            )}
            {archiveState === 'saved' && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Archived to Researcher Database</span>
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

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3">
            <span className="block text-[11px] font-medium text-blue-800">Pre-Sim Score</span>
            <span className="font-mono-tabular text-lg font-bold text-blue-900">
              {preScorePercent}%
            </span>
            <span className="block text-[10px] text-blue-700 mt-0.5">
              {preAnsweredCount}/20 items
            </span>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <span className="block text-[11px] font-medium text-emerald-800">Post-Sim Score</span>
            <span className="font-mono-tabular text-lg font-bold text-emerald-900">
              {postScorePercent}%
            </span>
            <span className="block text-[10px] text-emerald-700 mt-0.5">
              {result.totalAnswered}/20 items
            </span>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="block text-[11px] text-slate-500">Pre · Post Time</span>
            <span className="font-mono-tabular text-base font-bold text-slate-900">
              {formatTime(result.preDurationMs)} · {formatTime(result.durationMs)}
            </span>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="block text-[11px] text-slate-500">Move Time</span>
            <span className="font-mono-tabular text-base font-bold text-slate-900">
              {formatTime(result.moveTimeMs)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 mb-4 text-xs text-slate-600 space-y-1">
          <div className="flex justify-between">
            <span>Participant</span>
            <span className="font-semibold text-slate-900">
              {result.demographics.name || 'Unnamed'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Age / Course &amp; Section</span>
            <span className="font-semibold text-slate-900">
              {result.demographics.age} · {result.demographics.section}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Gender / 3D Model</span>
            <span className="font-semibold text-slate-900">
              {formatGenderDisplay(result.demographics.gender, result.demographics.genderOther)} ({result.character})
            </span>
          </div>
          <div className="flex justify-between">
            <span>Area Order</span>
            <span className="font-semibold text-slate-900">
              {result.roomOrder
                .map((id) => CAMPUS_ROOMS.find((r) => r.id === id)?.name ?? id)
                .join(' → ')}
            </span>
          </div>
        </div>

        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Recorded Responses
            </p>
            <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setResponseTab('pre')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  responseTab === 'pre'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pre ({preAnsweredCount})
              </button>
              <button
                type="button"
                onClick={() => setResponseTab('post')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  responseTab === 'post'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Post ({result.answers.length})
              </button>
            </div>
          </div>

          <div className="max-h-44 overflow-y-auto space-y-1.5 text-xs">
            {responseTab === 'pre'
              ? result.preAnswers.length > 0
                ? result.preAnswers.map((ans) => (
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
                  ))
                : (
                  <p className="py-2 text-slate-600 leading-relaxed">
                    Pre-Simulation ({preAnsweredCount} items) was archived in an earlier session. Recorded Pre-Sim Score:{' '}
                    <span className="font-mono-tabular font-bold text-blue-700">{preScorePercent}%</span>.
                  </p>
                )
              : result.answers.map((ans) => (
                  <div
                    key={ans.questionId}
                    className="flex items-center justify-between gap-3 py-1 border-b border-slate-200/70 last:border-b-0"
                  >
                    <span className="text-slate-700 truncate">
                      {ans.roomName} · {ans.patientName}
                    </span>
                    <span className="font-mono-tabular font-bold text-blue-700 shrink-0">
                      Option {ans.selectedOption}
                    </span>
                  </div>
                ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 mb-4 flex items-center gap-2 text-[11px] text-slate-600">
          <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>
            Data export, editing, SVG report downloads, and raw record copying are restricted to administrators.
          </span>
        </div>

        <button
          type="button"
          onClick={onRestart}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-4 h-4 shrink-0" />
          <span>Start New Session</span>
        </button>
      </div>
    </div>
  );
};
