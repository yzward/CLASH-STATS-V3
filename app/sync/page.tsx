'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { postJson } from '@/lib/client';
import { download, finishesCsv, matchesCsv } from '@/lib/csv';
import { tally, scoresCsv } from '@/lib/scoring';
import { allMatches, putMatch, type LocalMatch } from '@/lib/store';

interface Item {
  localId: string;
  eventMatchId: string | null;
  swap: boolean;
  p1PlayerId: string | null;
  p2PlayerId: string | null;
  confidence: 'exact' | 'high' | 'medium' | 'low';
  reason: string;
  warning: string | null;
  pushResult?: boolean;
}
interface Proposal {
  event: { key: string; name: string; source: string } | null;
  items: Item[];
  eventMatches: { id: string; label: string; state: string }[];
  roster: { id: string; name: string }[];
  aiUsed: boolean;
}

const CONF: Record<Item['confidence'], string> = {
  exact: 'bg-emerald-900/60 text-emerald-300',
  high: 'bg-emerald-900/40 text-emerald-300',
  medium: 'bg-amber-900/50 text-amber-300',
  low: 'bg-red-900/50 text-red-300',
};

export default function Sync() {
  const me = useMe();
  const [list, setList] = useState<LocalMatch[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [eventKey, setEventKey] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ localId: string; ok: boolean; error?: string; pushed?: boolean; status?: string }[] | null>(null);

  const load = () => {
    const all = allMatches();
    setList(all);
    const pending = all.filter((m) => m.finishedAt && !m.statsSaved);
    setSelected(new Set(pending.map((m) => m.localId)));
    const keys = [...new Set(pending.map((m) => m.eventKey).filter(Boolean))];
    if (keys.length === 1) setEventKey(keys[0]!);
  };
  useEffect(load, []);

  const pending = list.filter((m) => m.finishedAt && !m.statsSaved);
  const byId = useMemo(() => new Map(list.map((m) => [m.localId, m])), [list]);

  async function find() {
    setBusy('Matching names and matches…');
    setErr('');
    setDone(null);
    try {
      const chosen = pending.filter((m) => selected.has(m.localId));
      const key = eventKey.trim();
      const normalised = !key ? undefined : /^[0-9a-f-]{36}$/i.test(key) || key.includes('bracket.clash.co.nz') ? `e:${key}` : key;
      const p = await postJson<Proposal>('/api/sync/propose', {
        eventKey: normalised,
        matches: chosen.map((m) => {
          const t = tally(m.events, m.rules);
          return {
            localId: m.localId, label: m.label, p1Name: m.p1Name, p2Name: m.p2Name, startedAt: m.startedAt,
            finishedAt: m.finishedAt, winner: t.winner ?? 1, csv: scoresCsv(t, m.rules).csv,
          };
        }),
      });
      setProposal(p);
      setItems(p.items.map((it) => {
        const em = p.eventMatches.find((x) => x.id === it.eventMatchId);
        const lm = byId.get(it.localId);
        return { ...it, pushResult: Boolean(em && em.state === 'open' && !lm?.pushed) };
      }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function commit() {
    if (!proposal) return;
    setBusy('Saving…');
    setErr('');
    try {
      const ready = items.filter((i) => i.p1PlayerId && i.p2PlayerId);
      const { results } = await postJson<{ results: NonNullable<typeof done> }>('/api/sync/commit', {
        eventKey: proposal.event?.key,
        items: ready.map((i) => {
          const m = byId.get(i.localId)!;
          return { ...i, events: m.events, rules: m.rules, startedAt: m.startedAt };
        }),
      });
      for (const r of results) {
        const m = byId.get(r.localId);
        if (!m) continue;
        putMatch(r.ok
          ? { ...m, statsSaved: true, pushed: m.pushed || Boolean(r.pushed), note: undefined, eventKey: m.eventKey ?? proposal.event?.key, eventName: m.eventName ?? proposal.event?.name }
          : { ...m, note: r.error });
      }
      setDone(results);
      setProposal(null);
      load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const set = (id: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.localId === id ? { ...x, ...patch } : x)));
  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/" className="text-xs text-zinc-500">← Home</Link>
          <h1 className="text-2xl font-black">Sync stats & export</h1>
          <p className="text-sm text-zinc-400">Match what was scored on this device to the event, check it, then save the stats.</p>
        </div>
        <AuthBar me={me} />
      </header>

      <div className="flex flex-wrap gap-2">
        <button disabled={!list.length} onClick={() => download(`clash-matches-${stamp}.csv`, matchesCsv(list))}
          className="rounded-lg bg-zinc-800 px-3 py-2 text-sm disabled:opacity-40">Export all matches CSV</button>
        <button disabled={!list.length} onClick={() => download(`clash-finishes-${stamp}.csv`, finishesCsv(list))}
          className="rounded-lg bg-zinc-800 px-3 py-2 text-sm disabled:opacity-40">Export all finishes CSV</button>
      </div>

      {done && (
        <div className="space-y-1 rounded-xl bg-zinc-900 p-4 text-sm">
          <p className="font-bold">
            Saved {done.filter((d) => d.ok).length} of {done.length}
            {done.some((d) => d.pushed) && `, ${done.filter((d) => d.pushed).length} results sent to the bracket`}.
          </p>
          {done.filter((d) => !d.ok).map((d) => {
            const m = byId.get(d.localId);
            return <p key={d.localId} className="text-red-400">{m ? `${m.p1Name} vs ${m.p2Name}` : d.localId}: {d.error}</p>;
          })}
        </div>
      )}

      {me && !me.allowed ? (
        <p className="rounded-xl bg-zinc-900 p-4 text-sm text-zinc-400">
          Syncing saves official stats, so it needs a signed-in ref or organiser. Exports work without signing in.
        </p>
      ) : !proposal ? (
        <section className="space-y-3">
          <label className="block text-sm text-zinc-400">Event (leave blank for a casual session with no bracket)</label>
          <input value={eventKey} onChange={(e) => setEventKey(e.target.value)} placeholder="Challonge link, or Clash Engine bracket link / id"
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3" />
          <h2 className="pt-2 text-sm uppercase tracking-wide text-zinc-400">Waiting to sync ({pending.length})</h2>
          {pending.length === 0 && <p className="text-sm text-zinc-500">Nothing to sync on this device.</p>}
          {pending.map((m) => (
            <label key={m.localId} className="flex items-center gap-3 rounded-xl bg-zinc-900 px-4 py-3">
              <input type="checkbox" checked={selected.has(m.localId)} className="h-5 w-5"
                onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(m.localId); else n.delete(m.localId); return n; })} />
              <span className="min-w-0 flex-1 truncate">{m.p1Name} vs {m.p2Name}</span>
              <span className="shrink-0 text-xs text-zinc-500">
                {[m.label, new Date(m.startedAt).toLocaleString('en-NZ', { weekday: 'short', hour: 'numeric', minute: '2-digit' }), m.pushed && 'result sent'].filter(Boolean).join(' · ')}
              </span>
            </label>
          ))}
          <button disabled={!selected.size || !!busy || !me} onClick={find}
            className="w-full rounded-xl bg-indigo-600 py-3 font-bold disabled:opacity-40">
            {busy || `Match ${selected.size} to ${eventKey.trim() ? 'the event' : 'players'}`}
          </button>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold">{proposal.event?.name ?? 'No bracket'}</span>
            <span className="text-zinc-500">
              {proposal.aiUsed ? 'Names and matches suggested by AI. Check anything not marked exact.' : 'Exact name matches only (AI not used).'}
            </span>
            <button onClick={() => setProposal(null)} className="ml-auto text-zinc-400 underline">Back</button>
          </div>
          {items.map((it) => {
            const m = byId.get(it.localId)!;
            const t = tally(m.events, m.rules);
            const em = proposal.eventMatches.find((x) => x.id === it.eventMatchId);
            return (
              <div key={it.localId} className="space-y-2 rounded-xl bg-zinc-900 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">
                    {m.p1Name} vs {m.p2Name}
                  </span>
                  <span className="text-xs text-zinc-500">
                    {t.winner === 1 ? m.p1Name : m.p2Name} won {scoresCsv(t, m.rules).csv} ·{' '}
                    {new Date(m.startedAt).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })} · ref {m.refName}
                  </span>
                  <span className={`ml-auto rounded-full px-2 py-0.5 text-xs ${CONF[it.confidence]}`}>{it.confidence}</span>
                </div>
                {it.reason && it.confidence !== 'exact' && <p className="text-xs text-zinc-400">{it.reason}</p>}
                {it.warning && <p className="text-xs text-amber-400">⚠ {it.warning}</p>}
                {proposal.event && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <select value={it.eventMatchId ?? ''} onChange={(e) => {
                      const id = e.target.value || null;
                      const x = proposal.eventMatches.find((y) => y.id === id);
                      set(it.localId, { eventMatchId: id, pushResult: Boolean(x && x.state === 'open' && !m.pushed) });
                    }} className="min-w-0 flex-1 rounded-lg bg-zinc-800 px-2 py-2">
                      <option value="">Not a bracket match (stats only)</option>
                      {proposal.eventMatches.map((x) => (
                        <option key={x.id} value={x.id}>{x.label}{x.state === 'complete' ? ' (reported)' : ''}</option>
                      ))}
                    </select>
                    {em && (
                      <label className="flex items-center gap-1.5 text-xs text-zinc-400">
                        <input type="checkbox" checked={it.swap} onChange={(e) => set(it.localId, { swap: e.target.checked })} />
                        Ref's player 1 is bracket player 2
                      </label>
                    )}
                    {em?.state === 'open' && (
                      <label className="flex items-center gap-1.5 text-xs text-zinc-400">
                        <input type="checkbox" checked={Boolean(it.pushResult)} onChange={(e) => set(it.localId, { pushResult: e.target.checked })} />
                        Send result to bracket
                      </label>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 text-sm">
                  {([['p1PlayerId', m.p1Name], ['p2PlayerId', m.p2Name]] as const).map(([field, typed]) => (
                    <label key={field} className="space-y-1">
                      <span className="text-xs text-zinc-500">Typed: "{typed}"</span>
                      <select value={it[field] ?? ''} onChange={(e) => set(it.localId, { [field]: e.target.value || null })}
                        className={`w-full rounded-lg px-2 py-2 ${it[field] ? 'bg-zinc-800' : 'bg-red-950 text-red-200'}`}>
                        <option value="">Pick player…</option>
                        {proposal.roster.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
          {err && <p className="text-sm text-red-400">{err}</p>}
          <button disabled={!!busy || !items.some((i) => i.p1PlayerId && i.p2PlayerId)} onClick={commit}
            className="w-full rounded-xl bg-amber-500 py-3 font-black text-black disabled:opacity-40">
            {busy || `Save stats for ${items.filter((i) => i.p1PlayerId && i.p2PlayerId).length} match(es)`}
          </button>
          {items.some((i) => !i.p1PlayerId || !i.p2PlayerId) && (
            <p className="text-xs text-zinc-500">Matches without both players picked are skipped and stay on this device.</p>
          )}
        </section>
      )}
      {err && !proposal && <p className="text-sm text-red-400">{err}</p>}
    </main>
  );
}
