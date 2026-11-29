import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Lightbulb } from 'lucide-react';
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
  const [selected, setSelected] = useState<OptionLetter | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const shownAtRef = useRef<number>(performance.now());
  const decisionTimeMsRef = useRef<number>(0);

  useEffect(() => {
    setSelected(null);
    setAdvancing(false);
    shownAtRef.current = performance.now();
    decisionTimeMsRef.current = 0;
  }, [question?.id]);

  const handleChoose = useCallback(
    (letter: OptionLetter) => {
      if (!question || selected !== null) return;
      decisionTimeMsRef.current = Math.max(0, Math.round(performance.now() - shownAtRef.current));
      soundEngine.playSfx('click');
      setSelected(letter);
    },
    [question, selected]
  );

  const handleContinue = useCallback(() => {
    if (!question || selected === null || advancing) return;
    setAdvancing(true);
    onSelectOption(selected, decisionTimeMsRef.current);
  }, [advancing, onSelectOption, question, selected]);

  useEffect(() => {
    if (!question) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (selected === null) {
        const key = e.key.toUpperCase();
        if (key === 'A' || key === '1') handleChoose('A');
        else if (key === 'B' || key === '2') handleChoose('B');
        else if (key === 'C' || key === '3') handleChoose('C');
        else if (key === 'D' || key === '4') handleChoose('D');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleContinue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleChoose, handleContinue, question, selected]);

  if (!question || !roomCounter) {
    return (
      <div className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-20">
        <div className="rounded-xl bg-white/95 border border-slate-200 shadow-lg px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 whitespace-nowrap">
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

  return (
    <div className="pointer-events-none fixed bottom-2.5 sm:bottom-3 lg:bottom-5 left-1/2 -translate-x-1/2 z-20 w-[min(780px,calc(100vw-1.5rem))]">
      <div className="pointer-events-auto max-h-[68dvh] lg:max-h-[76dvh] overflow-y-auto rounded-2xl bg-white/95 border border-slate-200 shadow-xl p-3 sm:p-4 lg:p-6 text-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] lg:text-xs text-slate-500 mb-1.5 lg:mb-2">
          <div className="flex items-center gap-2 font-medium">
            <span className="font-semibold text-blue-700">{roomCounter.roomName}</span>
            <span aria-hidden="true">·</span>
            <span>{question.patientName}</span>
            <span aria-hidden="true">·</span>
            <span>{question.patientRole}</span>
          </div>
          <div className="font-mono-tabular font-semibold text-slate-600">
            {stage === 'pre' ? 'Pre-Sim' : 'Post-Sim'} {roomCounter.current}/{roomCounter.total} · Total {totalAnswered}/{totalQuestionnaires}
          </div>
        </div>

        {selected === null ? (
          <>
            <h3 className="font-display text-sm sm:text-base lg:text-[17px] font-bold text-slate-900 leading-snug mb-2.5 lg:mb-3.5">
              {question.prompt}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 lg:gap-2.5">
              {OPTION_LETTERS.map((letter) => (
                <button
                  key={letter}
                  type="button"
                  onClick={() => handleChoose(letter)}
                  className="flex items-start gap-2.5 lg:gap-3 text-left rounded-xl border border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-400 hover:bg-blue-50/70 px-3 py-2 lg:px-3.5 lg:py-2.5 min-h-[40px] lg:min-h-[44px] transition-colors"
                >
                  <span className="font-mono-tabular inline-flex items-center justify-center w-5 h-5 lg:w-6 lg:h-6 rounded-md text-[11px] lg:text-xs font-bold shrink-0 mt-0.5 bg-white border border-slate-300 text-slate-700">
                    {letter}
                  </span>
                  <span className="text-xs lg:text-sm font-medium leading-snug">
                    {question.options[letter]}
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-2.5 lg:space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs lg:text-sm font-bold text-slate-900">
                <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
                <span>{question.feedback.title}</span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Selected Option {selected}</span>
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 leading-relaxed">
              <span className="font-semibold text-slate-900">Your Response ({selected}): </span>
              <span>{question.options[selected]}</span>
            </div>

            <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3 lg:p-3.5 text-xs lg:text-[13px] text-slate-800 leading-relaxed">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-blue-800 mb-0.5">
                  Scenario Focus
                </p>
                <p>{question.feedback.scenarioFocus}</p>
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-blue-800 mb-0.5">
                  Learning Feedback
                </p>
                <p>{question.feedback.learningFeedback}</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs lg:text-[13px] text-amber-950 leading-relaxed">
              <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Key Lesson: </span>
                <span>{question.feedback.keyLesson}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
              <p className="text-[11px] text-slate-500 leading-snug">
                Role reminder: Escalate serious safety concerns promptly to the supervising qualified guidance counselor.
              </p>
              <button
                type="button"
                disabled={advancing}
                onClick={handleContinue}
                className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 lg:px-5 lg:py-2.5 text-xs lg:text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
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
