import { NetworkId, ServiceAvailabilitySnapshot, ServiceNetworkKey } from '../types';
import { NETWORK_META } from '../data/catalog';

interface NetworkOrderGridProps {
  serviceAvailability?: ServiceAvailabilitySnapshot | null;
  onSelectNetwork: (network: NetworkId) => void;
}

const NETWORK_IMAGES: Record<NetworkId, string> = {
  MTN: '/assets/aistudio/IMG-20261221-WA0028_8acbe4fd.jpg',
  ATigo: '/assets/aistudio/IMG-20261221-WA0025_795dcf71.jpg',
  Telecel: '/assets/aistudio/IMG-20261221-WA0029_4d287d38.jpg',
  Checkers: '/assets/aistudio/IMG-20261221-WA0027_025f32e6.jpg',
};

const NETWORK_IDS: NetworkId[] = ['MTN', 'ATigo', 'Telecel', 'Checkers'];

export function NetworkOrderGrid({
  serviceAvailability = null,
  onSelectNetwork,
}: NetworkOrderGridProps) {
  return (
    <section className="rounded-[18px] bg-[#141d2e] border border-white/[0.06] overflow-hidden shadow-xl shadow-black/20">
      {/* Signature Rainbow Top Accent Strip */}
      <div className="dm-rainbow-strip h-[3.5px] w-full" aria-hidden="true" />

      <div className="p-3.5 sm:p-4">
        <h2 className="text-[16px] sm:text-[17px] font-bold text-white tracking-tight mb-3">
          Place New Order
        </h2>

        <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
          {NETWORK_IDS.map((id) => {
            const meta = NETWORK_META[id];
            const netStatus =
              id === 'Checkers'
                ? null
                : serviceAvailability?.networks[id as ServiceNetworkKey];
            const isMaintenance = netStatus?.status === 'maintenance';
            const isOutOfStock = netStatus?.status === 'out_of_stock';
            const isDegraded = netStatus?.status === 'degraded';
            const isUnknown = Boolean(netStatus && netStatus.status === 'unknown');
            const isBlocked = isMaintenance || isOutOfStock || isDegraded;
            const badgeText = isMaintenance
              ? 'Maintenance'
              : isOutOfStock
              ? 'Out of Stock'
              : isDegraded
              ? 'Unavailable'
              : isUnknown
              ? 'Checking...'
              : null;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectNetwork(id)}
                className={`dm-keep-dark group relative flex flex-col items-center justify-center rounded-[13px] border ${
                  isOutOfStock
                    ? 'bg-[#2a1217]/85 border-rose-500/45 hover:border-rose-400/70'
                    : isMaintenance
                    ? 'bg-[#2a1a10]/80 border-amber-500/45 hover:border-amber-400/70'
                    : isDegraded
                    ? 'bg-[#122136]/85 border-sky-400/40 hover:border-sky-300/70'
                    : `${meta.cardBg} ${meta.cardBorder} ${meta.hoverBorder}`
                } py-2.5 px-1 sm:py-3.5 sm:px-2.5 transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 cursor-pointer min-w-0`}
                title={badgeText ? `${meta.name}: ${badgeText}` : meta.name}
              >
                <div
                  className={`transition-transform duration-150 group-hover:scale-105 shrink-0 ${
                    isBlocked ? 'opacity-65' : ''
                  }`}
                >
                  <img
                    src={NETWORK_IMAGES[id]}
                    alt={meta.name}
                    className="w-11 h-11 sm:w-12 sm:h-12 md:w-[56px] md:h-[56px] rounded-[12px] sm:rounded-[14px] object-cover shadow-md shadow-black/25"
                  />
                </div>
                <span className="mt-1.5 text-[11px] sm:text-[12.5px] font-bold text-white tracking-tight whitespace-nowrap truncate max-w-full">
                  {meta.name}
                </span>
                {badgeText && (
                  <span
                    className={`mt-1 inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-bold leading-none whitespace-nowrap ${
                      isOutOfStock
                        ? 'text-rose-300'
                        : isMaintenance
                        ? 'text-amber-300'
                        : isDegraded
                        ? 'text-sky-300'
                        : 'text-slate-300'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isOutOfStock
                          ? 'bg-rose-400'
                          : isMaintenance
                          ? 'bg-amber-400'
                          : isDegraded
                          ? 'bg-sky-400'
                          : 'bg-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    {badgeText}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

