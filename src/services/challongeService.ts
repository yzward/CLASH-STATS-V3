import { Participant, Match, Tournament } from '../types';

async function fetchFromBackend(endpoint: string, options: RequestInit = {}) {
  const response = await fetch(`/api/challonge/${endpoint}`, {
    ...options,
    headers: {
      'Accept': 'application/json',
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
    throw new Error(`Invalid JSON: ${text.substring(0, 50)}...`);
  }
}

export async function syncTournament(tournamentId: string): Promise<Tournament> {
  // Try both variations (direct and gsnz- prefixed) if the ID doesn't already have a prefix
  const ids = tournamentId.includes('-') ? [tournamentId] : [tournamentId, `gsnz-${tournamentId}`];
  let lastError: any = null;

  for (const id of ids) {
    try {
      const url = `tournaments/${id}?include_participants=1&include_matches=1`;
      const result = await fetchFromBackend(url);
      
      if (result && result.tournament) {
        const t = result.tournament;
        return {
          id: t.id,
          name: t.name,
          url: t.url,
          tournament_type: t.tournament_type,
          participants: t.participants.map((p: any) => ({
            id: p.participant.id,
            name: p.participant.display_name || p.participant.name,
          })),
          matches: t.matches.map((m: any) => ({
            id: m.match.id,
            player1_id: m.match.player1_id,
            player2_id: m.match.player2_id,
            state: m.match.state,
            suggested_play_order: m.match.suggested_play_order,
            round: m.match.round,
            group_id: m.match.group_id,
          })),
        };
      }
    } catch (e: any) {
      lastError = e;
      // If it's a 404, we continue to try the next ID variation
      // Otherwise, we might want to stop (e.g., 401 Unauthorized)
      if (e.message && !e.message.includes('404')) {
        break;
      }
    }
  }

  throw lastError || new Error('Tournament not found');
}

export async function updateMatchResult(tournamentId: string | number, matchId: string | number, score1: number, score2: number, winnerId: number): Promise<void> {
  const url = `tournaments/${tournamentId}/matches/${matchId}`;
  
  const body = {
    match: {
      scores_csv: `${score1}-${score2}`,
      winner_id: winnerId
    }
  };

  await fetchFromBackend(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
}

export async function reopenMatch(tournamentId: string | number, matchId: string | number): Promise<void> {
  const url = `tournaments/${tournamentId}/matches/${matchId}/reopen`;
  
  await fetchFromBackend(url, {
    method: 'POST'
  });
}
