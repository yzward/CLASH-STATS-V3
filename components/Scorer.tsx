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
  1: { text: 'text-accent', bar: 'bg-primary', btn: 'border-primary/40 bg-primary/[0.07] text-accent hover:bg-primary/15 active:bg-primary/25' },
  2: { text: 'text-red-400', bar: 'bg-p2', btn: 'border-p2/40 bg-p2/[0.07] text-red-400 hover:bg-p2/15 active:bg-p2/25' },
} as const;

/** Tablet scoring surface. Pure UI: the caller persists `m` and decides what "finish" does. */
export function Scorer({
  m,
  onChange,
  header,
  finishPanel,
  signOffMode,
}: {
  m: LocalMatch;
  onChange: (m: LocalMatch) => void;
  header: React.ReactNode;
  finishPanel: (t: Tally, csv: string) => React.ReactNode;
  /** The event's "result accepted by" setting. Without it (offline), this device's setting. */
  signOffMode?: SignOffMode;
}) {
  const [restart, setRestart] = useState(false);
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

  // Snapshot the sign-off setting when the match finishes. If the organiser changes it before
  // anyone has answered, follow the change.
  useEffect(() => {
    if (!t.finished) return;
    const mode = signOffMode ?? getSignOffMode();
    const unanswered = m.signOff && m.signOff.p1 === undefined && m.signOff.p2 === undefined;
    if (!m.signOff || (unanswered && m.signOff.mode !== mode)) onChange({ ...m, signOff: { mode } });
  }, [t.finished, signOffMode]); // eslint-disable-line react-hooks/exhaustive-deps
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
    <main className="flex h-dvh flex-col overflow-hidden select-none [touch-action:pan-x_pan-y]">
      {header}

      {/* Scoreboard + court layout: one column per player (left/right follows Swap).
          Phone portrait: a scoreboard band on top of each column and the finishes stacked.
          Landscape / tablet: the same band, finishes in a 2x2 grid. Nothing on this surface is under 13px. */}
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 px-[max(0.5rem,env(safe-area-inset-left))] pb-2 pr-[max(0.5rem,env(safe-area-inset-right))] md:gap-3 md:pb-3">
        {sides.map((p, idx) => {
          const tone = TONE[p];
          // The bracket and stats only ever get points up to the cap, so that's the big number.
          // The true total (e.g. an Xtreme at 4 in a first to 5 = 7) is shown small beside it.
          const raw = p === 1 ? t.s1 : t.s2;
          const score = Math.min(raw, m.rules.pointCap);
          const sets = p === 1 ? t.sets1 : t.sets2;
          const warns = p === 1 ? t.warn1 : t.warn2;
          const pens = t.finishes[p].Penalty;
          const won = t.winner === p;
          const right = idx === 1;
          return (
            <section key={p} className="flex min-h-0 flex-col gap-2">
              <div
                className={`flex items-center gap-3 rounded-2xl ${tone.bar} px-3 py-2.5 text-white shadow-lg transition md:px-4 ${right ? 'flex-row-reverse text-right' : ''} ${
                  won ? 'ring-4 ring-yellow-400 ring-offset-2 ring-offset-background' : ''
                }`}
              >
                <span className="font-display text-6xl font-black italic leading-none tabular-nums md:text-7xl short:text-5xl">{score}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-black md:text-xl">{names[p]}</p>
                  <div className={`mt-1.5 flex flex-wrap items-center gap-1 ${right ? 'justify-end' : ''}`} aria-label={`${score} of ${m.rules.pointCap}`}>
                    {m.rules.setsToWin > 1 &&
                      Array.from({ length: m.rules.setsToWin }).map((_, i) => (
                        <span key={`s${i}`} className={`h-3 w-3 rounded-full border-2 border-white ${i < sets ? 'bg-white' : ''}`} title="Sets won" />
                      ))}
                    {m.rules.setsToWin > 1 && <span className="w-1" />}
                    {Array.from({ length: m.rules.pointCap }).map((_, i) => (
                      <span key={i} className={`h-1.5 w-3.5 rounded-full md:w-5 ${i < score ? 'bg-white' : 'bg-white/30'}`} />
                    ))}
                  </div>
                  {(warns > 0 || pens > 0 || raw > score) && (
                    <p className="mt-1 text-[13px] font-semibold leading-none opacity-90">
                      {[raw > score && `true score ${raw}`, warns && `${warns} warn`, pens && `${pens} pen`].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-4 gap-2 md:grid-cols-2 md:grid-rows-2 short:grid-cols-2 short:grid-rows-2">
                {FINISHES.map((f) => (
                  <button
                    key={f.type}
                    disabled={t.finished}
                    onClick={() => record(p, f.type)}
                    aria-label={`${f.name} for ${names[p]}, plus ${POINTS[f.type]}`}
                    className={`flex min-h-14 flex-col justify-center rounded-2xl border-2 px-3 text-left shadow-sm transition active:scale-[0.97] disabled:opacity-30 short:min-h-12 md:px-4 ${tone.btn} ${right ? 'items-end text-right' : 'items-start'}`}
                  >
                    <span className="font-display text-3xl font-black italic leading-none text-ink md:text-4xl lg:text-6xl short:text-2xl">{SHORT[f.type]}</span>
                    <span className="mt-1 text-[13px] font-bold leading-none lg:text-base">{f.name} +{POINTS[f.type]}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={t.finished}
                  onClick={() => record(p, 'Warning')}
                  className="min-h-12 rounded-xl border-2 border-amber-500/50 bg-amber-500/10 text-[13px] font-bold text-amber-500 transition active:scale-[0.97] disabled:opacity-30 short:min-h-11"
                >
                  Warning
                </button>
                <button
                  disabled={t.finished}
                  onClick={() => record(p, 'Penalty')}
                  title="Penalty: +1 to the opponent"
                  className="min-h-12 rounded-xl border-2 border-orange-500/50 bg-orange-500/10 text-[13px] font-bold text-orange-500 transition active:scale-[0.97] disabled:opacity-30 short:min-h-11"
                >
                  Penalty<span className="max-md:hidden short:inline"> +1 opp</span>
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {t.finished && t.winner ? (
        <div className="shrink-0 border-t border-primary/30 bg-background/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_rgba(124,58,237,0.2)] backdrop-blur compact:px-3 compact:py-2.5">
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
            <button
              onClick={() => {
                if (!restart) return setRestart(true);
                setRestart(false);
                onChange({ ...m, events: [], redo: [], finishedAt: null, signOff: undefined, startedAt: new Date().toISOString() });
              }}
              onBlur={() => setRestart(false)}
              className={`btn py-4 compact:py-3 ${restart ? 'border border-red-500/40 bg-red-500/15 text-red-400' : 'btn-ghost'}`}
            >
              {restart ? 'Clear all points?' : 'Start over'}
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
                <label className="w-full">
                  <span className="label !text-[13px]">Notes for the organiser (optional, goes in the Excel export)</span>
                  <textarea
                    value={m.refNote ?? ''}
                    maxLength={300}
                    rows={2}
                    onChange={(e) => onChange({ ...m, refNote: e.target.value })}
                    placeholder="e.g. replayed a launch, part broke in set 2"
                    className="field mt-1 min-h-12 text-[15px]"
                  />
                </label>
                {finishPanel(t, scoresCsv(t, m.rules).csv)}
              </>
            )}
          </div>
        </div>
      ) : (
        <footer className="flex shrink-0 items-center gap-2 border-t border-border bg-background/90 px-[max(0.75rem,env(safe-area-inset-left))] py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur [&_.btn]:min-h-12 [&_.btn]:text-[13px]">
          <button onClick={undo} disabled={!started} aria-label="Undo" className="btn btn-ghost max-sm:px-3.5">
            <Undo2 size={16} /> <span className="max-sm:hidden">Undo</span>
          </button>
          <button onClick={redo} disabled={!m.redo.length} aria-label="Redo" className="btn btn-ghost max-sm:px-3.5">
            <Redo2 size={16} /> <span className="max-sm:hidden">Redo</span>
          </button>
          <button onClick={() => onChange({ ...m, swapped: !m.swapped })} aria-label="Swap sides" className="btn btn-ghost max-sm:px-3.5">
            <ArrowLeftRight size={16} /> <span className="max-sm:hidden">Swap</span>
          </button>
          {m.rules.setsToWin > 1 && <span className="ml-1 text-[13px] font-bold text-muted">Set {setNo}</span>}
          <div className="ml-auto flex min-w-0 justify-end gap-1.5 overflow-hidden">
            {m.events.slice(-5).reverse().map((e, i) => (
              <span
                key={i}
                className={`whitespace-nowrap rounded-lg border px-2 py-1.5 text-[13px] font-bold ${
                  e.player === 1 ? 'border-primary/30 text-accent' : 'border-p2/30 text-red-400'
                } ${i === 0 ? '' : 'opacity-50'} ${i > 0 ? 'max-md:hidden' : ''}`}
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
          className={`whitespace-nowrap min-h-10 rounded-lg px-3 py-2 text-[13px] font-black uppercase tracking-wide transition ${
            o === cur ? 'bg-primary text-white shadow shadow-primary/30' : 'text-muted hover:text-ink'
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
    <div className="flex shrink-0 items-center gap-3 px-[max(1rem,env(safe-area-inset-left))] py-2 pr-[max(1rem,env(safe-area-inset-right))] compact:gap-2">
      <a
        href={back}
        onClick={(e) => {
          if (document.body.dataset.scoring === '1' && !confirm('Leave this match? The score so far stays saved on this device.')) e.preventDefault();
        }}
        className="shrink-0 py-2 text-[13px] font-bold text-muted hover:text-ink"
      >
        ← {backLabel}
      </a>
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap [&_.label]:text-[13px] [&_.label]:tracking-normal [&_.label]:normal-case [&>span:not(.font-display)]:text-[13px]">{info}</div>
      {right && <div className="ml-auto shrink-0 max-md:hidden [&_span]:text-[13px]">{right}</div>}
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
            className={`whitespace-nowrap min-h-10 rounded-lg px-3 py-2 text-[13px] font-black uppercase tracking-wide transition ${o.v === value ? 'bg-primary text-white shadow shadow-primary/30' : 'text-muted hover:text-ink'}`}>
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
