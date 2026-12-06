import type { MatchRules } from './scoring';
import type { EventMatch, Phase } from './types';

export const PHASES: { key: Phase; label: string }[] = [
  { key: 'group', label: 'Group stage' },
  { key: 'bracket', label: 'Bracket' },
  { key: 'grand_final', label: 'Grand final' },
];

export type StageRules = Partial<Record<Phase, MatchRules>>;

/**
 * The rules one match is played to: the event's rules unless the organiser set different ones for
 * that part of the event. A grand final with no rules of its own follows the bracket's.
 * Bracket-owned rules (Clash Engine) always win.
 */
export function rulesFor(
  ev: { rules: MatchRules; rulesFrom: 'bracket' | 'event' | 'default'; stageRules?: StageRules },
  match: Pick<EventMatch, 'phase'> | undefined,
): MatchRules {
  if (ev.rulesFrom === 'bracket' || !match?.phase) return ev.rules;
  const s = ev.stageRules ?? {};
  return s[match.phase] ?? (match.phase === 'grand_final' ? s.bracket : undefined) ?? ev.rules;
}

export const rulesText = (r: MatchRules) => `First to ${r.pointCap}${r.setsToWin > 1 ? ` · Bo${r.setsToWin * 2 - 1}` : ''}`;

/** "first to 5, best of 3" for sentences. */
export const rulesSentence = (r: MatchRules) => `first to ${r.pointCap}${r.setsToWin > 1 ? `, best of ${r.setsToWin * 2 - 1}` : ''}`;

export const isRules = (v: unknown): v is MatchRules =>
  !!v && typeof v === 'object' &&
  [3, 4, 5, 7].includes((v as MatchRules).pointCap) && [1, 2].includes((v as MatchRules).setsToWin);
