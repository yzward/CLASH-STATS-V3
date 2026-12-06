export type MatchState = 'pending' | 'open' | 'complete';
export type Source = 'challonge' | 'engine';

export interface Side {
  /** Provider participant id (Challonge participant / engine bracket_participants.id), as a string. */
  id: string;
  name: string;
  /** CSP players.id when the provider knows it (engine) or we resolved it. */
  playerId?: string | null;
}

export type Phase = 'group' | 'bracket' | 'grand_final';

export interface EventMatch {
  id: string;
  identifier: string;
  round: number;
  stage: string;
  /** Which part of the event, for stage rules: group stage, main bracket, or grand final. */
  phase?: Phase;
  order: number | null;
  state: MatchState;
  underway: boolean;
  p1: Side | null;
  p2: Side | null;
  winnerSide: 1 | 2 | null;
  scores: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface EventRules {
  pointCap: number | null;
  setsToWin: number | null;
}

export interface EventData {
  /** Canonical key used in URLs: "<slug>" for Challonge, "e:<uuid>" for Clash Engine. */
  key: string;
  source: Source;
  sourceId: string;
  name: string;
  type: string;
  state: string;
  canClaim: boolean;
  canReopen: boolean;
  rules: EventRules;
  matches: EventMatch[];
  fetchedAt: string;
}

export interface ReportInput {
  winner: 1 | 2;
  /** Sets won, or points for single-set matches. */
  score1: number;
  score2: number;
  csv: string;
  /** Points per player across the match (for the engine). */
  points1: number;
  points2: number;
  setsToWin: number;
}

/** Who has a bracket match (CSP matches.ref_id / status 'grabbed', or a temp ref in Clash Ref's note). */
export interface Hold {
  /** 'p:<player id>' or 't:<temp ref pass id>' */
  holder: string;
  name: string;
  /** Put on this ref by an organiser (vs grabbed by the ref themselves). */
  assigned: boolean;
  status: string;
  /** Last change to the match row, for spotting grabs nobody is scoring. */
  since: string;
}
