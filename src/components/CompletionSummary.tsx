import React, { useEffect, useState } from 'react';
import { CheckCircle2, CloudUpload, Lock, RefreshCw, RotateCcw, WifiOff } from 'lucide-react';
import {
  calculatePostScorePercent,
  calculatePreScorePercent,
  CAMPUS_ROOMS,
} from '../data/questionnaires';
import { calculatePart4Mean } from '../data/part4Survey';
import { calculateAreaFeedbackResults } from '../data/areaFeedback';
import { AreaFeedbackCard } from './AreaFeedbackCard';
import { formatGenderDisplay, QuestResult, RoomId } from '../types';

interface CompletionSummaryProps {
  result: QuestResult;
  archiveState: 'saving' | 'saved' | 'offline_queued' | 'error';
  archiveError: string | null;
  onRetryArchive: () => void;
  onRestart: () => void | Promise<void>;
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
  const [responseTab, setResponseTab] = useState<'pre' | 'post' | 'survey'>('post');
  const [selectedArea, setSelectedArea] = useState<RoomId | 'all'>('classroom');
  const [feedbackStageTab, setFeedbackStageTab] = useState<'post' | 'pre'>('post');
  const [confirmUnsavedExit, setConfirmUnsavedExit] = useState(false);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (archiveState === 'saved' || archiveState === 'saving') {
      setConfirmUnsavedExit(false);
    }
  }, [archiveState]);
  const preScorePercent =
    result.preScorePercentOverride ?? calculatePreScorePercent(result.preAnswers);
  const preAnsweredCount =
    result.preAnswers.length > 0
      ? result.preAnswers.length
      : (result.preAnsweredCountOverride ?? 20);
  const postScorePercent = calculatePostScorePercent(result.answers);
  const scoreDiffPercent = postScorePercent - preScorePercent;
  const formattedScoreDiff =
    scoreDiffPercent > 0 ? `+${scoreDiffPercent}%` : `${scoreDiffPercent}%`;
  const surveyResponses = result.surveyResponses ?? [];
  const surveyMean = calculatePart4Mean(surveyResponses);
  const postAreaFeedbackList = calculateAreaFeedbackResults('post', result.answers);
  const preAreaFeedbackList =
    result.preAnswers.length > 0 ? calculateAreaFeedbackResults('pre', result.preAnswers) : [];
  const activeFeedbackList =
    feedbackStageTab === 'pre' && preAreaFeedbackList.length > 0
      ? preAreaFeedbackList
      : postAreaFeedbackList;
  const visibleAreaFeedback =
    selectedArea === 'all'
      ? activeFeedbackList
      : activeFeedbackList.filter((item) => item.roomId === selectedArea);

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center px-3 pb-3 pt-16 sm:p-5 pointer-events-none">
      <div className="pointer-events-auto studio-sheet studio-scroll animate-deck-reveal w-full max-w-2xl max-h-[calc(100dvh-4.75rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] p-5 sm:p-6 lg:p-7 text-slate-900 dark:text-slate-100">
        <div className="text-center mb-5">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
            {surveyResponses.length > 0
              ? 'Pre-Simulation (20), Post-Simulation (20) & Survey (20) Completed'
              : 'Pre-Simulation (20) & Post-Simulation (20) Completed'}
          </p>
          <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-slate-950 dark:text-white">
            Simulation Complete
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 mt-1">
            Share the participant code below with your researcher or instructor.
          </p>

          <div className="mt-4 inline-block rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] border border-transparent dark:border-[#2A4078] px-7 py-3">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-300 mb-0.5">
              Participant Code
            </span>
            <span className="font-mono-tabular text-3xl font-bold tracking-[0.22em] text-[#6D28D9] dark:text-violet-300">
              {result.participant}
            </span>
          </div>

          <div className="mt-3 flex items-center justify-center">
            {archiveState === 'saving' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6D28D9] dark:text-violet-300">
                <CloudUpload className="w-4 h-4 animate-pulse shrink-0" />
                <span>Archiving session record…</span>
              </span>
            )}
            {archiveState === 'saved' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Archived to Researcher Database</span>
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

        {/* Score Comparison Strip (First Sim vs Last Sim + Difference %) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-2.5">
          <div className="rounded-2xl bg-violet-50/75 dark:bg-[#1E2B62] border border-transparent dark:border-violet-400/30 p-3">
            <span className="block text-[11px] font-medium text-violet-900 dark:text-violet-200">Pre-Sim Score</span>
            <span className="font-mono-tabular text-xl font-bold text-[#6D28D9] dark:text-violet-300">
              {preScorePercent}%
            </span>
            <span className="block text-[10.5px] text-violet-700 dark:text-violet-300 mt-0.5">
              {preAnsweredCount}/20 items
            </span>
          </div>
          <div className="rounded-2xl bg-emerald-50/80 dark:bg-[#14374E] border border-transparent dark:border-emerald-500/30 p-3">
            <span className="block text-[11px] font-medium text-emerald-900 dark:text-emerald-200">Post-Sim Score</span>
            <span className="font-mono-tabular text-xl font-bold text-emerald-700 dark:text-emerald-300">
              {postScorePercent}%
            </span>
            <span className="block text-[10.5px] text-emerald-700 dark:text-emerald-300 mt-0.5">
              {result.totalAnswered}/20 items
            </span>
          </div>
          <div
            className={`rounded-2xl border p-3 ${
              scoreDiffPercent > 0
                ? 'bg-emerald-50/90 dark:bg-emerald-950/45 border-emerald-200/80 dark:border-emerald-500/35'
                : scoreDiffPercent < 0
                  ? 'bg-amber-50/90 dark:bg-amber-950/45 border-amber-200/80 dark:border-amber-500/35'
                  : 'bg-[#F6F7FB] dark:bg-[#162856] border-transparent dark:border-[#2A4078]'
            }`}
          >
            <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Score Difference
            </span>
            <span
              className={`font-mono-tabular text-xl font-bold ${
                scoreDiffPercent > 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : scoreDiffPercent < 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-800 dark:text-white'
              }`}
            >
              {formattedScoreDiff}
            </span>
            <span className="block text-[10.5px] text-slate-500 dark:text-slate-300 mt-0.5">
              {scoreDiffPercent > 0
                ? `Improved from ${preScorePercent}% to ${postScorePercent}%`
                : scoreDiffPercent < 0
                  ? `Changed from ${preScorePercent}% to ${postScorePercent}%`
                  : `Same score (${preScorePercent}% vs ${postScorePercent}%)`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 mb-5">
          <div className="rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] border border-transparent dark:border-[#2A4078] p-3">
            <span className="block text-[11px] text-slate-500 dark:text-slate-300">Pre · Post Time</span>
            <span className="font-mono-tabular text-sm font-bold text-slate-900 dark:text-white mt-1 block">
              {formatTime(result.preDurationMs)} · {formatTime(result.durationMs)}
            </span>
          </div>
          <div className="rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] border border-transparent dark:border-[#2A4078] p-3">
            <span className="block text-[11px] text-slate-500 dark:text-slate-300">Move Time</span>
            <span className="font-mono-tabular text-base font-bold text-slate-900 dark:text-white mt-1 block">
              {formatTime(result.moveTimeMs)}
            </span>
          </div>
        </div>

        {/* Hairline Participant Details */}
        <div className="divide-y divide-slate-100 dark:divide-[#2A4078] text-xs text-slate-600 dark:text-slate-300 mb-4 border-y border-slate-100 dark:border-[#2A4078]">
          <div className="flex justify-between py-2">
            <span>Participant</span>
            <span className="font-semibold text-slate-950 dark:text-white">
              {result.demographics.name || 'Unnamed'}
            </span>
          </div>
          <div className="flex justify-between py-2">
            <span>Age / Course &amp; Section</span>
            <span className="font-semibold text-slate-950 dark:text-white">
              {result.demographics.age} · {result.demographics.section}
            </span>
          </div>
          <div className="flex justify-between py-2">
            <span>Gender / 3D Model</span>
            <span className="font-semibold text-slate-950 dark:text-white">
              {formatGenderDisplay(result.demographics.gender, result.demographics.genderOther)} (
              <span className="capitalize">{result.character}</span>)
            </span>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <span className="shrink-0">Area Order</span>
            <span className="font-semibold text-slate-950 dark:text-white text-right">
              {result.roomOrder
                .map((id) => CAMPUS_ROOMS.find((r) => r.id === id)?.name ?? id)
                .join(' → ')}
            </span>
          </div>
        </div>

        {/* Per-Area Score & System Feedback */}
        <div className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Area Score &amp; System Feedback
              </p>
              {preAreaFeedbackList.length > 0 && (
                <div className="inline-flex rounded-xl bg-[#F2F4F8] dark:bg-[#162856] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setFeedbackStageTab('post')}
                    className={`rounded-lg px-2 py-0.5 transition-colors whitespace-nowrap ${
                      feedbackStageTab === 'post'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    Post
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedbackStageTab('pre')}
                    className={`rounded-lg px-2 py-0.5 transition-colors whitespace-nowrap ${
                      feedbackStageTab === 'pre'
                        ? 'bg-[#6D28D9] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    Pre
                  </button>
                </div>
              )}
            </div>
            <div className="inline-flex flex-wrap gap-1 rounded-xl bg-[#F2F4F8] dark:bg-[#162856] p-1 text-[11px] font-semibold">
              {activeFeedbackList.map((item) => (
                <button
                  key={item.roomId}
                  type="button"
                  onClick={() => setSelectedArea(item.roomId)}
                  className={`rounded-lg px-2 py-1 transition-colors whitespace-nowrap ${
                    selectedArea === item.roomId
                      ? feedbackStageTab === 'pre' && preAreaFeedbackList.length > 0
                        ? 'bg-[#6D28D9] text-white shadow-xs'
                        : 'bg-emerald-600 text-white shadow-xs'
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
                    ? 'bg-[#111318] dark:bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                All 4
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {visibleAreaFeedback.map((item) => (
              <AreaFeedbackCard key={`${item.stage}-${item.roomId}`} result={item} compact />
            ))}
          </div>
        </div>

        {/* Recorded Responses */}
        <div className="mb-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Recorded Responses
            </p>
            <div className="inline-flex rounded-xl bg-[#F2F4F8] dark:bg-[#162856] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setResponseTab('pre')}
                className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                  responseTab === 'pre'
                    ? 'bg-[#111318] dark:bg-[#6D28D9] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Pre ({preAnsweredCount})
              </button>
              <button
                type="button"
                onClick={() => setResponseTab('post')}
                className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                  responseTab === 'post'
                    ? 'bg-[#111318] dark:bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Post ({result.answers.length})
              </button>
              {surveyResponses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setResponseTab('survey')}
                  className={`rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap ${
                    responseTab === 'survey'
                      ? 'bg-[#111318] dark:bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Survey ({surveyResponses.length})
                </button>
              )}
            </div>
          </div>

          <div className="studio-scroll max-h-44 overflow-y-auto rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] border border-transparent dark:border-[#2A4078] px-3.5 py-1 divide-y divide-slate-200/60 dark:divide-[#2A4078] text-xs">
            {responseTab === 'pre'
              ? result.preAnswers.length > 0
                ? result.preAnswers.map((ans) => (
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
                  ))
                : (
                  <p className="py-3 text-slate-600 dark:text-slate-300 leading-relaxed">
                    Pre-Simulation ({preAnsweredCount} items) was archived in an earlier session. Recorded Pre-Sim Score:{' '}
                    <span className="font-mono-tabular font-bold text-[#6D28D9] dark:text-violet-300">
                      {preScorePercent}%
                    </span>
                    .
                  </p>
                )
              : responseTab === 'post'
              ? result.answers.map((ans) => (
                  <div
                    key={ans.questionId}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <span className="text-slate-700 dark:text-slate-200 truncate">
                      {ans.roomName} · {ans.patientName}
                    </span>
                    <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                      Option {ans.selectedOption}
                    </span>
                  </div>
                ))
              : (
                <>
                  {surveyMean !== null && (
                    <div className="flex items-center justify-between gap-3 py-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span>Survey Mean Rating ({surveyResponses.length} items)</span>
                      <span className="font-mono-tabular text-emerald-700 dark:text-emerald-300">{surveyMean.toFixed(2)} / 5.00</span>
                    </div>
                  )}
                  {surveyResponses.map((ans) => (
                    <div
                      key={ans.questionId}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <span className="text-slate-700 dark:text-slate-200 truncate">
                        #{ans.itemNumber} · {ans.sectionTitle}
                      </span>
                      <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                        {ans.rating}/5 · {ans.ratingLabel}
                      </span>
                    </div>
                  ))}
                </>
              )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-300 mb-4">
          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>
            Data export, editing, SVG report downloads, and raw record copying are restricted to administrators.
          </span>
        </div>

        {(archiveState === 'offline_queued' || archiveState === 'error') && (
          <div className="mb-3 rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/45 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 space-y-2">
            <p className="font-semibold">
              Not yet in the main Researcher Table — this record is queued on this device and sent to the Admin Recovery Queue.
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
                    void Promise.resolve(onRestart()).finally(() => setExiting(false));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 dark:border-amber-500/50 bg-white dark:bg-[#162856] px-3 py-1.5 text-xs font-semibold text-amber-950 dark:text-amber-100 hover:bg-amber-100/70 disabled:opacity-60 transition-colors"
                >
                  <span>{exiting ? 'Preparing recovery queue…' : 'Confirm Start New Session'}</span>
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
              <span>Retry Save to Database</span>
            </button>
          )}
          <button
            type="button"
            disabled={archiveState === 'saving' || exiting}
            onClick={() => {
              if (archiveState === 'saved') {
                setExiting(true);
                void Promise.resolve(onRestart()).finally(() => setExiting(false));
              } else {
                setConfirmUnsavedExit(true);
              }
            }}
            className="tactile-tile flex-1 min-w-[160px] min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-[#6D28D9] border-b-[3px] border-[#4C1D95] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>
              {archiveState === 'saving'
                ? 'Archiving record… Please wait'
                : exiting
                  ? 'Saving to recovery queue…'
                  : 'Start New Session'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
