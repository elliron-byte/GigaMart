import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Truck,
  Hourglass,
  Zap,
  Clock,
  Loader2,
  Search,
  SlidersHorizontal,
  Phone,
  FileText,
  Hash,
  Copy,
  Check,
  Calendar,
  Receipt,
  AlertCircle,
  CheckCircle2,
  PauseCircle,
  MessageSquare,
  X,
} from 'lucide-react';
import { NetworkId, OrderRecord } from '../types';
import { MtnLogo, AtigoLogo, TelecelLogo, CheckersLogo } from './BrandLogos';
import { CustomerReceiptModal } from './CustomerReceiptModal';
import { WebhookEventsCard } from './WebhookEventsCard';
import {
  DeliveryTrackerData,
  PurchaseHistoryItem,
  AccountPagination,
  OrderStatusData,
  CancelOrderData,
  fetchDeliveryTracker,
  fetchPurchaseHistory,
  checkOrderStatus,
  checkCheckerOrderStatus,
  cancelOrder,
  getCancelOrderErrorMessage,
  formatNetworkCode,
  mapOrderStatusLabel,
} from '../lib/datamartApi';
import { resolveMergedOrderStatus } from '../lib/orderStatusMerge';
import { computeDeliveryDurationLabel } from '../lib/deliveryDuration';

interface PurchaseHistoryViewProps {
  orders: OrderRecord[];
  apiConfigured?: boolean;
  webhookConfigured?: boolean;
  datamartUserId?: string;
  storeName?: string;
  supportWhatsapp?: string;
  onBack: () => void;
  onPlaceNewOrder: () => void;
  onOpenChat?: () => void;
  onRefreshAccount?: () => Promise<void>;
  onUpdateOrderStatus?: (reference: string, data: OrderStatusData) => void;
  onOrderCancelled?: (reference: string, data: CancelOrderData) => void;
}

type HistoryOrderItem = OrderRecord & {
  trackingId?: string;
};

type StatusFilterValue =
  | 'ALL'
  | 'Delivered'
  | 'Completed'
  | 'Processing'
  | 'Pending'
  | 'Waiting'
  | 'Paused'
  | 'Failed'
  | 'Cancelled'
  | 'Refunded';

type DateRangeValue = 'ALL' | 'TODAY' | '7D' | '30D';

function mapApiNetworkToId(raw?: string): NetworkId {
  const upper = String(raw || '').toUpperCase();
  if (upper === 'TELECEL') return 'Telecel';
  if (upper === 'AT_PREMIUM' || upper === 'ATIGO' || upper === 'AT') return 'ATigo';
  if (upper.includes('CHECK') || upper.includes('WAEC') || upper.includes('BECE')) return 'Checkers';
  return 'MTN';
}

function formatShortDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dayMonth = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const time = d
    .toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
    .toLowerCase();
  return `${dayMonth} at ${time}`;
}

function formatCompactDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dayMonth = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const time = d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${dayMonth} at ${time}`;
}

function formatCheckedClock(date: Date | null): string {
  if (!date) return '—';
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function getStatusBadgeClasses(status: OrderRecord['status']): {
  pill: string;
  dot: string;
  box: string;
  boxTitle: string;
} {
  switch (status) {
    case 'Delivered':
    case 'Completed':
      return {
        pill: 'bg-emerald-500/15 text-[#34d399] border-emerald-500/30',
        dot: 'bg-[#22c55e]',
        box: 'bg-emerald-500/[0.08] border-emerald-500/30',
        boxTitle: 'text-[#34d399]',
      };
    case 'Processing':
      return {
        pill: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        dot: 'bg-sky-400',
        box: 'bg-sky-500/[0.08] border-sky-500/30',
        boxTitle: 'text-sky-300',
      };
    case 'Paused':
      return {
        pill: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
        dot: 'bg-orange-400',
        box: 'bg-orange-500/[0.1] border-orange-500/35',
        boxTitle: 'text-orange-300',
      };
    case 'Waiting':
    case 'Pending':
      return {
        pill: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        dot: 'bg-amber-400',
        box: 'bg-amber-500/[0.08] border-amber-500/30',
        boxTitle: 'text-amber-300',
      };
    case 'Failed':
      return {
        pill: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        dot: 'bg-rose-400',
        box: 'bg-rose-500/[0.08] border-rose-500/30',
        boxTitle: 'text-rose-300',
      };
    default:
      return {
        pill: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
        dot: 'bg-slate-400',
        box: 'bg-slate-500/[0.08] border-slate-500/25',
        boxTitle: 'text-slate-300',
      };
  }
}

function getNetworkTile(network: NetworkId) {
  switch (network) {
    case 'MTN':
      return <MtnLogo compact />;
    case 'ATigo':
      return <AtigoLogo compact />;
    case 'Telecel':
      return <TelecelLogo compact />;
    default:
      return <CheckersLogo compact />;
  }
}

function deriveShortTrackId(order: HistoryOrderItem): string {
  if (order.trackingId) return String(order.trackingId);
  if (order.purchaseId) return String(order.purchaseId).slice(-8);
  const raw = order.orderReference || order.id;
  return raw.length > 10 ? raw.slice(-8) : raw;
}

export function PurchaseHistoryView({
  orders,
  apiConfigured = false,
  webhookConfigured = false,
  datamartUserId = '',
  storeName = 'GigaMart',
  supportWhatsapp = '',
  onBack,
  onPlaceNewOrder,
  onOpenChat,
  onRefreshAccount,
  onUpdateOrderStatus,
  onOrderCancelled,
}: PurchaseHistoryViewProps) {
  // Delivery tracker state
  const [trackerData, setTrackerData] = useState<DeliveryTrackerData | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [trackerError, setTrackerError] = useState('');

  // Full account purchase history from DataMart API
  const [liveHistory, setLiveHistory] = useState<PurchaseHistoryItem[]>([]);
  const [historyPagination, setHistoryPagination] = useState<AccountPagination | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [refreshingAll, setRefreshingAll] = useState(false);

  // Filters & search
  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [networkFilter, setNetworkFilter] = useState<'ALL' | NetworkId>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('ALL');
  const [dateRange, setDateRange] = useState<DateRangeValue>('ALL');

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Per-order refresh & receipt modal
  const [refreshingOrderId, setRefreshingOrderId] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<HistoryOrderItem | null>(null);

  // Reference Lookup inside Filters
  const [refInput, setRefInput] = useState('');
  const [checkingRef, setCheckingRef] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    data: OrderStatusData & { serialNumber?: string; pin?: string };
    source: 'live' | 'local';
  } | null>(null);

  // Cancel confirmation modal
  const [cancelTarget, setCancelTarget] = useState<{
    reference: string;
    label: string;
    amount?: number;
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelBanner, setCancelBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const loadTracker = async () => {
    try {
      const res = await fetchDeliveryTracker();
      if (res.ok && res.payload.data) {
        setTrackerData(res.payload.data);
        setTrackerError('');
      } else {
        setTrackerError(
          res.payload.code === 'MISSING_API_KEY'
            ? 'Live delivery queue speeds are currently unavailable. Please try again later.'
            : res.payload.message || 'Could not load live delivery tracker.'
        );
      }
      setLastCheckedAt(new Date());
    } catch {
      setTrackerError('Temporary connection issue checking delivery progress.');
      setLastCheckedAt(new Date());
    }
  };

  const loadHistoryPage = async (page: number, append = false) => {
    if (!apiConfigured) return;
    if (!datamartUserId) {
      await onRefreshAccount?.();
      return;
    }
    if (append) {
      setLoadingMore(true);
    } else {
      setLoadingHistory(true);
    }
    setHistoryError('');
    try {
      const res = await fetchPurchaseHistory(datamartUserId, page, 50);
      if (res.ok && res.payload.data) {
        const d = res.payload.data;
        const items = Array.isArray(d)
          ? d
          : d.purchases ?? d.history ?? d.orders ?? [];
        const pagination = Array.isArray(d) ? null : d.pagination ?? null;
        setLiveHistory((prev) => (append ? [...prev, ...items] : items));
        setHistoryPagination(pagination);
      } else {
        setHistoryError(res.payload.message || 'Could not load account purchase history.');
      }
    } catch {
      setHistoryError('Could not reach purchase history server.');
    } finally {
      setLoadingHistory(false);
      setLoadingMore(false);
    }
  };

  const handleRefreshAll = async () => {
    if (refreshingAll) return;
    setRefreshingAll(true);
    await Promise.all([loadTracker(), loadHistoryPage(1, false)]);
    setTimeout(() => setRefreshingAll(false), 400);
  };

  useEffect(() => {
    void loadTracker();
    const interval = setInterval(() => {
      if (!document.hidden) {
        void loadTracker();
      }
    }, 20_000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiConfigured]);

  useEffect(() => {
    if (apiConfigured && datamartUserId) {
      void loadHistoryPage(1, false);
    } else if (apiConfigured && !datamartUserId) {
      void onRefreshAccount?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiConfigured, datamartUserId]);

  // Merge live DataMart account history + local/Paystack orders without duplicates
  const allOrders = useMemo<HistoryOrderItem[]>(() => {
    const mergedMap = new Map<string, HistoryOrderItem>();
    const refToKey = new Map<string, string>();

    const registerKeys = (order: HistoryOrderItem, canonicalKey: string) => {
      [order.orderReference, order.purchaseId, order.transactionReference, order.id]
        .filter((v): v is string => Boolean(v && v.trim()))
        .forEach((v) => refToKey.set(v.trim().toLowerCase(), canonicalKey));
    };

    // 1. Add local/Paystack orders first
    for (const order of orders) {
      const key = (order.orderReference || order.id).toLowerCase();
      const item: HistoryOrderItem = { ...order };
      mergedMap.set(key, item);
      registerKeys(item, key);
    }

    // 2. Overlay live DataMart account history (all orders since account creation)
    for (const raw of liveHistory) {
      const resolvedRef = String(
        raw.orderReference || raw.reference || raw.geonetReference || raw.originalReference || ''
      ).trim();
      const id = String(resolvedRef || raw._id || raw.id || '').trim();
      if (!id) continue;
      const network = mapApiNetworkToId(raw.network);
      const gb = Number(raw.capacity ?? 0);
      const amount = Number(raw.price ?? raw.amount ?? 0);
      const createdAt = raw.createdAt || new Date().toISOString();
      const updatedAt = raw.deliveredAt || raw.completedAt || raw.updatedAt || createdAt;
      const status = mapOrderStatusLabel(String(raw.orderStatus ?? raw.status ?? 'pending'));
      const trackingId =
        raw.trackingId !== undefined && raw.trackingId !== null
          ? String(raw.trackingId)
          : raw.trackId !== undefined && raw.trackId !== null
          ? String(raw.trackId)
          : raw.apiOrderId !== undefined && raw.apiOrderId !== null
          ? String(raw.apiOrderId)
          : undefined;

      const candidateKeys = [
        resolvedRef,
        raw.orderReference,
        raw.reference,
        raw.geonetReference,
        raw.originalReference,
        raw._id,
        raw.id,
        raw.transactionReference,
      ]
        .filter((v): v is string => Boolean(v && v.trim()))
        .map((v) => v.trim().toLowerCase());

      let existingKey: string | undefined;
      for (const ck of candidateKeys) {
        const hit = refToKey.get(ck);
        if (hit) {
          existingKey = hit;
          break;
        }
      }

      if (existingKey) {
        const existing = mergedMap.get(existingKey)!;
        const incomingPhone = String(raw.phoneNumber || raw.recipient || '').trim();
        const isIncomingFull = /^\d{9,15}$/.test(incomingPhone.replace(/\D/g, '')) && !incomingPhone.includes('*');
        const isExistingFull =
          /^\d{9,15}$/.test(existing.recipient.replace(/\D/g, '')) && !existing.recipient.includes('*');
        const recipient = isExistingFull
          ? existing.recipient
          : isIncomingFull
          ? incomingPhone
          : existing.recipient && existing.recipient !== '—'
          ? existing.recipient
          : incomingPhone || '—';

        const decision = resolveMergedOrderStatus(existing, status, updatedAt);
        const merged: HistoryOrderItem = {
          ...existing,
          recipient,
          status: decision.status,
          source: decision.source,
          updatedAt: decision.updatedAt ?? existing.updatedAt,
          createdAt: existing.createdAt || createdAt,
          orderReference: resolvedRef || existing.orderReference,
          purchaseId: raw._id || raw.id || existing.purchaseId,
          transactionReference: raw.transactionReference || existing.transactionReference,
          processingMethod: raw.processingMethod || existing.processingMethod,
          trackingId: trackingId ?? existing.trackingId,
        };
        mergedMap.set(existingKey, merged);
        registerKeys(merged, existingKey);
      } else {
        const canonicalKey = id.toLowerCase();
        const item: HistoryOrderItem = {
          id,
          network,
          planLabel: network === 'Checkers' ? `${raw.network || 'Checker'}` : `${gb}GB`,
          recipient: String(raw.phoneNumber || raw.recipient || '—'),
          gb,
          amount: Number.isFinite(amount) ? amount : 0,
          status,
          createdAt,
          updatedAt,
          processingMethod: raw.processingMethod,
          source: network === 'Checkers' ? 'Checker' : 'Single',
          orderReference: resolvedRef || id,
          purchaseId: raw._id || raw.id,
          transactionReference: raw.transactionReference,
          trackingId,
        };
        mergedMap.set(canonicalKey, item);
        registerKeys(item, canonicalKey);
      }
    }

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [orders, liveHistory]);

  // Persist to Firestore when DataMart genuinely moves past a manual admin status override
  const syncedOverrideKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!onUpdateOrderStatus || orders.length === 0 || liveHistory.length === 0) return;
    for (const order of orders) {
      if (typeof order.source !== 'string' || !order.source.startsWith('AO:')) continue;
      const orderRef = (order.orderReference || order.id || '').trim().toLowerCase();
      const orderPid = (order.purchaseId || '').trim().toLowerCase();
      const matchedRaw = liveHistory.find((raw) => {
        const keys = [
          raw.orderReference,
          raw.reference,
          raw.geonetReference,
          raw.originalReference,
          raw._id,
          raw.id,
          raw.transactionReference,
        ]
          .filter((v): v is string => Boolean(v && v.trim()))
          .map((v) => v.trim().toLowerCase());
        return (orderRef && keys.includes(orderRef)) || (orderPid && keys.includes(orderPid));
      });
      if (!matchedRaw) continue;
      const dmStatus = mapOrderStatusLabel(String(matchedRaw.orderStatus ?? matchedRaw.status ?? 'pending'));
      const dmUpdatedAt =
        matchedRaw.deliveredAt || matchedRaw.completedAt || matchedRaw.updatedAt || matchedRaw.createdAt;
      const decision = resolveMergedOrderStatus(order, dmStatus, dmUpdatedAt);
      if (!decision.clearedAdminOverride) continue;
      const syncKey = `${order.id}:${dmStatus}`;
      if (syncedOverrideKeysRef.current.has(syncKey)) continue;
      syncedOverrideKeysRef.current.add(syncKey);
      onUpdateOrderStatus(order.orderReference || order.id, {
        orderId: String(matchedRaw._id || matchedRaw.id || order.purchaseId || order.id),
        reference: String(
          matchedRaw.orderReference || matchedRaw.reference || order.orderReference || order.id
        ),
        network: String(matchedRaw.network || order.network),
        capacity: Number(matchedRaw.capacity ?? order.gb),
        phoneNumber: String(matchedRaw.phoneNumber || matchedRaw.recipient || order.recipient),
        price: Number(matchedRaw.price ?? matchedRaw.amount ?? order.amount),
        orderStatus: String(matchedRaw.orderStatus ?? matchedRaw.status ?? dmStatus),
        processingMethod: matchedRaw.processingMethod,
        createdAt: matchedRaw.createdAt || order.createdAt,
        updatedAt: dmUpdatedAt || new Date().toISOString(),
      });
    }
  }, [orders, liveHistory, onUpdateOrderStatus]);

  const activeFilterCount =
    (networkFilter !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (dateRange !== 'ALL' ? 1 : 0);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = new Date();
    const todayStr = now.toDateString();

    return allOrders.filter((order) => {
      const effectiveStatus: OrderRecord['status'] =
        order.status === 'Paused' ||
        ((order.source === 'Flagged' || order.flagged) && order.status === 'Waiting')
          ? 'Paused'
          : order.status;
      if (networkFilter !== 'ALL' && order.network !== networkFilter) return false;
      if (statusFilter !== 'ALL' && effectiveStatus !== statusFilter) return false;

      if (dateRange !== 'ALL') {
        const orderDate = new Date(order.createdAt);
        if (dateRange === 'TODAY' && orderDate.toDateString() !== todayStr) return false;
        if (dateRange === '7D' && now.getTime() - orderDate.getTime() > 7 * 86400_000) return false;
        if (dateRange === '30D' && now.getTime() - orderDate.getTime() > 30 * 86400_000) return false;
      }

      if (!q) return true;
      return (
        order.recipient.toLowerCase().includes(q) ||
        order.id.toLowerCase().includes(q) ||
        (order.orderReference?.toLowerCase().includes(q) ?? false) ||
        (order.trackingId?.toLowerCase().includes(q) ?? false) ||
        (order.purchaseId?.toLowerCase().includes(q) ?? false) ||
        order.network.toLowerCase().includes(q) ||
        order.planLabel.toLowerCase().includes(q)
      );
    });
  }, [allOrders, networkFilter, statusFilter, dateRange, query]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  const handleCopyAllDetails = (order: HistoryOrderItem) => {
    const ref = order.orderReference || order.id;
    const track = deriveShortTrackId(order);
    const lines = [
      `Network: ${order.network}`,
      `Package: ${order.planLabel}`,
      `Amount: GH₵${order.amount.toFixed(2)}`,
      `Status: ${order.status}`,
      `Phone: ${order.recipient}`,
      `Ref: ${ref}`,
      `Track: ${track}`,
      order.pinSerial ? `PIN/Serial: ${order.pinSerial}` : '',
      `Placed: ${formatCompactDateTime(order.createdAt)}`,
      order.updatedAt && order.updatedAt !== order.createdAt
        ? `${order.status}: ${formatShortDateTime(order.updatedAt)}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    void handleCopy(`all-${order.id}`, lines);
  };

  const runStatusCheck = async (rawRef: string, orderRowId?: string) => {
    const ref = rawRef.trim();
    if (!ref) return;

    setLookupError('');
    if (orderRowId) {
      setRefreshingOrderId(orderRowId);
    } else {
      setCheckingRef(true);
      setLookupResult(null);
    }

    try {
      if (apiConfigured) {
        const tryCheckerFirst = ref.toUpperCase().startsWith('CHK');
        if (tryCheckerFirst) {
          const chkRes = await checkCheckerOrderStatus(ref);
          if (chkRes.ok && chkRes.payload.data) {
            const c = chkRes.payload.data;
            setLookupResult({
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
          const d = res.payload.data;
          setLookupResult({ data: d, source: 'live' });
          onUpdateOrderStatus?.(ref, d);
          // Also update liveHistory list entry so status updates immediately
          setLiveHistory((prev) =>
            prev.map((item) => {
              const match =
                item.orderReference?.toLowerCase() === ref.toLowerCase() ||
                item.reference?.toLowerCase() === ref.toLowerCase() ||
                item._id === d.orderId ||
                item.id === d.orderId;
              if (!match) return item;
              return {
                ...item,
                orderStatus: d.orderStatus,
                status: d.orderStatus,
                updatedAt: d.updatedAt ?? new Date().toISOString(),
              };
            })
          );
          return;
        }

        if (!tryCheckerFirst && res.status === 404) {
          const chkRes = await checkCheckerOrderStatus(ref);
          if (chkRes.ok && chkRes.payload.data) {
            const c = chkRes.payload.data;
            setLookupResult({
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

        setLookupError(res.payload.message || `Order "${ref}" not found.`);
        return;
      }

      const localMatch = allOrders.find(
        (o) =>
          o.orderReference?.toLowerCase() === ref.toLowerCase() ||
          o.id.toLowerCase() === ref.toLowerCase()
      );
      if (localMatch) {
        setLookupResult({
          source: 'local',
          data: {
            orderId: localMatch.purchaseId || localMatch.id,
            reference: localMatch.orderReference || localMatch.id,
            phoneNumber: localMatch.recipient,
            network: localMatch.network,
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

      setLookupError('No matching order reference found or live lookup is temporarily unavailable.');
    } catch {
      setLookupError('Could not reach the order status server. Please retry.');
    } finally {
      setCheckingRef(false);
      setRefreshingOrderId(null);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || cancelling) return;
    const ref = cancelTarget.reference;
    setCancelling(true);
    setCancelBanner(null);

    try {
      if (apiConfigured) {
        const res = await cancelOrder(ref, cancelReason);
        if (!res.ok || !res.payload.data) {
          setCancelBanner({
            type: 'error',
            text: getCancelOrderErrorMessage(res.payload.code, res.payload.message),
          });
          setCancelTarget(null);
          return;
        }
        const d = res.payload.data;
        onOrderCancelled?.(ref, d);
        setLiveHistory((prev) =>
          prev.map((item) =>
            item.orderReference?.toLowerCase() === ref.toLowerCase() ||
            item.reference?.toLowerCase() === ref.toLowerCase()
              ? {
                  ...item,
                  orderStatus: 'cancelled',
                  status: 'cancelled',
                  updatedAt: d.cancelledAt || new Date().toISOString(),
                }
              : item
          )
        );
        setCancelBanner({
          type: d.alreadyCancelled ? 'info' : 'success',
          text: d.alreadyCancelled
            ? `Order ${d.reference || ref} was already cancelled.`
            : res.payload.message ||
              `Order ${d.reference || ref} cancelled. GH₵${Number(d.refundAmount ?? 0).toFixed(2)} refunded.`,
        });
        setCancelTarget(null);
        return;
      }

      const localMatch = orders.find(
        (o) =>
          o.orderReference?.toLowerCase() === ref.toLowerCase() ||
          o.id.toLowerCase() === ref.toLowerCase()
      );
      if (localMatch && (localMatch.status === 'Pending' || localMatch.status === 'Waiting')) {
        onOrderCancelled?.(ref, {
          reference: localMatch.orderReference || localMatch.id,
          orderId: localMatch.purchaseId || localMatch.id,
          orderStatus: 'cancelled',
          previousStatus: localMatch.status.toLowerCase(),
          refunded: true,
          refundAmount: localMatch.amount,
          refundReference: `LOCAL-CANCEL-${localMatch.id}`,
          cancelledAt: new Date().toISOString(),
        });
        setCancelBanner({
          type: 'success',
          text: `Order ${ref} cancelled. GH₵${localMatch.amount.toFixed(2)} returned to your wallet.`,
        });
        setCancelTarget(null);
      }
    } catch {
      setCancelBanner({
        type: 'error',
        text: 'Could not reach the cancel order server. Please retry.',
      });
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  };

  const fastLane = trackerData?.fastLane ?? trackerData?.lastDelivered ?? null;
  const standardQueue = trackerData?.standardQueue ?? null;
  const fastLaneDurationLabel = computeDeliveryDurationLabel(
    fastLane?.summary,
    fastLane?.duration
  );
  const standardDurationLabel = computeDeliveryDurationLabel(
    standardQueue?.summary,
    standardQueue?.duration
  );
  const lastDeliveredDurationLabel = computeDeliveryDurationLabel(
    trackerData?.lastDelivered?.summary,
    trackerData?.lastDelivered?.duration
  );
  const totalLabel = historyPagination?.totalItems
    ? Math.max(allOrders.length, historyPagination.totalItems)
    : allOrders.length;
  const hasMorePages =
    historyPagination !== null && historyPagination.currentPage < historyPagination.totalPages;

  return (
    <div className="space-y-4 max-w-[780px] mx-auto">
      {/* Top navigation row */}
      <div className="flex items-center justify-between gap-3">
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
          className="px-3.5 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold hover:brightness-105 cursor-pointer"
        >
          New Order
        </button>
      </div>

      {/* Page Title Row (matches photo) */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="text-[26px] sm:text-[30px] font-extrabold text-white tracking-tight leading-tight">
            Purchase History
          </h1>
          <p className="text-[13.5px] text-slate-400 mt-0.5">
            Track your data orders
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleRefreshAll()}
          disabled={refreshingAll || loadingHistory}
          aria-label="Refresh purchase history and delivery progress"
          title="Refresh orders & delivery tracker"
          className="w-11 h-11 rounded-2xl bg-[#141d2e] hover:bg-white/[0.08] border border-white/[0.08] text-slate-200 flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer shrink-0"
        >
          <RefreshCw
            className={`w-5 h-5 ${refreshingAll || loadingHistory ? 'animate-spin' : ''}`}
          />
        </button>
      </div>

      {/* Delivery Progress Tracker Card (matches photo structure) */}
      <section className="rounded-[20px] bg-[#101c31] border border-sky-400/20 p-4 sm:p-5 space-y-3.5 shadow-xl shadow-black/20">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[15px] font-extrabold text-sky-200">
            <Truck className="w-4.5 h-4.5 text-sky-400 shrink-0" />
            <span>Delivery Progress</span>
          </div>
          {trackerData?.scanner && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
              <span
                className={`w-2 h-2 rounded-full ${
                  trackerData.scanner.active
                    ? 'bg-[#22c55e]'
                    : trackerData.scanner.waiting
                    ? 'bg-amber-400'
                    : 'bg-slate-500'
                }`}
                aria-hidden="true"
              />
              {trackerData.scanner.active
                ? 'Active'
                : trackerData.scanner.waiting
                ? `Waiting${trackerData.scanner.waitSeconds ? ` · ${trackerData.scanner.waitSeconds}s` : ''}`
                : 'Idle'}
            </span>
          )}
        </div>

        {/* Status Message Strip */}
        <div className="rounded-[14px] bg-[#0c1526] border border-white/[0.08] px-4 py-3 flex items-center gap-3">
          <Hourglass className="w-5 h-5 text-amber-400 shrink-0" />
          <p className="text-[13.5px] font-semibold text-amber-200 leading-snug">
            {trackerData?.message
              ? trackerData.message
              : trackerError
              ? trackerError
              : 'Loading live delivery queue status...'}
          </p>
        </div>

        {/* Fast Lane / Standard Queue / Last Delivered Cards */}
        {(fastLane || standardQueue || trackerData?.lastDelivered?.summary) && (
          <div className="rounded-[14px] overflow-hidden border border-white/[0.08] divide-y divide-white/[0.06]">
            {fastLane?.summary && (
              <div className="bg-emerald-500/[0.09] px-4 py-3.5 space-y-1.5">
                {fastLaneDurationLabel && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ffc107]/15 border border-[#ffc107]/40 text-[#ffc107] text-[12px] font-extrabold">
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Delivery time: {fastLaneDurationLabel}</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[14px] font-extrabold text-[#34d399]">
                    <Zap className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
                    <span>{trackerData?.fastLane ? 'Fast lane' : 'Last delivered'}</span>
                  </div>
                  {fastLane.trackingId && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/25 text-[#6ee7b7] font-mono text-[12px] font-bold shrink-0">
                      #{fastLane.trackingId}
                    </span>
                  )}
                </div>
                <p className="text-[12.5px] text-emerald-200/85 sm:pl-6 whitespace-normal break-words leading-relaxed">
                  {fastLane.summary}
                </p>
              </div>
            )}

            {standardQueue?.summary && (
              <div className="bg-sky-500/[0.09] px-4 py-3.5 space-y-1.5">
                {standardDurationLabel && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-400/15 border border-sky-400/35 text-sky-200 text-[12px] font-extrabold">
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Delivery time: {standardDurationLabel}</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[14px] font-extrabold text-sky-300">
                    <Clock className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>Standard queue</span>
                  </div>
                  {standardQueue.trackingId && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-sky-500/20 border border-sky-400/25 text-sky-200 font-mono text-[12px] font-bold shrink-0">
                      #{standardQueue.trackingId}
                    </span>
                  )}
                </div>
                <p className="text-[12.5px] text-sky-200/85 sm:pl-6 whitespace-normal break-words leading-relaxed">
                  {standardQueue.summary}
                </p>
              </div>
            )}

            {trackerData?.lastDelivered?.summary &&
              trackerData?.fastLane?.summary &&
              trackerData.lastDelivered.summary !== trackerData.fastLane.summary && (
                <div className="bg-emerald-500/[0.06] px-4 py-3.5 space-y-1.5">
                  {lastDeliveredDurationLabel && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ffc107]/15 border border-[#ffc107]/40 text-[#ffc107] text-[12px] font-extrabold">
                      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Delivery time: {lastDeliveredDurationLabel}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[13.5px] font-extrabold text-[#34d399]">
                      <CheckCircle2 className="w-4 h-4 text-[#34d399] shrink-0" />
                      <span>Last delivered</span>
                    </div>
                    {trackerData.lastDelivered.trackingId && (
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/25 text-[#6ee7b7] font-mono text-[12px] font-bold shrink-0">
                        #{trackerData.lastDelivered.trackingId}
                      </span>
                    )}
                  </div>
                  <p className="text-[12.5px] text-emerald-200/85 sm:pl-6 font-mono whitespace-normal break-words leading-relaxed">
                    {trackerData.lastDelivered.summary}
                  </p>
                </div>
              )}
          </div>
        )}

        {/* Your Orders Currently in Batch (uncompleted) */}
        {trackerData?.yourOrders?.inCurrentBatch &&
          trackerData.yourOrders.inCurrentBatch.length > 0 && (
            <div className="rounded-xl bg-[#0c1526] border border-white/[0.08] p-3 space-y-1.5">
              <p className="text-[11px] font-bold text-slate-300 uppercase tracking-wide">
                Your Orders in Current Batch
              </p>
              <div className="divide-y divide-white/[0.06]">
                {trackerData.yourOrders.inCurrentBatch.map((item, idx) => (
                  <div
                    key={`cur-${item.phone}-${idx}`}
                    className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-white whitespace-nowrap">
                        {item.phone}
                      </span>
                      <span className="text-slate-400">
                        · {formatNetworkCode(item.network)} {item.capacity}GB
                      </span>
                    </div>
                    <span className="font-bold text-amber-300 shrink-0 capitalize">
                      {item.deliveryStatus}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* Your Orders in Last Delivered Batch (completed) */}
        {trackerData?.yourOrders?.inLastDeliveredBatch &&
          trackerData.yourOrders.inLastDeliveredBatch.length > 0 && (
            <div className="rounded-xl bg-[#0c1526] border border-emerald-500/20 p-3 space-y-1.5">
              <p className="text-[11px] font-bold text-[#34d399] uppercase tracking-wide">
                Your Completed Orders (Last Batch)
              </p>
              <div className="divide-y divide-white/[0.06]">
                {trackerData.yourOrders.inLastDeliveredBatch.map((item, idx) => (
                  <div
                    key={`done-${item.phone}-${idx}`}
                    className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-white whitespace-nowrap">
                        {item.phone}
                      </span>
                      <span className="text-slate-400">
                        · {formatNetworkCode(item.network)} {item.capacity}GB
                      </span>
                    </div>
                    <span className="font-bold text-[#34d399] shrink-0 capitalize">
                      {item.deliveryStatus}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* Checking Now line */}
        {trackerData?.checkingNow?.summary && (
          <div className="flex items-start gap-2 text-[13px] font-semibold text-sky-300 pt-0.5">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400 shrink-0 mt-0.5" />
            <span className="font-mono whitespace-normal break-words leading-snug">
              {trackerData.checkingNow.summary}
            </span>
          </div>
        )}

        <p className="text-[11.5px] font-medium text-sky-300/80 tabular-nums">
          Last checked {formatCheckedClock(lastCheckedAt)}
        </p>
      </section>

      {/* Search Bar (matches photo) */}
      <div className="relative">
        <Search className="w-4.5 h-4.5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search phone, reference..."
          className="w-full pl-11 pr-4 py-3.5 rounded-[16px] bg-[#141d2e] border border-white/[0.08] text-[14.5px] text-white placeholder:text-slate-400 focus:border-[#ffc107] focus:outline-none"
        />
      </div>

      {/* Filters Toggle Button (matches photo) */}
      <button
        type="button"
        onClick={() => setFiltersOpen((prev) => !prev)}
        className="w-full py-3 px-4 rounded-[16px] bg-[#141d2e] hover:bg-white/[0.06] border border-white/[0.08] flex items-center justify-center gap-2 text-[14px] font-bold text-slate-200 transition-colors cursor-pointer"
      >
        <SlidersHorizontal className="w-4 h-4 text-slate-300" />
        <span>
          Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
        </span>
      </button>

      {/* Collapsible Filter Panel + Reference Lookup */}
      {filtersOpen && (
        <section className="rounded-[18px] bg-[#141d2e] border border-white/[0.08] p-4 sm:p-5 space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-300">Network</p>
            <div className="flex flex-wrap gap-2">
              {(['ALL', 'MTN', 'ATigo', 'Telecel', 'Checkers'] as const).map((net) => (
                <button
                  key={net}
                  type="button"
                  onClick={() => setNetworkFilter(net)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    networkFilter === net
                      ? 'bg-[#ffc107] text-[#0c1424]'
                      : 'bg-[#0c1526] text-slate-300 border border-white/[0.08] hover:text-white'
                  }`}
                >
                  {net === 'ALL' ? 'All Networks' : net === 'ATigo' ? 'AirtelTigo' : net}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-300">Status</p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  'ALL',
                  'Delivered',
                  'Completed',
                  'Processing',
                  'Pending',
                  'Waiting',
                  'Paused',
                  'Failed',
                  'Cancelled',
                  'Refunded',
                ] as StatusFilterValue[]
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    statusFilter === st
                      ? 'bg-[#ffc107] text-[#0c1424]'
                      : 'bg-[#0c1526] text-slate-300 border border-white/[0.08] hover:text-white'
                  }`}
                >
                  {st === 'ALL' ? 'All Statuses' : st}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-300">Date Range</p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'ALL', label: 'All Time' },
                  { id: 'TODAY', label: 'Today' },
                  { id: '7D', label: 'Last 7 Days' },
                  { id: '30D', label: 'Last 30 Days' },
                ] as { id: DateRangeValue; label: string }[]
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDateRange(d.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    dateRange === d.id
                      ? 'bg-[#ffc107] text-[#0c1424]'
                      : 'bg-[#0c1526] text-slate-300 border border-white/[0.08] hover:text-white'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Direct Reference Lookup */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runStatusCheck(refInput);
            }}
            className="pt-3 border-t border-white/[0.08] space-y-2"
          >
            <p className="text-xs font-bold text-slate-300">Look Up Any Order Reference</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={refInput}
                onChange={(e) => setRefInput(e.target.value)}
                placeholder="e.g. GN-AB12CD34 or MOMO-..."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
              />
              <button
                type="submit"
                disabled={checkingRef || !refInput.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold disabled:opacity-40 cursor-pointer"
              >
                {checkingRef ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                Check Status
              </button>
            </div>
            {lookupError && (
              <p className="text-xs text-rose-300 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {lookupError}
              </p>
            )}
            {lookupResult && (
              <div className="rounded-xl bg-[#0c1526] border border-white/10 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-white">
                    {lookupResult.data.reference}
                  </span>
                  <span className="font-bold text-[#34d399] capitalize">
                    {lookupResult.data.orderStatus}
                  </span>
                </div>
                <p className="text-slate-300">
                  {lookupResult.data.serialNumber
                    ? `${lookupResult.data.network}`
                    : `${formatNetworkCode(lookupResult.data.network)} ${lookupResult.data.capacity}GB`}{' '}
                  · {lookupResult.data.phoneNumber} · GH₵{Number(lookupResult.data.price || 0).toFixed(2)}
                </p>
              </div>
            )}
          </form>

          {activeFilterCount > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setNetworkFilter('ALL');
                  setStatusFilter('ALL');
                  setDateRange('ALL');
                }}
                className="text-xs font-bold text-[#ffc107] hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          )}
        </section>
      )}

      {/* Alerts */}
      {historyError && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{historyError}</span>
        </div>
      )}

      {cancelBanner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
            cancelBanner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : cancelBanner.type === 'info'
              ? 'bg-sky-500/10 border-sky-500/35 text-sky-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{cancelBanner.text}</span>
        </div>
      )}

      {/* Count summary */}
      <div className="flex items-center justify-between text-xs text-slate-400 px-1 tabular-nums">
        <span>
          {loadingHistory && allOrders.length === 0
            ? 'Loading all orders...'
            : `Showing ${filteredOrders.length} of ${totalLabel} order${totalLabel === 1 ? '' : 's'}`}
        </span>
        {loadingHistory && allOrders.length > 0 && (
          <span className="inline-flex items-center gap-1.5 text-sky-300">
            <Loader2 className="w-3 h-3 animate-spin" />
            Syncing history...
          </span>
        )}
      </div>

      {/* Order Cards List (matches Screenshot 2) */}
      {filteredOrders.length === 0 && !loadingHistory ? (
        <section className="rounded-[20px] bg-[#141d2e] border border-dashed border-white/15 py-14 px-6 text-center">
          <p className="text-base font-extrabold text-white">No orders found</p>
          <p className="text-xs text-slate-400 mt-1.5 max-w-[300px] mx-auto">
            {query || activeFilterCount > 0
              ? 'No orders match your current search or filter settings.'
              : 'Every data or checker order you place on your account will appear here automatically.'}
          </p>
          <button
            type="button"
            onClick={onPlaceNewOrder}
            className="mt-5 px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold hover:brightness-105 cursor-pointer"
          >
            Place First Order
          </button>
        </section>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => {
            const ref = order.orderReference || order.id;
            const track = deriveShortTrackId(order);
            const isPausedOrder =
              order.status === 'Paused' ||
              ((order.source === 'Flagged' || order.flagged) && order.status === 'Waiting');
            const displayStatus: OrderRecord['status'] = isPausedOrder ? 'Paused' : order.status;
            const badge = getStatusBadgeClasses(displayStatus);
            const isRefreshing = refreshingOrderId === order.id;
            const networkName = order.network === 'ATigo' ? 'AirtelTigo' : order.network;

            return (
              <article
                key={order.id}
                className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-4 sm:p-5 space-y-3.5 shadow-xl shadow-black/20"
              >
                {/* Header Row: Logo + Network · Size + Status Pill | Price */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="shrink-0">{getNetworkTile(order.network)}</div>
                    <div className="min-w-0">
                      <p className="text-[16px] sm:text-[17px] font-extrabold text-white tracking-tight truncate">
                        {networkName}{' '}
                        <span className="text-slate-500 font-semibold">·</span>{' '}
                        <span className="text-slate-200 font-bold">{order.planLabel}</span>
                      </p>
                      <span
                        className={`mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11.5px] font-bold ${badge.pill}`}
                      >
                        {isPausedOrder ? (
                          <PauseCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} aria-hidden="true" />
                        )}
                        {displayStatus}
                      </span>
                    </div>
                  </div>

                  <p className="text-[18px] sm:text-[20px] font-extrabold text-white tabular-nums whitespace-nowrap shrink-0">
                    GH₵{order.amount.toFixed(2)}
                  </p>
                </div>

                {/* Copyable Detail Rows (Phone, Ref, Track) */}
                <div className="space-y-2">
                  <div className="rounded-[12px] bg-[#0c1526] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[13px] text-slate-400 shrink-0">
                      <Phone className="w-4 h-4 text-slate-400" />
                      Phone
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(`phone-${order.id}`, order.recipient)}
                      className="inline-flex items-center gap-2 font-mono text-[13.5px] font-bold text-white hover:text-[#ffc107] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{order.recipient}</span>
                      {copiedKey === `phone-${order.id}` ? (
                        <Check className="w-4 h-4 text-[#34d399] shrink-0" />
                      ) : (
                        <Copy className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>
                  </div>

                  <div className="rounded-[12px] bg-[#0c1526] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[13px] text-slate-400 shrink-0">
                      <FileText className="w-4 h-4 text-slate-400" />
                      Ref
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(`ref-${order.id}`, ref)}
                      className="inline-flex items-center gap-2 font-mono text-[13px] font-bold text-white hover:text-[#ffc107] cursor-pointer min-w-0"
                    >
                      <span className="truncate">{ref}</span>
                      {copiedKey === `ref-${order.id}` ? (
                        <Check className="w-4 h-4 text-[#34d399] shrink-0" />
                      ) : (
                        <Copy className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>
                  </div>

                  <div className="rounded-[12px] bg-[#0c1526] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[13px] text-slate-400 shrink-0">
                      <Hash className="w-4 h-4 text-slate-400" />
                      Track
                    </span>
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => void runStatusCheck(ref, order.id)}
                        disabled={isRefreshing || order.network === 'Checkers'}
                        className="font-mono text-[13.5px] font-bold text-sky-400 hover:underline cursor-pointer truncate disabled:no-underline"
                        title="Tap to refresh live status"
                      >
                        {isRefreshing ? 'Checking...' : track}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`track-${order.id}`, track)}
                        aria-label="Copy tracking ID"
                        className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                      >
                        {copiedKey === `track-${order.id}` ? (
                          <Check className="w-4 h-4 text-[#34d399]" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {order.pinSerial && (
                    <div className="rounded-[12px] bg-[#0c1526] border border-emerald-500/25 px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="text-[12.5px] font-semibold text-emerald-300 shrink-0">
                        PIN
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`pin-${order.id}`, order.pinSerial!)}
                        className="inline-flex items-center gap-2 font-mono text-[12px] font-bold text-[#00e676] cursor-pointer min-w-0"
                      >
                        <span className="truncate">{order.pinSerial}</span>
                        {copiedKey === `pin-${order.id}` ? (
                          <Check className="w-4 h-4 shrink-0" />
                        ) : (
                          <Copy className="w-4 h-4 shrink-0" />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Status Highlight Timestamp Box */}
                <div className={`rounded-[12px] border px-4 py-3 ${badge.box}`}>
                  <div className="flex items-center gap-1.5">
                    {isPausedOrder && (
                      <PauseCircle className="w-4 h-4 text-orange-300 shrink-0" aria-hidden="true" />
                    )}
                    <p className={`text-[13px] font-extrabold ${badge.boxTitle}`}>
                      {isPausedOrder ? 'Paused — Flagged Automatically' : displayStatus}
                    </p>
                  </div>
                  {isPausedOrder ? (
                    <p className="text-[12.5px] font-medium text-orange-100/95 mt-1 leading-relaxed">
                      This order was flagged automatically as a duplicate (same network, package, and
                      number within 10 minutes) and paused before delivery. Please contact customer
                      support for assistance.
                    </p>
                  ) : null}
                  <p className="text-[12.5px] font-bold text-slate-200 mt-1 tabular-nums">
                    {formatShortDateTime(order.updatedAt || order.createdAt)}
                  </p>
                </div>

                {/* Placed Timestamp Row */}
                <div className="flex items-center justify-between gap-2 text-[12.5px] text-slate-400 px-0.5 tabular-nums">
                  <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{formatCompactDateTime(order.createdAt)}</span>
                </div>

                {/* Action Buttons (stacked full-width matching Screenshot 2) */}
                <div className="space-y-2.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleCopyAllDetails(order)}
                    className="w-full py-3 rounded-[13px] bg-[#162238] hover:bg-[#242d3e] border border-white/15 text-slate-100 text-[13.5px] font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {copiedKey === `all-${order.id}` ? (
                      <>
                        <Check className="w-4 h-4 text-[#34d399]" />
                        Copied All Details
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        Copy All Details
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setReceiptOrder(order)}
                    className="w-full py-3 rounded-[13px] bg-sky-500/[0.08] hover:bg-sky-500/[0.15] border border-sky-400/25 text-sky-300 text-[13.5px] font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Receipt className="w-4 h-4" />
                    Receipt for Customer
                  </button>
                </div>

                {/* Contact Support button for Paused / Flagged orders */}
                {isPausedOrder && onOpenChat && (
                  <button
                    type="button"
                    onClick={onOpenChat}
                    className="w-full py-2.5 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 border border-orange-400/40 text-xs sm:text-[13px] font-extrabold text-orange-200 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Contact Customer Support
                  </button>
                )}

                {/* Active Order Cancel Action */}
                {order.network !== 'Checkers' &&
                  !isPausedOrder &&
                  (order.status === 'Pending' || order.status === 'Waiting') && (
                    <button
                      type="button"
                      onClick={() =>
                        setCancelTarget({
                          reference: ref,
                          label: `${networkName} ${order.planLabel} → ${order.recipient}`,
                          amount: order.amount,
                        })
                      }
                      className="w-full py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-bold text-rose-200 cursor-pointer"
                    >
                      Cancel Order
                    </button>
                  )}
              </article>
            );
          })}
        </div>
      )}

      {/* Load Older Orders button for accounts with >50 orders */}
      {hasMorePages && historyPagination && (
        <div className="pt-1">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadHistoryPage(historyPagination.currentPage + 1, true)}
            className="w-full py-3 rounded-[14px] bg-[#141d2e] hover:bg-white/[0.06] border border-white/10 text-xs font-extrabold text-white inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
            {loadingMore
              ? 'Loading older orders...'
              : `Load Older Orders (Page ${historyPagination.currentPage + 1} of ${historyPagination.totalPages})`}
          </button>
        </div>
      )}

      {/* Live Webhook Stream (shown when configured) */}
      {webhookConfigured && (
        <WebhookEventsCard
          webhookConfigured={webhookConfigured}
          onApplyOrderUpdate={onUpdateOrderStatus}
        />
      )}

      {/* Customer Receipt Modal */}
      {receiptOrder && (
        <CustomerReceiptModal
          order={receiptOrder}
          storeName={storeName}
          supportWhatsapp={supportWhatsapp}
          onClose={() => setReceiptOrder(null)}
        />
      )}

      {/* Cancel Order Confirmation Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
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
                    Full refund: GH₵{Number(cancelTarget.amount).toFixed(2)}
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
