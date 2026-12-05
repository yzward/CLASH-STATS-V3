'use client';
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { postJson } from '@/lib/client';
import { PageHeader, SectionTitle } from '@/components/ui';
import { AlertTriangle, ArrowLeftRight, Check, ChevronDown, Download, FileSpreadsheet, Sparkles } from 'lucide-react';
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


export default function Sync() {
  const me = useMe();
  const [list, setList] = useState<LocalMatch[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [eventKey, setEventKey] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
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

      {me?.canExport && !proposal && <div className="flex flex-wrap gap-2">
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
          {(() => {
            const ok = (i: Item) => !i.warning && !!i.p1PlayerId && !!i.p2PlayerId && (i.confidence === 'exact' || i.confidence === 'high');
            const check = items.filter((i) => !ok(i));
            const name = (id: string | null) => proposal.roster.find((r) => r.id === id)?.name ?? 'Pick player';
            return (
              <>
                <div className="card space-y-2 p-4">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-lg font-black italic">{proposal.event?.name ?? 'No bracket'}</p>
                      <p className="text-sm">
                        <span className="font-bold text-green-300">{items.length - check.length} ready</span>
                        {check.length > 0 && <span className="font-bold text-yellow-300"> · {check.length} to check</span>}
                      </p>
                    </div>
                    <button onClick={() => setProposal(null)} className="btn btn-ghost !py-1.5">Back</button>
                  </div>
                  <p className="text-xs text-muted">Tap any match to change it. Ready ones were matched by name{proposal.aiUsed ? ', time or AI' : ' or time'}.</p>
                </div>
                {[...check, ...items.filter(ok)].map((it) => {
                  const m = byId.get(it.localId)!;
                  const t = tally(m.events, m.rules);
                  const em = proposal.eventMatches.find((x) => x.id === it.eventMatchId);
                  const good = ok(it);
                  const isOpen = openIds.has(it.localId) || !good;
                  const toggle = () => setOpenIds((s) => { const n = new Set(s); if (n.has(it.localId)) n.delete(it.localId); else n.add(it.localId); return n; });
                  const [b1, b2] = it.swap ? [it.p2PlayerId, it.p1PlayerId] : [it.p1PlayerId, it.p2PlayerId];
                  return (
                    <div key={it.localId} className={`card overflow-hidden ${good ? '' : 'border-yellow-500/40'}`}>
                      <button type="button" onClick={toggle} className="flex w-full items-center gap-3 p-4 text-left">
                        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${good ? 'bg-green-500/15 text-green-300' : 'bg-yellow-500/15 text-yellow-300'}`}>
                          {good ? <Check size={15} /> : <AlertTriangle size={14} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">
                            {name(b1)} <span className="text-muted">v</span> {name(b2)}
                            <span className="ml-2 font-mono text-xs font-normal text-muted">{scoresCsv(t, m.rules).csv}</span>
                          </span>
                          <span className="block truncate text-[11px] text-muted">
                            {em ? em.label.split(':')[0] : 'Not a bracket match'} · typed &quot;{m.p1Name}&quot; v &quot;{m.p2Name}&quot;
                          </span>
                        </span>
                        <ChevronDown size={16} className={`shrink-0 text-muted transition ${isOpen ? 'rotate-180' : ''}`} />
                      </button>
                      {isOpen && (
                        <div className="space-y-3 border-t border-border p-4 pt-3">
                          <p className={`text-xs ${it.warning ? 'text-amber-400' : 'text-muted'}`}>
                            {it.warning ? `⚠ ${it.warning}` : !it.p1PlayerId || !it.p2PlayerId ? 'Pick both players.' : it.reason}
                          </p>
                          {proposal.event && (
                            <select value={it.eventMatchId ?? ''} onChange={(e) => {
                              const id = e.target.value || null;
                              const x = proposal.eventMatches.find((y) => y.id === id);
                              set(it.localId, { eventMatchId: id, pushResult: Boolean(x && x.state === 'open' && !m.pushed) });
                            }} className="field w-full !py-2">
                              <option value="">Not a bracket match (stats only)</option>
                              {proposal.eventMatches.map((x) => (
                                <option key={x.id} value={x.id}>{x.label}{x.state === 'complete' ? ' (reported)' : ''}</option>
                              ))}
                            </select>
                          )}
                          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2 text-sm">
                            {([['p1PlayerId', m.p1Name], ['p2PlayerId', m.p2Name]] as const).map(([field, typed], i) => (
                              <Fragment key={field}>
                                {i === 1 && (
                                  <button type="button" onClick={() => set(it.localId, { swap: !it.swap })} aria-label="Swap sides"
                                    className="btn btn-ghost mb-0.5 !px-2.5 !py-2"><ArrowLeftRight size={14} /></button>
                                )}
                                <label className="min-w-0 space-y-1">
                                  <span className="block truncate text-[11px] text-muted">Typed &quot;{typed}&quot;</span>
                                  <select value={it[field] ?? ''} onChange={(e) => set(it.localId, { [field]: e.target.value || null })}
                                    className={`field w-full !py-2 ${it[field] ? '' : '!border-red-500/40 text-red-300'}`}>
                                    <option value="">Pick player…</option>
                                    {proposal.roster.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                                  </select>
                                </label>
                              </Fragment>
                            ))}
                          </div>
                          {em?.state === 'open' && (
                            <label className="flex items-center gap-2 text-xs text-muted">
                              <input type="checkbox" checked={Boolean(it.pushResult)} onChange={(e) => set(it.localId, { pushResult: e.target.checked })} />
                              Also send this result to the bracket
                            </label>
                          )}
                          {good && <button type="button" onClick={toggle} className="label hover:text-white">Done</button>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            );
          })()}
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
