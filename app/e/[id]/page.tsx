'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { RulesPicker } from '@/components/Scorer';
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

  if (!ev)
    return (
      <main className="mx-auto max-w-md p-6">
        {err ? (
          <div className="space-y-3">
            <p className="text-red-400">{err}</p>
            <Link href="/" className="text-violet-400 underline">Back</Link>
          </div>
        ) : (
          <p className="text-zinc-400">Loading event…</p>
        )}
      </main>
    );

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-4 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link href="/" className="text-xs text-zinc-500">← Home</Link>
          <h1 className="truncate text-2xl font-black">{ev.name}</h1>
          <p className="text-xs text-zinc-500">
            {ev.source === 'engine' ? 'Clash Engine' : 'Challonge'} · {ev.type} · {ev.state} · updated{' '}
            {new Date(ev.fetchedAt).toLocaleTimeString('en-NZ')}
            {err && <span className="text-amber-400"> · connection problem: {err}</span>}
          </p>
        </div>
        <AuthBar me={me} />
      </header>

      {rules && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-zinc-500">Match rules{ev.rules.pointCap ? ' (from bracket)' : ' on this device'}:</span>
          <RulesPicker
            value={rules}
            onChange={(r) => {
              setRules(r);
              saveDeviceRules(ev.key, r);
            }}
          />
        </div>
      )}

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find a player…"
        className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3"
      />

      <Section title="In progress" count={groups.live.length}>
        {groups.live.map((m) => (
          <Card key={m.id} m={m}>
            {canWrite && (
              <>
                <Link href={scoreUrl(m)} className="rounded-lg bg-violet-600 px-4 py-2 text-center font-semibold">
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
                className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold disabled:opacity-50"
              >
                {busy === m.id ? '…' : getMatch(onlineId(ev.key, m.id)) ? 'Resume' : 'Ref this'}
              </button>
            )}
          </Card>
        ))}
      </Section>

      {groups.waiting > 0 && <p className="text-sm text-zinc-500">{groups.waiting} more matches waiting on earlier results.</p>}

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
        <p className="text-sm text-zinc-500">
          {me.ref ? `View only: your account is "${me.ref.role}", not a ref.` : 'View only. Sign in with a ref account to score matches.'}{' '}
          No wifi or no account? Use the <Link href="/offline" className="underline">offline scorer</Link>.
        </p>
      )}

      {toast && (
        <div className="fixed inset-x-4 bottom-4 mx-auto max-w-md rounded-xl bg-red-900 px-4 py-3 text-sm shadow-lg">{toast}</div>
      )}
    </main>
  );
}

function Section(props: { title: string; count: number; children: React.ReactNode; collapsed?: boolean; onToggle?: () => void }) {
  return (
    <section className="space-y-2">
      <button onClick={props.onToggle} disabled={!props.onToggle}
        className="flex w-full items-center gap-2 text-sm uppercase tracking-wide text-zinc-400">
        {props.title} <span className="rounded-full bg-zinc-800 px-2 text-xs">{props.count}</span>
        {props.onToggle && <span className="ml-auto text-xs">{props.collapsed ? 'Show' : 'Hide'}</span>}
      </button>
      {!props.collapsed && <div className="space-y-2">{props.children}</div>}
    </section>
  );
}

function Card({ m, children, done }: { m: EventMatch; children?: React.ReactNode; done?: boolean }) {
  const name = (p: EventMatch['p1'], side: 1 | 2) => (
    <span className={done ? (m.winnerSide === side ? 'font-bold text-white' : 'text-zinc-500') : 'font-semibold'}>{p?.name ?? 'TBD'}</span>
  );
  return (
    <div className="flex items-center gap-3 rounded-xl bg-zinc-900 px-4 py-3">
      <div className="w-20 shrink-0 text-xs text-zinc-500">
        <div className="font-mono text-zinc-300">{m.identifier}</div>
        {m.stage}
      </div>
      <div className="min-w-0 flex-1 truncate">
        {name(m.p1, 1)} <span className="text-zinc-600">vs</span> {name(m.p2, 2)}
        {done && m.scores && <span className="ml-2 font-mono text-xs text-zinc-400">{m.scores}</span>}
      </div>
      <div className="flex shrink-0 gap-2">{children}</div>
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
      className={`rounded-lg px-3 py-2 text-sm ${armed ? 'bg-red-700' : 'bg-zinc-800'}`}>
      {props.busy ? '…' : armed ? props.confirmLabel : props.label}
    </button>
  );
}
