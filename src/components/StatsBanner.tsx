import { CreditCard, Box, Database, DollarSign, Lock } from 'lucide-react';

interface StatsBannerProps {
  balance: number;
  ordersToday: number;
  gbSoldToday: number;
  revenueToday: number;
  depositsFrozen?: boolean;
  onBalanceClick: () => void;
  onOrdersClick: () => void;
}

export function StatsBanner({
  balance,
  ordersToday,
  gbSoldToday,
  revenueToday,
  depositsFrozen = false,
  onBalanceClick,
  onOrdersClick,
}: StatsBannerProps) {
  const stats = [
    {
      label: 'Balance',
      value: `GHS ${balance.toFixed(2)}`,
      icon: CreditCard,
      onClick: depositsFrozen ? undefined : onBalanceClick,
      disabled: depositsFrozen,
      showDepositPill: true,
    },
    {
      label: 'Orders Today',
      value: String(ordersToday),
      icon: Box,
      onClick: onOrdersClick,
      disabled: false,
      showDepositPill: false,
    },
    {
      label: 'GB Sold Today',
      value: `${gbSoldToday.toFixed(1)} GB`,
      icon: Database,
      onClick: onOrdersClick,
      disabled: false,
      showDepositPill: false,
    },
    {
      label: 'Revenue Today',
      value: `GHS ${revenueToday.toFixed(2)}`,
      icon: DollarSign,
      onClick: onOrdersClick,
      disabled: false,
      showDepositPill: false,
    },
  ];

  return (
    <section className="dm-accent-banner rounded-[18px] px-3 py-4 sm:px-6 sm:py-5 shadow-xl shadow-black/25">
      <div className="grid grid-cols-4 gap-2 sm:gap-4 items-start">
        {stats.map(({ label, value, icon: Icon, onClick, disabled, showDepositPill }) => (
          <div key={label} className="flex flex-col items-center text-center min-w-0">
            <button
              type="button"
              disabled={disabled}
              onClick={onClick}
              title={disabled ? 'Deposits are temporarily frozen' : undefined}
              className={`group flex flex-col items-center text-center focus-visible:outline-2 focus-visible:outline-offset-2 rounded-xl max-w-full ${
                disabled ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'
              }`}
            >
              <div className="w-11 h-11 sm:w-[54px] sm:h-[54px] rounded-full bg-[#152033] flex items-center justify-center shadow-md shadow-black/15 transition-transform duration-150 group-hover:scale-105 shrink-0">
                <Icon
                  className="w-5 h-5 sm:w-[22px] sm:h-[22px]"
                  strokeWidth={2}
                  style={{ color: 'var(--dm-accent-solid)' }}
                />
              </div>
              <span className="mt-2 text-[11px] sm:text-[12.5px] font-semibold text-[#152033]/85 whitespace-nowrap truncate max-w-full">
                {label}
              </span>
              <span className="mt-0.5 text-[13px] sm:text-[19px] md:text-[21px] font-extrabold text-[#0b1220] tabular-nums tracking-tight leading-tight whitespace-nowrap">
                {value}
              </span>
            </button>

            {showDepositPill && (
              <button
                type="button"
                disabled={depositsFrozen}
                onClick={depositsFrozen ? undefined : onBalanceClick}
                title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Deposit to wallet'}
                className={`mt-2 inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 py-1 rounded-full text-[10.5px] sm:text-[11.5px] font-bold shadow-sm transition-colors whitespace-nowrap ${
                  depositsFrozen
                    ? 'bg-slate-700/80 text-slate-300 cursor-not-allowed opacity-80'
                    : 'bg-[#152033] hover:bg-[#1e2d48] cursor-pointer'
                }`}
                style={depositsFrozen ? undefined : { color: 'var(--dm-accent-solid)' }}
              >
                {depositsFrozen ? (
                  <>
                    <Lock className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                    Frozen
                  </>
                ) : (
                  '+ Deposit'
                )}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
