import { useState, useEffect } from 'react';
import {
  X,
  CheckCircle2,
  Smartphone,
  CreditCard,
  ExternalLink,
  Copy,
  Check,
  Loader2,
  ShieldCheck,
  ArrowLeft,
} from 'lucide-react';
import { DEPOSIT_METHODS, DEPOSIT_PRESETS } from '../data/catalog';
import {
  initializePaystackPayment,
  verifyPaystackPayment,
  PaystackInitData,
} from '../lib/datamartApi';

interface DepositModalProps {
  balance: number;
  defaultPhone?: string;
  defaultEmail?: string;
  paystackConfigured?: boolean;
  paystackMode?: 'test' | 'live' | null;
  onClose: () => void;
  onConfirmDeposit: (payload: {
    amount: number;
    method: string;
    phone: string;
    reference?: string;
  }) => void;
}

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function DepositModal({
  balance,
  defaultPhone = '',
  defaultEmail = '',
  paystackConfigured = false,
  paystackMode = null,
  onClose,
  onConfirmDeposit,
}: DepositModalProps) {
  const [methodId, setMethodId] = useState(DEPOSIT_METHODS[0].id);
  const [amountStr, setAmountStr] = useState('50');
  const [phone, setPhone] = useState(defaultPhone);
  const [email, setEmail] = useState(defaultEmail);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [paystackInit, setPaystackInit] = useState<PaystackInitData | null>(null);
  const [doneInfo, setDoneInfo] = useState<{
    amount: number;
    method: string;
    reference?: string;
    simulated: boolean;
  } | null>(null);

  const selectedMethod = DEPOSIT_METHODS.find((m) => m.id === methodId) ?? DEPOSIT_METHODS[0];
  const amount = parseFloat(amountStr);
  const isCard = methodId === 'card';
  const isPaystackTest = paystackConfigured && paystackMode === 'test';
  const isPaystackLive = paystackConfigured && paystackMode === 'live';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusNotice('');

    if (Number.isNaN(amount) || amount < 5) {
      setError('Minimum wallet deposit is GHS 5.00.');
      return;
    }

    if (amount > 10000) {
      setError('Maximum single deposit is GHS 10,000.00.');
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '');
    if (!isCard && cleanPhone.length !== 10) {
      setError('Enter a valid 10-digit Mobile Money number.');
      return;
    }

    if (paystackConfigured) {
      const trimmedEmail = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setError('Enter a valid email address for your Paystack receipt.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await initializePaystackPayment({
          amount,
          email: trimmedEmail,
          channel: isCard ? 'card' : 'mobile_money',
          ...(isCard ? {} : { phone: cleanPhone }),
        });

        if (!res.ok || !res.payload.data) {
          setError(res.payload.message || 'Could not start Paystack checkout. Please try again.');
          return;
        }

        if (!isSafeHttpsUrl(res.payload.data.authorizationUrl)) {
          setError('Received an invalid checkout URL from Paystack.');
          return;
        }

        setPaystackInit(res.payload.data);
      } catch {
        setError('Network error while connecting to Paystack. Please try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    onConfirmDeposit({
      amount,
      method: selectedMethod.label,
      phone: isCard ? 'Card Checkout' : cleanPhone,
    });
    setDoneInfo({
      amount,
      method: selectedMethod.label,
      simulated: true,
    });
  };

  // Automatically check Paystack payment status while checkout is open
  useEffect(() => {
    if (!paystackInit || doneInfo) return;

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
            phone: isCard ? d.customerEmail || email.trim() : phone.replace(/\D/g, ''),
            reference: d.reference,
          });
          setDoneInfo({
            amount: d.amount,
            method: methodLabel,
            reference: d.reference,
            simulated: false,
          });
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
  }, [paystackInit, doneInfo, isCard, email, phone, onConfirmDeposit]);

  const handleCopyReference = async () => {
    if (!paystackInit?.reference) return;
    try {
      await navigator.clipboard.writeText(paystackInit.reference);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Clipboard unavailable in restricted browser contexts
    }
  };

  const handleResetCheckout = () => {
    setPaystackInit(null);
    setError('');
    setStatusNotice('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />

      <div className="relative w-full max-w-[480px] max-h-[92vh] overflow-y-auto rounded-[22px] bg-[#131d2f] border border-white/10 shadow-2xl">
        <div className="h-[4px] bg-[#00c853] w-full" aria-hidden="true" />

        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-extrabold text-white">Deposit to Wallet</h3>
                {isPaystackTest && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold uppercase tracking-wide">
                    <ShieldCheck className="w-3 h-3" />
                    Paystack Test
                  </span>
                )}
                {isPaystackLive && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold uppercase tracking-wide">
                    <ShieldCheck className="w-3 h-3" />
                    Paystack Live
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Current balance:{' '}
                <span className="text-[#ffc107] font-bold tabular-nums">
                  GHS {balance.toFixed(2)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
              aria-label="Close deposit modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {doneInfo !== null ? (
            <div className="py-8 text-center">
              <div className="w-16 h-16 rounded-full bg-[#00c853]/15 text-[#00c853] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h4 className="text-xl font-extrabold text-white mt-4">Wallet Credited!</h4>
              <p className="text-sm text-slate-300 mt-2">
                <span className="font-bold text-[#00e676] tabular-nums">
                  GHS {doneInfo.amount.toFixed(2)}
                </span>{' '}
                has been added via {doneInfo.method}.
              </p>
              {doneInfo.reference && (
                <p className="text-xs font-mono text-slate-400 mt-2">
                  Ref: {doneInfo.reference}
                </p>
              )}
              <p className="text-xs text-slate-400 mt-1.5">
                {doneInfo.simulated
                  ? 'Preview mode: simulated instant credit stored in your browser.'
                  : 'Verified server-side with Paystack and credited once.'}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 px-6 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-sm font-extrabold hover:brightness-105 cursor-pointer"
              >
                Back to Dashboard
              </button>
            </div>
          ) : paystackInit !== null ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl bg-[#0c1526] border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-400">Amount to Pay</span>
                  <span className="text-lg font-extrabold text-[#00e676] tabular-nums">
                    GHS {paystackInit.amount.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-white/[0.06]">
                  <span className="text-xs text-slate-400">Reference</span>
                  <button
                    type="button"
                    onClick={handleCopyReference}
                    className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-200 hover:text-white cursor-pointer"
                    title="Copy payment reference"
                  >
                    <span>{paystackInit.reference}</span>
                    {copiedRef ? (
                      <Check className="w-3.5 h-3.5 text-[#00e676]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-white/[0.06]">
                  <span className="text-xs text-slate-400">Gateway</span>
                  <span className="text-xs font-semibold text-white">
                    Paystack {paystackInit.mode === 'test' ? '(Test Mode)' : '(Live)'}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Open the secure Paystack checkout page in a new tab to complete your{' '}
                {isCard ? 'card' : 'Mobile Money'} payment. Your wallet will update automatically
                once confirmed.
              </p>

              {statusNotice && (
                <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2.5">
                  {statusNotice}
                </p>
              )}

              {error && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2.5">
                  {error}
                </p>
              )}

              <a
                href={paystackInit.authorizationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 rounded-xl bg-[#00c853] hover:bg-[#00b248] text-white text-sm font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
              >
                Open Paystack Checkout
                <ExternalLink className="w-4 h-4" />
              </a>

              <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ffc107]" />
                <span>Waiting for payment confirmation...</span>
              </div>

              <button
                type="button"
                onClick={handleResetCheckout}
                className="w-full py-2 text-xs font-semibold text-slate-400 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Start a different deposit
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              {!paystackConfigured && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
                  To test Paystack payments securely, add your{' '}
                  <span className="font-mono font-bold text-amber-100">sk_test_...</span> key as{' '}
                  <span className="font-mono font-bold text-amber-100">PAYSTACK_SECRET_KEY</span> in
                  AI Studio <strong>Secrets</strong> and restart the preview (swap it for{' '}
                  <span className="font-mono font-bold text-amber-100">sk_live_...</span> when going
                  live).
                </div>
              )}

              {/* Payment Method */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  Payment Method
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {DEPOSIT_METHODS.map((m) => {
                    const active = m.id === methodId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMethodId(m.id)}
                        className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                          active
                            ? 'bg-[#00c853]/15 border-[#00c853] ring-1 ring-[#00c853]/30'
                            : 'bg-[#0c1526] border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {m.id === 'card' ? (
                            <CreditCard className="w-4 h-4 text-[#ffc107]" />
                          ) : (
                            <Smartphone className="w-4 h-4 text-[#00e676]" />
                          )}
                          <span className="text-xs font-bold text-white">{m.label}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {m.fee} · {m.note}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Preset Amounts */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  Select Amount (GHS)
                </label>
                <div className="grid grid-cols-3 gap-2 mb-2.5">
                  {DEPOSIT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountStr(String(preset))}
                      className={`py-2 rounded-xl text-xs font-bold tabular-nums border transition-colors cursor-pointer ${
                        Number(amountStr) === preset
                          ? 'bg-[#ffc107] text-[#0c1424] border-[#ffc107]'
                          : 'bg-[#0c1526] text-slate-200 border-white/[0.08] hover:border-white/25'
                      }`}
                    >
                      GHS {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="5"
                  placeholder="Enter custom amount"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-[#0c1526] border border-white/10 text-white text-sm font-mono tabular-nums focus:border-[#00c853] focus:outline-none"
                />
              </div>

              {/* Email for Paystack receipt */}
              {paystackConfigured && (
                <div>
                  <label
                    htmlFor="paystack-email"
                    className="block text-xs font-semibold text-slate-300 mb-2"
                  >
                    Email Address (Paystack Receipt)
                  </label>
                  <input
                    id="paystack-email"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[#0c1526] border border-white/10 text-white text-sm placeholder:text-slate-500 focus:border-[#00c853] focus:outline-none"
                  />
                </div>
              )}

              {/* MoMo Phone Number */}
              {!isCard && (
                <div>
                  <label
                    htmlFor="momo-number"
                    className="block text-xs font-semibold text-slate-300 mb-2"
                  >
                    {selectedMethod.label} Number
                  </label>
                  <input
                    id="momo-number"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="0241234567"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full px-4 py-3 rounded-xl bg-[#0c1526] border border-white/10 text-white text-sm font-mono placeholder:text-slate-500 focus:border-[#00c853] focus:outline-none"
                  />
                </div>
              )}

              {error && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2.5">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#00c853] hover:bg-[#00b248] disabled:opacity-60 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Initializing Paystack...
                  </>
                ) : paystackConfigured ? (
                  `Continue with Paystack · GHS ${Number.isNaN(amount) ? '0.00' : amount.toFixed(2)}`
                ) : (
                  `Deposit GHS ${Number.isNaN(amount) ? '0.00' : amount.toFixed(2)}`
                )}
              </button>
              <p className="text-[11px] text-center text-slate-400">
                {paystackConfigured
                  ? 'Secure GHS checkout powered by Paystack. Wallet is credited only after server verification.'
                  : 'Simulated wallet top-up until PAYSTACK_SECRET_KEY is added in AI Studio Secrets.'}
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
