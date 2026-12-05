'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserClient } from '@/lib/supabase/browser';

export interface Me {
  ref: { playerId: string; name: string; role: string } | null;
  allowed: boolean;
}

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
  if (!me) return <span className="text-xs text-zinc-500">…</span>;

  if (me.ref)
    return (
      <div className="flex items-center gap-2 text-xs">
        <span className={`rounded-full px-3 py-1 ${me.allowed ? 'bg-emerald-900/50 text-emerald-300' : 'bg-zinc-800 text-zinc-300'}`}>
          {me.ref.name} · {me.ref.role}
        </span>
        <button
          className="text-zinc-500 underline"
          onClick={async () => {
            await browserClient().auth.signOut();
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
          <span className="text-zinc-300">{sent}</span>
        ) : (
          <>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com"
              className="w-44 rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1" />
            <button disabled={busy} className="rounded-full bg-indigo-600 px-3 py-1 font-semibold">Send link</button>
          </>
        )}
        <button type="button" className="text-zinc-500 underline" onClick={() => { setEmailMode(false); setSent(''); }}>Back</button>
      </form>
    );

  return (
    <div className="flex items-center gap-2 text-xs">
      <button
        disabled={busy}
        className="rounded-full bg-indigo-600 px-3 py-1 font-semibold"
        onClick={async () => {
          setBusy(true);
          await browserClient().auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: redirectTo() } });
        }}
      >
        Sign in with Discord
      </button>
      <button className="text-zinc-400 underline" onClick={() => setEmailMode(true)}>or email</button>
    </div>
  );
}
