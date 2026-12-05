'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { RulesPicker } from '@/components/Scorer';
import { download, finishesCsv, matchesCsv } from '@/lib/csv';
import { tally, type MatchRules } from '@/lib/scoring';
import { allMatches, getDeviceRules, getRefName, onStoreChange, putMatch, removeMatch, saveDeviceRules, setRefName, type LocalMatch } from '@/lib/store';

export default function Offline() {
  const router = useRouter();
  const [list, setList] = useState<LocalMatch[]>([]);
  const [ref, setRef] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [label, setLabel] = useState('');
  const [rules, setRules] = useState<MatchRules | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    const load = () => setList(allMatches());
    load();
    setRef(getRefName());
    setRules(getDeviceRules('offline'));
    return onStoreChange(load);
  }, []);

  function start(e: React.FormEvent) {
    e.preventDefault();
    if (!p1.trim() || !p2.trim() || !ref.trim() || !rules) return;
    setRefName(ref.trim());
    const localId = `off-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    putMatch({
      localId, mode: 'offline', label: label.trim(), p1Name: p1.trim(), p2Name: p2.trim(), refName: ref.trim(),
      rules, events: [], redo: [], swapped: false, startedAt: new Date().toISOString(), finishedAt: null,
      pushed: false, statsSaved: false,
    });
    router.push(`/offline/match?id=${localId}`);
  }

  const today = new Date().toDateString();
  const todays = list.filter((m) => new Date(m.startedAt).toDateString() === today);
  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4 pb-16">
      <header>
        <Link href="/" className="text-xs text-zinc-500">← Home</Link>
        <h1 className="text-2xl font-black">Offline scorer</h1>
        <p className="text-sm text-zinc-400">Everything is saved on this device. Sync or export when you're back online.</p>
      </header>

      <form onSubmit={start} className="space-y-3 rounded-2xl bg-zinc-900/60 p-4">
        <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Your name (ref)" required
          className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3" />
        <div className="grid grid-cols-2 gap-2">
          <input value={p1} onChange={(e) => setP1(e.target.value)} placeholder="Player 1" required
            className="rounded-xl border border-violet-800 bg-zinc-900 px-4 py-3" />
          <input value={p2} onChange={(e) => setP2(e.target.value)} placeholder="Player 2" required
            className="rounded-xl border border-rose-800 bg-zinc-900 px-4 py-3" />
        </div>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Table / round (optional)"
          className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3" />
        {rules && <RulesPicker value={rules} onChange={(r) => { setRules(r); saveDeviceRules('offline', r); }} />}
        <button className="w-full rounded-xl bg-violet-600 py-3 font-bold">Start match</button>
      </form>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm uppercase tracking-wide text-zinc-400">Matches on this device</h2>
          <span className="rounded-full bg-zinc-800 px-2 text-xs">{list.length}</span>
          <div className="ml-auto flex gap-2">
            <button disabled={!list.length} onClick={() => download(`clash-matches-${stamp}.csv`, matchesCsv(list))}
              className="rounded-lg bg-zinc-800 px-3 py-1.5 text-sm disabled:opacity-40">Export matches CSV</button>
            <button disabled={!list.length} onClick={() => download(`clash-finishes-${stamp}.csv`, finishesCsv(list))}
              className="rounded-lg bg-zinc-800 px-3 py-1.5 text-sm disabled:opacity-40">Export finishes CSV</button>
          </div>
        </div>
        {todays.length < list.length && <p className="text-xs text-zinc-500">{todays.length} from today, {list.length - todays.length} earlier.</p>}
        {list.map((m) => {
          const t = tally(m.events, m.rules);
          const status = !m.finishedAt ? 'Scoring' : m.statsSaved ? 'Synced' : m.pushed ? 'Result sent, stats to sync' : 'To sync';
          return (
            <div key={m.localId} className="flex items-center gap-3 rounded-xl bg-zinc-900 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate">
                  <span className={t.winner === 1 ? 'font-bold' : ''}>{m.p1Name}</span> <span className="text-zinc-600">vs</span>{' '}
                  <span className={t.winner === 2 ? 'font-bold' : ''}>{m.p2Name}</span>
                </div>
                <div className="truncate text-xs text-zinc-500">
                  {[m.label, m.eventName, new Date(m.startedAt).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' }), `ref ${m.refName}`]
                    .filter(Boolean).join(' · ')}
                  {m.note && <span className="text-amber-400"> · {m.note}</span>}
                </div>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${m.statsSaved ? 'bg-emerald-900/50 text-emerald-300' : 'bg-zinc-800 text-zinc-300'}`}>
                {status}
              </span>
              {!m.finishedAt && (
                <Link href={m.mode === 'online' ? `/e/${encodeURIComponent(m.eventKey!)}/m/${encodeURIComponent(m.matchId!)}` : `/offline/match?id=${m.localId}`}
                  className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold">Resume</Link>
              )}
              <button onClick={() => (confirm === m.localId ? removeMatch(m.localId) : setConfirm(m.localId))}
                className={`rounded-lg px-2 py-1.5 text-xs ${confirm === m.localId ? 'bg-red-700' : 'text-zinc-500'}`}>
                {confirm === m.localId ? 'Delete?' : '✕'}
              </button>
            </div>
          );
        })}
      </section>

      <Link href="/sync" className="block rounded-xl bg-indigo-600 py-3 text-center font-bold">Sync to an event</Link>
    </main>
  );
}
