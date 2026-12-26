import { useState } from 'react';
import { Search, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { BundlePlan } from '../types';
import { MtnLogo, AtigoLogo, TelecelLogo } from './BrandLogos';
import { verifySingleNumber } from '../lib/datamartApi';

interface InlineBundleDropdownProps {
  network: 'MTN' | 'ATigo' | 'Telecel';
  plan: BundlePlan;
  prefixes: string[];
  defaultPhone?: string;
  apiConfigured?: boolean;
  onProceedToPay: (phone: string) => void;
}

export function InlineBundleDropdown({
  network,
  plan,
  prefixes,
  defaultPhone = '',
  apiConfigured = false,
  onProceedToPay,
}: InlineBundleDropdownProps) {
  const [phone, setPhone] = useState(defaultPhone);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyState, setVerifyState] = useState<{
    kind: 'ok' | 'warn' | 'error';
    text: string;
  } | null>(null);

  const networkLabel = network === 'ATigo' ? 'AirtelTigo' : network;

  const buyButtonClass =
    network === 'MTN'
      ? 'bg-[#ffc107] hover:brightness-105 text-[#0c1424]'
      : network === 'Telecel'
      ? 'bg-[#e60000] hover:bg-[#cf0010] text-white'
      : 'bg-[#e60012] hover:bg-[#cf0010] text-white';

  const inputFocusClass =
    network === 'MTN'
      ? 'focus:border-[#ffc107]'
      : network === 'Telecel'
      ? 'focus:border-[#e60000]'
      : 'focus:border-[#e60012]';

  const priceAccentClass =
    network === 'MTN'
      ? 'text-[#ffc107]'
      : network === 'Telecel'
      ? 'text-[#ff4d4d]'
      : 'text-[#ff4d5d]';

  const logo =
    network === 'MTN' ? (
      <MtnLogo compact />
    ) : network === 'Telecel' ? (
      <TelecelLogo compact />
    ) : (
      <AtigoLogo compact />
    );

  const validatePhone = (raw: string): string | null => {
    const clean = raw.replace(/\D/g, '');
    if (clean.length !== 10) {
      return 'Enter a valid 10-digit Ghanaian mobile number.';
    }
    const prefix = clean.slice(0, 3);
    if (!prefixes.includes(prefix)) {
      return `Invalid ${networkLabel} prefix (${prefix}). Use: ${prefixes.join(', ')}.`;
    }
    return null;
  };

  const handleBuy = () => {
    const clean = phone.replace(/\D/g, '');
    const msg = validatePhone(clean);
    if (msg) {
      setError(msg);
      return;
    }
    setError('');
    onProceedToPay(clean);
  };

  const handleVerify = async () => {
    const clean = phone.replace(/\D/g, '');
    const msg = validatePhone(clean);
    if (msg) {
      setVerifyState({ kind: 'error', text: msg });
      return;
    }
    setError('');
    setVerifyState(null);

    if (network !== 'MTN') {
      setVerifyState({
        kind: 'ok',
        text: `${clean} has a valid ${networkLabel} prefix and is ready to receive data.`,
      });
      return;
    }

    if (!apiConfigured) {
      setVerifyState({
        kind: 'warn',
        text: `${clean} prefix is valid (${clean.slice(0, 3)}). Connect API key for live MTN eligibility checks.`,
      });
      return;
    }

    setVerifying(true);
    try {
      const res = await verifySingleNumber(clean);
      const data = res.payload.data;
      if (res.ok && data) {
        if (data.servable || data.recommendation === 'sell_any') {
          setVerifyState({
            kind: 'ok',
            text: data.message || `${clean} can be served — ready to receive MTN data!`,
          });
        } else {
          setVerifyState({
            kind: 'error',
            text:
              data.message ||
              `${clean} needs activation first before receiving MTN bundles.`,
          });
        }
      } else {
        setVerifyState({
          kind: 'warn',
          text:
            res.payload.message ||
            'Could not complete live verification right now. You can still proceed.',
        });
      }
    } catch {
      setVerifyState({
        kind: 'warn',
        text: 'Network error while verifying. Please retry or skip if the number already works.',
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      className="col-span-full rounded-[18px] bg-[#141d2e] border border-white/[0.12] p-4 sm:p-5 shadow-xl shadow-black/30 space-y-3.5"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header Summary Line matching screenshot */}
      <div className="flex items-center justify-center gap-2.5 flex-wrap">
        <div className="shrink-0 scale-90">{logo}</div>
        <span className="text-[16px] sm:text-[17px] font-extrabold text-white tracking-tight">
          {plan.label}
        </span>
        <span className="text-slate-500 font-bold">—</span>
        {plan.originalPrice !== undefined && plan.originalPrice > plan.price && (
          <span className="text-[14px] font-semibold text-slate-400 line-through tabular-nums">
            GH₵ {plan.originalPrice.toFixed(2)}
          </span>
        )}
        <span className={`text-[16px] sm:text-[17px] font-extrabold tabular-nums ${priceAccentClass}`}>
          GH₵ {plan.price.toFixed(2)}
        </span>
      </div>

      {/* Phone Input + Buy Button Row */}
      <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
        <input
          type="tel"
          inputMode="numeric"
          maxLength={10}
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
            if (error) setError('');
            if (verifyState) setVerifyState(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleBuy();
            }
          }}
          placeholder="0XXXXXXXXX"
          className={`flex-1 min-w-0 px-4 py-3 rounded-xl bg-[#0c1526] border border-white/15 text-center text-[15px] font-mono font-bold tracking-wider text-white placeholder:text-slate-500 focus:outline-none ${inputFocusClass}`}
        />
        <button
          type="button"
          onClick={handleBuy}
          className={`px-6 py-3 rounded-xl text-[15px] font-extrabold whitespace-nowrap shrink-0 transition-all active:scale-[0.98] cursor-pointer shadow-md shadow-black/20 ${buyButtonClass}`}
        >
          Buy ₵{plan.price.toFixed(2)}
        </button>
      </div>

      {error && (
        <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {/* Dashed New Number Verification Button matching screenshot */}
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => void handleVerify()}
          disabled={verifying}
          className="w-full py-3 px-4 rounded-xl bg-[#0c1526]/70 hover:bg-[#0c1526] border-2 border-dashed border-white/20 hover:border-white/35 text-[13.5px] font-bold text-slate-200 flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
        >
          {verifying ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              <span>Verifying number...</span>
            </>
          ) : (
            <>
              <Search className="w-4 h-4 text-sky-300 shrink-0" />
              <span>New number? Verify it can be served first</span>
            </>
          )}
        </button>

        {verifyState && (
          <div
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold flex items-center gap-2 ${
              verifyState.kind === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : verifyState.kind === 'warn'
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
            }`}
          >
            {verifyState.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#34d399] shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{verifyState.text}</span>
          </div>
        )}

        <p className="text-[11.5px] text-center text-slate-400">
          Optional — takes a few seconds. Skip it if the number already works.
        </p>
      </div>
    </div>
  );
}
