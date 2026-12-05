'use client';
import { CheckCircle2, Clock, UserCheck, XCircle } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from '@/components/ui';


type Status = { status: 'pending' | 'approved' | 'denied' | 'expired' | null; name?: string; remote?: boolean };

/** Temp / remote ref access: type your name, an organiser approves it on their device. */
export default function RefAccessPage() {
  return <Suspense><RefAccess /></Suspense>;
}

function RefAccess() {
  const next = useSearchParams().get('next') || '/';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const [s, setS] = useState<Status | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [remote, setRemote] = useState(true);
  const [err, setErr] = useState('');

  const load = () => fetch('/api/ref-access', { cache: 'no-store' }).then((r) => r.json()).then(setS).catch(() => {});

  useEffect(() => {
    load();
  }, []);

  // Wait for the organiser.
  useEffect(() => {
    if (s?.status !== 'pending') return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [s?.status]);

  async function request(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const r = await fetch('/api/ref-access', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, remote }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? 'Something went wrong');
    setS(j);
  }

  async function cancel() {
    await fetch('/api/ref-access', { method: 'DELETE' });
    setS({ status: null });
  }

  const kind = s?.remote ? 'remote ref' : 'temp ref';

  return (
    <main className="mx-auto max-w-lg space-y-6 p-5 pt-6">
      <PageHeader back={safeNext} title="Ref access" subtitle="No account needed. An organiser approves you for today." />

      {!s ? (
        <p className="label">…</p>
      ) : s.status === 'pending' ? (
        <section className="card space-y-4 p-6 text-center">
          <Clock size={44} className="mx-auto animate-pulse text-accent" />
          <div>
            <h2 className="text-xl font-black italic">Waiting for approval</h2>
            <p className="mt-1 text-sm text-muted">Hi {s.name}, ask an organiser to approve your {kind} request on their device.</p>
          </div>
          <span className="inline-block rounded-full border border-yellow-500/30 bg-yellow-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-yellow-300">Pending</span>
          <div><button onClick={cancel} className="label hover:text-white">Cancel request</button></div>
        </section>
      ) : s.status === 'approved' ? (
        <section className="card space-y-4 p-6 text-center">
          <CheckCircle2 size={44} className="mx-auto text-green-400" />
          <div>
            <h2 className="text-xl font-black italic">You&apos;re in, {s.name}</h2>
            <p className="mt-1 text-sm text-muted">Approved as a {kind} on this device for today.</p>
          </div>
          <Link href={safeNext} className="btn btn-primary w-full py-3.5">Start reffing</Link>
          <button onClick={cancel} className="label hover:text-white">Sign out</button>
        </section>
      ) : (
        <section className="card space-y-4 p-5">
          {(s.status === 'denied' || s.status === 'expired') && (
            <p className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
              <XCircle size={16} /> {s.status === 'denied' ? 'Your last request was declined.' : 'Your pass has expired.'} You can ask again.
            </p>
          )}
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-accent"><UserCheck size={20} /></span>
            <div>
              <h2 className="text-lg font-black italic">Ref for the day</h2>
              <p className="text-xs text-muted">Pick one, then an organiser accepts you.</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {([[true, 'Remote ref', 'I have a CSP account'], [false, 'Temp ref', 'No account']] as const).map(([v, t, d]) => (
              <button key={t} type="button" onClick={() => { setRemote(v); setErr(''); }}
                className={`rounded-xl border p-3 text-left transition ${remote === v ? 'border-primary bg-primary/10' : 'border-border bg-raised hover:border-primary/40'}`}>
                <span className="block text-sm font-black italic">{t}</span>
                <span className="block text-[11px] text-muted">{d}</span>
              </button>
            ))}
          </div>
          <form onSubmit={request} className="space-y-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={remote ? 'Your CSP username' : 'Your name'} required minLength={2} maxLength={40}
              autoComplete="off" autoCapitalize="none" className="field" />
            <button disabled={busy} className="btn btn-primary w-full py-3.5">{busy ? 'Sending…' : `Request ${remote ? 'remote' : 'temp'} ref access`}</button>
            {err && <p className="text-sm text-red-300">{err}</p>}
          </form>
        </section>
      )}
    </main>
  );
}
