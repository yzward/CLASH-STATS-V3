import { Participant, Match, Tournament } from '../types';
import { incrementChallongeApiCount, logApiUsage } from '../firebase';

async function fetchFromBackend(endpoint: string, options: RequestInit = {}, user?: { uid: string, username: string } | null) {
  // Increment the counter in Firestore
  if (user) {
    logApiUsage(user, 'challonge').catch(err => console.error("Error logging API usage:", err));
  } else {
    incrementChallongeApiCount().catch(err => console.error("Error incrementing API count:", err));
  }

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

export async function syncTournament(tournamentId: string, user?: { uid: string, username: string } | null): Promise<Tournament> {
  try {
    const url = `tournaments/${tournamentId}?include_participants=1&include_matches=1`;
    const result = await fetchFromBackend(url, {}, user);
    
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
          group_player_ids: p.participant.group_player_ids || [],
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
    throw e;
  }

  throw new Error('Tournament not found');
}

export async function updateMatchResult(tournamentId: string | number, matchId: string | number, score1: number, score2: number, winnerId: number, user?: { uid: string, username: string } | null): Promise<void> {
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
  }, user);
}

export async function reopenMatch(tournamentId: string | number, matchId: string | number, user?: { uid: string, username: string } | null): Promise<void> {
  const url = `tournaments/${tournamentId}/matches/${matchId}/reopen`;
  
  await fetchFromBackend(url, {
    method: 'POST'
  }, user);
}

export async function scanTournaments(user?: { uid: string, username: string } | null): Promise<any[]> {
  const data = await fetchFromBackend('tournaments.json?state=open', {}, user);
  return data.map((item: any) => item.tournament);
}

export function parseTournamentId(input: string, communityId?: string): { id: string, communityId?: string } {
  let id = input.trim();
  let community = communityId?.trim() || '';
  
  if (id.includes('challonge.com/')) {
    try {
      const urlStr = id.startsWith('http') ? id : `https://${id}`;
      const url = new URL(urlStr);
      const parts = url.pathname.replace(/^\/|\/$/g, '').split('/');
      const hostnameParts = url.hostname.split('.');
      const subdomain = hostnameParts.length > 2 ? hostnameParts[0] : null;
      
      if (subdomain && subdomain !== 'www' && subdomain !== 'challonge') {
        id = parts[0];
        community = community || subdomain;
      } else if (parts.length > 1 && (url.hostname === 'challonge.com' || url.hostname === 'www.challonge.com')) {
        id = parts[1];
        community = community || parts[0];
      } else {
        id = parts[0];
      }
    } catch (e) {
      id = id.split('challonge.com/').pop()?.split('?')[0] || id;
    }
  }

  if (community && !id.startsWith(`${community}-`)) {
    id = `${community}-${id}`;
  }

  return { id, communityId: community };
}
