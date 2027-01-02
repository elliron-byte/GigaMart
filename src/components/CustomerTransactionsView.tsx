import { useState, useMemo } from 'react';
import {
  ChevronLeft,
  RefreshCw,
  Filter,
  ArrowDownCircle,
  Smartphone,
  RotateCcw,
  ArrowUpRight,
  Search,
  Loader2,
  X,
} from 'lucide-react';
import { OrderRecord, TransactionRecord } from '../types';

interface CustomerTransactionsViewProps {
  transactions: TransactionRecord[];
  orders: OrderRecord[];
  balance: number;
  onBack: () => void;
  onRefreshAccount?: () => Promise<void>;
}

type TabMode = 'deposits' | 'all' | 'purchases';
type StatusFilter = 'ALL' | 'completed' | 'pending' | 'refunded';

interface NormalizedTx {
  id: string;
  kind: 'deposit' | 'purchase' | 'refund' | 'withdrawal';
  amount: number;
  status: 'completed' | 'pending' | 'refunded' | 'failed';
  reference: string;
  description: string;
  gateway?: string;
  network?: 'MTN' | 'Telecel' | 'ATigo' | 'Checkers';
  phoneNumber?: string;
  capacityGb?: number;
  createdAt: string;
}

function formatTimeAgoOrDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 60_000) return 'Just now';
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

function detectNetworkFromText(rawNetwork?: string, description?: string): NormalizedTx['network'] {
  const upper = `${rawNetwork || ''} ${description || ''}`.toUpperCase();
  if (upper.includes('TELECEL')) return 'Telecel';
  if (upper.includes('AT_PREMIUM') || upper.includes('ATIGO') || /\bAT\b/.test(upper)) {
    return 'ATigo';
  }
  if (upper.includes('CHECKER') || upper.includes('WAEC') || upper.includes('BECE')) {
    return 'Checkers';
  }
  if (upper.includes('YELLO') || upper.includes('MTN')) return 'MTN';
  return undefined;
}

function extractPhoneFromDescription(desc?: string, fallbackPhone?: string): string | undefined {
  if (desc) {
    const match = desc.match(/\b(0\d{9})\b/);
    if (match) return match[1];
  }
  if (fallbackPhone && !fallbackPhone.includes('*') && /^0\d{9}$/.test(fallbackPhone)) {
    return fallbackPhone;
  }
  return undefined;
}

function mapOrderStatusToTxStatus(status: OrderRecord['status']): NormalizedTx['status'] {
  if (status === 'Refunded') return 'refunded';
  if (status === 'Failed' || status === 'Cancelled') return 'failed';
  if (status === 'Pending' || status === 'Waiting' || status === 'Processing' || status === 'Paused') {
    return 'pending';
  }
  return 'completed';
}

function normalizeLocalTx(
  tx: TransactionRecord,
  orderLookup: Map<string, OrderRecord>
): NormalizedTx {
  const kind: NormalizedTx['kind'] =
    tx.type === 'deposit'
      ? 'deposit'
      : tx.type === 'refund'
      ? 'refund'
      : tx.type === 'withdrawal'
      ? 'withdrawal'
      : 'purchase';

  const matchedOrder = tx.reference ? orderLookup.get(tx.reference.trim().toLowerCase()) : undefined;

  return {
    id: tx.id,
    kind,
    amount: Number(tx.amount || 0),
    status:
      kind === 'purchase' && matchedOrder
        ? mapOrderStatusToTxStatus(matchedOrder.status)
        : 'completed',
    reference: tx.reference || '',
    description: tx.description || '',
    gateway: tx.method,
    network: matchedOrder?.network ?? detectNetworkFromText(undefined, tx.description),
    phoneNumber: extractPhoneFromDescription(tx.description, matchedOrder?.recipient),
    capacityGb: matchedOrder?.gb,
    createdAt: tx.createdAt,
  };
}

