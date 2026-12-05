'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { RulesPicker, SignOffSetting } from '@/components/Scorer';
import { PageHeader, Pill, SectionTitle } from '@/components/ui';
import { RefRequests } from '@/components/RefRequests';
import { HeldResults } from '@/components/HeldResults';
import { Search } from 'lucide-react';
import { fetchEvent, matchAction } from '@/lib/client';
import type { MatchRules } from '@/lib/scoring';
import { getDeviceRules, getMatch, onlineId, saveDeviceRules } from '@/lib/store';
import type { EventData, EventMatch } from '@/lib/types';

const POLL_MS = 15000;

export default function Board() {
  const params = useParams<{ id: string }>();
  const raw = decodeURIComponent(params.id);
  const router = useRouter();
  const me = useMe();
  const canWrite = Boolean(me?.allowed);
  const [ev, setEv] = useState<EventData | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [rules, setRules] = useState<MatchRules | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await fetchEvent(raw);
      setEv(data);
      setErr('');
      if (data.key !== raw) router.replace(`/e/${encodeURIComponent(data.key)}`);
      const recent = JSON.parse(localStorage.getItem('clash-ref:recent') ?? '[]') as { id: string }[];
      localStorage.setItem(
        'clash-ref:recent',
        JSON.stringify([{ id: data.key, name: data.name }, ...recent.filter((r) => r.id !== data.key)].slice(0, 5)),
      );
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [raw, router]);

  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!ev) return;
    const saved = getDeviceRules(ev.key);
    setRules({ pointCap: ev.rules.pointCap ?? saved.pointCap, setsToWin: ev.rules.setsToWin ?? saved.setsToWin });
  }, [ev?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const ms = (ev?.matches ?? []).filter(
      (m) => !needle || [m.p1?.name, m.p2?.name, m.identifier].some((s) => s?.toLowerCase().includes(needle)),
    );
    const byOrder = (a: EventMatch, b: EventMatch) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.id.localeCompare(b.id);
    return {
      live: ms.filter((m) => m.state === 'open' && m.underway).sort(byOrder),
      ready: ms.filter((m) => m.state === 'open' && !m.underway).sort(byOrder),
      waiting: ms.filter((m) => m.state === 'pending').length,
      done: ms.filter((m) => m.state === 'complete').sort((a, b) => byOrder(b, a)),
    };
  }, [ev, q]);

  const scoreUrl = (m: EventMatch) => `/e/${encodeURIComponent(ev!.key)}/m/${encodeURIComponent(m.id)}`;

  async function act(m: EventMatch, action: 'claim' | 'release' | 'reopen') {
    if (!ev) return;
    setBusy(m.id);
    try {
      if (action === 'claim' && !ev.canClaim) return router.push(scoreUrl(m));
      await matchAction(ev.key, m.id, action);
      if (action === 'claim') return router.push(scoreUrl(m));
      await load();
    } catch (e) {
      setToast((e as Error).message);
      setTimeout(() => setToast(''), 4000);
      await load();
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  if (me && !me.allowed)
    return (
      <main className="mx-auto max-w-md space-y-5 p-5 pt-6">
        <PageHeader back="/" backLabel="Home" title="Refs only" right={<AuthBar me={me} />} />
        <p className="card p-5 text-sm text-muted">
          Online brackets are for refs and organisers.{' '}
          {me.ref ? `Your account (${me.ref.role}) can't score.` : 'Sign in with a ref account,'} or{' '}
          <Link href={`/ref?next=${encodeURIComponent(`/e/${encodeURIComponent(raw)}`)}`} className="font-semibold text-accent">ask for temp or remote ref access</Link>.
        </p>
      </main>
    );

  if (!ev)
    return (
      <main className="mx-auto max-w-md p-6">
        {err ? (
          <div className="space-y-3">
            <p className="text-red-400">{err}</p>
            <Link href="/" className="btn btn-ghost">Back</Link>
          </div>
        ) : (
          <p className="label animate-pulse">Loading event…</p>
        )}
      </main>
    );

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-5 pb-24">
      <PageHeader
        back="/"
        backLabel="Home"
        title={ev.name}
        right={<AuthBar me={me} />}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Pill tone="primary">{ev.source === 'engine' ? 'Clash Engine' : 'Challonge'}</Pill>
            <span className="capitalize">{ev.type}</span>·<span className="capitalize">{ev.state}</span>·
            <span>updated {new Date(ev.fetchedAt).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span>
            {err && <Pill tone="warn">Connection problem</Pill>}
          </span>
        }
      />

      {me?.canApprove && <><RefRequests /><HeldResults /></>}

      {rules && (
        <div className="card flex flex-wrap items-center gap-3 p-3">
          <span className="label">Match rules{ev.rules.pointCap ? ' · from bracket' : ' · this device'}</span>
          <RulesPicker
            value={rules}
            onChange={(r) => {
              setRules(r);
              saveDeviceRules(ev.key, r);
            }}
          />
          <SignOffSetting />
        </div>
      )}

      <div className="relative">
        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a player…" className="field pl-11" />
      </div>

      <Section title="In progress" count={groups.live.length}>
        {groups.live.map((m) => (
          <Card key={m.id} m={m}>
            {canWrite && (
              <>
                <Link href={scoreUrl(m)} className="btn btn-primary">
                  {getMatch(onlineId(ev.key, m.id)) ? 'Resume' : 'Score'}
                </Link>
                {ev.canClaim && (
                  <TwoStep id={`rel-${m.id}`} confirm={confirm} setConfirm={setConfirm} busy={busy === m.id}
                    label="Release" confirmLabel="Release it?" onConfirm={() => act(m, 'release')} />
                )}
              </>
            )}
          </Card>
        ))}
      </Section>

      <Section title="Ready to play" count={groups.ready.length}>
        {groups.ready.map((m) => (
          <Card key={m.id} m={m}>
            {canWrite && (
              <button
                disabled={busy !== null}
                onClick={() => act(m, 'claim')}
                className="btn btn-primary"
              >
                {busy === m.id ? '…' : getMatch(onlineId(ev.key, m.id)) ? 'Resume' : 'Ref this'}
              </button>
            )}
          </Card>
        ))}
      </Section>

      {groups.waiting > 0 && <p className="label">{groups.waiting} more waiting on earlier results</p>}

      <Section title="Completed" count={groups.done.length} collapsed={!showDone} onToggle={() => setShowDone((s) => !s)}>
        {groups.done.map((m) => (
          <Card key={m.id} m={m} done>
            {canWrite && ev.canReopen && (
              <TwoStep id={`reo-${m.id}`} confirm={confirm} setConfirm={setConfirm} busy={busy === m.id}
                label="Reopen" confirmLabel="Reopen? Later matches reset" onConfirm={() => act(m, 'reopen')} />
            )}
          </Card>
        ))}
      </Section>

      {me && !canWrite && (
        <p className="card p-4 text-sm text-muted">
          {me.ref ? `View only: your account is "${me.ref.role}", not a ref.` : <>View only. Sign in with a ref account, or <Link href={`/ref?next=${encodeURIComponent(`/e/${encodeURIComponent(ev.key)}`)}`} className="font-semibold text-accent">ask for temp ref access</Link>.</>}{' '}
          No wifi or no account? Use the <Link href="/offline" className="font-semibold text-accent">offline scorer</Link>.
        </p>
      )}

      {toast && (
        <div className="fixed inset-x-4 bottom-4 mx-auto max-w-md rounded-xl border border-red-500/30 bg-red-950/90 px-4 py-3 text-sm font-semibold text-red-200 shadow-lg backdrop-blur">{toast}</div>
      )}
    </main>
  );
}

