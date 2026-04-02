import { Participant, Match, Tournament } from '../types';
import { logApiUsage } from '../firebase';

async function fetchFromBackend(query: string, variables: any = {}, user?: { uid: string, username: string } | null) {
  if (user) {
    logApiUsage(user, 'startgg').catch(err => console.error("Error logging API usage:", err));
  }

  const response = await fetch('/api/startgg/gql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables })
  });
  
  const result = await response.json();

  if (!response.ok) {
    throw new Error(`Start.gg API Error: ${result.details || response.statusText}`);
  }

  if (result.errors) {
    throw new Error(`Start.gg GraphQL Error: ${result.errors[0].message}`);
  }

  return result.data;
}

export async function syncTournament(slug: string, user?: { uid: string, username: string } | null): Promise<Tournament> {
  const query = `
    query TournamentQuery($slug: String) {
      tournament(slug: $slug) {
        id
        name
        url
        events {
          id
          name
          matchConfig {
            bracketType
            bestOf
          }
          sets(page: 1, perPage: 500) {
            nodes {
              id
              slots {
                entrant {
                  id
                  name
                }
              }
              state
              round
            }
          }
          entrants(query: { page: 1, perPage: 500 }) {
            nodes {
              id
              name
            }
          }
        }
      }
    }
  `;

  const data = await fetchFromBackend(query, { slug }, user);
  
  if (!data.tournament) throw new Error('Tournament not found');
  
  const event = data.tournament.events[0]; // Take the first event
  if (!event) throw new Error('No events found in this tournament');

  return {
    id: event.id,
    name: `${data.tournament.name} - ${event.name}`,
    url: `https://start.gg/${data.tournament.url}`,
    tournament_type: 'startgg',
    participants: event.entrants.nodes.map((e: any) => ({
      id: e.id,
      name: e.name,
      group_player_ids: []
    })),
    matches: event.sets.nodes.map((s: any) => ({
      id: s.id,
      player1_id: s.slots[0]?.entrant?.id || null,
      player2_id: s.slots[1]?.entrant?.id || null,
      player1_entrant_id: s.slots[0]?.entrant?.id || null,
      player2_entrant_id: s.slots[1]?.entrant?.id || null,
      state: s.state === 3 ? 'complete' : 'open', // 3 is COMPLETED in start.gg
      suggested_play_order: 0,
      round: s.round,
      group_id: null
    }))
  };
}

export async function updateMatchResult(tournamentId: string | number, matchId: string | number, score1: number, score2: number, winnerId: number, user?: { uid: string, username: string } | null): Promise<void> {
  // 1. Fetch set details to identify entrants and current config
  const setQuery = `
    query SetDetails($setId: ID!) {
      set(id: $setId) {
        slots {
          entrant {
            id
          }
        }
        event {
          matchConfig {
            bestOf
          }
        }
      }
    }
  `;
  
  let entrant1Id: any = null;
  let entrant2Id: any = null;
  
  try {
    const setData = await fetchFromBackend(setQuery, { setId: matchId }, user);
    entrant1Id = setData.set.slots[0]?.entrant?.id;
    entrant2Id = setData.set.slots[1]?.entrant?.id;
  } catch (e) {
    console.error("Error fetching set details:", e);
  }

  // 2. Treat "Points" as "Games" to bypass Start.gg's internal point caps per game.
  // We update the set's bestOf to be high enough to accommodate the total score.
  // This allows the bracket to show the actual points (e.g., 7-5) as the set score.
  const totalScore = score1 + score2;
  const winnerScore = Math.max(score1, score2);
  const requiredBestOf = (winnerScore * 2) - 1;
  
  try {
    const updateSetQuery = `
      mutation UpdateSet($setId: ID!, $bestOf: Int) {
        updateSet(setId: $setId, bestOf: $bestOf) {
          id
        }
      }
    `;
    // We set a reasonably high bestOf or exactly what's needed
    await fetchFromBackend(updateSetQuery, { 
      setId: matchId, 
      bestOf: Math.max(requiredBestOf, 1) 
    }, user);
  } catch (e) {
    console.warn("Could not update set bestOf (might require higher permissions):", e);
  }

  // 3. Report the set result using the points as the set score (games won)
  // This is the most reliable way to show high scores on Start.gg
  const reportQuery = `
    mutation ReportSet($setId: ID!, $winnerId: ID!, $entrant1Score: Int, $entrant2Score: Int) {
      reportSet(setId: $setId, winnerId: $winnerId, entrant1Score: $entrant1Score, entrant2Score: $entrant2Score) {
        id
        state
      }
    }
  `;

  // Map scores to the correct entrants for the set score
  const e1Score = entrant1Id === winnerId ? Math.max(score1, score2) : Math.min(score1, score2);
  const e2Score = entrant2Id === winnerId ? Math.max(score1, score2) : Math.min(score1, score2);

  await fetchFromBackend(reportQuery, {
    setId: matchId,
    winnerId: winnerId,
    entrant1Score: e1Score,
    entrant2Score: e2Score
  }, user);
}

export async function reopenMatch(tournamentId: string | number, matchId: string | number, user?: { uid: string, username: string } | null): Promise<void> {
  const query = `
    mutation ResetSet($setId: ID!) {
      resetSet(setId: $setId) {
        id
        state
      }
    }
  `;
  
  await fetchFromBackend(query, { setId: matchId }, user);
}

export async function scanTournaments(user?: { uid: string, username: string } | null): Promise<any[]> {
  const query = `
    query MyTournaments {
      currentUser {
        tournaments(query: { 
          page: 1, 
          perPage: 40
        }) {
          nodes {
            id
            name
            slug
          }
        }
      }
    }
  `;
  const data = await fetchFromBackend(query, {}, user);
  
  const tournaments: any[] = [];
  const seenSlugs = new Set<string>();

  data.currentUser?.tournaments?.nodes?.forEach((t: any) => {
    if (!seenSlugs.has(t.slug)) {
      tournaments.push({
        id: t.slug,
        name: t.name,
        url: t.slug
      });
      seenSlugs.add(t.slug);
    }
  });

  return tournaments;
}

export function parseTournamentId(input: string, communityId?: string): { id: string, communityId?: string } {
  let id = input.trim();
  
  // Extract slug from Start.gg URL if provided
  // Example: https://start.gg/tournament/clash-at-the-clash/event/singles
  if (id.includes('start.gg/')) {
    try {
      const urlStr = id.startsWith('http') ? id : `https://${id}`;
      const url = new URL(urlStr);
      const parts = url.pathname.replace(/^\/|\/$/g, '').split('/');
      
      // The slug is usually the part after 'tournament/'
      const tournamentIndex = parts.indexOf('tournament');
      if (tournamentIndex !== -1 && parts[tournamentIndex + 1]) {
        id = `tournament/${parts[tournamentIndex + 1]}`;
      } else {
        // Fallback to the first part if not found
        id = parts[0];
      }
    } catch (e) {
      // Fallback to simple split if URL parsing fails
      id = id.split('start.gg/').pop()?.split('?')[0] || id;
    }
  }

  return { id };
}
