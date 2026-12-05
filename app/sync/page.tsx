'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { postJson } from '@/lib/client';
import { PageHeader, Pill, SectionTitle } from '@/components/ui';
import { Clock, Download, FileSpreadsheet, Sparkles } from 'lucide-react';
import { fromDevice, saveFile, workbook } from '@/lib/workbook';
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

const CONF = { exact: 'good', high: 'good', medium: 'warn', low: 'bad' } as const;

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
          return { ...i, events: m.events, rules: m.rules, startedAt: m.startedAt, signOff: m.signOff };
        }),
      });
      for (const r of results) {
        const m = byId.get(r.localId);
        if (!m) continue;
        putMatch(r.ok
          ? { ...m, statsSaved: true, pushed: m.pushed || Boolean(r.pushed), note: r.status === 'held' ? 'Waiting for organiser approval' : undefined, eventKey: m.eventKey ?? proposal.event?.key, eventName: m.eventName ?? proposal.event?.name }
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
    <main className="mx-auto max-w-4xl space-y-6 p-5 pb-16">
      <PageHeader back="/" backLabel="Home" title="Sync & export" right={<AuthBar me={me} />}
        subtitle="Match what was scored on this device to the event, check it, then send it for approval." />

      {me?.canExport && <div className="flex flex-wrap gap-2">
        <button disabled={!list.length} onClick={() => saveFile(`clash-results-${stamp}.xlsx`, workbook(list.map(fromDevice)))}
          className="btn btn-primary"><FileSpreadsheet size={14} /> Excel workbook</button>
        <button disabled={!list.length} onClick={() => download(`clash-matches-${stamp}.csv`, matchesCsv(list))}
          className="btn btn-ghost"><Download size={14} /> Matches CSV</button>
        <button disabled={!list.length} onClick={() => download(`clash-finishes-${stamp}.csv`, finishesCsv(list))}
          className="btn btn-ghost"><Download size={14} /> Finishes CSV</button>
      </div>}

      {done && (
        <div className="card space-y-1 border-emerald-500/30 p-4 text-sm">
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

      {me && !me.canSync ? (
        <p className="card p-5 text-sm text-muted">
          {me.ref?.pass
            ? 'Temp and remote refs can\'t sync. Hand this device to an organiser, or export the CSV above and send it to them.'
            : me.canExport ? 'Syncing saves official stats, so it needs a ref or organiser role.' : 'Syncing and exporting are for refs and organisers. Ask ops if you need export access.'}
        </p>
      ) : me?.cached ? (
        <p className="card p-5 text-sm text-muted">You&apos;re offline. Your scores are safe on this device. Sync when you&apos;re back on wifi.</p>
      ) : !proposal ? (
        <section className="space-y-3">
          <SectionTitle>Event</SectionTitle>
          <input value={eventKey} onChange={(e) => setEventKey(e.target.value)} placeholder="Challonge or Clash Engine link. Leave blank for a casual session"
            className="field" />
          <div className="pt-2"><SectionTitle count={pending.length}>Waiting to sync</SectionTitle></div>
          {pending.length === 0 && <p className="card p-5 text-center text-sm text-muted">Nothing to sync on this device.</p>}
          {pending.map((m) => (
            <label key={m.localId} className="card flex cursor-pointer items-center gap-3 px-4 py-3 has-[:checked]:border-primary/40">
              <input type="checkbox" checked={selected.has(m.localId)} className="h-5 w-5 accent-[#7c3aed]"
                onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(m.localId); else n.delete(m.localId); return n; })} />
              <span className="min-w-0 flex-1 truncate font-bold">{m.p1Name} <span className="text-[10px] font-black tracking-widest text-zinc-600">VS</span> {m.p2Name}</span>
              <span className="shrink-0 text-[11px] text-muted">
                {[m.label, new Date(m.startedAt).toLocaleString('en-NZ', { weekday: 'short', hour: 'numeric', minute: '2-digit' }), m.pushed && 'result sent'].filter(Boolean).join(' · ')}
              </span>
            </label>
          ))}
          <button disabled={!selected.size || !!busy || !me} onClick={find}
            className="btn btn-primary w-full py-3.5">
            <Sparkles size={16} /> {busy || `Match ${selected.size} to ${eventKey.trim() ? 'the event' : 'players'}`}
          </button>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="card flex flex-wrap items-center gap-2 p-4 text-sm">
            <span className="font-display text-lg font-black italic">{proposal.event?.name ?? 'No bracket'}</span>
            <span className="text-xs text-muted">
              {proposal.aiUsed ? 'Matched by names, times and AI. Check anything not marked exact.' : 'Matched by names and times. Check anything not marked exact.'}
            </span>
            <button onClick={() => setProposal(null)} className="btn btn-ghost ml-auto !py-1.5">Back</button>
          </div>
          {items.map((it) => {
            const m = byId.get(it.localId)!;
            const t = tally(m.events, m.rules);
            const em = proposal.eventMatches.find((x) => x.id === it.eventMatchId);
            return (
              <div key={it.localId} className={`card space-y-3 p-4 ${it.warning ? 'border-amber-500/40' : ''}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">
                    {m.p1Name} vs {m.p2Name}
                  </span>
                  <span className="text-[11px] text-muted">
                    {t.winner === 1 ? m.p1Name : m.p2Name} won {scoresCsv(t, m.rules).csv} ·{' '}
                    {new Date(m.startedAt).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })} · ref {m.refName}
                  </span>
                  <span className="ml-auto"><Pill tone={CONF[it.confidence]}>{it.confidence}</Pill></span>
                </div>
                {it.reason && it.confidence !== 'exact' && <p className="flex items-center gap-1.5 text-xs text-muted">{/ min (after|before)/.test(it.reason) ? <Clock size={12} className="text-accent" /> : <Sparkles size={12} className="text-accent" />} {it.reason}</p>}
                {it.warning && <p className="text-xs text-amber-400">⚠ {it.warning}</p>}
                {proposal.event && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <select value={it.eventMatchId ?? ''} onChange={(e) => {
                      const id = e.target.value || null;
                      const x = proposal.eventMatches.find((y) => y.id === id);
                      set(it.localId, { eventMatchId: id, pushResult: Boolean(x && x.state === 'open' && !m.pushed) });
                    }} className="field min-w-0 flex-1 basis-full !py-2 sm:basis-auto">
                      <option value="">Not a bracket match (stats only)</option>
                      {proposal.eventMatches.map((x) => (
                        <option key={x.id} value={x.id}>{x.label}{x.state === 'complete' ? ' (reported)' : ''}</option>
                      ))}
                    </select>
                    {em && (
                      <label className="flex items-center gap-1.5 text-xs text-muted">
                        <input type="checkbox" checked={it.swap} onChange={(e) => set(it.localId, { swap: e.target.checked })} />
                        Ref's player 1 is bracket player 2
                      </label>
                    )}
                    {em?.state === 'open' && (
                      <label className="flex items-center gap-1.5 text-xs text-muted">
                        <input type="checkbox" checked={Boolean(it.pushResult)} onChange={(e) => set(it.localId, { pushResult: e.target.checked })} />
                        Send result to bracket
                      </label>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 text-sm">
                  {([['p1PlayerId', m.p1Name], ['p2PlayerId', m.p2Name]] as const).map(([field, typed]) => (
                    <label key={field} className="space-y-1">
                      <span className="text-[11px] text-muted">Typed: "{typed}"</span>
                      <select value={it[field] ?? ''} onChange={(e) => set(it.localId, { [field]: e.target.value || null })}
                        className={`field !py-2 ${it[field] ? '' : '!border-red-500/40 text-red-300'}`}>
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
            className="btn btn-gold w-full py-3.5">
            {busy || `Send ${items.filter((i) => i.p1PlayerId && i.p2PlayerId).length} for approval`}
          </button>
          {items.some((i) => !i.p1PlayerId || !i.p2PlayerId) && (
            <p className="text-center text-xs text-muted">Matches without both players picked are skipped and stay on this device.</p>
          )}
        </section>
      )}
      {err && !proposal && <p className="text-sm text-red-400">{err}</p>}
    </main>
  );
}
