import { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Wallet,
  Smartphone,
  Clock,
  Loader2,
  CheckCircle2,
  ExternalLink,
  Copy,
  Check,
  AlertCircle,
  PauseCircle,
} from 'lucide-react';
import { BundlePlan } from '../types';
import { MtnLogo, AtigoLogo, TelecelLogo } from './BrandLogos';
import {
  CustomerOrderInitData,
  CustomerOrderSummary,
  initializeCustomerOrder,
  fulfillCustomerOrder,
  fetchDeliveryTracker,
} from '../lib/datamartApi';
import { computeDeliveryDurationLabel } from '../lib/deliveryDuration';

interface BundlePaymentModalProps {
  network: 'MTN' | 'ATigo' | 'Telecel';
  plan: BundlePlan;
  phoneNumber: string;
  balance: number;
  defaultEmail?: string;
  paystackConfigured?: boolean;
  onClose: () => void;
  onOpenDeposit: () => void;
  onDirectOwnerOrder: (payload: {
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
  trackerDurationLabel?: string | null;
  depositsFrozen?: boolean;
}

const FEE_RATE = 0.03;

function isSafePaystackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'paystack.com' || host.endsWith('.paystack.com');
  } catch {
    return false;
  }
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function BundlePaymentModal({
  network,
  plan,
  phoneNumber,
  balance,
  defaultEmail = '',
  onClose,
  onOpenDeposit,
  onDirectOwnerOrder,
  onCustomerOrderFulfilled,
  onViewOrders,
  trackerDurationLabel = null,
  depositsFrozen = false,
}: BundlePaymentModalProps) {
  const [step, setStep] = useState<'select' | 'confirm-momo' | 'waiting' | 'done'>('select');
  const [email, setEmail] = useState(defaultEmail);
  const [error, setError] = useState('');
  const [submittingWallet, setSubmittingWallet] = useState(false);
  const [initializingMomo, setInitializingMomo] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [paystackInit, setPaystackInit] = useState<CustomerOrderInitData | null>(null);
  const lastInitEmailRef = useRef<string>('');
  const failedInitEmailRef = useRef<string>('');
  const inIframe = isRunningInIframe();
  const [liveDurationLabel, setLiveDurationLabel] = useState<string | null>(trackerDurationLabel);
  const [trackerChecked, setTrackerChecked] = useState<boolean>(Boolean(trackerDurationLabel));
  const [doneInfo, setDoneInfo] = useState<{
    title: string;
    subtitle: string;
    reference?: string;
    remainingBalance?: number;
    paused?: boolean;
  } | null>(null);

  useEffect(() => {
    if (trackerDurationLabel) {
      setLiveDurationLabel(trackerDurationLabel);
      setTrackerChecked(true);
    }
  }, [trackerDurationLabel]);

  useEffect(() => {
    if (network === 'ATigo') return;
    let cancelled = false;
    void fetchDeliveryTracker()
      .then((res) => {
        if (cancelled) return;
        const d = res.ok ? res.payload.data : undefined;
        const resolved =
          computeDeliveryDurationLabel(d?.lastDelivered?.summary, d?.lastDelivered?.duration) ??
          computeDeliveryDurationLabel(d?.fastLane?.summary, d?.fastLane?.duration) ??
          computeDeliveryDurationLabel(d?.standardQueue?.summary, d?.standardQueue?.duration);
        if (resolved) {
          setLiveDurationLabel(resolved);
        }
      })
      .catch(() => {
        // Keep passed trackerDurationLabel on network hiccups
      })
      .finally(() => {
        if (!cancelled) setTrackerChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [network]);

  const networkDisplayName = network === 'ATigo' ? 'AirtelTigo' : network;
  const bundlePrice = Number(plan.price.toFixed(2));
  const feeAmount = Number((bundlePrice * FEE_RATE).toFixed(2));
  const momoTotal = Number((bundlePrice + feeAmount).toFixed(2));
  const hasEnoughBalance = balance >= bundlePrice;
  const remainingAfterPurchase = Number(Math.max(0, balance - bundlePrice).toFixed(2));
  const hasValidDefaultEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(defaultEmail.trim());
  const trimmedEmail = (email || defaultEmail).trim();
  const hasValidCurrentEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);

  const headerClass =
    network === 'MTN'
      ? 'bg-[#ffc107] text-[#0c1424]'
      : network === 'Telecel'
      ? 'dm-keep-dark bg-[#e60000] text-white'
      : 'dm-keep-dark bg-[#0070d1] text-white';

  const headerSubClass =
    network === 'MTN' ? 'text-[#0c1424]/75' : 'text-white/80';

  const closeBtnClass =
    network === 'MTN'
      ? 'bg-black/10 hover:bg-black/20 text-[#0c1424]'
      : 'dm-keep-dark bg-white/15 hover:bg-white/25 text-white';

  const highlightCardClass =
    network === 'MTN'
      ? 'bg-[#ffc107] text-[#0c1424]'
      : network === 'Telecel'
      ? 'dm-keep-dark bg-[#e60000] text-white'
      : 'dm-keep-dark bg-[#0070d1] text-white';

  const primaryPayBtnClass =
    network === 'MTN'
      ? 'bg-[#ffc107] hover:brightness-105 text-[#0c1424]'
      : network === 'Telecel'
      ? 'dm-keep-dark bg-[#e60000] hover:bg-[#cf0010] text-white'
      : 'dm-keep-dark bg-[#0070d1] hover:bg-[#005fb3] text-white';

  const logo =
    network === 'MTN' ? (
      <MtnLogo compact />
    ) : network === 'Telecel' ? (
      <TelecelLogo compact />
    ) : (
      <AtigoLogo compact />
    );

  const estimatedDeliveryText =
    network === 'ATigo'
      ? 'Instant delivery (under 1 minute).'
      : liveDurationLabel
      ? liveDurationLabel
      : trackerChecked
      ? 'A few minutes'
      : 'Checking live delivery tracker...';

  const handleWalletPay = async () => {
    if (!hasEnoughBalance || submittingWallet) return;
    setError('');
    setSubmittingWallet(true);
    try {
      const res = await onDirectOwnerOrder({
        plan,
        recipient: phoneNumber,
        idempotencyKey: generateIdempotencyKey(),
      });
      if (!res.ok) {
        setError(res.error || 'Wallet order could not be completed. Please retry.');
        return;
      }
      const charged = res.chargedAmount ?? bundlePrice;
      const nextBal =
        typeof res.balanceAfter === 'number' && Number.isFinite(res.balanceAfter)
          ? res.balanceAfter
          : Number(Math.max(0, balance - charged).toFixed(2));
      const walletMsg = res.flagged
        ? res.message ||
          `This duplicate ${networkDisplayName} ${plan.label} order for ${phoneNumber} was flagged automatically and paused before processing. GH₵ ${charged.toFixed(2)} is held from your wallet. Please contact customer support.`
        : `${networkDisplayName} ${plan.label} has been sent to ${phoneNumber}. GH₵ ${charged.toFixed(2)} deducted from your GigaMart wallet.`;
      if (onViewOrders) {
        onViewOrders({ paused: Boolean(res.flagged), message: walletMsg });
        onClose();
        return;
      }
      setDoneInfo({
        title: res.flagged ? 'Order Paused' : 'Successful!',
        subtitle: walletMsg,
        reference: res.orderReference,
        remainingBalance: nextBal,
        paused: Boolean(res.flagged),
      });
      setStep('done');
    } catch {
      setError('Could not complete wallet purchase. Please try again.');
    } finally {
      setSubmittingWallet(false);
    }
  };

  const prepareMomoCheckout = useCallback(
    async (emailToUse: string): Promise<CustomerOrderInitData | null> => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailToUse)) {
        setError('Enter a valid email address for your Paystack receipt.');
        return null;
      }

      setError('');
      setInitializingMomo(true);
      lastInitEmailRef.current = emailToUse;
      failedInitEmailRef.current = '';
      try {
        const res = await initializeCustomerOrder({
          network,
          capacity: plan.gb,
          phoneNumber,
          email: emailToUse,
          channel: 'mobile_money',
          includeFee: true,
        });

        if (!res.ok || !res.payload.data) {
          lastInitEmailRef.current = '';
          failedInitEmailRef.current = emailToUse;
          setError(res.payload.message || 'Could not prepare checkout link. Please try again.');
          return null;
        }

        const initData = res.payload.data;
        if (!isSafePaystackUrl(initData.authorizationUrl)) {
          lastInitEmailRef.current = '';
          failedInitEmailRef.current = emailToUse;
          setError('Received an invalid checkout link from Paystack.');
          return null;
        }

        setPaystackInit(initData);
        return initData;
      } catch {
        lastInitEmailRef.current = '';
        failedInitEmailRef.current = emailToUse;
        setError('Network error while connecting to Paystack. Please retry.');
        return null;
      } finally {
        setInitializingMomo(false);
      }
    },
    [network, plan.gb, phoneNumber]
  );

