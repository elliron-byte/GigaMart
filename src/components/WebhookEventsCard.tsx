import { useState, useEffect } from 'react';
import { BellRing, Copy, Check, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  OrderStatusData,
  WebhookOrderEvent,
  fetchWebhookEvents,
  formatNetworkCode,
  getWebhookEventBadgeClass,
} from '../lib/datamartApi';

interface WebhookEventsCardProps {
  webhookConfigured: boolean;
  onApplyOrderUpdate?: (reference: string, data: OrderStatusData) => void;
}

const SUPPORTED_EVENTS = [
  'order.created',
  'order.processing',
  'order.waiting',
  'order.completed',
  'order.failed',
  'order.refunded',
];

export function WebhookEventsCard({
  webhookConfigured,
  onApplyOrderUpdate,
}: WebhookEventsCardProps) {
  const [events, setEvents] = useState<WebhookOrderEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const callbackUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhooks/datamart`
      : '/api/webhooks/datamart';

  const loadEvents = async () => {
    setLoading(true);
    try {
      const res = await fetchWebhookEvents();
      if (res.ok && res.payload.data) {
        const list = res.payload.data.events ?? [];
        setEvents(list);
        for (const item of list) {
          if (item.data.orderReference && onApplyOrderUpdate) {
            onApplyOrderUpdate(item.data.orderReference, {
              orderId: item.data.orderId,
              reference: item.data.orderReference,
              phoneNumber: item.data.phone,
              network: item.data.network,
              capacity: item.data.capacity,
              price: item.data.price,
              orderStatus: item.data.status,
              createdAt: item.data.createdAt,
              updatedAt: item.data.updatedAt || item.timestamp,
            });
          }
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvents();
    if (!webhookConfigured) return;
    const timer = window.setInterval(loadEvents, 25000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webhookConfigured]);

  const handleCopyUrl = () => {
    navigator.clipboard?.writeText(callbackUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1500);
  };

  return (
    <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.06] overflow-hidden">
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
              <BellRing className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">Order Webhooks</h3>
              <p className="text-xs text-slate-400">
                Verified via <span className="font-mono text-slate-300">X-DataMart-Signature</span>{' '}
                (HMAC-SHA256)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={loadEvents}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0c1526] border border-white/10 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl bg-[#0c1526] border border-white/[0.08] px-3.5 py-2.5">
          <span className="text-[11px] font-semibold text-slate-400 shrink-0">Webhook URL:</span>
          <code className="font-mono text-xs text-white truncate flex-1">{callbackUrl}</code>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-bold text-slate-200 cursor-pointer shrink-0"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#00e676]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedUrl ? 'Copied' : 'Copy URL'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SUPPORTED_EVENTS.map((ev) => (
            <span
              key={ev}
              className={`px-2.5 py-1 rounded-lg border font-mono text-[11px] font-semibold ${getWebhookEventBadgeClass(
                ev
              )}`}
            >
              {ev}
            </span>
          ))}
        </div>

        {!webhookConfigured && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Paste the URL above in DataMart&apos;s Webhooks settings, then save the one-time
              secret as <span className="font-mono font-semibold">DATAMART_WEBHOOK_SECRET</span>{' '}
              in AI Studio Secrets. Unsigned webhooks are automatically rejected.
            </span>
          </div>
        )}

        {events.length === 0 ? (
          <div className="py-6 text-center border border-dashed border-white/10 rounded-2xl text-xs text-slate-400">
            {webhookConfigured
              ? 'Listening for signed DataMart order events. Updates will appear here and sync your order list automatically.'
              : 'No webhook events received yet.'}
          </div>
        ) : (
          <div className="space-y-2">
            {events.slice(0, 8).map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-[#0c1526] border border-white/[0.07] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${getWebhookEventBadgeClass(
                      item.event
                    )}`}
                  >
                    {item.event}
                  </span>
                  <span className="font-mono font-bold text-white truncate">
                    {item.data.orderReference || item.data.orderId}
                  </span>
                  <span className="text-slate-400">
                    {formatNetworkCode(item.data.network)} {item.data.capacity}GB → {item.data.phone}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                  {new Date(item.receivedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
