import 'server-only';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch with retries for event-day load: many refs submitting at once can hit Challonge rate limits (429),
 * brief upstream errors (5xx) or, on the engine, a revision clash (409) while another result is being saved.
 * Writes are only retried on responses that mean "not applied"; report() also checks the bracket afterwards,
 * so a write that did land is never reported twice.
 */
export async function fetchRetry(url: string, init: RequestInit, opts: { retryOn?: number[]; tries?: number } = {}) {
  const retryOn = opts.retryOn ?? [429, 502, 503, 504];
  const tries = opts.tries ?? 4;
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
      if (!retryOn.includes(res.status) || i === tries - 1) return res;
      const after = Number(res.headers.get('retry-after'));
      await sleep(after > 0 && after < 10 ? after * 1000 : 300 * 3 ** i + Math.random() * 250);
    } catch (e) {
      last = e;
      if (i === tries - 1) throw e;
      await sleep(300 * 3 ** i + Math.random() * 250);
    }
  }
  throw last;
}

/** Short shared cache for board polling: N devices on one event cost one upstream read per few seconds. */
const cache = new Map<string, { at: number; p: Promise<unknown> }>();
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.p as Promise<T>;
  const p = load();
  cache.set(key, { at: Date.now(), p });
  p.catch(() => cache.delete(key));
  if (cache.size > 200) for (const [k, v] of cache) if (Date.now() - v.at > ttlMs) cache.delete(k);
  return p;
}
export const forget = (key: string) => cache.delete(key);
