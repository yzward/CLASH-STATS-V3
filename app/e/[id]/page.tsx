'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PinStatus } from '@/components/PinGate';
import { fetchEvent, getRules, loadMatch, matchAction, roundLabel, saveRules } from '@/lib/client';
import type { MatchRules } from '@/lib/scoring';
import type { EventData, EventMatch } from '@/lib/types';

const POLL_MS = 15000;

export default function Board() {
  const params = useParams<{ id: string }>();
  const raw = decodeURIComponent(params.id);
  const router = useRouter();
  const [ev, setEv] = useState<EventData | null>(null);
  const [err, setErr] = useState('');
  const [canWrite, setCanWrite] = useState(false);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [rules, setRules] = useState<MatchRules | null>(null);
  const [showDone, setShowDone] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await fetchEvent(raw);
      setEv(data);
      setErr('');
      if (data.id !== raw) router.replace(`/e/${data.id}`);
      const recent = JSON.parse(localStorage.getItem('clash-ref:recent') ?? '[]') as { id: string }[];
      localStorage.setItem(
        'clash-ref:recent',
        JSON.stringify([{ id: data.id, name: data.name }, ...recent.filter((r) => r.id !== data.id)].slice(0, 5)),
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

  useEffect(() => { if (ev) setRules(getRules(ev.id)); }, [ev?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const ms = (ev?.matches ?? []).filter(
      (m) => !needle || [m.p1?.name, m.p2?.name, m.identifier].some((s) => s?.toLowerCase().includes(needle)),
    );
    const byOrder = (a: EventMatch, b: EventMatch) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.id - b.id;
    return {
      live: ms.filter((m) => m.state === 'open' && m.underway).sort(byOrder),
      ready: ms.filter((m) => m.state === 'open' && !m.underway).sort(byOrder),
      waiting: ms.filter((m) => m.state === 'pending').length,
      done: ms.filter((m) => m.state === 'complete').sort((a, b) => byOrder(b, a)),
    };
  }, [ev, q]);

  async function act(m: EventMatch, action: 'claim' | 'release' | 'reopen') {
    if (!ev) return;
    setBusy(m.id);
    try {
      await matchAction(ev.id, m.id, { action });
      if (action === 'claim') return router.push(`/e/${ev.id}/m/${m.id}`);
      await load();
    } catch (e) {
      alertInline((e as Error).message);
      await load();
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  const [toast, setToast] = useState('');
  function alertInline(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  }

  function updateRules(r: MatchRules) {
    if (!ev) return;
    setRules(r);
    saveRules(ev.id, r);
  }

  if (!ev)
    return (
      <main className="p-6 max-w-md mx-auto">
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
    <main className="mx-auto max-w-3xl p-4 pb-24 space-y-5">
      <header className="flex flex-wrap items-center gap-3 justify-between">
        <div className="min-w-0">
          <Link href="/" className="text-xs text-zinc-500">← Events</Link>
          <h1 className="text-2xl font-black truncate">{ev.name}</h1>
          <p className="text-xs text-zinc-500">
            {ev.type} · {ev.state} · updated {new Date(ev.fetchedAt).toLocaleTimeString('en-NZ')}
            {err && <span className="text-amber-400"> · offline? {err}</span>}
          </p>
        </div>
        <PinStatus onChange={setCanWrite} />
      </header>

      {rules && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-zinc-500">Match rules on this device:</span>
          <Seg
            value={rules.pointCap}
            options={[3, 4, 5, 7]}
            label={(v) => `First to ${v}`}
            onChange={(v) => updateRules({ ...rules, pointCap: v })}
          />
          <Seg
            value={rules.setsToWin}
            options={[1, 2]}
            label={(v) => (v === 1 ? '1 set' : 'Best of 3')}
            onChange={(v) => updateRules({ ...rules, setsToWin: v })}
          />
        </div>
      )}

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find a player…"
        className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-4 py-3"
      />

      <Section title="In progress" count={groups.live.length}>
        {groups.live.map((m) => (
          <Card key={m.id} m={m}>
            {canWrite && (
              <>
                <Link
                  href={`/e/${ev.id}/m/${m.id}`}
                  className="rounded-lg bg-violet-600 px-4 py-2 font-semibold text-center"
                >
                  {loadMatch(ev.id, m.id) ? 'Resume' : 'Score'}
                </Link>
                <TwoStep
                  id={`rel-${m.id}`}
                  confirm={confirm}
                  setConfirm={setConfirm}
                  busy={busy === m.id}
                  label="Release"
                  confirmLabel="Release it?"
                  onConfirm={() => act(m, 'release')}
                />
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
                {busy === m.id ? '…' : 'Ref this'}
              </button>
            )}
          </Card>
        ))}
      </Section>

      {groups.waiting > 0 && (
        <p className="text-sm text-zinc-500">{groups.waiting} more matches waiting on earlier results.</p>
      )}

      <Section
        title="Completed"
        count={groups.done.length}
        collapsed={!showDone}
        onToggle={() => setShowDone((s) => !s)}
      >
        {groups.done.map((m) => (
          <Card key={m.id} m={m} done>
            {canWrite && (
              <TwoStep
                id={`reo-${m.id}`}
                confirm={confirm}
                setConfirm={setConfirm}
                busy={busy === m.id}
                label="Reopen"
                confirmLabel="Reopen? Later matches reset"
                onConfirm={() => act(m, 'reopen')}
              />
            )}
          </Card>
        ))}
      </Section>

      {!canWrite && (
        <p className="text-sm text-zinc-500">View only. Enter the event PIN to ref matches.</p>
      )}

      {toast && (
        <div className="fixed bottom-4 inset-x-4 mx-auto max-w-md rounded-xl bg-red-900 px-4 py-3 text-sm shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}

function Section(props: {
  title: string;
  count: number;
  children: React.ReactNode;
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  return (
    <section className="space-y-2">
      <button
        onClick={props.onToggle}
        disabled={!props.onToggle}
        className="flex w-full items-center gap-2 text-sm uppercase tracking-wide text-zinc-400"
      >
        {props.title} <span className="rounded-full bg-zinc-800 px-2 text-xs">{props.count}</span>
        {props.onToggle && <span className="ml-auto text-xs">{props.collapsed ? 'Show' : 'Hide'}</span>}
      </button>
      {!props.collapsed && <div className="space-y-2">{props.children}</div>}
    </section>
  );
}

function Card({ m, children, done }: { m: EventMatch; children?: React.ReactNode; done?: boolean }) {
  const name = (p: EventMatch['p1'], won: boolean) => (
    <span className={done ? (won ? 'font-bold text-white' : 'text-zinc-500') : 'font-semibold'}>
      {p?.name ?? 'TBD'}
    </span>
  );
  return (
    <div className="flex items-center gap-3 rounded-xl bg-zinc-900 px-4 py-3">
      <div className="w-16 shrink-0 text-xs text-zinc-500">
        <div className="font-mono text-zinc-300">{m.identifier}</div>
        {roundLabel(m)}
      </div>
      <div className="min-w-0 flex-1 truncate">
        {name(m.p1, m.winnerId === m.p1?.id)} <span className="text-zinc-600">vs</span>{' '}
        {name(m.p2, m.winnerId === m.p2?.id)}
        {done && m.scores && <span className="ml-2 font-mono text-xs text-zinc-400">{m.scores}</span>}
      </div>
      <div className="flex shrink-0 gap-2">{children}</div>
    </div>
  );
}

function TwoStep(props: {
  id: string;
  confirm: string | null;
  setConfirm: (s: string | null) => void;
  busy: boolean;
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  const armed = props.confirm === props.id;
  return (
    <button
      disabled={props.busy}
      onClick={() => (armed ? props.onConfirm() : props.setConfirm(props.id))}
      className={`rounded-lg px-3 py-2 text-sm ${armed ? 'bg-red-700' : 'bg-zinc-800'}`}
    >
      {props.busy ? '…' : armed ? props.confirmLabel : props.label}
    </button>
  );
}

function Seg<T extends number>(props: { value: T; options: T[]; label: (v: T) => string; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-zinc-900 p-0.5">
      {props.options.map((o) => (
        <button
          key={o}
          onClick={() => props.onChange(o)}
          className={`rounded-md px-2.5 py-1 text-xs ${o === props.value ? 'bg-zinc-700 text-white' : 'text-zinc-400'}`}
        >
          {props.label(o)}
        </button>
      ))}
    </div>
  );
}
