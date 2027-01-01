import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ArrowRight } from 'lucide-react';

export interface DepositCelebrationInfo {
  amount: number;
  method: string;
  reference?: string;
}

interface DepositConfettiOverlayProps {
  info: DepositCelebrationInfo;
  durationSeconds?: number;
  onFinish: () => void;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  shape: 'rect' | 'circle' | 'ribbon';
  wobble: number;
  wobbleSpeed: number;
  opacity: number;
}

const CONFETTI_COLORS = [
  '#ffc107', // gold
  '#00c853', // emerald
  '#38bdf8', // sky
  '#f43f5e', // rose
  '#a855f7', // purple
  '#fb923c', // orange
  '#ffffff', // white
];

export function DepositConfettiOverlay({
  info,
  durationSeconds = 7,
  onFinish,
}: DepositConfettiOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const [secondsLeft, setSecondsLeft] = useState(durationSeconds);
  const [progress, setProgress] = useState(100);

  // Full-screen 60fps confetti animation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const pieces: ConfettiPiece[] = [];
    const spawnBurst = (count: number, originX?: number, originY?: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      for (let i = 0; i < count; i++) {
        const fromCannon = originX !== undefined && originY !== undefined;
        const angle = fromCannon
          ? -Math.PI / 2 + (Math.random() - 0.5) * 1.4
          : Math.PI / 2;
        const speed = fromCannon ? 8 + Math.random() * 14 : 2 + Math.random() * 4;
        pieces.push({
          x: fromCannon ? originX : Math.random() * w,
          y: fromCannon ? originY : -20 - Math.random() * h * 0.35,
          vx: fromCannon ? Math.cos(angle) * speed : (Math.random() - 0.5) * 3.5,
          vy: fromCannon ? Math.sin(angle) * speed : speed,
          size: 6 + Math.random() * 8,
          color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
          rotation: Math.random() * Math.PI * 2,
          rotationSpeed: (Math.random() - 0.5) * 0.25,
          shape: i % 3 === 0 ? 'circle' : i % 3 === 1 ? 'ribbon' : 'rect',
          wobble: Math.random() * Math.PI * 2,
          wobbleSpeed: 0.05 + Math.random() * 0.08,
          opacity: 0.92 + Math.random() * 0.08,
        });
      }
    };

    // Opening burst across the full screen
    const w0 = window.innerWidth;
    const h0 = window.innerHeight;
    spawnBurst(90, w0 * 0.2, h0 * 0.72);
    spawnBurst(90, w0 * 0.8, h0 * 0.72);
    spawnBurst(70);

    // Secondary celebratory waves
    const wave1 = window.setTimeout(() => {
      spawnBurst(65, window.innerWidth * 0.5, window.innerHeight * 0.65);
    }, 1200);
    const wave2 = window.setTimeout(() => {
      spawnBurst(55);
    }, 2800);
    const wave3 = window.setTimeout(() => {
      spawnBurst(45);
    }, 4500);

    let rafId = 0;
    const animate = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      for (let i = pieces.length - 1; i >= 0; i--) {
        const p = pieces[i];
        p.wobble += p.wobbleSpeed;
        p.x += p.vx + Math.sin(p.wobble) * 1.1;
        p.y += p.vy;
        p.vy += 0.16; // gravity
        p.vx *= 0.992; // gentle air drag
        p.rotation += p.rotationSpeed;

        if (p.y > h + 40) {
          pieces.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'ribbon') {
          ctx.fillRect(-p.size * 0.8, -p.size * 0.22, p.size * 1.6, p.size * 0.44);
        } else {
          ctx.fillRect(-p.size * 0.5, -p.size * 0.35, p.size, p.size * 0.7);
        }
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(animate);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(wave1);
      window.clearTimeout(wave2);
      window.clearTimeout(wave3);
    };
  }, []);

  // 7-second countdown & auto-redirect to dashboard
  useEffect(() => {
    const startMs = Date.now();
    const totalMs = durationSeconds * 1000;

    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startMs;
      const remainingMs = Math.max(0, totalMs - elapsed);
      setSecondsLeft(Math.ceil(remainingMs / 1000));
      setProgress((remainingMs / totalMs) * 100);
      if (remainingMs <= 0) {
        window.clearInterval(tick);
        onFinishRef.current();
      }
    }, 100);

    return () => window.clearInterval(tick);
  }, [durationSeconds]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#070d18]/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Deposit successful"
    >
      <canvas
        ref={canvasRef}
        className="fixed inset-0 pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-[390px] rounded-[26px] bg-[#131d2f]/95 border border-emerald-400/35 p-6 sm:p-7 text-center shadow-2xl shadow-black/50 space-y-4">
        <div className="w-20 h-20 rounded-full bg-emerald-500/20 border-2 border-emerald-400/50 text-[#34d399] flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20 animate-bounce">
          <CheckCircle2 className="w-10 h-10" strokeWidth={2.4} />
        </div>

        <div className="space-y-1">
          <h2 className="text-2xl font-extrabold text-white tracking-tight">
            Deposit Successful!
          </h2>
          <p className="text-sm text-slate-300">
            Your GigaMart wallet has been credited
          </p>
        </div>

        <div className="rounded-2xl bg-[#0c1526] border border-emerald-500/25 px-4 py-3.5 space-y-1">
          <p className="text-3xl font-extrabold text-[#34d399] tabular-nums">
            +GH₵ {info.amount.toFixed(2)}
          </p>
          <p className="text-xs font-semibold text-slate-400">{info.method}</p>
          {info.reference && (
            <p className="text-[11px] font-mono text-slate-500 pt-1">Ref: {info.reference}</p>
          )}
        </div>

        <div className="space-y-2 pt-1">
          <p className="text-xs font-semibold text-slate-300">
            Taking you back to dashboard in{' '}
            <span className="text-[#ffc107] font-extrabold tabular-nums">{secondsLeft}s</span>…
          </p>
          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#00c853] to-[#ffc107] transition-all duration-100 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onFinish}
          className="w-full py-3 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer shadow-lg"
          style={{
            backgroundColor: 'var(--dm-accent-solid)',
            color: 'var(--dm-accent-ink)',
          }}
        >
          Go to Dashboard Now
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
