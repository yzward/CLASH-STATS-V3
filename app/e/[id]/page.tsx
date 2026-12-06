'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { RulesPicker, SignOffSetting } from '@/components/Scorer';
import { PageHeader, Pill, SectionTitle } from '@/components/ui';
import { RefRequests } from '@/components/RefRequests';
import { HeldResults } from '@/components/HeldResults';
import { Search, UserCheck, X } from 'lucide-react';
import { assignRefs, fetchEvent, fetchRefs, matchAction, saveEventRules, type AssignRef, type Board as BoardData } from '@/lib/client';
import type { MatchRules } from '@/lib/scoring';
import { getMatch, onlineId } from '@/lib/store';
import type { EventMatch, Hold } from '@/lib/types';

const POLL_MS = 15000;
/** A grab with no score coming in for this long gets flagged so an organiser can chase it. */
const STALE_MS = 20 * 60_000;
const SEEN_KEY = 'clash-ref:assigned-seen';

export default function Board() {
  const params = useParams<{ id: string }>();
  const raw = decodeURIComponent(params.id);
  const router = useRouter();
  const me = useMe();
  const canWrite = Boolean(me?.allowed);
  const [ev, setEv] = useState<BoardData | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [rules, setRules] = useState<MatchRules | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [toast, setToast] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [refs, setRefs] = useState<AssignRef[] | null>(null);
  /** Assign mode edits: match id → new holder ('' = nobody). Sent together on Confirm. */
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [popup, setPopup] = useState<EventMatch | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchEvent(raw);
      setEv(data);
      setErr('');
      setNow(Date.now());
      // "You've been assigned" pop-up, once per match per device.
      if (!seen.current) seen.current = new Set(JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
      const fresh = data.matches.find((m) => {
        const h = data.holds?.[m.id];
        return m.state === 'open' && h?.holder === data.me && h.assigned && !seen.current!.has(`${data.key}:${m.id}`);
      });
      if (fresh) {
        seen.current.add(`${data.key}:${fresh.id}`);
        sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen.current].slice(-200)));
        setPopup(fresh);
        navigator.vibrate?.(200);
      }
      if (data.key !== raw) router.replace(`/e/${encodeURIComponent(data.key)}`);
      const recent = JSON.parse(localStorage.getItem('clash-ref:recent') ?? '[]') as { id: string }[];
      localStorage.setItem(
        'clash-ref:recent',
        JSON.stringify([{ id: data.key, name: data.name }, ...recent.filter((r) => r.id !== data.key)].slice(0, 5)),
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

  // Rules come from the event (set by an organiser), so every ref's device scores the same way.
  useEffect(() => {
    if (ev?.rules.pointCap && ev.rules.setsToWin) setRules({ pointCap: ev.rules.pointCap, setsToWin: ev.rules.setsToWin });
  }, [ev?.rules.pointCap, ev?.rules.setsToWin]);

  async function changeRules(r: MatchRules) {
    if (!ev) return;
    const before = rules;
    setRules(r);
    try {
      await saveEventRules(ev.key, r);
      flash(`Saved: first to ${r.pointCap}${r.setsToWin > 1 ? `, best of ${r.setsToWin * 2 - 1}` : ', 1 set'} for every ref`);
      await load();
    } catch (e) {
      setRules(before);
      flash((e as Error).message);
    }
  }

  const holdOf = (m: EventMatch): Hold | undefined => ev?.holds?.[m.id];
  const isMine = (m: EventMatch) => !!ev && holdOf(m)?.holder === ev.me;

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const holds = ev?.holds ?? {};
    const ms = (ev?.matches ?? []).filter(
      (m) => !needle || [m.p1?.name, m.p2?.name, m.identifier, holds[m.id]?.name].some((s) => s?.toLowerCase().includes(needle)),
    );
    const byOrder = (a: EventMatch, b: EventMatch) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.id.localeCompare(b.id);
    const open = ms.filter((m) => m.state === 'open');
    const mine = (m: EventMatch) => holds[m.id]?.holder === ev?.me;
    return {
      mine: open.filter(mine).sort(byOrder),
      live: open.filter((m) => !mine(m) && (m.underway || holds[m.id])).sort(byOrder),
      ready: open.filter((m) => !mine(m) && !m.underway && !holds[m.id]).sort(byOrder),
      waiting: ms.filter((m) => m.state === 'pending').length,
      done: ms.filter((m) => m.state === 'complete').sort((a, b) => byOrder(b, a)),
    };
  }, [ev, q]);

  const scoreUrl = (m: EventMatch) => `/e/${encodeURIComponent(ev!.key)}/m/${encodeURIComponent(m.id)}`;

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  };

  async function act(m: EventMatch, action: 'claim' | 'release' | 'reopen', expect?: string) {
    if (!ev) return;
    setBusy(m.id);
    try {
      await matchAction(ev.key, m.id, action, expect);
      if (action === 'claim') return router.push(scoreUrl(m));
      await load();
    } catch (e) {
      flash((e as Error).message);
      await load();
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  async function startAssigning() {
    setAssigning(true);
    setDraft({});
    if (!refs) fetchRefs().then((r) => setRefs(r.refs)).catch((e) => flash(e.message));
  }

  const changes = ev
    ? Object.entries(draft)
        .filter(([id, h]) => (holdOf({ id } as EventMatch)?.holder ?? '') !== h)
        .map(([id, h]) => ({ m: ev.matches.find((x) => x.id === id)!, to: h, from: holdOf({ id } as EventMatch) }))
        .filter((c) => c.m)
    : [];
  const moves = changes.filter((c) => c.from).length;

  async function confirmAssign() {
    if (!ev || !changes.length) return;
    setBusy('assign');
    try {
      const { results } = await assignRefs(ev.key, changes.map((c) => ({
        matchId: c.m.id,
        holder: c.to || null,
        name: refs?.find((r) => r.holder === c.to)?.name ?? '',
        expect: c.from?.holder ?? '',
      })));
      const bad = results.filter((r) => !r.ok);
      if (bad.length) {
        const label = (id: string) => ev.matches.find((m) => m.id === id)?.identifier || 'a match';
        flash(`${results.length - bad.length} saved. ${bad.map((b) => `${label(b.matchId)}: ${b.error ?? (b.reason === 'changed' ? `changed, ${b.holder_name ?? 'nobody'} has it now` : b.reason === 'done' ? 'already scored' : 'not saved')}`).join(' · ')}`);
        setDraft(Object.fromEntries(Object.entries(draft).filter(([id]) => bad.some((b) => b.matchId === id))));
      } else {
        setDraft({});
        setAssigning(false);
        flash(`${results.length} assignment${results.length === 1 ? '' : 's'} saved`);
      }
      await load();
    } catch (e) {
      flash((e as Error).message);
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  /** Ref picker for one match in assign mode. */
  const assignPick = (m: EventMatch) => {
    const cur = holdOf(m)?.holder ?? '';
    const val = draft[m.id] ?? cur;
    const known = refs?.some((r) => r.holder === cur);
    return (
      <select
        aria-label={`Ref for ${m.identifier || 'match'}`}
        value={val}
        onChange={(e) => setDraft((d) => ({ ...d, [m.id]: e.target.value }))}
        className={`field !min-h-12 !py-2 text-[15px] sm:w-56 ${val !== cur ? '!border-primary' : ''}`}
      >
        <option value="">Nobody</option>
        {cur && !known && <option value={cur}>{holdOf(m)?.name}</option>}
        {(refs ?? []).map((r) => (
          <option key={r.holder} value={r.holder}>{r.name}{r.kind !== 'ref' ? ` (${r.kind})` : ''}{r.holder === ev?.me ? ' (you)' : ''}</option>
        ))}
      </select>
    );
  };

  if (me && !me.allowed)
    return (
      <main className="mx-auto max-w-md space-y-5 p-5 pt-6">
        <PageHeader back="/" backLabel="Home" title="Refs only" right={<AuthBar me={me} />} />
        <p className="card p-5 text-sm text-muted">
          Online brackets are for refs and organisers.{' '}
          {me.ref ? `Your account (${me.ref.role}) can't score.` : null}{' '}
          <Link href={`/ref?next=${encodeURIComponent(`/e/${encodeURIComponent(raw)}`)}`} className="font-semibold text-accent">{me.ref ? 'Ask an organiser for ref access' : 'Sign in with your username'}</Link>.
        </p>
      </main>
    );

  if (!ev)
    return (
      <main className="mx-auto max-w-md p-6">
        {err ? (
          <div className="space-y-3">
            <p className="text-red-400">{err}</p>
            <Link href="/" className="btn btn-ghost">Back</Link>
          </div>
        ) : (
          <p className="label animate-pulse">Loading event…</p>
        )}
      </main>
    );

  return (
    <main className={`mx-auto max-w-3xl space-y-5 p-5 ${assigning ? "pb-40" : "pb-24"}`}>
      <PageHeader
        back="/"
        backLabel="Home"
        title={ev.name}
        right={<AuthBar me={me} />}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Pill tone="primary">{ev.source === 'engine' ? 'Clash Engine' : 'Challonge'}</Pill>
            <span className="capitalize">{ev.type}</span>·<span className="capitalize">{ev.state}</span>·
            <span>updated {new Date(ev.fetchedAt).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span>
            {err && <Pill tone="warn">Connection problem</Pill>}
          </span>
        }
      />

      {me?.canApprove && <><RefRequests /><HeldResults /></>}

      {rules && (
        <div className="card flex flex-wrap items-center gap-3 p-3">
          <span className="label !text-[13px]">
            Match rules · {ev.rulesFrom === 'bracket' ? 'from the bracket' : ev.rulesFrom === 'event' ? 'set by an organiser' : 'default'}
          </span>
          {ev.canAssign && ev.rulesFrom !== 'bracket' ? (
            <>
              <RulesPicker value={rules} onChange={changeRules} />
              <SignOffSetting />
            </>
          ) : (
            <Pill tone="primary">First to {rules.pointCap}{rules.setsToWin > 1 ? ` · best of ${rules.setsToWin * 2 - 1}` : ' · 1 set'}</Pill>
          )}
          {ev.canAssign && ev.rulesFrom === 'bracket' && <SignOffSetting />}
        </div>
      )}

      <div className="relative">
        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a player…" className="field pl-11" />
      </div>

      {ev.canAssign && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-muted">{assigning ? 'Pick a ref for each match, then confirm them all at once.' : 'Put refs on matches. They get a pop-up.'}</p>
          <button onClick={() => (assigning ? (setAssigning(false), setDraft({})) : startAssigning())} className={`btn min-h-12 shrink-0 text-[13px] ${assigning ? 'btn-ghost' : 'btn-primary'}`}>
            {assigning ? 'Done' : <><UserCheck size={16} /> Assign refs</>}
          </button>
        </div>
      )}

      {groups.mine.length > 0 && (
        <Section title={groups.mine.some((m) => holdOf(m)?.assigned) ? 'Assigned to you' : 'Yours'} count={groups.mine.length}>
          {groups.mine.map((m) => (
            <Card key={m.id} m={m} hold={holdOf(m)} me={ev.me} now={now} mine>
              {assigning ? assignPick(m) : canWrite && (
                <>
                  <button disabled={busy !== null} onClick={() => act(m, 'claim')} className="btn btn-primary">
                    {busy === m.id ? '…' : getMatch(onlineId(ev.key, m.id)) ? 'Resume' : 'Start'}
                  </button>
                  <TwoStep id={`rel-${m.id}`} confirm={confirm} setConfirm={setConfirm} busy={busy === m.id}
                    label={holdOf(m)?.assigned ? 'Back out' : 'Release'} confirmLabel={holdOf(m)?.assigned ? 'Back out? Stays assigned' : 'Release it?'} onConfirm={() => act(m, 'release')} />
                </>
              )}
            </Card>
          ))}
        </Section>
      )}

      <Section title="In progress" count={groups.live.length}>
        {groups.live.map((m) => {
          const h = holdOf(m);
          return (
            <Card key={m.id} m={m} hold={h} me={ev.me} now={now}>
              {assigning ? assignPick(m) : canWrite && (
                h ? (
                  // Someone else has it. Organisers can take over or free it, but only the hold they can see.
                  ev.canAssign ? (
                    <>
                      <TwoStep id={`take-${m.id}`} confirm={confirm} setConfirm={setConfirm} busy={busy === m.id}
                        label="Take over" confirmLabel={`Take from ${short(h.name)}?`} onConfirm={() => act(m, 'claim', h.holder)} />
                      <TwoStep id={`free-${m.id}`} confirm={confirm} setConfirm={setConfirm} busy={busy === m.id}
                        label="Free" confirmLabel="Free it?" onConfirm={() => act(m, 'release', h.holder)} />
                    </>
                  ) : null
                ) : (
                  // Underway on Challonge with no Clash Ref hold (marked elsewhere): same as before.
                  <>
                    <Link href={scoreUrl(m)} className="btn btn-primary">{getMatch(onlineId(ev.key, m.id)) ? 'Resume' : 'Score'}</Link>
                    {ev.canClaim && (
                      <TwoStep id={`rel-${m.id}`} confirm={confirm} setConfirm={setConfirm} busy={busy === m.id}
                        label="Release" confirmLabel="Release it?" onConfirm={() => act(m, 'release')} />
                    )}
                  </>
                )
              )}
            </Card>
          );
        })}
      </Section>

      <Section title="Ready to play" count={groups.ready.length}>
        {groups.ready.map((m) => (
          <Card key={m.id} m={m} hold={holdOf(m)} me={ev.me} now={now}>
            {assigning ? assignPick(m) : canWrite && (
              <button disabled={busy !== null} onClick={() => act(m, 'claim')} className="btn btn-primary">
                {busy === m.id ? '…' : getMatch(onlineId(ev.key, m.id)) ? 'Resume' : 'Ref this'}
              </button>
            )}
          </Card>
        ))}
      </Section>

      {groups.waiting > 0 && <p className="label">{groups.waiting} more waiting on earlier results</p>}

      <Section title="Completed" count={groups.done.length} collapsed={!showDone} onToggle={() => setShowDone((s) => !s)}>
        {groups.done.map((m) => (
          <Card key={m.id} m={m} done>
            {canWrite && ev.canReopen && (
              <TwoStep id={`reo-${m.id}`} confirm={confirm} setConfirm={setConfirm} busy={busy === m.id}
                label="Reopen" confirmLabel="Reopen? Later matches reset" onConfirm={() => act(m, 'reopen')} />
            )}
          </Card>
        ))}
      </Section>

      {me && !canWrite && (
        <p className="card p-4 text-sm text-muted">
          {me.ref ? `View only: your account is "${me.ref.role}", not a ref.` : <>View only. <Link href={`/ref?next=${encodeURIComponent(`/e/${encodeURIComponent(ev.key)}`)}`} className="font-semibold text-accent">Sign in with your username</Link> to ref.</>}{' '}
          No wifi or no account? Use the <Link href="/offline" className="font-semibold text-accent">offline scorer</Link>.
        </p>
      )}

      {assigning && changes.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-4 pt-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-3xl items-center gap-3 [&_.btn]:min-h-12 [&_.btn]:text-[13px]">
            <div className="min-w-0 flex-1 text-[13px]">
              <div className="font-bold text-ink">{changes.length} change{changes.length === 1 ? '' : 's'}</div>
              {moves > 0 && <div className="line-clamp-2 text-yellow-400">Moves {moves} ref{moves === 1 ? '' : 's'} off a match: {changes.filter((c) => c.from).map((c) => `${c.m.identifier || 'match'} (${short(c.from!.name)})`).join(', ')}</div>}
            </div>
            <button onClick={() => setDraft({})} className="btn btn-ghost">Clear</button>
            {moves > 0 ? (
              <TwoStep id="assign" confirm={confirm} setConfirm={setConfirm} busy={busy === 'assign'} primary
                label="Confirm all" confirmLabel="Yes, move them" onConfirm={confirmAssign} />
            ) : (
              <button disabled={busy !== null} onClick={confirmAssign} className="btn btn-primary">{busy === 'assign' ? '…' : 'Confirm all'}</button>
            )}
          </div>
        </div>
      )}

      {popup && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-background/70 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="assigned-title">
          <div className="card w-full max-w-sm space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="label">You&apos;ve been assigned</p>
                <h2 id="assigned-title" className="font-display text-2xl font-black italic">{popup.identifier || 'A match'}</h2>
              </div>
              <button onClick={() => setPopup(null)} aria-label="Close" className="btn btn-ghost !min-h-11 !px-3"><X size={18} /></button>
            </div>
            <p className="text-base font-bold">{popup.p1?.name ?? 'TBD'} <span className="text-faint">and</span> {popup.p2?.name ?? 'TBD'}</p>
            {popup.stage && <p className="text-[13px] text-muted">{popup.stage}</p>}
            <div className="flex gap-2 [&>*]:flex-1 [&_.btn]:min-h-12 [&_.btn]:text-[13px]">
              <button onClick={() => setPopup(null)} className="btn btn-ghost">Later</button>
              <button onClick={() => { const m = popup; setPopup(null); act(m, 'claim'); }} className="btn btn-primary">Start now</button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-md rounded-xl border border-red-500/30 bg-red-950/90 px-4 py-3 text-sm font-semibold text-red-200 shadow-lg backdrop-blur">{toast}</div>
      )}
    </main>
  );
}

