import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  TrendingUp,
} from 'lucide-react';
import { AreaScoreResult } from '../data/areaFeedback';

interface AreaFeedbackCardProps {
  result: AreaScoreResult;
  compact?: boolean;
}

interface RatingStyle {
  barFillClass: string;
  ratingTextClass: string;
  ratingBgClass: string;
  Icon: React.FC<{ className?: string }>;
}

function getRatingStyle(score: number, stage: 'pre' | 'post'): RatingStyle {
  if (score >= 5) {
    return {
      barFillClass: 'bg-emerald-600 dark:bg-emerald-400',
      ratingTextClass: 'text-emerald-700 dark:text-emerald-300',
      ratingBgClass: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-500/30',
      Icon: Award,
    };
  }
  if (score === 4) {
    return {
      barFillClass:
        stage === 'pre'
          ? 'bg-[#6D28D9] dark:bg-violet-400'
          : 'bg-emerald-600 dark:bg-emerald-400',
      ratingTextClass:
        stage === 'pre'
          ? 'text-[#6D28D9] dark:text-violet-300'
          : 'text-emerald-700 dark:text-emerald-300',
      ratingBgClass:
        stage === 'pre'
          ? 'bg-violet-50 dark:bg-[#1E2B62] border-violet-200/80 dark:border-violet-400/30'
          : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-500/30',
      Icon: CheckCircle2,
    };
  }
  if (score === 3) {
    return {
      barFillClass:
        stage === 'pre'
          ? 'bg-[#6D28D9] dark:bg-violet-400'
          : 'bg-sky-600 dark:bg-sky-400',
      ratingTextClass:
        stage === 'pre'
          ? 'text-[#6D28D9] dark:text-violet-300'
          : 'text-sky-700 dark:text-sky-300',
      ratingBgClass:
        stage === 'pre'
          ? 'bg-violet-50 dark:bg-[#1E2B62] border-violet-200/80 dark:border-violet-400/30'
          : 'bg-sky-50 dark:bg-sky-950/40 border-sky-200/80 dark:border-sky-500/30',
      Icon: TrendingUp,
    };
  }
  if (score === 2) {
    return {
      barFillClass: 'bg-amber-500 dark:bg-amber-400',
      ratingTextClass: 'text-amber-700 dark:text-amber-300',
      ratingBgClass: 'bg-amber-50 dark:bg-amber-950/45 border-amber-200/80 dark:border-amber-500/30',
      Icon: Compass,
    };
  }
  return {
    barFillClass: 'bg-rose-600 dark:bg-rose-400',
    ratingTextClass: 'text-rose-700 dark:text-rose-300',
    ratingBgClass: 'bg-rose-50 dark:bg-rose-950/45 border-rose-200/80 dark:border-rose-500/30',
    Icon: AlertCircle,
  };
}

export const AreaFeedbackCard: React.FC<AreaFeedbackCardProps> = ({ result, compact = false }) => {
  const isPre = result.stage === 'pre';
  const stageHeading = isPre ? 'ETHOS PRE-TEST RESULT' : 'ETHOS POST-TEST RESULT';
  const assessmentNote = isPre
    ? 'Assessment: Before ETHOS simulation'
    : 'Assessment: After ETHOS simulation';
  const { barFillClass, ratingTextClass, ratingBgClass, Icon } = getRatingStyle(
    result.score,
    result.stage
  );

  return (
    <div
      className={`rounded-2xl bg-white dark:bg-[#0D1B3E] border border-slate-200/90 dark:border-[#2A4078] shadow-xs text-slate-900 dark:text-slate-100 ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      }`}
    >
      {/* Top Header Row */}
      <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-[#2A4078]">
        <div className="min-w-0">
          <p
            className={`text-[11px] font-bold tracking-[0.14em] ${
              isPre
                ? 'text-[#6D28D9] dark:text-violet-300'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {stageHeading}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-300 mt-0.5 truncate">
            {result.areaFullTitle}
          </p>
        </div>
        <div className="text-right shrink-0">
          <span className="font-display text-sm font-bold text-slate-950 dark:text-white">
            {result.areaLabel}
          </span>
        </div>
      </div>

      {/* Score & Progress Block */}
      <div className={compact ? 'py-3.5' : 'py-4'}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-tabular text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white">
              {result.percent}%
            </span>
            <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-300 font-mono-tabular">
              {result.score} out of {result.total} correct answers
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${ratingBgClass} ${ratingTextClass}`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{result.ratingLabel}</span>
          </div>
        </div>

        {/* Score Bar */}
        <div
          className="h-2.5 w-full rounded-full bg-[#EEF1F7] dark:bg-[#162856] overflow-hidden"
          role="progressbar"
          aria-valuenow={result.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${result.areaLabel} score ${result.percent}%`}
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${barFillClass}`}
            style={{ width: `${Math.max(4, result.percent)}%` }}
          />
        </div>
      </div>

      {/* System Feedback Section */}
      <div className="rounded-xl bg-[#F6F7FB] dark:bg-[#162856] border border-slate-200/70 dark:border-[#2A4078] p-3.5 sm:p-4">
        <h4 className="font-display text-xs sm:text-sm font-bold text-slate-950 dark:text-white mb-1">
          System Feedback
        </h4>
        <p className="text-[11.5px] text-slate-500 dark:text-slate-300 mb-2 leading-snug">
          Focus: {result.focus}
        </p>
        <p className="text-xs sm:text-[13.5px] leading-relaxed text-slate-800 dark:text-slate-100">
          {result.feedbackMessage}
        </p>
      </div>

      {/* Assessment Timing Footer */}
      <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>{assessmentNote}</span>
        <span className="font-mono-tabular font-semibold text-slate-600 dark:text-slate-300">
          {result.score}/{result.total} Correct
        </span>
      </div>
    </div>
  );
};

interface AreaFeedbackModalProps {
  result: AreaScoreResult;
  completedAreasCount: number;
  isFinalArea: boolean;
  onContinue: () => void;
}

export const AreaFeedbackModal: React.FC<AreaFeedbackModalProps> = ({
  result,
  completedAreasCount,
  isFinalArea,
  onContinue,
}) => {
  const isPre = result.stage === 'pre';
  const buttonLabel = isFinalArea
    ? isPre
      ? 'View Pre-Simulation Summary'
      : 'Continue to Part IV Survey'
    : 'Continue to Next Area';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] px-3 pb-3 pt-16 sm:p-5">
      <div className="studio-sheet studio-scroll animate-deck-reveal w-full max-w-xl max-h-[calc(100dvh-4.75rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] p-5 sm:p-6 text-slate-900 dark:text-slate-100">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-300">
              {isPre ? 'Pre-Simulation Progress' : 'Post-Simulation Progress'} ·{' '}
              <span className="font-mono-tabular">{completedAreasCount} of 4 areas completed</span>
            </p>
            <h3 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-white mt-0.5">
              {result.areaLabel} Feedback &amp; Score
            </h3>
          </div>
        </div>

        <AreaFeedbackCard result={result} />

        <button
          type="button"
          onClick={onContinue}
          className={`tactile-tile mt-4 w-full min-h-[46px] flex items-center justify-center gap-2 rounded-2xl border-b-[3px] px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            isPre
              ? 'bg-[#6D28D9] border-[#4C1D95] hover:bg-[#5B21B6] focus-visible:ring-[#6D28D9]'
              : 'bg-emerald-600 border-emerald-800 hover:bg-emerald-700 focus-visible:ring-emerald-600'
          }`}
        >
          <span>{buttonLabel}</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      </div>
    </div>
  );
};
