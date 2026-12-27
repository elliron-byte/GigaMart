import {
  Box,
  Database,
  CreditCard,
  FileText,
  Layers,
  Shield,
} from 'lucide-react';

export type QuickActionId =
  | 'order'
  | 'data'
  | 'deposit'
  | 'trans'
  | 'bulk'
  | 'security';

interface QuickActionsCardProps {
  onAction: (action: QuickActionId) => void;
}

const ACTIONS: {
  id: QuickActionId;
  label: string;
  icon: typeof Box;
  variant: 'default' | 'gold-icon';
}[] = [
  { id: 'order', label: 'Order', icon: Box, variant: 'default' },
  { id: 'data', label: 'Data', icon: Database, variant: 'default' },
  { id: 'deposit', label: 'Deposit', icon: CreditCard, variant: 'gold-icon' },
  { id: 'trans', label: 'Trans', icon: FileText, variant: 'default' },
  { id: 'bulk', label: 'Bulk', icon: Layers, variant: 'gold-icon' },
  { id: 'security', label: 'Security', icon: Shield, variant: 'default' },
];

export function QuickActionsCard({ onAction }: QuickActionsCardProps) {
  return (
    <section className="rounded-[18px] bg-[#141d2e] border border-white/[0.06] overflow-hidden shadow-xl shadow-black/20">
      {/* Thin golden accent top bar */}
      <div
        className="h-[3.5px] w-full"
        style={{ backgroundColor: 'var(--dm-accent-solid)' }}
        aria-hidden="true"
      />

      <div className="p-4 sm:p-5">
        <h2 className="text-[17px] sm:text-[18px] font-bold text-white tracking-tight mb-3.5">
          Quick Actions
        </h2>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-2.5">
          {ACTIONS.map(({ id, label, icon: Icon, variant }) => {
            const iconBoxClass =
              variant === 'gold-icon'
                ? 'text-[#0c1424]'
                : 'dm-keep-dark bg-[#121a28] text-[#ffc107]';

            return (
              <button
                key={id}
                type="button"
                onClick={() => onAction(id)}
                className="group flex flex-col items-center justify-center rounded-[14px] border bg-[#1c2330] border-white/[0.06] hover:bg-[#242d3e] hover:border-white/[0.14] py-3 px-1.5 sm:py-3.5 sm:px-2 transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer min-w-0"
              >
                <div
                  className={`w-9 h-9 rounded-[10px] flex items-center justify-center shadow-sm transition-transform duration-150 group-hover:scale-105 shrink-0 ${iconBoxClass}`}
                  style={
                    variant === 'gold-icon'
                      ? { backgroundColor: 'var(--dm-accent-solid)' }
                      : { color: 'var(--dm-accent-solid)' }
                  }
                >
                  <Icon className="w-[18px] h-[18px]" strokeWidth={2.1} />
                </div>
                <span className="mt-2 text-[11px] sm:text-[11.5px] font-bold tracking-tight whitespace-nowrap truncate max-w-full text-slate-200">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
