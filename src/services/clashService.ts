import { Participant, Match, Tournament } from '../types';

const RAILWAY_URL = 'https://clashevents.up.railway.app';
const CLASH_TOKEN = import.meta.env.VITE_CLASH_TOKEN;

async function fetchFromRailway(endpoint: string, options: RequestInit = {}) {
  const url = `${RAILWAY_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  
  const response = await fetch(url, {
    ...options,
    headers: {
      'Accept': 'application/json',
      'Authorization': `Bearer ${CLASH_TOKEN}`,
      ...options.headers,
    }
  });
  
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${text.substring(0, 100)}`);
  }

  try {
    return JSON.parse(text);
  } catch (e) {
    return text; // Might not be JSON
  }
}

export async function createTournament(name: string, type: string, options?: any): Promise<Tournament> {
  const body = {
    name: name,
    club_id: options?.club_id || 0,
    dashboard_public: options?.dashboard_public !== undefined ? options.dashboard_public : true
  };

  const data = await fetchFromRailway('/tournaments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  return {
    id: data.id,
    name: data.name,
    url: `${RAILWAY_URL}/tournaments/${data.id}`,
    tournament_type: type,
    participants: [],
    matches: []
  };
}

export async function syncTournament(tournamentId: string): Promise<Tournament> {
  try {
    // Fetch matches
    const matchesData = await fetchFromRailway(`/tournaments/${tournamentId}/matches`);
    
    // Fetch participants
    let participantsData = [];
    try {
      participantsData = await fetchFromRailway(`/tournaments/${tournamentId}/participants`);
    } catch (e) {
      console.warn('Could not fetch participants from Railway, using empty list');
    }

    return {
      id: Number(tournamentId) || 0,
      name: `Clash Engine Tournament ${tournamentId}`,
      url: `${RAILWAY_URL}/tournaments/${tournamentId}`,
      tournament_type: 'unknown',
      participants: Array.isArray(participantsData) ? participantsData.map((p: any) => ({
        id: p.id,
        name: p.name,
        display_name: p.display_name || p.name,
      })) : [],
      matches: Array.isArray(matchesData) ? matchesData.map((m: any) => ({
        id: m.id,
        player1_id: m.player1_id,
        player2_id: m.player2_id,
        state: m.state,
        suggested_play_order: m.suggested_play_order || 0,
        round: m.round || 1,
        group_id: m.group_id || null,
      })) : [],
    };
  } catch (e: any) {
    throw e;
  }
}

export async function updateMatchResult(tournamentId: string | number, matchId: string | number, score1: number, score2: number, winnerId: number): Promise<void> {
  const url = `/tournaments/${tournamentId}/matches/${matchId}`;
  
  const body = {
    scores_csv: `${score1}-${score2}`,
    winner_id: winnerId
  };

  await fetchFromRailway(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
}

export async function reopenMatch(tournamentId: string | number, matchId: string | number): Promise<void> {
  const url = `/tournaments/${tournamentId}/matches/${matchId}`;
  await fetchFromRailway(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      scores_csv: '',
      winner_id: null
    })
  });
}

export async function scanTournaments(): Promise<any[]> {
  // Not specified, return empty
  return [];
}

export function parseTournamentId(input: string, communityId?: string): { id: string, communityId?: string } {
  const id = input.trim().split('/').pop() || input.trim();
  return { id, communityId };
}

export async function pushParticipants(tournamentId: string, participants: any[]): Promise<void> {
  const url = `/tournaments/${tournamentId}/participants`;
  
  await fetchFromRailway(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ 
      participants 
    })
  });
}
