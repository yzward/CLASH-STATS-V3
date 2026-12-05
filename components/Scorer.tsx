'use client';
import { ArrowLeftRight, Check, Redo2, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { POINTS, SHORT, scoresCsv, tally, type PointType, type Tally } from '@/lib/scoring';
import { getSignOffMode, setSignOffMode, type LocalMatch, type SignOffMode } from '@/lib/store';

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
  const t = useMemo(() => tally(m.events, m.rules), [m.events, m.rules]);
  const names = { 1: m.p1Name, 2: m.p2Name } as const;
  const sides: [1 | 2, 1 | 2] = m.swapped ? [2, 1] : [1, 2];
  const started = m.events.length > 0;
  const inProgress = started && !t.finished;

  // Keep the screen on while a match is open (refs put the phone down between launches).
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const grab = () => {
      if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {});
    };
    grab();
    document.addEventListener('visibilitychange', grab);
    return () => {
      document.removeEventListener('visibilitychange', grab);
      lock?.release().catch(() => {});
    };
  }, []);

  // Lets the header's back link ask before leaving a half-scored match.
  useEffect(() => {
    document.body.dataset.scoring = inProgress ? '1' : '';
    return () => {
      document.body.dataset.scoring = '';
    };
  }, [inProgress]);

  // Snapshot this device's sign-off setting when the match finishes.
  useEffect(() => {
    if (t.finished && !m.signOff) onChange({ ...m, signOff: { mode: getSignOffMode() } });
  }, [t.finished]); // eslint-disable-line react-hooks/exhaustive-deps
  const so = m.signOff;
  const needsPlayers = so?.mode === 'players' && (so.p1 === undefined || so.p2 === undefined);
  const disputed = so?.p1 === false || so?.p2 === false;

  const setNo = Math.min(t.setScores.length + 1, m.rules.setsToWin * 2 - 1);

  function record(player: 1 | 2, type: PointType) {
    if (t.finished) return;
    navigator.vibrate?.(15);
    onChange({ ...m, events: [...m.events, { player, type, at: Date.now() }], redo: [] });
  }
  const undo = () =>
    m.events.length &&
    onChange({ ...m, events: m.events.slice(0, -1), redo: [m.events[m.events.length - 1], ...m.redo], finishedAt: null, signOff: undefined });
  const redo = () => m.redo.length && onChange({ ...m, events: [...m.events, m.redo[0]], redo: m.redo.slice(1) });

  return (
    <main className="flex h-dvh flex-col overflow-hidden select-none">
      {header}

      <div className="relative grid min-h-0 flex-1 grid-cols-1 grid-rows-2 gap-2 px-2 pb-2 md:grid-cols-2 md:grid-rows-1 md:gap-3 md:px-3 md:pb-3 short:grid-cols-2 short:grid-rows-1">
        {sides.map((p, idx) => {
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

              {/* side by side: [score] Name || Name [score]; stacked on a phone: Name [score] */}
              <div className={`relative flex items-center gap-3 compact:gap-2.5 ${idx === 1 ? 'md:[direction:rtl] short:[direction:rtl]' : ''}`}>
                <span
                  className={`flex shrink-0 items-start font-display text-6xl max-md:order-last short:order-none font-black italic tabular-nums leading-none [direction:ltr] md:text-8xl compact:text-6xl ${
                    won ? `${tone.text} ${tone.glow}` : 'text-white'
                  }`}
                >
                  {score}
                  {m.rules.setsToWin > 1 && (
                    <span className="ml-1.5 inline-flex flex-col gap-1" title={`${sets} set(s)`}>
                      {Array.from({ length: m.rules.setsToWin }).map((_, i) => (
                        <span key={i} className={`h-2 w-2 rounded-full border md:h-3 md:w-3 compact:h-2 compact:w-2 ${i < sets ? `${tone.bar} border-transparent` : 'border-border bg-white/5'}`} />
                      ))}
                    </span>
                  )}
                </span>
                <div className="min-w-0 rounded-xl border border-border bg-black/60 [direction:ltr] px-3 py-2 backdrop-blur compact:py-1.5">
                  <p className="label !text-[9px]">{p === 1 ? 'Player 1' : 'Player 2'}</p>
                  <p className="truncate text-base font-black uppercase tracking-tight sm:text-lg md:text-2xl compact:text-lg">{names[p]}</p>
                </div>
                <div className="ms-auto flex shrink-0 flex-col gap-1 sm:flex-row" title={`${warns} warning(s), ${pens} penalty(s)`}>
                  {([['WRN', warns, 'border-amber-500/40 text-amber-400', 'bg-amber-500/15'], ['PEN', pens, 'border-orange-500/40 text-orange-400', 'bg-orange-500/15']] as const).map(
                    ([k, n, c, bg]) => (
                      <span key={k} className={`rounded-md border px-1.5 py-0.5 [direction:ltr] text-[10px] font-black tracking-widest tabular-nums ${c} ${n ? bg : 'opacity-35'}`}>
                        {k} {n}
                      </span>
                    ),
                  )}
                </div>
              </div>

              <div className="relative mt-4 grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2 compact:mt-2">
                {FINISHES.map((f) => (
                  <button
                    key={f.type}
                    disabled={t.finished}
                    onClick={() => record(p, f.type)}
                    className={`group relative flex min-h-0 [direction:ltr] flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border-2 font-black shadow-lg transition active:scale-[0.97] disabled:opacity-25 compact:gap-0.5 ${tone.btn}`}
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
                  onClick={() => record(p, 'Warning')}
                  className="rounded-xl border-2 border-amber-500/30 [direction:ltr] bg-amber-500/10 py-2.5 text-xs font-black uppercase tracking-widest text-amber-500 compact:py-2 transition active:scale-[0.97] disabled:opacity-25"
                >
                  Warning
                </button>
                <button
                  disabled={t.finished}
                  onClick={() => record(p, 'Penalty')}
                  className="rounded-xl border-2 border-orange-500/30 [direction:ltr] bg-orange-500/10 py-2.5 text-xs font-black uppercase tracking-widest text-orange-500 compact:py-2 transition active:scale-[0.97] disabled:opacity-25"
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
            {needsPlayers ? (
              <div className="w-full space-y-2 rounded-xl border border-yellow-500/30 bg-yellow-500/[0.06] p-3">
                <p className="text-sm font-black italic">Do you accept this result?</p>
                <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
                  {sides.map((p, i) => {
                    const v = p === 1 ? so?.p1 : so?.p2;
                    const set = (ok: boolean) => onChange({ ...m, signOff: { ...so!, [p === 1 ? 'p1' : 'p2']: ok } });
                    return (
                      <div key={p} className={`flex items-center gap-2 ${i === 1 ? 'border-t border-yellow-500/25 pt-2 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0' : ''}`}>
                        <span className={`min-w-0 flex-1 truncate font-bold ${TONE[p].text}`}>{names[p]}</span>
                        <button onClick={() => set(true)} className={`btn !px-4 !py-2.5 ${v === true ? 'bg-green-500 text-black' : 'btn-ghost'}`}><Check size={16} /> Yes</button>
                        <button onClick={() => set(false)} className={`btn !px-4 !py-2.5 ${v === false ? 'bg-red-500 text-white' : 'btn-ghost'}`}><X size={16} /> No</button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                {so?.mode === 'players' && (
                  <p className={`w-full text-xs font-semibold ${disputed ? 'text-red-300' : 'text-green-300'}`}>
                    {disputed
                      ? `Disputed by ${[so.p1 === false && m.p1Name, so.p2 === false && m.p2Name].filter(Boolean).join(' and ')}. Undo to fix it, or submit and an organiser decides.`
                      : 'Both players accepted.'}{' '}
                    <button className="underline" onClick={() => onChange({ ...m, signOff: { mode: 'players' } })}>Ask again</button>
                  </p>
                )}
                {so?.mode === 'admin' && <p className="w-full text-xs font-semibold text-yellow-300">An organiser accepts this result before it counts for stats.</p>}
                {finishPanel(t, scoresCsv(t, m.rules).csv)}
              </>
            )}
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
                } ${i === 0 ? '' : 'opacity-50'} ${i > 0 ? 'max-sm:hidden' : ''}`}
              >
                {SHORT[e.type]} · {names[e.player].split(' ')[0]}
              </span>
            ))}
          </div>
        </footer>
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
      <a
        href={back}
        onClick={(e) => {
          if (document.body.dataset.scoring === '1' && !confirm('Leave this match? The score so far stays saved on this device.')) e.preventDefault();
        }}
        className="label shrink-0 hover:text-white"
      >
        ← {backLabel}
      </a>
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap">{info}</div>
      {right && <div className="ml-auto shrink-0 max-md:hidden">{right}</div>}
    </div>
  );
}

const SIGNOFF: { v: SignOffMode; label: string }[] = [
  { v: 'off', label: 'Ref' },
  { v: 'players', label: 'Players' },
  { v: 'admin', label: 'Organiser' },
];

/** Who accepts a result on this device: the ref alone, both players on the device, or an organiser later. */
export function SignOffPicker({ value, onChange }: { value: SignOffMode; onChange: (v: SignOffMode) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="label">Result accepted by</span>
      <div className="inline-flex rounded-xl border border-border bg-card p-1">
        {SIGNOFF.map((o) => (
          <button type="button" key={o.v} onClick={() => onChange(o.v)}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-[10px] font-black uppercase tracking-widest transition ${o.v === value ? 'bg-primary text-white shadow shadow-primary/30' : 'text-muted hover:text-white'}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** SignOffPicker bound to this device's saved setting. */
export function SignOffSetting() {
  const [v, setV] = useState<SignOffMode | null>(null);
  useEffect(() => setV(getSignOffMode()), []);
  if (!v) return null;
  return <SignOffPicker value={v} onChange={(x) => { setV(x); setSignOffMode(x); }} />;
}
