'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PinStatus } from '@/components/PinGate';
import {
  clearMatch, fetchEvent, getPin, getRules, loadMatch, matchAction, roundLabel, saveMatch, type SavedMatch,
} from '@/lib/client';
import { POINTS, SHORT, scoresCsv, tally, type PointType } from '@/lib/scoring';
import type { EventData, EventMatch } from '@/lib/types';

const FINISHES: PointType[] = ['Xtreme', 'Over', 'Burst', 'Spin'];

export default function Scorer() {
  const params = useParams<{ id: string; mid: string }>();
  const eventId = decodeURIComponent(params.id);
  const mid = Number(params.mid);
  const router = useRouter();

  const [ev, setEv] = useState<EventData | null>(null);
  const [err, setErr] = useState('');
  const [state, setState] = useState<SavedMatch | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [busy, setBusy] = useState(false);

  const match: EventMatch | undefined = ev?.matches.find((m) => m.id === mid);

  const load = useCallback(async () => {
    try {
      setEv(await fetchEvent(eventId));
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [eventId]);

  useEffect(() => {
    load();
    setCanWrite(Boolean(getPin()));
    setState(
      loadMatch(eventId, mid) ?? { events: [], redo: [], rules: getRules(eventId), swapped: false },
    );
  }, [eventId, mid, load]);

  const update = useCallback(
    (fn: (s: SavedMatch) => SavedMatch) =>
      setState((prev) => {
        if (!prev) return prev;
        const next = fn(prev);
        saveMatch(eventId, mid, next);
        return next;
      }),
    [eventId, mid],
  );

  const t = useMemo(() => (state ? tally(state.events, state.rules) : null), [state]);

  if (!state || !t)
    return <main className="p-6 text-zinc-400">Loading…</main>;

  if (!ev || !match)
    return (
      <main className="p-6 space-y-3">
        <p className={err ? 'text-red-400' : 'text-zinc-400'}>{err || 'Loading match…'}</p>
        <Link href={`/e/${eventId}`} className="text-violet-400 underline">Back to board</Link>
      </main>
    );

  const players = { 1: match.p1, 2: match.p2 } as const;
  const sides: [1 | 2, 1 | 2] = state.swapped ? [2, 1] : [1, 2];
  const started = state.events.length > 0;

  function record(player: 1 | 2, type: PointType) {
    if (t!.finished) return;
    if (navigator.vibrate) navigator.vibrate(15);
    update((s) => ({ ...s, events: [...s.events, { player, type, at: Date.now() }], redo: [] }));
  }
  const undo = () =>
    update((s) =>
      s.events.length ? { ...s, events: s.events.slice(0, -1), redo: [s.events[s.events.length - 1], ...s.redo] } : s,
    );
  const redo = () =>
    update((s) => (s.redo.length ? { ...s, events: [...s.events, s.redo[0]], redo: s.redo.slice(1) } : s));

  async function submit() {
    if (!t!.winner) return;
    setBusy(true);
    try {
      const { csv } = scoresCsv(t!, state!.rules);
      await matchAction(ev!.id, mid, { action: 'report', csv, winner: t!.winner });
      clearMatch(ev!.id, mid);
      router.push(`/e/${ev!.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  async function claim() {
    setBusy(true);
    try {
      await matchAction(ev!.id, mid, { action: 'claim' });
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Match not in a scoreable state on Challonge
  if (match.state === 'complete')
    return (
      <Notice back={`/e/${ev.id}`}>
        This match is already reported ({match.p1?.name} vs {match.p2?.name}, {match.scores}). Reopen it from the
        board if it needs fixing.
      </Notice>
    );
  if (match.state === 'pending' || !match.p1 || !match.p2)
    return <Notice back={`/e/${ev.id}`}>This match is still waiting on earlier results.</Notice>;

  const header = (
    <div className="flex items-center gap-3 px-4 py-2 text-sm">
      <Link href={`/e/${ev.id}`} className="text-zinc-400">← Board</Link>
      <span className="font-mono text-zinc-300">{match.identifier}</span>
      <span className="text-zinc-500">{roundLabel(match)}</span>
      <span className="text-zinc-500">
        · First to {state.rules.pointCap}
        {state.rules.setsToWin > 1 && `, best of ${state.rules.setsToWin * 2 - 1} sets`}
      </span>
      <div className="ml-auto"><PinStatus onChange={setCanWrite} /></div>
    </div>
  );

  if (!canWrite)
    return (
      <main className="min-h-dvh">
        {header}
        <p className="p-6 text-zinc-400">Enter the event PIN (top right) to score this match.</p>
      </main>
    );

  if (!match.underway && !started)
    return (
      <main className="min-h-dvh">
        {header}
        <div className="p-6 space-y-4 max-w-md">
          <p className="text-lg">
            <b>{match.p1.name}</b> vs <b>{match.p2.name}</b>
          </p>
          <button
            disabled={busy}
            onClick={claim}
            className="w-full rounded-xl bg-emerald-600 py-3 font-bold disabled:opacity-50"
          >
            {busy ? '…' : 'Start reffing this match'}
          </button>
          {err && <p className="text-red-400 text-sm">{err}</p>}
        </div>
      </main>
    );

  return (
    <main className="flex min-h-dvh flex-col select-none md:h-dvh">
      {header}

      <div className={`grid flex-1 grid-cols-1 gap-2 p-2 md:min-h-0 md:grid-cols-2 ${t.finished ? 'pb-36' : ''}`}>
        {sides.map((p) => {
          const score = p === 1 ? t.s1 : t.s2;
          const sets = p === 1 ? t.sets1 : t.sets2;
          const warns = p === 1 ? t.warn1 : t.warn2;
          const accent = p === 1 ? 'violet' : 'rose';
          return (
            <section
              key={p}
              className={`flex min-h-0 flex-col rounded-2xl p-3 ${p === 1 ? 'bg-violet-950/60' : 'bg-rose-950/60'} ${
                t.winner === p ? 'ring-4 ring-amber-400' : ''
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="truncate text-xl font-black">{players[p]!.name}</h2>
                <span className="shrink-0 text-xs text-amber-300">{warns > 0 && `⚠ ${warns} warning${warns > 1 ? 's' : ''}`}</span>
              </div>
              <div className="flex items-center justify-center gap-4 py-2">
                <span className="text-7xl md:text-8xl font-black tabular-nums leading-none">{score}</span>
                {state.rules.setsToWin > 1 && (
                  <div className="flex flex-col gap-1.5">
                    {Array.from({ length: state.rules.setsToWin }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-4 w-4 rounded-full ${i < sets ? 'bg-amber-400' : 'bg-zinc-700'}`}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2">
                {FINISHES.map((f) => (
                  <button
                    key={f}
                    disabled={t.finished}
                    onClick={() => record(p, f)}
                    className={`min-h-20 md:min-h-0 rounded-xl text-2xl font-black active:scale-95 transition disabled:opacity-30 ${
                      accent === 'violet' ? 'bg-violet-600 active:bg-violet-500' : 'bg-rose-600 active:bg-rose-500'
                    }`}
                  >
                    {SHORT[f]} <span className="text-base font-semibold opacity-75">+{POINTS[f]}</span>
                  </button>
                ))}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  disabled={t.finished}
                  onClick={() => record(p, 'Warning')}
                  className="rounded-lg bg-amber-900/70 py-2 text-sm font-semibold disabled:opacity-30"
                >
                  Warning
                </button>
                <button
                  disabled={t.finished}
                  onClick={() => record(p, 'Penalty')}
                  className="rounded-lg bg-red-900/80 py-2 text-sm font-semibold disabled:opacity-30"
                >
                  Penalty (+1 opp)
                </button>
              </div>
            </section>
          );
        })}
      </div>

      <footer className="sticky bottom-0 flex flex-wrap items-center gap-2 bg-zinc-950/95 p-2">
        <button onClick={undo} disabled={!started} className="rounded-lg bg-zinc-800 px-4 py-3 font-semibold disabled:opacity-30">
          Undo
        </button>
        <button onClick={redo} disabled={!state.redo.length} className="rounded-lg bg-zinc-800 px-4 py-3 disabled:opacity-30">
          Redo
        </button>
        <button onClick={() => update((s) => ({ ...s, swapped: !s.swapped }))} className="rounded-lg bg-zinc-800 px-4 py-3">
          Swap sides
        </button>
        <LastEvents events={state.events} names={{ 1: match.p1.name, 2: match.p2.name }} />
      </footer>

      {t.finished && t.winner && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-amber-400/40 bg-zinc-950 p-4 shadow-2xl">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-3">
            <div className="flex-1">
              <p className="text-sm text-zinc-400">Winner</p>
              <p className="text-2xl font-black">{players[t.winner]!.name}</p>
              <p className="font-mono text-sm text-zinc-400">
                Reports as {scoresCsv(t, state.rules).csv} ({match.p1.name} first)
              </p>
            </div>
            <button onClick={undo} className="rounded-xl bg-zinc-800 px-5 py-4 font-semibold">Undo last</button>
            <button
              onClick={submit}
              disabled={busy}
              className="rounded-xl bg-amber-500 px-6 py-4 text-lg font-black text-black disabled:opacity-50"
            >
              {busy ? 'Sending…' : 'Submit result'}
            </button>
            {err && <p className="w-full text-sm text-red-400">{err}</p>}
          </div>
        </div>
      )}
    </main>
  );
}

function LastEvents({ events, names }: { events: { player: 1 | 2; type: PointType }[]; names: Record<1 | 2, string> }) {
  const last = events.slice(-4).reverse();
  if (!last.length) return null;
  return (
    <div className="ml-auto flex gap-2 overflow-hidden text-xs text-zinc-400">
      {last.map((e, i) => (
        <span key={i} className={`whitespace-nowrap ${i === 0 ? 'text-zinc-200' : ''}`}>
          {SHORT[e.type]} {names[e.player].split(' ')[0]}
        </span>
      ))}
    </div>
  );
}

function Notice({ children, back }: { children: React.ReactNode; back: string }) {
  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <p>{children}</p>
      <Link href={back} className="text-violet-400 underline">Back to board</Link>
    </main>
  );
}
