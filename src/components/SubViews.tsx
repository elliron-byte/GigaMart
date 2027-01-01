import { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  Search,
  Copy,
  Check,
  Layers,
  AlertCircle,
  Wallet,
  ExternalLink,
  Store,
  Loader2,
  ShieldCheck,
  RefreshCw,
  X,
  ArrowUpRight,
  Lock,
} from 'lucide-react';
import {
  verifyBulkNumbers,
  BulkVerifyResponse,
  createIdempotencyKey,
  checkOrderStatus,
  checkCheckerOrderStatus,
  cancelOrder,
  CancelOrderData,
  getCancelOrderErrorMessage,
  OrderStatusData,
  getOrderStatusTextClass,
  getOrderStatusSurfaceClass,
  formatNetworkCode,
  WithdrawalLimits,
  WithdrawalRecord,
  WithdrawalStatus,
  fetchWithdrawalLimits,
  fetchWithdrawals,
  fetchWithdrawalStatus,
  getWithdrawalStatusTextClass,
  getWithdrawalErrorMessage,
} from '../lib/datamartApi';
import { WithdrawalModal } from './WithdrawalModal';
import { AccountLedgerSection } from './AccountLedgerSection';
import { WebhookEventsCard } from './WebhookEventsCard';
import {
  AgentStoreConfig,
  BundlePlan,
  ServiceAvailabilitySnapshot,
  NetworkId,
  OrderRecord,
  TransactionRecord,
} from '../types';
import { BUNDLE_PLANS, NETWORK_META } from '../data/catalog';

/* --------------------------------- Orders --------------------------------- */
interface OrdersViewProps {
  orders: OrderRecord[];
  apiConfigured?: boolean;
  webhookConfigured?: boolean;
  onBack: () => void;
  onPlaceNewOrder: () => void;
  onUpdateOrderStatus?: (reference: string, data: OrderStatusData) => void;
  onOrderCancelled?: (reference: string, data: CancelOrderData) => void;
}

