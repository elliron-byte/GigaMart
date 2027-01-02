import { useState } from 'react';
import {
  Bell,
  CreditCard,
  Menu,
  X,
  Home,
  Package,
  FileText,
  Layers,
  HelpCircle,
  User,
  Wallet,
  MessageSquare,
  LogOut,
  Sun,
  Moon,
  ShieldCheck,
  SearchCheck,
  Crown,
  Lock,
} from 'lucide-react';
import { GigaMartLogo, WhatsAppGlyph } from './BrandLogos';
import { ProfileAvatar, VipBadge } from './ProfileAvatar';
import { ActiveView, ColorMode, NotificationItem } from '../types';

interface HeaderProps {
  activeView: ActiveView;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onNavigate: (view: ActiveView) => void;
  onOpenDeposit: () => void;
  onOpenProfile: () => void;
  onOpenVerifyNumber: () => void;
  onOpenHelp: () => void;
  onOpenWhatsApp: () => void;
  notifications: NotificationItem[];
  balance: number;
  userName: string;
  isVip?: boolean;
  avatarId?: string;
  onSignOut?: () => void;
  depositsFrozen?: boolean;
}

const INFO_VIEW_IDS: ActiveView[] = [
  'about',
  'faqs',
  'terms',
  'privacy',
  'refund-policy',
];

const MENU_NETWORKS: {
  id: 'mtn' | 'atigo' | 'telecel';
  label: string;
  subLabel: string;
  image: string;
}[] = [
  {
    id: 'mtn',
    label: 'MTN',
    subLabel: 'Non-Expiry Bundles',
    image: '/assets/aistudio/IMG-20261221-WA0028_8acbe4fd.jpg',
  },
  {
    id: 'atigo',
    label: 'ATigo',
    subLabel: 'AT iShare Bundles',
    image: '/assets/aistudio/IMG-20261221-WA0025_795dcf71.jpg',
  },
  {
    id: 'telecel',
    label: 'Telecel',
    subLabel: '60-Day Rollover',
    image: '/assets/aistudio/IMG-20261221-WA0029_4d287d38.jpg',
  },
];

