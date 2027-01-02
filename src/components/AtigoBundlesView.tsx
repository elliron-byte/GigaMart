import { useState, useMemo, useEffect, Fragment } from 'react';
import {
  RefreshCw,
  Info,
  CreditCard,
  HelpCircle,
  Zap,
  AlertTriangle,
  X,
} from 'lucide-react';
import { BundlePlan, NetworkServiceStatus } from '../types';
import { BUNDLE_PLANS, NETWORK_META } from '../data/catalog';
import { AirtelTigoWordmark } from './BrandLogos';
import { CustomerOrderSummary } from '../lib/datamartApi';
import { InlineBundleDropdown } from './InlineBundleDropdown';
import { BundlePaymentModal } from './BundlePaymentModal';
import { NetworkMaintenanceNotice } from './NetworkMaintenanceNotice';

interface AtigoBundlesViewProps {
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

export function AtigoBundlesView({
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
}: AtigoBundlesViewProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [infoModal, setInfoModal] = useState<'info' | 'details' | null>(null);
  const [expandedPlanId, setExpandedPlanId] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<{ plan: BundlePlan; phone: string } | null>(
    null
  );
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

  const atigoPrefixes = NETWORK_META.ATigo.prefixes;

  const atigoPlans = useMemo(() => {
    const fallbackByGb = new Map(
      BUNDLE_PLANS.filter((p) => p.network === 'ATigo').map((p) => [p.gb, p])
    );
    const uniqueByGb = new Map<number, BundlePlan>();
    for (const p of plans) {
      if (p.network !== 'ATigo') continue;
      if (!uniqueByGb.has(p.gb)) {
        const fb = fallbackByGb.get(p.gb);
        uniqueByGb.set(p.gb, {
          ...p,
          id: `atigo-${p.gb}`,
          label: `${p.gb} GB`,
          originalPrice: p.originalPrice ?? fb?.originalPrice,
          validity: p.validity || 'Non-Expiry',
          subtitle: p.subtitle || 'AT iShare',
        });
      }
    }
    return Array.from(uniqueByGb.values()).sort((a, b) => a.gb - b.gb);
  }, [plans]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([onRefreshAccount?.(), onRefreshAvailability?.()]);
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
      const target = atigoPlans.find((p) => p.id === expandedPlanId);
      if (!target || getBundleAvailability(target) !== 'available') {
        setExpandedPlanId(null);
      }
    }
    if (paymentTarget && getBundleAvailability(paymentTarget.plan) !== 'available') {
      setPaymentTarget(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNetworkBlocked, serviceStatus, atigoPlans, expandedPlanId, paymentTarget]);

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* 1. Navy AirtelTigo Hero Banner with crisp red top rule */}
      <section className="dm-keep-dark rounded-[18px] bg-[#0f2447] border border-white/[0.06] border-t-[3px] border-t-[#e60012] px-4 py-4 sm:px-6 sm:py-5 shadow-xl shadow-black/25">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="rounded-[12px] overflow-hidden ring-1 ring-white/20 shrink-0 shadow-md">
              <AirtelTigoWordmark size="md" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[20px] sm:text-[24px] font-extrabold text-white tracking-tight leading-tight">
                AT iShare Bundles
              </h1>
              <p className="text-[12.5px] sm:text-[13.5px] font-semibold text-[#ff3b4e] mt-0.5">
                Non-Expiry • Auto Delivery
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Refresh AirtelTigo stock and balance"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setInfoModal('info')}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="AirtelTigo bundle information"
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
                  ? 'bg-white/[0.06] opacity-55 cursor-not-allowed'
                  : 'bg-white/[0.1] hover:bg-white/[0.16] cursor-pointer'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              ₵{balance.toFixed(2)}
            </button>
            <span
              className={`dm-keep-dark inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                isOutOfStockNet
                  ? 'bg-[#2a090e]/90 border border-red-400/60 text-red-100'
                  : isMaintenance
                  ? 'bg-[#2a1a10]/90 border border-amber-400/60 text-amber-100'
                  : 'bg-white/[0.1] text-white'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isMaintenance
                    ? 'bg-amber-400'
                    : isOutOfStockNet
                    ? 'bg-red-500 ring-1 ring-white/50'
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
            className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-lg bg-[#e60012] hover:bg-[#cf0010] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            How to buy
          </button>
        </div>
      </section>

      <NetworkMaintenanceNotice
        status={serviceStatus}
        networkLabel="AirtelTigo (AT)"
        onRefresh={handleRefresh}
        refreshing={refreshing}
      />

      {/* 2. Instant Delivery Strip */}
      <section className="dm-keep-dark rounded-[14px] bg-[#06241f] border border-emerald-500/30 px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="flex items-center gap-1.5 text-[14px] font-extrabold text-[#34d399]">
          <Zap className="w-4 h-4 text-[#fbbf24] fill-[#fbbf24] shrink-0" />
          <span>Instant Delivery</span>
        </div>
        <p className="text-[12.5px] text-emerald-300/85 mt-1">
          This package delivers instantly after purchase.
        </p>
      </section>

      {/* 3. Amber Notice Bar */}
      <div className="dm-keep-dark rounded-[12px] bg-[#211912] border border-amber-500/45 px-4 py-2.5 text-center text-[12.5px] text-amber-300">
        <AlertTriangle className="w-3.5 h-3.5 inline-block mr-1.5 -mt-0.5 text-amber-400" />
        Always check client balance before placing · Same-size duplicate orders to the same number within 10 min are flagged &amp; paused · SMS may delay ·{' '}
        <button
          type="button"
          onClick={() => setInfoModal('details')}
          className="underline font-bold text-amber-200 hover:text-white cursor-pointer"
        >
          Details
        </button>
        {onOpenInfoPolicies && (
          <>
            {' · '}
            <button
              type="button"
              onClick={onOpenInfoPolicies}
              className="underline font-extrabold text-amber-100 hover:text-white cursor-pointer"
            >
              Info &amp; Policies
            </button>
          </>
        )}
      </div>

      {/* 4. White AT iShare Bundle Cards Grid with Inline Dropdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 grid-flow-dense gap-3 sm:gap-4 pt-1">
        {atigoPlans.map((plan) => {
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
                className={`group rounded-[16px] px-4 py-5 sm:px-5 sm:py-6 shadow-lg shadow-black/20 flex flex-col items-center justify-center text-center transition-all duration-150 ${
                  isUnavailable
                    ? `bg-[#1c2330] border ${borderTint} opacity-75 cursor-not-allowed`
                    : isExpanded
                    ? 'bg-white ring-2 ring-[#e60012] cursor-pointer'
                    : 'bg-white hover:bg-[#f8fafc] hover:-translate-y-0.5 active:translate-y-0 cursor-pointer'
                }`}
              >
                <div className={`mb-2.5 sm:mb-3 ${isUnavailable ? 'opacity-60' : ''}`}>
                  <AirtelTigoWordmark size="md" />
                </div>
                <p
                  className={`text-[28px] sm:text-[32px] font-extrabold tracking-tight leading-none ${
                    isUnavailable ? 'text-slate-200' : 'text-[#10254a]'
                  }`}
                >
                  {plan.gb} GB
                </p>
                {isUnavailable ? (
                  <span className={`mt-2.5 text-[11px] font-extrabold ${textTint} uppercase tracking-wide`}>
                    {badgeLabel}
                  </span>
                ) : (
                  <div className="mt-2.5 flex items-baseline justify-center gap-2 tabular-nums">
                    {plan.originalPrice !== undefined && plan.originalPrice > plan.price && (
                      <span className="text-[13px] sm:text-[14px] font-semibold text-slate-400 line-through">
                        ₵{plan.originalPrice.toFixed(2)}
                      </span>
                    )}
                    <span className="text-[19px] sm:text-[22px] font-extrabold text-[#e60012] leading-none">
                      ₵{plan.price.toFixed(2)}
                    </span>
                  </div>
                )}
              </button>

              {isExpanded && (
                <InlineBundleDropdown
                  network="ATigo"
                  plan={plan}
                  prefixes={atigoPrefixes}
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
          network="ATigo"
          plan={paymentTarget.plan}
          phoneNumber={paymentTarget.phone}
          balance={balance}
          defaultEmail={defaultEmail}
          paystackConfigured={paystackConfigured}
          onClose={() => setPaymentTarget(null)}
          onOpenDeposit={onOpenDeposit}
          onDirectOwnerOrder={onSubmitOrder}
          onCustomerOrderFulfilled={onCustomerOrderFulfilled}
          onViewOrders={onViewOrders}
          depositsFrozen={depositsFrozen}
        />
      )}

      {/* Info / Details Modal */}
      {infoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setInfoModal(null)}
          />
          <div className="relative w-full max-w-[420px] rounded-[20px] bg-[#131d2f] border border-white/10 shadow-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-extrabold text-white">
                {infoModal === 'info' ? 'About AT iShare Bundles' : 'Important Notes'}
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
                ? 'AirtelTigo iShare bundles deliver instantaneously to valid AirtelTigo Ghana numbers (026, 027, 056, 057) and do not expire.'
                : 'Always confirm the recipient balance before placing an order. In some cases SMS confirmation may not arrive immediately—have the client dial *124# or check the AT app to confirm receipt. Ordering the exact same data size/package to the same number within 10 minutes will be automatically flagged as a duplicate and paused before processing.'}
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
                className="px-4 py-2 rounded-xl bg-[#e60012] text-white text-xs font-extrabold cursor-pointer"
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
