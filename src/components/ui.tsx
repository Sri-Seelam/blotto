import { AnimatePresence, motion } from 'framer-motion';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'gold' | 'ghost' | 'danger' | 'quiet';

export function Button({
  variant = 'ghost',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const sizes = {
    sm: 'px-3 py-1.5 text-sm rounded-lg',
    md: 'px-4 py-2.5 text-sm rounded-xl',
    lg: 'px-6 py-3.5 text-base rounded-xl',
    xl: 'px-8 py-5 text-xl rounded-2xl',
  }[size];
  const variants: Record<Variant, string> = {
    gold: 'btn-gold font-semibold',
    ghost: 'border border-gold-400/30 bg-ink-800/60 text-gold-200 hover:bg-ink-700/80 hover:border-gold-400/60 disabled:opacity-40',
    danger: 'border border-redarmy-500/40 bg-redarmy-700/20 text-redarmy-300 hover:bg-redarmy-700/40 disabled:opacity-40',
    quiet: 'text-stone-300 hover:text-gold-300 hover:bg-white/5 disabled:opacity-40',
  };
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium transition select-none active:scale-[0.98] disabled:active:scale-100 ${sizes} ${variants[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Panel({ children, className = '', title, right }: { children: ReactNode; className?: string; title?: ReactNode; right?: ReactNode }) {
  return (
    <section className={`panel p-4 sm:p-5 ${className}`}>
      {(title || right) && (
        <header className="mb-3 flex items-center justify-between gap-3">
          {title && <h3 className="font-display text-sm font-bold tracking-[0.18em] text-gold-300 uppercase">{title}</h3>}
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone = 'gold' }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'gold' | 'red' | 'blue' | 'stone' }) {
  const color = { gold: 'gold-text', red: 'text-redarmy-400', blue: 'text-bluearmy-400', stone: 'text-stone-200' }[tone];
  return (
    <div className="rounded-xl border border-white/5 bg-ink-900/60 px-4 py-3">
      <div className="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">{label}</div>
      <div className={`font-display text-3xl font-bold ${color}`}>{value}</div>
      {sub && <div className="text-xs text-stone-400">{sub}</div>}
    </div>
  );
}

export function Modal({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="panel w-full max-w-lg p-5"
            initial={{ y: 40, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 40, scale: 0.97 }}
            onClick={(e) => e.stopPropagation()}
          >
            {title && <h2 className="mb-3 font-display text-xl font-bold text-gold-300">{title}</h2>}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Pill({ children, tone = 'gold', className = '' }: { children: ReactNode; tone?: 'gold' | 'red' | 'blue' | 'stone' | 'green'; className?: string }) {
  const tones = {
    gold: 'bg-gold-400/15 text-gold-300 border-gold-400/30',
    red: 'bg-redarmy-500/15 text-redarmy-300 border-redarmy-500/30',
    blue: 'bg-bluearmy-500/15 text-bluearmy-300 border-bluearmy-500/30',
    stone: 'bg-white/5 text-stone-300 border-white/10',
    green: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  };
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone]} ${className}`}>{children}</span>;
}

export function ConnectionDot({ connection, mode }: { connection: 'connecting' | 'live' | 'offline'; mode: 'live' | 'demo' }) {
  const color = connection === 'live' ? 'bg-emerald-400' : connection === 'connecting' ? 'bg-gold-400' : 'bg-redarmy-500';
  const label = mode === 'demo' ? 'Demo mode' : connection === 'live' ? 'Live' : connection === 'connecting' ? 'Connecting…' : 'Reconnecting…';
  return (
    <span className="inline-flex items-center gap-2 text-xs text-stone-300">
      <span className={`h-2 w-2 rounded-full ${color} ${connection !== 'live' ? 'animate-pulse' : ''}`} />
      {label}
    </span>
  );
}

export function Crest({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="crest-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FBE7AE" />
          <stop offset="0.5" stopColor="#E9BF55" />
          <stop offset="1" stopColor="#8A6519" />
        </linearGradient>
      </defs>
      <path d="M24 3 42 9v14c0 11-8 19-18 22C14 42 6 34 6 23V9z" fill="#131C31" stroke="url(#crest-g)" strokeWidth="2.5" />
      <path d="M14 33V20h3v3h3v-3h3v3h3v-3h3v3h3v-3h3v13z" fill="url(#crest-g)" />
      <path d="M22 33v-5a2 2 0 0 1 4 0v5z" fill="#131C31" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Crest className="h-9 w-9 shrink-0" />
      {!compact && (
        <div className="leading-none">
          <div className="font-display text-lg font-black tracking-wide text-gold-300">COLONEL BLOTTO</div>
          <div className="text-[10px] font-semibold tracking-[0.35em] text-stone-400 uppercase">Arena</div>
        </div>
      )}
    </div>
  );
}