export function Header({
  activeView,
  colorMode,
  onToggleColorMode,
  onNavigate,
  onOpenDeposit,
  onOpenProfile,
  onOpenVerifyNumber,
  onOpenHelp,
  onOpenWhatsApp,
  notifications,
  balance,
  userName,
  isVip = false,
  avatarId,
  onSignOut,
  depositsFrozen = false,
}: HeaderProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const isInfoActive = INFO_VIEW_IDS.includes(activeView);

  const navItems: { id: ActiveView; label: string; icon: typeof Home }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'orders', label: 'Orders', icon: Package },
    { id: 'transactions', label: 'Transactions', icon: FileText },
    { id: 'bulk', label: 'Bulk Orders', icon: Layers },
  ];

  const handleNavClick = (view: ActiveView) => {
    onNavigate(view);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-[#09111f]/95 backdrop-blur-md border-b border-white/[0.06]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="flex items-center focus-visible:outline-2 focus-visible:outline-offset-4 rounded-lg transition-opacity hover:opacity-90 cursor-pointer shrink-0"
            aria-label="Go to GigaMart dashboard"
          >
            <GigaMartLogo />
          </button>

          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            {/* WhatsApp Support Shortcut */}
            <button
              type="button"
              onClick={onOpenWhatsApp}
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center hover:bg-white/[0.07] transition-colors cursor-pointer"
              aria-label="WhatsApp Support"
              title="WhatsApp Support"
            >
              <WhatsAppGlyph className="w-[20px] h-[20px] fill-[#00e676]" />
            </button>

            {/* Live Chat Page Shortcut */}
            <button
              type="button"
              onClick={() => handleNavClick('chat')}
              className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                activeView === 'chat'
                  ? 'bg-[#4f1bd8]/25 text-[#c4b5fd]'
                  : 'text-[#a78bfa] hover:bg-white/[0.07]'
              }`}
              aria-label="Live Support Chat"
              title="Live Support Chat"
              aria-current={activeView === 'chat' ? 'page' : undefined}
            >
              <MessageSquare className="w-[19px] h-[19px]" strokeWidth={1.95} />
            </button>

            {/* Notifications Page Shortcut */}
            <button
              type="button"
              onClick={() => handleNavClick('notifications')}
              className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                activeView === 'notifications'
                  ? 'bg-white/[0.12] text-[#ffc107]'
                  : 'text-slate-200 hover:bg-white/[0.07]'
              }`}
              aria-label="Notifications"
              title="Notifications"
              aria-current={activeView === 'notifications' ? 'page' : undefined}
            >
              <Bell className="w-[19px] h-[19px]" strokeWidth={1.85} />
              {unreadCount > 0 && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#ffc107] ring-2 ring-[#09111f]" />
              )}
            </button>

            {/* Single Info & Policies Icon (About, FAQs, Terms, Privacy, Returns & Refunds) */}
            <button
              type="button"
              onClick={() => handleNavClick('about')}
              className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                isInfoActive
                  ? 'bg-white/[0.12] text-[#ffc107]'
                  : 'text-slate-200 hover:bg-white/[0.07]'
              }`}
              aria-label="Info & Policies (About, FAQs, Terms, Privacy, Returns & Refunds)"
              title="Info & Policies"
              aria-current={isInfoActive ? 'page' : undefined}
            >
              <ShieldCheck className="w-[19px] h-[19px]" strokeWidth={1.9} />
            </button>

            {/* Wallet Shortcut */}
            <button
              type="button"
              disabled={depositsFrozen}
              onClick={depositsFrozen ? undefined : onOpenDeposit}
              className={`hidden sm:flex w-9 h-9 sm:w-10 sm:h-10 rounded-xl items-center justify-center transition-colors ${
                depositsFrozen
                  ? 'text-slate-500 opacity-60 cursor-not-allowed'
                  : 'text-slate-200 hover:bg-white/[0.07] cursor-pointer'
              }`}
              aria-label={depositsFrozen ? 'Deposits temporarily frozen' : 'Deposit to wallet'}
              title={depositsFrozen ? 'Deposits temporarily frozen' : 'Deposit to wallet'}
            >
              {depositsFrozen ? (
                <Lock className="w-[18px] h-[18px]" strokeWidth={2} />
              ) : (
                <CreditCard className="w-[19px] h-[19px]" strokeWidth={1.85} />
              )}
            </button>

            {/* Dark / Light Mode Toggle */}
            <button
              type="button"
              onClick={onToggleColorMode}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-200 hover:bg-white/[0.07] transition-colors cursor-pointer"
              aria-label={colorMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={colorMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {colorMode === 'dark' ? (
                <Sun className="w-[19px] h-[19px] text-[#ffc107]" strokeWidth={1.95} />
              ) : (
                <Moon className="w-[19px] h-[19px] text-slate-700" strokeWidth={1.95} />
              )}
            </button>

            <div className="w-px h-6 bg-white/15 mx-0.5 sm:mx-1" aria-hidden="true" />

            {/* Golden Hamburger Menu Button */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center transition-transform active:scale-95 hover:brightness-105 cursor-pointer"
              style={{ backgroundColor: 'var(--dm-accent-solid)', color: 'var(--dm-accent-ink)' }}
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" strokeWidth={2.4} />
            </button>
          </div>
        </div>
      </header>

      {/* Slide-over Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-full max-w-[300px] h-full bg-[#0e1729] border-l border-white/10 shadow-2xl flex flex-col">
            <div className="px-5 h-[68px] border-b border-white/[0.08] flex items-center justify-between">
              <GigaMartLogo />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:bg-white/10 cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-4 border-b border-white/[0.08]">
              <p className="text-xs text-slate-400 font-medium">Signed in as</p>
              <div className="mt-1.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ProfileAvatar avatarId={avatarId} name={userName} size="sm" />
                  <p className="text-sm font-bold text-white truncate">{userName}</p>
                </div>
                {isVip && <VipBadge variant="compact" />}
              </div>
              <div className="mt-3 flex items-center justify-between bg-[#162238] rounded-xl px-3.5 py-2.5 border border-white/[0.07]">
                <div>
                  <p className="text-[11px] text-slate-400">Wallet Balance</p>
                  <p className="text-base font-bold text-[#ffc107] tabular-nums">
                    GHS {balance.toFixed(2)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={depositsFrozen}
                  onClick={() => {
                    if (depositsFrozen) return;
                    setDrawerOpen(false);
                    onOpenDeposit();
                  }}
                  title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Deposit to wallet'}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                    depositsFrozen
                      ? 'bg-slate-600/60 text-slate-300 cursor-not-allowed opacity-75'
                      : 'bg-[#00c853] hover:bg-[#00b248] text-white cursor-pointer'
                  }`}
                >
                  {depositsFrozen ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      Frozen
                    </>
                  ) : (
                    <>
                      <Wallet className="w-3.5 h-3.5" />
                      Deposit
                    </>
                  )}
                </button>
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {navItems.map(({ id, label, icon: Icon }) => {
                const isActive = activeView === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNavClick(id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                      isActive ? '' : 'text-slate-200 hover:bg-white/[0.06]'
                    }`}
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--dm-accent-solid)',
                            color: 'var(--dm-accent-ink)',
                          }
                        : undefined
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}

              {/* Networks Section: MTN, ATigo, Telecel */}
              <div className="pt-3 mt-3 border-t border-white/[0.08] space-y-1">
                <p className="px-3.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Networks
                </p>
                {MENU_NETWORKS.map((net) => {
                  const isActive = activeView === net.id;
                  return (
                    <button
                      key={net.id}
                      type="button"
                      onClick={() => handleNavClick(net.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                        isActive ? '' : 'text-slate-200 hover:bg-white/[0.06]'
                      }`}
                      style={
                        isActive
                          ? {
                              backgroundColor: 'var(--dm-accent-solid)',
                              color: 'var(--dm-accent-ink)',
                            }
                          : undefined
                      }
                    >
                      <img
                        src={net.image}
                        alt={net.label}
                        className="w-7 h-7 rounded-lg object-cover shrink-0 shadow-sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold leading-tight">{net.label}</p>
                        <p
                          className={`text-[11px] leading-tight mt-0.5 ${
                            isActive ? 'opacity-80' : 'text-slate-400'
                          }`}
                        >
                          {net.subLabel}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 mt-3 border-t border-white/[0.08] space-y-1">
                <button
                  type="button"
                  onClick={() => handleNavClick('notifications')}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    activeView === 'notifications'
                      ? ''
                      : 'text-slate-200 hover:bg-white/[0.06]'
                  }`}
                  style={
                    activeView === 'notifications'
                      ? {
                          backgroundColor: 'var(--dm-accent-solid)',
                          color: 'var(--dm-accent-ink)',
                        }
                      : undefined
                  }
                >
                  <span className="flex items-center gap-3">
                    <Bell className="w-4 h-4 shrink-0" />
                    <span>Notifications</span>
                  </span>
                  {unreadCount > 0 && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#ffc107] text-[#0c1424] tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('chat')}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    activeView === 'chat'
                      ? ''
                      : 'text-slate-200 hover:bg-white/[0.06]'
                  }`}
                  style={
                    activeView === 'chat'
                      ? {
                          backgroundColor: 'var(--dm-accent-solid)',
                          color: 'var(--dm-accent-ink)',
                        }
                      : undefined
                  }
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>Live Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('about')}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    isInfoActive
                      ? ''
                      : 'text-slate-200 hover:bg-white/[0.06]'
                  }`}
                  style={
                    isInfoActive
                      ? {
                          backgroundColor: 'var(--dm-accent-solid)',
                          color: 'var(--dm-accent-ink)',
                        }
                      : undefined
                  }
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Info &amp; Policies</span>
                </button>
              </div>

              <div className="pt-3 mt-3 border-t border-white/[0.08] space-y-1">
                <button
                  type="button"
                  onClick={onToggleColorMode}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="flex items-center gap-3">
                    {colorMode === 'dark' ? (
                      <Sun className="w-4 h-4 shrink-0 text-[#ffc107]" />
                    ) : (
                      <Moon className="w-4 h-4 shrink-0" />
                    )}
                    <span>{colorMode === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white/[0.08] text-slate-300">
                    {colorMode === 'dark' ? 'Dark' : 'Light'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenProfile();
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    activeView === 'profile'
                      ? ''
                      : 'text-slate-200 hover:bg-white/[0.06]'
                  }`}
                  style={
                    activeView === 'profile'
                      ? {
                          backgroundColor: 'var(--dm-accent-solid)',
                          color: 'var(--dm-accent-ink)',
                        }
                      : undefined
                  }
                >
                  <User className="w-4 h-4 shrink-0" />
                  <span>Profile Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenVerifyNumber();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                >
                  <SearchCheck className="w-4 h-4 shrink-0" />
                  <span>Verify Number</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('subscriptions')}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    activeView === 'subscriptions'
                      ? ''
                      : 'text-slate-200 hover:bg-white/[0.06]'
                  }`}
                  style={
                    activeView === 'subscriptions'
                      ? {
                          backgroundColor: 'var(--dm-accent-solid)',
                          color: 'var(--dm-accent-ink)',
                        }
                      : undefined
                  }
                >
                  <Crown className="w-4 h-4 shrink-0" />
                  <span>Subscriptions</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenHelp();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4 shrink-0" />
                  <span>Need Help & Guides</span>
                </button>
                {onSignOut && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onSignOut();
                    }}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Sign Out</span>
                  </button>
                )}
              </div>
            </nav>

            <div className="px-5 py-3.5 border-t border-white/[0.08] text-xs text-slate-400">
              GigaMart Ghana · Instant 24/7 Portal
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
