import type { VercelRequest, VercelResponse } from '@vercel/node';

const WP_URL = process.env.WORDPRESS_URL;
const WP_USER = process.env.WORDPRESS_USERNAME;
const WP_PASS = process.env.WORDPRESS_APP_PASSWORD;

const getWpAuthHeader = () => {
  if (!WP_USER || !WP_PASS) return null;
  return `Basic ${Buffer.from(`${WP_USER}:${WP_PASS}`).toString("base64")}`;
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { eventName, standings, tournamentId, leagueId, seasonId, matches, participants } = req.body;
  if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
  
  const authHeader = getWpAuthHeader();
  if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

  try {
    const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
    
    // 1. Find or Create Players in WordPress
    const wpPlayersResponse = await fetch(`${baseUrl}/wp-json/sportspress/v2/players?per_page=100`, {
      headers: { Authorization: authHeader },
    });
    const existingWpPlayers = await wpPlayersResponse.json();
    
    const results: any = {};
    
    for (let i = 0; i < standings.length; i++) {
      const standing = standings[i];
      let wpPlayer = existingWpPlayers.find((p: any) => p.title.rendered.toLowerCase() === standing.name.toLowerCase());
      
      if (!wpPlayer) {
        // Create player if not found
        const createResponse = await fetch(`${baseUrl}/wp-json/sportspress/v2/players`, {
          method: "POST",
          headers: { 
            Authorization: authHeader,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            title: standing.name,
            status: "publish"
          })
        });
        if (createResponse.ok) {
          wpPlayer = await createResponse.json();
        }
      }
      
      if (wpPlayer) {
        // Map local stats to SportsPress result keys based on the provided equations
        results[wpPlayer.id] = {
          w: standing.wins || 0,
          l: standing.losses || 0,
          pts: standing.points || 0,
          spinfin: standing.spn || 0,
          burfin: standing.bur || 0,
          ovrfin: standing.ovr || 0,
          extfin: standing.ext || 0,
          pp: standing.pen || 0,
          eventsattended: 1,
          onew: i === 0 ? 1 : 0,
          twow: i === 1 ? 1 : 0,
          threew: i === 2 ? 1 : 0,
          fourw: i === 3 ? 1 : 0,
          eightw: (i >= 4 && i <= 7) ? 1 : 0,
          ninew: 1
        };
      }
    }

    // 2. Create the Event
    let content = "";
    if (Array.isArray(matches) && Array.isArray(participants)) {
      content = "<h3>Tournament Matches</h3><ul>";
      matches.forEach((m: any) => {
        const p1 = participants.find(p => p.id === m.player1_id);
        const p2 = participants.find(p => p.id === m.player2_id);
        const p1Name = p1 ? (p1.display_name || p1.name) : "TBD";
        const p2Name = p2 ? (p2.display_name || p2.name) : "TBD";
        const score = m.scores_csv ? ` (${m.scores_csv})` : "";
        content += `<li>${p1Name} vs ${p2Name}${score}</li>`;
      });
      content += "</ul>";
    }

    const eventData: any = {
      title: eventName,
      status: "publish",
      content: content,
      results: results
    };

    if (leagueId) eventData.leagues = [Number(leagueId)];
    if (seasonId) eventData.seasons = [Number(seasonId)];

    const eventResponse = await fetch(`${baseUrl}/wp-json/sportspress/v2/events`, {
      method: "POST",
      headers: { 
        Authorization: authHeader,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(eventData)
    });

    if (!eventResponse.ok) {
      const errorText = await eventResponse.text();
      throw new Error(`Failed to create event: ${eventResponse.status} ${errorText}`);
    }

    const event = await eventResponse.json();
    
    res.json({ 
      success: true, 
      message: `Successfully synced ${standings.length} players to event "${eventName}"`,
      eventId: event.id
    });
  } catch (error: any) {
    console.error("WordPress Sync Error:", error);
    res.status(500).json({ error: "Failed to sync to WordPress", details: error.message });
  }
}
