import { useState, useEffect, useMemo, Fragment } from 'react';
import {
  RefreshCw,
  Info,
  CreditCard,
  HelpCircle,
  X,
  Clock,
  Loader2,
} from 'lucide-react';
import { BundlePlan, NetworkServiceStatus } from '../types';
import { BUNDLE_PLANS, NETWORK_META } from '../data/catalog';
import { TelecelGhanaBadge } from './BrandLogos';
import {
  fetchDeliveryTracker,
  DeliveryTrackerData,
  formatNetworkCode,
  CustomerOrderSummary,
} from '../lib/datamartApi';
import { InlineBundleDropdown } from './InlineBundleDropdown';
import { BundlePaymentModal } from './BundlePaymentModal';
import { NetworkMaintenanceNotice } from './NetworkMaintenanceNotice';
import {
  computeDeliveryDurationLabel,
  formatTrackerHeadline,
} from '../lib/deliveryDuration';

interface TelecelBundlesViewProps {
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
    flagged?: boolean;
    message?: string;
  }>;
  onCustomerOrderFulfilled?: (summary: CustomerOrderSummary) => void;
  onViewOrders?: (info?: { paused?: boolean; message?: string }) => void;
  onOpenInfoPolicies?: () => void;
  depositsFrozen?: boolean;
}

