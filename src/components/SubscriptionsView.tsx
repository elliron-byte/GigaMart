import { useState } from 'react';
import { ArrowLeft, ChevronRight, MessageSquare, Crown } from 'lucide-react';
import { SnapchatLogo, WhatsAppGlyph } from './BrandLogos';

interface SubscriptionsViewProps {
  onBack: () => void;
  onOpenChat: () => void;
  onOpenWhatsApp: () => void;
}

export function SubscriptionsView({
  onBack,
  onOpenChat,
  onOpenWhatsApp,
}: SubscriptionsViewProps) {
  const [selected, setSelected] = useState(false);

  return (
    <div className="max-w-[780px] mx-auto space-y-4">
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
        <div className="p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#ffc107]/15 border border-[#ffc107]/30 flex items-center justify-center text-[#ffc107] shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-white">
                Available Subscriptions
              </h1>
              <p className="text-xs text-slate-400">
                Tap a service below to ask about availability and get started
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setSelected((prev) => !prev)}
              aria-expanded={selected}
              className={`group text-left rounded-[18px] p-5 border transition-all duration-200 cursor-pointer flex items-center gap-4 ${
                selected
                  ? 'bg-[#1a263c] border-[#ffc107]/60 shadow-lg shadow-black/20'
                  : 'bg-[#0c1526] border-white/[0.08] hover:border-white/25 hover:-translate-y-0.5'
              }`}
            >
              <SnapchatLogo size="md" />
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-extrabold text-white tracking-tight">
                  Snapchat
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Available now · Tap to view options
                </p>
              </div>
              <ChevronRight
                className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                  selected ? 'rotate-90 text-[#ffc107]' : 'group-hover:translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {selected && (
            <div className="rounded-[18px] bg-[#0c1526] border border-white/[0.08] p-5 space-y-4">
              <div className="flex items-center gap-3.5">
                <SnapchatLogo size="sm" />
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Snapchat Subscription
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Reach out to our team to check pricing and activate your Snapchat subscription.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onOpenChat}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#ffc107] hover:brightness-105 text-[#0c1424] text-sm font-extrabold transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>Ask in Live Chat</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenWhatsApp}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#00c853] hover:bg-[#00b248] text-white text-sm font-bold transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer"
                >
                  <WhatsAppGlyph className="w-4 h-4 fill-white shrink-0" />
                  <span>Message on WhatsApp</span>
                </button>
              </div>
            </div>
          )}

          <p className="text-xs text-slate-400 pt-2 border-t border-white/[0.06]">
            Snapchat is our only available subscription at the moment. More services will appear here as they are added.
          </p>
        </div>
      </section>
    </div>
  );
}
