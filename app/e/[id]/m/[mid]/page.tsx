'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { Scorer } from '@/components/Scorer';
import { fetchEvent, matchAction, submitMatch } from '@/lib/client';
import { getDeviceRules, getMatch, getRefName, onlineId, putMatch, type LocalMatch } from '@/lib/store';
import type { EventData, EventMatch } from '@/lib/types';

export default function OnlineScorer() {
  const params = useParams<{ id: string; mid: string }>();
  const key = decodeURIComponent(params.id);
  const mid = decodeURIComponent(params.mid);
  const router = useRouter();
  const me = useMe();
  const [ev, setEv] = useState<EventData | null>(null);
  const [m, setM] = useState<LocalMatch | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const match: EventMatch | undefined = ev?.matches.find((x) => x.id === mid);
  const board = `/e/${encodeURIComponent(key)}`;

  useEffect(() => {
    fetchEvent(key).then(setEv).catch((e) => setErr(e.message));
  }, [key]);

  // Load or create this match's device record once we know who's playing.
  useEffect(() => {
    if (!ev || !match?.p1 || !match.p2 || m) return;
    const id = onlineId(ev.key, mid);
    const existing = getMatch(id);
    if (existing) return setM(existing);
    const saved = getDeviceRules(ev.key);
    setM({
      localId: id, mode: 'online', eventKey: ev.key, eventName: ev.name, matchId: mid,
      label: match.identifier || match.stage, p1Name: match.p1.name, p2Name: match.p2.name,
      refName: me?.ref?.name ?? getRefName(),
      rules: { pointCap: ev.rules.pointCap ?? saved.pointCap, setsToWin: ev.rules.setsToWin ?? saved.setsToWin },
      events: [], redo: [], swapped: false, startedAt: new Date().toISOString(), finishedAt: null,
      pushed: false, statsSaved: false,
    });
  }, [ev, match, mid, m, me]);

  function update(next: LocalMatch) {
    setM(next);
    if (next.events.length || getMatch(next.localId)) putMatch(next); // don't log a match until the first point
  }

  async function submit() {
    if (!m) return;
    setBusy(true);
    setErr('');
    try {
      const res = await submitMatch(key, mid, { events: m.events, rules: m.rules, startedAt: m.startedAt });
      putMatch({
        ...m, finishedAt: new Date().toISOString(), pushed: true,
        statsSaved: res.stats.status !== 'needs_sync',
        note: res.stats.status === 'needs_sync' ? res.stats.reason : undefined,
      });
      router.push(board);
    } catch (e) {
      // Keep the match on the device so nothing is lost; it can be synced later.
      putMatch({ ...m, finishedAt: new Date().toISOString(), note: (e as Error).message });
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const header = (
    <div className="flex items-center gap-3 px-4 py-2 text-sm">
      <Link href={board} className="text-zinc-400">← Board</Link>
      {match && <span className="font-mono text-zinc-300">{match.identifier}</span>}
      {match && <span className="text-zinc-500">{match.stage}</span>}
      {m && (
        <span className="text-zinc-500">
          · First to {m.rules.pointCap}
          {m.rules.setsToWin > 1 && `, best of ${m.rules.setsToWin * 2 - 1}`}
        </span>
      )}
      <div className="ml-auto"><AuthBar me={me} /></div>
    </div>
  );

  const notice = (text: React.ReactNode) => (
    <main className="min-h-dvh">
      {header}
      <div className="max-w-md space-y-3 p-6">
        <div>{text}</div>
        <Link href={board} className="text-violet-400 underline">Back to board</Link>
      </div>
    </main>
  );

  if (!ev || !match) return notice(<p className={err ? 'text-red-400' : 'text-zinc-400'}>{err || 'Loading match…'}</p>);
  if (me && !me.allowed) return notice(<p className="text-zinc-400">Sign in with a ref account to score. Or use the offline scorer.</p>);
  if (match.state === 'complete' && !m?.events.length)
    return notice(<p>Already reported ({match.p1?.name} vs {match.p2?.name}, {match.scores}).</p>);
  if (!match.p1 || !match.p2) return notice(<p>Still waiting on earlier results.</p>);
  if (!m) return notice(<p className="text-zinc-400">Loading…</p>);

  if (ev.canClaim && !match.underway && !m.events.length && match.state === 'open')
    return notice(
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await matchAction(key, mid, 'claim');
            setEv(await fetchEvent(key));
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
        className="w-full rounded-xl bg-emerald-600 py-3 font-bold disabled:opacity-50"
      >
        {busy ? '…' : `Start reffing ${match.p1.name} vs ${match.p2.name}`}
        {err && <span className="block text-sm font-normal text-red-200">{err}</span>}
      </button>,
    );

  return (
    <Scorer
      m={m}
      onChange={update}
      header={header}
      finishPanel={() => (
        <>
          <button onClick={submit} disabled={busy}
            className="rounded-xl bg-amber-500 px-6 py-4 text-lg font-black text-black disabled:opacity-50">
            {busy ? 'Sending…' : 'Submit result'}
          </button>
          {err && <p className="w-full text-sm text-red-400">{err}. Saved on this device: you can sync it later.</p>}
        </>
      )}
    />
  );
}
