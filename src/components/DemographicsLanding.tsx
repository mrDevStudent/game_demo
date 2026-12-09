import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  LogIn,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AvatarGender,
  COURSE_SECTIONS,
  DemographicsData,
  formatGenderDisplay,
  GenderOption,
  ParticipantAccount,
  SessionProgressRecord,
  SimulationStage,
} from '../types';

interface DemographicsLandingProps {
  activeStage: SimulationStage;
  stageConfigReady: boolean;
  lockedSections?: string[];
  modelsLoaded: boolean;
  modelsError: string | null;
  selectedAvatar: AvatarGender;
  initialData: DemographicsData | null;
  onAvatarChange: (avatar: AvatarGender) => void;
  onListAccounts: () => Promise<ParticipantAccount[]>;
  onLookupAccount: (
    name: string,
    options?: { includeArchived?: boolean }
  ) => Promise<ParticipantAccount | null>;
  onLookupSessionProgress?: (nameOrKey: string) => Promise<SessionProgressRecord | null>;
  onSubmitPreRegistration: (data: DemographicsData) => void;
  onResumeInProgressPre?: (progress: SessionProgressRecord) => void;
  onResumePostAccount: (
    account: ParticipantAccount,
    progress?: SessionProgressRecord | null
  ) => void;
  onRetryModels?: () => void;
}

