import { useState } from 'react';
import {
  X,
  SearchCheck,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  ArrowRight,
  Check,
} from 'lucide-react';
import { NETWORK_META } from '../data/catalog';
import { verifySingleNumber } from '../lib/datamartApi';
import { MtnLogo, AtigoLogo, TelecelLogo } from './BrandLogos';
import { ActiveView } from '../types';

type VerifyNetwork = 'MTN' | 'ATigo' | 'Telecel';

interface VerifyNumberModalProps {
  onClose: () => void;
  onGoToNetwork?: (view: Extract<ActiveView, 'mtn' | 'atigo' | 'telecel'>) => void;
}

const VERIFY_NETWORKS: {
  id: VerifyNetwork;
  label: string;
  viewId: Extract<ActiveView, 'mtn' | 'atigo' | 'telecel'>;
  placeholder: string;
  accentBorder: string;
  accentBg: string;
}[] = [
  {
    id: 'MTN',
    label: 'MTN',
    viewId: 'mtn',
    placeholder: 'e.g. 0551234567',
    accentBorder: 'border-[#ffcc00]',
    accentBg: 'bg-[#ffcc00]/12',
  },
  {
    id: 'ATigo',
    label: 'ATigo',
    viewId: 'atigo',
    placeholder: 'e.g. 0271234567',
    accentBorder: 'border-[#3898ff]',
    accentBg: 'bg-[#3898ff]/12',
  },
  {
    id: 'Telecel',
    label: 'Telecel',
    viewId: 'telecel',
    placeholder: 'e.g. 0201234567',
    accentBorder: 'border-[#ef4444]',
    accentBg: 'bg-[#ef4444]/12',
  },
];

function renderNetworkLogo(network: VerifyNetwork) {
  switch (network) {
    case 'MTN':
      return <MtnLogo compact />;
    case 'ATigo':
      return <AtigoLogo compact />;
    case 'Telecel':
      return <TelecelLogo compact />;
  }
}

