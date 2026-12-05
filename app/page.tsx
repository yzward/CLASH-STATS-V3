'use client';
import { ChevronRight, Download, RefreshCw, Swords, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { PageHeader, Pill } from '@/components/ui';
import { RefRequests } from '@/components/RefRequests';
import { HeldResults } from '@/components/HeldResults';
import { EventPicker } from '@/components/EventPicker';
import { allMatches } from '@/lib/store';

const RECENT = 'clash-ref:recent';

export default function Home() {
  const router = useRouter();
  const me = useMe();
  const [value, setValue] = useState('');
  const [recent, setRecent] = useState<{ id: string; name: string }[]>([]);
  const [pending, setPending] = useState(0);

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

  return (
    <main className="mx-auto max-w-lg space-y-6 p-5 pt-6">
      <PageHeader right={<AuthBar me={me} />} />

      <div className="pt-4">
        <p className="label text-accent">
          {me?.allowed ? `Tournament mode · ${me.ref?.role.replace('_', ' ')}${me.cached ? ' · offline, saved role' : ''}` : 'Clash League NZ'}
        </p>
        <h1 className="mt-1 font-display text-4xl font-black italic leading-none tracking-tight">Event day scorer</h1>
        <p className="mt-2 text-sm text-muted">For refs and organisers. Works with Challonge, the Clash Engine, or no wifi at all.</p>
      </div>

      {me?.canApprove && <><RefRequests /><HeldResults /></>}

      <section className="card space-y-4 p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-accent"><Swords size={20} /></span>
          <div>
            <h2 className="text-lg font-black italic">Online</h2>
            <p className="text-xs text-muted">Pull matches, push results, save stats.</p>
          </div>
        </div>
        {me?.allowed ? (
          <>
            <EventPicker />
            <form onSubmit={go} className="space-y-2">
              <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Or paste a Challonge / Clash Engine link" className="field" />
              <button className="btn btn-primary w-full py-3.5">Open event</button>
            </form>
            {recent.length > 0 && (
              <div className="space-y-1.5">
                <p className="label">Recent</p>
                {recent.map((r) => (
                  <Link key={r.id} href={`/e/${encodeURIComponent(r.id)}`}
                    className="flex items-center gap-2 rounded-xl border border-border bg-raised px-3 py-2.5 text-sm font-semibold hover:border-primary/40">
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    <Pill>{r.id.startsWith('e:') ? 'Engine' : 'Challonge'}</Pill>
                    <ChevronRight size={16} className="text-muted" />
                  </Link>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-muted">
            For refs and organisers. {me?.ref ? `Your account (${me.ref.role}) can't score online.` : 'Sign in above, or'}{' '}
            <Link href="/ref" className="font-semibold text-accent">{me?.ref ? 'Ask for temp or remote ref access' : 'ask for temp or remote ref access'}</Link>.
          </p>
        )}
      </section>

      <Link href="/offline" className="card group flex items-center gap-3 p-5 hover:border-primary/40">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/5 text-white"><WifiOff size={20} /></span>
        <div className="flex-1">
          <h2 className="text-lg font-black italic">Offline scorer</h2>
          <p className="text-xs text-muted">No sign in, no wifi. Type names, score, sync or export later.</p>
        </div>
        <ChevronRight className="text-muted transition group-hover:translate-x-0.5 group-hover:text-white" />
      </Link>

      {(me?.canSync || me?.canExport) && <Link href="/sync" className="card group flex items-center gap-3 p-5 hover:border-primary/40">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/5 text-white">{me?.canSync ? <RefreshCw size={20} /> : <Download size={20} />}</span>
        <div className="flex-1">
          <h2 className="text-lg font-black italic">{me?.canSync ? 'Sync & export' : 'Export'}</h2>
          <p className="text-xs text-muted">
            {me?.canSync ? 'Match device scores to the event for approval, or download the Excel sheet.' : 'Download your scores as an Excel sheet to send to an organiser.'}
          </p>
        </div>
        {pending > 0 ? <Pill tone="warn">{pending} {me?.canSync ? 'to sync' : 'to export'}</Pill> : <ChevronRight className="text-muted" />}
      </Link>}
    </main>
  );
}