export const DemographicsLanding: React.FC<DemographicsLandingProps> = ({
  activeStage,
  stageConfigReady,
  lockedSections = [],
  modelsLoaded,
  modelsError,
  selectedAvatar,
  initialData,
  onAvatarChange,
  onListAccounts,
  onLookupAccount,
  onLookupSessionProgress,
  onSubmitPreRegistration,
  onResumeInProgressPre,
  onResumePostAccount,
  onRetryModels,
}) => {
  const lockedSectionSet = useMemo(() => new Set(lockedSections), [lockedSections]);
  const [name, setName] = useState(initialData?.name ?? '');
  const [age, setAge] = useState(initialData?.age ? String(initialData.age) : '');
  const [gender, setGender] = useState<GenderOption>(initialData?.gender ?? 'male');
  const [genderOther, setGenderOther] = useState(initialData?.genderOther ?? '');
  const [section, setSection] = useState(() =>
    initialData?.section && !lockedSections.includes(initialData.section)
      ? initialData.section
      : ''
  );
  const [consented, setConsented] = useState(initialData?.consented ?? false);
  const [checkingName, setCheckingName] = useState(false);
  const [foundPreProgress, setFoundPreProgress] = useState<SessionProgressRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (section && lockedSectionSet.has(section)) {
      setErrorMsg(`"${section}" has been marked finished and locked by your administrator.`);
      setSection('');
    }
  }, [lockedSectionSet, section]);

  useEffect(() => {
    if (activeStage !== 'pre' || !onLookupSessionProgress) {
      setFoundPreProgress(null);
      return;
    }
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setFoundPreProgress(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const progress = await onLookupSessionProgress(trimmed);
        if (cancelled) return;
        if (progress && progress.stage === 'pre' && progress.answeredCount > 0 && progress.answeredCount < 20) {
          setFoundPreProgress(progress);
        } else {
          setFoundPreProgress(null);
        }
      } catch {
        if (!cancelled) setFoundPreProgress(null);
      }
    }, 380);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeStage, name, onLookupSessionProgress]);

  const [loginName, setLoginName] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [foundAccount, setFoundAccount] = useState<ParticipantAccount | null>(null);
  const [foundPostProgress, setFoundPostProgress] = useState<SessionProgressRecord | null>(null);
  const [checkingPostProgress, setCheckingPostProgress] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [registeredAccounts, setRegisteredAccounts] = useState<ParticipantAccount[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsLoadError, setAccountsLoadError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const comboboxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    setAccountsLoadError(null);
    try {
      const list = await onListAccounts();
      setRegisteredAccounts(list);
    } catch {
      setAccountsLoadError('Unable to load registered names right now.');
    } finally {
      setAccountsLoading(false);
    }
  }, [onListAccounts]);

  useEffect(() => {
    if (!stageConfigReady || activeStage !== 'post') {
      setDropdownOpen(false);
      return;
    }
    let cancelled = false;
    setAccountsLoading(true);
    setAccountsLoadError(null);
    onListAccounts()
      .then((list) => {
        if (!cancelled) setRegisteredAccounts(list);
      })
      .catch(() => {
        if (!cancelled) setAccountsLoadError('Unable to load registered names right now.');
      })
      .finally(() => {
        if (!cancelled) setAccountsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeStage, onListAccounts, stageConfigReady]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [dropdownOpen]);

  const activeAccounts = useMemo(
    () => registeredAccounts.filter((acc) => acc.archiveStatus !== 'archived'),
    [registeredAccounts]
  );

  const filteredAccounts = useMemo(() => {
    const q = loginName.trim().toLowerCase();
    if (!q) return activeAccounts;
    return activeAccounts
      .filter((acc) => {
        const nameMatch = acc.demographics.name.toLowerCase().includes(q);
        const sectionMatch = acc.demographics.section.toLowerCase().includes(q);
        const codeMatch = acc.participant.toLowerCase().includes(q);
        return nameMatch || sectionMatch || codeMatch;
      })
      .sort((a, b) => {
        const aPrefix = a.demographics.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bPrefix = b.demographics.name.toLowerCase().startsWith(q) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
        return a.demographics.name.localeCompare(b.demographics.name, undefined, {
          sensitivity: 'base',
        });
      });
  }, [activeAccounts, loginName]);

  useEffect(() => {
    if (filteredAccounts.length === 0) {
      setHighlightedIndex(0);
    } else if (highlightedIndex >= filteredAccounts.length) {
      setHighlightedIndex(0);
    }
  }, [filteredAccounts.length, highlightedIndex]);

  useEffect(() => {
    if (!dropdownOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-option-index="${highlightedIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [dropdownOpen, highlightedIndex]);

  const countFlattenedAnswers = (progress: SessionProgressRecord): number => {
    const seen = new Set<string>();
    for (const roomId of ['classroom', 'library', 'canteen', 'principal'] as const) {
      for (const ans of progress.answeredByRoom?.[roomId] ?? []) {
        if (ans?.questionId) seen.add(ans.questionId);
      }
    }
    return seen.size;
  };

  const fetchPostProgress = useCallback(
    async (account: ParticipantAccount) => {
      if (!onLookupSessionProgress || account.postCompleted) {
        setFoundPostProgress(null);
        return;
      }
      setCheckingPostProgress(true);
      try {
        const progress = await onLookupSessionProgress(account.accountKey);
        const flatCount = progress ? countFlattenedAnswers(progress) : 0;
        if (
          progress &&
          ((progress.stage === 'survey' && flatCount >= 20) ||
            (progress.stage === 'post' && flatCount > 0))
        ) {
          setFoundPostProgress(progress);
        } else {
          setFoundPostProgress(null);
        }
      } catch {
        setFoundPostProgress(null);
      } finally {
        setCheckingPostProgress(false);
      }
    },
    [onLookupSessionProgress]
  );

  const selectAccount = useCallback(
    (account: ParticipantAccount) => {
      setLoginName(account.demographics.name);
      setFoundAccount(account);
      setFoundPostProgress(null);
      setLoginError(null);
      setDropdownOpen(false);
      onAvatarChange(account.character);
      void fetchPostProgress(account);
    },
    [fetchPostProgress, onAvatarChange]
  );

  const handleSelectGender = (option: GenderOption) => {
    setGender(option);
    if (errorMsg) setErrorMsg(null);
    if (option === 'female' || option === 'male') {
      onAvatarChange(option);
    }
  };

  const handlePreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Please enter your full name.');
      return;
    }

    if (onLookupSessionProgress && onResumeInProgressPre) {
      setErrorMsg(null);
      setCheckingName(true);
      try {
        const [existing, existingProgress] = await Promise.all([
          onLookupAccount(trimmedName, { includeArchived: true }),
          onLookupSessionProgress(trimmedName),
        ]);
        if (existing) {
          if (existing.archiveStatus === 'archived') {
            setErrorMsg(
              `"${existing.demographics.name}" is linked to an archived record. Please add a middle initial or suffix to register a new session.`
            );
          } else if (existing.postCompleted) {
            setErrorMsg(
              `"${existing.demographics.name}" has already completed both Pre-Simulation and Post-Simulation.`
            );
          } else {
            setErrorMsg(
              `"${existing.demographics.name}" is already registered for Pre-Simulation. Wait for your administrator to enable Post-Simulation mode.`
            );
          }
          return;
        }
        if (
          existingProgress &&
          existingProgress.stage === 'pre' &&
          (existingProgress.answeredCount > 0 || countFlattenedAnswers(existingProgress) > 0)
        ) {
          onResumeInProgressPre(existingProgress);
          return;
        }
      } catch {
        setErrorMsg('Unable to verify account availability right now. Please try again.');
        return;
      } finally {
        setCheckingName(false);
      }
    }

    const parsedAge = Number(age);
    if (!age.trim() || !Number.isFinite(parsedAge) || parsedAge < 7 || parsedAge > 99) {
      setErrorMsg('Please enter a valid age between 7 and 99.');
      return;
    }
    if (!section.trim()) {
      setErrorMsg('Please select your course and section.');
      return;
    }
    if (lockedSectionSet.has(section.trim())) {
      setErrorMsg(`"${section.trim()}" has been marked finished and locked by your administrator.`);
      return;
    }
    if (gender === 'other' && !genderOther.trim()) {
      setErrorMsg('Please specify your gender in the text field.');
      return;
    }
    if (!consented) {
      setErrorMsg('You must read and agree to the Informed Consent Letter before continuing.');
      return;
    }

    if (!onLookupSessionProgress) {
      setErrorMsg(null);
      setCheckingName(true);
      try {
        const existing = await onLookupAccount(trimmedName, { includeArchived: true });
        if (existing) {
          if (existing.archiveStatus === 'archived') {
            setErrorMsg(
              `"${existing.demographics.name}" is linked to an archived record. Please add a middle initial or suffix to register a new session.`
            );
          } else if (existing.postCompleted) {
            setErrorMsg(
              `"${existing.demographics.name}" has already completed both Pre-Simulation and Post-Simulation.`
            );
          } else {
            setErrorMsg(
              `"${existing.demographics.name}" is already registered for Pre-Simulation. Wait for your administrator to enable Post-Simulation mode.`
            );
          }
          return;
        }
      } catch {
        setErrorMsg('Unable to verify account availability right now. Please try again.');
        return;
      } finally {
        setCheckingName(false);
      }
    }

    onSubmitPreRegistration({
      name: trimmedName,
      age: Math.round(parsedAge),
      gender,
      genderOther: gender === 'other' ? genderOther.trim().slice(0, 60) : '',
      avatar: selectedAvatar,
      section: section.trim(),
      consented: true,
      consentTimestamp: new Date().toISOString(),
    });
  };

  const handlePostLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = loginName.trim();
    if (!trimmed) {
      setLoginError('Please enter your registered full name.');
      return;
    }
    setLoginError(null);
    setFoundAccount(null);
    setFoundPostProgress(null);
    setLookingUp(true);
    try {
      const account = await onLookupAccount(trimmed, { includeArchived: false });
      if (!account || account.archiveStatus === 'archived') {
        setLoginError(
          'No active Pre-Simulation account matched that name. Check spelling or ask an administrator if your record was archived.'
        );
        return;
      }
      setFoundAccount(account);
      onAvatarChange(account.character);
      void fetchPostProgress(account);
    } catch {
      setLoginError('Unable to look up account right now. Please try again.');
    } finally {
      setLookingUp(false);
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-start px-3 pb-3 pt-16 sm:p-5 sm:pt-16 lg:p-10 lg:pt-16 pointer-events-none">
      <div className="pointer-events-auto studio-sheet studio-scroll animate-deck-reveal w-full max-w-[510px] landscape:max-w-[46vw] lg:landscape:max-w-[510px] max-h-[calc(100dvh-4.75rem)] sm:max-h-[calc(100dvh-5.25rem)] lg:max-h-[calc(100vh-5.5rem)] overflow-y-auto rounded-[24px] p-5 sm:p-6 lg:p-8 text-slate-900 dark:text-slate-100">
        {/* Clean Unboxed Header */}
        <div className="space-y-2 mb-5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-300">
            <span>Campus Quest</span>
            <span aria-hidden="true">·</span>
            <span>Two-Stage Simulation</span>
            {stageConfigReady && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`inline-flex items-center gap-1 font-semibold ${
                    activeStage === 'pre'
                      ? 'text-[#6D28D9] dark:text-violet-300'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {activeStage === 'pre' ? (
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {activeStage === 'pre' ? 'Pre-Simulation Active' : 'Post-Simulation Active'}
                  </span>
                </span>
              </>
            )}
          </div>

          <h1 className="font-display text-xl sm:text-2xl lg:text-[32px] font-bold tracking-tight text-slate-950 dark:text-white leading-[1.15]">
            Campus Quest Simulator
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {!stageConfigReady
              ? 'Loading active simulation session…'
              : activeStage === 'pre'
              ? 'Complete your profile below to begin the 20-item Pre-Simulation. Your name becomes your account for Post-Simulation next week.'
              : 'Post-Simulation is active. Type or select your registered name from Pre-Simulation to resume your session.'}
          </p>
        </div>

        {!stageConfigReady ? (
          <div className="flex items-center justify-center gap-2.5 rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] px-4 py-10 text-xs font-medium text-slate-600 dark:text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-[#6D28D9] dark:text-violet-300 shrink-0" />
            <span>Loading simulation mode…</span>
          </div>
        ) : activeStage === 'pre' ? (
          <form onSubmit={handlePreSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:gap-3.5">
              <div className="sm:col-span-2">
                <label
                  htmlFor="demo-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  Full Name <span className="text-slate-400 dark:text-slate-400 font-normal">(Account ID)</span>{' '}
                  <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <input
                  id="demo-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Enter your full name"
                  maxLength={80}
                  required
                  className="w-full rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#1C3268] focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/15 transition-colors"
                />
                {foundPreProgress && onResumeInProgressPre && (
                  <div className="mt-2.5 rounded-2xl border border-[#6D28D9]/30 dark:border-violet-400/40 bg-violet-50/90 dark:bg-[#162856] p-3.5 space-y-2.5 animate-deck-reveal">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#6D28D9] dark:text-violet-300">
                          Saved Pre-Simulation In Progress
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                          {foundPreProgress.demographics.name} · {foundPreProgress.demographics.section}
                          {foundPreProgress.participant ? ` · Code ${foundPreProgress.participant}` : ''}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-xs font-bold text-[#6D28D9] dark:text-violet-200 shrink-0">
                        {foundPreProgress.answeredCount}/20 ({20 - foundPreProgress.answeredCount} left)
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!modelsLoaded || Boolean(modelsError)}
                      onClick={() => onResumeInProgressPre(foundPreProgress)}
                      className="tactile-tile w-full min-h-[40px] flex items-center justify-center gap-2 rounded-xl bg-[#6D28D9] border-b-[2px] border-[#4C1D95] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60 whitespace-nowrap"
                    >
                      <span>Continue Pre-Simulation ({20 - foundPreProgress.answeredCount} questions left)</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="demo-age"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  Age <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <input
                  id="demo-age"
                  type="number"
                  min={7}
                  max={99}
                  value={age}
                  onChange={(e) => {
                    setAge(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="e.g. 19"
                  required
                  className="w-full rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] px-3.5 py-2.5 text-xs sm:text-sm font-mono-tabular text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#1C3268] focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/15 transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="demo-section"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  Course &amp; Section <span className="text-rose-600 dark:text-rose-400">*</span>
                </label>
                <select
                  id="demo-section"
                  value={section}
                  onChange={(e) => {
                    setSection(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  required
                  className={`w-full rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] px-3.5 py-2.5 text-xs sm:text-sm focus:bg-white dark:focus:bg-[#1C3268] focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/15 transition-colors ${
                    section ? 'text-slate-900 dark:text-white font-medium' : 'text-slate-400 dark:text-slate-400'
                  }`}
                >
                  <option value="" disabled>
                    Select section
                  </option>
                  {COURSE_SECTIONS.map((item) => {
                    const isLocked = lockedSectionSet.has(item);
                    return (
                      <option
                        key={item}
                        value={item}
                        disabled={isLocked}
                        className={
                          isLocked
                            ? 'text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-[#091534]'
                            : 'text-slate-900 dark:text-white dark:bg-[#0D1B3E]'
                        }
                      >
                        {isLocked ? `${item} (Locked · Finished)` : item}
                      </option>
                    );
                  })}
                </select>
                {lockedSections.length > 0 && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                    {lockedSections.length} finished section{lockedSections.length > 1 ? 's' : ''} locked by admin.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Gender <span className="text-rose-600 dark:text-rose-400">*</span>
                </span>
                {gender !== 'other' && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-300">
                    3D Model: <span className="font-semibold text-slate-700 dark:text-white capitalize">{selectedAvatar}</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#F2F4F8] dark:bg-[#162856]">
                {(['male', 'female', 'other'] as GenderOption[]).map((option) => {
                  const active = gender === option;
                  const label = option === 'male' ? 'Male' : option === 'female' ? 'Female' : 'Other';
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => handleSelectGender(option)}
                      className={`min-h-[38px] flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] ${
                        active
                          ? 'bg-[#111318] dark:bg-[#6D28D9] text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#223972]'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {gender === 'other' && (
                <div className="space-y-2.5 pt-1 animate-deck-reveal">
                  <div>
                    <label
                      htmlFor="demo-gender-other"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Other (Please specify) <span className="text-rose-600 dark:text-rose-400">*</span>
                    </label>
                    <input
                      id="demo-gender-other"
                      type="text"
                      value={genderOther}
                      onChange={(e) => {
                        setGenderOther(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="Specify gender"
                      maxLength={60}
                      required
                      className="w-full rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#1C3268] focus:border-[#6D28D9] dark:focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-[#6D28D9]/15"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F7FB] dark:bg-[#162856] px-3.5 py-2">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      3D Character Model
                    </span>
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#0D1B3E]">
                      {(['female', 'male'] as AvatarGender[]).map((av) => (
                        <button
                          key={av}
                          type="button"
                          onClick={() => onAvatarChange(av)}
                          className={`rounded-md px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            selectedAvatar === av
                              ? 'bg-[#111318] dark:bg-[#6D28D9] text-white shadow-sm'
                              : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                          }`}
                        >
                          {av === 'female' ? 'Female' : 'Male'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Clean Hairline-Separated Informed Consent */}
            <div className="pt-3.5 border-t border-slate-100 dark:border-[#2A4078]">
              <div className="flex items-center gap-2 mb-2">
                <FileText className="w-4 h-4 text-[#6D28D9] dark:text-violet-300 shrink-0" />
                <h2 className="text-xs font-semibold text-slate-800 dark:text-white">
                  Informed Consent Letter
                </h2>
              </div>
              <div className="studio-scroll max-h-24 lg:max-h-28 overflow-y-auto rounded-xl bg-[#F6F7FB] dark:bg-[#162856] p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-2">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Participant Consent for Digital Guidance Counseling Simulation Study
                </p>
                <p>
                  <strong className="text-slate-800 dark:text-slate-100">Purpose:</strong> You are invited to participate in an interactive 3D guidance counseling simulation study evaluating ethical decision-making across separate Pre-Simulation and Post-Simulation sessions.
                </p>
                <p>
                  <strong className="text-slate-800 dark:text-slate-100">Procedures:</strong> After registering, you will complete the 20-item Pre-Simulation across Area 1 through Area 4. Your name will serve as your account so you can return later (e.g., one week afterward) to complete the 20-item Post-Simulation.
                </p>
                <p>
                  <strong className="text-slate-800 dark:text-slate-100">Confidentiality &amp; Voluntary Participation:</strong> Your name, course and section, responses, and timestamps are recorded under a generated 6-character participant code so your Pre-Simulation and Post-Simulation sessions stay linked. Participation is voluntary and you may stop at any time.
                </p>
              </div>

              <label className="mt-3 flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={consented}
                  onChange={(e) => {
                    setConsented(e.target.checked);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-[#365196] text-[#6D28D9] focus:ring-[#6D28D9]"
                />
                <span className="text-xs text-slate-700 dark:text-slate-200 leading-snug">
                  I have read the Informed Consent Letter above and voluntarily agree to participate in this study.
                </span>
              </label>
            </div>

            {(errorMsg || modelsError) && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-transparent dark:border-rose-500/30 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200"
              >
                <span className="break-words">{modelsError ?? errorMsg}</span>
                {modelsError && onRetryModels && (
                  <button
                    type="button"
                    onClick={onRetryModels}
                    className="shrink-0 rounded-lg bg-white dark:bg-rose-900/60 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-100 shadow-xs hover:bg-rose-100 dark:hover:bg-rose-900 transition-colors"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={!modelsLoaded || Boolean(modelsError) || checkingName}
              className="tactile-tile w-full min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-[#6D28D9] border-b-[3px] border-[#4C1D95] px-5 py-3 text-xs sm:text-sm font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] focus-visible:ring-offset-2"
            >
              {!modelsLoaded && !modelsError ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Loading 3D Characters…</span>
                </>
              ) : checkingName ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Checking Name Availability…</span>
                </>
              ) : (
                <>
                  <span>Continue to Pre-Simulation</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <form onSubmit={handlePostLookup} className="space-y-3" noValidate>
              <div ref={comboboxRef} className="relative">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="post-login-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Registered Full Name <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  {activeAccounts.length > 0 && (
                    <span className="text-[11px] font-mono-tabular text-slate-400 dark:text-slate-400">
                      {loginName.trim()
                        ? `${filteredAccounts.length} of ${activeAccounts.length} matching`
                        : `${activeAccounts.length} active`}
                    </span>
                  )}
                </div>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      id="post-login-name"
                      type="text"
                      role="combobox"
                      aria-expanded={dropdownOpen}
                      aria-controls="post-account-listbox"
                      aria-autocomplete="list"
                      autoComplete="off"
                      value={loginName}
                      onFocus={() => {
                        setDropdownOpen(true);
                        if (registeredAccounts.length === 0 && !accountsLoading) {
                          void loadAccounts();
                        }
                      }}
                      onChange={(e) => {
                        setLoginName(e.target.value);
                        setDropdownOpen(true);
                        setHighlightedIndex(0);
                        if (loginError) setLoginError(null);
                        if (foundAccount) {
                          setFoundAccount(null);
                          setFoundPostProgress(null);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          if (!dropdownOpen) {
                            setDropdownOpen(true);
                            return;
                          }
                          if (filteredAccounts.length > 0) {
                            setHighlightedIndex((prev) => (prev + 1) % filteredAccounts.length);
                          }
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          if (!dropdownOpen) {
                            setDropdownOpen(true);
                            return;
                          }
                          if (filteredAccounts.length > 0) {
                            setHighlightedIndex((prev) =>
                              (prev - 1 + filteredAccounts.length) % filteredAccounts.length
                            );
                          }
                        } else if (e.key === 'Enter') {
                          if (dropdownOpen && filteredAccounts[highlightedIndex]) {
                            e.preventDefault();
                            selectAccount(filteredAccounts[highlightedIndex]);
                          }
                        } else if (e.key === 'Escape') {
                          if (dropdownOpen) {
                            e.preventDefault();
                            setDropdownOpen(false);
                          }
                        }
                      }}
                      placeholder="Type to filter or pick your name…"
                      maxLength={80}
                      required
                      className="w-full rounded-xl border border-slate-200 dark:border-[#2A4078] bg-[#F6F7FB] dark:bg-[#162856] pl-3.5 pr-16 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#1C3268] focus:border-emerald-600 dark:focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/15 transition-colors"
                    />
                    <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
                      {loginName.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setLoginName('');
                            setFoundAccount(null);
                            setFoundPostProgress(null);
                            setLoginError(null);
                            setHighlightedIndex(0);
                            setDropdownOpen(true);
                          }}
                          aria-label="Clear search"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-[#253B73] transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setDropdownOpen((prev) => {
                            const next = !prev;
                            if (next && registeredAccounts.length === 0 && !accountsLoading) {
                              void loadAccounts();
                            }
                            return next;
                          });
                        }}
                        aria-label={dropdownOpen ? 'Close name list' : 'Open name list'}
                        className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-[#253B73] transition-colors"
                      >
                        {dropdownOpen ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={lookingUp}
                    className="tactile-tile min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#111318] dark:bg-[#253B73] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E222D] dark:hover:bg-[#314D94] disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] focus-visible:ring-offset-2"
                  >
                    {lookingUp ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span>Find Account</span>
                  </button>
                </div>

                {dropdownOpen && (
                  <div
                    ref={listRef}
                    id="post-account-listbox"
                    role="listbox"
                    aria-label="Registered Pre-Simulation accounts"
                    className="studio-scroll absolute left-0 right-0 z-30 mt-1.5 max-h-56 sm:max-h-60 overflow-y-auto rounded-2xl border border-slate-200 dark:border-[#2A4078] bg-white dark:bg-[#0D1B3E] py-1 shadow-xl"
                  >
                    {accountsLoading && registeredAccounts.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 px-4 py-5 text-xs text-slate-500 dark:text-slate-300">
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Loading registered names…</span>
                      </div>
                    ) : accountsLoadError && registeredAccounts.length === 0 ? (
                      <div className="flex items-center justify-between gap-2 px-4 py-3.5 text-xs text-rose-700 dark:text-rose-200">
                        <span>{accountsLoadError}</span>
                        <button
                          type="button"
                          onClick={() => void loadAccounts()}
                          className="shrink-0 rounded-lg bg-rose-50 dark:bg-rose-900/50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-100 hover:bg-rose-100 transition-colors"
                        >
                          Retry
                        </button>
                      </div>
                    ) : filteredAccounts.length === 0 ? (
                      <div className="px-4 py-4 text-xs text-slate-500 dark:text-slate-300">
                        {activeAccounts.length === 0
                          ? 'No active Pre-Simulation accounts found yet.'
                          : 'No matching active names found. Check spelling or click Find Account.'}
                      </div>
                    ) : (
                      filteredAccounts.map((acc, index) => {
                        const isHighlighted = index === highlightedIndex;
                        const isSelected = foundAccount?.accountKey === acc.accountKey;
                        return (
                          <button
                            key={acc.accountKey}
                            type="button"
                            role="option"
                            data-option-index={index}
                            aria-selected={isSelected}
                            onMouseEnter={() => setHighlightedIndex(index)}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => selectAccount(acc)}
                            className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors border-b border-slate-100 dark:border-[#223972] last:border-b-0 ${
                              isHighlighted || isSelected
                                ? 'bg-emerald-50/90 dark:bg-[#193368]'
                                : 'hover:bg-[#F6F7FB] dark:hover:bg-[#162856]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                                  {acc.demographics.name}
                                </span>
                                {isSelected && (
                                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-300 truncate">
                                {acc.demographics.section} · Code{' '}
                                <span className="font-mono-tabular">{acc.participant}</span>
                              </p>
                            </div>
                            <span
                              className={`shrink-0 text-[11px] font-semibold whitespace-nowrap ${
                                acc.postCompleted
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {acc.postCompleted ? 'Completed' : 'Ready'}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {(loginError || modelsError) && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-transparent dark:border-rose-500/30 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200"
                >
                  <span className="break-words">{modelsError ?? loginError}</span>
                  {modelsError && onRetryModels && (
                    <button
                      type="button"
                      onClick={onRetryModels}
                      className="shrink-0 rounded-lg bg-white dark:bg-rose-900/60 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-100 hover:bg-rose-100 transition-colors"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
            </form>

            {foundAccount && (
              <div className="animate-deck-reveal pt-4 border-t border-slate-100 dark:border-[#2A4078] space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Account Found</span>
                    </span>
                    <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white truncate mt-0.5">
                      {foundAccount.demographics.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-300 mt-0.5">
                      Age {foundAccount.demographics.age} ·{' '}
                      {formatGenderDisplay(
                        foundAccount.demographics.gender,
                        foundAccount.demographics.genderOther
                      )}{' '}
                      · Avatar: <span className="capitalize">{foundAccount.character}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="block text-[11px] text-slate-400">Code</span>
                    <span className="font-mono-tabular text-sm font-bold text-[#6D28D9] dark:text-violet-300">
                      {foundAccount.participant}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-2xl bg-[#F6F7FB] dark:bg-[#162856] p-3.5">
                  <div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-300">Course &amp; Section</span>
                    <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                      {foundAccount.demographics.section}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-300">Pre-Sim Score</span>
                    <span className="font-mono-tabular text-sm font-bold text-emerald-700 dark:text-emerald-300">
                      {foundAccount.preScorePercent}%
                    </span>
                  </div>
                </div>

                {foundAccount.postCompleted ? (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-transparent dark:border-amber-500/30 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-100">
                    Post-Simulation and Part IV Survey have already been completed for this participant.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {checkingPostProgress && (
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-300">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-300" />
                        <span>Checking saved progress…</span>
                      </div>
                    )}
                    {!checkingPostProgress &&
                      foundPostProgress &&
                      (foundPostProgress.stage === 'survey' ||
                        (foundPostProgress.stage === 'post' &&
                          countFlattenedAnswers(foundPostProgress) >= 20)) && (
                        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-100">
                          <span className="font-semibold">Post-Simulation (20/20) Completed · </span>
                          Part IV Survey in progress (
                          {Object.keys(foundPostProgress.part4Ratings ?? {}).length}/20 rated ·{' '}
                          {Math.max(0, 20 - Object.keys(foundPostProgress.part4Ratings ?? {}).length)}{' '}
                          left).
                        </div>
                      )}
                    {!checkingPostProgress &&
                      foundPostProgress?.stage === 'post' &&
                      countFlattenedAnswers(foundPostProgress) > 0 &&
                      countFlattenedAnswers(foundPostProgress) < 20 && (
                        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-100">
                          <span className="font-semibold">Post-Simulation In Progress · </span>
                          <span className="font-mono-tabular">
                            {countFlattenedAnswers(foundPostProgress)}/20 answered (
                            {20 - countFlattenedAnswers(foundPostProgress)} questions left)
                          </span>
                        </div>
                      )}

                    <button
                      type="button"
                      disabled={!modelsLoaded || Boolean(modelsError)}
                      onClick={() => onResumePostAccount(foundAccount, foundPostProgress)}
                      className="tactile-tile w-full min-h-[46px] flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 border-b-[3px] border-emerald-800 px-5 py-3 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
                    >
                      {!modelsLoaded && !modelsError ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span>Loading 3D Characters…</span>
                        </>
                      ) : foundPostProgress &&
                        (foundPostProgress.stage === 'survey' ||
                          (foundPostProgress.stage === 'post' &&
                            countFlattenedAnswers(foundPostProgress) >= 20)) ? (
                        <>
                          <span>
                            Resume Part IV Survey (
                            {Math.max(
                              0,
                              20 - Object.keys(foundPostProgress.part4Ratings ?? {}).length
                            )}{' '}
                            left)
                          </span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </>
                      ) : foundPostProgress?.stage === 'post' &&
                        countFlattenedAnswers(foundPostProgress) > 0 &&
                        countFlattenedAnswers(foundPostProgress) < 20 ? (
                        <>
                          <span>
                            Continue Post-Simulation ({20 - countFlattenedAnswers(foundPostProgress)}{' '}
                            questions left)
                          </span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </>
                      ) : (
                        <>
                          <span>Continue to Post-Simulation</span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