export function OrdersView({
  orders,
  apiConfigured = false,
  webhookConfigured = false,
  onBack,
  onPlaceNewOrder,
  onUpdateOrderStatus,
  onOrderCancelled,
}: OrdersViewProps) {
  const [filter, setFilter] = useState<'ALL' | NetworkId>('ALL');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [refInput, setRefInput] = useState('');
  const [checkingRef, setCheckingRef] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState('');
  const [statusResult, setStatusResult] = useState<{
    data: OrderStatusData & { serialNumber?: string; pin?: string };
    source: 'live' | 'local';
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{
    reference: string;
    label: string;
    amount?: number;
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelMessage, setCancelMessage] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const filtered = useMemo(() => {
    return orders.filter((order) => {
      const matchNet = filter === 'ALL' || order.network === filter;
      const q = query.trim().toLowerCase();
      const matchQ =
        !q ||
        order.recipient.toLowerCase().includes(q) ||
        order.id.toLowerCase().includes(q) ||
        (order.orderReference?.toLowerCase().includes(q) ?? false) ||
        order.planLabel.toLowerCase().includes(q);
      return matchNet && matchQ;
    });
  }, [orders, filter, query]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const runStatusCheck = async (rawRef: string, rowId?: string) => {
    const ref = rawRef.trim();
    if (!ref) return;

    setStatusError('');
    if (rowId) {
      setRefreshingId(rowId);
    } else {
      setCheckingRef(true);
      setStatusResult(null);
    }

    try {
      if (apiConfigured) {
        const tryCheckerFirst = ref.toUpperCase().startsWith('CHK');
        if (tryCheckerFirst) {
          const chkRes = await checkCheckerOrderStatus(ref);
          if (chkRes.ok && chkRes.payload.data) {
            const c = chkRes.payload.data;
            setStatusResult({
              source: 'live',
              data: {
                orderId: c.purchaseId,
                reference: c.reference,
                phoneNumber: c.phoneNumber || '—',
                network: `${c.checkerType} Checker`,
                capacity: 0,
                price: Number(c.price || 0),
                orderStatus: c.orderStatus || 'completed',
                processingMethod: c.paymentMethod || 'wallet',
                createdAt: c.createdAt,
                updatedAt: c.updatedAt,
                serialNumber: c.serialNumber,
                pin: c.pin,
              },
            });
            return;
          }
        }

        const res = await checkOrderStatus(ref);
        if (res.ok && res.payload.data) {
          setStatusResult({ data: res.payload.data, source: 'live' });
          onUpdateOrderStatus?.(ref, res.payload.data);
          return;
        }

        // If data order not found, also try the Result Checkers endpoint
        if (!tryCheckerFirst && res.status === 404) {
          const chkRes = await checkCheckerOrderStatus(ref);
          if (chkRes.ok && chkRes.payload.data) {
            const c = chkRes.payload.data;
            setStatusResult({
              source: 'live',
              data: {
                orderId: c.purchaseId,
                reference: c.reference,
                phoneNumber: c.phoneNumber || '—',
                network: `${c.checkerType} Checker`,
                capacity: 0,
                price: Number(c.price || 0),
                orderStatus: c.orderStatus || 'completed',
                processingMethod: c.paymentMethod || 'wallet',
                createdAt: c.createdAt,
                updatedAt: c.updatedAt,
                serialNumber: c.serialNumber,
                pin: c.pin,
              },
            });
            return;
          }
        }

        setStatusError(res.payload.message || `Order "${ref}" not found.`);
        return;
      }

      // Local preview lookup when DATAMART_API_KEY is not yet configured
      const localMatch = orders.find(
        (o) =>
          o.orderReference?.toLowerCase() === ref.toLowerCase() ||
          o.id.toLowerCase() === ref.toLowerCase()
      );
      if (localMatch) {
        setStatusResult({
          source: 'local',
          data: {
            orderId: localMatch.purchaseId || localMatch.id,
            reference: localMatch.orderReference || localMatch.id,
            phoneNumber: localMatch.recipient,
            network:
              localMatch.network === 'MTN'
                ? 'YELLO'
                : localMatch.network === 'Telecel'
                ? 'TELECEL'
                : localMatch.network === 'ATigo'
                ? 'AT_PREMIUM'
                : localMatch.network,
            capacity: localMatch.gb,
            price: localMatch.amount,
            orderStatus: localMatch.status.toLowerCase(),
            processingMethod: localMatch.processingMethod || 'standard',
            createdAt: localMatch.createdAt,
            updatedAt: localMatch.updatedAt || localMatch.createdAt,
          },
        });
        return;
      }

      const res = await checkOrderStatus(ref);
      setStatusError(
        res.payload.message ||
          'Add DATAMART_API_KEY in AI Studio Secrets to look up live GigaMart order references.'
      );
    } catch {
      setStatusError('Could not reach the order status server. Please retry.');
    } finally {
      setCheckingRef(false);
      setRefreshingId(null);
    }
  };

  const handleCheckSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCancelMessage(null);
    runStatusCheck(refInput);
  };

  const openCancelModal = (reference: string, label: string, amount?: number) => {
    setCancelMessage(null);
    setCancelReason('');
    setCancelTarget({ reference, label, amount });
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || cancelling) return;
    const ref = cancelTarget.reference;
    setCancelling(true);
    setCancelMessage(null);
    setStatusError('');

    try {
      if (apiConfigured) {
        const res = await cancelOrder(ref, cancelReason);
        if (!res.ok || !res.payload.data) {
          const msg = getCancelOrderErrorMessage(res.payload.code, res.payload.message);
          setCancelMessage({ type: 'error', text: msg });
          setCancelTarget(null);
          return;
        }
        const d = res.payload.data;
        onOrderCancelled?.(ref, d);
        setStatusResult((prev) =>
          prev && prev.data.reference.toLowerCase() === ref.toLowerCase()
            ? {
                ...prev,
                data: {
                  ...prev.data,
                  orderStatus: 'cancelled',
                  updatedAt: d.cancelledAt || new Date().toISOString(),
                },
              }
            : prev
        );
        if (d.alreadyCancelled) {
          setCancelMessage({
            type: 'info',
            text: `Order ${d.reference || ref} was already cancelled. No additional refund was issued.`,
          });
        } else {
          setCancelMessage({
            type: 'success',
            text:
              res.payload.message ||
              `Order ${d.reference || ref} cancelled. GHS ${Number(d.refundAmount ?? 0).toFixed(2)} returned to your wallet.`,
          });
        }
        setCancelTarget(null);
        return;
      }

      // Local preview fallback when DATAMART_API_KEY is not yet configured
      const localMatch = orders.find(
        (o) =>
          o.orderReference?.toLowerCase() === ref.toLowerCase() ||
          o.id.toLowerCase() === ref.toLowerCase()
      );
      if (localMatch && (localMatch.status === 'Pending' || localMatch.status === 'Waiting')) {
        const now = new Date().toISOString();
        onOrderCancelled?.(ref, {
          reference: localMatch.orderReference || localMatch.id,
          orderId: localMatch.purchaseId || localMatch.id,
          orderStatus: 'cancelled',
          previousStatus: localMatch.status.toLowerCase(),
          refunded: true,
          refundAmount: localMatch.amount,
          refundReference: `LOCAL-CANCEL-${localMatch.id}`,
          cancelledAt: now,
        });
        setStatusResult((prev) =>
          prev && prev.data.reference.toLowerCase() === ref.toLowerCase()
            ? { ...prev, data: { ...prev.data, orderStatus: 'cancelled', updatedAt: now } }
            : prev
        );
        setCancelMessage({
          type: 'success',
          text: `Order ${ref} cancelled in preview mode. GHS ${localMatch.amount.toFixed(2)} returned to your wallet.`,
        });
        setCancelTarget(null);
        return;
      }

      const res = await cancelOrder(ref, cancelReason);
      setCancelMessage({
        type: 'error',
        text: getCancelOrderErrorMessage(res.payload.code, res.payload.message),
      });
      setCancelTarget(null);
    } catch {
      setCancelMessage({
        type: 'error',
        text: 'Could not reach the cancel order server. Please retry.',
      });
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>
        <button
          type="button"
          onClick={onPlaceNewOrder}
          className="px-4 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-sm font-bold hover:brightness-105 cursor-pointer"
        >
          Place New Order
        </button>
      </div>

      {/* Live Order Status Lookup Card */}
      <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.06] overflow-hidden">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-white">Check Order Status</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Look up any order by its <span className="font-mono text-slate-300">orderReference</span> (e.g. GN-AB12CD34)
              </p>
            </div>
          </div>

          <form onSubmit={handleCheckSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={refInput}
              onChange={(e) => setRefInput(e.target.value)}
              placeholder="Enter order reference (e.g. GN-AB12CD34)"
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
            />
            <button
              type="submit"
              disabled={checkingRef || !refInput.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-sm font-extrabold hover:brightness-105 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              {checkingRef ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              {checkingRef ? 'Checking...' : 'Check Status'}
            </button>
          </form>

          {statusError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{statusError}</span>
            </div>
          )}

          {cancelMessage && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2 ${
                cancelMessage.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                  : cancelMessage.type === 'info'
                  ? 'bg-sky-500/10 border-sky-500/35 text-sky-200'
                  : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{cancelMessage.text}</span>
            </div>
          )}

          {statusResult && (
            <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono text-sm font-bold text-white truncate">
                    {statusResult.data.reference}
                  </span>
                  {statusResult.source === 'local' && (
                    <span className="text-[11px] font-semibold text-slate-400">
                      (Local preview)
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-lg border text-xs font-bold capitalize ${getOrderStatusSurfaceClass(
                      statusResult.data.orderStatus
                    )}`}
                  >
                    {statusResult.data.orderStatus}
                  </span>
                  {(statusResult.data.orderStatus.toLowerCase() === 'pending' ||
                    statusResult.data.orderStatus.toLowerCase() === 'waiting') && (
                    <button
                      type="button"
                      onClick={() =>
                        openCancelModal(
                          statusResult.data.reference,
                          `${formatNetworkCode(statusResult.data.network)} ${statusResult.data.capacity}GB → ${statusResult.data.phoneNumber}`,
                          statusResult.data.price
                        )
                      }
                      className="px-3 py-1 rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-xs font-bold text-rose-200 cursor-pointer"
                    >
                      Cancel Order
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-white/[0.06]">
                <div>
                  <span className="text-slate-400 block">Phone Number</span>
                  <span className="font-mono font-semibold text-white mt-0.5 block">
                    {statusResult.data.phoneNumber}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">
                    {statusResult.data.serialNumber ? 'Checker Type' : 'Network · Size'}
                  </span>
                  <span className="font-semibold text-white mt-0.5 block">
                    {statusResult.data.serialNumber
                      ? statusResult.data.network
                      : `${formatNetworkCode(statusResult.data.network)} · ${statusResult.data.capacity}GB`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Price</span>
                  <span className="font-bold text-[#ffc107] mt-0.5 block tabular-nums">
                    GHS {Number(statusResult.data.price || 0).toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Processing</span>
                  <span className="font-semibold text-slate-200 mt-0.5 block capitalize">
                    {statusResult.data.processingMethod || 'standard'}
                  </span>
                </div>
              </div>

              {statusResult.data.serialNumber && statusResult.data.pin && (
                <div className="rounded-xl bg-[#141d2e] border border-[#00c853]/30 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="font-mono min-w-0">
                    <span className="text-white font-bold">
                      SN: {statusResult.data.serialNumber}
                    </span>
                    <span className="text-slate-500 mx-2">·</span>
                    <span className="text-[#00e676] font-bold">
                      PIN: {statusResult.data.pin}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        statusResult.data.reference,
                        `SN: ${statusResult.data.serialNumber} | PIN: ${statusResult.data.pin}`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-bold text-slate-200 cursor-pointer shrink-0"
                  >
                    {copiedId === statusResult.data.reference ? (
                      <Check className="w-3 h-3 text-[#00e676]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Copy
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-2 border-t border-white/[0.06]">
                <span className="font-mono truncate">ID: {statusResult.data.orderId}</span>
                {statusResult.data.updatedAt && (
                  <span className="tabular-nums">
                    Updated:{' '}
                    {new Date(statusResult.data.updatedAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <WebhookEventsCard
        webhookConfigured={webhookConfigured}
        onApplyOrderUpdate={onUpdateOrderStatus}
      />

      <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.06] overflow-hidden">
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />
        <div className="p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-xl font-extrabold text-white">Order History</h2>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {orders.length} total order{orders.length === 1 ? '' : 's'}
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search phone or order ID"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-5">
            {(['ALL', 'MTN', 'ATigo', 'Telecel', 'Checkers'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  filter === tab
                    ? 'bg-[#ffc107] text-[#0c1424]'
                    : 'bg-[#0c1526] text-slate-300 hover:text-white border border-white/[0.07]'
                }`}
              >
                {tab === 'ALL' ? 'All Networks' : tab}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-white/10 rounded-2xl">
              <p className="text-base font-bold text-white">No orders found</p>
              <p className="text-xs text-slate-400 mt-1">
                Place your first MTN, ATigo, Telecel, or Checker order to see it tracked here.
              </p>
              <button
                type="button"
                onClick={onPlaceNewOrder}
                className="mt-4 px-4 py-2 rounded-xl bg-[#00c853] hover:bg-[#00b248] text-white text-xs font-bold cursor-pointer"
              >
                Start First Order
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3 pr-4 font-semibold">Order ID</th>
                    <th className="py-3 px-4 font-semibold">Network</th>
                    <th className="py-3 px-4 font-semibold">Recipient</th>
                    <th className="py-3 px-4 font-semibold">Package</th>
                    <th className="py-3 px-4 font-semibold">Amount</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 pl-4 font-semibold text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {filtered.map((order) => {
                    const lookupRef = order.orderReference || order.id;
                    const isRefreshing = refreshingId === order.id;
                    return (
                      <tr key={order.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-4 font-mono text-xs text-slate-300">
                          {order.orderReference || order.id}
                        </td>
                        <td className="py-3 px-4 font-bold text-white">{order.network}</td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-200">
                          <div>{order.recipient}</div>
                          {order.pinSerial && (
                            <button
                              type="button"
                              onClick={() => handleCopy(order.id, order.pinSerial!)}
                              className="inline-flex items-center gap-1 text-[11px] text-[#00e676] mt-0.5 hover:underline cursor-pointer"
                            >
                              {copiedId === order.id ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              {order.pinSerial}
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-200">
                          {order.planLabel}
                          {order.source === 'Bulk' && (
                            <span className="text-[11px] text-slate-400"> · Bulk</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#ffc107] tabular-nums">
                          GHS {order.amount.toFixed(2)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="inline-flex items-center gap-2">
                            <span
                              className={`text-xs font-semibold ${getOrderStatusTextClass(
                                order.status
                              )}`}
                            >
                              {order.status}
                            </span>
                            {order.network !== 'Checkers' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRefInput(lookupRef);
                                  runStatusCheck(lookupRef, order.id);
                                }}
                                disabled={isRefreshing}
                                title="Refresh order status"
                                aria-label={`Refresh status for ${lookupRef}`}
                                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                                />
                              </button>
                            )}
                            {order.network !== 'Checkers' &&
                              (order.status === 'Pending' || order.status === 'Waiting') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCancelModal(
                                      lookupRef,
                                      `${order.network} ${order.planLabel} → ${order.recipient}`,
                                      order.amount
                                    )
                                  }
                                  className="px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-[11px] font-bold text-rose-200 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              )}
                          </div>
                        </td>
                        <td className="py-3 pl-4 text-right text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          {new Date(order.createdAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Inline Cancel Confirmation Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={() => !cancelling && setCancelTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-[20px] bg-[#141d2e] border border-white/10 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <h3 className="text-base font-extrabold text-white">Cancel Order</h3>
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                aria-label="Close cancel modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmCancel} className="p-5 space-y-4">
              <div className="rounded-xl bg-[#0c1526] border border-white/[0.08] p-3.5 text-xs space-y-1">
                <div className="font-mono font-bold text-white">{cancelTarget.reference}</div>
                <div className="text-slate-300">{cancelTarget.label}</div>
                {cancelTarget.amount !== undefined && (
                  <div className="text-[#ffc107] font-bold tabular-nums">
                    Full refund: GHS {Number(cancelTarget.amount).toFixed(2)}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Reason (optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. customer changed mind"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                />
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Only <span className="text-slate-200 font-semibold">pending</span> or{' '}
                <span className="text-slate-200 font-semibold">waiting</span> orders can be
                cancelled. Pending orders already picked up for delivery will return a refusal.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-bold text-slate-200 cursor-pointer"
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  disabled={cancelling}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-extrabold text-white disabled:opacity-50 cursor-pointer"
                >
                  {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Transactions ------------------------------ */
interface TransactionsViewProps {
  transactions: TransactionRecord[];
  balance: number;
  defaultPhone?: string;
  datamartUserId?: string;
  apiConfigured?: boolean;
  withdrawalConfigured?: boolean;
  onRefreshBalance?: () => Promise<void>;
  onBalanceUpdate?: (nextBalance: number) => void;
  onRecordWithdrawalTx?: (record: WithdrawalRecord, isLocalPreview: boolean) => void;
  depositsFrozen?: boolean;
  onBack: () => void;
  onOpenDeposit: () => void;
}

export function TransactionsView({
  transactions,
  balance,
  defaultPhone = '',
  datamartUserId = '',
  apiConfigured = false,
  withdrawalConfigured = false,
  onRefreshBalance,
  onBalanceUpdate,
  onRecordWithdrawalTx,
  depositsFrozen = false,
  onBack,
  onOpenDeposit,
}: TransactionsViewProps) {
  const [filter, setFilter] = useState<'all' | 'deposit' | 'order' | 'withdrawal'>('all');
  const [refreshingBal, setRefreshingBal] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [limits, setLimits] = useState<WithdrawalLimits | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [withdrawalSummary, setWithdrawalSummary] = useState<{
    count: number;
    totalAmount: number;
    completedCount: number;
    completedAmount: number;
  } | null>(null);
  const [wStatusFilter, setWStatusFilter] = useState<'' | WithdrawalStatus>('');
  const [wDateFilter, setWDateFilter] = useState('');
  const [wLoading, setWLoading] = useState(false);
  const [wError, setWError] = useState('');
  const [refreshingWRef, setRefreshingWRef] = useState<string | null>(null);

  const filtered = transactions.filter((t) => filter === 'all' || t.type === filter);

  const loadWithdrawalData = async (
    nextStatus: '' | WithdrawalStatus = wStatusFilter,
    nextDate: string = wDateFilter
  ) => {
    if (!apiConfigured) return;
    setWLoading(true);
    setWError('');
    try {
      const [limRes, listRes] = await Promise.all([
        fetchWithdrawalLimits().catch(() => null),
        fetchWithdrawals({
          status: nextStatus || undefined,
          date: nextDate || undefined,
          page: 1,
          limit: 20,
        }).catch(() => null),
      ]);

      let nextError = '';
      if (limRes?.ok && limRes.payload.data) {
        setLimits(limRes.payload.data);
        if (Number.isFinite(Number(limRes.payload.data.walletBalance))) {
          onBalanceUpdate?.(Number(limRes.payload.data.walletBalance));
        }
      } else if (limRes && !limRes.ok && limRes.payload.code) {
        nextError = getWithdrawalErrorMessage(limRes.payload.code, limRes.payload.message);
      }

      if (listRes?.ok && listRes.payload.data) {
        setWithdrawals(listRes.payload.data.withdrawals ?? []);
        setWithdrawalSummary(listRes.payload.data.summary ?? null);
      } else if (listRes && !listRes.ok && listRes.payload.code && !nextError) {
        nextError = getWithdrawalErrorMessage(listRes.payload.code, listRes.payload.message);
      }

      if (nextError) setWError(nextError);
    } finally {
      setWLoading(false);
    }
  };

  useEffect(() => {
    if (apiConfigured) {
      loadWithdrawalData('', '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiConfigured]);

  const handleRefreshBal = async () => {
    if (!onRefreshBalance || refreshingBal) return;
    setRefreshingBal(true);
    try {
      await Promise.all([
        onRefreshBalance(),
        apiConfigured ? loadWithdrawalData() : Promise.resolve(),
      ]);
    } finally {
      setTimeout(() => setRefreshingBal(false), 400);
    }
  };

  const handleRefreshSingleWithdrawal = async (reference: string) => {
    if (!apiConfigured || refreshingWRef) return;
    setRefreshingWRef(reference);
    try {
      const res = await fetchWithdrawalStatus(reference);
      if (res.ok && res.payload.data) {
        const updated = res.payload.data;
        setWithdrawals((prev) =>
          prev.map((item) => (item.reference === reference ? updated : item))
        );
        if (Number.isFinite(Number(updated.balanceAfter))) {
          onBalanceUpdate?.(Number(updated.balanceAfter));
        }
      } else {
        setWError(getWithdrawalErrorMessage(res.payload.code, res.payload.message));
      }
    } finally {
      setRefreshingWRef(null);
    }
  };

  const handleWithdrawalCreated = (record: WithdrawalRecord, isLocalPreview: boolean) => {
    setWithdrawals((prev) => [record, ...prev.filter((w) => w.reference !== record.reference)]);
    onRecordWithdrawalTx?.(record, isLocalPreview);
    if (!isLocalPreview) {
      loadWithdrawalData();
    }
  };

  const handleWithdrawalUpdated = (record: WithdrawalRecord) => {
    setWithdrawals((prev) =>
      prev.map((item) => (item.reference === record.reference ? record : item))
    );
    if (Number.isFinite(Number(record.balanceAfter))) {
      onBalanceUpdate?.(Number(record.balanceAfter));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {apiConfigured && onRefreshBalance && (
            <button
              type="button"
              onClick={handleRefreshBal}
              disabled={refreshingBal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#141d2e] border border-white/10 text-xs font-bold text-slate-200 hover:text-white disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingBal ? 'animate-spin' : ''}`} />
              Sync Balance
            </button>
          )}
          <button
            type="button"
            onClick={() => setWithdrawOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#ffc107] hover:brightness-105 text-[#0c1424] text-sm font-extrabold cursor-pointer"
          >
            <ArrowUpRight className="w-4 h-4" />
            Withdraw
          </button>
          <button
            type="button"
            disabled={depositsFrozen}
            onClick={depositsFrozen ? undefined : onOpenDeposit}
            title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Deposit to wallet'}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold ${
              depositsFrozen
                ? 'bg-slate-600/70 text-slate-300 cursor-not-allowed opacity-75'
                : 'bg-[#00c853] hover:bg-[#00b248] text-white cursor-pointer'
            }`}
          >
            {depositsFrozen ? (
              <>
                <Lock className="w-4 h-4" />
                Deposits Frozen
              </>
            ) : (
              <>
                <Wallet className="w-4 h-4" />
                Deposit Now
              </>
            )}
          </button>
        </div>
      </div>

      <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.06] overflow-hidden">
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-xl font-extrabold text-white">Wallet Transactions</h2>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                Current Balance: <span className="text-[#ffc107] font-bold">GHS {balance.toFixed(2)}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'deposit', 'order', 'withdrawal'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                    filter === tab
                      ? 'bg-[#ffc107] text-[#0c1424]'
                      : 'bg-[#0c1526] text-slate-300 hover:text-white border border-white/[0.07]'
                  }`}
                >
                  {tab === 'all'
                    ? 'All'
                    : tab === 'deposit'
                    ? 'Deposits'
                    : tab === 'order'
                    ? 'Orders'
                    : 'Withdrawals'}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-white/10 rounded-2xl">
              <p className="text-base font-bold text-white">No transactions yet</p>
              <p className="text-xs text-slate-400 mt-1">
                Deposits, bundle purchases, and MoMo withdrawals will appear in this ledger.
              </p>
              <button
                type="button"
                disabled={depositsFrozen}
                onClick={depositsFrozen ? undefined : onOpenDeposit}
                title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Make first deposit'}
                className={`mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold ${
                  depositsFrozen
                    ? 'bg-slate-600/70 text-slate-300 cursor-not-allowed opacity-75'
                    : 'bg-[#00c853] hover:bg-[#00b248] text-white cursor-pointer'
                }`}
              >
                {depositsFrozen ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    Deposits Frozen
                  </>
                ) : (
                  'Make First Deposit'
                )}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3 pr-4 font-semibold">Reference</th>
                    <th className="py-3 px-4 font-semibold">Description</th>
                    <th className="py-3 px-4 font-semibold">Method</th>
                    <th className="py-3 px-4 font-semibold text-right">Amount</th>
                    <th className="py-3 px-4 font-semibold text-right">Balance After</th>
                    <th className="py-3 pl-4 font-semibold text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {filtered.map((tx) => {
                    const isCredit = tx.type === 'deposit' || tx.type === 'refund';
                    return (
                      <tr key={tx.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-4 font-mono text-xs text-slate-400">{tx.reference}</td>
                        <td className="py-3 px-4 text-white font-medium">{tx.description}</td>
                        <td className="py-3 px-4 text-xs text-slate-300">{tx.method}</td>
                        <td
                          className={`py-3 px-4 text-right font-bold tabular-nums ${
                            isCredit ? 'text-[#00e676]' : 'text-rose-300'
                          }`}
                        >
                          {isCredit ? '+' : '-'}GHS {tx.amount.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-200 tabular-nums">
                          GHS {tx.balanceAfter.toFixed(2)}
                        </td>
                        <td className="py-3 pl-4 text-right text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          {new Date(tx.createdAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* MoMo Withdrawals Reconciliation & History */}
      <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.06] overflow-hidden">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-white">MoMo Withdrawals</h3>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {limits
                  ? `Fee ${limits.feePercent}% · Single max GHS ${limits.singleTxnLimit} · Daily remaining GHS ${limits.todayRemaining.toFixed(2)}`
                  : 'Default limits: min GHS 10 · single max GHS 1,000 · daily GHS 10,000 · fee 2%'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {apiConfigured && (
                <>
                  <input
                    type="date"
                    value={wDateFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWDateFilter(val);
                      loadWithdrawalData(wStatusFilter, val);
                    }}
                    aria-label="Filter withdrawals by date"
                    className="px-2.5 py-1.5 rounded-lg bg-[#0c1526] border border-white/10 text-xs text-slate-200 focus:border-[#ffc107] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={wLoading}
                    onClick={() => loadWithdrawalData()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0c1526] border border-white/10 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${wLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </>
              )}
            </div>
          </div>

          {apiConfigured && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: '', label: 'All' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'processing', label: 'Processing' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'failed', label: 'Failed' },
                  { id: 'refunded', label: 'Refunded' },
                ] as { id: '' | WithdrawalStatus; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id || 'all'}
                  type="button"
                  onClick={() => {
                    setWStatusFilter(tab.id);
                    loadWithdrawalData(tab.id, wDateFilter);
                  }}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    wStatusFilter === tab.id
                      ? 'bg-[#ffc107] text-[#0c1424]'
                      : 'bg-[#0c1526] text-slate-300 hover:text-white border border-white/[0.07]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {withdrawalSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl bg-[#0c1526] border border-white/[0.07] p-3 text-xs tabular-nums">
              <div>
                <span className="text-slate-400 block text-[11px]">Requests</span>
                <span className="font-bold text-white">{withdrawalSummary.count}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Total Amount</span>
                <span className="font-bold text-[#ffc107]">
                  GHS {Number(withdrawalSummary.totalAmount || 0).toFixed(2)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Completed</span>
                <span className="font-bold text-[#00e676]">{withdrawalSummary.completedCount}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Completed Amount</span>
                <span className="font-bold text-[#00e676]">
                  GHS {Number(withdrawalSummary.completedAmount || 0).toFixed(2)}
                </span>
              </div>
            </div>
          )}

          {wError && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3 text-xs text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{wError}</span>
            </div>
          )}

          {withdrawals.length === 0 ? (
            <div className="py-8 text-center border border-dashed border-white/10 rounded-2xl">
              <p className="text-sm font-bold text-white">No withdrawals recorded</p>
              <p className="text-xs text-slate-400 mt-1">
                {apiConfigured
                  ? 'Use Withdraw to send wallet funds straight to MTN MoMo, Telecel Cash, or AirtelTigo Money.'
                  : 'Preview withdrawals you initiate will appear here.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-2.5 pr-4 font-semibold">Reference</th>
                    <th className="py-2.5 px-4 font-semibold">Recipient</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Fee</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 pl-4 font-semibold text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {withdrawals.map((w) => (
                    <tr key={w.reference} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-4 font-mono text-slate-300">
                        <div>{w.reference}</div>
                        {w.clientRef && (
                          <div className="text-[10px] text-slate-500">Ref: {w.clientRef}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-mono text-white">{w.recipient?.phone}</div>
                        <div className="text-[10px] text-slate-400">
                          {w.recipient?.network}
                          {w.recipient?.name ? ` · ${w.recipient.name}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-[#ffc107] tabular-nums">
                        GHS {Number(w.amount || 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-300 tabular-nums">
                        GHS {Number(w.fee || 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            className={`font-semibold capitalize ${getWithdrawalStatusTextClass(
                              w.status
                            )}`}
                          >
                            {w.status}
                          </span>
                          {apiConfigured && (
                            <button
                              type="button"
                              disabled={refreshingWRef === w.reference}
                              onClick={() => handleRefreshSingleWithdrawal(w.reference)}
                              title="Refresh withdrawal status"
                              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${
                                  refreshingWRef === w.reference ? 'animate-spin' : ''
                                }`}
                              />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 pl-4 text-right text-slate-400 tabular-nums whitespace-nowrap">
                        {w.createdAt
                          ? new Date(w.createdAt).toLocaleString([], {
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
          )}
        </div>
      </section>

      <AccountLedgerSection
        apiConfigured={apiConfigured}
        datamartUserId={datamartUserId}
        onBalanceUpdate={onBalanceUpdate}
        onRefreshAccount={onRefreshBalance}
      />

      {withdrawOpen && (
        <WithdrawalModal
          balance={balance}
          defaultPhone={defaultPhone}
          apiConfigured={apiConfigured}
          withdrawalConfigured={withdrawalConfigured}
          limits={limits}
          onClose={() => setWithdrawOpen(false)}
          onWithdrawalCreated={handleWithdrawalCreated}
          onWithdrawalUpdated={handleWithdrawalUpdated}
        />
      )}
    </div>
  );
}

/* ------------------------------- Bulk Orders ------------------------------ */
interface BulkViewProps {
  balance: number;
  plans?: BundlePlan[];
  apiConfigured?: boolean;
  depositsFrozen?: boolean;
  onBack: () => void;
  onOpenDeposit: () => void;
  onSubmitBulk: (
    items: { recipient: string; network: NetworkId; plan: BundlePlan; ref?: string }[],
    batchIdempotencyKey: string
  ) => Promise<{
    ok: boolean;
    message?: string;
    summary?: {
      total: number;
      successful: number;
      failed: number;
      invalid: number;
      totalCharged: number;
      remainingBalance: number;
    };
  }>;
}

const LINE_NETWORK_ALIASES: Record<string, 'MTN' | 'ATigo' | 'Telecel'> = {
  MTN: 'MTN',
  YELLO: 'MTN',
  TELECEL: 'Telecel',
  AT: 'ATigo',
  ATIGO: 'ATigo',
  AT_PREMIUM: 'ATigo',
};

export function BulkView({
  balance,
  plans = BUNDLE_PLANS,
  apiConfigured = false,
  depositsFrozen = false,
  onBack,
  onOpenDeposit,
  onSubmitBulk,
}: BulkViewProps) {
  const [network, setNetwork] = useState<'MTN' | 'ATigo' | 'Telecel'>('MTN');
  const [rawText, setRawText] = useState(
    '0551234567 5 YELLO MY-001\n0201234567 10 TELECEL MY-002\n0271234567 2 AT_PREMIUM'
  );
  const [batchKey, setBatchKey] = useState(() => createIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitResult, setSubmitResult] = useState<{
    message?: string;
    summary?: {
      total: number;
      successful: number;
      failed: number;
      invalid: number;
      totalCharged: number;
      remainingBalance: number;
    };
  } | null>(null);
  const [verifyingBulk, setVerifyingBulk] = useState(false);
  const [bulkVerifyResult, setBulkVerifyResult] = useState<BulkVerifyResponse | null>(null);

  const networkPlans = useMemo(
    () => plans.filter((p) => p.network === network),
    [plans, network]
  );

  const parsed = useMemo(() => {
    const lines = rawText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const valid: { recipient: string; network: 'MTN' | 'ATigo' | 'Telecel'; plan: BundlePlan; ref?: string }[] = [];
    const invalid: string[] = [];

    for (const line of lines) {
      const parts = line.split(/[\s,;]+/);
      if (parts.length < 2) {
        invalid.push(`${line} (missing GB size)`);
        continue;
      }
      const digits = parts[0].replace(/\D/g, '');
      const phone =
        digits.startsWith('233') && digits.length === 12
          ? `0${digits.slice(3)}`
          : digits.length === 9
          ? `0${digits}`
          : digits;

      const gbVal = parseFloat(parts[1]);
      if (!/^0\d{9}$/.test(phone)) {
        invalid.push(`${line} (invalid 10-digit number)`);
        continue;
      }

      let lineNetwork: 'MTN' | 'ATigo' | 'Telecel' = network;
      let ref: string | undefined;

      if (parts[2]) {
        const alias = LINE_NETWORK_ALIASES[parts[2].toUpperCase()];
        if (alias) {
          lineNetwork = alias;
          ref = parts[3];
        } else {
          ref = parts[2];
        }
      }

      const targetPlans = plans.filter((p) => p.network === lineNetwork);
      const plan =
        targetPlans.find((p) => p.gb === gbVal) ||
        (Number.isFinite(gbVal) && gbVal > 0 && apiConfigured
          ? {
              id: `custom-${lineNetwork}-${gbVal}`,
              network: lineNetwork,
              label: `${gbVal}GB`,
              gb: gbVal,
              price: gbVal * 4,
              validity: 'No Expiry',
            }
          : undefined);

      if (!plan) {
        invalid.push(`${line} (${gbVal}GB not available on ${lineNetwork})`);
        continue;
      }
      valid.push({ recipient: phone, network: lineNetwork, plan, ref });
    }

    const totalGb = valid.reduce((sum, item) => sum + item.plan.gb, 0);
    const totalCost = valid.reduce((sum, item) => sum + item.plan.price, 0);
    const overLimit = valid.length > 50;
    return { valid, invalid, totalGb, totalCost, overLimit };
  }, [rawText, network, plans, apiConfigured]);

  const insufficient = !apiConfigured && parsed.totalCost > balance;

  const handleTextChange = (value: string) => {
    setRawText(value);
    setSubmitResult(null);
    setSubmitError('');
    setBatchKey(createIdempotencyKey());
  };

  const handleBulkSubmit = async () => {
    if (parsed.valid.length === 0 || parsed.overLimit || insufficient || submitting) return;
    setSubmitting(true);
    setSubmitError('');
    setSubmitResult(null);
    try {
      const res = await onSubmitBulk(parsed.valid, batchKey);
      if (!res.ok) {
        setSubmitError(res.message || 'Bulk purchase failed. You can safely retry.');
        return;
      }
      setSubmitResult({ message: res.message, summary: res.summary });
      setRawText('');
      setBulkVerifyResult(null);
      setBatchKey(createIdempotencyKey());
    } catch {
      setSubmitError('Network error. Retry safely — your batch key is preserved.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyBulk = async () => {
    const numbers = rawText
      .split('\n')
      .map((l) => l.trim().split(/[\s,;]+/)[0]?.replace(/\D/g, '') ?? '')
      .filter(Boolean)
      .slice(0, 100);

    if (numbers.length === 0) return;
    setVerifyingBulk(true);
    setBulkVerifyResult(null);
    try {
      const { payload } = await verifyBulkNumbers(numbers);
      setBulkVerifyResult(payload);
    } catch {
      setBulkVerifyResult({
        status: 'error',
        message: 'Could not reach bulk verification server.',
      });
    } finally {
      setVerifyingBulk(false);
    }
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </button>

      <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.06] overflow-hidden">
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#ffc107] text-[#0c1424] flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-white">Bulk Order Uploader</h2>
                <p className="text-xs text-slate-400">
                  Max 50 orders per batch · Format: <span className="font-mono">Phone GB [YELLO|TELECEL|AT_PREMIUM] [REF]</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {(['MTN', 'ATigo', 'Telecel'] as const).map((net) => (
                <button
                  key={net}
                  type="button"
                  onClick={() => {
                    setNetwork(net);
                    setSubmitResult(null);
                    setSubmitError('');
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    network === net
                      ? 'bg-[#ffc107] text-[#0c1424]'
                      : 'bg-[#0c1526] text-slate-300 border border-white/[0.08] hover:text-white'
                  }`}
                >
                  {net}
                </button>
              ))}
            </div>
          </div>

          {submitResult && (
            <div className="p-4 rounded-xl bg-[#00c853]/15 border border-[#00c853]/40 text-sm text-[#a7f3d0] space-y-1">
              <p className="font-bold">
                {submitResult.message || 'Bulk order batch processed.'}
              </p>
              {submitResult.summary && (
                <p className="text-xs tabular-nums">
                  Queued: {submitResult.summary.successful} · Failed: {submitResult.summary.failed} · Invalid: {submitResult.summary.invalid} · Charged: ₵{submitResult.summary.totalCharged.toFixed(2)} · Remaining Balance: ₵{submitResult.summary.remainingBalance.toFixed(2)}
                </p>
              )}
            </div>
          )}

          {submitError && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-3">
              <textarea
                rows={8}
                value={rawText}
                onChange={(e) => handleTextChange(e.target.value)}
                placeholder={'0551234567 5 YELLO MY-001\n0201234567 10 TELECEL MY-002\n0271234567 2 AT_PREMIUM'}
                className="w-full p-4 rounded-2xl bg-[#0c1526] border border-white/10 text-white font-mono text-sm leading-relaxed focus:border-[#ffc107] focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-400">
                  Default ({network}) sizes: {networkPlans.map((p) => `${p.gb}GB`).join(', ')}
                </p>
                <button
                  type="button"
                  disabled={verifyingBulk || !rawText.trim()}
                  onClick={handleVerifyBulk}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#162135] hover:bg-[#1e2d48] border border-white/15 text-xs font-bold text-[#ffc107] disabled:opacity-40 cursor-pointer"
                >
                  {verifyingBulk ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  )}
                  {verifyingBulk ? 'Verifying...' : 'Verify Numbers (Bulk)'}
                </button>
              </div>

              {bulkVerifyResult && (
                <div
                  className={`p-3 rounded-xl border text-xs space-y-2 ${
                    bulkVerifyResult.status === 'success'
                      ? 'bg-[#0c1526] border-[#00c853]/35 text-slate-200'
                      : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                  }`}
                >
                  {bulkVerifyResult.status === 'success' && bulkVerifyResult.summary ? (
                    <>
                      <div className="flex flex-wrap items-center gap-3 font-bold">
                        <span className="text-white">
                          Total: {bulkVerifyResult.summary.total}
                        </span>
                        <span className="text-[#00e676]">
                          Accepted: {bulkVerifyResult.summary.accepted}
                        </span>
                        <span className="text-rose-300">
                          Rejected: {bulkVerifyResult.summary.rejected}
                        </span>
                      </div>
                      {bulkVerifyResult.results &&
                        bulkVerifyResult.results.filter((r) => !r.accepted).length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-white/[0.08]">
                            {bulkVerifyResult.results
                              .filter((r) => !r.accepted)
                              .slice(0, 6)
                              .map((r, i) => (
                                <p key={`${r.number}-${i}`} className="font-mono text-[11px] text-rose-300">
                                  {r.number}: {r.reason || 'rejected'}
                                </p>
                              ))}
                          </div>
                        )}
                    </>
                  ) : (
                    <p>{bulkVerifyResult.message || 'Bulk verification failed.'}</p>
                  )}
                </div>
              )}

              {parsed.invalid.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Skipped lines ({parsed.invalid.length})
                  </div>
                  {parsed.invalid.slice(0, 4).map((msg) => (
                    <p key={msg} className="font-mono text-[11px]">{msg}</p>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-5 flex flex-col justify-between">
              <div className="space-y-3.5">
                <h3 className="text-sm font-bold text-white">Batch Summary</h3>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Valid Orders</span>
                  <span
                    className={`font-bold tabular-nums ${
                      parsed.overLimit ? 'text-rose-300' : 'text-white'
                    }`}
                  >
                    {parsed.valid.length} / 50
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Total Volume</span>
                  <span className="font-bold text-white tabular-nums">
                    {parsed.totalGb.toFixed(1)} GB
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Wallet Balance</span>
                  <span className="font-bold text-[#ffc107] tabular-nums">
                    ₵{balance.toFixed(2)}
                  </span>
                </div>
                <div className="pt-3 border-t border-white/[0.08] flex justify-between items-baseline">
                  <span className="text-sm text-slate-300 font-semibold">Est. Total</span>
                  <span className="text-xl font-extrabold text-[#00e676] tabular-nums">
                    ₵{parsed.totalCost.toFixed(2)}
                  </span>
                </div>
                {parsed.overLimit && (
                  <p className="text-xs text-rose-300">
                    Maximum 50 orders per batch. Remove {parsed.valid.length - 50} line(s).
                  </p>
                )}
              </div>

              <div className="mt-6">
                {insufficient && parsed.valid.length > 0 ? (
                  <button
                    type="button"
                    disabled={depositsFrozen}
                    onClick={depositsFrozen ? undefined : onOpenDeposit}
                    title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Deposit funds'}
                    className={`w-full inline-flex items-center justify-center gap-1.5 py-3 rounded-xl text-sm font-bold ${
                      depositsFrozen
                        ? 'bg-slate-600/70 text-slate-300 cursor-not-allowed opacity-75'
                        : 'bg-[#00c853] hover:bg-[#00b248] text-white cursor-pointer'
                    }`}
                  >
                    {depositsFrozen ? (
                      <>
                        <Lock className="w-4 h-4" />
                        Deposits Frozen
                      </>
                    ) : (
                      `Deposit ₵${(parsed.totalCost - balance).toFixed(2)} More`
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={parsed.valid.length === 0 || parsed.overLimit || submitting}
                    onClick={handleBulkSubmit}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#ffc107] disabled:opacity-40 text-[#0c1424] text-sm font-extrabold hover:brightness-105 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    {submitting
                      ? 'Submitting Batch...'
                      : `Submit ${parsed.valid.length} Order${parsed.valid.length === 1 ? '' : 's'}`}
                  </button>
                )}
                <p className="text-[10.5px] text-slate-500 text-center mt-2">
                  Protected by one batch X-Idempotency-Key
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------ Agent Store ------------------------------- */
interface AgentStoreViewProps {
  store: AgentStoreConfig;
  plans?: BundlePlan[];
  serviceAvailability?: ServiceAvailabilitySnapshot | null;
  onRefreshAvailability?: () => Promise<void>;
  onBack: () => void;
  onSaveStore: (store: AgentStoreConfig) => void;
}

export function AgentStoreView({
  store,
  plans = BUNDLE_PLANS,
  serviceAvailability = null,
  onRefreshAvailability,
  onBack,
  onSaveStore,
}: AgentStoreViewProps) {
  const [draft, setDraft] = useState<AgentStoreConfig>(store);
  const [copied, setCopied] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const storeUrl = `https://gigamartgh.shop/store/${draft.slug || 'my-shop'}`;

  const samplePlans = plans.filter((p) =>
    ['mtn-1', 'mtn-5', 'mtn-10', 'atigo-5', 'at-5', 'telecel-10', 'tc-10', 'chk-wassce'].includes(
      p.id
    )
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveStore(draft);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(storeUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </button>

      <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.06] overflow-hidden">
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#ffc107] text-[#0c1424] flex items-center justify-center">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-white">Agent Store Manager</h2>
                <p className="text-xs text-slate-400">
                  Set your retail markup and share your reseller link with customers
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0c1526] border border-white/15 text-xs font-bold text-[#ffc107] hover:bg-white/[0.06] cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Link Copied' : 'Copy Store Link'}
              <ExternalLink className="w-3 h-3 opacity-70" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Store Name
                </label>
                <input
                  type="text"
                  value={draft.storeName}
                  onChange={(e) => setDraft({ ...draft, storeName: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Store URL Slug
                  </label>
                  <input
                    type="text"
                    value={draft.slug}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white focus:border-[#ffc107] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Support WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={draft.whatsapp}
                    onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white focus:border-[#ffc107] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Profit Markup Percentage
                  </label>
                  <span className="text-sm font-extrabold text-[#00e676] tabular-nums">
                    +{draft.markupPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={1}
                  value={draft.markupPercent}
                  onChange={(e) =>
                    setDraft({ ...draft, markupPercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#ffc107] cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Storefront Announcement
                </label>
                <input
                  type="text"
                  value={draft.announcement}
                  onChange={(e) => setDraft({ ...draft, announcement: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-sm font-extrabold hover:brightness-105 cursor-pointer"
                >
                  Save Store Settings
                </button>
                {savedToast && (
                  <span className="text-xs font-bold text-[#00e676]">Saved!</span>
                )}
              </div>
            </form>

            {/* Retail Profit Preview */}
            <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-white">Price & Profit Preview</h3>
                <span className="text-[11px] font-semibold text-slate-400">
                  {draft.isPublished ? 'Active' : 'Draft'} · +{draft.markupPercent}%
                </span>
              </div>
              <div className="divide-y divide-white/[0.06]">
                {samplePlans.map((plan) => {
                  const retail = plan.price * (1 + draft.markupPercent / 100);
                  const profit = retail - plan.price;
                  return (
                    <div
                      key={plan.id}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-white">
                          {NETWORK_META[plan.network].name} {plan.label}
                        </span>
                        <span className="text-slate-400 ml-2 tabular-nums">
                          Cost GHS {plan.price.toFixed(2)}
                        </span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="font-bold text-white">
                          GHS {retail.toFixed(2)}
                        </span>
                        <span className="text-[#00e676] font-semibold ml-2">
                          (+{profit.toFixed(2)})
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 mt-4 font-mono truncate">
                {storeUrl}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
