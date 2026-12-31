import { useEffect, useState } from 'react';
import { ArrowLeft, Bell, CheckCheck, CheckCircle2 } from 'lucide-react';
import { NotificationItem } from '../types';
import { formatRelativeTime } from '../lib/timeAgo';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  onBack: () => void;
  onMarkAllRead: () => void;
  onMarkOneRead: (id: string) => void;
}

export function NotificationsView({
  notifications,
  onBack,
  onMarkAllRead,
  onMarkOneRead,
}: NotificationsViewProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const interval = window.setInterval(tick, 15_000);
    const onVisibility = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="max-w-[820px] mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#141d2e] hover:bg-white/[0.08] border border-white/[0.08] text-[13.5px] font-semibold text-slate-200 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </button>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-bold text-[#ffc107] transition-colors cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      <section className="rounded-[22px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-xl shadow-black/25">
        <div className="h-1.5 dm-rainbow-strip" aria-hidden="true" />

        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
            <div className="flex items-center gap-3">
              <span
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--dm-accent-solid)',
                  color: 'var(--dm-accent-ink)',
                }}
                aria-hidden="true"
              >
                <Bell className="w-5 h-5" />
              </span>
              <div>
                <h1 className="text-[20px] sm:text-[24px] font-extrabold text-white tracking-tight leading-tight">
                  Notifications
                </h1>
                <p className="text-xs sm:text-[13px] text-slate-400 mt-0.5">
                  {unreadCount > 0
                    ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}`
                    : 'You are all caught up'}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0c1526] border border-white/[0.08]">
              {(['all', 'unread'] as const).map((tab) => {
                const active = filter === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'text-[#0c1424]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--dm-accent-solid)',
                            color: 'var(--dm-accent-ink)',
                          }
                        : undefined
                    }
                  >
                    {tab === 'all'
                      ? `All (${notifications.length})`
                      : `Unread (${unreadCount})`}
                  </button>
                );
              })}
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] px-6 py-12 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-white/[0.06] flex items-center justify-center mx-auto text-slate-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-white">
                {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              </p>
              <p className="text-xs text-slate-400 max-w-[320px] mx-auto">
                {filter === 'unread'
                  ? 'Everything has been read. Switch to All to review past updates.'
                  : 'Order updates, deposit alerts, and announcements will appear here.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visible.map((item) => {
                const relativeLabel = item.createdAt
                  ? formatRelativeTime(item.createdAt, nowMs)
                  : item.time;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (!item.read) onMarkOneRead(item.id);
                    }}
                    className={`w-full text-left rounded-2xl p-4 sm:p-5 border transition-colors ${
                      item.read
                        ? 'bg-[#0c1526] border-white/[0.07] hover:border-white/15 cursor-default'
                        : 'bg-[#ffc107]/[0.06] border-[#ffc107]/30 hover:border-[#ffc107]/50 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 ${
                          item.read ? 'bg-slate-600' : 'bg-[#ffc107]'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <p className="text-sm sm:text-[15px] font-bold text-white leading-snug">
                              {item.title}
                            </p>
                            {item.source === 'admin' && (
                              <span className="px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-[10px] font-bold text-sky-300 uppercase tracking-wide">
                                Announcement
                              </span>
                            )}
                          </div>
                          <span
                            className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0 tabular-nums"
                            title={item.createdAt ? new Date(item.createdAt).toLocaleString() : undefined}
                          >
                            {relativeLabel}
                          </span>
                        </div>
                        <p className="text-xs sm:text-[13.5px] text-slate-300 mt-1.5 leading-relaxed whitespace-pre-wrap">
                          {item.message}
                        </p>
                        {!item.read && (
                          <p className="text-[11px] font-semibold text-[#ffc107] mt-2">
                            Tap to mark as read
                          </p>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
