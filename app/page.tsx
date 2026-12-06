'use client';
import { Bell, ChevronDown, ChevronRight, CircleCheck, Clock, Download, Link as LinkIcon, RefreshCw, Swords, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { PageHeader } from '@/components/ui';
import { RefRequests } from '@/components/RefRequests';
import { HeldResults } from '@/components/HeldResults';
import { EventPicker } from '@/components/EventPicker';
import { TodayCard } from '@/components/TodayCard';
import { allMatches } from '@/lib/store';

const RECENT = 'clash-ref:recent';

export default function Home() {
  const router = useRouter();
  const me = useMe();
  const [value, setValue] = useState('');
  const [recent, setRecent] = useState<{ id: string; name: string }[]>([]);
  const [pending, setPending] = useState(0);
  const [toApprove, setToApprove] = useState(0);
  const [refReqs, setRefReqs] = useState(0);

  useEffect(() => {
    try { setRecent(JSON.parse(localStorage.getItem(RECENT) ?? '[]')); } catch {}
    setPending(allMatches().filter((m) => m.finishedAt && !m.statsSaved).length);
  }, []);

  function go(e: React.FormEvent) {
    e.preventDefault();
    const v = value.trim();
    if (!v) return;
    // Bare UUIDs and bracket.clash.co.nz links are Clash Engine brackets.
    const key = /^[0-9a-f-]{36}$/i.test(v) || v.includes('bracket.clash.co.nz') ? `e:${v}` : v;
    router.push(`/e/${encodeURIComponent(key)}`);
  }

  const needs = toApprove + refReqs;

  return (
    <main className="mx-auto max-w-lg space-y-5 p-5 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <PageHeader right={<AuthBar me={me} />} />

      <div className="pt-1">
        <p className="text-[13px] font-bold capitalize text-accent">
          {me?.allowed ? `${me.ref?.role.replace('_', ' ') ?? 'Ref'}${me.cached ? ' · offline, saved role' : ''}` : 'Clash League NZ'}
        </p>
        <h1 className="mt-1 font-display text-4xl font-black italic leading-none tracking-tight">{me?.canApprove ? 'Event control' : 'Event day scorer'}</h1>
      </div>

      {me?.allowed && <TodayCard />}

      {/* Organisers: everything waiting on them in one place, with a calm "all clear" when there's nothing. */}
      {me?.canApprove && (
        <section className={`card p-4 ${needs ? 'border-yellow-500/40' : ''}`}>
          <div className={needs ? 'mb-3 flex items-center gap-2' : 'flex items-center gap-2'}>
            {needs ? <Bell size={18} className="text-yellow-300" /> : <CircleCheck size={18} className="text-green-300" />}
            <h2 className="text-[15px] font-black">{needs ? 'Needs you' : 'All clear'}</h2>
            <span className="ml-auto text-[13px] text-muted">{needs ? `${needs} waiting` : 'No refs or results waiting'}</span>
          </div>
          <div className="space-y-5 [&:empty]:hidden">
            <RefRequests onCount={setRefReqs} />
            <HeldResults onCount={setToApprove} />
          </div>
        </section>
      )}

      <section className="card space-y-4 p-4">
        <div className="flex items-center gap-2">
          <Swords size={18} className="text-accent" />
          <h2 className="text-[15px] font-black">{me?.allowed ? 'Events' : 'Online scoring'}</h2>
        </div>
        {me?.allowed ? (
          <>
            {recent.length > 0 && (
              <div className="space-y-1.5">
                {recent.slice(0, 3).map((r) => (
                  <Link key={r.id} href={`/e/${encodeURIComponent(r.id)}`}
                    className="flex min-h-12 items-center gap-2 rounded-xl border border-border bg-raised px-3 py-2.5 text-[15px] font-semibold hover:border-primary/40">
                    <Clock size={14} className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    <ChevronRight size={16} className="text-muted" />
                  </Link>
                ))}
              </div>
            )}
            <EventPicker />
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[13px] font-semibold text-muted hover:text-ink">
                <LinkIcon size={14} /> Open from a bracket link
                <ChevronDown size={14} className="ml-auto transition group-open:rotate-180" />
              </summary>
              <form onSubmit={go} className="mt-2 flex gap-2">
                <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Paste link" aria-label="Bracket link" className="field min-w-0 flex-1" />
                <button className="btn btn-primary min-h-12 shrink-0 px-5">Open</button>
              </form>
            </details>
          </>
        ) : (
          <p className="text-[15px] text-muted">
            For refs and organisers. {me?.ref ? `Your account (${me.ref.role}) can't score online.` : null}{' '}
            <Link href="/ref" className="font-semibold text-accent">{me?.ref ? 'Ask an organiser for ref access' : 'Sign in with your username'}</Link>.
          </p>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Tile href="/offline" icon={<WifiOff size={18} />} title="Offline" sub="Score with no wifi" />
        {me?.canSync || me?.canExport ? (
          <Tile href="/sync" icon={me?.canSync ? <RefreshCw size={18} /> : <Download size={18} />} title={me?.canSync ? 'Sync device' : 'Export'}
            sub={pending ? `${pending} on this device` : 'Nothing to send'} badge={pending} />
        ) : null}
      </div>

      {me?.canApprove && <TestEventButton onMade={(key) => router.push(`/e/${encodeURIComponent(key)}`)} />}
    </main>
  );
}

function Tile({ href, icon, title, sub, badge }: { href: string; icon: React.ReactNode; title: string; sub: string; badge?: number }) {
  return (
    <Link href={href} className="card flex min-h-24 flex-col justify-between p-4 transition hover:border-primary/40 active:scale-[0.98]">
      <div className="flex items-center gap-2">
        <span className="text-accent">{icon}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-black">{title}</span>
        {badge ? <span className="grid h-6 min-w-6 place-items-center rounded-full bg-yellow-400 px-1.5 text-xs font-black text-black">{badge}</span> : null}
      </div>
      <span className="text-[13px] text-muted">{sub}</span>
    </Link>
  );
}

/** Preview builds only: one tap makes a private 8-player test bracket with a linked, unranked CSP tournament. */
function TestEventButton({ onMade }: { onMade: (key: string) => void }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => setShow(/\.vercel\.app$|^localhost$/.test(location.hostname)), []);
  if (!show) return null;
  return (
    <div className="space-y-1">
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr('');
          const r = await fetch('/api/dev/test-event', { method: 'POST' });
          const j = await r.json().catch(() => ({}));
          setBusy(false);
          if (!r.ok) return setErr(j.error ?? `Error ${r.status}`);
          onMade(j.key);
        }}
        className="btn btn-ghost min-h-12 w-full border-dashed"
      >
        {busy ? 'Making test event…' : 'Make a test event (preview only)'}
      </button>
      {err && <p className="text-sm text-red-400">{err}</p>}
    </div>
  );
}
