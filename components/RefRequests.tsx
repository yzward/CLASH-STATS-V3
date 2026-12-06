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
    <div className="space-y-2">
      <SubHead icon={<UserCheck size={16} />} title="Ref requests" count={pending.length} note={pending.length ? 'Passes last the day' : `${approved.length} on today`} />
      {[...pending, ...approved].map((r) => (
        <div key={r.id} className={`flex min-h-14 items-center gap-2 rounded-xl border px-3 py-2 ${r.status === 'pending' ? 'border-yellow-500/40 bg-yellow-500/[0.06]' : 'border-border bg-raised'}`}>
          {r.status === 'pending' && <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-yellow-400" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold">{r.name}</p>
            <p className="text-[13px] text-muted">{r.is_remote ? 'Remote ref' : 'Temp ref'} · {new Date(r.created_at).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })}</p>
          </div>
          {r.status === 'pending' ? (
            <>
              <button disabled={busy === r.id} onClick={() => act(r.id, 'deny')} aria-label={`Deny ${r.name}`}
                className="grid h-11 w-11 place-items-center rounded-xl bg-red-500/10 text-red-300 hover:bg-red-500/20"><X size={18} /></button>
              <button disabled={busy === r.id} onClick={() => act(r.id, 'approve')} aria-label={`Approve ${r.name}`}
                className="grid h-11 w-11 place-items-center rounded-xl bg-green-500/15 text-green-300 hover:bg-green-500/25 "><Check size={18} /></button>
            </>
          ) : (
            <button disabled={busy === r.id} onClick={() => act(r.id, 'deny')} className="min-h-11 rounded-xl px-3 text-[13px] font-semibold text-muted hover:text-red-300">Revoke</button>
          )}
        </div>
      ))}
    </div>
  );
}

/** Small heading for a block inside the organiser's "Needs you" card. */
export function SubHead({ icon, title, count, note }: { icon: React.ReactNode; title: string; count?: number; note?: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-accent">{icon}</span>
      <h3 className="text-[15px] font-black">{title}</h3>
      {count ? <span className="grid h-6 min-w-6 place-items-center rounded-full bg-yellow-400 px-1.5 text-[13px] font-black text-black">{count}</span> : null}
      {note && <span className="ml-auto text-[13px] text-muted">{note}</span>}
    </div>
  );
}