function Section(props: { title: string; count: number; children: React.ReactNode; collapsed?: boolean; onToggle?: () => void }) {
  return (
    <section className="space-y-2">
      <SectionTitle
        count={props.count}
        right={props.onToggle && (
          <button onClick={props.onToggle} className="label -my-3 min-h-11 px-2 !text-[13px] hover:text-ink">{props.collapsed ? 'Show' : 'Hide'}</button>
        )}
      >
        {props.title}
      </SectionTitle>
      {!props.collapsed && (props.count ? <div className="space-y-2">{props.children}</div> : <p className="text-xs text-faint">None</p>)}
    </section>
  );
}

const short = (n: string) => (n.length > 14 ? `${n.slice(0, 13)}…` : n);

function ago(since: string, now: number) {
  const min = Math.max(0, Math.round((now - new Date(since).getTime()) / 60_000));
  return min < 1 ? 'just now' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

function Card({ m, children, done, hold, me, now, mine }: {
  m: EventMatch; children?: React.ReactNode; done?: boolean; hold?: Hold; me?: string; now?: number; mine?: boolean;
}) {
  // Grabbed (not yet underway on the engine) with nothing reported for a while: probably forgotten.
  const stale = !!hold && hold.status === 'grabbed' && !m.underway && now != null && now - new Date(hold.since).getTime() > STALE_MS;
  const name = (p: EventMatch['p1'], side: 1 | 2) => (
    <span className={`truncate ${done ? (m.winnerSide === side ? 'font-black text-ink' : 'text-muted') : 'font-bold'}`}>{p?.name ?? 'TBD'}</span>
  );
  return (
    <div className={`card flex flex-wrap items-center gap-3 px-4 py-3 ${mine ? 'border-primary/60 bg-primary/10' : (m.underway || hold) && !done ? 'border-primary/40 bg-primary/5' : ''}`}>
      <div className="w-20 shrink-0">
        <div className="font-display text-lg font-black italic leading-none">{m.identifier || '–'}</div>
        <div className="mt-1 truncate text-[13px] leading-tight text-muted">{m.stage}</div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
        {name(m.p1, 1)}
        <span className="text-[13px] text-faint">v</span>
        {name(m.p2, 2)}
        {done && m.scores && <span className="font-mono text-xs text-muted sm:ml-2">{m.scores}</span>}
        {hold && !done && (
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted sm:hidden">
            <HoldLine hold={hold} me={me} now={now} stale={stale} />
          </span>
        )}
      </div>
      {hold && !done && (
        <span className="hidden max-w-[12rem] flex-col items-end text-right text-[13px] leading-tight text-muted sm:flex">
          <HoldLine hold={hold} me={me} now={now} stale={stale} />
        </span>
      )}
      {children && <div className="flex shrink-0 gap-2 max-sm:w-full max-sm:[&>*]:flex-1 [&_.btn]:min-h-12 [&_.btn]:text-[13px]">{children}</div>}
    </div>
  );
}

function HoldLine({ hold, me, now, stale }: { hold: Hold; me?: string; now?: number; stale: boolean }) {
  const you = hold.holder === me;
  return (
    <>
      <span className="truncate">
        {hold.assigned ? 'Assigned to ' : you ? '' : 'Reffed by '}
        <b className="font-semibold text-ink">{you ? (hold.assigned ? 'you' : 'You have it') : hold.name || 'a ref'}</b>
        {hold.holder.startsWith('t:') && <span className="text-faint"> · temp</span>}
      </span>
      {now != null && <span className={stale ? 'font-semibold text-yellow-400' : 'text-faint'}>{stale ? `No score in ${ago(hold.since, now)}` : ago(hold.since, now)}</span>}
    </>
  );
}

function TwoStep(props: {
  id: string; confirm: string | null; setConfirm: (s: string | null) => void; busy: boolean;
  label: string; confirmLabel: string; onConfirm: () => void; primary?: boolean;
}) {
  const armed = props.confirm === props.id;
  return (
    <button disabled={props.busy} onClick={() => (armed ? props.onConfirm() : props.setConfirm(props.id))}
      className={`btn ${armed ? 'border border-red-500/40 bg-red-500/15 text-red-400' : props.primary ? 'btn-primary' : 'btn-ghost'}`}>
      {props.busy ? '…' : armed ? props.confirmLabel : props.label}
    </button>
  );
}
