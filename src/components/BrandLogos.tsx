export function DatamartLogo({ showHat = true, accentWord = false }: { showHat?: boolean; accentWord?: boolean } = {}) {
  return (
    <div className="flex items-center gap-1.5 select-none whitespace-nowrap shrink-0">
      <div className="relative w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center">
        {/* Main dark blue circular chart icon */}
        <svg viewBox="0 0 44 44" className="w-8 h-8 sm:w-9 sm:h-9" aria-hidden="true">
          <defs>
            <linearGradient id="dmCircleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#0f3f9e" />
            </linearGradient>
          </defs>
          <circle cx="22" cy={showHat ? '24' : '22'} r="15.5" fill="url(#dmCircleGrad)" stroke="#38bdf8" strokeWidth="1.2" />
          {/* Rising bars */}
          <rect x="13.5" y={showHat ? '25' : '23'} width="3.8" height="7" rx="1.2" fill="#ffffff" />
          <rect x="19.6" y={showHat ? '21' : '19'} width="3.8" height="11" rx="1.2" fill="#ffffff" />
          <rect x="25.7" y={showHat ? '17' : '15'} width="3.8" height="15" rx="1.2" fill="#ffffff" />
          {/* Gold swoosh arrow */}
          <path
            d={
              showHat
                ? 'M11.5 24.5 C16 28.5, 25 27.5, 31.5 19'
                : 'M11.5 22.5 C16 26.5, 25 25.5, 31.5 17'
            }
            fill="none"
            stroke="#ffc107"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="31.5" cy={showHat ? '18.6' : '16.6'} r="1.9" fill="#ffc107" />
          {showHat && (
            <g transform="translate(2, 1) rotate(-18 15 10)">
              <path
                d="M5 14 C7 4, 17 1, 26 8 C23 9, 20 11, 18 14 Z"
                fill="#e11d48"
              />
              <circle cx="26.5" cy="8.5" r="2.8" fill="#ffffff" />
              <rect x="3.5" y="12.5" width="16" height="4.2" rx="2.1" fill="#ffffff" />
            </g>
          )}
        </svg>
      </div>
      <div className="flex items-baseline leading-none">
        <span className="text-[18px] sm:text-[19px] font-extrabold tracking-tight text-white">
          Data<span className={accentWord ? 'text-[#f59e0b]' : ''}>mart</span>
        </span>
        <span className="text-[11px] font-bold tracking-wide text-slate-300 ml-1">GH</span>
      </div>
    </div>
  );
}

export function MtnLogo({ compact = false }: { compact?: boolean } = {}) {
  return (
    <div
      className={`${
        compact
          ? 'w-11 h-11 sm:w-12 sm:h-12 md:w-[56px] md:h-[56px] rounded-[12px] sm:rounded-[14px]'
          : 'w-[68px] h-[68px] rounded-[18px]'
      } bg-[#ffcc00] flex items-center justify-center shadow-md shadow-black/25`}
    >
      <div
        className={`${
          compact
            ? 'w-[34px] h-[22px] sm:w-[38px] sm:h-[25px] md:w-[44px] md:h-[28px] border-[2px]'
            : 'w-[52px] h-[34px] border-[2.6px]'
        } rounded-full border-[#0a0a0a] flex items-center justify-center`}
      >
        <span
          className={`${
            compact ? 'text-[9.5px] sm:text-[10.5px] md:text-[12px]' : 'text-[13.5px]'
          } font-black tracking-tight text-[#0a0a0a] leading-none`}
        >
          MTN
        </span>
      </div>
    </div>
  );
}

