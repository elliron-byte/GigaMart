import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  Crown,
  LogOut,
  Moon,
  RotateCcw,
  Shuffle,
  Sun,
} from 'lucide-react';
import { PROFILE_AVATAR_OPTIONS, ProfileAvatar, VipBadge } from './ProfileAvatar';
import { ColorMode, UserProfile } from '../types';

interface FirebaseUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
}

interface ProfileSettingsViewProps {
  profile: UserProfile;
  isVip?: boolean;
  colorMode: ColorMode;
  onChangeColorMode: (mode: ColorMode) => void;
  onBack: () => void;
  onSave: (profile: UserProfile) => void;
  onSelectAvatar?: (avatarId: string) => void;
  onResetDemoData: () => void;
  firebaseUser?: FirebaseUserSummary | null;
  firebaseAuthBusy?: boolean;
  firebaseSyncError?: string | null;
  onFirebaseSignIn?: () => Promise<void>;
  onFirebaseSignOut?: () => Promise<void>;
}

export function ProfileSettingsView({
  profile,
  isVip = false,
  colorMode,
  onChangeColorMode,
  onBack,
  onSave,
  onSelectAvatar,
  onResetDemoData,
  firebaseUser,
  firebaseAuthBusy = false,
  firebaseSyncError,
  onFirebaseSignIn,
  onFirebaseSignOut,
}: ProfileSettingsViewProps) {
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft((prev) => ({
      ...profile,
      avatarId: profile.avatarId ?? prev.avatarId,
    }));
  }, [profile]);

  const showSavedBanner = (message: string) => {
    setSavedNotice(message);
    window.setTimeout(() => {
      setSavedNotice((current) => (current === message ? null : current));
    }, 3000);
  };

  const handleChooseAvatar = (avatarId: string) => {
    setDraft((prev) => ({ ...prev, avatarId }));
    if (onSelectAvatar) {
      onSelectAvatar(avatarId);
    } else {
      onSave({ ...draft, avatarId });
    }
    showSavedBanner('Profile picture updated!');
  };

  const handleRandomAvatar = () => {
    const currentId = draft.avatarId || 'initials';
    const pool = PROFILE_AVATAR_OPTIONS.filter((opt) => opt.id !== currentId);
    const picked = pool[Math.floor(Math.random() * pool.length)] ?? PROFILE_AVATAR_OPTIONS[0];
    handleChooseAvatar(picked.id);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    showSavedBanner('Profile settings saved!');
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
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <ProfileAvatar avatarId={draft.avatarId} name={draft.name} size="lg" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-extrabold text-white">
                    Profile Settings
                  </h1>
                  {isVip && <VipBadge variant="profile" />}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Manage your profile picture, account details, and appearance
                </p>
              </div>
            </div>
          </div>

          {isVip && (
            <div className="rounded-xl bg-[#ffc107]/12 border border-[#ffc107]/40 px-4 py-3 flex items-center gap-3">
              <span className="w-8 h-8 rounded-lg bg-[#ffc107]/20 border border-[#ffc107]/40 flex items-center justify-center text-[#ffc107] shrink-0">
                <Crown className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#ffc107]">
                  VIP Wholesale Account Active
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  You automatically enjoy live wholesale data prices on your account.
                </p>
              </div>
            </div>
          )}

          {savedNotice && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-4 py-2.5 text-xs font-semibold text-emerald-200 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{savedNotice}</span>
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
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="block text-xs font-semibold text-slate-300">
                  Choose Profile Picture
                </label>
                <button
                  type="button"
                  onClick={handleRandomAvatar}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0c1526] hover:bg-white/[0.08] border border-white/10 text-[11px] font-bold text-slate-200 transition-colors cursor-pointer"
                >
                  <Shuffle className="w-3 h-3 text-[#ffc107]" />
                  Randomize
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {PROFILE_AVATAR_OPTIONS.map((option) => {
                  const selected = (draft.avatarId || 'initials') === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => handleChooseAvatar(option.id)}
                      aria-pressed={selected}
                      className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#ffc107]/15 border-[#ffc107] text-white ring-1 ring-[#ffc107]'
                          : 'bg-[#0c1526] border-white/[0.08] text-slate-300 hover:bg-white/[0.06] hover:border-white/20'
                      }`}
                    >
                      <ProfileAvatar
                        avatarId={option.id}
                        name={draft.name}
                        size="sm"
                      />
                      <span className="text-[11px] font-bold truncate max-w-full">
                        {option.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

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

