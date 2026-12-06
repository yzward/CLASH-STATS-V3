'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserClient } from '@/lib/supabase/browser';

export interface Me {
  ref: { playerId: string | null; name: string; role: string; pass?: boolean } | null;
  allowed: boolean;
  canApprove?: boolean;
  /** Can bulk-sync device scores to an event (full ref roles, not day passes). */
  canSync?: boolean;
  canExport?: boolean;
  /** True when this came from the device cache because the server couldn't be reached. */
  cached?: boolean;
}

const ME_KEY = 'clash-ref:me';
/** How long a saved role keeps working offline. Day passes only last the day. */
const KEEP_MS = { account: 14 * 86400_000, pass: 18 * 3600_000 };

function savedMe(): Me | null {
  try {
    const s = JSON.parse(localStorage.getItem(ME_KEY) ?? 'null') as { me: Me; at: number } | null;
    if (!s?.me?.ref) return null;
    if (Date.now() - s.at > (s.me.ref.pass ? KEEP_MS.pass : KEEP_MS.account)) return null;
    return { ...s.me, cached: true };
  } catch {
    return null;
  }
}

const ROLE_LABEL: Record<string, string> = { temp_ref: 'temp ref', remote_ref: 'remote ref' };

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    // Roles stick on the device so tournament mode still works with no wifi. The server re-checks on every write.
    const offline = () => setMe(savedMe() ?? { ref: null, allowed: false });
    if (!navigator.onLine) return offline();
    fetch('/api/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((m: Me & { error?: string }) => {
        if (m.error) return offline();
        if (m.ref) localStorage.setItem(ME_KEY, JSON.stringify({ me: m, at: Date.now() }));
        else localStorage.removeItem(ME_KEY);
        setMe(m);
      })
      .catch(offline);
  }, []);
  return me;
}

export function AuthBar({ me }: { me: Me | null }) {
  const path = usePathname();
  if (!me) return <span className="label">…</span>;

  if (me.ref)
    return (
      <div className="flex min-w-0 items-center gap-2 text-xs">
        <span className={`min-w-0 max-w-[9.5rem] truncate whitespace-nowrap rounded-full border px-3 py-1 font-black uppercase tracking-widest text-[11px] max-sm:max-w-[6.5rem] ${me.allowed ? 'border-primary/30 bg-primary/10 text-accent' : 'border-border bg-card text-muted'}`}>
          {me.ref.name} · {ROLE_LABEL[me.ref.role] ?? me.ref.role}
        </span>
        <button
          className="label -my-3 min-h-11 whitespace-nowrap px-1 hover:text-ink"
          onClick={async () => {
            localStorage.removeItem(ME_KEY);
            if (me.ref?.pass) await fetch('/api/ref-access', { method: 'DELETE' });
            else await browserClient().auth.signOut();
            location.reload();
          }}
        >
          Sign out
        </button>
      </div>
    );

  return (
    <Link href={`/ref?next=${encodeURIComponent(path)}`} className="btn btn-primary !rounded-full !px-4 !py-1.5 whitespace-nowrap text-xs">
      Sign in
    </Link>
  );
}

/** Full sign-in (Discord or email link) for organisers and admins: a username pass can't approve. */
export function StaffSignIn({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [emailMode, setEmailMode] = useState(false);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const path = next;
  const redirectTo = () => `${location.origin}/auth/callback?next=${encodeURIComponent(path)}`;
  if (emailMode)
    return (
      <form
        className="space-y-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr('');
          if (!sent) {
            const { error } = await browserClient().auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo(), shouldCreateUser: false } });
            setBusy(false);
            if (error) return setErr(error.message);
            return setSent(email);
          }
          // The emailed code works on any site. The link in the email may open play.clash instead of this app.
          const { error } = await browserClient().auth.verifyOtp({ email: sent, token: code.trim(), type: 'email' });
          if (error) {
            setBusy(false);
            return setErr(/expired|invalid/i.test(error.message) ? 'That code is wrong or has expired. Check the latest email, or send a new one.' : error.message);
          }
          localStorage.removeItem(ME_KEY);
          location.href = path;
        }}
      >
        {sent ? (
          <>
            <p className="text-[13px] text-muted">We emailed a sign-in code to <b className="text-ink">{sent}</b>. Type it here (the link in the email may open play.clash instead).</p>
            <input value={code} onChange={(e) => { setErr(''); setCode(e.target.value.replace(/\D/g, '').slice(0, 10)); }} required minLength={6}
              inputMode="numeric" autoComplete="one-time-code" placeholder="Code from the email" aria-label="Sign-in code"
              className="field text-center font-mono text-xl tracking-[0.3em]" />
            <button disabled={busy || code.length < 6} className="btn btn-primary min-h-12 w-full">{busy ? 'Checking…' : 'Sign in with code'}</button>
          </>
        ) : (
          <>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email on your play.clash account"
              autoComplete="email" className="field" />
            <button disabled={busy} className="btn btn-primary min-h-12 w-full">{busy ? 'Sending…' : 'Email me a sign-in code'}</button>
          </>
        )}
        {err && <p className="text-sm text-red-400">{err}</p>}
        <button type="button" className="label min-h-11 w-full hover:text-ink" onClick={() => { if (sent) { setSent(''); setCode(''); } else setEmailMode(false); setErr(''); }}>
          {sent ? 'Send a new code' : 'Back'}
        </button>
      </form>
    );

  return (
    <div className="space-y-2">
      <button
        disabled={busy}
        className="btn min-h-12 w-full bg-[#5865F2] text-white hover:bg-[#4752c4]"
        onClick={async () => {
          setBusy(true);
          await browserClient().auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: redirectTo() } });
        }}
      >
        {busy ? 'Opening Discord…' : 'Sign in with Discord'}
      </button>
      <button className="btn btn-ghost min-h-12 w-full" onClick={() => setEmailMode(true)}>Sign in with email</button>
    </div>
  );
}
