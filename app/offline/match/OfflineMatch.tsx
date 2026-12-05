'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Scorer, ScorerHeader } from '@/components/Scorer';
import { Pill } from '@/components/ui';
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
        <p className="card p-5">That match isn't on this device.</p>
        <Link href="/offline" className="btn btn-ghost mt-4">Back</Link>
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
        <ScorerHeader
          back="/offline"
          backLabel="Matches"
          info={
            <>
              {m.label && <span className="font-display text-lg font-black italic">{m.label}</span>}
              <Pill tone="primary">First to {m.rules.pointCap}{m.rules.setsToWin > 1 && ` · Bo${m.rules.setsToWin * 2 - 1}`}</Pill>
              <span className="label">Ref {m.refName}</span>
            </>
          }
          right={<Pill>Offline</Pill>}
        />
      }
      finishPanel={() => (
        <button
          onClick={() => {
            putMatch({ ...m, finishedAt: new Date().toISOString() });
            router.push('/offline');
          }}
          className="btn btn-gold px-6 py-4 text-sm"
        >
          Save match
        </button>
      )}
    />
  );
}
