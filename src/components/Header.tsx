import { useState, useRef, useEffect } from 'react';
import {
  Bell,
  CreditCard,
  Menu,
  X,
  Home,
  Package,
  FileText,
  Layers,
  Activity,
  HelpCircle,
  User,
  Wallet,
  CheckCheck,
  MessageSquare,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react';
import { GigaMartLogo, WhatsAppGlyph } from './BrandLogos';
import { ActiveView, ColorMode, NotificationItem } from '../types';

interface HeaderProps {
  activeView: ActiveView;
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  onNavigate: (view: ActiveView) => void;
  onOpenDeposit: () => void;
  onOpenProfile: () => void;
  onOpenHelp: () => void;
  onOpenWhatsApp: () => void;
  onOpenChat: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  balance: number;
  userName: string;
  onSignOut?: () => void;
}

export function Header({
  activeView,
  colorMode,
  onToggleColorMode,
  onNavigate,
  onOpenDeposit,
  onOpenProfile,
  onOpenHelp,
  onOpenWhatsApp,
  onOpenChat,
  notifications,
  onMarkAllRead,
  balance,
  userName,
  onSignOut,
}: HeaderProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navItems: { id: ActiveView; label: string; icon: typeof Home }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'orders', label: 'Orders', icon: Package },
    { id: 'transactions', label: 'Transactions', icon: FileText },
    { id: 'bulk', label: 'Bulk Orders', icon: Layers },
    { id: 'status', label: 'Network Status', icon: Activity },
  ];

  const handleNavClick = (view: ActiveView) => {
    onNavigate(view);
    setDrawerOpen(false);
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-[#09111f]/95 backdrop-blur-md border-b border-white/[0.06]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center focus-visible:outline-2 focus-visible:outline-offset-4 rounded-lg transition-opacity hover:opacity-90 cursor-pointer"
            aria-label="Go to GigaMart dashboard"
          >
            <GigaMartLogo />
          </button>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* WhatsApp Support Shortcut */}
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                onOpenWhatsApp();
              }}
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center hover:bg-white/[0.07] transition-colors cursor-pointer"
              aria-label="WhatsApp Support"
              title="WhatsApp Support"
            >
              <WhatsAppGlyph className="w-[21px] h-[21px] fill-[#00e676]" />
            </button>

            {/* Live Chat Shortcut */}
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                onOpenChat();
              }}
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-[#a78bfa] hover:bg-white/[0.07] transition-colors cursor-pointer"
              aria-label="Live Support Chat"
              title="Live Support Chat"
            >
              <MessageSquare className="w-[19px] h-[19px]" strokeWidth={1.95} />
            </button>

            {/* Notification Bell */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-200 hover:bg-white/[0.07] transition-colors cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-[20px] h-[20px]" strokeWidth={1.85} />
                {unreadCount > 0 && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#ffc107] ring-2 ring-[#09111f]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-[310px] sm:w-[340px] rounded-2xl bg-[#131d2f] border border-white/10 shadow-2xl shadow-black/50 overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                    <span className="text-sm font-bold text-white">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllRead}
                        className="text-xs font-medium text-[#ffc107] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark read
                      </button>
                    )}
                  </div>
                  <div className="max-h-[300px] overflow-y-auto divide-y divide-white/[0.06]">
                    {notifications.map((item) => (
                      <div
                        key={item.id}
                        className={`px-4 py-3 transition-colors ${
                          item.read ? 'bg-transparent' : 'bg-[#ffc107]/[0.05]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-white">{item.title}</p>
                          <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                            {item.time}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1 leading-relaxed">{item.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Wallet Shortcut */}
            <button
              type="button"
              onClick={onOpenDeposit}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-200 hover:bg-white/[0.07] transition-colors cursor-pointer"
              aria-label="Deposit to wallet"
              title="Deposit to wallet"
            >
              <CreditCard className="w-[20px] h-[20px]" strokeWidth={1.85} />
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

            <div className="w-px h-6 bg-white/15 mx-1" aria-hidden="true" />

            {/* Golden Hamburger Menu Button */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="w-10 h-10 rounded-xl flex items-center justify-center transition-transform active:scale-95 hover:brightness-105 cursor-pointer"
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
              <p className="text-sm font-bold text-white truncate mt-0.5">{userName}</p>
              <div className="mt-3 flex items-center justify-between bg-[#162238] rounded-xl px-3.5 py-2.5 border border-white/[0.07]">
                <div>
                  <p className="text-[11px] text-slate-400">Wallet Balance</p>
                  <p className="text-base font-bold text-[#ffc107] tabular-nums">
                    GHS {balance.toFixed(2)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenDeposit();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#00c853] hover:bg-[#00b248] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  Deposit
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
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                >
                  <User className="w-4 h-4 shrink-0" />
                  <span>Profile Settings</span>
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
