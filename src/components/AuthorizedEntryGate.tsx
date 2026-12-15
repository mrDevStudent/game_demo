import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  checkIsAdminUser,
  signInAdminWithGoogle,
  signOutAdmin,
  subscribeToAuth,
} from '../services/firebaseArchive';

interface AuthorizedEntryGateProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  children: React.ReactNode;
}

export const AuthorizedEntryGate: React.FC<AuthorizedEntryGateProps> = ({
  theme,
  onToggleTheme,
  children,
}) => {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  useEffect(() => {
    let active = true;
    const unsub = subscribeToAuth(async (user) => {
      if (!active) return;
      setAuthUser(user);
      setAuthError(null);
      setUnauthorizedDomain(null);

      if (!user) {
        setIsAuthorized(false);
        setCheckingAccess(false);
        setAuthReady(true);
        return;
      }

      setCheckingAccess(true);
      try {
        const ok = await checkIsAdminUser(user);
        if (!active) return;
        setIsAuthorized(ok);
      } catch {
        if (!active) return;
        setIsAuthorized(false);
      } finally {
        if (active) {
          setCheckingAccess(false);
          setAuthReady(true);
        }
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg.includes('auth/unauthorized-domain')) {
        setUnauthorizedDomain(typeof window !== 'undefined' ? window.location.hostname : '');
      }
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOutAdmin();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCopyDomain = async () => {
    if (!unauthorizedDomain) return;
    try {
      await navigator.clipboard.writeText(unauthorizedDomain);
      setCopiedDomain(true);
      window.setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  if (authReady && !checkingAccess && authUser && isAuthorized) {
    return <>{children}</>;
  }

  return (
    <div className="relative w-screen h-screen overflow-y-auto bg-[#dbe8f4] dark:bg-[#07112a] flex items-center justify-center p-4 sm:p-6">
      <div className="fixed right-4 top-4 z-20">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="h-10 px-3 flex items-center gap-2 rounded-xl hud-obsidian text-xs font-semibold text-slate-800 dark:text-white/95 hover:bg-white dark:hover:bg-[#162856] transition-colors"
        >
          {theme === 'dark' ? (
            <Moon className="w-4 h-4 text-violet-300 shrink-0" />
          ) : (
            <Sun className="w-4 h-4 text-amber-500 shrink-0" />
          )}
          <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
        </button>
      </div>

      {!authReady || checkingAccess ? (
        <div className="w-full max-w-md rounded-2xl studio-sheet p-7 text-center space-y-3 animate-deck-reveal">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-violet-50 dark:bg-[#162856] flex items-center justify-center text-[#6D28D9] dark:text-violet-300">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
          <h1 className="font-display text-lg font-bold text-slate-950 dark:text-white">
            Verifying Access
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Checking your authorized Google account session…
          </p>
        </div>
      ) : !authUser ? (
        <div className="w-full max-w-md rounded-2xl studio-sheet p-7 text-center space-y-5 animate-deck-reveal">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-violet-50 dark:bg-[#162856] border border-violet-200/70 dark:border-violet-400/25 flex items-center justify-center text-[#6D28D9] dark:text-violet-300">
            <Lock className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#6D28D9] dark:text-violet-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Protected Access Gate</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white leading-tight">
              Campus Quest Sign-In
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Sign in with one of the registered Gmail accounts to enter and access the simulation platform.
            </p>
          </div>

          {authError && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 text-left space-y-2">
              <p className="font-semibold break-words">{authError}</p>
              {unauthorizedDomain && (
                <div className="rounded-lg bg-white dark:bg-[#162856] p-2.5 text-[11px] text-slate-700 dark:text-slate-200 space-y-2">
                  <p>
                    External hosting domains must be allowlisted in{' '}
                    <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>:
                  </p>
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-[#6D28D9] dark:text-violet-300 underline hover:opacity-80 break-all"
                  >
                    <span>Open Authorized domains in Firebase Console</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  <div className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-[#0D1B3E] px-2 py-1">
                    <code className="font-mono-tabular font-semibold text-slate-900 dark:text-white truncate">
                      {unauthorizedDomain}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyDomain}
                      className="inline-flex items-center gap-1 rounded bg-white dark:bg-[#253B73] border border-slate-300 dark:border-[#365196] px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#2E488A] shrink-0"
                    >
                      {copiedDomain ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedDomain ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={authBusy}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-4 py-3 text-sm font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>Sign in with Google</span>
          </button>
        </div>
      ) : (
        <div className="w-full max-w-md rounded-2xl studio-sheet border-rose-200 dark:border-rose-500/40 p-7 text-center space-y-4 animate-deck-reveal">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 flex items-center justify-center text-rose-600 dark:text-rose-300">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
              Access Restricted
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Signed in as{' '}
              <strong className="text-slate-950 dark:text-white break-all">
                {authUser.email || 'Unknown account'}
              </strong>
              , which is not on the registered Gmail allowlist required to access this application.
            </p>
          </div>
          {authError && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-200">
              {authError}
            </div>
          )}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authBusy}
              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {authBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
              <span>Switch Google Account</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={authBusy}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4078] bg-white dark:bg-[#162856] px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1C3268] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
