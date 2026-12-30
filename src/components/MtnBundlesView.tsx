import { useState, useEffect, useMemo, Fragment } from 'react';
import {
  RefreshCw,
  Info,
  CreditCard,
  HelpCircle,
  SearchCheck,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  X,
  AlertCircle,
  Flame,
  Loader2,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { BundlePlan, NetworkServiceStatus } from '../types';
import { BUNDLE_PLANS, NETWORK_META } from '../data/catalog';
import {
  verifySingleNumber,
  fetchDeliveryTracker,
  DeliveryTrackerData,
  formatNetworkCode,
  CustomerOrderSummary,
} from '../lib/datamartApi';
import { InlineBundleDropdown } from './InlineBundleDropdown';
import { BundlePaymentModal } from './BundlePaymentModal';
import { NetworkMaintenanceNotice } from './NetworkMaintenanceNotice';

interface MtnBundlesViewProps {
  balance: number;
  plans?: BundlePlan[];
  defaultPhone?: string;
  defaultEmail?: string;
  apiConfigured?: boolean;
  paystackConfigured?: boolean;
  paystackMode?: 'test' | 'live' | null;
  serviceStatus?: NetworkServiceStatus;
  onRefreshAvailability?: () => Promise<void>;
  onOpenDeposit: () => void;
  onOpenHelp: () => void;
  onRefreshAccount?: () => Promise<void>;
  onSubmitOrder: (payload: {
    plan: BundlePlan;
    recipient: string;
    idempotencyKey: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    orderReference?: string;
    chargedAmount?: number;
    balanceAfter?: number;
  }>;
  onCustomerOrderFulfilled?: (summary: CustomerOrderSummary) => void;
}

function getTimeLeftToDec31() {
  const now = new Date();
  const target = new Date(now.getFullYear(), 11, 31, 23, 59, 59).getTime();
  const diff = Math.max(0, target - now.getTime());
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hrs = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const min = Math.floor((diff / (1000 * 60)) % 60);
  const sec = Math.floor((diff / 1000) % 60);
  return {
    days: String(days).padStart(2, '0'),
    hrs: String(hrs).padStart(2, '0'),
    min: String(min).padStart(2, '0'),
    sec: String(sec).padStart(2, '0'),
  };
}

export function MtnBundlesView({
  balance,
  plans = BUNDLE_PLANS,
  defaultPhone = '',
  defaultEmail = '',
  apiConfigured = false,
  paystackConfigured = false,
  paystackMode: _paystackMode = null,
  serviceStatus,
  onRefreshAvailability,
  onOpenDeposit,
  onOpenHelp,
  onRefreshAccount,
  onSubmitOrder,
  onCustomerOrderFulfilled,
}: MtnBundlesViewProps) {
  const [countdown, setCountdown] = useState(getTimeLeftToDec31);
  const [refreshing, setRefreshing] = useState(false);
  const isMaintenance = serviceStatus?.status === 'maintenance';
  const isOutOfStockNet = serviceStatus?.status === 'out_of_stock';
  const isDegraded = serviceStatus?.status === 'degraded';
  const isUnknown = !serviceStatus || serviceStatus.status === 'unknown';
  const isNetworkBlocked =
    isMaintenance || isOutOfStockNet || isDegraded || isUnknown || !serviceStatus?.purchasable;

  const getBundleAvailability = (
    plan: BundlePlan
  ): 'available' | 'maintenance' | 'out_of_stock' | 'unavailable' | 'checking' => {
    if (isMaintenance) return 'maintenance';
    if (isOutOfStockNet) return 'out_of_stock';
    if (isDegraded) return 'unavailable';
    if (isUnknown) return 'checking';
    if (!serviceStatus?.purchasable) return 'out_of_stock';
    const bundlesMap = serviceStatus.bundles;
    if (bundlesMap && Object.keys(bundlesMap).length > 0) {
      return bundlesMap[String(plan.gb)] === true ? 'available' : 'out_of_stock';
    }
    return plan.inStock === true ? 'available' : 'out_of_stock';
  };

  // Inline Number Verifier
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyInput, setVerifyInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    kind: 'sell_any' | 'activate_first' | 'error';
    msg: string;
    phone?: string;
    cached?: boolean;
  } | null>(null);

  // Info / Delay / Details modals
  const [infoModal, setInfoModal] = useState<'info' | 'delay' | 'terms' | null>(null);

  // Expanded Inline Dropdown & Payment Method Modal
  const [expandedPlanId, setExpandedPlanId] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<{ plan: BundlePlan; phone: string } | null>(
    null
  );
  const [prefillPhone, setPrefillPhone] = useState(defaultPhone);

  // Custom Live Delivery Tracker (polls GET /api/delivery-tracker when API key is configured)
  const [trackerData, setTrackerData] = useState<DeliveryTrackerData | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setCountdown(getTimeLeftToDec31()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadTracker = async () => {
    if (!apiConfigured) return;
    try {
      const res = await fetchDeliveryTracker();
      if (res.ok && res.payload.data) {
        setTrackerData(res.payload.data);
      }
    } catch {
      // Keep last known tracker state on transient errors
    }
  };

  useEffect(() => {
    if (!apiConfigured) {
      setTrackerData(null);
      return;
    }
    loadTracker();
    const interval = setInterval(() => {
      if (!document.hidden) loadTracker();
    }, 20000);
    return () => clearInterval(interval);
  }, [apiConfigured]);

  const mtnPlans = useMemo(() => {
    return plans.filter((p) => p.network === 'MTN');
  }, [plans]);

  const mtnPrefixes = NETWORK_META.MTN.prefixes;

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadTracker(), onRefreshAccount?.(), onRefreshAvailability?.()]);
    setTimeout(() => setRefreshing(false), 500);
  };

  const handleVerifyNumber = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = verifyInput.replace(/\D/g, '');
    const normalized =
      digits.startsWith('233') && digits.length === 12
        ? `0${digits.slice(3)}`
        : digits.length === 9
        ? `0${digits}`
        : digits;

    if (!/^0\d{9}$/.test(normalized)) {
      setVerifyResult({
        kind: 'error',
        msg: 'Please enter a valid 10-digit Ghanaian MTN phone number (e.g. 0551234567).',
      });
      return;
    }

    setVerifying(true);
    setVerifyResult(null);

    try {
      const { ok, status, payload } = await verifySingleNumber(normalized);

      if (ok && payload.data) {
        setVerifyResult({
          kind:
            payload.data.recommendation === 'activate_first' || !payload.data.servable
              ? 'activate_first'
              : 'sell_any',
          msg: payload.data.message,
          phone: payload.data.phoneNumber,
          cached: payload.data.cached,
        });
        return;
      }

      if (status === 429 || payload.code === 'RATE_LIMIT_EXCEEDED') {
        const wait = payload.retryAfter ? ` Try again in ${payload.retryAfter}s.` : ' Please wait a moment and retry.';
        setVerifyResult({
          kind: 'error',
          msg: `Verification limit reached (2 checks/minute per API key).${wait}`,
        });
        return;
      }

      if (payload.code === 'VERIFY_UNAVAILABLE') {
        setVerifyResult({
          kind: 'error',
          msg: payload.message || 'Verification network is momentarily busy. Please retry.',
        });
        return;
      }

      setVerifyResult({
        kind: 'error',
        msg: payload.message || 'Unable to verify this number right now.',
      });
    } catch {
      setVerifyResult({
        kind: 'error',
        msg: 'Could not reach the verification server. Please try again.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const openBuySheet = (plan: BundlePlan, phoneOverride?: string) => {
    if (getBundleAvailability(plan) !== 'available') return;
    if (phoneOverride) {
      setPrefillPhone(phoneOverride);
      setExpandedPlanId(plan.id);
      return;
    }
    setPrefillPhone(defaultPhone);
    setExpandedPlanId((prev) => (prev === plan.id ? null : plan.id));
  };

  useEffect(() => {
    if (isNetworkBlocked) {
      setExpandedPlanId(null);
      setPaymentTarget(null);
      return;
    }
    if (expandedPlanId) {
      const target = mtnPlans.find((p) => p.id === expandedPlanId);
      if (!target || getBundleAvailability(target) !== 'available') {
        setExpandedPlanId(null);
      }
    }
    if (paymentTarget && getBundleAvailability(paymentTarget.plan) !== 'available') {
      setPaymentTarget(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNetworkBlocked, serviceStatus, mtnPlans, expandedPlanId, paymentTarget]);

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* 1. Golden MTN Hero Banner */}
      <section className="dm-keep-dark bg-gradient-to-br from-[#ffc400] via-[#ffb300] to-[#ff9f00] rounded-[18px] px-4 py-4 sm:px-6 sm:py-5 shadow-xl shadow-black/25">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-[62px] h-[38px] sm:w-[70px] sm:h-[42px] rounded-full border-[2.6px] border-[#0a0a0a] flex items-center justify-center shrink-0">
              <span className="text-[15px] sm:text-[17px] font-black tracking-tight text-[#0a0a0a] leading-none">
                MTN
              </span>
            </div>
            <div className="min-w-0">
              <h1 className="text-[20px] sm:text-[24px] font-extrabold text-white tracking-tight leading-tight">
                MTN Data Bundles
              </h1>
              <p className="text-[12.5px] sm:text-[13.5px] font-medium text-white/95 mt-0.5">
                Non-Expiry • Auto Delivery
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/15 hover:bg-black/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Refresh stock and balance"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setInfoModal('info')}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/15 hover:bg-black/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Bundle information"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenDeposit}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-black/15 hover:bg-black/25 text-white text-xs font-extrabold tabular-nums transition-colors cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              ₵{balance.toFixed(2)}
            </button>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-black/15 text-white text-xs font-bold">
              <span
                className={`w-2 h-2 rounded-full ${
                  isMaintenance
                    ? 'bg-amber-300'
                    : isOutOfStockNet
                    ? 'bg-rose-400'
                    : isDegraded
                    ? 'bg-sky-300'
                    : isUnknown
                    ? 'bg-slate-300'
                    : 'bg-[#22c55e]'
                }`}
                aria-hidden="true"
              />
              {isMaintenance
                ? 'Under Maintenance'
                : isOutOfStockNet
                ? 'Out of Stock'
                : isDegraded
                ? 'Availability Unavailable'
                : isUnknown
                ? 'Checking Stock...'
                : 'In Stock'}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenHelp}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-black/15 hover:bg-black/25 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            How to buy
          </button>
        </div>
      </section>

      <NetworkMaintenanceNotice
        status={serviceStatus}
        networkLabel="MTN"
        onRefresh={handleRefresh}
        refreshing={refreshing}
      />

      {/* 2. Verify a number first bar */}
      <section className="rounded-[14px] bg-[#141d2e] border border-white/[0.08] overflow-hidden">
        <button
          type="button"
          onClick={() => {
            setVerifyOpen((prev) => !prev);
            setVerifyResult(null);
          }}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="dm-keep-dark w-10 h-10 rounded-xl bg-[#272a33] flex items-center justify-center shrink-0 text-[#ffc107]">
              <SearchCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-white leading-tight">
                Verify a number first
              </p>
              <p className="text-[12px] text-slate-400 mt-0.5">
                New line? Check it can be served before you buy.
              </p>
            </div>
          </div>
          <ArrowRight
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              verifyOpen ? 'rotate-90 text-[#ffc107]' : ''
            }`}
          />
        </button>

        {verifyOpen && (
          <form
            onSubmit={handleVerifyNumber}
            className="px-4 pb-4 pt-1 border-t border-white/[0.06] space-y-2.5"
          >
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="tel"
                inputMode="numeric"
                maxLength={12}
                value={verifyInput}
                onChange={(e) => {
                  setVerifyInput(e.target.value.replace(/\D/g, '').slice(0, 12));
                  setVerifyResult(null);
                }}
                placeholder="Enter MTN number (e.g. 0551234567)"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
              />
              <button
                type="submit"
                disabled={verifying}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold hover:brightness-105 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {verifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {verifying ? 'Checking...' : 'Check Number'}
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Free pre-check against the live MTN network (up to 2 checks/min). Does not place an order.
            </p>
            {verifyResult && (
              <div
                className={`text-xs font-medium px-3.5 py-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                  verifyResult.kind === 'sell_any'
                    ? 'bg-[#00c853]/10 border-[#00c853]/35 text-[#6ee7b7]'
                    : verifyResult.kind === 'activate_first'
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                    : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                }`}
              >
                <div className="flex items-start gap-2">
                  {verifyResult.kind === 'sell_any' ? (
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#34d399]" />
                  ) : verifyResult.kind === 'activate_first' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#fbbf24]" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  )}
                  <div>
                    <p className="font-bold">
                      {verifyResult.kind === 'sell_any'
                        ? `Active Line · sell_any${verifyResult.phone ? ` (${verifyResult.phone})` : ''}`
                        : verifyResult.kind === 'activate_first'
                        ? `New / Frozen Line · activate_first${verifyResult.phone ? ` (${verifyResult.phone})` : ''}`
                        : 'Could not verify'}
                    </p>
                    <p className="mt-0.5 opacity-95">{verifyResult.msg}</p>
                    {verifyResult.cached && (
                      <p className="text-[10px] opacity-75 mt-0.5">Returned from recent cache</p>
                    )}
                  </div>
                </div>
                {verifyResult.kind === 'activate_first' && !isNetworkBlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      const oneGb = mtnPlans.find((p) => p.gb === 1);
                      if (oneGb) {
                        openBuySheet(oneGb, verifyResult.phone);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#ffc107] text-[#0c1424] text-xs font-extrabold whitespace-nowrap shrink-0 hover:brightness-105 cursor-pointer"
                  >
                    Buy 1GB First
                  </button>
                )}
              </div>
            )}
          </form>
        )}
      </section>

      {/* 3. December Promo Countdown Banner */}
      <section className="dm-keep-dark rounded-[14px] bg-[#161e2e] border-[1.5px] border-[#ef4444]/85 px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div>
          <div className="flex items-center gap-1.5 text-[14px] font-extrabold text-[#ef4444]">
            <Flame className="w-4 h-4 fill-[#f97316] text-[#f97316] shrink-0" />
            <span>December Promo — limited time!</span>
          </div>
          <p className="text-[12.5px] text-slate-300 mt-1">
            Promo prices run until <strong className="text-white">31 December</strong>. From{' '}
            <strong className="text-white">1 January</strong> prices may go back to normal.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {[
            { val: countdown.days, label: 'DAYS' },
            { val: countdown.hrs, label: 'HRS' },
            { val: countdown.min, label: 'MIN' },
            { val: countdown.sec, label: 'SEC' },
          ].map(({ val, label }) => (
            <div
              key={label}
              className="w-[46px] sm:w-[50px] py-1.5 rounded-lg bg-[#070b12] border border-white/[0.08] text-center"
            >
              <span className="block text-[16px] sm:text-[18px] font-extrabold text-[#ffc107] tabular-nums leading-none">
                {val}
              </span>
              <span className="block text-[9px] font-bold text-slate-400 tracking-wide mt-1 leading-none">
                {label}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Custom Green Delivery Tracker Box (live-polled from GET /api/delivery-tracker when configured) */}
      <section className="dm-keep-dark rounded-[14px] bg-[#0a2224] border border-[#00c853]/35 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[13.5px] sm:text-[14.5px] font-bold text-[#22c55e]">
              {trackerData?.message ||
                'MTN delivering fast right now — new orders arriving within minutes.'}
            </p>
            <button
              type="button"
              onClick={() => setInfoModal('delay')}
              className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-[#60a5fa] underline underline-offset-2 hover:text-blue-300 cursor-pointer"
            >
              Why does my bundle sometimes delay? →
            </button>
            <p className="text-[11px] text-slate-400 mt-1.5">
              By placing an order you accept these conditions.
            </p>
          </div>

          {trackerData?.scanner && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#06181a] border border-white/10 text-[11px] font-bold shrink-0">
              <span
                className={`w-2 h-2 rounded-full ${
                  trackerData.scanner.active
                    ? 'bg-[#22c55e]'
                    : trackerData.scanner.waiting
                    ? 'bg-[#ffc107]'
                    : 'bg-slate-500'
                }`}
                aria-hidden="true"
              />
              <span className="text-slate-200">
                {trackerData.scanner.active
                  ? 'Active'
                  : trackerData.scanner.waiting
                  ? `Waiting${trackerData.scanner.waitSeconds ? ` · ${trackerData.scanner.waitSeconds}s` : ''}`
                  : 'Idle'}
              </span>
            </span>
          )}
        </div>

        {trackerData ? (
          <div className="space-y-2.5">
            {trackerData.stats && (
              <div className="grid grid-cols-4 gap-2">
                <div className="rounded-lg bg-[#06181a]/90 border border-[#00c853]/15 px-2 py-2 text-center">
                  <span className="block text-[15px] font-extrabold text-[#34d399] tabular-nums leading-none">
                    {trackerData.stats.delivered}
                  </span>
                  <span className="block text-[9.5px] font-bold text-slate-400 mt-1 tracking-wide">
                    DELIVERED
                  </span>
                </div>
                <div className="rounded-lg bg-[#06181a]/90 border border-amber-500/15 px-2 py-2 text-center">
                  <span className="block text-[15px] font-extrabold text-[#ffc107] tabular-nums leading-none">
                    {trackerData.stats.pending}
                  </span>
                  <span className="block text-[9.5px] font-bold text-slate-400 mt-1 tracking-wide">
                    PENDING
                  </span>
                </div>
                <div className="rounded-lg bg-[#06181a]/90 border border-orange-500/15 px-2 py-2 text-center">
                  <span className="block text-[15px] font-extrabold text-orange-300 tabular-nums leading-none">
                    {trackerData.stats.partial}
                  </span>
                  <span className="block text-[9.5px] font-bold text-slate-400 mt-1 tracking-wide">
                    PARTIAL
                  </span>
                </div>
                <div className="rounded-lg bg-[#06181a]/90 border border-blue-500/15 px-2 py-2 text-center">
                  <span className="block text-[15px] font-extrabold text-[#93c5fd] tabular-nums leading-none">
                    {trackerData.stats.checked}
                  </span>
                  <span className="block text-[9.5px] font-bold text-slate-400 mt-1 tracking-wide">
                    CHECKED
                  </span>
                </div>
              </div>
            )}

            {trackerData.lastDelivered?.summary && (
              <div className="rounded-lg bg-[#06181a]/90 border border-[#00c853]/15 px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold text-[#34d399]">Last delivered</p>
                  <p className="text-[11px] text-[#34d399]/80 font-mono mt-0.5 truncate sm:whitespace-normal">
                    {trackerData.lastDelivered.summary}
                  </p>
                </div>
                {trackerData.lastDelivered.trackingId && (
                  <span className="px-2 py-0.5 rounded bg-[#065f46]/60 text-[#6ee7b7] font-mono text-[11px] font-bold shrink-0">
                    #{trackerData.lastDelivered.trackingId}
                  </span>
                )}
              </div>
            )}

            {trackerData.checkingNow?.summary && (
              <div className="rounded-lg bg-[#06181a]/90 border border-blue-500/15 px-3.5 py-2.5 flex items-center justify-between gap-3">
                <p className="text-[12px] font-semibold text-[#93c5fd] font-mono">
                  {trackerData.checkingNow.summary}
                </p>
              </div>
            )}

            {trackerData.yourOrders?.inCurrentBatch &&
              trackerData.yourOrders.inCurrentBatch.length > 0 && (
                <div className="rounded-lg bg-[#06181a]/90 border border-white/[0.08] px-3.5 py-2.5 space-y-2">
                  <p className="text-[11px] font-bold text-slate-300 uppercase tracking-wide">
                    Your Orders in Current Batch
                  </p>
                  <div className="divide-y divide-white/[0.06]">
                    {trackerData.yourOrders.inCurrentBatch.slice(0, 5).map((item, idx) => (
                      <div
                        key={`${item.phone}-${idx}`}
                        className="py-1.5 flex items-center justify-between gap-2 text-[11.5px]"
                      >
                        <div className="font-mono text-slate-200 truncate">
                          {item.phone}{' '}
                          <span className="text-slate-400">
                            · {formatNetworkCode(item.network)} {item.capacity}GB
                          </span>
                        </div>
                        <span className="font-bold text-[#34d399] shrink-0">
                          {item.deliveryStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="rounded-lg bg-[#06181a]/90 border border-[#00c853]/15 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-[12.5px] font-bold text-[#34d399]">Fast lane · 3 min</p>
                <p className="text-[11px] text-[#34d399]/75 font-mono mt-0.5">
                  placed 21 Dec, 12:24 am → delivered 21 Dec, 12:27 am
                </p>
              </div>
              <span className="px-2 py-0.5 rounded bg-[#065f46]/60 text-[#6ee7b7] font-mono text-[11px] font-bold shrink-0">
                #2413254
              </span>
            </div>

            <div className="rounded-lg bg-[#06181a]/90 border border-blue-500/15 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-[12.5px] font-bold text-[#93c5fd]">Standard queue · 15 min</p>
                <p className="text-[11px] text-[#60a5fa]/75 font-mono mt-0.5">
                  placed 21 Dec, 02:40 am → delivered 21 Dec, 02:56 am
                </p>
              </div>
              <span className="px-2 py-0.5 rounded bg-[#1d4ed8]/60 text-blue-100 font-mono text-[11px] font-bold shrink-0">
                #658266
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 5. Warning Strip */}
      <div className="dm-keep-dark rounded-[12px] bg-[#26141a]/80 border border-[#ef4444]/40 px-4 py-2.5 text-center text-[12.5px] text-rose-200/90">
        Delivery times vary • No refunds for wrong numbers •{' '}
        <button
          type="button"
          onClick={() => setInfoModal('terms')}
          className="underline font-semibold text-rose-200 hover:text-white cursor-pointer"
        >
          Details
        </button>
      </div>

      {/* 6. Bright Yellow MTN Bundle Cards Grid with Inline Dropdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 grid-flow-dense gap-3 sm:gap-4 pt-1">
        {mtnPlans.map((plan) => {
          const avail = getBundleAvailability(plan);
          const isUnavailable = avail !== 'available';
          const isExpanded = !isUnavailable && expandedPlanId === plan.id;
          const badgeLabel =
            avail === 'out_of_stock'
              ? 'Out of Stock'
              : avail === 'checking'
              ? 'Checking...'
              : 'Unavailable';
          const subLabel =
            avail === 'out_of_stock'
              ? 'Currently out of stock'
              : avail === 'checking'
              ? 'Checking live stock'
              : avail === 'maintenance'
              ? 'Under maintenance'
              : 'Temporarily unavailable';
          const borderTint =
            avail === 'out_of_stock'
              ? 'border-rose-500/35'
              : avail === 'maintenance'
              ? 'border-amber-500/30'
              : avail === 'checking'
              ? 'border-white/10'
              : 'border-sky-500/30';
          const textTint =
            avail === 'out_of_stock'
              ? 'text-rose-300'
              : avail === 'maintenance'
              ? 'text-amber-300'
              : avail === 'checking'
              ? 'text-slate-300'
              : 'text-sky-300';
          return (
            <Fragment key={plan.id}>
              <button
                type="button"
                disabled={isUnavailable}
                onClick={() => openBuySheet(plan)}
                aria-expanded={isExpanded}
                className={`group text-left rounded-[16px] p-4 sm:p-5 shadow-lg shadow-black/20 flex flex-col justify-between transition-all duration-150 ${
                  isUnavailable
                    ? `bg-[#1c2330] border ${borderTint} opacity-75 cursor-not-allowed`
                    : isExpanded
                    ? 'bg-gradient-to-br from-[#ffd000] via-[#ffc400] to-[#ffb700] ring-2 ring-white/80 cursor-pointer'
                    : 'bg-gradient-to-br from-[#ffd000] via-[#ffc400] to-[#ffb700] hover:-translate-y-0.5 hover:brightness-[1.03] active:translate-y-0 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div
                    className={`w-[38px] h-[22px] rounded-full border-[1.8px] flex items-center justify-center ${
                      isUnavailable ? 'border-slate-400' : 'border-[#0a0a0a]'
                    }`}
                  >
                    <span
                      className={`text-[9.5px] font-black leading-none ${
                        isUnavailable ? 'text-slate-300' : 'text-[#0a0a0a]'
                      }`}
                    >
                      MTN
                    </span>
                  </div>
                  {isUnavailable ? (
                    <span className={`text-[10px] font-extrabold ${textTint} uppercase tracking-wide`}>
                      {badgeLabel}
                    </span>
                  ) : (
                    <span className="w-7 h-7 rounded-full bg-black/10 group-hover:bg-black/15 flex items-center justify-center text-[#0a0a0a] transition-colors">
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" strokeWidth={2.4} />
                      ) : (
                        <ChevronDown className="w-4 h-4" strokeWidth={2.4} />
                      )}
                    </span>
                  )}
                </div>

                <div className="mt-4">
                  <p
                    className={`text-[24px] sm:text-[26px] font-extrabold tracking-tight leading-none ${
                      isUnavailable ? 'text-slate-200' : 'text-[#0a0a0a]'
                    }`}
                  >
                    {plan.label}
                  </p>
                  <p
                    className={`text-[12px] font-medium mt-1.5 ${
                      isUnavailable ? `${textTint}/90` : 'text-[#0a0a0a]/65'
                    }`}
                  >
                    {isUnavailable ? subLabel : (plan.subtitle ?? 'MTN Bundle')}
                  </p>
                </div>

                <div className="mt-4 flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5 min-w-0 tabular-nums">
                    {!isUnavailable && plan.originalPrice !== undefined && (
                      <span className="text-[12px] font-semibold text-[#b91c1c]/80 line-through">
                        ₵{plan.originalPrice.toFixed(2)}
                      </span>
                    )}
                    <span
                      className={`text-[19px] sm:text-[21px] font-extrabold leading-none ${
                        isUnavailable ? 'text-slate-300' : 'text-[#0a0a0a]'
                      }`}
                    >
                      ₵{plan.price.toFixed(2)}
                    </span>
                  </div>
                  <span
                    className={`text-[11px] sm:text-[11.5px] font-medium whitespace-nowrap shrink-0 ${
                      isUnavailable ? 'text-slate-400' : 'text-[#0a0a0a]/65'
                    }`}
                  >
                    {plan.validity}
                  </span>
                </div>
              </button>

              {isExpanded && (
                <InlineBundleDropdown
                  network="MTN"
                  plan={plan}
                  prefixes={mtnPrefixes}
                  defaultPhone={prefillPhone}
                  apiConfigured={apiConfigured}
                  onProceedToPay={(phone) => setPaymentTarget({ plan, phone })}
                />
              )}
            </Fragment>
          );
        })}
      </div>

      {/* Payment Method Selection & Confirm MoMo Payment Modal */}
      {paymentTarget && (
        <BundlePaymentModal
          network="MTN"
          plan={paymentTarget.plan}
          phoneNumber={paymentTarget.phone}
          balance={balance}
          defaultEmail={defaultEmail}
          paystackConfigured={paystackConfigured}
          onClose={() => setPaymentTarget(null)}
          onOpenDeposit={onOpenDeposit}
          onDirectOwnerOrder={onSubmitOrder}
          onCustomerOrderFulfilled={onCustomerOrderFulfilled}
        />
      )}

      {/* Info / Delay / Terms Modal */}
      {infoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setInfoModal(null)}
          />
          <div className="relative w-full max-w-[420px] rounded-[20px] bg-[#131d2f] border border-white/10 shadow-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-extrabold text-white">
                {infoModal === 'info'
                  ? 'About MTN Non-Expiry Bundles'
                  : infoModal === 'delay'
                  ? 'Why Delivery Sometimes Delays'
                  : 'Delivery Conditions'}
              </h3>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 cursor-pointer"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {infoModal === 'info'
                ? 'MTN Data Bundles listed here do not expire and work on standard MTN Ghana consumer SIM cards. Always verify new numbers before placing orders.'
                : infoModal === 'delay'
                ? 'During peak network hours or carrier maintenance, orders move from the fast lane (2–5 min) into the standard queue (10–25 min). Please avoid placing duplicate orders while processing.'
                : 'Delivery times vary depending on network load. Double-check recipient numbers carefully—wrong numbers cannot be refunded once dispatched.'}
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="px-4 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
