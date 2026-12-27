import { useState, useEffect } from 'react';
import {
  RefreshCw,
  Gift,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  AccountPagination,
  AccountTransactionItem,
  PurchaseHistoryItem,
  fetchAccountTransactions,
  fetchPurchaseHistory,
  claimReferralBonus,
  formatNetworkCode,
  getOrderStatusTextClass,
} from '../lib/datamartApi';

interface AccountLedgerSectionProps {
  apiConfigured: boolean;
  datamartUserId: string;
  onBalanceUpdate?: (nextBalance: number) => void;
  onRefreshAccount?: () => Promise<void>;
}

export function AccountLedgerSection({
  apiConfigured,
  datamartUserId,
  onBalanceUpdate,
  onRefreshAccount,
}: AccountLedgerSectionProps) {
  const [tab, setTab] = useState<'transactions' | 'purchases'>('transactions');
  const [txItems, setTxItems] = useState<AccountTransactionItem[]>([]);
  const [txPage, setTxPage] = useState(1);
  const [txPagination, setTxPagination] = useState<AccountPagination | null>(null);
  const [purchaseItems, setPurchaseItems] = useState<PurchaseHistoryItem[]>([]);
  const [purchasePage, setPurchasePage] = useState(1);
  const [purchasePagination, setPurchasePagination] = useState<AccountPagination | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [claimBanner, setClaimBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const loadTransactions = async (page: number) => {
    if (!apiConfigured) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetchAccountTransactions(page, 20);
      if (res.ok && res.payload.data) {
        setTxItems(res.payload.data.transactions ?? []);
        setTxPagination(res.payload.data.pagination ?? null);
        setTxPage(page);
      } else {
        setError(res.payload.message || 'Could not load GigaMart transactions.');
      }
    } catch {
      setError('Could not reach the transactions endpoint.');
    } finally {
      setLoading(false);
    }
  };

  const loadPurchases = async (page: number) => {
    if (!apiConfigured) return;
    if (!datamartUserId) {
      setError('Sync your wallet balance first to detect your GigaMart account ID.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetchPurchaseHistory(datamartUserId, page, 20);
      if (res.ok && res.payload.data) {
        const d = res.payload.data;
        if (Array.isArray(d)) {
          setPurchaseItems(d);
          setPurchasePagination(null);
        } else {
          setPurchaseItems(d.purchases ?? d.history ?? d.orders ?? []);
          setPurchasePagination(d.pagination ?? null);
        }
        setPurchasePage(page);
      } else {
        setError(res.payload.message || 'Could not load GigaMart purchase history.');
      }
    } catch {
      setError('Could not reach the purchase history endpoint.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!apiConfigured) return;
    if (tab === 'transactions') {
      loadTransactions(txPage);
    } else {
      loadPurchases(purchasePage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiConfigured, tab, datamartUserId]);

  const handleClaimReferral = async () => {
    if (!apiConfigured || claiming) return;
    setClaiming(true);
    setClaimBanner(null);
    try {
      const res = await claimReferralBonus();
      if (!res.ok) {
        setClaimBanner({
          type: 'error',
          text: res.payload.message || 'No pending referral bonus available right now.',
        });
        return;
      }
      const d = res.payload.data;
      const amount = Number(d?.claimedAmount ?? d?.amount ?? d?.bonusAmount ?? 0);
      const nextBal = Number(d?.balanceAfter ?? d?.newBalance);
      if (Number.isFinite(nextBal)) {
        onBalanceUpdate?.(nextBal);
      } else {
        await onRefreshAccount?.();
      }
      setClaimBanner({
        type: amount > 0 ? 'success' : 'info',
        text:
          res.payload.message ||
          (amount > 0
            ? `Claimed GHS ${amount.toFixed(2)} in referral bonus!`
            : 'Referral bonus claim checked.'),
      });
      loadTransactions(1);
    } catch {
      setClaimBanner({
        type: 'error',
        text: 'Could not reach the referral bonus endpoint. Please retry.',
      });
    } finally {
      setClaiming(false);
    }
  };

  if (!apiConfigured) {
    return null;
  }

  const activePagination = tab === 'transactions' ? txPagination : purchasePagination;
  const activePage = tab === 'transactions' ? txPage : purchasePage;

  return (
    <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.06] overflow-hidden">
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-white">GigaMart Account Ledger</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Live transactions, detailed purchase balance tracking &amp; referral bonus claims
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={claiming}
              onClick={handleClaimReferral}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-bold text-amber-200 disabled:opacity-50 cursor-pointer"
            >
              <Gift className="w-3.5 h-3.5" />
              {claiming ? 'Claiming...' : 'Claim Referral Bonus'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() =>
                tab === 'transactions'
                  ? loadTransactions(txPage)
                  : loadPurchases(purchasePage)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0c1526] border border-white/10 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('transactions')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'transactions'
                ? 'bg-[#ffc107] text-[#0c1424]'
                : 'bg-[#0c1526] text-slate-300 hover:text-white border border-white/[0.07]'
            }`}
          >
            Account Transactions
          </button>
          <button
            type="button"
            onClick={() => setTab('purchases')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'purchases'
                ? 'bg-[#ffc107] text-[#0c1424]'
                : 'bg-[#0c1526] text-slate-300 hover:text-white border border-white/[0.07]'
            }`}
          >
            Purchase History
          </button>
        </div>

        {claimBanner && (
          <div
            className={`rounded-xl border p-3 text-xs flex items-start gap-2 ${
              claimBanner.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                : claimBanner.type === 'info'
                ? 'bg-sky-500/10 border-sky-500/35 text-sky-200'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
            }`}
          >
            {claimBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{claimBanner.text}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3 text-xs text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'transactions' ? (
          txItems.length === 0 ? (
            <div className="py-8 text-center border border-dashed border-white/10 rounded-2xl">
              <p className="text-sm font-bold text-white">
                {loading ? 'Loading account transactions...' : 'No transactions returned'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-2.5 pr-4 font-semibold">Reference</th>
                    <th className="py-2.5 px-4 font-semibold">Type</th>
                    <th className="py-2.5 px-4 font-semibold">Gateway</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 pl-4 font-semibold text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {txItems.map((tx, idx) => (
                    <tr key={`${tx.reference}-${idx}`} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-4 font-mono text-slate-300">{tx.reference}</td>
                      <td className="py-2.5 px-4 font-semibold text-white capitalize">{tx.type}</td>
                      <td className="py-2.5 px-4 text-slate-300 capitalize">
                        {tx.gateway || 'wallet'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-[#ffc107] tabular-nums">
                        GHS {Number(tx.amount || 0).toFixed(2)}
                      </td>
                      <td
                        className={`py-2.5 px-4 font-semibold capitalize ${getOrderStatusTextClass(
                          tx.status
                        )}`}
                      >
                        {tx.status}
                      </td>
                      <td className="py-2.5 pl-4 text-right text-slate-400 tabular-nums whitespace-nowrap">
                        {tx.createdAt
                          ? new Date(tx.createdAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : purchaseItems.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-white/10 rounded-2xl">
            <p className="text-sm font-bold text-white">
              {loading ? 'Loading purchase history...' : 'No purchase records returned'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                  <th className="py-2.5 pr-4 font-semibold">Reference</th>
                  <th className="py-2.5 px-4 font-semibold">Recipient</th>
                  <th className="py-2.5 px-4 font-semibold">Package</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Balance After</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {purchaseItems.map((p, idx) => {
                  const ref = p.orderReference || p.reference || p._id || p.id || `P-${idx}`;
                  const status = p.orderStatus || p.status || 'pending';
                  return (
                    <tr key={`${ref}-${idx}`} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-4 font-mono text-slate-300">{ref}</td>
                      <td className="py-2.5 px-4 font-mono text-white">
                        {p.phoneNumber || p.recipient || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-200">
                        {p.network ? formatNetworkCode(p.network) : '—'}
                        {p.capacity ? ` · ${p.capacity}GB` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-[#ffc107] tabular-nums">
                        GHS {Number(p.price ?? p.amount ?? 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-300 tabular-nums">
                        {Number.isFinite(Number(p.balanceAfter))
                          ? `GHS ${Number(p.balanceAfter).toFixed(2)}`
                          : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 font-semibold capitalize ${getOrderStatusTextClass(
                          status
                        )}`}
                      >
                        {status}
                      </td>
                      <td className="py-2.5 pl-4 text-right text-slate-400 tabular-nums whitespace-nowrap">
                        {p.createdAt
                          ? new Date(p.createdAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {activePagination && activePagination.totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs text-slate-400">
            <span className="tabular-nums">
              Page {activePagination.currentPage} of {activePagination.totalPages} ·{' '}
              {activePagination.totalItems} items
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={loading || activePage <= 1}
                onClick={() =>
                  tab === 'transactions'
                    ? loadTransactions(activePage - 1)
                    : loadPurchases(activePage - 1)
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0c1526] border border-white/10 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={loading || activePage >= activePagination.totalPages}
                onClick={() =>
                  tab === 'transactions'
                    ? loadTransactions(activePage + 1)
                    : loadPurchases(activePage + 1)
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0c1526] border border-white/10 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
