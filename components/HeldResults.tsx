'use client';
import { Check, ChevronDown, FileSpreadsheet, Link2, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { saveFile, workbook, type WbMatch } from '@/lib/workbook';

interface Side { id: string; name: string; score: number; winner: boolean }
interface Held {
  id: string;
  playedAt: string;
  label: string;
  flag: string | null;
  ref: string;
  p1: Side;
  p2: Side;
  points: WbMatch['points'];
}
interface Group { key: string; event: string; date: string; linked: boolean; ranked: boolean; results: Held[] }
interface Tourney { id: string; name: string; date: string; ranked: boolean }

const toWb = (g: Group, r: Held): WbMatch => ({
  playedAt: r.playedAt, event: g.event, label: r.label, ref: r.ref, p1: r.p1.name, p2: r.p2.name,
  score1: r.p1.score, score2: r.p2.score, winner: r.p1.winner ? r.p1.name : r.p2.winner ? r.p2.name : '',
  status: r.flag ? `Awaiting approval · ${r.flag}` : 'Awaiting approval', points: r.points,
});

/** Organiser view: every result waits here after the event, one batch per event. */
export function HeldResults({ onCount }: { onCount?: (n: number) => void } = {}) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState('');
  const [confirm, setConfirm] = useState('');
  const [tourneys, setTourneys] = useState<Tourney[]>([]);
  const [linking, setLinking] = useState('');
  const [pick, setPick] = useState('');

  const load = () =>
    fetch('/api/results', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { groups: [] }))
      .then((j) => { setGroups(j.groups ?? []); setTourneys(j.tournaments ?? []); onCount?.((j.groups ?? []).reduce((n: number, g: Group) => n + g.results.length, 0)); })
      .catch(() => {});

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  async function act(key: string, ids: string[], action: 'accept' | 'decline' | 'link', tournamentId?: string) {
    setBusy(key);
    await fetch('/api/results', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids, action, tournamentId }) });
    setConfirm('');
    setLinking('');
    setPick('');
    await load();
    setBusy('');
  }

  if (!groups?.length) return null;
  const total = groups.reduce((n, g) => n + g.results.length, 0);

  return (
    <section className="card space-y-3 p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-accent"><ShieldCheck size={20} /></span>
        <div className="flex-1">
          <h2 className="text-lg font-black italic">Results to approve</h2>
          <p className="text-xs text-muted">Offline results wait here. Glance at anything flagged, then approve the event.</p>
        </div>
        <span className="rounded-full bg-yellow-400 px-2.5 py-0.5 text-xs font-black text-black">{total}</span>
      </div>

      {groups.map((g) => {
        const flagged = g.results.filter((r) => r.flag);
        const ids = g.results.map((r) => r.id);
        const date = new Date(g.date + 'T00:00').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });
        const stamp = g.date.replace(/-/g, '');
        return (
          <div key={g.key} className="space-y-2 rounded-xl border border-border bg-raised p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{g.event}</p>
                <p className="label">
                  {date} · {g.results.length} result{g.results.length === 1 ? '' : 's'}
                  {flagged.length > 0 && <span className="text-yellow-300"> · {flagged.length} flagged</span>}
                </p>
              </div>
              <button onClick={() => setOpen(open === g.key ? '' : g.key)}
                className="label flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 hover:text-ink">
                {open === g.key ? 'Hide' : 'See all'} <ChevronDown size={14} className={`transition ${open === g.key ? 'rotate-180' : ''}`} />
              </button>
            </div>
            {!g.linked || linking === g.key ? (
              <div className={`space-y-2 rounded-lg border p-2.5 ${g.linked ? 'border-border' : 'border-yellow-500/30 bg-yellow-500/[0.05]'}`}>
                {!g.linked && <p className="text-xs text-yellow-200">Not linked to a tournament yet. Link it so these count toward player stats.</p>}
                <div className="flex gap-2">
                  <select value={linking === g.key ? pick : ''} onChange={(e) => { setLinking(g.key); setPick(e.target.value); }}
                    className="field min-w-0 flex-1 !py-2 text-sm">
                    <option value="">Pick the tournament…</option>
                    {tourneys.map((t) => (
                      <option key={t.id} value={t.id}>{t.name} · {t.date}{t.ranked ? '' : ' · not ranked'}</option>
                    ))}
                  </select>
                  <button disabled={!pick || linking !== g.key || busy === g.key} onClick={() => act(g.key, ids, 'link', pick)}
                    className="btn btn-primary shrink-0 !px-3 !py-2"><Link2 size={14} /> Link</button>
                  {g.linked && <button onClick={() => { setLinking(''); setPick(''); }} className="btn btn-ghost shrink-0 !px-3 !py-2">Cancel</button>}
                </div>
              </div>
            ) : (
              <p className="label">
                {g.ranked ? 'Ranking event' : <span className="text-yellow-300">Not a ranking event, so these won&apos;t count toward stats</span>}
                {' · '}<button onClick={() => { setLinking(g.key); setPick(''); }} className="underline hover:text-ink">change event</button>
              </p>
            )}
            <div className="flex gap-2">
              <button onClick={() => saveFile(`clash-results-${stamp}.xlsx`, workbook(g.results.map((r) => toWb(g, r))))}
                className="btn btn-ghost !px-3 !py-2"><FileSpreadsheet size={14} /> Excel</button>
              {confirm === g.key ? (
                <>
                  <button disabled={busy === g.key} onClick={() => act(g.key, ids, 'accept')} className="btn btn-gold flex-1 !py-2">
                    {busy === g.key ? 'Saving…' : g.linked ? `Yes, approve ${ids.length}` : `Approve ${ids.length} without stats`}
                  </button>
                  <button onClick={() => setConfirm('')} className="btn btn-ghost !px-3 !py-2">Cancel</button>
                </>
              ) : (
                <button onClick={() => setConfirm(g.key)} className="btn btn-primary flex-1 !py-2">
                  Approve all {ids.length}
                </button>
              )}
            </div>

            {(open === g.key || flagged.length > 0) && (
              <div className="space-y-1.5 pt-1">
                {flagged.length > 0 && open !== g.key && <p className="label text-yellow-300">Worth a look</p>}
                {(open === g.key ? [...flagged, ...g.results.filter((r) => !r.flag)] : flagged).map((r) => (
                  <div key={r.id} className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 ${r.flag?.startsWith('disputed') ? 'border-red-500/40 bg-red-500/[0.06]' : r.flag ? 'border-yellow-500/30 bg-yellow-500/[0.05]' : 'border-border'}`}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">
                        <span className={r.p1.winner ? 'font-black' : 'text-muted'}>{r.p1.name} {r.p1.score}</span>
                        <span className="text-muted"> v </span>
                        <span className={r.p2.winner ? 'font-black' : 'text-muted'}>{r.p2.name} {r.p2.score}</span>
                      </p>
                      <p className="label truncate">{[r.label, r.flag, r.ref && `ref ${r.ref}`].filter(Boolean).join(' · ')}</p>
                    </div>
                    <button disabled={busy === r.id} onClick={() => act(r.id, [r.id], 'decline')} aria-label="Decline"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-red-500/10 text-red-300 hover:bg-red-500/20"><X size={16} /></button>
                    <button disabled={busy === r.id} onClick={() => act(r.id, [r.id], 'accept')} aria-label="Approve"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-green-500/15 text-green-300 hover:bg-green-500/25"><Check size={16} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
