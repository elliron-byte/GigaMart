import { Box, ChevronRight } from 'lucide-react';
import { OrderRecord } from '../types';
import { getOrderStatusTextClass } from '../lib/datamartApi';

interface RecentOrdersCardProps {
  orders: OrderRecord[];
  onViewAll: () => void;
  onBuyData: () => void;
}

export function RecentOrdersCard({
  orders,
  onViewAll,
  onBuyData,
}: RecentOrdersCardProps) {
  const todayStr = new Date().toDateString();
  const todaysOrders = orders.filter(
    (o) => new Date(o.createdAt).toDateString() === todayStr
  );

  return (
    <section className="rounded-[18px] bg-[#141d2e] border border-white/[0.06] overflow-hidden shadow-xl shadow-black/20">
      {/* Thin golden accent top bar */}
      <div
        className="h-[3.5px] w-full"
        style={{ backgroundColor: 'var(--dm-accent-solid)' }}
        aria-hidden="true"
      />

      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[17px] sm:text-[18px] font-bold text-white tracking-tight">
            Recent Orders
          </h2>
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.06] text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{ color: 'var(--dm-accent-solid)' }}
          >
            View All
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {todaysOrders.length === 0 ? (
          <div className="py-10 sm:py-12 flex flex-col items-center justify-center text-center">
            {/* Orbiting ring empty-state emblem matching Screenshot 1 */}
            <div className="relative w-20 h-20 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border border-[#f59e0b]/25" />
              <span
                className="w-2 h-2 rounded-full bg-[#b47a14]/70 absolute top-1.5 right-2"
                aria-hidden="true"
              />
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#b47a14]/60 absolute bottom-2 left-2.5"
                aria-hidden="true"
              />
              <div className="w-14 h-14 rounded-full bg-[#242934] flex items-center justify-center shadow-inner shadow-black/30">
                <Box
                  className="w-6 h-6"
                  strokeWidth={1.85}
                  style={{ color: 'var(--dm-accent-solid)' }}
                />
              </div>
            </div>

            <h3 className="mt-4 text-[15.5px] font-bold text-white">
              No orders today
            </h3>
            <p className="mt-1.5 text-[12.5px] text-slate-400 max-w-[260px] leading-relaxed">
              Your recent orders will appear here once you start buying.
            </p>
            <button
              type="button"
              onClick={onBuyData}
              className="mt-5 px-5 py-2.5 rounded-xl text-[13px] font-extrabold text-[#0c1424] shadow-sm transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer"
              style={{ backgroundColor: 'var(--dm-accent-solid)' }}
            >
              Buy Data
            </button>
          </div>
        ) : (
          <div className="mt-3 divide-y divide-white/[0.06]">
            {todaysOrders.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={onViewAll}
                className="w-full py-2.5 px-1.5 -mx-1.5 rounded-lg hover:bg-white/[0.04] flex flex-wrap items-center justify-between gap-2 text-sm text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-bold text-white shrink-0">{order.network}</span>
                  <span className="text-slate-300 shrink-0">{order.planLabel}</span>
                  <span className="text-xs font-mono text-slate-200 whitespace-nowrap">{order.recipient}</span>
                </div>
                <div className="flex items-center gap-3.5 tabular-nums">
                  <span className={`text-xs font-semibold ${getOrderStatusTextClass(order.status)}`}>
                    {order.status}
                  </span>
                  <span
                    className="font-bold text-sm"
                    style={{ color: 'var(--dm-accent-solid)' }}
                  >
                    GHS {order.amount.toFixed(2)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
