import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  Loader2,
  LogIn,
  Search,
  UserPlus,
} from 'lucide-react';
import {
  AvatarGender,
  COURSE_SECTIONS,
  DemographicsData,
  formatGenderDisplay,
  GenderOption,
  ParticipantAccount,
} from '../types';

export type LandingAuthMode = 'pre' | 'post';

interface DemographicsLandingProps {
  modelsLoaded: boolean;
  modelsError: string | null;
  selectedAvatar: AvatarGender;
  initialData: DemographicsData | null;
  initialMode?: LandingAuthMode;
  initialLookupName?: string;
  onAvatarChange: (avatar: AvatarGender) => void;
  onLookupAccount: (name: string) => Promise<ParticipantAccount | null>;
  onSubmitPreRegistration: (data: DemographicsData) => void;
  onResumePostAccount: (account: ParticipantAccount) => void;
  onRetryModels?: () => void;
}

export const DemographicsLanding: React.FC<DemographicsLandingProps> = ({
  modelsLoaded,
  modelsError,
  selectedAvatar,
  initialData,
  initialMode = 'pre',
  initialLookupName = '',
  onAvatarChange,
  onLookupAccount,
  onSubmitPreRegistration,
  onResumePostAccount,
  onRetryModels,
}) => {
  const [mode, setMode] = useState<LandingAuthMode>(initialMode);

  // Pre-Simulation registration state
  const [name, setName] = useState(initialData?.name ?? '');
  const [age, setAge] = useState(initialData?.age ? String(initialData.age) : '');
  const [gender, setGender] = useState<GenderOption>(initialData?.gender ?? 'male');
  const [genderOther, setGenderOther] = useState(initialData?.genderOther ?? '');
  const [section, setSection] = useState(initialData?.section ?? '');
  const [consented, setConsented] = useState(initialData?.consented ?? false);
  const [checkingName, setCheckingName] = useState(false);
  const [duplicateAccount, setDuplicateAccount] = useState<ParticipantAccount | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Post-Simulation returning sign-in state
  const [loginName, setLoginName] = useState(initialLookupName);
  const [lookingUp, setLookingUp] = useState(false);
  const [foundAccount, setFoundAccount] = useState<ParticipantAccount | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialLookupName) {
      setLoginName(initialLookupName);
    }
  }, [initialLookupName]);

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
    const parsedAge = Number(age);
    if (!age.trim() || !Number.isFinite(parsedAge) || parsedAge < 7 || parsedAge > 99) {
      setErrorMsg('Please enter a valid age between 7 and 99.');
      return;
    }
    if (!section.trim()) {
      setErrorMsg('Please select your course and section.');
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

    setErrorMsg(null);
    setDuplicateAccount(null);
    setCheckingName(true);
    try {
      const existing = await onLookupAccount(trimmedName);
      if (existing) {
        setDuplicateAccount(existing);
        if (existing.postCompleted) {
          setErrorMsg(
            `"${existing.demographics.name}" has already completed both Pre-Simulation and Post-Simulation.`
          );
        } else {
          setErrorMsg(
            `"${existing.demographics.name}" is already registered for Post-Simulation.`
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
    setLookingUp(true);
    try {
      const account = await onLookupAccount(trimmed);
      if (!account) {
        setLoginError(
          'No registered Pre-Simulation account matched that name. Check spelling or complete Pre-Simulation first.'
        );
        return;
      }
      setFoundAccount(account);
      onAvatarChange(account.character);
    } catch {
      setLoginError('Unable to look up account right now. Please try again.');
    } finally {
      setLookingUp(false);
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-start p-3 sm:p-4 lg:p-10 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-[520px] landscape:max-w-[46vw] lg:landscape:max-w-[520px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] lg:max-h-[calc(100vh-3rem)] overflow-y-auto rounded-2xl bg-white shadow-xl border border-slate-200/90 p-4 sm:p-5 lg:p-8 text-slate-900">
        <div className="space-y-1 lg:space-y-2 mb-3.5 lg:mb-4">
          <p className="text-[11px] lg:text-xs font-medium text-slate-500">
            Campus Quest · Two-Stage Assessment (Pre-Test &amp; Post-Test)
          </p>
          <h1 className="font-display text-lg sm:text-xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Campus Quest Simulator
          </h1>
          <p className="text-xs lg:text-sm text-slate-600 leading-relaxed">
            {mode === 'pre'
              ? 'Register your demographic profile below to take the 20-item Pre-Simulation. Your name becomes your account for Post-Simulation next week.'
              : 'Returning after Pre-Simulation? Sign in with your registered full name to resume your account for the 20-item Post-Simulation.'}
          </p>
        </div>

        {/* Stage Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('pre');
              setLoginError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === 'pre'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>Pre-Sim · Register</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('post');
              setErrorMsg(null);
              setDuplicateAccount(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === 'post'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" />
            <span>Post-Sim · Sign In</span>
          </button>
        </div>

        {mode === 'pre' ? (
          <form onSubmit={handlePreSubmit} className="space-y-3 lg:space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="demo-name" className="block text-xs font-semibold text-slate-700 mb-1 lg:mb-1.5">
                  Full Name (Account ID) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="demo-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                    if (duplicateAccount) setDuplicateAccount(null);
                  }}
                  placeholder="Enter your full name (used to sign in for Post-Sim)"
                  maxLength={80}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 lg:px-3.5 lg:py-2.5 text-xs lg:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label htmlFor="demo-age" className="block text-xs font-semibold text-slate-700 mb-1 lg:mb-1.5">
                  Age <span className="text-rose-600">*</span>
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
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 lg:px-3.5 lg:py-2.5 text-xs lg:text-sm font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label htmlFor="demo-section" className="block text-xs font-semibold text-slate-700 mb-1 lg:mb-1.5">
                  Course &amp; Section <span className="text-rose-600">*</span>
                </label>
                <select
                  id="demo-section"
                  value={section}
                  onChange={(e) => {
                    setSection(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  required
                  className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 lg:px-3.5 lg:py-2.5 text-xs lg:text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                    section ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  <option value="" disabled>
                    Select course &amp; section
                  </option>
                  {COURSE_SECTIONS.map((item) => (
                    <option key={item} value={item} className="text-slate-900">
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700">
                Gender <span className="text-rose-600">*</span>
              </span>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
                {(['male', 'female', 'other'] as GenderOption[]).map((option) => {
                  const active = gender === option;
                  const label = option === 'male' ? 'Male' : option === 'female' ? 'Female' : 'Other';
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => handleSelectGender(option)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 lg:px-3 lg:py-2 text-xs lg:text-sm font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white/70 hover:text-slate-900'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {gender === 'other' && (
                <div className="space-y-2 pt-1">
                  <div>
                    <label htmlFor="demo-gender-other" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Other (Please specify) <span className="text-rose-600">*</span>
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
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs lg:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <span className="text-[11px] font-semibold text-slate-600">
                      3D Character Model
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(['female', 'male'] as AvatarGender[]).map((av) => (
                        <button
                          key={av}
                          type="button"
                          onClick={() => onAvatarChange(av)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            selectedAvatar === av
                              ? 'bg-blue-600 text-white'
                              : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {av === 'female' ? 'Female' : 'Male'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {gender !== 'other' && (
                <p className="text-[11px] lg:text-xs text-slate-500">
                  Automatically assigns the {selectedAvatar} 3D character model shown in the campus preview.
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200">
              <div className="flex items-center gap-2 mb-1.5 lg:mb-2">
                <FileText className="w-4 h-4 text-slate-600 shrink-0" />
                <h2 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                  Informed Consent Letter
                </h2>
              </div>
              <div className="max-h-24 lg:max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 lg:p-3 text-xs text-slate-600 leading-relaxed space-y-2">
                <p className="font-semibold text-slate-800">
                  Participant Consent for Digital Guidance Counseling Simulation Study
                </p>
                <p>
                  <strong>Purpose:</strong> You are invited to participate in an interactive 3D guidance counseling simulation study evaluating ethical decision-making across separate Pre-Simulation and Post-Simulation sessions.
                </p>
                <p>
                  <strong>Procedures:</strong> After registering, you will complete the 20-item Pre-Simulation across Area 1 through Area 4. Your name will serve as your account so you can return later (e.g., one week afterward) to complete the 20-item Post-Simulation.
                </p>
                <p>
                  <strong>Confidentiality &amp; Voluntary Participation:</strong> Your name, course and section, responses, and timestamps are recorded under a generated 6-character participant code so your Pre-Simulation and Post-Simulation sessions stay linked. Participation is voluntary and you may stop at any time.
                </p>
              </div>

              <label className="mt-2.5 lg:mt-3 flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={consented}
                  onChange={(e) => {
                    setConsented(e.target.checked);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span className="text-xs text-slate-700 leading-snug">
                  I have read the Informed Consent Letter above and voluntarily agree to participate in this study.
                </span>
              </label>
            </div>

            {(errorMsg || modelsError) && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                <span className="break-words">{modelsError ?? errorMsg}</span>
                {duplicateAccount && !duplicateAccount.postCompleted && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('post');
                      setLoginName(duplicateAccount.demographics.name);
                      setFoundAccount(duplicateAccount);
                      onAvatarChange(duplicateAccount.character);
                      setErrorMsg(null);
                      setDuplicateAccount(null);
                    }}
                    className="shrink-0 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 transition-colors"
                  >
                    Switch to Post-Sim Sign In
                  </button>
                )}
                {modelsError && onRetryModels && (
                  <button
                    type="button"
                    onClick={onRetryModels}
                    className="shrink-0 rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={!modelsLoaded || Boolean(modelsError) || checkingName}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 lg:px-5 lg:py-3 text-xs lg:text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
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
              <div>
                <label htmlFor="post-login-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Registered Full Name <span className="text-rose-600">*</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="post-login-name"
                    type="text"
                    value={loginName}
                    onChange={(e) => {
                      setLoginName(e.target.value);
                      if (loginError) setLoginError(null);
                      if (foundAccount) setFoundAccount(null);
                    }}
                    placeholder="Enter the exact name registered in Pre-Sim"
                    maxLength={80}
                    required
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs lg:text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                  <button
                    type="submit"
                    disabled={lookingUp}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    {lookingUp ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span>Find Account</span>
                  </button>
                </div>
              </div>

              {(loginError || modelsError) && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                >
                  <span className="break-words">{modelsError ?? loginError}</span>
                  {modelsError && onRetryModels && (
                    <button
                      type="button"
                      onClick={onRetryModels}
                      className="shrink-0 rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
            </form>

            {foundAccount && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Account Found</span>
                    </span>
                    <h3 className="font-display text-base font-bold text-slate-900 truncate mt-0.5">
                      {foundAccount.demographics.name}
                    </h3>
                  </div>
                  <span className="font-mono-tabular text-xs font-bold text-blue-700 bg-white border border-slate-200 rounded-md px-2 py-1 shrink-0">
                    {foundAccount.participant}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
                  <div className="rounded-lg bg-white border border-emerald-200/80 px-3 py-2">
                    <span className="block text-[10.5px] text-slate-500">Course &amp; Section</span>
                    <span className="font-semibold text-slate-900">
                      {foundAccount.demographics.section}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white border border-emerald-200/80 px-3 py-2">
                    <span className="block text-[10.5px] text-slate-500">Pre-Sim Score</span>
                    <span className="font-mono-tabular font-bold text-emerald-800">
                      {foundAccount.preScorePercent}%
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-slate-600">
                  Age {foundAccount.demographics.age} ·{' '}
                  {formatGenderDisplay(
                    foundAccount.demographics.gender,
                    foundAccount.demographics.genderOther
                  )}{' '}
                  · 3D Avatar: {foundAccount.character}
                </p>

                {foundAccount.postCompleted ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                    Post-Simulation has already been completed for this account. Each participant may complete each stage once.
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!modelsLoaded || Boolean(modelsError)}
                    onClick={() => onResumePostAccount(foundAccount)}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 lg:px-5 lg:py-3 text-xs lg:text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    {!modelsLoaded && !modelsError ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Loading 3D Characters…</span>
                      </>
                    ) : (
                      <>
                        <span>Continue to Post-Simulation</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
