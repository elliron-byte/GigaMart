import { useState, useEffect } from 'react';
import {
  X,
  Phone,
  CheckCircle2,
  AlertCircle,
  Wallet,
  Loader2,
  Smartphone,
  CreditCard,
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
  ArrowLeft,
  Lock,
} from 'lucide-react';
import { BundlePlan } from '../types';
import {
  createIdempotencyKey,
  initializeCustomerOrder,
  fulfillCustomerOrder,
  CustomerOrderInitData,
  CustomerOrderSummary,
} from '../lib/datamartApi';

interface CustomerCheckoutModalProps {
  network: 'MTN' | 'ATigo' | 'Telecel';
  networkDisplayName: string;
  subtitleLabel: string;
  accentBarClass: string;
  accentTextClass: string;
  primaryButtonClass: string;
  inputFocusClass: string;
  plan: BundlePlan;
  prefixes: string[];
  placeholderPhone: string;
  balance: number;
  defaultPhone?: string;
  defaultEmail?: string;
  apiConfigured?: boolean;
  paystackConfigured?: boolean;
  paystackMode?: 'test' | 'live' | null;
  depositsFrozen?: boolean;
  onClose: () => void;
  onOpenDeposit: () => void;
  onDirectOwnerOrder: (payload: {
    plan: BundlePlan;
    recipient: string;
    idempotencyKey: string;
  }) => Promise<{ ok: boolean; error?: string; orderReference?: string; chargedAmount?: number }>;
  onCustomerOrderFulfilled?: (summary: CustomerOrderSummary) => void;
}

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl).protocol === 'https:';
  } catch {
    return false;
  }
}

