import { useState } from 'react';
import { Activity, RefreshCw, Wrench, WifiOff, CheckCircle2, Clock, PackageX } from 'lucide-react';
import { NetworkServiceStatus, ServiceAvailabilitySnapshot, ServiceNetworkKey } from '../types';

interface ServiceAvailabilityPanelProps {
  snapshot: ServiceAvailabilitySnapshot | null;
  onRefresh: () => Promise<void>;
}

const ORDER: ServiceNetworkKey[] = ['MTN', 'Telecel', 'ATigo'];

function formatCheckedTime(iso: string | null): string {
  if (!iso) return 'Not checked yet';
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return 'Not checked yet';
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return 'Not checked yet';
  }
}

function getStatusVisual(item: NetworkServiceStatus) {
  switch (item.status) {
    case 'operational':
      return {
        label: 'Operational',
        dotClass: 'bg-[#22c55e]',
        textClass: 'text-[#34d399]',
        borderClass: 'border-emerald-500/25',
        surfaceClass: 'bg-emerald-500/[0.06]',
        Icon: CheckCircle2,
      };
    case 'out_of_stock':
      return {
        label: 'Out of Stock',
        dotClass: 'bg-rose-400',
        textClass: 'text-rose-300',
        borderClass: 'border-rose-500/45',
        surfaceClass: 'bg-rose-500/[0.08]',
        Icon: PackageX,
      };
    case 'maintenance':
      return {
        label: 'Temporarily Under Maintenance',
        dotClass: 'bg-amber-400',
        textClass: 'text-amber-300',
        borderClass: 'border-amber-500/45',
        surfaceClass: 'bg-amber-500/[0.08]',
        Icon: Wrench,
      };
    case 'degraded':
      return {
        label: 'Unable to Verify Availability',
        dotClass: 'bg-sky-400',
        textClass: 'text-sky-300',
        borderClass: 'border-sky-400/35',
        surfaceClass: 'bg-sky-500/[0.07]',
        Icon: WifiOff,
      };
    default:
      return {
        label: 'Checking...',
        dotClass: 'bg-slate-400',
        textClass: 'text-slate-300',
        borderClass: 'border-white/[0.08]',
        surfaceClass: 'bg-[#0c1526]',
        Icon: Clock,
      };
  }
}

export function ServiceAvailabilityPanel({
  snapshot,
  onRefresh,
}: ServiceAvailabilityPanelProps) {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setTimeout(() => setRefreshing(false), 350);
    }
  };

  const overallSummary = (() => {
    if (!snapshot) return { label: 'Loading network statuses...', className: 'text-slate-400' };
    switch (snapshot.overall) {
      case 'operational':
        return { label: 'All networks operational', className: 'text-[#34d399]' };
      case 'partial_maintenance':
        return {
          label: 'Partial maintenance — unaffected networks stay open',
          className: 'text-amber-300',
        };
      case 'all_maintenance':
        return { label: 'All networks under confirmed maintenance', className: 'text-amber-300' };
      case 'partial_unavailable':
        return {
          label: 'Some networks are currently out of stock',
          className: 'text-rose-300',
        };
      case 'all_unavailable':
        return {
          label: 'All networks are currently unavailable',
          className: 'text-rose-300',
        };
      case 'degraded':
        return {
          label: 'Unable to verify live availability — ordering paused until confirmed',
          className: 'text-sky-300',
        };
    }
  })();

  return (
    <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.06] overflow-hidden">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0c1526] border border-white/[0.08] text-[#ffc107] flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-extrabold text-white tracking-tight">
                Network Service Availability
              </h2>
              <p className={`text-xs font-semibold mt-0.5 ${overallSummary.className}`}>
                {overallSummary.label}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0c1526] hover:bg-white/[0.06] border border-white/15 text-xs font-bold text-white disabled:opacity-60 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Checking...' : 'Check Now'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {ORDER.map((key) => {
            const item = snapshot?.networks[key];
            if (!item) {
              return (
                <div
                  key={key}
                  className="rounded-2xl bg-[#0c1526] border border-white/[0.08] p-4 animate-pulse"
                >
                  <div className="h-4 w-20 bg-white/10 rounded mb-2" />
                  <div className="h-3 w-32 bg-white/5 rounded" />
                </div>
              );
            }

            const visual = getStatusVisual(item);
            const StatusIcon = visual.Icon;

            return (
              <div
                key={key}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${visual.surfaceClass} ${visual.borderClass}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[15px] font-extrabold text-white leading-tight">
                        {item.label}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {item.apiCode}
                      </p>
                    </div>
                    <StatusIcon className={`w-4 h-4 shrink-0 mt-0.5 ${visual.textClass}`} />
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${visual.dotClass}`}
                      aria-hidden="true"
                    />
                    <span className={`text-xs font-bold ${visual.textClass}`}>
                      {visual.label}
                    </span>
                  </div>

                  <p className="text-[11.5px] text-slate-300 mt-2 leading-relaxed">
                    {item.detail
                      ? item.detail
                      : item.status === 'operational'
                      ? 'Accepting orders normally.'
                      : 'Waiting for first availability check.'}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-white/[0.08] grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                  <div>
                    <span className="text-slate-400 block">Purchasing</span>
                    <span
                      className={`font-bold ${
                        item.purchasable ? 'text-[#34d399]' : 'text-amber-300'
                      }`}
                    >
                      {item.purchasable ? 'Open' : 'Paused'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 block">Last checked</span>
                    <span className="font-semibold text-slate-200">
                      {formatCheckedTime(item.lastCheckedAt)}
                    </span>
                  </div>
                  {item.latencyMs !== null && (
                    <div>
                      <span className="text-slate-400 block">Response</span>
                      <span className="font-semibold text-slate-200">{item.latencyMs}ms</span>
                    </div>
                  )}
                  {item.packageCount !== null && (
                    <div className={item.latencyMs !== null ? 'text-right' : ''}>
                      <span className="text-slate-400 block">In Stock</span>
                      <span className="font-semibold text-slate-200">
                        {typeof item.inStockCount === 'number'
                          ? `${item.inStockCount}/${item.packageCount}`
                          : item.packageCount}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-400 mt-3.5 leading-relaxed">
          Each network and bundle is synced from DataMart every{' '}
          {snapshot ? Math.round(snapshot.pollIntervalMs / 1000) : 60}s. If a network or bundle is
          out of stock—or if live availability cannot be verified—ordering is paused automatically
          until stock is confirmed again.
        </p>
      </div>
    </section>
  );
}
