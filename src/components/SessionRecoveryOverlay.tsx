import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CloudUpload,
  RefreshCw,
  UserCheck,
  UserPlus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { formatGenderDisplay } from '../types';
import {
  countRecoveryProgress,
  SessionRecoverySnapshot,
} from '../services/offlineSafetyNet';

interface SessionRecoveryOverlayProps {
  mode: 'startup_recovery' | 'connection_interrupted';
  isOnline: boolean;
  snapshot: SessionRecoverySnapshot;
  pendingSyncCount: number;
  syncingQueue?: boolean;
  lastSyncError?: string | null;
  onSyncNow?: () => void;
  onContinue: () => void;
  onStartNew: () => void;
}

function formatSavedAge(savedAtMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - savedAtMs) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(savedAtMs).toLocaleDateString();
}

export const SessionRecoveryOverlay: React.FC<SessionRecoveryOverlayProps> = ({
  mode,
  isOnline,
  snapshot,
  pendingSyncCount,
  syncingQueue = false,
  lastSyncError = null,
  onSyncNow,
  onContinue,
  onStartNew,
}) => {
  const progress = countRecoveryProgress(snapshot);
  const participantName =
    snapshot.demographics?.name ||
    snapshot.activeAccount?.demographics.name ||
    'Current Participant';
  const section =
    snapshot.demographics?.section ||
    snapshot.activeAccount?.demographics.section ||
    'Unspecified';
  const genderText = snapshot.demographics
    ? formatGenderDisplay(snapshot.demographics.gender, snapshot.demographics.genderOther)
    : snapshot.activeAccount
      ? formatGenderDisplay(
          snapshot.activeAccount.demographics.gender,
          snapshot.activeAccount.demographics.genderOther
        )
      : '';
  const isPostStage =
    snapshot.phase === 'post_briefing' ||
    snapshot.phase === 'post_playing' ||
    snapshot.phase === 'part4_survey' ||
    snapshot.phase === 'complete';

  const ratio = progress.total > 0 ? Math.min(1, progress.answered / progress.total) : 0;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs px-3 pb-3 pt-16 sm:p-5">
      <div className="studio-sheet studio-scroll animate-deck-reveal w-full max-w-md max-h-[calc(100dvh-4.75rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] p-5 sm:p-6 text-slate-900 dark:text-slate-100">
        {/* Status Header */}
        <div className="flex items-center justify-between gap-2 text-xs mb-3">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              isOnline
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {isOnline ? (
              <Wifi className="w-4 h-4 shrink-0" />
            ) : (
              <WifiOff className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isOnline ? 'Connection Active · Safety Net' : 'Internet Offline · Progress Saved'}
            </span>
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {formatSavedAge(snapshot.savedAtMs)}
          </span>
        </div>

        <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white mb-1.5">
          {mode === 'connection_interrupted' && !isOnline
            ? 'Internet Connection Interrupted'
            : 'Saved Participant Progress Found'}
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
          {mode === 'connection_interrupted' && !isOnline
            ? 'Your progress has NOT been reset. You can keep answering offline—completed records stay safely stored on this device until internet returns.'
            : 'Your previous session was safely preserved on this device. Would you like to continue where you left off or start a new participant?'}
        </p>

        {/* Preserved Participant Summary Card */}
        <div className="rounded-2xl bg-[#F4F6FB] dark:bg-[#162856] border border-slate-200/80 dark:border-[#2A4078] p-4 mb-4 space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                <UserCheck
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isPostStage
                      ? 'text-emerald-600 dark:text-emerald-300'
                      : 'text-[#6D28D9] dark:text-violet-300'
                  }`}
                />
                <span>Preserved Participant</span>
              </span>
              <p className="font-display text-base font-bold text-slate-950 dark:text-white truncate mt-0.5">
                {participantName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-300 truncate">
                {section}
                {genderText ? ` · ${genderText}` : ''}
                {snapshot.activeAccount?.participant
                  ? ` · Code ${snapshot.activeAccount.participant}`
                  : ''}
              </p>
            </div>
            <span
              className={`text-xs font-semibold shrink-0 ${
                isPostStage
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-[#6D28D9] dark:text-violet-300'
              }`}
            >
              {progress.stageLabel}
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold mb-1.5">
              <span className="text-slate-500 dark:text-slate-300">Saved Progress</span>
              <span className="font-mono-tabular text-slate-900 dark:text-white">
                {progress.answered} / {progress.total} items
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-[#0D1B3E] overflow-hidden">
              <div
                style={{ transform: `scaleX(${ratio})` }}
                className={`h-full w-full origin-left rounded-full transition-transform duration-300 ${
                  isPostStage
                    ? 'bg-emerald-600 dark:bg-emerald-500'
                    : 'bg-[#6D28D9] dark:bg-violet-500'
                }`}
              />
            </div>
          </div>

          {pendingSyncCount > 0 && (
            <div className="pt-1 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                <div className="flex items-center gap-1.5 min-w-0">
                  {isOnline ? (
                    <CloudUpload className="w-3.5 h-3.5 text-[#6D28D9] dark:text-violet-300 animate-pulse shrink-0" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {pendingSyncCount} completed submission{pendingSyncCount > 1 ? 's' : ''} queued on
                    this device for automatic cloud sync.
                  </span>
                </div>
                {isOnline && onSyncNow && (
                  <button
                    type="button"
                    disabled={syncingQueue}
                    onClick={onSyncNow}
                    className="inline-flex items-center gap-1 font-semibold underline hover:text-amber-950 dark:hover:text-white disabled:opacity-60 shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingQueue ? 'animate-spin' : ''}`} />
                    <span>{syncingQueue ? 'Syncing…' : 'Sync Now'}</span>
                  </button>
                )}
              </div>
              {lastSyncError && (
                <p className="text-[11px] text-rose-700 dark:text-rose-300 break-words">
                  Sync issue: {lastSyncError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Continue or New Participant Actions */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onContinue}
            className={`tactile-tile w-full min-h-[46px] flex items-center justify-center gap-2 rounded-2xl border-b-[3px] px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              isPostStage
                ? 'bg-emerald-600 border-emerald-800 hover:bg-emerald-700 focus-visible:ring-emerald-600'
                : 'bg-[#6D28D9] border-[#4C1D95] hover:bg-[#5B21B6] focus-visible:ring-[#6D28D9]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Continue as {participantName}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onStartNew}
            className="tactile-tile w-full min-h-[44px] flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E346E] hover:text-slate-950 dark:hover:text-white whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>Start New Participant</span>
          </button>
        </div>
      </div>
    </div>
  );
};
