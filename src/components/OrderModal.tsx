import { useState, useMemo } from 'react';
import { X, AlertCircle, CheckCircle2, Wallet, Phone, Loader2, Copy, Check, Lock } from 'lucide-react';
import { BundlePlan, NetworkId } from '../types';
import { BUNDLE_PLANS, NETWORK_META } from '../data/catalog';
import {
  createIdempotencyKey,
  CheckerProduct,
  CheckerCard,
  validateCheckerReference,
} from '../lib/datamartApi';
import { MtnLogo, AtigoLogo, TelecelLogo, CheckersLogo } from './BrandLogos';

interface OrderModalProps {
  network: NetworkId;
  balance: number;
  plans?: BundlePlan[];
  checkerProducts?: CheckerProduct[];
  defaultPhone?: string;
  apiConfigured?: boolean;
  depositsFrozen?: boolean;
  onClose: () => void;
  onOpenDeposit: () => void;
  onSubmitOrder: (payload: {
    network: NetworkId;
    plan: BundlePlan;
    recipient: string;
    quantity: number;
    idempotencyKey?: string;
    skipSms?: boolean;
    customRef?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    orderReference?: string;
    chargedAmount?: number;
    cards?: CheckerCard[];
  }>;
}

export function OrderModal({
  network,
  balance,
  plans: allPlans = BUNDLE_PLANS,
  checkerProducts = [],
  defaultPhone = '',
  apiConfigured = false,
  depositsFrozen = false,
  onClose,
  onOpenDeposit,
  onSubmitOrder,
}: OrderModalProps) {
  const meta = NETWORK_META[network];
  const plans = useMemo(
    () => allPlans.filter((p) => p.network === network),
    [allPlans, network]
  );

  const [selectedPlanId, setSelectedPlanId] = useState(
    () => (plans.find((p) => p.inStock !== false) ?? plans[0])?.id ?? ''
  );
  const [recipient, setRecipient] = useState(network === 'Checkers' ? defaultPhone : '');
  const [quantity, setQuantity] = useState(1);
  const [skipSms, setSkipSms] = useState(false);
  const [customRef, setCustomRef] = useState('');
  const [refCheckMsg, setRefCheckMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checkingRef, setCheckingRef] = useState(false);
  const [copiedCardIdx, setCopiedCardIdx] = useState<number | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<{
    ref?: string;
    amount?: number;
    cards?: CheckerCard[];
  } | null>(null);

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];
  const getCheckerProductForPlan = (plan?: BundlePlan) =>
    network === 'Checkers' && plan
      ? checkerProducts.find((p) =>
          plan.label.toUpperCase().includes(String(p.name).toUpperCase())
        )
      : undefined;
  const selectedCheckerProd = getCheckerProductForPlan(selectedPlan);
  const isOutOfStock = Boolean(
    !selectedPlan ||
      selectedPlan.inStock === false ||
      (network === 'Checkers' &&
        (apiConfigured
          ? !selectedCheckerProd ||
            selectedCheckerProd.inStock !== true ||
            selectedCheckerProd.stockCount < quantity
          : selectedCheckerProd &&
            (!selectedCheckerProd.inStock || selectedCheckerProd.stockCount < quantity)))
  );
  const totalCost = selectedPlan ? selectedPlan.price * (network === 'Checkers' ? quantity : 1) : 0;
  const insufficientBalance = !apiConfigured && totalCost > balance;

