'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useMe } from '@/components/AuthBar';
import { RulesPicker, SignOffSetting } from '@/components/Scorer';
import { PageHeader, Pill, SectionTitle } from '@/components/ui';
import { Download, Play, RefreshCw, X } from 'lucide-react';
import { download, finishesCsv, matchesCsv } from '@/lib/csv';
import { tally, type MatchRules } from '@/lib/scoring';
import { allMatches, getKnownNames, refreshKnownNames, getDeviceRules, getRefName, onStoreChange, putMatch, removeMatch, saveDeviceRules, setRefName, type LocalMatch } from '@/lib/store';

export default function Offline() {
  const router = useRouter();
  const me = useMe();
  const [list, setList] = useState<LocalMatch[]>([]);
  const [ref, setRef] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [label, setLabel] = useState('');
  const [rules, setRules] = useState<MatchRules | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [names, setNames] = useState<string[]>([]);

  // Signed-in (or saved) refs don't need to type their own name.
  useEffect(() => {
    if (me?.ref?.name) setRef((r) => r || me.ref!.name);
  }, [me]);

  useEffect(() => {
    const load = () => setList(allMatches());
    load();
    setRef(getRefName());
    setRules(getDeviceRules('offline'));
    setNames(getKnownNames());
    refreshKnownNames().then(() => setNames(getKnownNames()));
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
    <main className="mx-auto max-w-2xl space-y-6 p-5 pb-16">
      <PageHeader back="/" backLabel="Home" title="Offline scorer" right={<Pill>Offline</Pill>}
        subtitle="Saved on this device. Sync or export when you're back online." />

      <form onSubmit={start} className="card space-y-3 p-5">
        <SectionTitle>New match</SectionTitle>
        <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Your name (ref)" required
          className="field" />
        <div className="grid grid-cols-2 gap-2">
          <datalist id="known-players">{names.map((n) => <option key={n} value={n} />)}</datalist>
          <input value={p1} onChange={(e) => setP1(e.target.value)} placeholder="Player 1" required list="known-players" autoComplete="off"
            className="field !border-primary/40" />
          <input value={p2} onChange={(e) => setP2(e.target.value)} placeholder="Player 2" required list="known-players" autoComplete="off"
            className="field !border-p2/40" />
        </div>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Table / round (optional)"
          className="field" />
        {rules && <RulesPicker value={rules} onChange={(r) => { setRules(r); saveDeviceRules('offline', r); }} />}
        <SignOffSetting />
        <button className="btn btn-primary w-full py-3.5"><Play size={16} /> Start match</button>
      </form>

      <section className="space-y-2">
        <SectionTitle count={list.length} right={me?.canExport &&
          <div className="flex gap-2">
            <button disabled={!list.length} onClick={() => download(`clash-matches-${stamp}.csv`, matchesCsv(list))} className="btn btn-ghost !px-3 !py-1.5">
              <Download size={14} /> Matches
            </button>
            <button disabled={!list.length} onClick={() => download(`clash-finishes-${stamp}.csv`, finishesCsv(list))} className="btn btn-ghost !px-3 !py-1.5">
              <Download size={14} /> Finishes
            </button>
          </div>
        }>On this device</SectionTitle>
        {todays.length < list.length && <p className="label">{todays.length} from today, {list.length - todays.length} earlier.</p>}
        {list.length === 0 && <p className="card p-5 text-center text-sm text-muted">No matches yet. Start one above.</p>}
        {list.map((m) => {
          const t = tally(m.events, m.rules);
          const status = !m.finishedAt ? 'Scoring' : m.statsSaved ? 'Synced' : m.pushed ? 'Result sent, stats to sync' : 'To sync';
          return (
            <div key={m.localId} className="card flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate">
                  <span className={t.winner === 1 ? 'font-black' : t.winner ? 'text-zinc-500' : 'font-bold'}>{m.p1Name}</span>{' '}
                  <span className="text-[10px] font-black tracking-widest text-zinc-600">VS</span>{' '}
                  <span className={t.winner === 2 ? 'font-black' : t.winner ? 'text-zinc-500' : 'font-bold'}>{m.p2Name}</span>
                </div>
                <div className="truncate text-[11px] text-muted">
                  {[m.label, m.eventName, new Date(m.startedAt).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' }), `ref ${m.refName}`]
                    .filter(Boolean).join(' · ')}
                  {m.note && <span className="text-amber-400"> · {m.note}</span>}
                </div>
              </div>
              <Pill tone={m.statsSaved ? 'good' : !m.finishedAt ? 'primary' : 'warn'}>{status}</Pill>
              {!m.finishedAt && (
                <Link href={m.mode === 'online' ? `/e/${encodeURIComponent(m.eventKey!)}/m/${encodeURIComponent(m.matchId!)}` : `/offline/match?id=${m.localId}`}
                  className="btn btn-primary !px-3 !py-1.5">Resume</Link>
              )}
              <button onClick={() => (confirm === m.localId ? removeMatch(m.localId) : setConfirm(m.localId))}
                className={`btn !px-2 !py-1.5 ${confirm === m.localId ? 'border border-red-500/40 bg-red-500/15 text-red-300' : 'text-muted hover:text-white'}`}>
                {confirm === m.localId ? 'Delete?' : <X size={14} />}
              </button>
            </div>
          );
        })}
      </section>

      {list.length > 0 && (me?.canSync || me?.canExport ? (
        <Link href="/sync" className="btn btn-ghost w-full py-3.5">{me?.canSync ? <><RefreshCw size={16} /> Sync to an event</> : <><Download size={16} /> Export CSV</>}</Link>
      ) : (
        <p className="card p-4 text-center text-sm text-muted">Scores stay saved on this device. A ref or organiser can sign in here later to sync or export them.</p>
      ))}
    </main>
  );
}
