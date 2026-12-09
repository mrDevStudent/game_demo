import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ClipboardCheck } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import {
  LIKERT_LABELS,
  LIKERT_SCALE_OPTIONS,
  PART4_SECTIONS,
  PART4_SURVEY_QUESTIONS,
  TOTAL_PART4_QUESTIONS,
} from '../data/part4Survey';
import { LikertScore, Part4SectionId, Part4SurveyAnswer } from '../types';

interface Part4SurveyOverlayProps {
  participantName: string;
  participantCode: string;
  initialRatings?: Record<string, LikertScore>;
  initialSectionIndex?: number;
  initialElapsedMs?: number;
  onDraftChange?: (
    ratings: Record<string, LikertScore>,
    sectionIndex: number,
    elapsedMs: number
  ) => void;
  onComplete: (responses: Part4SurveyAnswer[], durationMs: number) => void;
}

export const Part4SurveyOverlay: React.FC<Part4SurveyOverlayProps> = ({
  participantName,
  participantCode,
  initialRatings,
  initialSectionIndex = 0,
  initialElapsedMs = 0,
  onDraftChange,
  onComplete,
}) => {
  const [activeSectionIndex, setActiveSectionIndex] = useState(
    Math.min(PART4_SECTIONS.length - 1, Math.max(0, initialSectionIndex))
  );
  const [ratings, setRatings] = useState<Record<string, LikertScore>>(
    () => initialRatings ?? {}
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const startedAtRef = useRef<number>(performance.now() - Math.max(0, initialElapsedMs));
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const activeSection = PART4_SECTIONS[activeSectionIndex];

  const sectionQuestions = useMemo(
    () => PART4_SURVEY_QUESTIONS.filter((q) => q.sectionId === activeSection.id),
    [activeSection.id]
  );

  const answeredCount = Object.keys(ratings).length;
  const progressRatio = TOTAL_PART4_QUESTIONS > 0 ? answeredCount / TOTAL_PART4_QUESTIONS : 0;

  const sectionCompletion = useMemo(() => {
    const map: Record<Part4SectionId, { done: number; total: number }> = {
      CE: { done: 0, total: 0 },
      RO: { done: 0, total: 0 },
      AC: { done: 0, total: 0 },
      AE: { done: 0, total: 0 },
    };
    PART4_SURVEY_QUESTIONS.forEach((q) => {
      map[q.sectionId].total += 1;
      if (ratings[q.id] !== undefined) {
        map[q.sectionId].done += 1;
      }
    });
    return map;
  }, [ratings]);

  const scrollToTop = () => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const emitDraft = (nextRatings: Record<string, LikertScore>, nextSection: number) => {
    const elapsedMs = Math.max(0, Math.round(performance.now() - startedAtRef.current));
    onDraftChange?.(nextRatings, nextSection, elapsedMs);
  };

  const handleRate = (questionId: string, value: LikertScore) => {
    soundEngine.playSfx('click');
    const nextRatings = { ...ratings, [questionId]: value };
    setRatings(nextRatings);
    emitDraft(nextRatings, activeSectionIndex);
    if (validationError) setValidationError(null);
  };

  const handleSwitchSection = (index: number) => {
    soundEngine.playSfx('click');
    setActiveSectionIndex(index);
    emitDraft(ratings, index);
    setValidationError(null);
    scrollToTop();
  };

  const handleNextSection = () => {
    const missingInSection = sectionQuestions.filter((q) => ratings[q.id] === undefined);
    if (missingInSection.length > 0) {
      setValidationError(
        `Please answer all statements in ${activeSection.fullTitle} before continuing (missing item${
          missingInSection.length > 1 ? 's' : ''
        }: ${missingInSection.map((q) => q.itemNumber).join(', ')}).`
      );
      return;
    }
    soundEngine.playSfx('click');
    setValidationError(null);
    const nextIdx = Math.min(PART4_SECTIONS.length - 1, activeSectionIndex + 1);
    setActiveSectionIndex(nextIdx);
    emitDraft(ratings, nextIdx);
    scrollToTop();
  };

  const handleSubmitSurvey = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const missing = PART4_SURVEY_QUESTIONS.filter((q) => ratings[q.id] === undefined);
    if (missing.length > 0) {
      const firstMissing = missing[0];
      const firstSectionIdx = PART4_SECTIONS.findIndex((s) => s.id === firstMissing.sectionId);
      if (firstSectionIdx >= 0 && firstSectionIdx !== activeSectionIndex) {
        setActiveSectionIndex(firstSectionIdx);
        emitDraft(ratings, firstSectionIdx);
        scrollToTop();
      }
      setValidationError(
        `Please ensure all 20 statements are answered before submitting (remaining: item${
          missing.length > 1 ? 's' : ''
        } ${missing.map((q) => q.itemNumber).join(', ')}).`
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    soundEngine.playSfx('click');
    const durationMs = Math.max(0, Math.round(performance.now() - startedAtRef.current));
    const responses: Part4SurveyAnswer[] = PART4_SURVEY_QUESTIONS.map((q) => {
      const rating = ratings[q.id];
      return {
        questionId: q.id,
        itemNumber: q.itemNumber,
        sectionId: q.sectionId,
        sectionTitle: q.sectionTitle,
        rating,
        ratingLabel: LIKERT_LABELS[rating],
      };
    });

    onComplete(responses, durationMs);
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center px-3 pb-3 pt-16 sm:p-5 pointer-events-none">
      <div
        ref={scrollContainerRef}
        className="pointer-events-auto studio-sheet studio-scroll animate-deck-reveal w-full max-w-3xl max-h-[calc(100dvh-4.75rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto rounded-[24px] p-5 sm:p-6 lg:p-7 text-slate-900 dark:text-slate-100"
      >
        {/* Slim Progress Rail */}
        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#1A2D5C] overflow-hidden mb-4">
          <div
            style={{ transform: `scaleX(${progressRatio})` }}
            className="h-full w-full origin-left bg-emerald-600 dark:bg-emerald-500 transition-transform duration-300"
          />
        </div>

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-300 font-medium">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Survey Questionnaire</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-700 dark:text-slate-200 font-semibold truncate">{participantName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-[#6D28D9] dark:text-violet-300 font-semibold">
                {participantCode}
              </span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
              Post-Simulation Learning Experience Survey
            </h2>
          </div>

          <div className="text-right shrink-0">
            <span className="block text-[11px] text-slate-500 dark:text-slate-300">Answered</span>
            <span className="font-mono-tabular text-lg font-bold text-emerald-700 dark:text-emerald-300">
              {answeredCount}/{TOTAL_PART4_QUESTIONS}
            </span>
          </div>
        </div>

        {/* Directions & Scale Key */}
        <div className="rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] border border-transparent dark:border-[#2A4078] p-3.5 sm:p-4 mb-4 space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>
            <strong className="text-slate-900 dark:text-white">Direction:</strong> Please read each statement carefully and select the response that best represents your level of agreement based on your experience using the Digital Guidance Counseling Simulation. There are no right or wrong answers. Answer each item honestly by selecting only one option for each statement.
          </p>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 pt-1.5 border-t border-slate-200/70 dark:border-[#2A4078] text-[11.5px] font-medium text-slate-700 dark:text-slate-200">
            {LIKERT_SCALE_OPTIONS.map((opt) => (
              <span key={opt.value} className="whitespace-nowrap">
                <strong className="font-mono-tabular text-slate-950 dark:text-white">{opt.value}</strong> – {opt.label}
              </span>
            ))}
          </div>
        </div>

        {/* Section Stepper Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-2xl bg-[#F2F4F8] dark:bg-[#162856] mb-5">
          {PART4_SECTIONS.map((sec, idx) => {
            const isActive = idx === activeSectionIndex;
            const stats = sectionCompletion[sec.id];
            const isDone = stats.done === stats.total && stats.total > 0;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => handleSwitchSection(idx)}
                className={`flex items-center justify-between gap-1.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                  isActive
                    ? 'bg-[#111318] dark:bg-emerald-600 text-white shadow-xs'
                    : isDone
                      ? 'bg-emerald-50/90 dark:bg-[#14374E] text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-[#1B4965]'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-[#223972]'
                }`}
              >
                <span className="truncate">
                  {sec.letter}. {sec.id}
                </span>
                <span
                  className={`font-mono-tabular text-[11px] shrink-0 ${
                    isActive
                      ? 'text-emerald-300 dark:text-emerald-100'
                      : isDone
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-400 dark:text-slate-400'
                  }`}
                >
                  {stats.done}/{stats.total}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Section Statements */}
        <form onSubmit={handleSubmitSurvey} className="space-y-4" noValidate>
          <div className="pb-2 border-b border-slate-100 dark:border-[#2A4078]">
            <h3 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white">
              {activeSection.fullTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-300 mt-0.5">{activeSection.description}</p>
          </div>

          <div className="space-y-3">
            {sectionQuestions.map((item) => {
              const selectedRating = ratings[item.id];
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${
                    selectedRating !== undefined
                      ? 'border-emerald-200 bg-emerald-50/35 dark:border-emerald-500/45 dark:bg-[#14374E]'
                      : 'border-slate-200/80 bg-[#FAFBFD] dark:border-[#2A4078] dark:bg-[#162856]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white leading-snug">
                      <span className="font-mono-tabular font-bold text-slate-500 dark:text-slate-300 mr-1.5">
                        {item.itemNumber}.
                      </span>
                      {item.statement}
                    </p>
                    {selectedRating !== undefined && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        <span className="font-mono-tabular">{selectedRating}/5</span>
                      </span>
                    )}
                  </div>

                  <div
                    role="radiogroup"
                    aria-label={`Statement ${item.itemNumber}: ${item.statement}`}
                    className="grid grid-cols-5 gap-1.5"
                  >
                    {LIKERT_SCALE_OPTIONS.map((opt) => {
                      const active = selectedRating === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleRate(item.id, opt.value)}
                          className={`tactile-tile min-h-[46px] flex flex-col items-center justify-center rounded-xl border border-b-[2.5px] px-1.5 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                            active
                              ? 'bg-emerald-600 border-emerald-700 border-b-emerald-900 text-white shadow-xs'
                              : 'bg-white border-slate-200 border-b-slate-300 text-slate-700 hover:bg-emerald-50/70 hover:border-emerald-400 hover:text-slate-950 dark:bg-[#253B73] dark:border-[#365196] dark:border-b-[#1A2D5C] dark:text-slate-100 dark:hover:bg-[#2E488C] dark:hover:border-emerald-400'
                          }`}
                        >
                          <span className="font-mono-tabular text-sm font-bold leading-none">
                            {opt.value}
                          </span>
                          <span
                            className={`text-[10px] leading-tight mt-1 line-clamp-2 ${
                              active ? 'text-emerald-50 font-semibold' : 'text-slate-500 dark:text-slate-300 font-medium'
                            }`}
                          >
                            {opt.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {validationError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-transparent dark:border-rose-500/30 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200"
            >
              {validationError}
            </div>
          )}

          {/* Footer Navigation / Submit */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-[#2A4078]">
            <p className="text-[11px] text-slate-500 dark:text-slate-300 leading-snug">
              Please ensure that all 20 statements are answered before submitting your responses.
            </p>

            <div className="flex items-center justify-end gap-2 shrink-0">
              {activeSectionIndex > 0 && (
                <button
                  type="button"
                  onClick={() => handleSwitchSection(activeSectionIndex - 1)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#223972] whitespace-nowrap"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Previous</span>
                </button>
              )}

              {activeSectionIndex < PART4_SECTIONS.length - 1 ? (
                <button
                  type="button"
                  onClick={handleNextSection}
                  className="tactile-tile min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#111318] dark:bg-[#253B73] border-b-[3px] border-black dark:border-[#162856] px-5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#1E222D] dark:hover:bg-[#314D94] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] focus-visible:ring-offset-2"
                >
                  <span>Next Section</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="tactile-tile min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 border-b-[3px] border-emerald-800 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
                >
                  <span>{submitting ? 'Submitting Survey…' : 'Submit Survey & Finish'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
