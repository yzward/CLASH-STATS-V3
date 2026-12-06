import 'server-only';
import { isRules, PHASES, type StageRules } from './phase';
import type { MatchRules } from './scoring';
import { tournamentFor } from './stats';
import type { SignOffMode } from './store';
import { adminClient } from './supabase/server';
import type { EventData } from './types';

export const DEFAULT_RULES: MatchRules = { pointCap: 5, setsToWin: 1 };
export type RulesFrom = 'bracket' | 'event' | 'default';
export type EventSettings = { rules: MatchRules; from: RulesFrom; signOff: SignOffMode; stageRules: StageRules; tournamentId: string | null; canSaveSettings: boolean };

/** tournaments.ref_settings: who accepts results and per-stage rules. Anything unexpected is dropped. */
export function cleanSettings(v: unknown): { signOff?: SignOffMode; stages?: StageRules } {
  const o = (v && typeof v === 'object' ? v : {}) as { signOff?: unknown; stages?: Record<string, unknown> };
  const out: { signOff?: SignOffMode; stages?: StageRules } = {};
  if (o.signOff === 'off' || o.signOff === 'players' || o.signOff === 'admin') out.signOff = o.signOff;
  const stages: StageRules = {};
  for (const { key } of PHASES) {
    const r = o.stages?.[key] as MatchRules | undefined;
    if (isRules(r)) stages[key] = { pointCap: r.pointCap, setsToWin: r.setsToWin };
  }
  if (Object.keys(stages).length) out.stages = stages;
  return out;
}

/**
 * What every device must use for this event. Set by an organiser, never by a ref:
 * Clash Engine brackets carry their own cap / best-of; Challonge events use the linked CSP
 * tournament's point_cap / sets_to_win, with optional per-stage overrides in ref_settings;
 * otherwise first to 5, one set. Who accepts a result comes from ref_settings for both.
 */
export async function eventRules(ev: EventData): Promise<EventSettings> {
  const t = await tournamentFor(ev).catch(() => null);
  let row: { point_cap?: number | null; sets_to_win?: number | null; ref_settings?: unknown } | null = null;
  let canSaveSettings = false;
  if (t) {
    const db = adminClient();
    // ref_settings may not exist yet: fall back to the rule columns alone.
    const a = await db.from('tournaments').select('point_cap, sets_to_win, ref_settings').eq('id', t).maybeSingle();
    canSaveSettings = !a.error;
    row = a.error ? (await db.from('tournaments').select('point_cap, sets_to_win').eq('id', t).maybeSingle()).data : a.data;
  }
  const s = cleanSettings(row?.ref_settings);
  const base = { signOff: s.signOff ?? ('off' as SignOffMode), tournamentId: t, canSaveSettings };
  if (ev.rules.pointCap && ev.rules.setsToWin)
    return { ...base, rules: { pointCap: ev.rules.pointCap, setsToWin: ev.rules.setsToWin }, from: 'bracket', stageRules: {} };
  const stageRules = s.stages ?? {};
  if (row?.point_cap || row?.sets_to_win)
    return { ...base, rules: { pointCap: row.point_cap ?? DEFAULT_RULES.pointCap, setsToWin: row.sets_to_win ?? DEFAULT_RULES.setsToWin }, from: 'event', stageRules };
  return { ...base, rules: { ...DEFAULT_RULES }, from: 'default', stageRules };
}
