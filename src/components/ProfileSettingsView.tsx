import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  LogOut,
  Moon,
  RotateCcw,
  Sun,
  User,
} from 'lucide-react';
import { ColorMode, UserProfile } from '../types';

interface FirebaseUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
}

interface ProfileSettingsViewProps {
  profile: UserProfile;
  colorMode: ColorMode;
  onChangeColorMode: (mode: ColorMode) => void;
  onBack: () => void;
  onSave: (profile: UserProfile) => void;
  onResetDemoData: () => void;
  firebaseUser?: FirebaseUserSummary | null;
  firebaseAuthBusy?: boolean;
  firebaseSyncError?: string | null;
  onFirebaseSignIn?: () => Promise<void>;
  onFirebaseSignOut?: () => Promise<void>;
}

export function ProfileSettingsView({
  profile,
  colorMode,
  onChangeColorMode,
  onBack,
  onSave,
  onResetDemoData,
  firebaseUser,
  firebaseAuthBusy = false,
  firebaseSyncError,
  onFirebaseSignIn,
  onFirebaseSignOut,
}: ProfileSettingsViewProps) {
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(profile);
  }, [profile]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div className="max-w-[640px] mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#141d2e] hover:bg-white/[0.08] border border-white/[0.08] text-[13.5px] font-semibold text-slate-200 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </button>
      </div>

      <section className="rounded-[22px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-xl shadow-black/25">
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#ffc107]/15 border border-[#ffc107]/30 flex items-center justify-center text-[#ffc107] shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-white">
                Profile Settings
              </h1>
              <p className="text-xs text-slate-400">
                Manage your account details, greeting language, and appearance
              </p>
            </div>
          </div>

          {savedNotice && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-4 py-2.5 text-xs font-semibold text-emerald-200 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>Profile settings saved!</span>
            </div>
          )}

          <div className="rounded-xl bg-[#0c1526] border border-white/10 p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#ffc107]/15 border border-[#ffc107]/30 flex items-center justify-center text-[#ffc107] shrink-0">
                  <Cloud className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">Cloud Sync (Firebase)</div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {firebaseUser
                      ? firebaseUser.email || firebaseUser.displayName || 'Connected account'
                      : 'Sign in with Google to sync orders & profile'}
                  </div>
                </div>
              </div>

              {firebaseUser ? (
                <button
                  type="button"
                  disabled={firebaseAuthBusy}
                  onClick={() => void onFirebaseSignOut?.()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-xs font-bold text-slate-200 disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  disabled={firebaseAuthBusy}
                  onClick={() => void onFirebaseSignIn?.()}
                  className="px-3 py-1.5 rounded-lg bg-[#ffc107] text-[#0c1424] text-xs font-extrabold hover:brightness-105 disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  {firebaseAuthBusy ? 'Connecting...' : 'Sign in with Google'}
                </button>
              )}
            </div>

            {firebaseSyncError && (
              <div className="mt-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 px-2.5 py-2 text-[11px] text-rose-200 break-words">
                {firebaseSyncError}
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Display Name
              </label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white focus:border-[#ffc107] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Default Phone Number
              </label>
              <input
                type="tel"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                placeholder="0241234567"
                className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white focus:border-[#ffc107] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Greeting Language
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(['twi', 'english'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setDraft({ ...draft, greetingStyle: lang })}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border cursor-pointer text-center ${
                      draft.greetingStyle === lang
                        ? 'bg-[#ffc107] text-[#0c1424] border-[#ffc107]'
                        : 'bg-[#0c1526] text-slate-300 border-white/[0.08] hover:bg-white/[0.06]'
                    }`}
                  >
                    {lang === 'twi'
                      ? 'Fante (GigaMart Ma Wo Akwaaba)'
                      : 'English (Gigamart Welcomes You)'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Appearance
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeColorMode('dark')}
                  className={`py-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    colorMode === 'dark'
                      ? 'bg-[#ffc107] text-[#0c1424] border-[#ffc107]'
                      : 'bg-[#0c1526] text-slate-300 border-white/[0.08] hover:bg-white/[0.06]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  Dark Mode
                </button>
                <button
                  type="button"
                  onClick={() => onChangeColorMode('light')}
                  className={`py-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    colorMode === 'light'
                      ? 'bg-[#ffc107] text-[#0c1424] border-[#ffc107]'
                      : 'bg-[#0c1526] text-slate-300 border-white/[0.08] hover:bg-white/[0.06]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  Light Mode
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={onResetDemoData}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300 hover:text-rose-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Wallet & Orders
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-sm font-extrabold hover:brightness-105 cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
