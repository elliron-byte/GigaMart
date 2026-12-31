import { useState } from 'react';
import {
  X,
  ChevronDown,
  Send,
  RotateCcw,
  ExternalLink,
  MessageCircle,
  Cloud,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react';
import { ColorMode, UserProfile } from '../types';
import { FAQ_ITEMS } from '../data/catalog';
import { WhatsAppGlyph } from './BrandLogos';

/* ------------------------------ Profile Modal ----------------------------- */
interface FirebaseUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
}

interface ProfileModalProps {
  profile: UserProfile;
  colorMode?: ColorMode;
  onChangeColorMode?: (mode: ColorMode) => void;
  onClose: () => void;
  onSave: (profile: UserProfile) => void;
  onResetDemoData: () => void;
  firebaseUser?: FirebaseUserSummary | null;
  firebaseAuthBusy?: boolean;
  firebaseSyncError?: string | null;
  onFirebaseSignIn?: () => Promise<void>;
  onFirebaseSignOut?: () => Promise<void>;
}

export function ProfileModal({
  profile,
  colorMode = 'dark',
  onChangeColorMode,
  onClose,
  onSave,
  onResetDemoData,
  firebaseUser,
  firebaseAuthBusy = false,
  firebaseSyncError,
  onFirebaseSignIn,
  onFirebaseSignOut,
}: ProfileModalProps) {
  const [draft, setDraft] = useState<UserProfile>(profile);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-[440px] max-h-[92vh] overflow-y-auto rounded-[22px] bg-[#131d2f] border border-white/10 shadow-2xl">
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />
        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-extrabold text-white">Profile Settings</h3>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 cursor-pointer"
              aria-label="Close profile modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mb-4 rounded-xl bg-[#0c1526] border border-white/10 p-3.5">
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
              <div className="grid grid-cols-2 gap-2">
                {(['twi', 'english'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setDraft({ ...draft, greetingStyle: lang })}
                    className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      draft.greetingStyle === lang
                        ? 'bg-[#ffc107] text-[#0c1424] border-[#ffc107]'
                        : 'bg-[#0c1526] text-slate-300 border-white/[0.08]'
                    }`}
                  >
                    {lang === 'twi'
                      ? 'Fante (GigaMart Ma Wo Akwaaba)'
                      : 'English (Gigamart Welcomes You)'}
                  </button>
                ))}
              </div>
            </div>

            {onChangeColorMode && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Appearance
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeColorMode('dark')}
                    className={`py-2 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      colorMode === 'dark'
                        ? 'bg-[#ffc107] text-[#0c1424] border-[#ffc107]'
                        : 'bg-[#0c1526] text-slate-300 border-white/[0.08]'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    Dark Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeColorMode('light')}
                    className={`py-2 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      colorMode === 'light'
                        ? 'bg-[#ffc107] text-[#0c1424] border-[#ffc107]'
                        : 'bg-[#0c1526] text-slate-300 border-white/[0.08]'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    Light Mode
                  </button>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-3">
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
      </div>
    </div>
  );
}

/* ------------------------------- Help Modal ------------------------------- */
interface HelpModalProps {
  onClose: () => void;
}

export function HelpModal({ onClose }: HelpModalProps) {
  const [openIdx, setOpenIdx] = useState<number>(0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-[520px] max-h-[85vh] overflow-y-auto rounded-[22px] bg-[#131d2f] border border-white/10 shadow-2xl">
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />
        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-extrabold text-white">Help & Reseller Guides</h3>
              <p className="text-xs text-slate-400">Quick answers for using GigaMart</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 cursor-pointer"
              aria-label="Close help modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2.5">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openIdx === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-xl bg-[#0c1526] border border-white/[0.08] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                    className="w-full px-4 py-3.5 flex items-center justify-between text-left gap-3 cursor-pointer"
                  >
                    <span className="text-sm font-bold text-white">{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#ffc107] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3.5 text-xs text-slate-300 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-sm font-extrabold cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------- WhatsApp Popover ---------------------------- */
interface WhatsAppPopoverProps {
  onClose: () => void;
}

export function WhatsAppPopover({ onClose }: WhatsAppPopoverProps) {
  return (
    <div className="fixed top-[76px] right-4 sm:right-6 lg:right-8 z-50 w-[300px] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#131d2f] border border-[#00c853]/35 shadow-2xl overflow-hidden">
      <div className="dm-keep-dark bg-[#00c853] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
            <WhatsAppGlyph />
          </div>
          <div>
            <p className="text-sm font-bold text-white">GigaMart WhatsApp</p>
            <p className="text-[11px] text-white/90">Reseller community & alerts</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-white/90 hover:text-white cursor-pointer"
          aria-label="Close WhatsApp popup"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 space-y-3 text-xs text-slate-200">
        <p className="leading-relaxed">
          Join the official GigaMart WhatsApp channel for instant price drops, stock updates, and reseller announcements.
        </p>
        <div className="p-3 rounded-xl bg-[#0c1526] border border-white/[0.08]">
          <p className="font-bold text-[#ffc107]">Alert</p>
          <p className="text-slate-300 mt-0.5">
            MTN Non-Expiry and ATigo bundles are processing at top speed today.
          </p>
        </div>
        <a
          href="https://whatsapp.com"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full py-2.5 rounded-xl bg-[#00c853] hover:bg-[#00b248] text-white text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <MessageCircle className="w-4 h-4" />
          Open WhatsApp Support
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}

/* ----------------------------- Live Chat Panel ---------------------------- */
const SUPPORT_EMAIL = 'ellironforson@icloud.com';

interface LiveChatMessage {
  id: number;
  from: 'agent' | 'user';
  text: string;
  showSupportEmail?: boolean;
}

interface LiveChatPanelProps {
  onClose: () => void;
}

export function LiveChatPanel({ onClose }: LiveChatPanelProps) {
  const [messages, setMessages] = useState<LiveChatMessage[]>([
    {
      id: 1,
      from: 'agent',
      text: 'Hello! Welcome to GigaMart Support. How can we help with your orders or wallet today?',
    },
  ]);
  const [input, setInput] = useState('');

  const sendMessage = (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed) return;
    const nextId = Date.now();
    setMessages((prev) => [...prev, { id: nextId, from: 'user', text: trimmed }]);
    setInput('');

    setTimeout(() => {
      const lower = trimmed.toLowerCase();
      let reply =
        'To speak directly with a GigaMart support agent, please email our customer care team below and we will assist you promptly.';
      let showSupportEmail = true;

      if (
        lower.includes('agent') ||
        lower.includes('human') ||
        lower.includes('person') ||
        lower.includes('representative') ||
        lower.includes('customer care') ||
        lower.includes('speak') ||
        lower.includes('talk to') ||
        lower.includes('contact') ||
        lower.includes('email') ||
        lower.includes('support')
      ) {
        reply =
          'To speak with a GigaMart customer care agent, please email us with your name and order or payment details:';
        showSupportEmail = true;
      } else if (lower.includes('deposit') || lower.includes('momo') || lower.includes('wallet')) {
        reply =
          'To deposit, click the green Deposit Now button on your dashboard and choose Paystack (Card or Mobile Money).';
        showSupportEmail = false;
      } else if (lower.includes('price') || lower.includes('mtn') || lower.includes('rate')) {
        reply =
          'Select any network card (MTN, AirtelTigo, or Telecel) on your dashboard to view the latest available rates and bundles.';
        showSupportEmail = false;
      } else if (lower.includes('bulk')) {
        reply =
          'Open the Bulk tab to check current bulk ordering availability.';
        showSupportEmail = false;
      }

      setMessages((prev) => [
        ...prev,
        { id: nextId + 1, from: 'agent', text: reply, showSupportEmail },
      ]);
    }, 350);
  };

  return (
    <div className="fixed top-[76px] right-4 sm:right-6 lg:right-8 z-50 w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#131d2f] border border-[#4f1bd8]/50 shadow-2xl overflow-hidden flex flex-col max-h-[440px]">
      <div className="dm-keep-dark bg-[#4f1bd8] px-4 py-3 flex items-center justify-between">
        <div>
          <p className="text-sm font-bold text-white">GigaMart Live Chat</p>
          <p className="text-[11px] text-white/85">Quick replies 24/7</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-white/90 hover:text-white cursor-pointer"
          aria-label="Close live chat"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-3.5 py-2 bg-[#0e1729] border-b border-white/[0.08] flex items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-400">Customer care:</span>
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="font-semibold text-[#ffc107] hover:underline truncate"
        >
          {SUPPORT_EMAIL}
        </a>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 text-xs">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[85%] px-3 py-2 rounded-2xl leading-relaxed ${
              m.from === 'user'
                ? 'ml-auto bg-[#ffc107] text-[#0c1424] font-semibold'
                : 'bg-[#0c1526] text-slate-200 border border-white/[0.08]'
            }`}
          >
            <p>{m.text}</p>
            {m.showSupportEmail && (
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="mt-1.5 inline-block font-bold text-[#ffc107] hover:underline break-all"
              >
                {SUPPORT_EMAIL}
              </a>
            )}
          </div>
        ))}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {['Speak to an agent', 'How to deposit?', 'MTN prices', 'Bulk orders'].map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => sendMessage(q)}
              className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-slate-200 cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-2.5 border-t border-white/[0.08] flex items-center gap-2 bg-[#0e1729]"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a message..."
          className="flex-1 px-3 py-2 rounded-xl bg-[#09111f] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:border-[#4f1bd8] focus:outline-none"
        />
        <button
          type="submit"
          className="w-9 h-9 rounded-xl bg-[#4f1bd8] hover:bg-[#4314be] text-white flex items-center justify-center shrink-0 cursor-pointer"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