function NetworkPill({ network }: { network?: NormalizedTx['network'] }) {
  if (!network) return null;
  if (network === 'MTN') {
    return (
      <span className="px-2 py-0.5 rounded-md bg-[#ffc107] text-[#0c1424] text-[10px] font-extrabold tracking-wide uppercase leading-none">
        MTN
      </span>
    );
  }
  if (network === 'Telecel') {
    return (
      <span className="px-2 py-0.5 rounded-md bg-[#e60000] text-white text-[10px] font-extrabold tracking-wide uppercase leading-none">
        Telecel
      </span>
    );
  }
  if (network === 'ATigo') {
    return (
      <span className="px-2 py-0.5 rounded-md bg-[#0070d1] text-white text-[10px] font-extrabold tracking-wide uppercase leading-none">
        AT
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-md bg-[#00c853] text-white text-[10px] font-extrabold tracking-wide uppercase leading-none">
      Checker
    </span>
  );
}

export function CustomerTransactionsView({
  transactions,
  orders,
  balance,
  onBack,
  onRefreshAccount,
}: CustomerTransactionsViewProps) {
  const [activeTab, setActiveTab] = useState<TabMode>('deposits');
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRefresh = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await onRefreshAccount?.();
    } finally {
      setLoading(false);
    }
  };

  // Build transactions strictly from this user's own wallet ledger
  const mergedTransactions = useMemo<NormalizedTx[]>(() => {
    const orderLookup = new Map<string, OrderRecord>();
    for (const order of orders) {
      if (order.orderReference) {
        orderLookup.set(order.orderReference.trim().toLowerCase(), order);
      }
      if (order.id) {
        orderLookup.set(order.id.trim().toLowerCase(), order);
      }
    }

    const map = new Map<string, NormalizedTx>();
    for (const local of transactions) {
      const norm = normalizeLocalTx(local, orderLookup);
      const key = (norm.reference || norm.id).toLowerCase();
      if (!map.has(key)) {
        map.set(key, norm);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [transactions, orders]);

  // Compute account summary stats strictly from this user's own ledger and orders
  const stats = useMemo(() => {
    const completedDeposits = mergedTransactions.filter(
      (t) => t.kind === 'deposit' && t.status === 'completed'
    );
    const depositedTotal = Number(
      completedDeposits.reduce((s, t) => s + t.amount, 0).toFixed(2)
    );

    const refundsList = mergedTransactions.filter((t) => t.kind === 'refund');
    const refundsTotal = Number(refundsList.reduce((s, t) => s + t.amount, 0).toFixed(2));

    const statusBuckets: Record<
      'Completed' | 'Processing' | 'Pending' | 'Refunded' | 'Failed',
      { count: number; total: number }
    > = {
      Completed: { count: 0, total: 0 },
      Processing: { count: 0, total: 0 },
      Pending: { count: 0, total: 0 },
      Refunded: { count: 0, total: 0 },
      Failed: { count: 0, total: 0 },
    };

    if (orders.length > 0) {
      for (const o of orders) {
        const amt = Number(o.amount || 0);
        if (o.status === 'Completed' || o.status === 'Delivered') {
          statusBuckets.Completed.count += 1;
          statusBuckets.Completed.total += amt;
        } else if (o.status === 'Refunded') {
          statusBuckets.Refunded.count += 1;
          statusBuckets.Refunded.total += amt;
        } else if (o.status === 'Processing') {
          statusBuckets.Processing.count += 1;
          statusBuckets.Processing.total += amt;
        } else if (o.status === 'Pending' || o.status === 'Waiting' || o.status === 'Paused') {
          statusBuckets.Pending.count += 1;
          statusBuckets.Pending.total += amt;
        } else if (o.status === 'Failed' || o.status === 'Cancelled') {
          statusBuckets.Failed.count += 1;
          statusBuckets.Failed.total += amt;
        }
      }
    }

    const walletSpendTxs = mergedTransactions.filter(
      (t) => t.kind === 'purchase' || t.kind === 'withdrawal'
    );
    const spentTotal = Number(walletSpendTxs.reduce((s, t) => s + t.amount, 0).toFixed(2));
    const spentOrdersCount = mergedTransactions.filter((t) => t.kind === 'purchase').length;
    const expectedBalance = Number(
      Math.max(0, depositedTotal - spentTotal + refundsTotal).toFixed(2)
    );
    const actualBalance = Number(balance.toFixed(2));

    return {
      depositedTotal,
      depositedCount: completedDeposits.length,
      spentTotal,
      spentOrdersCount,
      refundsTotal,
      refundsCount: refundsList.length,
      statusBuckets,
      expectedBalance,
      actualBalance,
    };
  }, [mergedTransactions, orders, balance]);

  const visibleList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedTransactions.filter((item) => {
      if (activeTab === 'deposits' && item.kind !== 'deposit') return false;
      if (activeTab === 'purchases' && item.kind !== 'purchase') return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.description} ${item.reference} ${item.phoneNumber || ''} ${item.network || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mergedTransactions, activeTab, statusFilter, searchQuery]);

  const tabTitle =
    activeTab === 'deposits' ? 'Deposits' : activeTab === 'purchases' ? 'Purchases' : 'All';

  const statusRows = (
    [
      { key: 'Completed', dot: 'bg-[#22c55e]', color: 'text-[#22c55e]' },
      { key: 'Processing', dot: 'bg-sky-400', color: 'text-sky-400' },
      { key: 'Pending', dot: 'bg-amber-400', color: 'text-amber-300' },
      { key: 'Refunded', dot: 'bg-[#a855f7]', color: 'text-[#c084fc]' },
      { key: 'Failed', dot: 'bg-rose-400', color: 'text-rose-400' },
    ] as const
  ).filter((row) => stats.statusBuckets[row.key].count > 0);

  return (
    <div className="max-w-[600px] mx-auto space-y-3.5 pb-6">
      {/* Top Bar: < Back | Tab Title | Refresh */}
      <div className="flex items-center justify-between py-1">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-[14px] font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <h1 className="text-[16px] font-extrabold text-white tracking-tight">{tabTitle}</h1>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={loading}
          aria-label="Refresh transactions"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Sub-Tabs Row: Deposits | All | Purchases  +  Filter Icon */}
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/[0.06]">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'deposits', label: 'Deposits' },
              { id: 'all', label: 'All' },
              { id: 'purchases', label: 'Purchases' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setExpandedId(null);
                }}
                className={`px-4 py-2 rounded-xl text-[13.5px] font-bold transition-colors cursor-pointer ${
                  active
                    ? 'dm-keep-dark bg-[#1a3353] text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setFilterOpen((prev) => !prev)}
          aria-label="Filter transactions"
          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
            filterOpen || statusFilter !== 'ALL' || searchQuery
              ? 'dm-keep-dark bg-[#1a3353] text-white'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
          }`}
        >
          <Filter className="w-4 h-4" />
        </button>
      </div>

      {/* Collapsible Filter Strip */}
      {filterOpen && (
        <div className="rounded-[16px] bg-[#141d2e] border border-white/[0.08] p-3.5 space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search phone, reference, network..."
              className="w-full pl-8 pr-8 py-2 rounded-xl bg-[#0c1526] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'completed', 'pending', 'refunded'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold capitalize cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#ffc107] text-[#0c1424]'
                    : 'bg-[#0c1526] text-slate-300 border border-white/[0.07] hover:text-white'
                }`}
              >
                {st === 'ALL' ? 'All Statuses' : st}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Summary Cards (Deposits & All tabs, matching screenshots) */}
      {(activeTab === 'deposits' || activeTab === 'all') && (
        <>
          {/* WALLET BALANCE Dark Navy Banner */}
          <section className="dm-keep-dark rounded-[18px] bg-gradient-to-br from-[#173254] to-[#112642] border border-white/[0.08] py-6 px-5 text-center shadow-lg shadow-black/25">
            <p className="text-[11px] font-bold uppercase tracking-widest text-slate-300/80">
              Wallet Balance
            </p>
            <p className="text-[30px] sm:text-[34px] font-extrabold text-white tracking-tight tabular-nums mt-1 leading-none">
              GH₵ {stats.actualBalance.toFixed(2)}
            </p>
          </section>

          {/* 3-Column KPI Strip: DEPOSITED | SPENT | REFUNDS */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            <div className="rounded-[16px] bg-[#141d2e] border border-white/[0.07] p-3 sm:p-3.5">
              <p className="text-[10px] sm:text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Deposited
              </p>
              <p className="text-[16px] sm:text-[18px] font-extrabold text-[#22c55e] tabular-nums mt-1 leading-tight">
                GH₵ {stats.depositedTotal.toFixed(2)}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {stats.depositedCount} {stats.depositedCount === 1 ? 'deposit' : 'deposits'}
              </p>
            </div>

            <div className="rounded-[16px] bg-[#141d2e] border border-white/[0.07] p-3 sm:p-3.5">
              <p className="text-[10px] sm:text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Spent
              </p>
              <p className="text-[16px] sm:text-[18px] font-extrabold text-rose-400 tabular-nums mt-1 leading-tight">
                GH₵ {stats.spentTotal.toFixed(2)}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {stats.spentOrdersCount} {stats.spentOrdersCount === 1 ? 'order' : 'orders'}
              </p>
            </div>

            <div className="rounded-[16px] bg-[#141d2e] border border-white/[0.07] p-3 sm:p-3.5">
              <p className="text-[10px] sm:text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Refunds
              </p>
              <p className="text-[16px] sm:text-[18px] font-extrabold text-[#c084fc] tabular-nums mt-1 leading-tight">
                GH₵ {stats.refundsTotal.toFixed(2)}
              </p>
              <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {stats.refundsCount} {stats.refundsCount === 1 ? 'refund' : 'refunds'}
              </p>
            </div>
          </div>

          {/* ORDERS BY STATUS */}
          {statusRows.length > 0 && (
            <section className="rounded-[16px] bg-[#141d2e] border border-white/[0.07] p-4 space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Orders By Status
              </p>
              <div className="space-y-2 text-[14px]">
                {statusRows.map((row) => {
                  const bucket = stats.statusBuckets[row.key];
                  return (
                    <div key={row.key} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-slate-200 font-medium">
                        <span className={`w-2 h-2 rounded-full ${row.dot}`} aria-hidden="true" />
                        <span>{row.key}</span>
                        <span className="text-slate-400 text-[13px] tabular-nums">
                          ({bucket.count})
                        </span>
                      </span>
                      <span className={`font-bold tabular-nums ${row.color}`}>
                        GH₵ {bucket.total.toFixed(2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* BALANCE BREAKDOWN */}
          <section className="rounded-[16px] bg-[#141d2e] border border-white/[0.07] p-4 space-y-2 text-[14px]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Balance Breakdown
            </p>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300">Deposited</span>
              <span className="font-bold text-[#22c55e] tabular-nums">
                + GH₵ {stats.depositedTotal.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300">Spent</span>
              <span className="font-bold text-rose-400 tabular-nums">
                - GH₵ {stats.spentTotal.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300">Refunds</span>
              <span className="font-bold text-[#c084fc] tabular-nums">
                + GH₵ {stats.refundsTotal.toFixed(2)}
              </span>
            </div>
            <div className="border-t border-white/[0.08] pt-2.5 mt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-white">Expected Balance</span>
                <span className="font-extrabold text-white tabular-nums">
                  GH₵ {stats.expectedBalance.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Actual Balance</span>
                <span className="font-extrabold text-white tabular-nums">
                  GH₵ {stats.actualBalance.toFixed(2)}
                </span>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Transaction Feed Card */}
      <section className="rounded-[18px] bg-[#141d2e] border border-white/[0.07] overflow-hidden shadow-lg shadow-black/20">
        {loading && visibleList.length === 0 ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-[#ffc107]" />
            <span>Loading transactions...</span>
          </div>
        ) : visibleList.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <p className="text-sm font-bold text-white">
              No {activeTab === 'deposits' ? 'deposits' : activeTab === 'purchases' ? 'purchases' : 'transactions'} found
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {statusFilter !== 'ALL' || searchQuery
                ? 'Try clearing your filter or search query.'
                : 'Completed and pending activity on this account will show here.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {visibleList.map((item) => {
              const isExpanded = expandedId === item.id;
              const statusDot =
                item.status === 'pending'
                  ? 'bg-amber-400'
                  : item.status === 'refunded'
                  ? 'bg-[#a855f7]'
                  : item.status === 'failed'
                  ? 'bg-rose-400'
                  : 'bg-[#22c55e]';

              const statusLabel =
                item.status === 'pending'
                  ? 'Pending'
                  : item.status === 'refunded'
                  ? 'Refunded'
                  : item.status === 'failed'
                  ? 'Failed'
                  : 'Completed';

              const isDeposit = item.kind === 'deposit';
              const isRefund = item.kind === 'refund';
              const isWithdrawal = item.kind === 'withdrawal';

              const iconBadge = isDeposit ? (
                <span className="w-10 h-10 rounded-full bg-emerald-500/15 text-[#22c55e] flex items-center justify-center shrink-0">
                  <ArrowDownCircle className="w-5 h-5" />
                </span>
              ) : isRefund ? (
                <span className="w-10 h-10 rounded-full bg-purple-500/15 text-[#c084fc] flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4.5 h-4.5" />
                </span>
              ) : isWithdrawal ? (
                <span className="w-10 h-10 rounded-full bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
                  <ArrowUpRight className="w-5 h-5" />
                </span>
              ) : (
                <span
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                    item.network === 'Telecel'
                      ? 'bg-rose-500/15 text-rose-400'
                      : item.network === 'ATigo'
                      ? 'bg-sky-500/15 text-sky-400'
                      : 'bg-amber-500/15 text-[#ffc107]'
                  }`}
                >
                  <Smartphone className="w-4.5 h-4.5" />
                </span>
              );

              const titleText = isDeposit
                ? 'Deposit'
                : isRefund
                ? 'Refund'
                : isWithdrawal
                ? 'Withdrawal'
                : 'Data Purchase';

              const amountText = isDeposit || isRefund
                ? `+GH₵ ${item.amount.toFixed(2)}`
                : `-GH₵ ${item.amount.toFixed(2)}`;

              const amountColor = isDeposit
                ? 'text-[#22c55e]'
                : isRefund
                ? 'text-[#c084fc]'
                : 'text-rose-400';

              return (
                <div key={item.id}>
                  <button
                    type="button"
                    onClick={() => setExpandedId((prev) => (prev === item.id ? null : item.id))}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.025] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {iconBadge}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[14.5px] font-bold text-white leading-tight">
                            {titleText}
                          </span>
                          {!isDeposit && <NetworkPill network={item.network} />}
                        </div>
                        <p className="text-[12px] text-slate-400 flex items-center gap-1.5 mt-0.5 tabular-nums">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDot}`} aria-hidden="true" />
                          <span>{statusLabel}</span>
                          <span>·</span>
                          <span>{formatTimeAgoOrDate(item.createdAt)}</span>
                        </p>
                      </div>
                    </div>

                    <span className={`text-[14.5px] sm:text-[15px] font-extrabold tabular-nums shrink-0 ${amountColor}`}>
                      {amountText}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-3.5 pt-0.5 text-xs text-slate-300 space-y-1 bg-[#0c1526]/60 border-t border-white/[0.04]">
                      {item.description && (
                        <p className="text-slate-200 font-medium">{item.description}</p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        {item.phoneNumber && (
                          <span className="font-mono text-slate-300">Number: {item.phoneNumber}</span>
                        )}
                        {item.reference && (
                          <span className="font-mono truncate max-w-full">Ref: {item.reference}</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
