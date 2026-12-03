import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Check, CheckCircle2, Lightbulb, RotateCcw } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { OptionLetter, PatientQuestion, SimulationStage } from '../types';

interface QuestionnaireOverlayProps {
  stage: SimulationStage;
  question: PatientQuestion | null;
  roomCounter: { roomName: string; current: number; total: number } | null;
  totalAnswered: number;
  totalQuestionnaires: number;
  onSelectOption: (option: OptionLetter, responseTimeMs?: number) => void;
}

const OPTION_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D'];

export const QuestionnaireOverlay: React.FC<QuestionnaireOverlayProps> = ({
  stage,
  question,
  roomCounter,
  totalAnswered,
  totalQuestionnaires,
  onSelectOption,
}) => {
  const [draftSelected, setDraftSelected] = useState<OptionLetter | null>(null);
  const [submitted, setSubmitted] = useState<OptionLetter | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const shownAtRef = useRef<number>(performance.now());
  const decisionTimeMsRef = useRef<number>(0);

  useEffect(() => {
    setDraftSelected(null);
    setSubmitted(null);
    setAdvancing(false);
    shownAtRef.current = performance.now();
    decisionTimeMsRef.current = 0;
  }, [question?.id]);

  const handleChoose = useCallback(
    (letter: OptionLetter) => {
      if (!question || submitted !== null) return;
      soundEngine.playSfx('click');
      setDraftSelected(letter);
    },
    [question, submitted]
  );

  const handleClearSelection = useCallback(() => {
    if (submitted !== null) return;
    soundEngine.playSfx('click');
    setDraftSelected(null);
  }, [submitted]);

  const handleSubmitChoice = useCallback(() => {
    if (!question || draftSelected === null || submitted !== null || advancing) return;
    const elapsedMs = Math.max(0, Math.round(performance.now() - shownAtRef.current));
    decisionTimeMsRef.current = elapsedMs;
    soundEngine.playSfx('click');
    if (stage === 'post') {
      setAdvancing(true);
      onSelectOption(draftSelected, elapsedMs);
      return;
    }
    setSubmitted(draftSelected);
  }, [advancing, draftSelected, onSelectOption, question, stage, submitted]);

  const handleContinue = useCallback(() => {
    if (!question || submitted === null || advancing) return;
    setAdvancing(true);
    onSelectOption(submitted, decisionTimeMsRef.current);
  }, [advancing, onSelectOption, question, submitted]);

  useEffect(() => {
    if (!question) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (submitted === null) {
        const key = e.key.toUpperCase();
        if (key === 'A' || key === '1') handleChoose('A');
        else if (key === 'B' || key === '2') handleChoose('B');
        else if (key === 'C' || key === '3') handleChoose('C');
        else if (key === 'D' || key === '4') handleChoose('D');
        else if (e.key === 'Enter' && draftSelected !== null) {
          e.preventDefault();
          handleSubmitChoice();
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleContinue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draftSelected, handleChoose, handleContinue, handleSubmitChoice, question, submitted]);

  if (!question || !roomCounter) {
    return (
      <div className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-20">
        <div className="hud-obsidian rounded-2xl px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white whitespace-nowrap animate-deck-reveal">
          Next client approaching the desk…
        </div>
      </div>
    );
  }

  const isLastOverall = totalAnswered + 1 >= totalQuestionnaires;
  const isLastInArea = roomCounter.current >= roomCounter.total;
  const continueLabel = isLastOverall
    ? `Finish ${stage === 'pre' ? 'Pre-Simulation' : 'Post-Simulation'}`
    : isLastInArea
      ? `Complete ${roomCounter.roomName}`
      : 'Next Client';

  const completedRatio =
    totalQuestionnaires > 0
      ? Math.min(1, (totalAnswered + (submitted !== null ? 1 : 0)) / totalQuestionnaires)
      : 0;
  const isPre = stage === 'pre';
  const currentStr = String(roomCounter.current).padStart(2, '0');
  const totalStr = String(roomCounter.total).padStart(2, '0');

  return (
    <div className="pointer-events-none fixed bottom-3 sm:bottom-4 lg:bottom-6 left-1/2 -translate-x-1/2 z-20 w-[min(780px,calc(100vw-1.5rem))]">
      <div
        key={question.id}
        className="pointer-events-auto studio-sheet studio-scroll animate-deck-reveal max-h-[72dvh] lg:max-h-[78dvh] overflow-y-auto rounded-[24px] p-4 sm:p-5 lg:p-6 text-slate-900 dark:text-slate-100"
      >
        {/* Slim Session Progress Rail */}
        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#1A2D5C] overflow-hidden mb-3.5">
          <div
            style={{ transform: `scaleX(${completedRatio})` }}
            className={`h-full w-full origin-left transition-transform duration-300 ${
              isPre ? 'bg-[#6D28D9] dark:bg-violet-500' : 'bg-emerald-600 dark:bg-emerald-500'
            }`}
          />
        </div>

        {/* Clean Unboxed Top Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
          <div className="flex flex-wrap items-center gap-1.5 font-semibold min-w-0">
            <span className={isPre ? 'text-[#6D28D9] dark:text-violet-300' : 'text-emerald-700 dark:text-emerald-300'}>
              {isPre ? 'Pre-Simulation' : 'Post-Simulation'}
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-500">
              ·
            </span>
            <span className="text-slate-700 dark:text-slate-200">{roomCounter.roomName}</span>
          </div>
          <div className="font-mono-tabular font-semibold text-slate-500 dark:text-slate-300 shrink-0">
            {roomCounter.roomName} · Question {currentStr}/{totalStr} · Total {totalAnswered}/
            {totalQuestionnaires}
          </div>
        </div>

        {submitted === null ? (
          <>
            {/* Client Heading + Role */}
            <div className="mb-3.5">
              <h3 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-white leading-snug">
                {question.patientName}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-300 font-medium mt-0.5">
                Client: {question.patientRole}
              </p>
            </div>

            {/* Scenario Surface Box */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-[#2A4078] bg-[#F4F6FB] dark:bg-[#162856] px-4 py-3.5 mb-4">
              <p
                className={`text-[11px] font-bold tracking-wide mb-1.5 ${
                  isPre ? 'text-[#6D28D9] dark:text-violet-300' : 'text-emerald-700 dark:text-emerald-300'
                }`}
              >
                Scenario
              </p>
              <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                {question.prompt}
              </p>
            </div>

            {/* Single-Column Stacked Response Options */}
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide mb-2.5">
              Choose your response
            </p>

            <div className="flex flex-col gap-2.5">
              {OPTION_LETTERS.map((letter) => {
                const isPicked = draftSelected === letter;
                return (
                  <button
                    key={letter}
                    type="button"
                    aria-pressed={isPicked}
                    onClick={() => handleChoose(letter)}
                    className={`tactile-tile group w-full flex items-center gap-3.5 text-left rounded-2xl border border-b-[2.5px] px-3.5 py-3 min-h-[48px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                      isPicked
                        ? isPre
                          ? 'bg-violet-50 border-[#6D28D9] border-b-[#4C1D95] text-slate-950 ring-2 ring-[#6D28D9]/20 dark:bg-[#212B63] dark:border-violet-400 dark:border-b-violet-600 dark:text-white dark:ring-violet-400/25 focus-visible:ring-[#6D28D9]'
                          : 'bg-emerald-50 border-emerald-600 border-b-emerald-800 text-slate-950 ring-2 ring-emerald-600/20 dark:bg-[#14374E] dark:border-emerald-400 dark:border-b-emerald-600 dark:text-white dark:ring-emerald-400/25 focus-visible:ring-emerald-600'
                        : isPre
                          ? 'border-slate-200 border-b-slate-300 bg-[#F7F8FC] text-slate-800 hover:bg-violet-50/70 hover:border-violet-400 hover:border-b-violet-500 dark:border-[#2A4078] dark:border-b-[#1E2F5A] dark:bg-[#162856] dark:text-slate-100 dark:hover:bg-[#1C3268] dark:hover:border-violet-400/70 focus-visible:ring-[#6D28D9]'
                          : 'border-slate-200 border-b-slate-300 bg-[#F7F8FC] text-slate-800 hover:bg-emerald-50/70 hover:border-emerald-400 hover:border-b-emerald-600 dark:border-[#2A4078] dark:border-b-[#1E2F5A] dark:bg-[#162856] dark:text-slate-100 dark:hover:bg-[#1C3268] dark:hover:border-emerald-400/70 focus-visible:ring-emerald-600'
                    }`}
                  >
                    <span
                      className={`font-mono-tabular inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-bold shrink-0 border shadow-2xs transition-colors ${
                        isPicked
                          ? isPre
                            ? 'bg-[#6D28D9] border-[#6D28D9] text-white dark:bg-violet-500 dark:border-violet-400'
                            : 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-400'
                          : isPre
                            ? 'bg-white border-slate-200 text-slate-700 group-hover:border-violet-400 group-hover:text-[#6D28D9] dark:bg-[#253B73] dark:border-[#365196] dark:text-slate-100 dark:group-hover:border-violet-400 dark:group-hover:text-violet-200'
                            : 'bg-white border-slate-200 text-slate-700 group-hover:border-emerald-400 group-hover:text-emerald-700 dark:bg-[#253B73] dark:border-[#365196] dark:text-slate-100 dark:group-hover:border-emerald-400 dark:group-hover:text-emerald-200'
                      }`}
                    >
                      {isPicked ? <Check className="w-3.5 h-3.5" /> : letter}
                    </span>
                    <span
                      className={`text-xs sm:text-sm leading-snug ${
                        isPicked
                          ? 'font-semibold text-slate-950 dark:text-white'
                          : 'font-medium text-slate-800 dark:text-slate-100 group-hover:text-slate-950 dark:group-hover:text-white'
                      }`}
                    >
                      {question.options[letter]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Footer Action Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mt-4 pt-3 border-t border-slate-100 dark:border-[#2A4078]">
              <p className="text-[11px] text-slate-500 dark:text-slate-300 leading-snug">
                {draftSelected
                  ? isPre
                    ? `Option ${draftSelected} selected. You can still switch or press Submit Answer to confirm.`
                    : `Option ${draftSelected} selected. Press ${continueLabel} to record and continue.`
                  : 'Select one response to continue.'}
              </p>
              <div className="flex items-center justify-end gap-2 shrink-0">
                {draftSelected !== null && (
                  <button
                    type="button"
                    disabled={advancing}
                    onClick={handleClearSelection}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E346E] hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Clear selection</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={draftSelected === null || advancing}
                  onClick={handleSubmitChoice}
                  className={`tactile-tile shrink-0 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-2xl border-b-[3px] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                    isPre
                      ? 'bg-[#6D28D9] border-[#4C1D95] hover:bg-[#5B21B6] focus-visible:ring-[#6D28D9]'
                      : 'bg-emerald-600 border-emerald-800 hover:bg-emerald-700 focus-visible:ring-emerald-600'
                  }`}
                >
                  <span>{isPre ? 'Submit Answer' : continueLabel}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="animate-deck-reveal space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-[#2A4078]">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-white">
                <BookOpen
                  className={`w-4 h-4 shrink-0 ${
                    isPre ? 'text-[#6D28D9] dark:text-violet-300' : 'text-emerald-600 dark:text-emerald-300'
                  }`}
                />
                <span>{question.feedback.title}</span>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                  isPre ? 'text-[#6D28D9] dark:text-violet-300' : 'text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Submitted Option {submitted}</span>
              </span>
            </div>

            <div className="rounded-xl bg-[#F6F7FB] dark:bg-[#162856] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              <span className="font-semibold text-slate-950 dark:text-white">
                Your Response ({submitted}):{' '}
              </span>
              <span>{question.options[submitted]}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-violet-50/50 dark:bg-[#1A2D60] border border-transparent dark:border-[#2A4078] px-3.5 py-3 text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 leading-relaxed">
              <div>
                <p className="text-[11px] font-bold text-[#6D28D9] dark:text-violet-300 mb-0.5">
                  Scenario Focus
                </p>
                <p className="text-slate-700 dark:text-slate-200">{question.feedback.scenarioFocus}</p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-[#6D28D9] dark:text-violet-300 mb-0.5">
                  Learning Feedback
                </p>
                <p className="text-slate-700 dark:text-slate-200">{question.feedback.learningFeedback}</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/45 border border-transparent dark:border-amber-500/30 px-3.5 py-2.5 text-xs sm:text-[13px] text-amber-950 dark:text-amber-100 leading-relaxed">
              <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Key Lesson: </span>
                <span>{question.feedback.keyLesson}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              <p className="text-[11px] text-slate-500 dark:text-slate-300 leading-snug">
                Role reminder: Escalate serious safety concerns promptly to the supervising qualified guidance counselor.
              </p>
              <button
                type="button"
                disabled={advancing}
                onClick={handleContinue}
                className={`tactile-tile shrink-0 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-2xl border-b-[3px] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                  isPre
                    ? 'bg-[#6D28D9] border-[#4C1D95] hover:bg-[#5B21B6] focus-visible:ring-[#6D28D9]'
                    : 'bg-emerald-600 border-emerald-800 hover:bg-emerald-700 focus-visible:ring-emerald-600'
                }`}
              >
                <span>{continueLabel}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
