import { ArrowLeft, Wrench } from 'lucide-react';

interface BulkUnderDevelopmentProps {
  onBack: () => void;
}

export function BulkUnderDevelopment({ onBack }: BulkUnderDevelopmentProps) {
  return (
    <div className="space-y-5 max-w-[680px] mx-auto">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </button>

      <section className="rounded-[22px] bg-[#141d2e] border border-white/[0.07] overflow-hidden shadow-xl shadow-black/25">
        <div
          className="h-[4px] w-full"
          style={{ backgroundColor: 'var(--dm-accent-solid)' }}
          aria-hidden="true"
        />
        <div className="px-6 py-14 sm:py-16 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#0c1526] border border-white/10 flex items-center justify-center shadow-inner shadow-black/30">
            <Wrench
              className="w-8 h-8"
              strokeWidth={1.9}
              style={{ color: 'var(--dm-accent-solid)' }}
            />
          </div>

          <h1 className="mt-5 text-[24px] sm:text-[28px] font-extrabold text-white tracking-tight">
            Under Development
          </h1>
          <p className="mt-2 text-[14px] text-slate-300 max-w-[400px] leading-relaxed">
            Bulk Orders is currently under development and will be available soon. You can still
            place single MTN, AirtelTigo, and Telecel data orders from the dashboard.
          </p>

          <button
            type="button"
            onClick={onBack}
            className="mt-7 px-6 py-2.5 rounded-xl text-[13.5px] font-extrabold transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer"
            style={{
              backgroundColor: 'var(--dm-accent-solid)',
              color: 'var(--dm-accent-ink)',
            }}
          >
            Back to Dashboard
          </button>
        </div>
      </section>
    </div>
  );
}
