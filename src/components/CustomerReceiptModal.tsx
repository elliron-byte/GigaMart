import { useState } from 'react';
import { X, Copy, Check, Printer, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { OrderRecord } from '../types';

interface CustomerReceiptModalProps {
  order: OrderRecord & { trackingId?: string };
  storeName: string;
  supportWhatsapp?: string;
  onClose: () => void;
}

function formatReceiptDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const day = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const time = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${day} at ${time.toLowerCase()}`;
}

export function CustomerReceiptModal({
  order,
  storeName,
  supportWhatsapp,
  onClose,
}: CustomerReceiptModalProps) {
  const [copied, setCopied] = useState(false);

  const ref = order.orderReference || order.id;
  const track = order.trackingId || order.purchaseId || order.id;
  const isCompleted = order.status === 'Delivered' || order.status === 'Completed';
  const isFailed =
    order.status === 'Failed' || order.status === 'Cancelled' || order.status === 'Refunded';

  const receiptText = [
    `${storeName} — Order Receipt`,
    `--------------------------------`,
    `Network: ${order.network}`,
    `Package: ${order.planLabel}`,
    `Recipient: ${order.recipient}`,
    `Amount Paid: GH₵${order.amount.toFixed(2)}`,
    `Status: ${order.status}`,
    `Reference: ${ref}`,
    `Track ID: ${track}`,
    order.pinSerial ? `PIN / Serial: ${order.pinSerial}` : '',
    `Placed: ${formatReceiptDateTime(order.createdAt)}`,
    order.updatedAt && order.updatedAt !== order.createdAt
      ? `Updated: ${formatReceiptDateTime(order.updatedAt)}`
      : '',
    supportWhatsapp ? `Support WhatsApp: ${supportWhatsapp}` : '',
    `--------------------------------`,
    `Thank you for your purchase!`,
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[420px] rounded-[22px] bg-[#131d2f] border border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dm-rainbow-strip h-[4px]" aria-hidden="true" />

        <div className="px-5 pt-4 pb-3 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h3 className="text-base font-extrabold text-white">Customer Receipt</h3>
            <p className="text-[11px] text-slate-400">{storeName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Status Header */}
          <div
            className={`rounded-2xl border p-4 text-center ${
              isCompleted
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : isFailed
                ? 'bg-rose-500/10 border-rose-500/30'
                : 'bg-sky-500/10 border-sky-500/30'
            }`}
          >
            <div className="flex justify-center mb-2">
              {isCompleted ? (
                <CheckCircle2 className="w-9 h-9 text-[#34d399]" />
              ) : isFailed ? (
                <AlertCircle className="w-9 h-9 text-rose-400" />
              ) : (
                <Clock className="w-9 h-9 text-sky-400" />
              )}
            </div>
            <p className="text-lg font-extrabold text-white tabular-nums">
              GH₵{order.amount.toFixed(2)}
            </p>
            <p
              className={`text-xs font-bold mt-0.5 ${
                isCompleted ? 'text-[#34d399]' : isFailed ? 'text-rose-300' : 'text-sky-300'
              }`}
            >
              {order.status} · {order.network} {order.planLabel}
            </p>
          </div>

          {/* Receipt Breakdown */}
          <div className="rounded-xl bg-[#0c1526] border border-white/[0.08] divide-y divide-white/[0.06] text-xs">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-400">Recipient Phone</span>
              <span className="font-mono font-bold text-white">{order.recipient}</span>
            </div>
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-400">Reference</span>
              <span className="font-mono font-semibold text-slate-200 truncate max-w-[200px]">
                {ref}
              </span>
            </div>
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-400">Track ID</span>
              <span className="font-mono font-semibold text-sky-300 truncate max-w-[200px]">
                {track}
              </span>
            </div>
            {order.pinSerial && (
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-400">PIN / Serial</span>
                <span className="font-mono font-semibold text-[#00e676] truncate max-w-[200px]">
                  {order.pinSerial}
                </span>
              </div>
            )}
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-400">Date Placed</span>
              <span className="text-slate-200 tabular-nums">
                {formatReceiptDateTime(order.createdAt)}
              </span>
            </div>
            {order.updatedAt && order.updatedAt !== order.createdAt && (
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-400">{order.status}</span>
                <span className="text-slate-200 tabular-nums">
                  {formatReceiptDateTime(order.updatedAt)}
                </span>
              </div>
            )}
          </div>

          {supportWhatsapp && (
            <p className="text-[11px] text-center text-slate-400">
              Need help? Contact support on WhatsApp:{' '}
              <span className="font-mono text-slate-200">{supportWhatsapp}</span>
            </p>
          )}

          {/* Actions */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#0c1526] hover:bg-white/[0.06] border border-white/15 text-xs font-extrabold text-white cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#34d399]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Receipt
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#ffc107] hover:brightness-105 text-xs font-extrabold text-[#0c1424] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Receipt
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