  const renderLogo = () => {
    switch (network) {
      case 'MTN':
        return <MtnLogo />;
      case 'ATigo':
        return <AtigoLogo />;
      case 'Telecel':
        return <TelecelLogo />;
      case 'Checkers':
        return <CheckersLogo />;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const digits = recipient.replace(/\D/g, '');
    if (network === 'Checkers') {
      if (digits.length !== 10) {
        setError('Enter a valid 10-digit phone number to receive your checker PIN.');
        return;
      }
    } else {
      if (digits.length !== 10) {
        setError('Enter a valid 10-digit Ghanaian phone number (e.g. 0241234567).');
        return;
      }
      const prefix = digits.slice(0, 3);
      if (!meta.prefixes.includes(prefix)) {
        setError(
          `That prefix (${prefix}) does not match ${meta.name}. Valid prefixes: ${meta.prefixes.join(', ')}.`
        );
        return;
      }
    }

    if (isOutOfStock) {
      setError(
        network === 'Checkers'
          ? 'This checker product is currently out of stock or has insufficient quantity available.'
          : 'This bundle is currently out of stock.'
      );
      return;
    }

    if (insufficientBalance) {
      setError('Insufficient wallet balance. Deposit funds to complete this order.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmitOrder({
        network,
        plan: selectedPlan,
        recipient: digits,
        quantity: network === 'Checkers' ? quantity : 1,
        idempotencyKey,
        ...(network === 'Checkers' ? { skipSms, customRef: customRef.trim() || undefined } : {}),
      });
      if (!res.ok) {
        setError(res.error || 'Purchase failed. Please retry safely.');
        return;
      }
      setSubmitted({
        ref: res.orderReference,
        amount: res.chargedAmount ?? totalCost,
        cards: res.cards,
      });
    } catch {
      setError('Network error while submitting order. Please retry safely.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckRef = async () => {
    if (!customRef.trim() || checkingRef) return;
    setCheckingRef(true);
    setRefCheckMsg(null);
    const res = await validateCheckerReference(customRef);
    setCheckingRef(false);
    if (!res.ok) {
      setRefCheckMsg({ ok: false, text: res.message || 'Could not validate reference.' });
      return;
    }
    setRefCheckMsg({
      ok: Boolean(res.available),
      text: res.available ? 'Reference is available.' : 'Reference is already used — pick another.',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />

      <div className="relative w-full max-w-[540px] max-h-[90vh] overflow-y-auto rounded-[22px] bg-[#131d2f] border border-white/10 shadow-2xl">
        <div className="dm-rainbow-strip h-[4px] w-full" aria-hidden="true" />

        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="scale-75 origin-left -mr-4">{renderLogo()}</div>
              <div>
                <h3 className="text-lg font-extrabold text-white">{meta.fullName}</h3>
                <p className="text-xs text-slate-400 mt-0.5">{meta.description}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 shrink-0 cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {submitted ? (
            <div className="py-8 text-center">
              <div className="w-16 h-16 rounded-full bg-[#00c853]/15 text-[#00c853] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h4 className="text-xl font-extrabold text-white mt-4">Order Placed!</h4>
              <p className="text-sm text-slate-300 mt-2 max-w-sm mx-auto">
                {network === 'Checkers'
                  ? `${quantity}x ${selectedPlan.label} generated for ${recipient}. View your serial & PIN in Orders.`
                  : `${selectedPlan.label} ${network} bundle queued for ${recipient}.`}
              </p>
              {submitted.ref && (
                <p className="text-xs font-mono font-bold text-[#6ee7b7] mt-1.5">
                  Ref: {submitted.ref}
                </p>
              )}
              {submitted.cards && submitted.cards.length > 0 && (
                <div className="mt-4 text-left space-y-2 max-h-[200px] overflow-y-auto">
                  {submitted.cards.map((card, idx) => {
                    const copyText = `SN: ${card.serialNumber} | PIN: ${card.pin}`;
                    return (
                      <div
                        key={card.reference || idx}
                        className="rounded-xl bg-[#0c1526] border border-[#00c853]/30 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="font-mono min-w-0">
                          <div className="text-white font-bold truncate">SN: {card.serialNumber}</div>
                          <div className="text-[#00e676] font-bold">PIN: {card.pin}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(copyText);
                            setCopiedCardIdx(idx);
                            setTimeout(() => setCopiedCardIdx(null), 1500);
                          }}
                          className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 cursor-pointer shrink-0"
                          aria-label="Copy serial and PIN"
                        >
                          {copiedCardIdx === idx ? (
                            <Check className="w-3.5 h-3.5 text-[#00e676]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="text-sm font-bold text-[#ffc107] tabular-nums mt-3">
                GHS {(submitted.amount ?? totalCost).toFixed(2)} deducted from wallet
              </p>
              <div className="mt-6 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(null);
                    setRecipient('');
                    setCustomRef('');
                    setRefCheckMsg(null);
                    setIdempotencyKey(createIdempotencyKey());
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-semibold cursor-pointer"
                >
                  Place Another
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-sm font-bold hover:brightness-105 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              {/* Wallet Balance Strip */}
              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#0c1526] border border-white/[0.07]">
                <div>
                  <span className="text-xs text-slate-400">Available Balance</span>
                  <p className="text-base font-extrabold text-white tabular-nums">
                    GHS {balance.toFixed(2)}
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
                  title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Top up wallet'}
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
                      Top Up
                    </>
                  )}
                </button>
              </div>

              {/* Bundle Selection Grid */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  {network === 'Checkers' ? 'Select Checker Type' : 'Select Bundle Size'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[220px] overflow-y-auto pr-1">
                  {plans.map((plan) => {
                    const active = plan.id === selectedPlanId;
                    const checkerProd = getCheckerProductForPlan(plan);
                    const planOutOfStock = Boolean(
                      plan.inStock === false ||
                        (network === 'Checkers' &&
                          (apiConfigured
                            ? !checkerProd ||
                              checkerProd.inStock !== true ||
                              checkerProd.stockCount <= 0
                            : checkerProd &&
                              (!checkerProd.inStock || checkerProd.stockCount <= 0)))
                    );
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        disabled={planOutOfStock}
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`text-left rounded-xl p-3 border transition-all ${
                          planOutOfStock
                            ? 'bg-[#0d1626]/60 border-rose-500/30 opacity-65 cursor-not-allowed'
                            : active
                            ? 'bg-[#ffc107]/15 border-[#ffc107] ring-1 ring-[#ffc107]/40 cursor-pointer'
                            : 'bg-[#0d1626] border-white/[0.08] hover:border-white/25 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-sm font-extrabold text-white">{plan.label}</span>
                          {planOutOfStock ? (
                            <span className="text-[10px] font-bold text-rose-300">
                              Out of Stock
                            </span>
                          ) : (
                            plan.tag && (
                              <span className="text-[10px] font-semibold text-[#ffc107]">
                                {plan.tag}
                              </span>
                            )
                          )}
                        </div>
                        <p
                          className={`text-sm font-bold tabular-nums mt-1 ${
                            planOutOfStock ? 'text-slate-400' : 'text-[#00e676]'
                          }`}
                        >
                          GHS {plan.price.toFixed(2)}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">{plan.validity}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quantity & Options (Checkers only) */}
              {network === 'Checkers' && (
                <div className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-2">
                      Quantity (1–20 cards)
                    </label>
                    <div className="inline-flex items-center gap-3 bg-[#0c1526] border border-white/[0.08] rounded-xl p-1.5">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="w-8 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] text-white font-bold cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-8 text-center text-sm font-bold tabular-nums text-white">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                        className="w-8 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] text-white font-bold cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {apiConfigured && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                          Custom Reference (optional)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            maxLength={64}
                            value={customRef}
                            onChange={(e) => {
                              setCustomRef(e.target.value);
                              setRefCheckMsg(null);
                            }}
                            placeholder="e.g. chk-001"
                            className="flex-1 px-3.5 py-2 rounded-xl bg-[#0c1526] border border-white/10 text-xs font-mono text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={!customRef.trim() || checkingRef}
                            onClick={handleCheckRef}
                            className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-[#ffc107] disabled:opacity-40 cursor-pointer"
                          >
                            {checkingRef ? '...' : 'Check'}
                          </button>
                        </div>
                        {refCheckMsg && (
                          <p
                            className={`text-[11px] mt-1 ${
                              refCheckMsg.ok ? 'text-[#00e676]' : 'text-rose-300'
                            }`}
                          >
                            {refCheckMsg.text}
                          </p>
                        )}
                      </div>

                      <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={skipSms}
                          onChange={(e) => setSkipSms(e.target.checked)}
                          className="accent-[#ffc107] w-4 h-4 rounded"
                        />
                        <span>Skip SMS (show serial & PIN only here)</span>
                      </label>
                    </>
                  )}
                </div>
              )}

              {/* Recipient Number */}
              <div>
                <label
                  htmlFor="recipient-phone"
                  className="block text-xs font-semibold text-slate-300 mb-2"
                >
                  {network === 'Checkers' ? 'Delivery Phone Number' : `${meta.name} Recipient Number`}
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="recipient-phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder={network === 'ATigo' ? '0271234567' : network === 'Telecel' ? '0201234567' : '0241234567'}
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#0c1526] border border-white/10 text-white text-sm font-mono placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                    required
                  />
                </div>
                {network !== 'Checkers' && (
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Valid prefixes: {meta.prefixes.join(', ')}
                  </p>
                )}
              </div>

              {error && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Order Total & Submit */}
              <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-4">
                <div>
                  <span className="text-xs text-slate-400">Total to Pay</span>
                  <p className="text-xl font-extrabold text-white tabular-nums">
                    GHS {totalCost.toFixed(2)}
                  </p>
                </div>

                {insufficientBalance ? (
                  <button
                    type="button"
                    disabled={depositsFrozen}
                    onClick={() => {
                      if (depositsFrozen) return;
                      onClose();
                      onOpenDeposit();
                    }}
                    title={depositsFrozen ? 'Deposits are temporarily frozen' : 'Deposit first'}
                    className={`inline-flex items-center gap-1.5 px-5 py-3 rounded-xl text-sm font-bold ${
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
                    disabled={submitting || isOutOfStock}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#ffc107] hover:brightness-105 disabled:opacity-60 disabled:cursor-not-allowed text-[#0c1424] text-sm font-extrabold transition-all active:scale-[0.98] cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    {submitting ? 'Processing...' : isOutOfStock ? 'Out of Stock' : 'Confirm Order'}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
