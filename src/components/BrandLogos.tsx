export function GigaMartLogo({
  size = 'md',
}: {
  showHat?: boolean;
  accentWord?: boolean;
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

export const DatamartLogo = GigaMartLogo;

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
        compact
          ? 'w-11 h-11 sm:w-12 sm:h-12 md:w-[56px] md:h-[56px] rounded-[12px] sm:rounded-[14px]'
          : 'w-[68px] h-[68px] rounded-[18px]'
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
        compact
          ? 'w-11 h-11 sm:w-12 sm:h-12 md:w-[56px] md:h-[56px] rounded-[12px] sm:rounded-[14px]'
          : 'w-[68px] h-[68px] rounded-[18px]'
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
        compact
          ? 'w-11 h-11 sm:w-12 sm:h-12 md:w-[56px] md:h-[56px] rounded-[12px] sm:rounded-[14px]'
          : 'w-[68px] h-[68px] rounded-[18px]'
      } object-cover shadow-md shadow-black/25 shrink-0 select-none block`}
    />
  );
}

export function CheckersLogo({ compact = false }: { compact?: boolean } = {}) {
  return (
    <div
      className={`${
        compact
          ? 'w-11 h-11 sm:w-12 sm:h-12 md:w-[56px] md:h-[56px] rounded-[12px] sm:rounded-[14px]'
          : 'w-[68px] h-[68px] rounded-[18px]'
      } bg-[#00c853] flex items-center justify-center shadow-md shadow-black/25`}
    >
      <svg
        viewBox="0 0 24 24"
        className={`${compact ? 'w-5 h-5 sm:w-6 sm:h-6 md:w-7 md:h-7' : 'w-8 h-8'} text-white`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 11l3 3L21 5" />
        <path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" />
      </svg>
    </div>
  );
}

export function AirtelTigoWordmark({ size = 'md' }: { size?: 'sm' | 'md' } = {}) {
  const sizeClass =
    size === 'sm' ? 'w-8 h-8 rounded-[9px]' : 'w-11 h-11 sm:w-12 sm:h-12 rounded-[12px]';
  return (
    <img
      src={NETWORK_LOGO_URLS.ATigo}
      alt="AirtelTigo (AT)"
      className={`${sizeClass} object-cover shadow-sm shadow-black/20 shrink-0 select-none block`}
    />
  );
}

export function TelecelGhanaBadge({ size = 'md' }: { size?: 'sm' | 'md' } = {}) {
  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-[10px]'
      : 'w-11 h-11 sm:w-12 sm:h-12 rounded-[12px]';
  return (
    <img
      src={NETWORK_LOGO_URLS.Telecel}
      alt="Telecel"
      className={`${sizeClass} object-cover border border-white/25 shadow-md shadow-black/20 shrink-0 select-none block`}
    />
  );
}

export function WhatsAppGlyph({ className = 'w-8 h-8 fill-white' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M16 3C8.83 3 3 8.83 3 16c0 2.48.7 4.8 1.91 6.78L3.1 28.9l6.33-1.76A12.92 12.92 0 0 0 16 29c7.17 0 13-5.83 13-13S23.17 3 16 3Zm0 23.6c-2.16 0-4.18-.64-5.87-1.73l-.42-.26-3.75 1.04 1.05-3.65-.28-.44A10.56 10.56 0 0 1 5.4 16c0-5.85 4.75-10.6 10.6-10.6S26.6 10.15 26.6 16 21.85 26.6 16 26.6Zm5.82-7.93c-.32-.16-1.88-.93-2.17-1.03-.29-.1-.5-.16-.72.16-.21.32-.82 1.03-1.01 1.24-.19.21-.37.24-.69.08-.32-.16-1.34-.49-2.55-1.57-.94-.84-1.58-1.88-1.77-2.2-.18-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.1-.21.05-.4-.03-.56-.08-.16-.72-1.73-.98-2.37-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.11 1.09-1.11 2.65 0 1.57 1.14 3.08 1.3 3.29.16.21 2.25 3.43 5.45 4.81.76.33 1.35.53 1.82.67.76.24 1.46.21 2.01.13.61-.09 1.88-.77 2.15-1.51.26-.74.26-1.38.18-1.51-.08-.13-.29-.21-.61-.37Z" />
    </svg>
  );
}

export function SnapchatLogo({
  size = 'lg',
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
} = {}) {
  const boxClass =
    size === 'sm'
      ? 'w-10 h-10 rounded-[12px]'
      : size === 'md'
      ? 'w-14 h-14 rounded-[16px]'
      : 'w-20 h-20 rounded-[22px]';
  const iconClass =
    size === 'sm' ? 'w-7 h-7' : size === 'md' ? 'w-10 h-10' : 'w-14 h-14';

  return (
    <div
      className={`${boxClass} bg-[#FFFC00] flex items-center justify-center shadow-md shadow-black/20 border border-black/10 shrink-0 select-none ${className}`}
      role="img"
      aria-label="Snapchat"
    >
      <svg
        viewBox="0 0 64 64"
        className={iconClass}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M32 10.5c-6.8 0-12.1 5.1-12.1 12.1 0 1.4.2 3.1.4 4.4 0 .4-.2.8-.6.9-.9.2-2.2-.3-3-.7-.4-.2-.9-.1-1.3.2-.7.5-.8 1.5-.2 2.2.5.6 1.5 1.1 2.7 1.5 1 .4 1.8.8 1.9 1.6.1.5-.2 1.2-.8 2.1-1.5 2.4-4 5.5-7.4 6.6-.7.2-1.1.9-1 1.6.2 1.2 1.9 2.1 5.1 2.6.5.1.8.5.9 1 .2.8.5 1.5 1.1 1.7.6.2 1.6-.1 2.9-.1 1.4 0 2.6.4 4.1 1.4 1.7 1.2 3.6 2.6 7.3 2.6s5.6-1.4 7.3-2.6c1.5-1 2.7-1.4 4.1-1.4 1.3 0 2.3.3 2.9.1.6-.2.9-.9 1.1-1.7.1-.5.4-.9.9-1 3.2-.5 4.9-1.4 5.1-2.6.1-.7-.3-1.4-1-1.6-3.4-1.1-5.9-4.2-7.4-6.6-.6-.9-.9-1.6-.8-2.1.1-.8.9-1.2 1.9-1.6 1.2-.4 2.2-.9 2.7-1.5.6-.7.5-1.7-.2-2.2-.4-.3-.9-.4-1.3-.2-.8.4-2.1.9-3 .7-.4-.1-.6-.5-.6-.9.2-1.3.4-3 .4-4.4 0-7-5.3-12.1-12.1-12.1Z"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

