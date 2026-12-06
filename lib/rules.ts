import 'server-only';
import type { MatchRules } from './scoring';
import { tournamentFor } from './stats';
import { adminClient } from './supabase/server';
import type { EventData } from './types';

export const DEFAULT_RULES: MatchRules = { pointCap: 5, setsToWin: 1 };
export type RulesFrom = 'bracket' | 'event' | 'default';

/**
 * The rules every device must use for this event. Set by an organiser, never by a ref:
 * Clash Engine brackets carry their own (points_cap / best_of); Challonge events use the linked
 * CSP tournament's point_cap / sets_to_win; otherwise first to 5, one set.
 */
export async function eventRules(ev: EventData): Promise<{ rules: MatchRules; from: RulesFrom }> {
  if (ev.rules.pointCap && ev.rules.setsToWin) return { rules: { pointCap: ev.rules.pointCap, setsToWin: ev.rules.setsToWin }, from: 'bracket' };
  const t = await tournamentFor(ev).catch(() => null);
  if (t) {
    const { data, error } = await adminClient().from('tournaments').select('point_cap, sets_to_win').eq('id', t).maybeSingle();
    if (!error && data && (data.point_cap || data.sets_to_win))
      return {
        rules: { pointCap: data.point_cap ?? ev.rules.pointCap ?? DEFAULT_RULES.pointCap, setsToWin: data.sets_to_win ?? ev.rules.setsToWin ?? DEFAULT_RULES.setsToWin },
        from: 'event',
      };
  }
  return { rules: { pointCap: ev.rules.pointCap ?? DEFAULT_RULES.pointCap, setsToWin: ev.rules.setsToWin ?? DEFAULT_RULES.setsToWin }, from: ev.rules.pointCap ? 'bracket' : 'default' };
}
