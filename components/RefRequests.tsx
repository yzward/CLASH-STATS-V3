'use client';
import { Check, UserCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface Req { id: string; name: string; status: 'pending' | 'approved'; is_remote: boolean; created_at: string }

/** Organiser view: approve / deny temp and remote refs, revoke today's passes. */
export function RefRequests({ onCount }: { onCount?: (n: number) => void } = {}) {
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [busy, setBusy] = useState('');

  const load = () =>
    fetch('/api/ref-access/requests', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { requests: [] }))
      .then((j) => { setReqs(j.requests ?? []); onCount?.((j.requests ?? []).filter((r: Req) => r.status === 'pending').length); })
      .catch(() => {});

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, []);

  async function act(id: string, action: 'approve' | 'deny') {
    setBusy(id);
    await fetch(`/api/ref-access/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) });
    await load();
    setBusy('');
  }

  if (!reqs?.length) return null;
  const pending = reqs.filter((r) => r.status === 'pending');
  const approved = reqs.filter((r) => r.status === 'approved');

  return (
    <section className="card space-y-3 p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-accent"><UserCheck size={20} /></span>
        <div className="flex-1">
          <h2 className="text-lg font-black italic">Ref requests</h2>
          <p className="text-xs text-muted">Temp and remote refs waiting on you. Passes last the day.</p>
        </div>
        {pending.length > 0 && (
          <span className="rounded-full bg-yellow-400 px-2.5 py-0.5 text-xs font-black text-black">{pending.length}</span>
        )}
      </div>
      {[...pending, ...approved].map((r) => (
        <div key={r.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 ${r.status === 'pending' ? 'border-yellow-500/40 bg-yellow-500/[0.06]' : 'border-border bg-raised'}`}>
          {r.status === 'pending' && <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-yellow-400" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{r.name}</p>
            <p className="label">{r.is_remote ? 'Remote ref · CSP player' : 'Temp ref'} · {new Date(r.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>
          </div>
          {r.status === 'pending' ? (
            <>
              <button disabled={busy === r.id} onClick={() => act(r.id, 'deny')} aria-label="Deny"
                className="grid h-9 w-9 place-items-center rounded-lg bg-red-500/10 text-red-300 hover:bg-red-500/20"><X size={18} /></button>
              <button disabled={busy === r.id} onClick={() => act(r.id, 'approve')} aria-label="Approve"
                className="grid h-9 w-9 place-items-center rounded-lg bg-green-500/15 text-green-300 hover:bg-green-500/25"><Check size={18} /></button>
            </>
          ) : (
            <button disabled={busy === r.id} onClick={() => act(r.id, 'deny')} className="label hover:text-red-300">Revoke</button>
          )}
        </div>
      ))}
    </section>
  );
}
