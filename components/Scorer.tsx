'use client';
import { ArrowLeftRight, Redo2, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FOUL_REASONS, POINTS, SHORT, scoresCsv, tally, type PointType, type Tally } from '@/lib/scoring';
import type { LocalMatch } from '@/lib/store';

const FINISHES: { type: PointType; name: string }[] = [
  { type: 'Xtreme', name: 'Xtreme' },
  { type: 'Over', name: 'Over' },
  { type: 'Burst', name: 'Burst' },
  { type: 'Spin', name: 'Spin' },
];

const TONE = {
  1: {
    ring: 'ring-primary/60',
    text: 'text-accent',
    glow: 'drop-shadow-[0_0_24px_rgba(168,85,247,0.45)]',
    btn: 'border-primary/30 bg-primary/5 text-accent shadow-primary/10 hover:bg-primary/15 active:bg-primary/25',
    bar: 'bg-primary',
    tint: 'from-primary/10',
  },
  2: {
    ring: 'ring-p2/60',
    text: 'text-red-400',
    glow: 'drop-shadow-[0_0_24px_rgba(239,68,68,0.45)]',
    btn: 'border-p2/30 bg-p2/5 text-red-400 shadow-p2/10 hover:bg-p2/15 active:bg-p2/25',
    bar: 'bg-p2',
    tint: 'from-p2/10',
  },
} as const;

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
  const [foul, setFoul] = useState<{ player: 1 | 2; type: 'Warning' | 'Penalty' } | null>(null);
  const t = useMemo(() => tally(m.events, m.rules), [m.events, m.rules]);
  const names = { 1: m.p1Name, 2: m.p2Name } as const;
  const sides: [1 | 2, 1 | 2] = m.swapped ? [2, 1] : [1, 2];
  const started = m.events.length > 0;
  const setNo = Math.min(t.setScores.length + 1, m.rules.setsToWin * 2 - 1);

  function record(player: 1 | 2, type: PointType, reason?: string) {
    if (t.finished) return;
    navigator.vibrate?.(15);
    onChange({ ...m, events: [...m.events, { player, type, at: Date.now(), ...(reason && { reason }) }], redo: [] });
  }
  const undo = () =>
    m.events.length &&
    onChange({ ...m, events: m.events.slice(0, -1), redo: [m.events[m.events.length - 1], ...m.redo], finishedAt: null });
  const redo = () => m.redo.length && onChange({ ...m, events: [...m.events, m.redo[0]], redo: m.redo.slice(1) });

  return (
    <main className="flex h-dvh flex-col overflow-hidden select-none">
      {header}

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-2 gap-2 px-2 pb-2 md:grid-cols-2 md:grid-rows-1 md:gap-3 md:px-3 md:pb-3 short:grid-cols-2 short:grid-rows-1">
        {sides.map((p) => {
          const tone = TONE[p];
          const score = p === 1 ? t.s1 : t.s2;
          const sets = p === 1 ? t.sets1 : t.sets2;
          const warns = p === 1 ? t.warn1 : t.warn2;
          const pens = t.finishes[p].Penalty;
          const won = t.winner === p;
          return (
            <section
              key={p}
              className={`relative flex min-h-0 flex-col overflow-hidden rounded-3xl border border-border bg-card bg-gradient-to-b ${tone.tint} to-transparent p-4 compact:rounded-2xl compact:p-2.5 transition ${
                won ? `ring-4 ${tone.ring}` : ''
              }`}
            >
              {/* ghost score behind everything, like the original V3 scorer */}
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[14rem] font-black leading-none opacity-[0.025]">
                {score}
              </span>

              <div className="relative flex items-center justify-between gap-3">
                <div className="min-w-0 rounded-xl border border-border bg-black/60 px-3 py-2 backdrop-blur compact:py-1.5">
                  <p className="label !text-[9px]">{p === 1 ? 'Player 1' : 'Player 2'}</p>
                  <p className="truncate text-base font-black uppercase tracking-tight sm:text-lg">{names[p]}</p>
                </div>
                <div className="flex shrink-0 flex-col gap-1 sm:flex-row" title={`${warns} warning(s), ${pens} penalty(s)`}>
                  {([['WRN', warns, 'border-amber-500/40 text-amber-400', 'bg-amber-500/15'], ['PEN', pens, 'border-orange-500/40 text-orange-400', 'bg-orange-500/15']] as const).map(
                    ([k, n, c, bg]) => (
                      <span key={k} className={`rounded-md border px-1.5 py-0.5 text-[10px] font-black tracking-widest tabular-nums ${c} ${n ? bg : 'opacity-35'}`}>
                        {k} {n}
                      </span>
                    ),
                  )}
                </div>
                {/* phones: score sits in the name row so the buttons get the height */}
                <span
                  className={`ml-auto hidden font-display text-6xl font-black italic tabular-nums leading-none compact:block ${
                    won ? `${tone.text} ${tone.glow}` : 'text-white'
                  }`}
                >
                  {score}
                  {m.rules.setsToWin > 1 && (
                    <span className="ml-1.5 inline-flex flex-col gap-1 align-top" title={`${sets} set(s)`}>
                      {Array.from({ length: m.rules.setsToWin }).map((_, i) => (
                        <span key={i} className={`h-2 w-2 rounded-full border ${i < sets ? `${tone.bar} border-transparent` : 'border-border bg-white/5'}`} />
                      ))}
                    </span>
                  )}
                </span>
              </div>

              <div className="relative flex items-center justify-center gap-5 py-3 compact:hidden">
                <span
                  className={`font-display text-8xl font-black italic tabular-nums leading-none transition md:text-9xl ${
                    won ? `${tone.text} ${tone.glow} scale-110` : 'text-white'
                  }`}
                >
                  {score}
                </span>
                {m.rules.setsToWin > 1 && (
                  <div className="flex flex-col items-center gap-1.5">
                    {Array.from({ length: m.rules.setsToWin }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-3.5 w-3.5 rounded-full border ${
                          i < sets ? `${tone.bar} border-transparent shadow-[0_0_10px_currentColor]` : 'border-border bg-white/5'
                        }`}
                      />
                    ))}
                    <span className="label !text-[8px]">Sets</span>
                  </div>
                )}
              </div>

              <div className="relative mt-0 grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2 compact:mt-2">
                {FINISHES.map((f) => (
                  <button
                    key={f.type}
                    disabled={t.finished}
                    onClick={() => record(p, f.type)}
                    className={`group relative flex min-h-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border-2 font-black shadow-lg transition active:scale-[0.97] disabled:opacity-25 compact:gap-0.5 ${tone.btn}`}
                  >
                    <span className="text-[10px] uppercase tracking-widest opacity-80 short:hidden">{f.name}</span>
                    <span className="text-3xl leading-none text-white md:text-4xl compact:text-3xl">
                      {SHORT[f.type]}
                    </span>
                    <span className="text-sm leading-none">+{POINTS[f.type]}</span>
                    <span className={`absolute bottom-0 left-0 h-1 w-full origin-left scale-x-0 transition group-active:scale-x-100 ${tone.bar}`} />
                  </button>
                ))}
              </div>
              <div className="relative mt-2 grid grid-cols-2 gap-2">
                <button
                  disabled={t.finished}
                  onClick={() => setFoul({ player: p, type: 'Warning' })}
                  className="rounded-xl border-2 border-amber-500/30 bg-amber-500/10 py-2.5 text-xs font-black uppercase tracking-widest text-amber-500 compact:py-2 transition active:scale-[0.97] disabled:opacity-25"
                >
                  Warning
                </button>
                <button
                  disabled={t.finished}
                  onClick={() => setFoul({ player: p, type: 'Penalty' })}
                  className="rounded-xl border-2 border-orange-500/30 bg-orange-500/10 py-2.5 text-xs font-black uppercase tracking-widest text-orange-500 compact:py-2 transition active:scale-[0.97] disabled:opacity-25"
                >
                  Penalty <span className="opacity-70">+1 opp</span>
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {t.finished && t.winner ? (
        <div className="shrink-0 border-t border-primary/30 bg-black/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_rgba(124,58,237,0.2)] backdrop-blur compact:px-3 compact:py-2.5">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 compact:gap-2 max-sm:[&>button]:flex-1">
            <div className="min-w-0 flex-1 max-sm:basis-full">
              <p className="label">Winner</p>
              <p className="truncate font-display text-3xl font-black italic compact:text-2xl">{names[t.winner]}</p>
              <p className="font-mono text-xs text-muted">
                {scoresCsv(t, m.rules).csv} · {m.p1Name} first
              </p>
            </div>
            <button onClick={undo} className="btn btn-ghost py-4 compact:py-3">
              <Undo2 size={16} /> Undo last
            </button>
            {finishPanel(t, scoresCsv(t, m.rules).csv)}
          </div>
        </div>
      ) : (
        <footer className="flex shrink-0 items-center gap-2 border-t border-border bg-black/90 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur">
          <button onClick={undo} disabled={!started} className="btn btn-ghost max-sm:px-3">
            <Undo2 size={16} /> <span className="max-sm:hidden">Undo</span>
          </button>
          <button onClick={redo} disabled={!m.redo.length} className="btn btn-ghost max-sm:px-3">
            <Redo2 size={16} /> <span className="max-sm:hidden">Redo</span>
          </button>
          <button onClick={() => onChange({ ...m, swapped: !m.swapped })} className="btn btn-ghost max-sm:px-3">
            <ArrowLeftRight size={16} /> <span className="max-sm:hidden">Swap</span>
          </button>
          {m.rules.setsToWin > 1 && <span className="label ml-1">Set {setNo}</span>}
          <div className="ml-auto flex min-w-0 justify-end gap-1.5 overflow-hidden">
            {m.events.slice(-5).reverse().map((e, i) => (
              <span
                key={i}
                className={`whitespace-nowrap rounded-lg border px-2 py-1 text-[10px] font-black tracking-widest ${
                  e.player === 1 ? 'border-primary/30 text-accent' : 'border-p2/30 text-red-400'
                } ${i === 0 ? '' : 'opacity-50'} ${i > 1 ? 'max-sm:hidden' : ''}`}
              >
                {SHORT[e.type]} · {names[e.player].split(' ')[0]}
              </span>
            ))}
          </div>
        </footer>
      )}
      {foul && (
        <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center" onClick={() => setFoul(null)}>
          <div className="card w-full max-w-md p-4" onClick={(e) => e.stopPropagation()}>
            <p className="label">{foul.type === 'Penalty' ? 'Penalty · +1 to opponent' : 'Warning'}</p>
            <p className="mb-3 font-display text-2xl font-black italic">{names[foul.player]}</p>
            <div className="grid grid-cols-2 gap-2">
              {FOUL_REASONS.map((r) => (
                <button
                  key={r}
                  onClick={() => { record(foul.player, foul.type, r); setFoul(null); }}
                  className={`btn py-4 ${foul.type === 'Penalty' ? 'border-2 border-orange-500/30 bg-orange-500/10 text-orange-400' : 'border-2 border-amber-500/30 bg-amber-500/10 text-amber-400'}`}
                >
                  {r}
                </button>
              ))}
              <button onClick={() => { record(foul.player, foul.type); setFoul(null); }} className="btn btn-ghost py-4">
                No reason
              </button>
            </div>
            <button onClick={() => setFoul(null)} className="btn mt-2 w-full text-muted">Cancel</button>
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
  const seg = (opts: number[], cur: number, label: (v: number) => React.ReactNode, set: (v: number) => void) => (
    <div className="inline-flex rounded-xl border border-border bg-card p-1">
      {opts.map((o) => (
        <button
          type="button"
          key={o}
          onClick={() => set(o)}
          className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[10px] font-black uppercase tracking-widest transition ${
            o === cur ? 'bg-primary text-white shadow shadow-primary/30' : 'text-muted hover:text-white'
          }`}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="label sm:hidden">First to</span>
      {seg([3, 4, 5, 7], value.pointCap, (v) => <><span className="max-sm:hidden">First to </span>{v}</>, (v) => onChange({ ...value, pointCap: v }))}
      {seg([1, 2], value.setsToWin, (v) => (v === 1 ? '1 set' : 'Best of 3'), (v) => onChange({ ...value, setsToWin: v }))}
    </div>
  );
}

/** Thin bar above the scorer: back link, match info, right slot. */
export function ScorerHeader({ back, backLabel, info, right }: { back: string; backLabel: string; info: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-3 px-4 py-3 compact:gap-2 compact:px-3 compact:py-2">
      <a href={back} className="label shrink-0 hover:text-white">← {backLabel}</a>
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap">{info}</div>
      {right && <div className="ml-auto shrink-0 max-md:hidden">{right}</div>}
    </div>
  );
}
