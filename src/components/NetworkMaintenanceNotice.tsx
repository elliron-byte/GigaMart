import { Wrench, WifiOff, RefreshCw } from 'lucide-react';
import { NetworkServiceStatus } from '../types';

interface NetworkMaintenanceNoticeProps {
  status?: NetworkServiceStatus;
  networkLabel: string;
  onRefresh?: () => Promise<void> | void;
  refreshing?: boolean;
}

export function NetworkMaintenanceNotice({
  status,
  networkLabel,
  onRefresh,
  refreshing = false,
}: NetworkMaintenanceNoticeProps) {
  if (!status || status.status === 'operational' || status.status === 'unknown') {
    return null;
  }

  if (status.status === 'maintenance') {
    return (
      <section
        role="alert"
        className="rounded-[14px] bg-[#2a1a10] border border-amber-500/55 px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-lg shadow-black/20"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 flex items-center justify-center shrink-0">
            <Wrench className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[15px] font-extrabold text-amber-200 leading-tight">
              Temporarily Under Maintenance
            </h2>
            <p className="text-[12.5px] text-amber-100/90 mt-1 leading-relaxed">
              {networkLabel} data orders are temporarily paused while GigaMart completes network
              maintenance. Other operational networks remain available and ordering will resume
              automatically once service returns.
            </p>
            {status.detail && (
              <p className="text-[11.5px] text-amber-200/75 mt-1.5 font-medium">
                Status detail: {status.detail}
              </p>
            )}
          </div>
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-xs font-extrabold whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Checking...' : 'Check Status'}
          </button>
        )}
      </section>
    );
  }

  // Degraded state = temporary connection / timeout / non-maintenance API error.
  // Explicitly inform users this is NOT confirmed maintenance and purchasing stays open.
  return (
    <section
      role="status"
      className="rounded-[12px] bg-[#122136] border border-sky-400/35 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <WifiOff className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
        <p className="text-[12px] text-sky-100/90 leading-relaxed">
          <strong className="text-sky-200">Temporary connection issue:</strong> Could not confirm
          live status for {networkLabel} right now. This is not confirmed maintenance—you can still
          place orders normally.
        </p>
      </div>
      {onRefresh && (
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-100 text-[11px] font-bold whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer transition-colors"
        >
          <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
          Retry
        </button>
      )}
    </section>
  );
}
