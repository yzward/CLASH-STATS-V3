'use client';
import { Check, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface Held {
  id: string;
  playedAt: string;
  event: string | null;
  reason: string | null;
  players: { name: string; points: number; winner: boolean }[];
}

/** Organiser view: results waiting to count for stats (synced, temp-ref, disputed or organiser sign-off). */
export function HeldResults() {
  const [list, setList] = useState<Held[] | null>(null);
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState(false);

  const load = () =>
    fetch('/api/results', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .then((j) => setList(j.results ?? []))
      .catch(() => {});

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);

  async function act(id: string, action: 'accept' | 'decline') {
    setBusy(id);
    await fetch(`/api/results/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) });
    await load();
    setBusy('');
  }

  if (!list?.length) return null;
  const shown = open ? list : list.slice(0, 4);

  return (
    <section className="card space-y-3 p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-accent"><ShieldCheck size={20} /></span>
        <div className="flex-1">
          <h2 className="text-lg font-black italic">Results to accept</h2>
          <p className="text-xs text-muted">They don&apos;t count for stats until you accept them.</p>
        </div>
        <span className="rounded-full bg-yellow-400 px-2.5 py-0.5 text-xs font-black text-black">{list.length}</span>
      </div>
      {shown.map((r) => (
        <div key={r.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 ${r.reason?.startsWith('disputed') ? 'border-red-500/40 bg-red-500/[0.06]' : 'border-border bg-raised'}`}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">
              {r.players.map((p, i) => (
                <span key={i}>
                  {i > 0 && <span className="text-muted"> v </span>}
                  <span className={p.winner ? 'font-black' : 'text-zinc-400'}>{p.name} {p.points}</span>
                </span>
              ))}
            </p>
            <p className="label truncate">
              {[r.reason, r.event, new Date(r.playedAt).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button disabled={busy === r.id} onClick={() => act(r.id, 'decline')} aria-label="Decline"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-red-500/10 text-red-300 hover:bg-red-500/20"><X size={18} /></button>
          <button disabled={busy === r.id} onClick={() => act(r.id, 'accept')} aria-label="Accept"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-green-500/15 text-green-300 hover:bg-green-500/25"><Check size={18} /></button>
        </div>
      ))}
      {list.length > 4 && (
        <button onClick={() => setOpen(!open)} className="label w-full text-center hover:text-white">{open ? 'Show fewer' : `Show all ${list.length}`}</button>
      )}
    </section>
  );
}
