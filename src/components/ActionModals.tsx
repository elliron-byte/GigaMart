import { useState } from 'react';
import {
  X,
  TrendingUp,
  Zap,
  Target,
  AlertTriangle,
  Shield,
  CheckCircle2,
  Copy,
  Check,
} from 'lucide-react';
import { OrderRecord } from '../types';

/* ------------------------------ Reports Modal ----------------------------- */
export function ReportsModal({
  orders,
  balance,
  onClose,
}: {
  orders: OrderRecord[];
  balance: number;
  onClose: () => void;
}) {
  const totalGb = orders.reduce((s, o) => s + o.gb, 0);
  const totalSpend = orders.reduce((s, o) => s + o.amount, 0);
  const byNetwork = (['MTN', 'ATigo', 'Telecel', 'Checkers'] as const).map((net) => {
    const items = orders.filter((o) => o.network === net);
    return {
      net,
      count: items.length,
      total: items.reduce((s, o) => s + o.amount, 0),
    };
  });

  return (
    <ModalShell title="Sales & Order Reports" icon={TrendingUp} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2.5">
        <StatMini label="Total Orders" value={String(orders.length)} />
        <StatMini label="Total GB" value={`${totalGb.toFixed(1)} GB`} />
        <StatMini label="Total Spend" value={`GHS ${totalSpend.toFixed(2)}`} />
      </div>
      <div className="mt-4 divide-y divide-white/[0.06] rounded-xl bg-[#0c1526] border border-white/[0.08] px-4">
        {byNetwork.map((row) => (
          <div key={row.net} className="py-3 flex items-center justify-between text-xs">
            <span className="font-bold text-white">{row.net}</span>
            <span className="text-slate-400 tabular-nums">{row.count} orders</span>
            <span className="font-bold text-[#ffc107] tabular-nums">
              GHS {row.total.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-400 mt-3 tabular-nums">
        Available wallet balance: GHS {balance.toFixed(2)}
      </p>
    </ModalShell>
  );
}

/* ----------------------------- Spin Win Modal ----------------------------- */
const PRIZES = [0.5, 1, 2, 0.2, 5, 1.5, 0.5, 3];

export function SpinWinModal({
  onClose,
  onWinBonus,
}: {
  onClose: () => void;
  onWinBonus: (amount: number, source: string) => void;
}) {
  const [spinning, setSpinning] = useState(false);
  const [angle, setAngle] = useState(0);
  const [result, setResult] = useState<number | null>(null);

  const handleSpin = () => {
    if (spinning) return;
    setSpinning(true);
    setResult(null);
    const idx = Math.floor(Math.random() * PRIZES.length);
    const nextAngle = angle + 1440 + idx * 45;
    setAngle(nextAngle);
    setTimeout(() => {
      const won = PRIZES[idx];
      setResult(won);
      onWinBonus(won, 'Spin & Win Bonus');
      setSpinning(false);
    }, 1800);
  };

  return (
    <ModalShell title="Spin & Win Bonus" icon={Zap} onClose={onClose}>
      <div className="flex flex-col items-center py-3">
        <div className="relative w-44 h-44 flex items-center justify-center">
          <div className="w-0 h-0 border-l-[8px] border-r-[8px] border-t-[14px] border-l-transparent border-r-transparent border-t-[#ffc107] absolute -top-2 z-10" />
          <div
            className="w-40 h-40 rounded-full border-4 border-[#ffc107] transition-transform duration-[1800ms] ease-out flex items-center justify-center shadow-xl shadow-fuchsia-950/50"
            style={{
              transform: `rotate(${angle}deg)`,
              background:
                'conic-gradient(#c026d3 0deg 45deg, #2563eb 45deg 90deg, #9333ea 90deg 135deg, #0ea5e9 135deg 180deg, #db2777 180deg 225deg, #10b981 225deg 270deg, #7c3aed 270deg 315deg, #f59e0b 315deg 360deg)',
            }}
          >
            <div className="w-12 h-12 rounded-full bg-[#131d2f] border-2 border-white flex items-center justify-center text-xs font-extrabold text-[#ffc107]">
              WIN
            </div>
          </div>
        </div>

        {result !== null && (
          <p className="mt-4 text-sm font-extrabold text-[#00e676] tabular-nums">
            You won GHS {result.toFixed(2)}! Added to your wallet.
          </p>
        )}

        <button
          type="button"
          disabled={spinning}
          onClick={handleSpin}
          className="mt-5 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#d946ef] to-[#9333ea] hover:brightness-110 disabled:opacity-60 text-white text-sm font-extrabold cursor-pointer"
        >
          {spinning ? 'Spinning...' : 'Spin Wheel'}
        </button>
      </div>
    </ModalShell>
  );
}

/* ------------------------------- Games Modal ------------------------------ */
export function GamesModal({
  onClose,
  onWinBonus,
}: {
  onClose: () => void;
  onWinBonus: (amount: number, source: string) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [prize, setPrize] = useState<number | null>(null);

  const handlePick = (box: number) => {
    if (picked !== null) return;
    const reward = [0.5, 1.0, 2.0][Math.floor(Math.random() * 3)];
    setPicked(box);
    setPrize(reward);
    onWinBonus(reward, 'Lucky Box Game');
  };

  return (
    <ModalShell title="GigaMart Lucky Games" icon={Target} onClose={onClose}>
      <p className="text-xs text-slate-300 text-center mb-4">
        Pick a mystery box to reveal a bonus credit.
      </p>
      <div className="grid grid-cols-3 gap-3">
        {[1, 2, 3].map((box) => {
          const isPicked = picked === box;
          return (
            <button
              key={box}
              type="button"
              onClick={() => handlePick(box)}
              className={`h-24 rounded-2xl border font-extrabold transition-all cursor-pointer ${
                isPicked
                  ? 'bg-[#00c853]/20 border-[#00c853] text-[#00e676]'
                  : 'bg-gradient-to-br from-[#2563eb]/30 to-[#1e40af]/30 border-blue-400/30 hover:border-[#ffc107] text-white'
              }`}
            >
              {isPicked && prize !== null ? `+GHS ${prize.toFixed(2)}` : `Box ${box}`}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => {
              setPicked(null);
              setPrize(null);
            }}
            className="text-xs font-bold text-[#ffc107] hover:underline cursor-pointer"
          >
            Play Again
          </button>
        </div>
      )}
    </ModalShell>
  );
}

/* --------------------------- Report Issue Modal --------------------------- */
export function ReportIssueModal({ onClose }: { onClose: () => void }) {
  const [orderId, setOrderId] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);

  return (
    <ModalShell title="Report an Issue" icon={AlertTriangle} onClose={onClose}>
      {sent ? (
        <div className="py-6 text-center">
          <CheckCircle2 className="w-12 h-12 text-[#00c853] mx-auto" />
          <p className="mt-3 text-base font-bold text-white">Report Submitted</p>
          <p className="text-xs text-slate-400 mt-1">
            Support will review your ticket and follow up shortly.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-5 px-5 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold cursor-pointer"
          >
            Done
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSent(true);
          }}
          className="space-y-3.5"
        >
          <input
            type="text"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            placeholder="Order ID (optional)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
          />
          <textarea
            rows={4}
            required
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Describe the delayed bundle or issue..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-sm font-extrabold hover:brightness-105 cursor-pointer"
          >
            Submit Report
          </button>
        </form>
      )}
    </ModalShell>
  );
}

/* ----------------------------- Security Modal ----------------------------- */
export function SecurityModal({ onClose }: { onClose: () => void }) {
  const [twoFa, setTwoFa] = useState(true);
  const [pinLock, setPinLock] = useState(false);

  return (
    <ModalShell title="Account Security" icon={Shield} onClose={onClose}>
      <div className="space-y-3">
        <ToggleRow
          title="Order Confirmation Alerts"
          desc="Get notified inside the app whenever wallet funds are spent."
          checked={twoFa}
          onToggle={() => setTwoFa((v) => !v)}
        />
        <ToggleRow
          title="Transaction PIN Lock"
          desc="Require a 4-digit PIN before placing bulk orders."
          checked={pinLock}
          onToggle={() => setPinLock((v) => !v)}
        />
      </div>
      <div className="mt-5 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold cursor-pointer"
        >
          Save Preferences
        </button>
      </div>
    </ModalShell>
  );
}

/* -------------------------- Footer Info Doc Modal ------------------------- */
export function InfoDocModal({
  doc,
  onClose,
}: {
  doc: 'refer' | 'blog' | 'terms' | 'privacy';
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const referralLink = 'https://gigamartgh.shop/ref/benedict';

  const copyRef = () => {
    navigator.clipboard?.writeText(referralLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const titleMap = {
    refer: 'Refer & Earn',
    blog: 'GigaMart Updates & Blog',
    terms: 'Terms of Service',
    privacy: 'Privacy Policy',
  };

  return (
    <ModalShell title={titleMap[doc]} icon={CheckCircle2} onClose={onClose}>
      {doc === 'refer' && (
        <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
          <p>
            Invite fellow resellers to GigaMart Ghana and earn a bonus commission on every bundle they purchase.
          </p>
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#0c1526] border border-white/10">
            <span className="flex-1 font-mono text-[11px] text-[#ffc107] truncate">
              {referralLink}
            </span>
            <button
              type="button"
              onClick={copyRef}
              className="px-3 py-1.5 rounded-lg bg-[#ffc107] text-[#0c1424] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}
      {doc === 'blog' && (
        <div className="space-y-3 text-xs text-slate-300">
          <div className="p-3 rounded-xl bg-[#0c1526] border border-white/[0.07]">
            <p className="font-bold text-white">Telecel Bundles Are Now Live</p>
            <p className="mt-1 text-slate-400">
              High-volume 5GB to 100GB Telecel data plans are now available for instant ordering in your portal.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#0c1526] border border-white/[0.07]">
            <p className="font-bold text-white">Tips for Scaling Your Agent Store</p>
            <p className="mt-1 text-slate-400">
              Use consistent WhatsApp updates and bundle pricing markups between 10% and 18% to retain repeat buyers.
            </p>
          </div>
        </div>
      )}
      {doc === 'terms' && (
        <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
          <p>
            GigaMart Ghana provides wholesale and retail data bundles and WAEC result checkers for personal and reseller use. Always verify recipient numbers before confirming orders, as delivered network bundles cannot be reversed.
          </p>
          <p>
            <strong className="text-white">Duplicate Orders Policy:</strong> Ordering the same network, data package size, and recipient phone number again within 10 minutes is automatically flagged as a duplicate and paused before processing to prevent double charges. Contact customer support for verification or a refund rather than reordering.
          </p>
        </div>
      )}
      {doc === 'privacy' && (
        <p className="text-xs text-slate-300 leading-relaxed">
          Your profile settings, wallet balance, orders, and preferences in this interactive dashboard are stored locally in your browser storage and are never shared with third parties.
        </p>
      )}
    </ModalShell>
  );
}

/* ------------------------------- UI Helpers ------------------------------- */
function ModalShell({
  title,
  icon: Icon,
  onClose,
  children,
}: {
  title: string;
  icon: typeof TrendingUp;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-[440px] rounded-[20px] bg-[#131d2f] border border-white/10 shadow-2xl overflow-hidden">
        <div
          className="h-[3.5px] w-full"
          style={{ backgroundColor: 'var(--dm-accent-solid)' }}
          aria-hidden="true"
        />
        <div className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-lg bg-[#0c1526] flex items-center justify-center"
                style={{ color: 'var(--dm-accent-solid)' }}
              >
                <Icon className="w-4 h-4" />
              </div>
              <h3 className="text-base font-extrabold text-white">{title}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function StatMini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#0c1526] border border-white/[0.08] p-3 text-center">
      <span className="block text-[10.5px] text-slate-400">{label}</span>
      <span className="block text-sm font-extrabold text-white tabular-nums mt-0.5">
        {value}
      </span>
    </div>
  );
}

function ToggleRow({
  title,
  desc,
  checked,
  onToggle,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0c1526] border border-white/[0.08]">
      <div>
        <p className="text-xs font-bold text-white">{title}</p>
        <p className="text-[11px] text-slate-400 mt-0.5">{desc}</p>
      </div>
      <button
        type="button"
        onClick={onToggle}
        className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
          checked ? 'bg-[#00c853]' : 'bg-slate-600'
        }`}
        aria-pressed={checked}
      >
        <span
          className={`block w-5 h-5 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
