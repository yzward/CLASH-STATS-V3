'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserClient } from '@/lib/supabase/browser';

export interface Me {
  ref: { playerId: string | null; name: string; role: string; pass?: boolean } | null;
  allowed: boolean;
  canApprove?: boolean;
}

const ROLE_LABEL: Record<string, string> = { temp_ref: 'temp ref', remote_ref: 'remote ref' };

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    fetch('/api/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setMe)
      .catch(() => setMe({ ref: null, allowed: false }));
  }, []);
  return me;
}

export function AuthBar({ me }: { me: Me | null }) {
  const path = usePathname();
  const [busy, setBusy] = useState(false);
  const [emailMode, setEmailMode] = useState(false);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState('');
  if (!me) return <span className="label">…</span>;

  if (me.ref)
    return (
      <div className="flex items-center gap-2 text-xs">
        <span className={`rounded-full border px-3 py-1 font-black uppercase tracking-widest text-[10px] ${me.allowed ? 'border-primary/30 bg-primary/10 text-accent' : 'border-border bg-card text-muted'}`}>
          {me.ref.name} · {ROLE_LABEL[me.ref.role] ?? me.ref.role}
        </span>
        <button
          className="label hover:text-white"
          onClick={async () => {
            if (me.ref?.pass) await fetch('/api/ref-access', { method: 'DELETE' });
            else await browserClient().auth.signOut();
            location.reload();
          }}
        >
          Sign out
        </button>
      </div>
    );

  const redirectTo = () => `${location.origin}/auth/callback?next=${encodeURIComponent(path)}`;
  if (emailMode)
    return (
      <form
        className="flex items-center gap-2 text-xs"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const { error } = await browserClient().auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo(), shouldCreateUser: false } });
          setBusy(false);
          setSent(error ? error.message : 'Check your email for the sign-in link');
        }}
      >
        {sent ? (
          <span className="text-muted">{sent}</span>
        ) : (
          <>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com"
              className="w-44 rounded-full border border-border bg-card px-3 py-1.5" />
            <button disabled={busy} className="btn btn-primary !rounded-full !px-3 !py-1.5">Send link</button>
          </>
        )}
        <button type="button" className="label hover:text-white" onClick={() => { setEmailMode(false); setSent(''); }}>Back</button>
      </form>
    );

  return (
    <div className="flex items-center gap-2 text-xs">
      <button
        disabled={busy}
        className="btn btn-primary !rounded-full !px-3 !py-1.5 whitespace-nowrap"
        onClick={async () => {
          setBusy(true);
          await browserClient().auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: redirectTo() } });
        }}
      >
        Sign in<span className="hidden sm:inline"> with Discord</span>
      </button>
      <button className="label whitespace-nowrap hover:text-white" onClick={() => setEmailMode(true)}>or email</button>
      <Link href={`/ref?next=${encodeURIComponent(path)}`} className="label whitespace-nowrap hover:text-white">· temp ref</Link>
    </div>
  );
}
