import { useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  ExternalLink,
  Copy,
  Check,
  Loader2,
  ShieldCheck,
  Smartphone,
  CreditCard,
  Wallet,
  Lock,
} from 'lucide-react';
import { ServiceAvailabilitySnapshot } from '../types';
import { MtnLogo, TelecelLogo, AtigoLogo } from './BrandLogos';
import {
  initializePaystackPayment,
  verifyPaystackPayment,
  PaystackInitData,
} from '../lib/datamartApi';

interface DepositViewProps {
  balance: number;
  defaultPhone?: string;
  defaultEmail?: string;
  paystackConfigured?: boolean;
  paystackMode?: 'test' | 'live' | null;
  serviceAvailability?: ServiceAvailabilitySnapshot | null;
  onBack: () => void;
  onViewHistory: () => void;
  onOpenHelp: () => void;
  onOpenChat: () => void;
  onOpenWhatsApp: () => void;
  onConfirmDeposit: (payload: {
    amount: number;
    method: string;
    phone: string;
    reference?: string;
  }) => void;
  onDepositCelebration?: (info: { amount: number; method: string; reference?: string }) => void;
  depositsFrozen?: boolean;
}

const DEPOSIT_CHIPS = [10, 20, 30, 50, 100, 200];
const FEE_RATE = 0.03;
const MIN_DEPOSIT = 10;
const MAX_DEPOSIT = 10000;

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

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function PaystackMark() {
  return (
    <div
      className="dm-keep-dark w-12 h-12 rounded-2xl bg-[#041d2e] border border-sky-400/25 flex flex-col items-start justify-center gap-[4px] px-2.5 shrink-0 shadow-inner"
      aria-hidden="true"
    >
      <span className="h-[3.5px] w-7 rounded-full bg-[#38bdf8]" />
      <span className="h-[3.5px] w-7 rounded-full bg-[#38bdf8]" />
      <span className="h-[3.5px] w-7 rounded-full bg-[#38bdf8]" />
      <span className="h-[3.5px] w-4 rounded-full bg-[#38bdf8]" />
    </div>
  );
}

