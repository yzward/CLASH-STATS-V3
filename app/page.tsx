'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthBar, useMe } from '@/components/AuthBar';
import { allMatches } from '@/lib/store';

const RECENT = 'clash-ref:recent';

export default function Home() {
  const router = useRouter();
  const me = useMe();
  const [value, setValue] = useState('');
  const [recent, setRecent] = useState<{ id: string; name: string }[]>([]);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    try { setRecent(JSON.parse(localStorage.getItem(RECENT) ?? '[]')); } catch {}
    setPending(allMatches().filter((m) => m.finishedAt && !m.statsSaved).length);
  }, []);

  function go(e: React.FormEvent) {
    e.preventDefault();
    const v = value.trim();
    if (!v) return;
    // Bare UUIDs and bracket.clash.co.nz links are Clash Engine brackets.
    const key = /^[0-9a-f-]{36}$/i.test(v) || v.includes('bracket.clash.co.nz') ? `e:${v}` : v;
    router.push(`/e/${encodeURIComponent(key)}`);
  }

  return (
    <main className="mx-auto max-w-md space-y-8 p-6 pt-10">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Clash Ref</h1>
          <p className="mt-1 text-zinc-400">Scorer and match board for event day.</p>
        </div>
        <AuthBar me={me} />
      </header>

      <section className="space-y-3 rounded-2xl bg-zinc-900/60 p-4">
        <h2 className="font-bold">Online</h2>
        <p className="text-sm text-zinc-400">
          Pull matches from Challonge or the Clash Engine, push results back and save stats. Refs sign in with Discord or email.
        </p>
        <form onSubmit={go} className="space-y-2">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Challonge link, or Clash Engine bracket link / id"
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3"
          />
          <button className="w-full rounded-xl bg-violet-600 py-3 font-bold">Open event</button>
        </form>
        {recent.length > 0 && (
          <div className="space-y-1 pt-1">
            {recent.map((r) => (
              <Link key={r.id} href={`/e/${encodeURIComponent(r.id)}`} className="block truncate rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-800">
                {r.name}
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-2xl bg-zinc-900/60 p-4">
        <h2 className="font-bold">Offline</h2>
        <p className="text-sm text-zinc-400">
          No sign in, no wifi needed. Type the player names and score. Sync to the event or export CSV afterwards.
        </p>
        <Link href="/offline" className="block w-full rounded-xl bg-zinc-800 py-3 text-center font-bold">
          Open offline scorer
        </Link>
      </section>

      <Link href="/sync" className="block rounded-2xl bg-zinc-900/60 p-4">
        <span className="font-bold">Sync stats & export</span>
        <span className="block text-sm text-zinc-400">
          {pending ? `${pending} match${pending > 1 ? 'es' : ''} on this device waiting to sync` : 'Nothing waiting on this device'}
        </span>
      </Link>
    </main>
  );
}
