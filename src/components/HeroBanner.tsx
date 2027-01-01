import { useState, useRef, useEffect } from 'react';
import {
  Palette,
  CreditCard,
  Box,
  FileText,
  Layers,
  Zap,
  Shield,
  Wifi,
  GraduationCap,
  ChevronRight,
  Check,
  SearchCheck,
  Crown,
  Lock,
} from 'lucide-react';
import { AccentTheme, ActiveView, UserProfile } from '../types';

interface HeroBannerProps {
  profile: UserProfile;
  theme: AccentTheme;
  onChangeTheme: (theme: AccentTheme) => void;
  onOpenDeposit: () => void;
  onNavigate: (view: ActiveView) => void;
  onOpenVerifyNumber: () => void;
  onOpenHelp: () => void;
  depositsFrozen?: boolean;
}

const THEME_OPTIONS: { id: AccentTheme; label: string; swatch: string }[] = [
  { id: 'gold', label: 'Gold', swatch: '#ffb300' },
  { id: 'pink', label: 'Pink', swatch: '#ec4899' },
  { id: 'rose', label: 'Rose', swatch: '#fb7185' },
  { id: 'crimson', label: 'Red', swatch: '#ef4444' },
  { id: 'orange', label: 'Orange', swatch: '#f97316' },
  { id: 'purple', label: 'Purple', swatch: '#a855f7' },
  { id: 'indigo', label: 'Indigo', swatch: '#6366f1' },
  { id: 'ocean', label: 'Blue', swatch: '#0ea5e9' },
  { id: 'cyan', label: 'Cyan', swatch: '#06b6d4' },
  { id: 'teal', label: 'Teal', swatch: '#14b8a6' },
  { id: 'emerald', label: 'Emerald', swatch: '#10b981' },
  { id: 'lime', label: 'Lime', swatch: '#84cc16' },
];

export function HeroBanner({
  profile,
  theme,
  onChangeTheme,
  onOpenDeposit,
  onNavigate,
  onOpenVerifyNumber,
  onOpenHelp,
  depositsFrozen = false,
}: HeroBannerProps) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const paletteRef = useRef<HTMLDivElement>(null);

  const handlePaletteClick = () => {
    setPaletteOpen((prev) => !prev);
  };

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (paletteRef.current && !paletteRef.current.contains(e.target as Node)) {
        setPaletteOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const primaryGreeting =
    profile.greetingStyle === 'english'
      ? 'Gigamart Welcomes You'
      : 'GigaMart Ma Wo Akwaaba';

  const secondaryGreeting =
    profile.greetingStyle === 'english'
      ? 'Welcome back to GigaMart'
      : 'Fast, reliable data bundles 24/7';

  return (
    <section className="dm-accent-banner dm-keep-dark rounded-[18px] px-4 py-4 sm:px-6 sm:py-5 shadow-xl shadow-black/25">
      {/* Top Row: Greeting & Circular Action Icons */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[20px] sm:text-[26px] font-extrabold tracking-tight text-white leading-tight">
            {primaryGreeting}
          </h1>
          <p className="text-[13px] sm:text-[14.5px] font-medium text-white/95 mt-0.5">
            {secondaryGreeting}
          </p>
          <div className="mt-2">
            <span className="inline-block bg-black text-white border border-white/80 rounded-full px-3 py-0.5 text-[11px] font-bold tracking-tight">
              Where Resellers Meet
            </span>
          </div>
        </div>

        {/* Right Circular Palette Icon Only */}
        <div className="flex items-center shrink-0">
          <div className="relative" ref={paletteRef}>
            <button
              type="button"
              onClick={handlePaletteClick}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#152033]/90 hover:bg-[#1e2636] border border-white/15 flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-md"
              aria-label="Change dashboard accent theme"
              title="Change app colour"
            >
              <Palette className="w-[18px] h-[18px]" style={{ color: 'var(--dm-accent-solid)' }} />
            </button>

            {paletteOpen && (
              <div className="absolute right-0 mt-2 w-[264px] rounded-2xl bg-[#131d2f] border border-white/15 shadow-2xl p-3 z-30">
                <p className="px-1 pb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  Choose App Theme Colour
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {THEME_OPTIONS.map((opt) => {
                    const active = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          onChangeTheme(opt.id);
                          setPaletteOpen(false);
                        }}
                        className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                          active
                            ? 'bg-white/10 border-white/40 text-white'
                            : 'bg-[#0c1526] border-white/[0.06] text-slate-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span
                          className="w-6 h-6 rounded-full flex items-center justify-center ring-2 ring-white/25 shadow-sm"
                          style={{ backgroundColor: opt.swatch }}
                        >
                          {active && <Check className="w-3.5 h-3.5 text-white drop-shadow" strokeWidth={3} />}
                        </span>
                        <span className="truncate max-w-full">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Action Buttons Row */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        <button
          type="button"
          disabled={depositsFrozen}
          onClick={depositsFrozen ? undefined : onOpenDeposit}
          title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Deposit funds to wallet'}
          className={`w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-[13px] font-bold shadow-sm shadow-black/15 transition-all whitespace-nowrap ${
            depositsFrozen
              ? 'bg-slate-600/70 text-slate-300 border border-slate-500/40 cursor-not-allowed opacity-75'
              : 'bg-[#00c853] hover:bg-[#00b248] text-white active:scale-[0.98] cursor-pointer'
          }`}
        >
          {depositsFrozen ? (
            <>
              <Lock className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
              Deposits Frozen
            </>
          ) : (
            <>
              <CreditCard className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
              Deposit Now
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#162135] hover:bg-[#1e2d48] text-[13px] font-bold shadow-sm transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
          style={{ color: 'var(--dm-accent-solid)' }}
        >
          <Box className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
          Orders
        </button>

        <button
          type="button"
          onClick={() => onNavigate('transactions')}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#162135] hover:bg-[#1e2d48] text-[13px] font-bold shadow-sm transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
          style={{ color: 'var(--dm-accent-solid)' }}
        >
          <FileText className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
          Transactions
        </button>

        <button
          type="button"
          onClick={() => onNavigate('bulk')}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#162135] hover:bg-[#1e2d48] text-[13px] font-bold shadow-sm transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
          style={{ color: 'var(--dm-accent-solid)' }}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
          Bulk
        </button>

        <button
          type="button"
          onClick={onOpenVerifyNumber}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#162135] hover:bg-[#1e2d48] text-[13px] font-bold shadow-sm transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
          style={{ color: 'var(--dm-accent-solid)' }}
        >
          <SearchCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2.1} />
          Verify Number
        </button>

        <button
          type="button"
          onClick={() => onNavigate('subscriptions')}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#162135] hover:bg-[#1e2d48] text-[13px] font-bold shadow-sm transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
          style={{ color: 'var(--dm-accent-solid)' }}
        >
          <Crown className="w-3.5 h-3.5 shrink-0" strokeWidth={2.1} />
          Subscriptions
        </button>
      </div>

      {/* Bottom Trust Row & Need Help Button */}
      <div className="mt-4 pt-3 border-t border-white/25 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-4 text-[12.5px] font-semibold text-white/95">
          <span className="inline-flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5" strokeWidth={2.2} />
            Instant
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" strokeWidth={2.2} />
            Secure
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Wifi className="w-3.5 h-3.5" strokeWidth={2.2} />
            24/7
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenHelp}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/15 hover:bg-black/25 text-white text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <GraduationCap className="w-3.5 h-3.5" />
          Need Help
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  );
}
