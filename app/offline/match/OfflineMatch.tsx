'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Scorer } from '@/components/Scorer';
import { getMatch, putMatch, type LocalMatch } from '@/lib/store';

export default function OfflineMatch() {
  const localId = useSearchParams().get('id') ?? '';
  const router = useRouter();
  const [m, setM] = useState<LocalMatch | null | undefined>(undefined);

  useEffect(() => setM(getMatch(localId)), [localId]);

  if (m === undefined) return null;
  if (m === null)
    return (
      <main className="p-6">
        <p>That match isn't on this device.</p>
        <Link href="/offline" className="text-violet-400 underline">Back</Link>
      </main>
    );

  const update = (next: LocalMatch) => {
    setM(next);
    putMatch(next);
  };

  return (
    <Scorer
      m={m}
      onChange={update}
      header={
        <div className="flex items-center gap-3 px-4 py-2 text-sm">
          <Link href="/offline" className="text-zinc-400">← Matches</Link>
          {m.label && <span className="text-zinc-300">{m.label}</span>}
          <span className="text-zinc-500">
            First to {m.rules.pointCap}
            {m.rules.setsToWin > 1 && `, best of ${m.rules.setsToWin * 2 - 1}`} · ref {m.refName}
          </span>
          <span className="ml-auto rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-300">Offline</span>
        </div>
      }
      finishPanel={() => (
        <button
          onClick={() => {
            putMatch({ ...m, finishedAt: new Date().toISOString() });
            router.push('/offline');
          }}
          className="rounded-xl bg-amber-500 px-6 py-4 text-lg font-black text-black"
        >
          Save match
        </button>
      )}
    />
  );
}