export function DepositView({
  balance,
  defaultPhone = '',
  defaultEmail = '',
  paystackConfigured = false,
  paystackMode = null,
  serviceAvailability = null,
  onBack,
  onViewHistory,
  onOpenHelp,
  onOpenChat,
  onOpenWhatsApp,
  onConfirmDeposit,
  onDepositCelebration,
  depositsFrozen = false,
}: DepositViewProps) {
  const [step, setStep] = useState<'method' | 'amount'>('method');
  const [amountStr, setAmountStr] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [waitingForPaystack, setWaitingForPaystack] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [paystackInit, setPaystackInit] = useState<PaystackInitData | null>(null);
  const [paystackInitKey, setPaystackInitKey] = useState('');
  const failedInitKeyRef = useRef('');
  const inIframe = isRunningInIframe();
  const [doneInfo, setDoneInfo] = useState<{
    amount: number;
    method: string;
    reference?: string;
    simulated: boolean;
  } | null>(null);

  const parsedAmount = parseFloat(amountStr);
  const hasValidNumber = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const amountValue = hasValidNumber ? parsedAmount : 0;
  const feeAmount = hasValidNumber ? Number((amountValue * FEE_RATE).toFixed(2)) : 0;
  const totalAmount = hasValidNumber ? Number((amountValue + feeAmount).toFixed(2)) : 0;
  const meetsMinimum = hasValidNumber && amountValue >= MIN_DEPOSIT && amountValue <= MAX_DEPOSIT;

  const hasValidDefaultEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(defaultEmail.trim());
  const trimmedEmail = (email || defaultEmail).trim();
  const hasValidCurrentEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);
  const cleanPhone = defaultPhone.replace(/\D/g, '');
  const initKey =
    meetsMinimum && hasValidCurrentEmail
      ? `${amountValue.toFixed(2)}|${trimmedEmail}|${cleanPhone.length === 10 ? cleanPhone : ''}`
      : '';
  const preInitReady = Boolean(
    paystackInit &&
      initKey &&
      paystackInitKey === initKey &&
      isSafePaystackUrl(paystackInit.authorizationUrl)
  );
  const isPaystackTest = paystackConfigured && paystackMode === 'test';
  const isPaystackLive = paystackConfigured && paystackMode === 'live';

  // Pre-initialize Paystack checkout once a valid deposit amount and email are entered
  // so tapping Pay opens the Paystack gateway directly in a single click.
  useEffect(() => {
    if (depositsFrozen || step !== 'amount' || !initKey || waitingForPaystack || doneInfo) {
      return;
    }
    if (paystackInit && paystackInitKey === initKey) return;
    if (failedInitKeyRef.current === initKey) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setInitializing(true);
      try {
        const res = await initializePaystackPayment({
          amount: amountValue,
          email: trimmedEmail,
          channel: 'mobile_money',
          includeFee: true,
          ...(cleanPhone.length === 10 ? { phone: cleanPhone } : {}),
        });
        if (cancelled) return;

        if (!res.ok || !res.payload.data || !isSafePaystackUrl(res.payload.data.authorizationUrl)) {
          failedInitKeyRef.current = initKey;
          if (res.payload.code === 'MISSING_PAYSTACK_KEY' && res.payload.message) {
            setError(res.payload.message);
          }
          return;
        }

        setPaystackInit(res.payload.data);
        setPaystackInitKey(initKey);
      } catch {
        if (!cancelled) {
          failedInitKeyRef.current = initKey;
        }
      } finally {
        if (!cancelled) {
          setInitializing(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    depositsFrozen,
    step,
    initKey,
    waitingForPaystack,
    doneInfo,
    paystackInit,
    paystackInitKey,
    amountValue,
    trimmedEmail,
    cleanPhone,
  ]);

  const networkAvailabilityCards = [
    {
      key: 'MTN' as const,
      name: 'MTN',
      logo: <MtnLogo compact />,
      status: serviceAvailability?.networks.MTN.status,
    },
    {
      key: 'Telecel' as const,
      name: 'Telecel',
      logo: <TelecelLogo compact />,
      status: serviceAvailability?.networks.Telecel.status,
    },
    {
      key: 'ATigo' as const,
      name: 'AirtelTigo',
      logo: <AtigoLogo compact />,
      status: serviceAvailability?.networks.ATigo.status,
    },
  ];

  const handlePayNow = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (depositsFrozen) {
      setError('Deposits are temporarily frozen by the admin. Please try again later.');
      return;
    }

    if (!hasValidNumber || amountValue < MIN_DEPOSIT) {
      setError(`Minimum deposit via Paystack is GH₵ ${MIN_DEPOSIT.toFixed(2)}.`);
      return;
    }

    if (amountValue > MAX_DEPOSIT) {
      setError(`Maximum single deposit is GH₵ ${MAX_DEPOSIT.toLocaleString()}.00.`);
      return;
    }

    if (!hasValidCurrentEmail) {
      setError('Enter a valid email address for your Paystack receipt.');
      return;
    }

    if (preInitReady && paystackInit) {
      if (!inIframe) {
        window.location.assign(paystackInit.authorizationUrl);
        return;
      }
      setWaitingForPaystack(true);
      return;
    }

    failedInitKeyRef.current = '';
    setSubmitting(true);
    try {
      const res = await initializePaystackPayment({
        amount: amountValue,
        email: trimmedEmail,
        channel: 'mobile_money',
        includeFee: true,
        ...(cleanPhone.length === 10 ? { phone: cleanPhone } : {}),
      });

      if (!res.ok || !res.payload.data) {
        setError(res.payload.message || 'Could not start Paystack checkout. Please try again.');
        return;
      }

      const checkoutUrl = res.payload.data.authorizationUrl;
      if (!isSafePaystackUrl(checkoutUrl)) {
        setError('Received an invalid checkout URL from Paystack.');
        return;
      }

      setPaystackInit(res.payload.data);
      setPaystackInitKey(initKey);

      // Navigate straight to Paystack when outside an iframe; otherwise show handoff card
      if (!inIframe) {
        window.location.assign(checkoutUrl);
        return;
      }
      setWaitingForPaystack(true);
    } catch {
      setError('Network error while connecting to Paystack. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Automatically check Paystack payment status while awaiting checkout completion
  useEffect(() => {
    if (!waitingForPaystack || !paystackInit || doneInfo) return;

    let cancelled = false;
    let inFlight = false;
    const reference = paystackInit.reference;

    const pollPayment = async () => {
      if (cancelled || inFlight || document.hidden) return;
      inFlight = true;
      try {
        const res = await verifyPaystackPayment(reference);
        if (cancelled || !res.ok || !res.payload.data) return;
        const d = res.payload.data;
        if (d.paid && d.currency === 'GHS') {
          const methodLabel = `Paystack (${d.channel === 'card' ? 'Card' : 'MoMo'})`;
          onConfirmDeposit({
            amount: d.amount,
            method: methodLabel,
            phone: d.customerEmail || trimmedEmail || 'Paystack Checkout',
            reference: d.reference,
          });
          if (onDepositCelebration) {
            onDepositCelebration({
              amount: d.amount,
              method: methodLabel,
              reference: d.reference,
            });
          } else {
            setDoneInfo({
              amount: d.amount,
              method: methodLabel,
              reference: d.reference,
              simulated: false,
            });
          }
        }
      } catch {
        // Keep polling on transient network hiccups
      } finally {
        inFlight = false;
      }
    };

    const interval = setInterval(pollPayment, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [waitingForPaystack, paystackInit, doneInfo, trimmedEmail, onConfirmDeposit, onDepositCelebration]);

  const handleCopyReference = async () => {
    if (!paystackInit?.reference) return;
    try {
      await navigator.clipboard.writeText(paystackInit.reference);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  return (
    <div className="max-w-[520px] mx-auto space-y-4">
      {/* Top Sub-Header Bar matching screenshots */}
      <div className="flex items-center justify-between py-1 border-b border-white/[0.06] pb-3">
        <button
          type="button"
          onClick={() => {
            if (waitingForPaystack && !doneInfo) {
              setWaitingForPaystack(false);
              setError('');
              return;
            }
            if (step === 'amount' && !doneInfo) {
              setStep('method');
              setPaystackInit(null);
              setPaystackInitKey('');
              setInitializing(false);
              failedInitKeyRef.current = '';
              setError('');
              return;
            }
            onBack();
          }}
          className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{step === 'amount' && !doneInfo ? 'Change' : 'Back'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenHelp}
          className="text-[13.5px] font-bold hover:underline cursor-pointer"
          style={{ color: 'var(--dm-accent-solid)' }}
        >
          How to?
        </button>
      </div>

      {/* Frozen deposits banner & guard */}
      {depositsFrozen && !doneInfo ? (
        <section className="rounded-[22px] bg-[#141d2e] border border-amber-500/35 p-6 sm:p-8 text-center space-y-4 shadow-xl shadow-black/25">
          <div className="w-16 h-16 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-extrabold text-white">Deposits Temporarily Frozen</h2>
            <p className="text-sm text-slate-300 max-w-[360px] mx-auto leading-relaxed">
              Wallet deposits are currently paused by the administrator. Please check back shortly
              or contact customer support if you need help.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={onOpenChat}
              className="py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-white text-sm font-bold cursor-pointer"
            >
              Contact Support
            </button>
            <button
              type="button"
              onClick={onBack}
              className="py-3 rounded-xl text-sm font-extrabold hover:brightness-105 cursor-pointer"
              style={{
                backgroundColor: 'var(--dm-accent-solid)',
                color: 'var(--dm-accent-ink)',
              }}
            >
              Dashboard
            </button>
          </div>
        </section>
      ) : doneInfo ? (
        <section className="rounded-[22px] bg-[#141d2e] border border-white/[0.08] p-6 sm:p-8 text-center shadow-xl shadow-black/25">
          <div className="w-16 h-16 rounded-full bg-[#00c853]/15 text-[#00c853] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h2 className="text-xl font-extrabold text-white mt-4">Wallet Credited!</h2>
          <p className="text-sm text-slate-300 mt-2">
            <span className="font-bold text-[#34d399] tabular-nums">
              GH₵ {doneInfo.amount.toFixed(2)}
            </span>{' '}
            has been added via {doneInfo.method}.
          </p>
          {doneInfo.reference && (
            <p className="text-xs font-mono text-slate-400 mt-2">Ref: {doneInfo.reference}</p>
          )}
          <p className="text-xs text-slate-400 mt-1.5">
            {doneInfo.simulated
              ? 'Preview mode: simulated instant credit stored in your browser.'
              : 'Verified automatically with Paystack.'}
          </p>
          <div className="mt-6 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onViewHistory}
              className="py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-white text-sm font-bold cursor-pointer"
            >
              History
            </button>
            <button
              type="button"
              onClick={onBack}
              className="py-3 rounded-xl text-sm font-extrabold hover:brightness-105 cursor-pointer"
              style={{
                backgroundColor: 'var(--dm-accent-solid)',
                color: 'var(--dm-accent-ink)',
              }}
            >
              Dashboard
            </button>
          </div>
        </section>
      ) : waitingForPaystack && paystackInit ? (
        /* Paystack Checkout Handoff View */
        <section className="rounded-[22px] bg-[#141d2e] border border-white/[0.08] p-5 sm:p-6 space-y-5 shadow-xl shadow-black/25">
          <div className="flex items-center gap-3.5">
            <PaystackMark />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-extrabold text-white">Paystack Checkout</h2>
                {isPaystackTest && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold uppercase">
                    <ShieldCheck className="w-3 h-3" />
                    Test
                  </span>
                )}
                {isPaystackLive && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold uppercase">
                    <ShieldCheck className="w-3 h-3" />
                    Live
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Complete payment securely on Paystack (Card or Mobile Money)
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">Wallet Deposit</span>
              <span className="font-bold text-white tabular-nums">
                GH₵ {(paystackInit.depositAmount ?? amountValue).toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">Fee (3%)</span>
              <span className="font-semibold text-slate-200 tabular-nums">
                GH₵ {(paystackInit.feeAmount ?? feeAmount).toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-white/[0.08]">
              <span className="font-bold text-white">Total to Pay</span>
              <span className="text-lg font-extrabold text-[#34d399] tabular-nums">
                GH₵ {paystackInit.amount.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-white/[0.06]">
              <span className="text-xs text-slate-400">Reference</span>
              <button
                type="button"
                onClick={() => void handleCopyReference()}
                className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-200 hover:text-white cursor-pointer"
              >
                <span>{paystackInit.reference}</span>
                {copiedRef ? (
                  <Check className="w-3.5 h-3.5 text-[#34d399]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
            </div>
          </div>

          {isSafePaystackUrl(paystackInit.authorizationUrl) && (
            <a
              href={paystackInit.authorizationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 rounded-2xl text-[15px] font-extrabold flex items-center justify-center gap-2 transition-all hover:brightness-105 active:scale-[0.98]"
              style={{
                backgroundColor: 'var(--dm-accent-solid)',
                color: 'var(--dm-accent-ink)',
              }}
            >
              Open Paystack Checkout · GH₵ {paystackInit.amount.toFixed(2)}
              <ExternalLink className="w-4 h-4" />
            </a>
          )}

          <div className="flex items-center justify-center gap-2 text-xs text-slate-300">
            <Loader2
              className="w-3.5 h-3.5 animate-spin"
              style={{ color: 'var(--dm-accent-solid)' }}
            />
            <span>Waiting for Paystack payment confirmation...</span>
          </div>
        </section>
      ) : step === 'method' ? (
        /* Step 1: Choose Payment Method — Paystack ONLY (MoMo Cash Out removed) */
        <div className="pt-3 space-y-6">
          {/* Clean Wallet Top-Up Emblem */}
          <div className="flex flex-col items-center text-center">
            <div className="relative w-24 h-24 rounded-3xl bg-[#141d2e] border border-white/[0.08] flex items-center justify-center shadow-xl shadow-black/25 mb-5">
              <div
                className="w-12 h-16 rounded-xl border-2 flex flex-col items-center justify-between py-2 px-1.5 bg-[#0c1526]"
                style={{ borderColor: 'var(--dm-accent-solid)' }}
              >
                <span className="w-4 h-0.5 rounded-full bg-white/30" />
                <Wallet
                  className="w-5 h-5"
                  style={{ color: 'var(--dm-accent-solid)' }}
                  strokeWidth={2.2}
                />
                <span className="w-5 h-1 rounded-full bg-[#34d399]" />
              </div>
              <span className="absolute -right-2 -top-2 w-8 h-8 rounded-xl bg-[#00c853] text-white flex items-center justify-center shadow-md">
                <CreditCard className="w-4 h-4" />
              </span>
              <span className="absolute -left-2 -bottom-2 w-8 h-8 rounded-xl bg-sky-500 text-white flex items-center justify-center shadow-md">
                <Smartphone className="w-4 h-4" />
              </span>
            </div>

            <h1 className="text-[24px] sm:text-[26px] font-extrabold text-white tracking-tight">
              How would you like to deposit?
            </h1>
            <p className="text-[14px] text-slate-400 mt-1">
              Choose a method to add funds to your wallet
            </p>
            <p className="mt-2 text-xs text-slate-400 tabular-nums">
              Current balance:{' '}
              <span className="font-bold text-white">GH₵ {balance.toFixed(2)}</span>
            </p>
          </div>

          {/* Paystack Option Card ONLY */}
          <button
            type="button"
            onClick={() => setStep('amount')}
            className="w-full rounded-[20px] bg-[#141d2e] hover:bg-[#19253b] border border-white/[0.1] hover:border-white/25 px-5 py-4 flex items-center justify-between gap-4 text-left transition-all active:scale-[0.99] shadow-xl shadow-black/20 cursor-pointer"
          >
            <div className="flex items-center gap-4 min-w-0">
              <PaystackMark />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[16.5px] font-extrabold text-white">Paystack</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.1] text-[11px] font-bold text-slate-300">
                    3% fee
                  </span>
                  {isPaystackTest && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px] font-bold uppercase">
                      Test
                    </span>
                  )}
                </div>
                <p className="text-[13.5px] text-slate-400 mt-0.5">
                  Pay with card or mobile money
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </button>

          {/* Bottom History / Dashboard row matching screenshot */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={onViewHistory}
              className="py-3 rounded-2xl bg-[#141d2e] hover:bg-white/[0.08] border border-white/[0.08] text-[14px] font-bold text-slate-200 transition-colors cursor-pointer"
            >
              History
            </button>
            <button
              type="button"
              onClick={onBack}
              className="py-3 rounded-2xl bg-[#141d2e] hover:bg-white/[0.08] border border-white/[0.08] text-[14px] font-bold text-slate-200 transition-colors cursor-pointer"
            >
              Dashboard
            </button>
          </div>

          <p className="text-center text-xs text-slate-400 pt-1">
            Need help? Use{' '}
            <button
              type="button"
              onClick={onOpenChat}
              className="text-slate-200 font-semibold hover:underline cursor-pointer"
            >
              live chat
            </button>{' '}
            or{' '}
            <button
              type="button"
              onClick={onOpenWhatsApp}
              className="text-[#34d399] font-semibold hover:underline cursor-pointer"
            >
              WhatsApp us
            </button>
          </p>
        </div>
      ) : (
        /* Step 2: Enter Amount & Pay Now (matches screenshots 2 & 3) */
        <form
          onSubmit={handlePayNow}
          className="rounded-[22px] bg-[#141d2e] border border-white/[0.08] p-5 sm:p-6 space-y-5 shadow-xl shadow-black/25"
        >
          {/* Amount Input & Preset Chips */}
          <div>
            <label
              htmlFor="deposit-amount-input"
              className="block text-[14.5px] font-bold text-slate-200 mb-2"
            >
              Amount (GH₵)
            </label>
            <input
              id="deposit-amount-input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min={MIN_DEPOSIT}
              max={MAX_DEPOSIT}
              placeholder={`Min GH₵${MIN_DEPOSIT}`}
              value={amountStr}
              onChange={(e) => {
                setAmountStr(e.target.value);
                setPaystackInit(null);
                setPaystackInitKey('');
                setInitializing(false);
                failedInitKeyRef.current = '';
                if (error) setError('');
              }}
              className="w-full px-4 py-3.5 rounded-2xl bg-[#0c1526] border border-white/15 text-[18px] font-bold font-mono text-white placeholder:text-slate-500 placeholder:font-sans placeholder:font-medium focus:border-white/40 focus:outline-none tabular-nums"
            />

            <div className="mt-3 flex flex-wrap gap-2">
              {DEPOSIT_CHIPS.map((preset) => {
                const active = hasValidNumber && parsedAmount === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setAmountStr(String(preset));
                      if (String(preset) !== amountStr) {
                        setPaystackInit(null);
                        setPaystackInitKey('');
                        setInitializing(false);
                        failedInitKeyRef.current = '';
                      }
                      if (error) setError('');
                    }}
                    className={`px-4 py-1.5 rounded-full text-[13px] font-bold tabular-nums border transition-all cursor-pointer ${
                      active
                        ? 'bg-white text-[#0c1424] border-white shadow-sm'
                        : 'bg-[#0c1526] text-slate-200 border-white/[0.12] hover:border-white/30'
                    }`}
                  >
                    ₵{preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Only show email input if account has no valid default email */}
          {!hasValidDefaultEmail && (
            <div>
              <label
                htmlFor="deposit-email-input"
                className="block text-xs font-bold text-slate-300 mb-1.5"
              >
                Email Address (for Paystack receipt)
              </label>
              <input
                id="deposit-email-input"
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setPaystackInit(null);
                  setPaystackInitKey('');
                  setInitializing(false);
                  failedInitKeyRef.current = '';
                  if (error) setError('');
                }}
                className="w-full px-4 py-3 rounded-2xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-white/35 focus:outline-none"
              />
            </div>
          )}

          {/* Available to buy after you top up */}
          <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-4 space-y-3">
            <div className="flex items-center gap-2 text-[13.5px] font-extrabold text-white">
              <span className="w-2.5 h-2.5 rounded-full bg-[#22c55e] shrink-0" aria-hidden="true" />
              <span>Available to buy after you top up</span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {networkAvailabilityCards.map((net) => {
                const isOutOfStock = net.status === 'out_of_stock';
                const isMaintenance = net.status === 'maintenance';
                const cardClass = isOutOfStock
                  ? 'bg-rose-500/[0.06] border-rose-500/25'
                  : isMaintenance
                  ? 'bg-amber-500/[0.06] border-amber-500/25'
                  : 'bg-[#111c30] border-emerald-500/20';
                const textClass = isOutOfStock
                  ? 'text-rose-300'
                  : isMaintenance
                  ? 'text-amber-300'
                  : 'text-[#34d399]';
                const label = isOutOfStock
                  ? 'Out of stock'
                  : isMaintenance
                  ? 'Maintenance'
                  : 'In stock';

                return (
                  <div
                    key={net.key}
                    className={`rounded-2xl border p-3 flex flex-col items-center text-center gap-1.5 ${cardClass}`}
                  >
                    {net.logo}
                    <span className="text-[12.5px] font-extrabold text-white leading-tight">
                      {net.name}
                    </span>
                    <span className={`text-[11px] font-bold leading-tight ${textClass}`}>
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Breakdown card (matches screenshot 1 when amount is entered) */}
          {hasValidNumber && (
            <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] px-4 py-3.5 space-y-2 text-[14px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Amount</span>
                <span className="font-semibold text-slate-200 tabular-nums">
                  GH₵ {amountValue.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Fee (3%)</span>
                <span className="font-semibold text-slate-200 tabular-nums">
                  GH₵ {feeAmount.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                <span className="font-extrabold text-white">Total</span>
                <span className="font-extrabold text-white tabular-nums text-[16px]">
                  GH₵ {totalAmount.toFixed(2)}
                </span>
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          {/* Pay Now Primary Action: direct <a> handoff once Paystack link is ready */}
          {preInitReady && paystackInit ? (
            <a
              href={paystackInit.authorizationUrl}
              target={inIframe ? '_blank' : undefined}
              rel={inIframe ? 'noopener noreferrer' : undefined}
              onClick={() => {
                if (inIframe) {
                  setWaitingForPaystack(true);
                }
              }}
              className="w-full py-3.5 rounded-2xl text-[16px] font-extrabold flex items-center justify-center gap-2 transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer shadow-lg shadow-black/20"
              style={{
                backgroundColor: 'var(--dm-accent-solid)',
                color: 'var(--dm-accent-ink)',
              }}
            >
              {`Pay GH₵ ${totalAmount.toFixed(2)}`}
            </a>
          ) : (
            <button
              type="submit"
              disabled={submitting || initializing || !meetsMinimum}
              className="w-full py-3.5 rounded-2xl text-[16px] font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shadow-lg shadow-black/20"
              style={{
                backgroundColor: 'var(--dm-accent-solid)',
                color: 'var(--dm-accent-ink)',
              }}
            >
              {submitting || initializing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {submitting ? 'Opening Paystack...' : 'Preparing Paystack...'}
                </>
              ) : (
                `Pay GH₵ ${totalAmount.toFixed(2)}`
              )}
            </button>
          )}

          <p className="text-[12.5px] text-center text-slate-400">
            You&apos;ll be taken straight to Paystack · 3% processing fee applies
          </p>
        </form>
      )}
    </div>
  );
}
