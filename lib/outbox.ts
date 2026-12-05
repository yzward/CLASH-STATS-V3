'use client';
import { submitMatch } from './client';
import { tally } from './scoring';
import { allMatches, getMatch, putMatch } from './store';

const MAX_TRIES = 5;
let running = false;

/**
 * Resends online results that were finished on this device but never reached the bracket
 * (wifi dropped on Submit). Runs on load and whenever the device comes back online.
 */
export async function flushOutbox() {
  if (running || !navigator.onLine) return;
  running = true;
  try {
    const pending = allMatches().filter(
      (m) => m.mode === 'online' && m.eventKey && m.matchId && m.finishedAt && !m.pushed &&
        (m.tries ?? 0) < MAX_TRIES && tally(m.events, m.rules).finished,
    );
    for (const m of pending) {
      try {
        const res = await submitMatch(m.eventKey!, m.matchId!, { events: m.events, rules: m.rules, startedAt: m.startedAt, signOff: m.signOff });
        const cur = getMatch(m.localId) ?? m;
        putMatch({
          ...cur, pushed: true, statsSaved: res.stats.status !== 'needs_sync',
          note: res.stats.status === 'needs_sync' ? res.stats.reason : res.stats.status === 'held' ? 'Waiting for organiser approval' : undefined,
        });
      } catch (e) {
        const cur = getMatch(m.localId) ?? m;
        const tries = (cur.tries ?? 0) + 1;
        putMatch({ ...cur, tries, note: `${(e as Error).message}${tries >= MAX_TRIES ? ' (gave up resending: sync it from the Sync page)' : ''}` });
      }
    }
  } finally {
    running = false;
  }
}