function Section(props: { title: string; count: number; children: React.ReactNode; collapsed?: boolean; onToggle?: () => void }) {
  return (
    <section className="space-y-2">
      <SectionTitle
        count={props.count}
        right={props.onToggle && (
          <button onClick={props.onToggle} className="label hover:text-white">{props.collapsed ? 'Show' : 'Hide'}</button>
        )}
      >
        {props.title}
      </SectionTitle>
      {!props.collapsed && (props.count ? <div className="space-y-2">{props.children}</div> : <p className="text-xs text-zinc-600">None</p>)}
    </section>
  );
}

function Card({ m, children, done }: { m: EventMatch; children?: React.ReactNode; done?: boolean }) {
  const name = (p: EventMatch['p1'], side: 1 | 2) => (
    <span className={`truncate ${done ? (m.winnerSide === side ? 'font-black text-white' : 'text-zinc-500') : 'font-bold'}`}>{p?.name ?? 'TBD'}</span>
  );
  return (
    <div className={`card flex flex-wrap items-center gap-3 px-4 py-3 ${m.underway && !done ? 'border-primary/40 bg-primary/5' : ''}`}>
      <div className="w-20 shrink-0">
        <div className="font-display text-lg font-black italic leading-none">{m.identifier || '–'}</div>
        <div className="label mt-1 !text-[9px] leading-tight">{m.stage}</div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
        {name(m.p1, 1)}
        <span className="text-[10px] font-black tracking-widest text-zinc-600">VS</span>
        {name(m.p2, 2)}
        {done && m.scores && <span className="font-mono text-xs text-muted sm:ml-2">{m.scores}</span>}
      </div>
      {children && <div className="flex shrink-0 gap-2 max-sm:w-full max-sm:[&>*]:flex-1">{children}</div>}
    </div>
  );
}

function TwoStep(props: {
  id: string; confirm: string | null; setConfirm: (s: string | null) => void; busy: boolean;
  label: string; confirmLabel: string; onConfirm: () => void;
}) {
  const armed = props.confirm === props.id;
  return (
    <button disabled={props.busy} onClick={() => (armed ? props.onConfirm() : props.setConfirm(props.id))}
      className={`btn ${armed ? 'border border-red-500/40 bg-red-500/15 text-red-300' : 'btn-ghost'}`}>
      {props.busy ? '…' : armed ? props.confirmLabel : props.label}
    </button>
  );
}