  // Pre-initialize Paystack checkout as soon as user opens Confirm MoMo Payment
  // so tapping Pay navigates directly with zero second payment prompt.
  useEffect(() => {
    if (step !== 'confirm-momo' || !hasValidCurrentEmail) return;
    if (paystackInit && lastInitEmailRef.current === trimmedEmail) return;
    if (failedInitEmailRef.current === trimmedEmail) return;
    if (initializingMomo) return;

    const delay = hasValidDefaultEmail && trimmedEmail === defaultEmail.trim() ? 0 : 400;
    const timer = window.setTimeout(() => {
      void prepareMomoCheckout(trimmedEmail);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [
    step,
    hasValidCurrentEmail,
    hasValidDefaultEmail,
    defaultEmail,
    trimmedEmail,
    paystackInit,
    initializingMomo,
    prepareMomoCheckout,
  ]);

  const handleFallbackMomoPayClick = async () => {
    if (initializingMomo) return;
    failedInitEmailRef.current = '';
    const initData = await prepareMomoCheckout(trimmedEmail);
    if (!initData) return;

    if (!isSafePaystackUrl(initData.authorizationUrl)) {
      setError('Received an invalid checkout link from Paystack.');
      return;
    }

    if (!inIframe) {
      window.location.assign(initData.authorizationUrl);
      return;
    }
    setStep('waiting');
  };

  // Automatically poll Paystack fulfillment while waiting for MoMo Direct completion
  useEffect(() => {
    if (step !== 'waiting' || !paystackInit) return;

    let cancelled = false;
    let inFlight = false;
    const reference = paystackInit.reference;

    const poll = async () => {
      if (cancelled || inFlight || document.hidden) return;
      inFlight = true;
      try {
        const res = await fulfillCustomerOrder(reference);
        if (cancelled) return;
        if (res.ok && res.payload.data) {
          onCustomerOrderFulfilled?.(res.payload.data);
          const isPaused =
            Boolean(res.payload.data.flagged) ||
            res.payload.data.status === 'paused' ||
            res.payload.data.orderStatus === 'paused';
          const momoMsg = isPaused
            ? `This duplicate ${res.payload.data.capacity}GB ${networkDisplayName} order for ${res.payload.data.phoneNumber} was flagged automatically and paused before processing. Please contact customer support.`
            : `${res.payload.data.capacity}GB ${networkDisplayName} queued for ${res.payload.data.phoneNumber}.`;
          if (onViewOrders) {
            onViewOrders({ paused: isPaused, message: momoMsg });
            onClose();
            return;
          }
          setDoneInfo({
            title: isPaused ? 'Order Paused' : 'Payment Confirmed!',
            subtitle: momoMsg,
            reference: res.payload.data.orderReference || res.payload.data.reference,
            paused: isPaused,
          });
          setStep('done');
        }
      } catch {
        // Keep polling on transient network errors
      } finally {
        inFlight = false;
      }
    };

    const interval = setInterval(poll, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [step, paystackInit, networkDisplayName, onCustomerOrderFulfilled, onViewOrders, onClose]);

  const handleCopyRef = async () => {
    if (!paystackInit?.reference) return;
    try {
      await navigator.clipboard.writeText(paystackInit.reference);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-xs" onClick={onClose} />

      <div className="relative w-full max-w-[430px] rounded-[24px] bg-[#141d2e] border border-white/10 shadow-2xl overflow-hidden">
        {/* Network-coloured Top Header */}
        <div className={`px-5 py-4 flex items-center justify-between gap-3 ${headerClass}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="shrink-0 scale-90">{logo}</div>
            <div className="min-w-0">
              <h3 className="text-[17px] font-extrabold leading-tight truncate">
                {step === 'select'
                  ? `Pay for ${plan.label}`
                  : step === 'confirm-momo'
                  ? 'Confirm MoMo Payment'
                  : step === 'waiting'
                  ? 'Confirming Payment'
                  : doneInfo?.title || 'Successful!'}
              </h3>
              {step === 'select' && (
                <p className={`text-[12.5px] font-semibold mt-0.5 ${headerSubClass}`}>
                  to {phoneNumber}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment menu"
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${closeBtnClass}`}
          >
            <X className="w-4 h-4" strokeWidth={2.5} />
          </button>
        </div>

        {/* Step Bodies */}
        <div className="p-5 space-y-4">
          {step === 'select' && (
            <>
              <p className="text-[11.5px] font-extrabold uppercase tracking-wider text-slate-400">
                Select Payment Method
              </p>

              <div className="space-y-3">
                {/* Option 1: GigaMart Wallet */}
                <button
                  type="button"
                  disabled={!hasEnoughBalance || submittingWallet}
                  onClick={() => void handleWalletPay()}
                  className={`w-full text-left rounded-[16px] border p-4 transition-all ${
                    hasEnoughBalance
                      ? 'bg-emerald-500/[0.07] border-emerald-500/45 hover:border-emerald-400 hover:bg-emerald-500/[0.12] cursor-pointer active:scale-[0.99]'
                      : 'bg-[#0c1526]/60 border-white/[0.06] opacity-75 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          hasEnoughBalance
                            ? 'bg-emerald-500/15 text-[#34d399]'
                            : 'bg-white/[0.06] text-slate-400'
                        }`}
                      >
                        {submittingWallet ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          <Wallet className="w-5 h-5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-[15px] font-extrabold ${
                            hasEnoughBalance ? 'text-white' : 'text-slate-300'
                          }`}
                        >
                          GigaMart Wallet
                        </p>
                        <p className="text-[12.5px] text-slate-400 tabular-nums mt-0.5">
                          Balance: GH₵ {balance.toFixed(2)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <p
                        className={`text-[16px] font-extrabold ${
                          hasEnoughBalance ? 'text-white' : 'text-slate-400'
                        }`}
                      >
                        ₵{bundlePrice.toFixed(2)}
                      </p>
                      <p className="text-[11px] font-bold text-[#34d399] mt-0.5">
                        No fee
                      </p>
                    </div>
                  </div>

                  {hasEnoughBalance ? (
                    <div className="mt-2.5 pt-2.5 border-t border-emerald-500/20 flex items-center justify-between gap-2 text-[12px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-[#34d399]">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        {submittingWallet ? 'Processing order...' : 'Ready to buy — tap to pay'}
                      </span>
                      <span className="text-emerald-200/85 tabular-nums whitespace-nowrap">
                        After: GH₵ {remainingAfterPurchase.toFixed(2)}
                      </span>
                    </div>
                  ) : (
                    <div className="mt-2.5 pt-2.5 border-t border-white/[0.06] flex items-center justify-center gap-2 text-[12px] font-semibold text-rose-300">
                      <span>
                        {depositsFrozen
                          ? 'Insufficient balance — deposits temporarily frozen'
                          : 'Insufficient balance — top up first'}
                      </span>
                      {!depositsFrozen && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            onClose();
                            onOpenDeposit();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.stopPropagation();
                              onClose();
                              onOpenDeposit();
                            }
                          }}
                          className="underline font-bold text-amber-300 hover:text-amber-200 cursor-pointer pointer-events-auto"
                        >
                          Deposit
                        </span>
                      )}
                    </div>
                  )}
                </button>

                {/* Option 2: MoMo Direct */}
                <button
                  type="button"
                  disabled={submittingWallet}
                  onClick={() => {
                    setError('');
                    setPaystackInit(null);
                    lastInitEmailRef.current = '';
                    failedInitEmailRef.current = '';
                    setStep('confirm-momo');
                  }}
                  className="w-full text-left rounded-[16px] bg-[#0c1526] border border-white/15 hover:border-[#ffc107]/60 hover:bg-[#112036] p-4 transition-all active:scale-[0.99] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-amber-500/15 text-[#ffc107] flex items-center justify-center shrink-0">
                        <Smartphone className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[15px] font-extrabold text-white">MoMo Direct</p>
                        <p className="text-[12.5px] text-slate-400 mt-0.5">
                          Pay with Mobile Money
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-[16px] font-extrabold text-[#ffc107]">
                        ₵{momoTotal.toFixed(2)}
                      </p>
                      <p className="text-[11px] font-bold text-amber-300 mt-0.5">
                        +3% fee
                      </p>
                    </div>
                  </div>
                </button>
              </div>

              {error && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2.5 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </p>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-sm font-bold text-slate-200 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </>
          )}

          {step === 'confirm-momo' && (
            <>
              {/* Network Bundle Summary Card */}
              <div className={`rounded-[16px] px-4 py-3.5 flex items-center gap-3.5 shadow-md ${highlightCardClass}`}>
                <div className="shrink-0">{logo}</div>
                <div className="min-w-0">
                  <p className="text-[20px] font-extrabold leading-tight">{plan.label}</p>
                  <p className={`text-[12.5px] font-semibold mt-0.5 truncate ${headerSubClass}`}>
                    {networkDisplayName} Bundle · to {phoneNumber}
                  </p>
                </div>
              </div>

              {/* Price Breakdown Card */}
              <div className="rounded-[16px] bg-[#0c1526] border border-white/[0.08] p-4 space-y-2.5 text-[14px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Bundle Price</span>
                  <span className="font-bold text-white tabular-nums">
                    GH₵ {(paystackInit?.bundlePrice ?? bundlePrice).toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Processing Fee (3%)</span>
                  <span className="font-bold text-amber-300 tabular-nums">
                    GH₵ {(paystackInit?.feeAmount ?? feeAmount).toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.08]">
                  <span className="font-extrabold text-white">Total</span>
                  <span className="text-[17px] font-extrabold text-[#ffc107] tabular-nums">
                    GH₵ {(paystackInit?.amount ?? momoTotal).toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Estimated Delivery Box */}
              <div className="rounded-[16px] bg-[#0c1526] border border-white/[0.08] px-4 py-3.5 text-center space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  Estimated Delivery
                </p>
                <p className="text-[12.5px] text-amber-200 flex items-center justify-center gap-1.5 leading-snug">
                  <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{estimatedDeliveryText}</span>
                </p>
              </div>

              {!hasValidDefaultEmail && (
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Email Address (Paystack Receipt)
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (paystackInit) {
                        setPaystackInit(null);
                      }
                      lastInitEmailRef.current = '';
                      failedInitEmailRef.current = '';
                    }}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                  />
                </div>
              )}

              <p className="text-[12px] text-center text-slate-400">
                You&apos;ll be taken straight to Paystack to complete payment
              </p>

              {error && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2.5 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setPaystackInit(null);
                    lastInitEmailRef.current = '';
                    failedInitEmailRef.current = '';
                    setStep('select');
                  }}
                  className="py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-sm font-bold text-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>

                {paystackInit && isSafePaystackUrl(paystackInit.authorizationUrl) ? (
                  <a
                    href={paystackInit.authorizationUrl}
                    target={inIframe ? '_blank' : undefined}
                    rel={inIframe ? 'noopener noreferrer' : undefined}
                    onClick={() => {
                      if (inIframe) {
                        setStep('waiting');
                      }
                    }}
                    className={`py-3 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer shadow-md ${primaryPayBtnClass}`}
                  >
                    {`Pay ₵${momoTotal.toFixed(2)}`}
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={initializingMomo}
                    onClick={() => void handleFallbackMomoPayClick()}
                    className={`py-3 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-70 cursor-pointer shadow-md ${primaryPayBtnClass}`}
                  >
                    {initializingMomo ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Preparing...
                      </>
                    ) : (
                      `Pay ₵${momoTotal.toFixed(2)}`
                    )}
                  </button>
                )}
              </div>
            </>
          )}

          {step === 'waiting' && paystackInit && (
            <div className="py-3 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-amber-500/15 text-[#ffc107] flex items-center justify-center mx-auto">
                <Loader2 className="w-7 h-7 animate-spin" />
              </div>
              <div className="space-y-1">
                <h4 className="text-lg font-extrabold text-white">
                  Waiting for Payment Confirmation
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Complete your GH₵ {paystackInit.amount.toFixed(2)} payment in the Paystack tab.
                  Your {networkDisplayName} {plan.label} bundle for {phoneNumber} will be queued automatically.
                </p>
              </div>

              <div className="rounded-xl bg-[#0c1526] border border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="text-slate-400">Reference</span>
                <button
                  type="button"
                  onClick={() => void handleCopyRef()}
                  className="inline-flex items-center gap-1.5 font-mono text-slate-200 hover:text-white cursor-pointer"
                >
                  <span>{paystackInit.reference}</span>
                  {copiedRef ? (
                    <Check className="w-3.5 h-3.5 text-[#34d399]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
              </div>

              {isSafePaystackUrl(paystackInit.authorizationUrl) && (
                <a
                  href={paystackInit.authorizationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2"
                >
                  Didn&apos;t open? Tap here
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {step === 'done' && doneInfo && (
            <div className="py-4 text-center space-y-3">
              <div
                className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto ${
                  doneInfo.paused
                    ? 'bg-amber-500/15 text-amber-400'
                    : 'bg-emerald-500/15 text-[#34d399]'
                }`}
              >
                {doneInfo.paused ? (
                  <PauseCircle className="w-9 h-9" />
                ) : (
                  <CheckCircle2 className="w-9 h-9" />
                )}
              </div>
              <h4 className="text-xl font-extrabold text-white">{doneInfo.title}</h4>
              <p className="text-sm text-slate-300 leading-relaxed">{doneInfo.subtitle}</p>
              {doneInfo.paused && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-200 font-semibold leading-relaxed">
                  Flagged automatically (duplicate order within 10 minutes). Do not reorder — please
                  contact customer support for review.
                </div>
              )}
              {typeof doneInfo.remainingBalance === 'number' && (
                <div className="rounded-xl bg-[#0c1526] border border-emerald-500/30 px-4 py-2.5 flex items-center justify-between text-sm">
                  <span className="text-slate-300 font-semibold">Remaining Wallet Balance</span>
                  <span className="font-extrabold text-[#34d399] tabular-nums">
                    GH₵ {doneInfo.remainingBalance.toFixed(2)}
                  </span>
                </div>
              )}
              {doneInfo.reference && (
                <p className="text-xs font-mono text-slate-400">Ref: {doneInfo.reference}</p>
              )}
              <button
                type="button"
                onClick={onClose}
                className={`mt-2 w-full py-3 rounded-xl text-sm font-extrabold cursor-pointer ${primaryPayBtnClass}`}
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
