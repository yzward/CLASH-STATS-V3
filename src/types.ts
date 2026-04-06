export type TournamentProvider = 'challonge' | 'startgg';

export interface TournamentService {
  syncTournament(id: string, user?: { uid: string, username: string } | null): Promise<Tournament>;
  updateMatchResult(tournamentId: string | number, matchId: string | number, score1: number, score2: number, winnerId: number, user?: { uid: string, username: string } | null): Promise<void>;
  reopenMatch(tournamentId: string | number, matchId: string | number, user?: { uid: string, username: string } | null): Promise<void>;
  scanTournaments(user?: { uid: string, username: string } | null): Promise<any[]>;
  parseTournamentId(input: string, communityId?: string): { id: string, communityId?: string };
  createTournament?(name: string, type: string, options?: any): Promise<Tournament>;
}

export interface Participant {
  id: number;
  name: string;
  display_name?: string;
  group_player_ids?: number[];
  final_rank?: number;
}

export interface Match {
  id: number;
  player1_id: number | null;
  player2_id: number | null;
  state: string;
  suggested_play_order: number;
  winConditions?: string; // e.g., "2x BUR, 1xEXT"
  round: number;
  group_id: number | null;
  player1_entrant_id?: number | string | null;
  player2_entrant_id?: number | string | null;
}

export interface Tournament {
  id: number;
  name: string;
  url: string;
  tournament_type: string;
  participants: Participant[];
  matches: Match[];
  status?: 'pending' | 'active' | 'completed';
}

export interface MatchLog {
  id?: string;
  timestamp: any;
  matchId: number | string;
  tournamentId: string;
  player1Name: string;
  player2Name: string;
  pointType: 'Xtreme' | 'Burst' | 'Over' | 'Spin' | 'Penalty' | 'Warning';
  scoringPlayer: 1 | 2;
  pointsAwarded: number;
  refereeId: string;
}

export interface MatchAssignment {
  id?: string;
  matchId: string;
  tournamentId: string;
  assignedToUid: string;
  assignedByUid: string;
  timestamp: any;
  startTime?: any;
  status?: 'grabbed' | 'assigned' | 'logged' | 'submitted';
  setsToWin?: number;
  pointCap?: number;
  feedback?: string;
  score1?: number;
  score2?: number;
  setsWon1?: number;
  setsWon2?: number;
  warning1?: number;
  warning2?: number;
  history?: any[];
  historyIndex?: number;
}

export interface UserProfile {
  uid: string;
  username: string;
  role: string; // 'admin', 'referee', or custom roles
  email: string;
  license?: string;
  discordId?: string;
  avatar?: string;
  permissions?: {
    can_manage_users: boolean;
    can_assign_matches: boolean;
    can_view_logs: boolean;
    can_ref_matches: boolean;
  };
}

export interface CustomRole {
  id: string;
  name: string;
  description: string;
  permissions: {
    can_manage_users: boolean;
    can_assign_matches: boolean;
    can_view_logs: boolean;
    can_ref_matches: boolean;
  };
}
