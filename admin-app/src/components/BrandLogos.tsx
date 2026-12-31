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
