'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const RECENT = 'clash-ref:recent';

export default function Home() {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [recent, setRecent] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    try { setRecent(JSON.parse(localStorage.getItem(RECENT) ?? '[]')); } catch {}
  }, []);

  function go(e: React.FormEvent) {
    e.preventDefault();
    if (value.trim()) router.push(`/e/${encodeURIComponent(value.trim())}`);
  }

  return (
    <main className="mx-auto max-w-md p-6 pt-16 space-y-8">
      <div>
        <h1 className="text-3xl font-black tracking-tight">Clash Ref</h1>
        <p className="text-zinc-400 mt-1">Match board and scorer for event day.</p>
      </div>
      <form onSubmit={go} className="space-y-3">
        <label className="block text-sm text-zinc-400">Challonge link or tournament ID</label>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="https://challonge.com/..."
          className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-4 py-3"
        />
        <button className="w-full rounded-xl bg-violet-600 py-3 font-bold">Open event</button>
      </form>
      {recent.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm text-zinc-500 uppercase tracking-wide">Recent</h2>
          {recent.map((r) => (
            <button
              key={r.id}
              onClick={() => router.push(`/e/${r.id}`)}
              className="block w-full text-left rounded-xl bg-zinc-900 px-4 py-3 hover:bg-zinc-800"
            >
              {r.name} <span className="text-zinc-500 text-xs">{r.id}</span>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
