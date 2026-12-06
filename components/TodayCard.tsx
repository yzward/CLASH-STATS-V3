'use client';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { loadEvents, type Ev } from './EventPicker';

const nzDay = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Pacific/Auckland' });

/** Home hero: today's event (or the next one within two days) with one tap into its board. */
export function TodayCard() {
  const [ev, setEv] = useState<Ev | null | undefined>(undefined);
  useEffect(() => {
    loadEvents().then((d) => {
      const today = nzDay();
      const soon = nzDay(new Date(Date.now() + 2 * 86400_000));
      const list = (d?.events ?? []).filter((e: Ev) => e.heldAt.slice(0, 10) >= today && e.heldAt.slice(0, 10) <= soon);
      setEv(list[0] ?? null);
    });
  }, []);
  if (!ev) return null;
  const isToday = ev.heldAt.slice(0, 10) === nzDay();
  const when = isToday ? 'Today' : new Date(ev.heldAt.slice(0, 10) + 'T00:00').toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'short' });
  const [title, ...rest] = ev.name.split(' | ');
  return (
    <section className="rounded-2xl bg-gradient-to-br from-primary to-[#4c1d95] p-5 text-white shadow-lg shadow-primary/20">
      <div className="flex items-center gap-2 text-[13px] font-bold">
        <span className="opacity-90">{when}</span>
        {isToday && <span className="h-2 w-2 rounded-full bg-green-400" aria-label="live" />}
        <span className="ml-auto opacity-80">{ev.key.startsWith('e:') ? 'Clash Engine' : 'Challonge'}</span>
      </div>
      <h2 className="mt-1.5 font-display text-3xl font-black italic leading-tight">{title}</h2>
      {rest.length > 0 && <p className="text-sm opacity-90">{rest.join(' · ')}</p>}
      <Link href={`/e/${encodeURIComponent(ev.key)}`} className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white text-sm font-black uppercase tracking-widest text-[#4c1d95] active:scale-[0.98]">
        Open the board <ArrowRight size={16} />
      </Link>
    </section>
  );
}
