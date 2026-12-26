import { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  ArrowUpRight,
  Loader2,
  AlertCircle,
  Check,
  Copy,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  WithdrawalLimits,
  WithdrawalNetwork,
  WithdrawalRecord,
  createIdempotencyKey,
  createWithdrawal,
  fetchWithdrawalStatus,
  getWithdrawalErrorMessage,
  getWithdrawalStatusSurfaceClass,
} from '../lib/datamartApi';

interface WithdrawalModalProps {
  balance: number;
  defaultPhone?: string;
  apiConfigured: boolean;
  withdrawalConfigured: boolean;
  limits: WithdrawalLimits | null;
  onClose: () => void;
  onWithdrawalCreated: (record: WithdrawalRecord, isLocalPreview: boolean) => void;
  onWithdrawalUpdated: (record: WithdrawalRecord) => void;
}

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'refunded']);

const NETWORK_OPTIONS: { id: WithdrawalNetwork; label: string; hint: string }[] = [
  { id: 'MTN', label: 'MTN MoMo', hint: '024 / 054 / 055 / 059' },
  { id: 'TELECEL', label: 'Telecel Cash', hint: '020 / 050' },
  { id: 'AIRTELTIGO', label: 'AirtelTigo Money', hint: '026 / 027 / 056 / 057' },
];

