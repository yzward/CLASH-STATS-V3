import Link from 'next/link';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

/** Top bar used on every page: logo, optional back link and title, right-hand slot. */
export function PageHeader({
  back,
  backLabel = 'Back',
  title,
  subtitle,
  right,
}: {
  back?: string;
  backLabel?: string;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <header className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5">
          <Logo className="h-6 w-auto text-ink" />
          <span className="font-display text-sm font-black italic tracking-tight">REF</span>
        </Link>
        <div className="flex min-w-0 items-center gap-2">
          {right}
          <ThemeToggle />
        </div>
      </div>
      {(title || back) && (
        <div className="min-w-0">
          {back && (
            <Link href={back} className="label hover:text-ink">
              ← {backLabel}
            </Link>
          )}
          {title && <h1 className="mt-1 truncate text-2xl font-black italic tracking-tight sm:text-3xl">{title}</h1>}
          {subtitle && <div className="mt-1 text-xs text-muted">{subtitle}</div>}
        </div>
      )}
    </header>
  );
}

export function SectionTitle({ children, count, right }: { children: React.ReactNode; count?: number; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <h2 className="label whitespace-nowrap !text-[13px]">{children}</h2>
      {count !== undefined && (
        <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[13px] font-black leading-none text-accent">{count}</span>
      )}
      {right && <div className="ml-auto">{right}</div>}
    </div>
  );
}

export function Pill({ children, tone = 'muted', big = false }: { children: React.ReactNode; tone?: 'muted' | 'good' | 'warn' | 'bad' | 'primary'; big?: boolean }) {
  const tones = {
    muted: 'bg-white/5 text-muted border-border',
    good: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    warn: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    bad: 'bg-red-500/10 text-red-400 border-red-500/20',
    primary: 'bg-primary/10 text-accent border-primary/30',
  };
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 font-black uppercase ${big ? 'py-1 text-[13px] tracking-wide' : 'py-0.5 text-[10px] tracking-widest'} ${tones[tone]}`}>
      {children}
    </span>
  );
}
