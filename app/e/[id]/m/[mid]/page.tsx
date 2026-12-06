'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { Scorer, ScorerHeader } from '@/components/Scorer';
import { Pill } from '@/components/ui';
import { fetchEvent, matchAction, submitMatch, type Board } from '@/lib/client';
import { rulesFor, rulesSentence, rulesText } from '@/lib/phase';
import type { MatchRules } from '@/lib/scoring';
import { getMatch, getRefName, onlineId, putMatch, type LocalMatch } from '@/lib/store';
import type { EventMatch } from '@/lib/types';

export default function OnlineScorer() {
  const params = useParams<{ id: string; mid: string }>();
  const key = decodeURIComponent(params.id);
  const mid = decodeURIComponent(params.mid);
  const router = useRouter();
  const me = useMe();
  const [ev, setEv] = useState<Board | null>(null);
  /** Grabbed on this visit (some brackets have no lock to show for it). */
  const [started, setStarted] = useState(false);
  const [m, setM] = useState<LocalMatch | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const match: EventMatch | undefined = ev?.matches.find((x) => x.id === mid);
  const board = `/e/${encodeURIComponent(key)}`;

  const [ruleNote, setRuleNote] = useState('');
  const mRef = useRef<LocalMatch | null>(null);
  mRef.current = m;

  /** An organiser changed the rules mid-match: switch this phone over and keep every point scored so far. */
  function adopt(next: Board) {
    setEv(next);
    const cur = mRef.current;
    const want = rulesFor(next, next.matches.find((x) => x.id === mid));
    if (!cur || sameRules(cur.rules, want) || cur.pushed) return;
    const moved = { ...cur, rules: want, finishedAt: null, signOff: undefined, note: undefined };
    setM(moved);
    setErr('');
    if (cur.events.length) {
      putMatch(moved);
      setRuleNote(`Rules changed: this match is now ${rulesSentence(want)}. Points so far are kept.`);
      navigator.vibrate?.(200);
    }
  }

  useEffect(() => {
    const load = () => fetchEvent(key).then(adopt).catch((e) => setErr(e.message));
    load();
    // Follow the organiser's rule changes while scoring.
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 20000);
    return () => clearInterval(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load or create this match's device record once we know who's playing.
  useEffect(() => {
    if (!ev || !match?.p1 || !match.p2 || m) return;
    const id = onlineId(ev.key, mid);
    const evRules = rulesFor(ev, match);
    const existing = getMatch(id);
    // Not started yet: pick up the event's current rules (an organiser may have changed them).
    if (existing) return setM(existing.events.length ? existing : { ...existing, rules: evRules });
    setM({
      localId: id, mode: 'online', eventKey: ev.key, eventName: ev.name, matchId: mid,
      label: match.identifier || match.stage, p1Name: match.p1.name, p2Name: match.p2.name,
      refName: me?.ref?.name ?? getRefName(),
      rules: evRules,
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
      const res = await submitMatch(key, mid, { events: m.events, rules: m.rules, startedAt: m.startedAt, signOff: m.signOff });
      putMatch({
        ...m, finishedAt: new Date().toISOString(), pushed: true,
        statsSaved: res.stats.status !== 'needs_sync',
        note: res.stats.status === 'needs_sync' ? res.stats.reason : res.stats.status === 'held' ? 'Waiting for organiser approval' : undefined,
      });
      router.push(board);
    } catch (e) {
      // Keep the match on the device so nothing is lost; it can be synced later.
      putMatch({ ...m, finishedAt: new Date().toISOString(), note: (e as Error).message });
      setErr((e as Error).message);
      setBusy(false);
      // Refused because the rules changed: pick them up now so the ref can keep scoring.
      fetchEvent(key).then(adopt).catch(() => {});
    }
  }

  const header = (
    <ScorerHeader
      back={board}
      backLabel="Board"
      info={
        <>
          {match && <span className="font-display text-lg font-black italic">{match.identifier}</span>}
          {match && <span className="label">{match.stage}</span>}
          {m && <Pill tone="primary">{rulesText(m.rules)}</Pill>}
        </>
      }
      right={<AuthBar me={me} />}
    />
  );

  const notice = (text: React.ReactNode) => (
    <main className="min-h-dvh">
      {header}
      <div className="mx-auto max-w-md space-y-4 p-6">
        <div className="card p-5">{text}</div>
        <Link href={board} className="btn btn-ghost">Back to board</Link>
      </div>
    </main>
  );

  if (!ev || !match) return notice(<p className={err ? 'text-red-400' : 'label animate-pulse'}>{err || 'Loading match…'}</p>);
  if (me && !me.allowed) return notice(<p className="text-sm text-muted">Sign in with a ref account to score, or use the <Link href="/offline" className="font-semibold text-accent">offline scorer</Link>.</p>);
  if (match.state === 'complete' && !m?.events.length)
    return notice(<p>Already reported ({match.p1?.name} vs {match.p2?.name}, {match.scores}).</p>);
  if (!match.p1 || !match.p2) return notice(<p>Still waiting on earlier results.</p>);
  if (!m) return notice(<p className="label animate-pulse">Loading…</p>);

  const hold = ev.holds?.[mid];
  const mine = hold?.holder === ev.me;
  // Someone else has it (grabbed or assigned). Organisers take over from the board, so nobody's moved by accident.
  if (hold && !mine && !m.events.length && match.state === 'open')
    return notice(
      <p className="text-sm">
        <b>{hold.name || 'Another ref'}</b> {hold.assigned ? 'is assigned to' : 'has'} this match.{' '}
        <span className="text-muted">{ev.canAssign ? 'Take it over from the board if you need to.' : 'Ask them or an organiser to release it.'}</span>
      </p>,
    );

  if (!mine && !started && !m.events.length && match.state === 'open' && !(ev.canClaim && match.underway))
    return notice(
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await matchAction(key, mid, 'claim');
            setStarted(true);
            setEv(await fetchEvent(key));
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
        className="btn btn-primary w-full flex-col py-4 text-sm"
      >
        {busy ? '…' : `Start reffing ${match.p1.name} vs ${match.p2.name}`}
        {err && <span className="block normal-case tracking-normal font-semibold text-red-200">{err}</span>}
      </button>,
    );

  return (
    <Scorer
      m={m}
      onChange={update}
      signOffMode={ev.signOff}
      header={
        <>
          {header}
          {ruleNote && (
            <div role="status" className="flex items-center gap-3 border-b border-primary/40 bg-primary/15 px-4 py-2 text-[13px] font-semibold">
              <span className="flex-1">{ruleNote}</span>
              <button onClick={() => setRuleNote('')} className="btn btn-ghost min-h-10 text-[13px]">OK</button>
            </div>
          )}
        </>
      }
      finishPanel={() => (
        <>
          <button onClick={submit} disabled={busy}
            className="btn btn-gold px-6 py-4 text-sm">
            {busy ? 'Sending…' : 'Submit result'}
          </button>
          {err && <p className="w-full text-xs font-semibold text-red-400">{err}. Saved on this device: you can sync it later.</p>}
        </>
      )}
    />
  );
}

const sameRules = (a: MatchRules, b: MatchRules) => a.pointCap === b.pointCap && a.setsToWin === b.setsToWin;