export function TelecelBundlesView({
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
  onViewOrders,
  onOpenInfoPolicies,
  depositsFrozen = false,
}: TelecelBundlesViewProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [infoModal, setInfoModal] = useState<'info' | 'delay' | 'terms' | null>(null);
  const [expandedPlanId, setExpandedPlanId] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<{ plan: BundlePlan; phone: string } | null>(
    null
  );
  const [trackerData, setTrackerData] = useState<DeliveryTrackerData | null>(null);
  const [trackerLoading, setTrackerLoading] = useState(true);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const isMaintenance = serviceStatus?.status === 'maintenance';
  const isOutOfStockNet = serviceStatus?.status === 'out_of_stock';
  const isNetworkBlocked = isMaintenance || isOutOfStockNet;

  const getBundleAvailability = (
    plan: BundlePlan
  ): 'available' | 'maintenance' | 'out_of_stock' => {
    if (isMaintenance) return 'maintenance';
    if (isOutOfStockNet) return 'out_of_stock';
    const bundlesMap = serviceStatus?.bundles;
    if (bundlesMap && Object.keys(bundlesMap).length > 0 && Object.prototype.hasOwnProperty.call(bundlesMap, String(plan.gb))) {
      return bundlesMap[String(plan.gb)] === false ? 'out_of_stock' : 'available';
    }
    return plan.inStock === false ? 'out_of_stock' : 'available';
  };

  const telecelPrefixes = NETWORK_META.Telecel.prefixes;

  const telecelPlans = useMemo(() => {
    const allowedSizes = [10, 15, 20, 25, 30, 35, 40, 45, 50, 100];
    const fallbackByGb = new Map(
      BUNDLE_PLANS.filter((p) => p.network === 'Telecel').map((p) => [p.gb, p])
    );
    const liveByGb = new Map(
      plans.filter((p) => p.network === 'Telecel').map((p) => [p.gb, p])
    );

    return allowedSizes.map((gb) => {
      const live = liveByGb.get(gb);
      const fb = fallbackByGb.get(gb);
      const base = live ?? fb;
      return {
        id: base?.id ?? `tc-${gb}`,
        network: 'Telecel' as const,
        gb,
        label: `${gb} GB`,
        price: live?.price ?? fb?.price ?? 0,
        originalPrice: live?.originalPrice ?? fb?.originalPrice,
        validity: base?.validity && base.validity !== 'No Expiry' ? base.validity : '60 Days',
        subtitle: base?.subtitle || 'Telecel Bundle',
        tag: fb?.tag,
        inStock: live ? live.inStock !== false : true,
      };
    });
  }, [plans]);

  const loadTracker = async () => {
    try {
      const res = await fetchDeliveryTracker();
      if (res.ok && res.payload.data) {
        setTrackerData(res.payload.data);
        setTrackerError(null);
      } else if (res.payload.code === 'MISSING_API_KEY') {
        setTrackerError('Live delivery tracker is temporarily offline.');
      } else if (!res.ok) {
        setTrackerError(res.payload.message || 'Live tracker temporarily unavailable.');
      }
    } catch {
      setTrackerError('Could not reach live delivery tracker.');
    } finally {
      setTrackerLoading(false);
    }
  };

  useEffect(() => {
    void loadTracker();
    const interval = setInterval(() => {
      if (!document.hidden) void loadTracker();
    }, 20000);
    return () => clearInterval(interval);
  }, [apiConfigured]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadTracker(), onRefreshAccount?.(), onRefreshAvailability?.()]);
    setTimeout(() => setRefreshing(false), 500);
  };

  const openBuySheet = (plan: BundlePlan) => {
    if (getBundleAvailability(plan) !== 'available') return;
    setExpandedPlanId((prev) => (prev === plan.id ? null : plan.id));
  };

  useEffect(() => {
    if (isNetworkBlocked) {
      setExpandedPlanId(null);
      setPaymentTarget(null);
      return;
    }
    if (expandedPlanId) {
      const target = telecelPlans.find((p) => p.id === expandedPlanId);
      if (!target || getBundleAvailability(target) !== 'available') {
        setExpandedPlanId(null);
      }
    }
    if (paymentTarget && getBundleAvailability(paymentTarget.plan) !== 'available') {
      setPaymentTarget(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNetworkBlocked, serviceStatus, telecelPlans, expandedPlanId, paymentTarget]);

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* 1. Vibrant Red Telecel Hero Banner */}
      <section className="dm-keep-dark rounded-[18px] bg-[#e60000] px-4 py-4 sm:px-6 sm:py-5 shadow-xl shadow-black/25">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <TelecelGhanaBadge size="md" />
            <div className="min-w-0">
              <h1 className="text-[20px] sm:text-[24px] font-extrabold text-white tracking-tight leading-tight">
                Telecel Data Bundles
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
              aria-label="Refresh Telecel stock and balance"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setInfoModal('info')}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/15 hover:bg-black/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Telecel bundle information"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={depositsFrozen}
              onClick={depositsFrozen ? undefined : onOpenDeposit}
              title={depositsFrozen ? 'Deposits are temporarily paused' : 'Top up wallet'}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-white text-xs font-extrabold tabular-nums transition-colors ${
                depositsFrozen
                  ? 'bg-black/25 opacity-60 cursor-not-allowed'
                  : 'bg-black/15 hover:bg-black/25 cursor-pointer'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              ₵{balance.toFixed(2)}
            </button>
            <span
              className={`dm-keep-dark inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                isOutOfStockNet
                  ? 'bg-[#2a090e]/95 border border-white/60 text-white'
                  : isMaintenance
                  ? 'bg-[#2a1a10]/90 border border-amber-400/60 text-amber-100'
                  : 'bg-black/15 text-white'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isMaintenance
                    ? 'bg-amber-400'
                    : isOutOfStockNet
                    ? 'bg-red-500 ring-1 ring-white/80'
                    : 'bg-[#22c55e]'
                }`}
                aria-hidden="true"
              />
              {isMaintenance
                ? 'Under Maintenance'
                : isOutOfStockNet
                ? 'Out of Stock'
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
        networkLabel="Telecel"
        onRefresh={handleRefresh}
        refreshing={refreshing}
      />

      {/* 2. Custom Green Live Delivery Tracker Box (matched with MTN tracker) */}
      <section className="dm-keep-dark rounded-[14px] bg-[#0a2224] border border-[#00c853]/35 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[13.5px] sm:text-[14.5px] font-bold text-[#22c55e]">
              {formatTrackerHeadline(
                trackerData?.message,
                'Telecel delivering fast right now — new orders arriving within minutes.'
              )}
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
            {trackerData.lastDelivered?.summary && (() => {
              const durationLabel = computeDeliveryDurationLabel(
                trackerData.lastDelivered.summary,
                trackerData.lastDelivered.duration
              );
              return (
                <div className="rounded-lg bg-[#06181a]/90 border border-[#00c853]/15 px-3.5 py-2.5 space-y-1.5">
                  {durationLabel && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ffc107]/15 border border-[#ffc107]/40 text-[#ffc107] text-[11.5px] font-extrabold">
                      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Delivery time: {durationLabel}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-bold text-[#34d399]">Last delivered</p>
                      <p className="text-[11.5px] text-[#34d399]/85 font-mono mt-0.5 whitespace-normal break-words leading-relaxed">
                        {trackerData.lastDelivered.summary}
                      </p>
                    </div>
                    {trackerData.lastDelivered.trackingId && (
                      <span className="px-2 py-0.5 rounded bg-[#065f46]/60 text-[#6ee7b7] font-mono text-[11px] font-bold shrink-0">
                        #{trackerData.lastDelivered.trackingId}
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}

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
                        className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px]"
                      >
                        <div className="font-mono text-slate-200 break-words">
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
          <div className="rounded-lg bg-[#06181a]/90 border border-[#00c853]/15 px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              {trackerLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22c55e] shrink-0" />
                  <span>Loading live Telecel batch &amp; scanner status...</span>
                </>
              ) : (
                <span>
                  {trackerError ||
                    'Live Telecel batch tracker is syncing. Click Refresh to check again.'}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadTracker()}
              className="px-2.5 py-1 rounded-lg bg-[#065f46]/50 hover:bg-[#065f46]/80 text-[#6ee7b7] text-[11px] font-bold cursor-pointer"
            >
              Refresh Tracker
            </button>
          </div>
        )}
      </section>

      {/* 3. Red Refund Notice Strip */}
      <div className="dm-keep-dark rounded-[12px] bg-[#26141a]/80 border border-[#ef4444]/40 px-4 py-2.5 text-center text-[12.5px] text-rose-200/90">
        Delivery times vary • Duplicate same-size orders to the same number within 10 min are flagged &amp; paused • No refunds for wrong numbers ·{' '}
        <button
          type="button"
          onClick={() => setInfoModal('terms')}
          className="underline font-semibold text-rose-200 hover:text-white cursor-pointer"
        >
          Details
        </button>
        {onOpenInfoPolicies && (
          <>
            {' · '}
            <button
              type="button"
              onClick={onOpenInfoPolicies}
              className="underline font-bold text-rose-100 hover:text-white cursor-pointer"
            >
              Info &amp; Policies
            </button>
          </>
        )}
      </div>

      {/* 4. Bright Red Telecel Bundle Cards Grid with Inline Dropdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 grid-flow-dense gap-3 sm:gap-4 pt-1">
        {telecelPlans.map((plan) => {
          const avail = getBundleAvailability(plan);
          const isUnavailable = avail !== 'available';
          const isExpanded = !isUnavailable && expandedPlanId === plan.id;
          const badgeLabel = avail === 'out_of_stock' ? 'Out of Stock' : 'Maintenance';
          const borderTint =
            avail === 'out_of_stock' ? 'border-rose-500/35' : 'border-amber-500/30';
          const textTint = avail === 'out_of_stock' ? 'text-rose-300' : 'text-amber-300';
          return (
            <Fragment key={plan.id}>
              <button
                type="button"
                disabled={isUnavailable}
                onClick={() => openBuySheet(plan)}
                aria-expanded={isExpanded}
                className={`group text-left rounded-[16px] text-white overflow-hidden shadow-lg shadow-black/25 flex flex-col transition-all duration-150 ${
                  isUnavailable
                    ? `bg-[#1c2330] border ${borderTint} opacity-75 cursor-not-allowed`
                    : isExpanded
                    ? 'dm-keep-dark bg-[#e60000] ring-2 ring-white/80 cursor-pointer'
                    : 'dm-keep-dark bg-[#e60000] hover:bg-[#d10000] hover:-translate-y-0.5 active:translate-y-0 cursor-pointer'
                }`}
              >
                <div className="px-4 pt-4 pb-5 sm:px-5 sm:pt-5 sm:pb-6 flex items-center justify-between gap-2">
                  <span className="text-[24px] sm:text-[28px] font-extrabold tracking-tight leading-none tabular-nums">
                    {plan.gb} GB
                  </span>
                  {isUnavailable ? (
                    <span className={`text-[10px] font-extrabold ${textTint} uppercase tracking-wide`}>
                      {badgeLabel}
                    </span>
                  ) : (
                    <TelecelGhanaBadge size="sm" />
                  )}
                </div>

                <div className="border-t border-white/20 grid grid-cols-3 divide-x divide-white/20 text-center">
                  <div className="px-1.5 py-2.5 sm:py-3">
                    <span className="block text-[12.5px] sm:text-[14px] font-extrabold tabular-nums leading-tight">
                      ₵{plan.price.toFixed(2)}
                    </span>
                    <span className="block text-[9px] sm:text-[10px] font-semibold tracking-wider text-white/75 uppercase mt-1 leading-none">
                      Price
                    </span>
                  </div>
                  <div className="px-1.5 py-2.5 sm:py-3">
                    <span className="block text-[12.5px] sm:text-[14px] font-extrabold leading-tight">
                      Yes
                    </span>
                    <span className="block text-[9px] sm:text-[10px] font-semibold tracking-wider text-white/75 uppercase mt-1 leading-none">
                      Rollover
                    </span>
                  </div>
                  <div className="px-1.5 py-2.5 sm:py-3">
                    <span className="block text-[12px] sm:text-[13.5px] font-extrabold leading-tight whitespace-nowrap">
                      {plan.validity}
                    </span>
                    <span className="block text-[9px] sm:text-[10px] font-semibold tracking-wider text-white/75 uppercase mt-1 leading-none">
                      Duration
                    </span>
                  </div>
                </div>
              </button>

              {isExpanded && (
                <InlineBundleDropdown
                  network="Telecel"
                  plan={plan}
                  prefixes={telecelPrefixes}
                  defaultPhone={defaultPhone}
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
          network="Telecel"
          plan={paymentTarget.plan}
          phoneNumber={paymentTarget.phone}
          balance={balance}
          defaultEmail={defaultEmail}
          paystackConfigured={paystackConfigured}
          trackerDurationLabel={
            computeDeliveryDurationLabel(
              trackerData?.lastDelivered?.summary,
              trackerData?.lastDelivered?.duration
            ) ??
            computeDeliveryDurationLabel(
              trackerData?.fastLane?.summary,
              trackerData?.fastLane?.duration
            ) ??
            computeDeliveryDurationLabel(
              trackerData?.standardQueue?.summary,
              trackerData?.standardQueue?.duration
            )
          }
          onClose={() => setPaymentTarget(null)}
          onOpenDeposit={onOpenDeposit}
          onDirectOwnerOrder={onSubmitOrder}
          onCustomerOrderFulfilled={onCustomerOrderFulfilled}
          onViewOrders={onViewOrders}
          depositsFrozen={depositsFrozen}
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
                  ? 'About Telecel Data Bundles'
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
                ? 'Telecel Ghana bundles support data rollover with a 60-day duration on valid Telecel SIMs (020 and 050).'
                : infoModal === 'delay'
                ? 'During busy network periods or carrier updates, Telecel deliveries may move from the fast lane (2 min) into the standard queue. Avoid placing duplicate orders while one is processing—same-size orders to the same number within 10 minutes are flagged and paused.'
                : 'Delivery times vary depending on network load. Double-check Telecel recipient numbers before confirming—wrong numbers cannot be refunded once dispatched. Ordering the exact same data size/package to the same number again within 10 minutes will be automatically flagged as a duplicate and paused before processing.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {onOpenInfoPolicies && (
                <button
                  type="button"
                  onClick={() => {
                    setInfoModal(null);
                    onOpenInfoPolicies();
                  }}
                  className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white text-xs font-bold cursor-pointer"
                >
                  Info &amp; Policies
                </button>
              )}
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="px-4 py-2 rounded-xl bg-[#e60000] text-white text-xs font-extrabold cursor-pointer"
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