export function CustomerCheckoutModal({
  network,
  networkDisplayName,
  subtitleLabel,
  accentBarClass,
  accentTextClass,
  primaryButtonClass,
  inputFocusClass,
  plan,
  prefixes,
  placeholderPhone,
  balance,
  defaultPhone = '',
  defaultEmail = '',
  apiConfigured = false,
  paystackConfigured = false,
  paystackMode = null,
  depositsFrozen = false,
  onClose,
  onOpenDeposit,
  onDirectOwnerOrder,
  onCustomerOrderFulfilled,
}: CustomerCheckoutModalProps) {
  const [recipient, setRecipient] = useState(defaultPhone);
  const [email, setEmail] = useState(defaultEmail);
  const [channel, setChannel] = useState<'mobile_money' | 'card'>('mobile_money');
  const [idempotencyKey] = useState(() => createIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [checkoutInit, setCheckoutInit] = useState<CustomerOrderInitData | null>(null);
  const [fulfilledSummary, setFulfilledSummary] = useState<CustomerOrderSummary | null>(null);
  const [directSuccess, setDirectSuccess] = useState<{ ref?: string; amount?: number } | null>(null);

  const isBusy = submitting;
  const isPayBeforeFulfill = paystackConfigured;

  const handleCopyRef = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setError('');
    setStatusNotice('');

    const digits = recipient.replace(/\D/g, '');
    if (digits.length !== 10) {
      setError(`Enter a valid 10-digit ${networkDisplayName} phone number.`);
      return;
    }
    const prefix = digits.slice(0, 3);
    if (!prefixes.includes(prefix)) {
      setError(`Invalid ${networkDisplayName} prefix (${prefix}). Use: ${prefixes.join(', ')}.`);
      return;
    }

    if (isPayBeforeFulfill) {
      const trimmedEmail = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setError('Enter a valid email address for your payment receipt.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await initializeCustomerOrder({
          network,
          capacity: plan.gb,
          phoneNumber: digits,
          email: trimmedEmail,
          channel,
        });

        if (!res.ok || !res.payload.data) {
          setError(res.payload.message || 'Could not start Paystack checkout. Please try again.');
          return;
        }
        if (!isSafeHttpsUrl(res.payload.data.authorizationUrl)) {
          setError('Received an invalid checkout link from Paystack.');
          return;
        }
        setCheckoutInit(res.payload.data);
      } catch {
        setError('Network error while starting checkout. Please try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Fallback when PAYSTACK_SECRET_KEY is not configured yet
    if (!apiConfigured && plan.price > balance) {
      setError('Insufficient wallet balance. Deposit funds first.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onDirectOwnerOrder({
        plan,
        recipient: digits,
        idempotencyKey,
      });
      if (!res.ok) {
        setError(res.error || 'Could not complete order. Please retry safely.');
        return;
      }
      setDirectSuccess({
        ref: res.orderReference,
        amount: res.chargedAmount ?? plan.price,
      });
    } catch {
      setError('Network error while submitting purchase. Retry safely.');
    } finally {
      setSubmitting(false);
    }
  };

  // Automatically check payment status & trigger wholesale fulfillment while checkout is open
  useEffect(() => {
    if (!checkoutInit || fulfilledSummary) return;

    let cancelled = false;
    let inFlight = false;
    const reference = checkoutInit.reference;

    const pollOrder = async () => {
      if (cancelled || inFlight || document.hidden) return;
      inFlight = true;
      try {
        const res = await fulfillCustomerOrder(reference);
        if (cancelled) return;
        if (res.ok && res.payload.data) {
          setFulfilledSummary(res.payload.data);
          onCustomerOrderFulfilled?.(res.payload.data);
          return;
        }
        // 402 = still awaiting payment; keep polling quietly
        if (res.status !== 402 && res.status !== 409 && res.payload.code !== 'PAYMENT_NOT_COMPLETE') {
          if (res.payload.code === 'FULFILLMENT_FAILED' || res.payload.code === 'MISSING_API_KEY') {
            setError(res.payload.message || 'Payment confirmed, but delivery could not complete yet.');
            cancelled = true;
          }
        }
      } catch {
        // Keep polling on transient network hiccups
      } finally {
        inFlight = false;
      }
    };

    const interval = setInterval(pollOrder, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [checkoutInit, fulfilledSummary, onCustomerOrderFulfilled]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-xs"
        onClick={() => !isBusy && onClose()}
      />
      <div className="relative w-full max-w-[440px] max-h-[92vh] overflow-y-auto rounded-[20px] bg-[#131d2f] border border-white/10 shadow-2xl">
        <div className={`h-[4px] w-full ${accentBarClass}`} aria-hidden="true" />
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-[11px] font-bold ${accentTextClass}`}>
                  {subtitleLabel}
                </span>
                {isPayBeforeFulfill && (
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${
                      paystackMode === 'live'
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    {paystackMode === 'live' ? 'Paystack Live' : 'Paystack Test'}
                  </span>
                )}
              </div>
              <h3 className="text-xl font-extrabold text-white mt-0.5">
                Buy {plan.label}
              </h3>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
              aria-label="Close purchase modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 1. Verified Customer Payment + Fulfilled Receipt */}
          {fulfilledSummary ? (
            <div className="py-6 text-center space-y-2.5">
              <div className="w-14 h-14 rounded-full bg-[#00c853]/15 text-[#00c853] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="text-lg font-extrabold text-white">Payment Confirmed &amp; Queued!</h4>
              <p className="text-xs text-slate-300">
                {fulfilledSummary.capacity}GB {fulfilledSummary.network} bundle queued for{' '}
                <span className="font-mono font-bold text-white">{fulfilledSummary.phoneNumber}</span>.
              </p>

              <div className="mt-3 rounded-xl bg-[#0c1526] border border-white/10 p-3.5 text-left space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Amount Paid</span>
                  <span className="font-extrabold text-[#00e676] tabular-nums">
                    ₵{fulfilledSummary.paidAmount.toFixed(2)}
                  </span>
                </div>
                {fulfilledSummary.orderReference && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                    <span className="text-slate-400">Delivery Ref</span>
                    <span className="font-mono font-bold text-white">{fulfilledSummary.orderReference}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <span className="text-slate-400">Payment Ref</span>
                  <span className="font-mono text-slate-300">{fulfilledSummary.reference}</span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <span className="text-slate-400">Status</span>
                  <span className="font-bold text-sky-300 capitalize">{fulfilledSummary.orderStatus}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className={`mt-4 px-6 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer ${primaryButtonClass}`}
              >
                Done
              </button>
            </div>
          ) : directSuccess ? (
            /* 2. Direct Owner/Preview Order Success (when Paystack is not yet configured) */
            <div className="py-7 text-center">
              <div className="w-14 h-14 rounded-full bg-[#00c853]/15 text-[#00c853] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="text-lg font-extrabold text-white mt-3">Order Placed!</h4>
              <p className="text-xs text-slate-300 mt-1.5">
                {plan.label} {networkDisplayName} bundle queued for {recipient}.
              </p>
              {directSuccess.ref && (
                <p className="text-xs font-mono font-bold text-[#6ee7b7] mt-1.5">
                  Ref: {directSuccess.ref}
                </p>
              )}
              <p className="text-sm font-bold text-[#ffc107] tabular-nums mt-2">
                ₵{(directSuccess.amount ?? plan.price).toFixed(2)} deducted from wallet
              </p>
              <button
                type="button"
                onClick={onClose}
                className={`mt-5 px-6 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer ${primaryButtonClass}`}
              >
                Done
              </button>
            </div>
          ) : checkoutInit ? (
            /* 3. Paystack Checkout Step */
            <div className="mt-4 space-y-4">
              <div className="rounded-xl bg-[#0c1526] border border-white/10 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Bundle</span>
                  <span className="font-bold text-white">
                    {checkoutInit.network} {checkoutInit.capacity}GB
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <span className="text-slate-400">Deliver To</span>
                  <span className="font-mono font-bold text-white">{checkoutInit.phoneNumber}</span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <span className="text-slate-400">Amount Due</span>
                  <span className="text-lg font-extrabold text-[#00e676] tabular-nums">
                    GHS {checkoutInit.amount.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <span className="text-slate-400">Reference</span>
                  <button
                    type="button"
                    onClick={() => handleCopyRef(checkoutInit.reference)}
                    className="inline-flex items-center gap-1.5 font-mono text-slate-200 hover:text-white cursor-pointer"
                  >
                    <span>{checkoutInit.reference}</span>
                    {copiedRef ? (
                      <Check className="w-3.5 h-3.5 text-[#00e676]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Complete your {channel === 'card' ? 'card' : 'Mobile Money'} payment on Paystack in
                a new tab. Your data will be delivered automatically as soon as payment goes through.
              </p>

              {statusNotice && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                  <span>{statusNotice}</span>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <a
                href={checkoutInit.authorizationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 rounded-xl bg-[#00c853] hover:bg-[#00b248] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
              >
                Open Paystack Checkout
                <ExternalLink className="w-4 h-4" />
              </a>

              {!error && (
                <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ffc107]" />
                  <span>Waiting for payment confirmation...</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setCheckoutInit(null);
                  setError('');
                  setStatusNotice('');
                }}
                className="w-full py-1.5 text-xs font-semibold text-slate-400 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Change number or bundle
              </button>
            </div>
          ) : (
            /* 4. Initial Checkout Form */
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {!isPayBeforeFulfill ? (
                <>
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11.5px] text-amber-200 leading-relaxed">
                    Add <span className="font-mono font-bold text-amber-100">PAYSTACK_SECRET_KEY</span>{' '}
                    in AI Studio <strong>Secrets</strong> so customers pay first before GigaMart
                    deducts wholesale from your wallet.
                  </div>
                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/[0.08]">
                    <div>
                      <span className="text-[11px] text-slate-400">Wallet Balance</span>
                      <p className="text-sm font-extrabold text-white tabular-nums">
                        ₵{balance.toFixed(2)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={depositsFrozen}
                      onClick={() => {
                        if (depositsFrozen) return;
                        onClose();
                        onOpenDeposit();
                      }}
                      title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Deposit to wallet'}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
                        depositsFrozen
                          ? 'bg-slate-600/70 text-slate-300 cursor-not-allowed opacity-75'
                          : 'bg-[#00c853] hover:bg-[#00b248] text-white cursor-pointer'
                      }`}
                    >
                      {depositsFrozen ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          Frozen
                        </>
                      ) : (
                        <>
                          <Wallet className="w-3.5 h-3.5" />
                          Deposit
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-2">
                    Payment Method
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setChannel('mobile_money')}
                      className={`flex items-center gap-2 rounded-xl px-3 py-2.5 border text-xs font-bold transition-all cursor-pointer ${
                        channel === 'mobile_money'
                          ? 'bg-[#00c853]/15 border-[#00c853] text-white'
                          : 'bg-[#0c1526] border-white/[0.08] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <Smartphone className="w-4 h-4 text-[#00e676] shrink-0" />
                      Mobile Money
                    </button>
                    <button
                      type="button"
                      onClick={() => setChannel('card')}
                      className={`flex items-center gap-2 rounded-xl px-3 py-2.5 border text-xs font-bold transition-all cursor-pointer ${
                        channel === 'card'
                          ? 'bg-[#00c853]/15 border-[#00c853] text-white'
                          : 'bg-[#0c1526] border-white/[0.08] text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <CreditCard className="w-4 h-4 text-[#ffc107] shrink-0" />
                      Card
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor={`${network}-recipient-input`}
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  {networkDisplayName} Recipient Phone Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id={`${network}-recipient-input`}
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder={placeholderPhone}
                    className={`w-full pl-10 pr-4 py-3 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none ${inputFocusClass}`}
                    required
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Valid {networkDisplayName} prefixes: {prefixes.join(', ')}
                </p>
              </div>

              {isPayBeforeFulfill && (
                <div>
                  <label
                    htmlFor={`${network}-email-input`}
                    className="block text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    Email Address (Receipt)
                  </label>
                  <input
                    id={`${network}-email-input`}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="customer@example.com"
                    className={`w-full px-4 py-3 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none ${inputFocusClass}`}
                    required
                  />
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] text-slate-400">
                    {isPayBeforeFulfill ? 'Total to Pay' : 'Price'}
                  </span>
                  <p className="text-xl font-extrabold text-white tabular-nums">
                    ₵{plan.price.toFixed(2)}
                  </p>
                </div>
                {!isPayBeforeFulfill && !apiConfigured && plan.price > balance ? (
                  <button
                    type="button"
                    disabled={depositsFrozen}
                    onClick={() => {
                      if (depositsFrozen) return;
                      onClose();
                      onOpenDeposit();
                    }}
                    title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Deposit first'}
                    className={`inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-extrabold ${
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
                      'Deposit First'
                    )}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl disabled:opacity-60 text-sm font-extrabold cursor-pointer ${
                      isPayBeforeFulfill ? 'bg-[#00c853] hover:bg-[#00b248] text-white' : primaryButtonClass
                    }`}
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    {submitting
                      ? 'Starting...'
                      : isPayBeforeFulfill
                      ? `Pay ₵${plan.price.toFixed(2)}`
                      : 'Buy Now'}
                  </button>
                )}
              </div>
              {isPayBeforeFulfill && (
                <p className="text-[11px] text-center text-slate-400">
                  Data is delivered automatically after Paystack confirms your payment.
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
