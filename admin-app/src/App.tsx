import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  Copy,
  Database,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { AdminPanelView } from './components/AdminPanelView';
import { GigaMartLogo } from './components/BrandLogos';
import {
  checkIsFirebaseAdmin,
  formatFirebaseAuthError,
  signInWithEmailAccount,
  signInWithGoogleAccount,
  signOutFirebaseAccount,
  subscribeFirebaseAuth,
} from './lib/firebaseSync';

export function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [copiedUid, setCopiedUid] = useState(false);

  const verifyAdminRole = useCallback(async (user: User | null) => {
    if (!user) {
      setIsAdmin(false);
      setCheckingAdmin(false);
      return;
    }
    setCheckingAdmin(true);
    try {
      const ok = await checkIsFirebaseAdmin(user.uid);
      setIsAdmin(ok);
    } finally {
      setCheckingAdmin(false);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeFirebaseAuth((user) => {
      setAuthUser(user);
      setAuthReady(true);
      setAuthError('');
      void verifyAdminRole(user);
    });
    return () => unsub();
  }, [verifyAdminRole]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signInWithGoogleAccount();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err, 'Google sign-in failed.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim() || !passwordInput) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      await signInWithEmailAccount(emailInput, passwordInput);
      setPasswordInput('');
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err, 'Email sign-in failed.'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signOutFirebaseAccount();
      setIsAdmin(false);
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#09111f] text-slate-100">
      <div className="h-1 dm-rainbow-strip shrink-0" aria-hidden="true" />

      <header className="border-b border-white/[0.08] bg-[#0c1424]/95 backdrop-blur-md">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <GigaMartLogo size="sm" />
            <div className="hidden sm:block border-l border-white/10 pl-3 min-w-0">
              <p className="text-xs font-extrabold tracking-wide text-white truncate">
                Admin Portal
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                Live Storefront Control
              </p>
            </div>
          </div>

          {authUser && (
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="hidden sm:inline-block text-xs text-slate-400 truncate max-w-[220px]">
                {authUser.email || authUser.uid}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-bold text-slate-200 disabled:opacity-50 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-6">
        {!authReady || checkingAdmin ? (
          <div className="max-w-[440px] mx-auto py-16 text-center">
            <Loader2 className="w-7 h-7 animate-spin mx-auto text-[#ffc107]" />
            <p className="text-sm text-slate-400 mt-3">
              {!authReady ? 'Connecting to Firebase...' : 'Verifying administrator access...'}
            </p>
          </div>
        ) : !authUser ? (
          <div className="max-w-[440px] mx-auto py-6 sm:py-10">
            <section className="rounded-[22px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-2xl">
              <div className="h-1.5 dm-rainbow-strip" aria-hidden="true" />
              <div className="p-6 space-y-5">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#ffc107]/15 border border-[#ffc107]/30 flex items-center justify-center text-[#ffc107] shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="text-xl font-extrabold text-white">
                      Connect Firebase Admin
                    </h1>
                    <p className="text-xs text-slate-400">
                      Sign in with your authorized Firebase admin account to manage orders,
                      pricing, and live support.
                    </p>
                  </div>
                </div>

                {authError && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{authError}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 text-[#0c1424] text-sm font-extrabold flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer transition-colors"
                >
                  {authBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                      />
                    </svg>
                  )}
                  <span>Sign in with Google</span>
                </button>

                <div className="pt-1 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setShowEmailForm((prev) => !prev)}
                    className="w-full text-center text-xs font-semibold text-slate-400 hover:text-white cursor-pointer py-1"
                  >
                    {showEmailForm ? 'Hide Email & Password sign-in' : 'Or sign in with Email & Password'}
                  </button>

                  {showEmailForm && (
                    <form onSubmit={handleEmailSignIn} className="space-y-3 mt-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Admin Email
                        </label>
                        <input
                          type="email"
                          autoComplete="email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          placeholder="admin@example.com"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Firebase Account Password
                        </label>
                        <input
                          type="password"
                          autoComplete="current-password"
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder="Enter Firebase password"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                          required
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full py-2.5 rounded-xl bg-[#ffc107] hover:brightness-105 text-[#0c1424] text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                      >
                        {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                        Sign In with Email
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </section>
          </div>
        ) : !isAdmin ? (
          <div className="max-w-[520px] mx-auto py-6 sm:py-10">
            <section className="rounded-[22px] bg-[#141d2e] border border-amber-500/30 overflow-hidden shadow-2xl">
              <div className="h-1.5 dm-rainbow-strip" aria-hidden="true" />
              <div className="p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-300 shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="text-lg font-extrabold text-white">
                      Admin Access Not Enabled for This Account
                    </h1>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Signed in as{' '}
                      <span className="text-slate-200 font-semibold">
                        {authUser.email || authUser.uid}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0c1526] border border-white/10 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Your Firebase UID
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(authUser.uid);
                        setCopiedUid(true);
                        window.setTimeout(() => setCopiedUid(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white cursor-pointer"
                    >
                      {copiedUid ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy UID
                        </>
                      )}
                    </button>
                  </div>
                  <p className="font-mono text-xs text-amber-200 break-all">{authUser.uid}</p>
                </div>

                <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 text-xs text-amber-100/90 space-y-1.5 leading-relaxed">
                  <p className="font-bold text-amber-200 flex items-center gap-1.5">
                    <Database className="w-4 h-4 shrink-0" />
                    How to grant admin access in Firebase Console:
                  </p>
                  <p>
                    1. Open Firestore Database and create a document in the{' '}
                    <span className="font-mono text-white font-semibold">admins</span> collection
                    whose Document ID is your UID above, with field{' '}
                    <span className="font-mono text-white font-semibold">role: &quot;admin&quot;</span>.
                  </p>
                  <p>
                    2. Make sure your latest <span className="font-mono text-white">firestore.rules</span>{' '}
                    are published, then click <strong>Recheck Access</strong> below.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void verifyAdminRole(authUser)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#ffc107] hover:brightness-105 text-[#0c1424] text-xs font-extrabold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Recheck Access
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-bold text-slate-200 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Use Another Account
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : (
          <AdminPanelView hideBackButton />
        )}
      </main>

      <footer className="border-t border-white/[0.06] py-5 text-center text-xs text-slate-500">
        &copy; 2026 GigaMart Ghana. All rights reserved.
      </footer>
    </div>
  );
}

export default App;