export function AtigoLogo({ compact = false }: { compact?: boolean } = {}) {
  return (
    <div
      className={`${
        compact
          ? 'w-11 h-11 sm:w-12 sm:h-12 md:w-[56px] md:h-[56px]'
          : 'w-[68px] h-[68px]'
      } rounded-full bg-[#006ed6] flex items-center justify-center shadow-md shadow-black/25`}
    >
      <svg
        viewBox="0 0 64 64"
        className={compact ? 'w-9 h-9 sm:w-10 sm:h-10 md:w-11 md:h-11' : 'w-14 h-14'}
        aria-hidden="true"
      >
        <circle cx="22" cy="24" r="3.4" fill="#ffffff" />
        <circle cx="42" cy="24" r="3.4" fill="#ffffff" />
        <path
          d="M17.5 34.5 C22 45.5, 42 45.5, 46.5 34.5"
          fill="none"
          stroke="#ffffff"
          strokeWidth="5.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function TelecelLogo({ compact = false }: { compact?: boolean } = {}) {
  return (
    <div
      className={`${
        compact
          ? 'w-11 h-11 sm:w-12 sm:h-12 md:w-[56px] md:h-[56px] rounded-[12px] sm:rounded-[14px]'
          : 'w-[68px] h-[68px] rounded-[18px]'
      } bg-white flex items-center justify-center shadow-md shadow-black/25`}
    >
      <div
        className={`${
          compact
            ? 'w-[30px] h-[30px] sm:w-[34px] sm:h-[34px] md:w-[38px] md:h-[38px]'
            : 'w-[46px] h-[46px]'
        } rounded-full bg-[#e30613] flex items-center justify-center`}
      >
        <span
          className={`${
            compact ? 'text-[20px] sm:text-[23px] md:text-[26px]' : 'text-[31px]'
          } font-bold text-white leading-none -mt-0.5 font-sans`}
        >
          t
        </span>
      </div>
    </div>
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
  const textClass = size === 'sm' ? 'text-[14px]' : 'text-[16px] sm:text-[18px]';
  const iconClass = size === 'sm' ? 'w-4 h-4' : 'w-4.5 h-4.5 sm:w-5 sm:h-5';
  return (
    <span className="inline-flex items-center gap-0.5 select-none leading-none font-extrabold tracking-tight">
      <svg viewBox="0 0 24 24" className={`${iconClass} shrink-0`} aria-hidden="true">
        <path
          d="M15.8 5.2c-3.9-1.2-8.4.8-9.8 4.9-.8 2.4-.5 5.1.9 7.1 1.1 1.5 2.6 2.1 4.1 1.7 1.3-.4 2.2-1.7 2-3.2-.2-1.6-1.5-2.6-3.1-2.2 1.3-1.4 3.4-1.5 4.8-.2 1.3 1.2 1.7 3.1 1.2 4.7-.4 1.3-1.1 2.2-1.1 2.2 3.1-.7 5.5-3.4 6-6.9.6-3.7-1.4-7-5-8.1Z"
          fill="#e60012"
        />
      </svg>
      <span className={`${textClass} text-[#e60012]`}>airtel</span>
      <span className={`${textClass} text-[#10254a] relative`}>
        tig
        <span className="relative inline-block">
          o
          <span
            className="absolute left-0.5 right-0.5 -top-0.5 h-[3px] border-t-[2px] border-[#10254a] rounded-full"
            aria-hidden="true"
          />
        </span>
      </span>
    </span>
  );
}

export function TelecelGhanaBadge({ size = 'md' }: { size?: 'sm' | 'md' } = {}) {
  const boxClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-md px-1'
      : 'w-11 h-11 sm:w-12 sm:h-12 rounded-xl px-1.5';
  const mainClass = size === 'sm' ? 'text-[6.5px]' : 'text-[8px] sm:text-[9px]';
  const subClass = size === 'sm' ? 'text-[6px]' : 'text-[7px] sm:text-[8px]';
  return (
    <div
      className={`${boxClass} bg-[#c40000]/90 border border-white/15 flex flex-col items-center justify-center shrink-0 select-none`}
    >
      <span className={`${mainClass} font-black tracking-tight text-white leading-none`}>
        TELECEL
      </span>
      <span className="w-full h-px bg-white/60 my-0.5" aria-hidden="true" />
      <span className={`${subClass} font-semibold text-white/90 leading-none`}>Ghana</span>
    </div>
  );
}

export function WhatsAppGlyph({ className = 'w-8 h-8 fill-white' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M16 3C8.83 3 3 8.83 3 16c0 2.48.7 4.8 1.91 6.78L3.1 28.9l6.33-1.76A12.92 12.92 0 0 0 16 29c7.17 0 13-5.83 13-13S23.17 3 16 3Zm0 23.6c-2.16 0-4.18-.64-5.87-1.73l-.42-.26-3.75 1.04 1.05-3.65-.28-.44A10.56 10.56 0 0 1 5.4 16c0-5.85 4.75-10.6 10.6-10.6S26.6 10.15 26.6 16 21.85 26.6 16 26.6Zm5.82-7.93c-.32-.16-1.88-.93-2.17-1.03-.29-.1-.5-.16-.72.16-.21.32-.82 1.03-1.01 1.24-.19.21-.37.24-.69.08-.32-.16-1.34-.49-2.55-1.57-.94-.84-1.58-1.88-1.77-2.2-.18-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.1-.21.05-.4-.03-.56-.08-.16-.72-1.73-.98-2.37-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.11 1.09-1.11 2.65 0 1.57 1.14 3.08 1.3 3.29.16.21 2.25 3.43 5.45 4.81.76.33 1.35.53 1.82.67.76.24 1.46.21 2.01.13.61-.09 1.88-.77 2.15-1.51.26-.74.26-1.38.18-1.51-.08-.13-.29-.21-.61-.37Z" />
    </svg>
  );
}
