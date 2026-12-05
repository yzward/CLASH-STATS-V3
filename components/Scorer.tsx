'use client';
import { useMemo } from 'react';
import { POINTS, SHORT, scoresCsv, tally, type PointType, type Tally } from '@/lib/scoring';
import type { LocalMatch } from '@/lib/store';

const FINISHES: PointType[] = ['Xtreme', 'Over', 'Burst', 'Spin'];

/** Tablet scoring surface. Pure UI: the caller persists `m` and decides what "finish" does. */
export function Scorer({
  m,
  onChange,
  header,
  finishPanel,
}: {
  m: LocalMatch;
  onChange: (m: LocalMatch) => void;
  header: React.ReactNode;
  finishPanel: (t: Tally, csv: string) => React.ReactNode;
}) {
  const t = useMemo(() => tally(m.events, m.rules), [m.events, m.rules]);
  const names = { 1: m.p1Name, 2: m.p2Name } as const;
  const sides: [1 | 2, 1 | 2] = m.swapped ? [2, 1] : [1, 2];
  const started = m.events.length > 0;

  function record(player: 1 | 2, type: PointType) {
    if (t.finished) return;
    navigator.vibrate?.(15);
    onChange({ ...m, events: [...m.events, { player, type, at: Date.now() }], redo: [] });
  }
  const undo = () =>
    m.events.length &&
    onChange({ ...m, events: m.events.slice(0, -1), redo: [m.events[m.events.length - 1], ...m.redo], finishedAt: null });
  const redo = () => m.redo.length && onChange({ ...m, events: [...m.events, m.redo[0]], redo: m.redo.slice(1) });

  return (
    <main className="flex min-h-dvh flex-col select-none md:h-dvh">
      {header}

      <div className={`grid flex-1 grid-cols-1 gap-2 p-2 md:min-h-0 md:grid-cols-2 ${t.finished ? 'pb-40' : ''}`}>
        {sides.map((p) => {
          const score = p === 1 ? t.s1 : t.s2;
          const sets = p === 1 ? t.sets1 : t.sets2;
          const warns = p === 1 ? t.warn1 : t.warn2;
          const violet = p === 1;
          return (
            <section
              key={p}
              className={`flex min-h-0 flex-col rounded-2xl p-3 ${violet ? 'bg-violet-950/60' : 'bg-rose-950/60'} ${
                t.winner === p ? 'ring-4 ring-amber-400' : ''
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="truncate text-xl font-black">{names[p]}</h2>
                <span className="shrink-0 text-xs text-amber-300">
                  {warns > 0 && `⚠ ${warns} warning${warns > 1 ? 's' : ''}`}
                </span>
              </div>
              <div className="flex items-center justify-center gap-4 py-2">
                <span className="text-7xl font-black tabular-nums leading-none md:text-8xl">{score}</span>
                {m.rules.setsToWin > 1 && (
                  <div className="flex flex-col gap-1.5">
                    {Array.from({ length: m.rules.setsToWin }).map((_, i) => (
                      <span key={i} className={`h-4 w-4 rounded-full ${i < sets ? 'bg-amber-400' : 'bg-zinc-700'}`} />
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
                    className={`min-h-20 rounded-xl text-2xl font-black transition active:scale-95 disabled:opacity-30 md:min-h-0 ${
                      violet ? 'bg-violet-600 active:bg-violet-500' : 'bg-rose-600 active:bg-rose-500'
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
        <button onClick={redo} disabled={!m.redo.length} className="rounded-lg bg-zinc-800 px-4 py-3 disabled:opacity-30">
          Redo
        </button>
        <button onClick={() => onChange({ ...m, swapped: !m.swapped })} className="rounded-lg bg-zinc-800 px-4 py-3">
          Swap sides
        </button>
        <div className="ml-auto flex gap-2 overflow-hidden text-xs text-zinc-400">
          {m.events.slice(-4).reverse().map((e, i) => (
            <span key={i} className={`whitespace-nowrap ${i === 0 ? 'text-zinc-200' : ''}`}>
              {SHORT[e.type]} {names[e.player].split(' ')[0]}
            </span>
          ))}
        </div>
      </footer>

      {t.finished && t.winner && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-amber-400/40 bg-zinc-950 p-4 shadow-2xl">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-3">
            <div className="flex-1">
              <p className="text-sm text-zinc-400">Winner</p>
              <p className="text-2xl font-black">{names[t.winner]}</p>
              <p className="font-mono text-sm text-zinc-400">
                {scoresCsv(t, m.rules).csv} ({m.p1Name} first)
              </p>
            </div>
            <button onClick={undo} className="rounded-xl bg-zinc-800 px-5 py-4 font-semibold">
              Undo last
            </button>
            {finishPanel(t, scoresCsv(t, m.rules).csv)}
          </div>
        </div>
      )}
    </main>
  );
}

export function RulesPicker({
  value,
  onChange,
}: {
  value: { pointCap: number; setsToWin: number };
  onChange: (v: { pointCap: number; setsToWin: number }) => void;
}) {
  const seg = (opts: number[], cur: number, label: (v: number) => string, set: (v: number) => void) => (
    <div className="inline-flex rounded-lg bg-zinc-900 p-0.5">
      {opts.map((o) => (
        <button
          type="button"
          key={o}
          onClick={() => set(o)}
          className={`rounded-md px-2.5 py-1 text-xs ${o === cur ? 'bg-zinc-700 text-white' : 'text-zinc-400'}`}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
  return (
    <div className="flex flex-wrap gap-2">
      {seg([3, 4, 5, 7], value.pointCap, (v) => `First to ${v}`, (v) => onChange({ ...value, pointCap: v }))}
      {seg([1, 2], value.setsToWin, (v) => (v === 1 ? '1 set' : 'Best of 3'), (v) => onChange({ ...value, setsToWin: v }))}
    </div>
  );
}