export function VerifyNumberModal({ onClose, onGoToNetwork }: VerifyNumberModalProps) {
  const [selectedNetwork, setSelectedNetwork] = useState<VerifyNetwork | null>(null);
  const [phoneInput, setPhoneInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<{
    kind: 'sell_any' | 'activate_first' | 'upstream_offline' | 'error';
    title: string;
    message: string;
    phone?: string;
    cached?: boolean;
  } | null>(null);

  const selectedMeta = selectedNetwork ? NETWORK_META[selectedNetwork] : null;
  const selectedConfig = selectedNetwork
    ? VERIFY_NETWORKS.find((n) => n.id === selectedNetwork) ?? null
    : null;

  const handleSelectNetwork = (net: VerifyNetwork) => {
    setSelectedNetwork(net);
    setResult(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNetwork || !selectedMeta) return;

    const digits = phoneInput.replace(/\D/g, '');
    const normalized =
      digits.startsWith('233') && digits.length === 12
        ? `0${digits.slice(3)}`
        : digits.length === 9
        ? `0${digits}`
        : digits;

    if (!/^0\d{9}$/.test(normalized)) {
      setResult({
        kind: 'error',
        title: 'Invalid Phone Number',
        message: `Enter a valid 10-digit Ghanaian ${selectedMeta.name} number (${selectedConfig?.placeholder ?? 'e.g. 0551234567'}).`,
      });
      return;
    }

    const prefix = normalized.slice(0, 3);
    if (!selectedMeta.prefixes.includes(prefix)) {
      setResult({
        kind: 'error',
        title: `Not an ${selectedMeta.name} Prefix`,
        message: `${prefix} is not an accepted ${selectedMeta.name} prefix. Valid prefixes: ${selectedMeta.prefixes.join(', ')}.`,
      });
      return;
    }

    if (selectedNetwork !== 'MTN') {
      setResult({
        kind: 'sell_any',
        title: `Valid ${selectedMeta.name} Line`,
        message: `${normalized} has a verified ${selectedMeta.name} prefix (${prefix}) and is ready to receive ${selectedMeta.name} data bundles.`,
        phone: normalized,
      });
      return;
    }

    setVerifying(true);
    setResult(null);
    try {
      const { ok, status, payload } = await verifySingleNumber(normalized);

      if (ok && payload.data) {
        const isActivateFirst =
          payload.data.recommendation === 'activate_first' || !payload.data.servable;
        setResult({
          kind: isActivateFirst ? 'activate_first' : 'sell_any',
          title: isActivateFirst
            ? `New / Inactive Line (${payload.data.phoneNumber || normalized})`
            : `Active MTN Line (${payload.data.phoneNumber || normalized})`,
          message: payload.data.message,
          phone: payload.data.phoneNumber || normalized,
          cached: payload.data.cached,
        });
        return;
      }

      if (status === 429 || payload.code === 'RATE_LIMIT_EXCEEDED') {
        const wait = payload.retryAfter
          ? ` Try again in ${payload.retryAfter}s.`
          : ' Please wait a moment and retry.';
        setResult({
          kind: 'error',
          title: 'Rate Limit Reached',
          message: `Verification limit reached (2 checks/minute).${wait}`,
        });
        return;
      }

      if (payload.code === 'VERIFY_UPSTREAM_DOWN' || payload.code === 'VERIFY_UNAVAILABLE') {
        setResult({
          kind: 'upstream_offline',
          title: `Live SIM Check Temporarily Offline (${normalized})`,
          message:
            payload.message ||
            `Prefix ${prefix} is a valid MTN line. Live SIM status check is temporarily offline—existing active MTN SIMs work normally; if this SIM is brand-new, buy 1GB first.`,
          phone: normalized,
        });
        return;
      }

      setResult({
        kind: 'error',
        title: 'Could Not Verify Number',
        message: payload.message || 'Verification failed. Please try again.',
      });
    } catch {
      setResult({
        kind: 'error',
        title: 'Connection Error',
        message: 'Could not reach the verification server. Please try again.',
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-[460px] max-h-[92vh] overflow-y-auto rounded-[22px] bg-[#131d2f] border border-white/10 shadow-2xl">
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#272a33] border border-white/10 flex items-center justify-center text-[#ffc107] shrink-0">
                <SearchCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-extrabold text-white leading-tight">Verify Number</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Select your network and enter the number to verify
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 shrink-0 cursor-pointer"
              aria-label="Close verify number modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Step 1: Select Network */}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
              1. Select Network
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              {VERIFY_NETWORKS.map((net) => {
                const active = selectedNetwork === net.id;
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => handleSelectNetwork(net.id)}
                    className={`relative rounded-2xl border p-3 flex flex-col items-center justify-center gap-2 transition-all cursor-pointer ${
                      active
                        ? `${net.accentBorder} ${net.accentBg} text-white shadow-md`
                        : 'bg-[#0c1526] border-white/[0.08] text-slate-300 hover:bg-white/[0.05] hover:border-white/20'
                    }`}
                  >
                    {active && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#00c853] flex items-center justify-center text-white">
                        <Check className="w-2.5 h-2.5" strokeWidth={3} />
                      </span>
                    )}
                    <div className="scale-90">{renderNetworkLogo(net.id)}</div>
                    <span className="text-xs font-extrabold">{net.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Enter Number & Verify */}
          {selectedNetwork && selectedMeta ? (
            <form onSubmit={handleSubmit} className="space-y-3 pt-1">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="verify-modal-phone"
                    className="text-xs font-bold uppercase tracking-wider text-slate-300"
                  >
                    2. Enter {selectedMeta.name} Number
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {selectedMeta.prefixes.slice(0, 3).join(', ')}
                    {selectedMeta.prefixes.length > 3 ? '...' : ''}
                  </span>
                </div>
                <input
                  id="verify-modal-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={12}
                  autoFocus
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 12));
                    setResult(null);
                  }}
                  placeholder={`Enter ${selectedMeta.name} number (${selectedConfig?.placeholder ?? '0551234567'})`}
                  className="w-full px-4 py-3 rounded-xl bg-[#0c1526] border border-white/15 text-sm font-mono text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                />
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Accepted {selectedMeta.name} prefixes: {selectedMeta.prefixes.join(', ')}
                </p>
              </div>

              <button
                type="submit"
                disabled={verifying}
                className="w-full py-3 rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 transition-all hover:brightness-105 disabled:opacity-60 cursor-pointer"
                style={{
                  backgroundColor: 'var(--dm-accent-solid)',
                  color: 'var(--dm-accent-ink)',
                }}
              >
                {verifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying {selectedMeta.name} Number...
                  </>
                ) : (
                  <>
                    <SearchCheck className="w-4 h-4" />
                    Verify {selectedMeta.name} Number
                  </>
                )}
              </button>
            </form>
          ) : (
            <div className="rounded-xl bg-[#0c1526] border border-white/[0.07] px-4 py-3 text-center text-xs text-slate-400">
              Tap <strong className="text-white">MTN</strong>,{' '}
              <strong className="text-white">ATigo</strong>, or{' '}
              <strong className="text-white">Telecel</strong> above to enter a phone number.
            </div>
          )}

          {/* Result Display */}
          {result && (
            <div
              className={`rounded-xl border px-3.5 py-3 text-xs space-y-2.5 ${
                result.kind === 'sell_any'
                  ? 'bg-[#00c853]/10 border-[#00c853]/35 text-[#6ee7b7]'
                  : result.kind === 'activate_first' || result.kind === 'upstream_offline'
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                  : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {result.kind === 'sell_any' ? (
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#34d399]" />
                ) : result.kind === 'activate_first' || result.kind === 'upstream_offline' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#fbbf24]" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-bold leading-snug">{result.title}</p>
                  <p className="mt-0.5 opacity-95 leading-relaxed whitespace-normal break-words">
                    {result.message}
                  </p>
                  {result.cached && (
                    <p className="text-[10px] opacity-75 mt-1">Returned from recent cache</p>
                  )}
                </div>
              </div>

              {result.kind !== 'error' && selectedConfig && onGoToNetwork && (
                <button
                  type="button"
                  onClick={() => {
                    onGoToNetwork(selectedConfig.viewId);
                    onClose();
                  }}
                  className="w-full py-2 rounded-lg bg-[#ffc107] text-[#0c1424] text-xs font-extrabold flex items-center justify-center gap-1.5 hover:brightness-105 cursor-pointer"
                >
                  <span>
                    {result.kind === 'activate_first'
                      ? 'Go to MTN Bundles (Buy 1GB First)'
                      : `Buy ${selectedConfig.label} Bundle`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
