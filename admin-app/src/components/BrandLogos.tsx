export function GigaMartLogo({
  size = 'md',
}: {
  size?: 'sm' | 'md' | 'lg';
} = {}) {
  const heightClass =
    size === 'sm'
      ? 'h-6 sm:h-7'
      : size === 'lg'
      ? 'h-9 sm:h-11'
      : 'h-7 sm:h-8';
  const paddingClass =
    size === 'lg' ? 'px-3.5 py-1.5 rounded-2xl' : 'px-2.5 py-1 rounded-xl';

  return (
    <div
      className={`inline-flex items-center justify-center bg-white border border-slate-200/80 shadow-sm select-none shrink-0 ${paddingClass}`}
    >
      <img
        src="/assets/aistudio/IMG-20261226-WA0004_a34ccfbc.jpg"
        alt="GigaMart"
        className={`${heightClass} w-auto object-contain block`}
      />
    </div>
  );
}

export const NETWORK_LOGO_URLS = {
  MTN: '/assets/aistudio/IMG-20261221-WA0028_8acbe4fd.jpg',
  ATigo: '/assets/aistudio/IMG-20261221-WA0025_795dcf71.jpg',
  Telecel: '/assets/aistudio/IMG-20261221-WA0029_4d287d38.jpg',
} as const;

export function MtnLogo({ compact = false }: { compact?: boolean } = {}) {
  return (
    <img
      src={NETWORK_LOGO_URLS.MTN}
      alt="MTN"
      className={`${
        compact ? 'w-12 h-12 rounded-2xl' : 'w-[64px] h-[64px] rounded-[18px]'
      } object-cover shadow-md shadow-black/25 shrink-0 select-none block`}
    />
  );
}

export function AtigoLogo({ compact = false }: { compact?: boolean } = {}) {
  return (
    <img
      src={NETWORK_LOGO_URLS.ATigo}
      alt="AirtelTigo (AT)"
      className={`${
        compact ? 'w-12 h-12 rounded-2xl' : 'w-[64px] h-[64px] rounded-[18px]'
      } object-cover shadow-md shadow-black/25 shrink-0 select-none block`}
    />
  );
}

export function TelecelLogo({ compact = false }: { compact?: boolean } = {}) {
  return (
    <img
      src={NETWORK_LOGO_URLS.Telecel}
      alt="Telecel"
      className={`${
        compact ? 'w-12 h-12 rounded-2xl' : 'w-[64px] h-[64px] rounded-[18px]'
      } object-cover shadow-md shadow-black/25 shrink-0 select-none block`}
    />
  );
}

