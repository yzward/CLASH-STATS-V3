'use client';
import { useEffect, useState } from 'react';
import { checkPin, clearPin, getPin, setPin } from '@/lib/client';

/** Small inline PIN control. Writes need the PIN; reading the board does not. */
export function PinStatus({ onChange }: { onChange?: (ok: boolean) => void }) {
  const [has, setHas] = useState(false);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ok = Boolean(getPin());
    setHas(ok);
    onChange?.(ok);
  }, [onChange]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const ok = await checkPin(value.trim()).catch(() => false);
    setBusy(false);
    if (!ok) return setErr('That PIN is not right');
    setPin(value.trim());
    setHas(true);
    setOpen(false);
    setValue('');
    onChange?.(true);
  }

  if (has)
    return (
      <button
        className="text-xs rounded-full bg-emerald-900/50 text-emerald-300 px-3 py-1"
        onClick={() => { clearPin(); setHas(false); onChange?.(false); }}
        title="Tap to sign this device out"
      >
        Ref mode on
      </button>
    );

  return open ? (
    <form onSubmit={submit} className="flex items-center gap-2">
      <input
        autoFocus
        inputMode="numeric"
        type="password"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Event PIN"
        className="w-28 rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-1.5 text-sm"
      />
      <button disabled={busy} className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold">
        {busy ? '…' : 'Go'}
      </button>
      {err && <span className="text-xs text-red-400">{err}</span>}
    </form>
  ) : (
    <button className="text-xs rounded-full bg-zinc-800 px-3 py-1" onClick={() => setOpen(true)}>
      Enter ref PIN
    </button>
  );
}
