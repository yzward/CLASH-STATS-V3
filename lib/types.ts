export type MatchState = 'pending' | 'open' | 'complete';

export interface EventMatch {
  id: number;
  identifier: string;
  round: number;
  order: number | null;
  state: MatchState;
  underway: boolean;
  p1: { id: number; name: string } | null;
  p2: { id: number; name: string } | null;
  winnerId: number | null;
  scores: string;
  isGroup: boolean;
}

export interface EventData {
  id: string;
  name: string;
  type: string;
  state: string;
  matches: EventMatch[];
  fetchedAt: string;
}

export type ReportAction =
  | { action: 'claim' }
  | { action: 'release' }
  | { action: 'reopen' }
  | { action: 'report'; csv: string; winner: 1 | 2 };