export function WithdrawalModal({
  balance,
  defaultPhone = '',
  apiConfigured,
  withdrawalConfigured,
  limits,
  onClose,
  onWithdrawalCreated,
  onWithdrawalUpdated,
}: WithdrawalModalProps) {
  const [network, setNetwork] = useState<WithdrawalNetwork>('MTN');
  const [phoneNumber, setPhoneNumber] = useState(defaultPhone);
  const [amountInput, setAmountInput] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [clientRef, setClientRef] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [activeRecord, setActiveRecord] = useState<WithdrawalRecord | null>(null);
  const [polling, setPolling] = useState(false);
  const [stuckWarning, setStuckWarning] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const pollTimerRef = useRef<number | null>(null);
  const pollStartRef = useRef<number>(0);

  const feePercent = limits?.feePercent ?? 2;
  const singleTxnLimit = limits?.singleTxnLimit ?? 1000;
  const dailyRemaining = limits?.todayRemaining ?? limits?.dailyLimit ?? 10000;
  const effectiveBalance =
    apiConfigured && limits && Number.isFinite(limits.walletBalance)
      ? limits.walletBalance
      : balance;

  const parsedAmount = useMemo(() => {
    const val = parseFloat(amountInput);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [amountInput]);

  const feeAmount = useMemo(
    () => Number(((parsedAmount * feePercent) / 100).toFixed(2)),
    [parsedAmount, feePercent]
  );

  const totalCharged = useMemo(
    () => Number((parsedAmount + feeAmount).toFixed(2)),
    [parsedAmount, feeAmount]
  );

  const clearPollTimer = () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearPollTimer();
  }, []);

  const pollStatus = async (reference: string, isInitial = false) => {
    if (!apiConfigured) return;
    setPolling(true);
    try {
      const res = await fetchWithdrawalStatus(reference);
      if (res.ok && res.payload.data) {
        const updated = res.payload.data;
        setActiveRecord(updated);
        onWithdrawalUpdated(updated);

        const statusLower = String(updated.status).toLowerCase();
        if (TERMINAL_STATUSES.has(statusLower)) {
          clearPollTimer();
          return;
        }
      }
    } catch {
      // Keep polling on transient read errors
    } finally {
      setPolling(false);
    }

    const elapsedMs = Date.now() - pollStartRef.current;
    if (elapsedMs >= 15 * 60 * 1000) {
      setStuckWarning(true);
      clearPollTimer();
      return;
    }

    // Cadence: immediately after creation, every 7s for first 2 min, then every 30s up to 15 min
    const nextDelay = isInitial ? 7000 : elapsedMs < 2 * 60 * 1000 ? 7000 : 30000;
    pollTimerRef.current = window.setTimeout(() => {
      pollStatus(reference, false);
    }, nextDelay);
  };

  const resetIdempotency = () => {
    if (!submitting && !activeRecord) {
      setIdempotencyKey(createIdempotencyKey());
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const digits = phoneNumber.replace(/\D/g, '');
    const normalizedPhone =
      digits.startsWith('233') && digits.length === 12
        ? `0${digits.slice(3)}`
        : digits.length === 9
        ? `0${digits}`
        : digits;

    if (!/^0\d{9}$/.test(normalizedPhone)) {
      setError('Enter a valid 10-digit Ghanaian Mobile Money number (e.g. 0541234567).');
      return;
    }

    if (parsedAmount < 10) {
      setError('Minimum single withdrawal amount is GHS 10.00.');
      return;
    }

    if (parsedAmount > singleTxnLimit) {
      setError(`Amount exceeds your single withdrawal limit of GHS ${singleTxnLimit.toFixed(2)}.`);
      return;
    }

    if (parsedAmount > dailyRemaining) {
      setError(
        `Amount exceeds your remaining daily withdrawal limit of GHS ${dailyRemaining.toFixed(2)}.`
      );
      return;
    }

    if (totalCharged > effectiveBalance) {
      setError(
        `Insufficient balance. Wallet needs GHS ${totalCharged.toFixed(2)} (GHS ${parsedAmount.toFixed(
          2
        )} + GHS ${feeAmount.toFixed(2)} fee), available GHS ${effectiveBalance.toFixed(2)}.`
      );
      return;
    }

    const trimmedClientRef = clientRef.trim();
    if (trimmedClientRef && !/^[A-Za-z0-9._:-]+$/.test(trimmedClientRef)) {
      setError('Client reference can only use letters, numbers, hyphens, underscores, dots, or colons.');
      return;
    }

    setSubmitting(true);
    try {
      // Live HMAC-signed withdrawal when both DATAMART_API_KEY and DATAMART_SIGNING_SECRET are set
      if (apiConfigured && withdrawalConfigured) {
        const res = await createWithdrawal(
          {
            amount: Number(parsedAmount.toFixed(2)),
            phoneNumber: normalizedPhone,
            network,
            ...(recipientName.trim() ? { recipientName: recipientName.trim() } : {}),
            ...(trimmedClientRef ? { clientRef: trimmedClientRef } : {}),
          },
          idempotencyKey
        );

        if (!res.ok || !res.payload.data) {
          setError(getWithdrawalErrorMessage(res.payload.code, res.payload.message));
          return;
        }

        const record = res.payload.data;
        setActiveRecord(record);
        onWithdrawalCreated(record, false);

        if (!TERMINAL_STATUSES.has(String(record.status).toLowerCase())) {
          pollStartRef.current = Date.now();
          pollTimerRef.current = window.setTimeout(() => {
            pollStatus(record.reference, true);
          }, 1500);
        }
        return;
      }

      // If API key is configured but signing secret is missing, block instead of faking a live payout
      if (apiConfigured && !withdrawalConfigured) {
        setError(
          'Add DATAMART_SIGNING_SECRET in AI Studio Secrets to enable HMAC-signed MoMo withdrawals.'
        );
        return;
      }

      // Local preview fallback when DATAMART_API_KEY is not configured yet
      const now = new Date().toISOString();
      const previewRef = `RSW-PREVIEW-${Date.now().toString().slice(-6)}`;
      const previewRecord: WithdrawalRecord = {
        reference: previewRef,
        clientRef: trimmedClientRef || null,
        status: 'completed',
        amount: Number(parsedAmount.toFixed(2)),
        fee: feeAmount,
        feePercent,
        totalCharged,
        recipient: {
          phone: normalizedPhone,
          network,
          name: recipientName.trim() || null,
        },
        provider: 'preview',
        balanceBefore: balance,
        balanceAfter: Number(Math.max(0, balance - totalCharged).toFixed(2)),
        createdAt: now,
        updatedAt: now,
      };
      setActiveRecord(previewRecord);
      onWithdrawalCreated(previewRecord, true);
    } catch {
      setError(
        'Network error while sending withdrawal. Retry safely — your idempotency key is preserved so you will not be double-charged.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRef = () => {
    if (!activeRecord?.reference) return;
    navigator.clipboard?.writeText(activeRecord.reference);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1500);
  };

  const handleStartAnother = () => {
    clearPollTimer();
    setActiveRecord(null);
    setAmountInput('');
    setClientRef('');
    setRecipientName('');
    setError('');
    setStuckWarning(false);
    setIdempotencyKey(createIdempotencyKey());
  };

  const isActiveTerminal =
    activeRecord !== null && TERMINAL_STATUSES.has(String(activeRecord.status).toLowerCase());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-[20px] bg-[#141d2e] border border-white/10 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#ffc107]/15 border border-[#ffc107]/30 text-[#ffc107] flex items-center justify-center">
              <ArrowUpRight className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">MoMo Withdrawal</h3>
              <p className="text-[11px] text-slate-400">
                Direct wallet payout · Signed with HMAC-SHA256
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close withdrawal modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Limits Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] rounded-xl bg-[#0c1526] border border-white/[0.07] p-3">
            <div>
              <span className="text-slate-400 block">Balance</span>
              <span className="font-bold text-[#ffc107] tabular-nums">
                GHS {effectiveBalance.toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Fee</span>
              <span className="font-bold text-white tabular-nums">{feePercent}%</span>
            </div>
            <div>
              <span className="text-slate-400 block">Single Max</span>
              <span className="font-bold text-white tabular-nums">
                GHS {singleTxnLimit.toFixed(0)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Daily Left</span>
              <span className="font-bold text-[#00e676] tabular-nums">
                GHS {dailyRemaining.toFixed(0)}
              </span>
            </div>
          </div>

          {apiConfigured && !withdrawalConfigured && !activeRecord && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-amber-300">Signing secret required</div>
                <p className="text-amber-100/90 leading-relaxed">
                  Add <span className="font-mono font-semibold">DATAMART_SIGNING_SECRET</span> in
                  AI Studio Secrets and restart to enable live MoMo withdrawals. Requests stay
                  blocked until it is set to avoid auto-disabling your key.
                </p>
              </div>
            </div>
          )}

          {!apiConfigured && !activeRecord && (
            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-3 text-xs text-sky-200 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span>
                Preview mode active. Add <span className="font-mono">DATAMART_API_KEY</span> and{' '}
                <span className="font-mono">DATAMART_SIGNING_SECRET</span> in AI Studio Secrets for
                real payouts.
              </span>
            </div>
          )}

          {activeRecord ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs sm:text-sm font-bold text-white truncate">
                      {activeRecord.reference}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyRef}
                      className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0"
                      title="Copy reference"
                    >
                      {copiedRef ? (
                        <Check className="w-3.5 h-3.5 text-[#00e676]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold capitalize shrink-0 ${getWithdrawalStatusSurfaceClass(
                      activeRecord.status
                    )}`}
                  >
                    {activeRecord.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-white/[0.06]">
                  <div>
                    <span className="text-slate-400 block">Recipient</span>
                    <span className="font-mono font-semibold text-white">
                      {activeRecord.recipient.phone}
                    </span>
                    <span className="text-[11px] text-slate-400 block">
                      {activeRecord.recipient.network}
                      {activeRecord.recipient.name ? ` · ${activeRecord.recipient.name}` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Recipient Receives</span>
                    <span className="font-bold text-[#00e676] tabular-nums">
                      GHS {Number(activeRecord.amount).toFixed(2)}
                    </span>
                    <span className="text-[11px] text-slate-400 block tabular-nums">
                      Fee: GHS {Number(activeRecord.fee).toFixed(2)} · Charged: GHS{' '}
                      {Number(activeRecord.totalCharged).toFixed(2)}
                    </span>
                  </div>
                </div>

                {activeRecord.failureReason && (
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-2.5 text-xs text-rose-200">
                    {activeRecord.failureReason}
                  </div>
                )}

                {!isActiveTerminal && apiConfigured && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px] text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className={`w-3.5 h-3.5 ${polling ? 'animate-spin' : ''}`} />
                      Auto-checking status...
                    </span>
                    <button
                      type="button"
                      disabled={polling}
                      onClick={() => pollStatus(activeRecord.reference, false)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] font-bold text-white cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${polling ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>
                )}
              </div>

              {(!isActiveTerminal || stuckWarning) && apiConfigured && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3 text-xs text-rose-200 leading-relaxed">
                  <span className="font-bold text-rose-300">Stuck in processing?</span> If this
                  payout remains processing for more than 15 minutes, <strong>do not retry</strong>{' '}
                  with a new payout — contact DataMart support with reference{' '}
                  <span className="font-mono font-semibold text-white">
                    {activeRecord.reference}
                  </span>
                  .
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleStartAnother}
                  className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-slate-200 cursor-pointer"
                >
                  New Withdrawal
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold hover:brightness-105 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Mobile Money Network
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {NETWORK_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setNetwork(opt.id);
                        setError('');
                        resetIdempotency();
                      }}
                      className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        network === opt.id
                          ? 'bg-[#ffc107]/15 border-[#ffc107] text-white'
                          : 'bg-[#0c1526] border-white/[0.08] text-slate-300 hover:border-white/20'
                      }`}
                    >
                      <div className="text-xs font-bold leading-tight">{opt.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">{opt.hint}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    MoMo Phone Number
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={phoneNumber}
                    onChange={(e) => {
                      setPhoneNumber(e.target.value);
                      setError('');
                      resetIdempotency();
                    }}
                    placeholder="0541234567"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Amount (GHS · min 10)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="10"
                    max={singleTxnLimit}
                    value={amountInput}
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      setError('');
                      resetIdempotency();
                    }}
                    placeholder="50.00"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-bold text-white tabular-nums placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Recipient Name (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={recipientName}
                    onChange={(e) => {
                      setRecipientName(e.target.value);
                      resetIdempotency();
                    }}
                    placeholder="e.g. Kwame Mensah"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Client Ref (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={clientRef}
                    onChange={(e) => {
                      setClientRef(e.target.value);
                      resetIdempotency();
                    }}
                    placeholder="e.g. payout-001"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm font-mono text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                  />
                </div>
              </div>

              {parsedAmount > 0 && (
                <div className="rounded-xl bg-[#0c1526] border border-white/[0.07] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums">
                  <span className="text-slate-300">
                    Recipient gets{' '}
                    <strong className="text-[#00e676]">GHS {parsedAmount.toFixed(2)}</strong>
                  </span>
                  <span className="text-slate-400">
                    Fee ({feePercent}%): GHS {feeAmount.toFixed(2)} · Total debited:{' '}
                    <strong className="text-[#ffc107]">GHS {totalCharged.toFixed(2)}</strong>
                  </span>
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3 text-xs text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[10px] font-mono text-slate-500 truncate max-w-[180px]" title={idempotencyKey}>
                  Key: {idempotencyKey.slice(0, 12)}…
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-bold text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || (apiConfigured && !withdrawalConfigured)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold hover:brightness-105 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                    {submitting ? 'Sending...' : 'Send Payout'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
