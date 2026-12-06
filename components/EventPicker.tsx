'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

export interface Org { id: string; name: string; logo: string | null; colour: string | null; region: string | null }
export interface Ev { key: string; name: string; heldAt: string; status: string; orgId: string | null }

const OTHER = 'other';

// One fetch shared by the Today card and the picker.
let eventsReq: Promise<{ orgs: Org[]; events: Ev[] } | null> | null = null;
export const loadEvents = () =>
  (eventsReq ??= fetch('/api/events', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)).then((d) => {
    if (!d) eventsReq = null;
    return d;
  });

/** Pick an organisation by logo, then one of its events from a dropdown. */
export function EventPicker() {
  const router = useRouter();
  const [data, setData] = useState<{ orgs: Org[]; events: Ev[] } | null>(null);
  const [org, setOrg] = useState<string>('');
  const [key, setKey] = useState('');

  useEffect(() => {
    loadEvents()
      .then((d) => {
        if (!d) return;
        setData(d);
        const saved = localStorage.getItem('clash-ref:org');
        const ids = [...d.orgs.map((o: Org) => o.id), ...(d.events.some((e: Ev) => !e.orgId) ? [OTHER] : [])];
        setOrg(saved && ids.includes(saved) ? saved : ids[0] ?? '');
      })
      .catch(() => {});
  }, []);

  const tiles = useMemo(() => {
    if (!data) return [];
    const t = [...data.orgs].sort((a, b) => a.name.localeCompare(b.name));
    return data.events.some((e) => !e.orgId) ? [...t, { id: OTHER, name: 'Other events', logo: null, colour: null, region: null }] : t;
  }, [data]);
  const events = data?.events.filter((e) => (org === OTHER ? !e.orgId : e.orgId === org)) ?? [];

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setKey((events.find((e) => e.heldAt >= today) ?? events[0])?.key ?? '');
  }, [org, data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data?.events.length) return null;

  return (
    <div className="space-y-2">
      <p className="text-[13px] font-semibold text-muted">Pick an event</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tiles.map((o) => (
          <button key={o.id} type="button"
            onClick={() => { setOrg(o.id); localStorage.setItem('clash-ref:org', o.id); }}
            className={`flex w-24 shrink-0 flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition ${org === o.id ? 'border-primary bg-primary/10' : 'border-border bg-raised hover:border-primary/40'}`}>
            {o.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={o.logo} alt="" className="h-10 w-10 rounded-lg object-contain" />
            ) : (
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-white/5 font-display text-sm font-black italic" style={o.colour ? { color: o.colour } : undefined}>
                {o.id === OTHER ? '…' : o.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase()}
              </span>
            )}
            <span className="line-clamp-2 text-[13px] font-bold leading-tight">{o.name}</span>
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <select value={key} onChange={(e) => setKey(e.target.value)} className="field min-w-0 flex-1">
          {events.map((e) => (
            <option key={e.key} value={e.key}>
              {new Date(e.heldAt + 'T00:00').toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' })} · {e.name}
            </option>
          ))}
        </select>
        <button type="button" disabled={!key} onClick={() => router.push(`/e/${encodeURIComponent(key)}`)} className="btn btn-primary min-h-12 shrink-0 px-5 text-[13px]">Open</button>
      </div>
    </div>
  );
}
