import { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  Sun,
  Moon,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import { GigaMartLogo } from './BrandLogos';
import { ColorMode } from '../types';

interface AuthPageProps {
  busy: boolean;
  error: string | null;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  switchToSignupSignal?: number;
  onClearError: () => void;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
  }) => Promise<void>;
  onGoogleSignIn: (mode: 'signin' | 'signup') => Promise<void>;
  onForgotPassword: (email: string) => Promise<boolean>;
}

export function AuthPage({
  busy,
  error,
  colorMode,
  onToggleColorMode,
  switchToSignupSignal = 0,
  onClearError,
  onEmailSignIn,
  onEmailSignUp,
  onGoogleSignIn,
  onForgotPassword,
}: AuthPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  useEffect(() => {
    if (switchToSignupSignal > 0) {
      setMode('signup');
    }
  }, [switchToSignupSignal]);

  const switchMode = (next: 'signin' | 'signup') => {
    setMode(next);
    setLocalError(null);
    setResetNotice(null);
    onClearError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetNotice(null);
    onClearError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setLocalError('Please enter your email address.');
      return;
    }

    if (mode === 'signin') {
      if (!password) {
        setLocalError('Please enter your password.');
        return;
      }
      await onEmailSignIn(trimmedEmail, password);
      return;
    }

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    await onEmailSignUp({
      name: trimmedName,
      email: trimmedEmail,
      phone: phone.replace(/\D/g, '').slice(0, 15),
      password,
    });
  };

  const handleResetClick = async () => {
    setLocalError(null);
    setResetNotice(null);
    onClearError();

    if (!email.trim()) {
      setLocalError('Enter your email address above first so we can send a reset link.');
      return;
    }
    const ok = await onForgotPassword(email.trim());
    if (ok) {
      setResetNotice(`Password reset link sent to ${email.trim()}. Check your inbox or spam folder.`);
    }
  };

  const activeError = localError || error;

  return (
    <div className="min-h-screen bg-[#09111f] text-white flex flex-col">
      <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />

      <div className="w-full max-w-[1060px] mx-auto px-4 sm:px-6 pt-5 flex items-center justify-between gap-4">
        <GigaMartLogo />
        <button
          type="button"
          onClick={onToggleColorMode}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#131d2f] border border-white/10 text-xs font-bold text-slate-200 hover:bg-white/[0.06] transition-colors cursor-pointer"
          aria-label={colorMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {colorMode === 'dark' ? (
            <>
              <Sun className="w-4 h-4 text-[#ffc107]" />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-slate-700" />
              <span>Dark Mode</span>
            </>
          )}
        </button>
      </div>

      <main className="flex-1 w-full max-w-[1060px] mx-auto px-4 sm:px-6 py-6 sm:py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Showcase */}
          <div className="lg:col-span-6 space-y-6">

            <div className="space-y-3">
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white leading-[1.12]">
                Instant Data Bundles &amp;{' '}
                <span className="text-[#ffc107]">Smart Wallet Portal</span>
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-lg">
                Sign in or create your GigaMart account to buy MTN, ATigo &amp; Telecel data
                bundles, verify recipient numbers, and sync your orders and wallet transactions
                across devices.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3 pt-1">
              <div className="rounded-2xl bg-[#111b2d] border border-white/[0.08] p-3.5 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#ffc107]/15 border border-[#ffc107]/30 flex items-center justify-center text-[#ffc107] shrink-0">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-white">Fast Bundle Delivery</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    MTN, ATigo, Telecel &amp; WAEC/BECE Checkers in seconds.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#111b2d] border border-white/[0.08] p-3.5 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-white">Wallet &amp; MoMo Direct</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Pay directly from your wallet or instant Mobile Money checkout.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#111b2d] border border-white/[0.08] p-3.5 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-white">Cloud-Synced Account</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Your orders, deposits, and receipts stay backed up securely.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Auth Card */}
          <div className="lg:col-span-6">
            <div className="w-full max-w-[460px] mx-auto rounded-[24px] bg-[#131d2f] border border-white/10 shadow-2xl shadow-black/40 overflow-hidden">
              <div className="p-5 sm:p-7">
                {/* Mode Switcher */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0b1322] border border-white/[0.08] mb-5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => switchMode('signin')}
                    className={`py-2.5 rounded-lg text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
                      mode === 'signin'
                        ? 'bg-[#ffc107] text-[#0c1424]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => switchMode('signup')}
                    className={`py-2.5 rounded-lg text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-[#ffc107] text-[#0c1424]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <div className="mb-4">
                  <h2 className="text-xl font-extrabold text-white">
                    {mode === 'signin' ? 'Welcome back' : 'Create your account'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {mode === 'signin'
                      ? 'Sign in with your email and password or Google.'
                      : 'Sign up in seconds to start buying data bundles.'}
                  </p>
                </div>

                {activeError && (
                  <div className="mb-4 rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed">
                    {activeError}
                  </div>
                )}

                {resetNotice && (
                  <div className="mb-4 rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-emerald-200 leading-relaxed">
                    {resetNotice}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Full Name
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Kwame Mensah"
                          autoComplete="name"
                          disabled={busy}
                          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none disabled:opacity-60"
                          required
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        autoComplete="email"
                        disabled={busy}
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none disabled:opacity-60"
                        required
                      />
                    </div>
                  </div>

                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Mobile Number <span className="text-slate-500 font-normal">(optional)</span>
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="0241234567"
                          autoComplete="tel"
                          disabled={busy}
                          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none disabled:opacity-60"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-300">Password</label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleResetClick()}
                          className="text-[11px] font-semibold text-[#ffc107] hover:underline cursor-pointer disabled:opacity-50"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                        disabled={busy}
                        className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none disabled:opacity-60"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Confirm Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          autoComplete="new-password"
                          disabled={busy}
                          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none disabled:opacity-60"
                          required
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 rounded-xl bg-[#ffc107] text-[#0c1424] text-sm font-extrabold hover:brightness-105 active:scale-[0.99] transition disabled:opacity-50 cursor-pointer"
                  >
                    {busy
                      ? mode === 'signin'
                        ? 'Signing in...'
                        : 'Creating account...'
                      : mode === 'signin'
                      ? 'Sign In'
                      : 'Create Account'}
                  </button>
                </form>

                {/* Divider */}
                <div className="relative my-5 flex items-center">
                  <div className="flex-1 border-t border-white/10" />
                  <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    or continue with
                  </span>
                  <div className="flex-1 border-t border-white/10" />
                </div>

                {/* Google Sign-In */}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setLocalError(null);
                    setResetNotice(null);
                    onClearError();
                    void onGoogleSignIn(mode);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white text-[#111827] border border-white/15 hover:bg-slate-100 active:scale-[0.99] transition text-sm font-bold flex items-center justify-center gap-2.5 shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 shrink-0" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>
                <p className="mt-2.5 text-center text-[11px] text-slate-400">
                  {mode === 'signin'
                    ? 'Only registered accounts can continue with Google here. New? Switch to Create Account.'
                    : 'Create your account with the form above or register with Google.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
