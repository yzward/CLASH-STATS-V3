import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Discord OAuth Config
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID;
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
const DISCORD_GUILD_ID = process.env.DISCORD_GUILD_ID;
const DISCORD_ALLOWED_ROLE_IDS = (process.env.DISCORD_ALLOWED_ROLE_IDS || "").split(",").map(id => id.trim()).filter(Boolean);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set('trust proxy', true);
  app.use(express.json());

  // Discord Auth URL
  app.get("/api/auth/discord/url", (req, res) => {
    if (!DISCORD_CLIENT_ID) {
      return res.status(500).json({ error: "DISCORD_CLIENT_ID is not configured." });
    }

    const protocol = req.headers['x-forwarded-proto'] || (req.headers['host']?.includes('localhost') ? 'http' : 'https');
    const host = req.headers['host'];
    const redirectUri = `${protocol}://${host}/api/auth/discord/callback`;
    const params = new URLSearchParams({
      client_id: DISCORD_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "identify guilds.members.read",
    });

    res.json({ url: `https://discord.com/api/oauth2/authorize?${params.toString()}` });
  });

  // Discord Auth Callback
  app.get("/api/auth/discord/callback", async (req, res) => {
    const { code } = req.query;
    if (!code) return res.status(400).send("No code provided");

    const protocol = req.headers['x-forwarded-proto'] || (req.headers['host']?.includes('localhost') ? 'http' : 'https');
    const host = req.headers['host'];
    const redirectUri = `${protocol}://${host}/api/auth/discord/callback`;

    try {
      // 1. Exchange code for token
      const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: DISCORD_CLIENT_ID!,
          client_secret: DISCORD_CLIENT_SECRET!,
          grant_type: "authorization_code",
          code: code as string,
          redirect_uri: redirectUri,
        }),
      });

      const tokenData = await tokenResponse.json();
      if (!tokenResponse.ok) throw new Error(tokenData.error_description || tokenData.error);

      const accessToken = tokenData.access_token;

      // 2. Get User Info
      const userResponse = await fetch("https://discord.com/api/users/@me", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const userData = await userResponse.json();

      // 3. Get Guild Member Info (to check roles)
      let hasAllowedRole = false;
      let roles: string[] = [];

      if (DISCORD_GUILD_ID) {
        const memberResponse = await fetch(`https://discord.com/api/users/@me/guilds/${DISCORD_GUILD_ID}/member`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        
        if (memberResponse.ok) {
          const memberData = await memberResponse.json();
          roles = memberData.roles || [];
          hasAllowedRole = DISCORD_ALLOWED_ROLE_IDS.length === 0 || roles.some(roleId => DISCORD_ALLOWED_ROLE_IDS.includes(roleId));
        }
      } else {
        // If no guild ID is set, we assume any discord user is allowed (or handle differently)
        hasAllowedRole = true;
      }

      if (!hasAllowedRole) {
        return res.send(`
          <html>
            <body>
              <script>
                window.opener.postMessage({ 
                  type: 'OAUTH_AUTH_ERROR', 
                  error: 'cannot access clash stats' 
                }, '*');
                window.close();
              </script>
            </body>
          </html>
        `);
      }

      // 4. Success - Send user data back
      res.send(`
        <html>
          <body>
            <script>
              window.opener.postMessage({ 
                type: 'OAUTH_AUTH_SUCCESS', 
                user: ${JSON.stringify({
                  id: userData.id,
                  username: userData.username,
                  avatar: userData.avatar,
                  email: userData.email,
                  roles: roles
                })}
              }, '*');
              window.close();
            </script>
          </body>
        </html>
      `);
    } catch (error: any) {
      console.error("Discord Auth Error:", error);
      res.send(`
        <html>
          <body>
            <script>
              window.opener.postMessage({ 
                type: 'OAUTH_AUTH_ERROR', 
                error: ${JSON.stringify(error.message || String(error))}
              }, '*');
              window.close();
            </script>
          </body>
        </html>
      `);
    }
  });

  // Discord Webhook - Post Stats
  app.post("/api/discord/post-stats", async (req, res) => {
    const { eventName, eventUrl, standings, totals, includeTop3, includeTop10, overallStandings, includeChallongeLink, mode } = req.body;
    const webhookUrl = process.env.DISCORD_WEBHOOK_URL;

    if (!webhookUrl) {
      return res.status(500).json({ error: "DISCORD_WEBHOOK_URL is not configured." });
    }

    // Format Standings with medals for top 3 and specific win condition format
    const medals = ["🥇", "🥈", "🥉"];
    const divider = "▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬";
    
    const fields = [];

    if (mode === 'current') {
      let displayStandings = standings || [];
      if (includeTop3) {
        displayStandings = displayStandings.slice(0, 3);
      } else if (includeTop10) {
        displayStandings = displayStandings.slice(0, 10);
      }

      // Featured Top 10 (Detailed)
      const featuredStandings = displayStandings.slice(0, 10).map((s: any, i: number) => {
        const rankIndicator = medals[i] || `**${i + 1}.**`;
        const stats = `\`${s.wins || 0}W-${s.losses || 0}L\` • \`${s.points || 0} pts\``;
        const details = `\`BUR:${s.bur || 0} | EXT:${s.ext || 0} | OVR:${s.ovr || 0} | SPN:${s.spn || 0} | PEN:${s.pen || 0}\``;
        
        return `${rankIndicator} **${s.name || 'Unknown'}**\n${stats}\n${details}\n${divider}`;
      }).join('\n');

      // Compact 11+ (High Density)
      const remainingStandings = displayStandings.slice(10).map((s: any, i: number) => {
        return `\`#${i + 11}\` **${s.name}** (${s.wins}-${s.losses}) \`B:${s.bur}|E:${s.ext}|O:${s.ovr}\``;
      }).join(' • ');

      if (totals) {
        const safeTotals = {
          matches: totals?.matches || 0,
          xtr: totals?.xtr || 0,
          ovr: totals?.ovr || 0,
          bur: totals?.bur || 0,
          spn: totals?.spn || 0,
        };
        fields.push({
          name: "📊 Event Totals",
          value: `**Matches:** \`${safeTotals.matches}\`\n**Xtreme:** \`${safeTotals.xtr}\` • **Over:** \`${safeTotals.ovr}\`\n**Burst:** \`${safeTotals.bur}\` • **Spin:** \`${safeTotals.spn}\``,
          inline: false
        });
      }

      if (displayStandings.length > 0) {
        let standingsTitle = "🥇 Top 10 Standings";
        if (includeTop3) standingsTitle = "🥇 Top 3 Standings";
        else if (!includeTop10 && displayStandings.length > 10) standingsTitle = "🥇 Tournament Standings";

        fields.push({
          name: standingsTitle,
          value: featuredStandings || "No standings data available",
          inline: false
        });

        // Only add "Rest of Field" if there are more than 10 players and we aren't limiting to top 3/10
        if (remainingStandings && !includeTop3 && !includeTop10) {
          // Discord field limit is 1024, so we truncate if needed
          const truncatedRemaining = remainingStandings.length > 1000 
            ? remainingStandings.substring(0, 997) + "..." 
            : remainingStandings;
            
          fields.push({
            name: "📋 Full Field Rankings",
            value: truncatedRemaining,
            inline: false
          });
        }
      }
    } else {
      // Overall mode
      if (overallStandings && overallStandings.length > 0) {
        let displayOverall = overallStandings;
        if (includeTop3) {
          displayOverall = displayOverall.slice(0, 3);
        } else if (includeTop10) {
          displayOverall = displayOverall.slice(0, 10);
        }

        const overallFormatted = displayOverall.map((s: any, i: number) => {
          const rankIndicator = medals[i] || `**${i + 1}.**`;
          return `${rankIndicator} **${s.name}** • \`${s.points} pts\` (\`${s.wins}W-${s.losses}L\`)`;
        }).join('\n');

        let title = "🌍 Overall Rankings (Top 10)";
        if (includeTop3) title = "🌍 Overall Rankings (Top 3)";
        else if (!includeTop10 && displayOverall.length > 10) title = "🌍 Overall Rankings";

        fields.push({
          name: title,
          value: overallFormatted,
          inline: false
        });
      }
    }

    let content = "";
    if (includeChallongeLink && eventUrl) {
      content = `Stay up to date with the tournament!\n**${eventName}**\n${eventUrl}`;
    }

    const embed: any = {
      title: mode === 'overall' ? "🌍 Overall Standings" : `🏆 ${(eventName || 'Tournament').substring(0, 250)} - Results`,
      color: mode === 'overall' ? 0x10B981 : 0x5865F2,
      description: mode === 'overall' ? "Global rankings across all events." : (eventUrl ? `🔗 **[View Full Bracket on Challonge](${eventUrl})**` : "Tournament results breakdown."),
      fields,
      timestamp: new Date().toISOString(),
      footer: {
        text: "Clash Stats Pro • Tournament Manager",
      }
    };

    // Only set URL if it's a valid absolute URL
    if (eventUrl && (eventUrl.startsWith('http://') || eventUrl.startsWith('https://'))) {
      embed.url = eventUrl;
    }

    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, embeds: [embed] }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("Discord Webhook Error Response:", errorText);
        throw new Error(`Discord API error: ${response.status} ${errorText}`);
      }
      res.json({ success: true });
    } catch (error: any) {
      console.error("Discord Webhook Error:", error);
      res.status(500).json({ error: "Failed to post to Discord", details: error.message });
    }
  });

  // WordPress / Clash Integration
  const WP_URL = process.env.WORDPRESS_URL;
  const WP_USER = process.env.WORDPRESS_USERNAME;
  const WP_PASS = process.env.WORDPRESS_APP_PASSWORD;

  const getWpAuthHeader = () => {
    if (!WP_USER || !WP_PASS) return null;
    return `Basic ${Buffer.from(`${WP_USER}:${WP_PASS}`).toString("base64")}`;
  };

  // Fetch Clash Players
  app.get("/api/wordpress/players", async (req, res) => {
    if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
    
    const authHeader = getWpAuthHeader();
    if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

    try {
      const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
      // Use sportspress/v2 namespace which is more reliable for SportsPress data
      const url = `${baseUrl}/wp-json/sportspress/v2/players?per_page=100`;
      const response = await fetch(url, {
        headers: { Authorization: authHeader },
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`WordPress API error: ${response.status} ${errorText}`);
      }

      const players = await response.json();
      // Map to a simpler format for the frontend
      const mappedPlayers = players.map((p: any) => ({
        id: p.id,
        name: p.title.rendered,
        slug: p.slug
      }));

      res.json(mappedPlayers);
    } catch (error: any) {
      console.error("WordPress Fetch Players Error:", error);
      res.status(500).json({ error: "Failed to fetch players from WordPress", details: error.message });
    }
  });

  // Fetch Clash League Tables
  app.get("/api/wordpress/tables", async (req, res) => {
    if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
    
    const authHeader = getWpAuthHeader();
    if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

    try {
      const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
      // Use sportspress/v2 namespace for league tables
      const url = `${baseUrl}/wp-json/sportspress/v2/tables?per_page=100`;
      const response = await fetch(url, {
        headers: { Authorization: authHeader },
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`WordPress API error: ${response.status} ${errorText}`);
      }

      const tables = await response.json();
      const mappedTables = tables.map((t: any) => {
        // SportsPress tables store data in various places depending on version/config
        let rawData = t.sp_data || t.data || t.sp_table_data || t.table_data || {};
        
        // If it's a string (sometimes happens with meta), try to parse it
        if (typeof rawData === 'string') {
          try {
            rawData = JSON.parse(rawData);
          } catch (e) {
            console.error("Failed to parse table data string:", e);
          }
        }

        // Sometimes the data is nested under a 'rows' or 'data' key within the object
        let tableData = rawData;
        if (rawData && typeof rawData === 'object') {
          if (rawData.rows && typeof rawData.rows === 'object') {
            tableData = rawData.rows;
          } else if (rawData.data && typeof rawData.data === 'object' && !Array.isArray(rawData.data)) {
            tableData = rawData.data;
          }
        }

        return {
          id: t.id,
          name: t.title.rendered,
          data: tableData
        };
      });

      res.json(mappedTables);
    } catch (error: any) {
      console.error("WordPress Fetch Tables Error:", error);
      res.status(500).json({ error: "Failed to fetch tables from WordPress", details: error.message });
    }
  });

  // Get WordPress Leagues
  app.get("/api/wordpress/leagues", async (req, res) => {
    if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
    const authHeader = getWpAuthHeader();
    if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

    try {
      const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
      const response = await fetch(`${baseUrl}/wp-json/wp/v2/sp_league?per_page=100`, {
        headers: { Authorization: authHeader },
      });
      const leagues = await response.json();
      res.json(leagues);
    } catch (error: any) {
      res.status(500).json({ error: "Failed to fetch leagues from WordPress", details: error.message });
    }
  });

  // Get WordPress Seasons
  app.get("/api/wordpress/seasons", async (req, res) => {
    if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
    const authHeader = getWpAuthHeader();
    if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

    try {
      const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
      const response = await fetch(`${baseUrl}/wp-json/wp/v2/sp_season?per_page=100`, {
        headers: { Authorization: authHeader },
      });
      const seasons = await response.json();
      res.json(seasons);
    } catch (error: any) {
      res.status(500).json({ error: "Failed to fetch seasons from WordPress", details: error.message });
    }
  });

  // Get WordPress Player Lists
  app.get("/api/wordpress/player-lists", async (req, res) => {
    if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
    const authHeader = getWpAuthHeader();
    if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

    try {
      const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
      const response = await fetch(`${baseUrl}/wp-json/sportspress/v2/lists?per_page=100`, {
        headers: { Authorization: authHeader },
      });
      const lists = await response.json();
      res.json(lists);
    } catch (error: any) {
      res.status(500).json({ error: "Failed to fetch player lists from WordPress", details: error.message });
    }
  });

  // Get WordPress Player List Data
  app.get("/api/wordpress/player-lists/:id", async (req, res) => {
    const { id } = req.params;
    if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
    const authHeader = getWpAuthHeader();
    if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

    try {
      const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
      const response = await fetch(`${baseUrl}/wp-json/sportspress/v2/lists/${id}`, {
        headers: { Authorization: authHeader },
      });
      const list = await response.json();
      
      // Map data similarly to tables
      let rawData = list.sp_data || list.data || list.sp_list_data || list.list_data || {};
      if (typeof rawData === 'string') {
        try {
          rawData = JSON.parse(rawData);
        } catch (e) {
          console.error("Failed to parse list data string:", e);
        }
      }

      let listData = rawData;
      if (rawData && typeof rawData === 'object') {
        if (rawData.rows && typeof rawData.rows === 'object') {
          listData = rawData.rows;
        } else if (rawData.data && typeof rawData.data === 'object' && !Array.isArray(rawData.data)) {
          listData = rawData.data;
        }
      }

      res.json({
        id: list.id,
        name: list.title?.rendered || "Player List",
        data: listData
      });
    } catch (error: any) {
      res.status(500).json({ error: "Failed to fetch player list from WordPress", details: error.message });
    }
  });

  // Get WordPress Events
  app.get("/api/wordpress/events", async (req, res) => {
    if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
    const authHeader = getWpAuthHeader();
    if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

    try {
      const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
      const response = await fetch(`${baseUrl}/wp-json/sportspress/v2/events?per_page=100&orderby=date&order=desc`, {
        headers: { Authorization: authHeader },
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`WordPress API error: ${response.status} ${errorText}`);
      }

      const events = await response.json();
      const mappedEvents = events.map((e: any) => ({
        id: e.id,
        name: e.title.rendered,
        date: e.date
      }));

      res.json(mappedEvents);
    } catch (error: any) {
      console.error("WordPress Fetch Events Error:", error);
      res.status(500).json({ error: "Failed to fetch events from WordPress", details: error.message });
    }
  });

  // Create Clash Player
  app.post("/api/wordpress/players", async (req, res) => {
    const { name } = req.body;
    if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
    
    const authHeader = getWpAuthHeader();
    if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

    try {
      const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
      // Create player using sportspress/v2 namespace
      const url = `${baseUrl}/wp-json/sportspress/v2/players`;
      const response = await fetch(url, {
        method: "POST",
        headers: { 
          Authorization: authHeader,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          title: name,
          status: "publish"
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`WordPress API error: ${response.status} ${errorText}`);
      }

      const player = await response.json();
      res.json({
        id: player.id,
        name: player.title.rendered,
        slug: player.slug
      });
    } catch (error: any) {
      console.error("WordPress Create Player Error:", error);
      res.status(500).json({ error: "Failed to create player in WordPress", details: error.message });
    }
  });

  // Sync Event/Stats to Clash
  app.post("/api/wordpress/sync-event", async (req, res) => {
    const { eventName, standings, tournamentId, leagueId, seasonId } = req.body;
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
          // Using the internal keys: spinfin, burfin, ovrfin, extfin, pp
          // And outcomes: onew (1st), twow (2nd), threew (3rd), fourw (4th), eightw (5th-8th), ninew (Entered)
          results[wpPlayer.id] = {
            w: standing.wins || 0,
            l: standing.losses || 0,
            pts: standing.points || 0,
            spinfin: standing.spn || 0,
            burfin: standing.bur || 0,
            ovrfin: standing.ovr || 0,
            extfin: standing.ext || 0,
            pp: standing.pen || 0,
            eventsattended: 1, // Each sync counts as 1 event attended for that player
            onew: i === 0 ? 1 : 0,
            twow: i === 1 ? 1 : 0,
            threew: i === 2 ? 1 : 0,
            fourw: i === 3 ? 1 : 0,
            eightw: (i >= 4 && i <= 7) ? 1 : 0,
            ninew: 1 // Everyone who entered gets "Entered"
          };
        }
      }

      // 2. Create the Event
      const eventData: any = {
        title: eventName,
        status: "publish",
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
  });

  // Sync Bulk Event/Stats to Clash
  app.post("/api/wordpress/sync-bulk-event", async (req, res) => {
    const { eventName, data, leagueId, seasonId, eventId } = req.body;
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
      
      for (let i = 0; i < data.length; i++) {
        const row = data[i];
        // Try to find player name in various common column headers
        const playerName = row.Player || row.Name || row.player || row.name || Object.values(row)[0];
        if (!playerName) continue;

        let wpPlayer = existingWpPlayers.find((p: any) => p.title.rendered.toLowerCase() === String(playerName).toLowerCase());
        
        if (!wpPlayer) {
          const createResponse = await fetch(`${baseUrl}/wp-json/sportspress/v2/players`, {
            method: "POST",
            headers: { 
              Authorization: authHeader,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              title: playerName,
              status: "publish"
            })
          });
          if (createResponse.ok) {
            wpPlayer = await createResponse.json();
          }
        }
        
        if (wpPlayer) {
          // Map stats from Excel columns
          const wins = Number(row.Wins || row.W || row.wins || row.w || 0);
          const losses = Number(row.Losses || row.L || row.losses || row.l || 0);
          const points = Number(row.Points || row.Pts || row.points || row.pts || row.clashpoints || 0);
          const burst = Number(row.Burst || row.BUR || row.burst || row.bur || 0);
          const xtreme = Number(row.Xtreme || row.EXT || row.xtreme || row.ext || 0);
          const over = Number(row.Over || row.OVR || row.over || row.ovr || 0);
          const spin = Number(row.Spin || row.SPN || row.spin || row.spn || 0);
          const penalty = Number(row.Penalty || row.PEN || row.penalty || row.pen || row.pp || 0);

          results[wpPlayer.id] = {
            w: wins,
            l: losses,
            pts: points,
            spinfin: spin,
            burfin: burst,
            ovrfin: over,
            extfin: xtreme,
            pp: penalty,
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

      // 2. Create or Update the Event
      const eventData: any = {
        results: results
      };

      if (!eventId) {
        eventData.title = eventName;
        eventData.status = "publish";
      }

      if (leagueId) eventData.leagues = [Number(leagueId)];
      if (seasonId) eventData.seasons = [Number(seasonId)];

      const url = eventId 
        ? `${baseUrl}/wp-json/sportspress/v2/events/${eventId}`
        : `${baseUrl}/wp-json/sportspress/v2/events`;

      const eventResponse = await fetch(url, {
        method: eventId ? "PUT" : "POST",
        headers: { 
          Authorization: authHeader,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(eventData)
      });

      if (!eventResponse.ok) {
        const errorText = await eventResponse.text();
        throw new Error(`Failed to ${eventId ? 'update' : 'create'} event: ${eventResponse.status} ${errorText}`);
      }

      const event = await eventResponse.json();
      
      res.json({ 
        success: true, 
        message: `Successfully bulk synced ${Object.keys(results).length} players to event "${event.title.rendered}"`,
        eventId: event.id
      });
    } catch (error: any) {
      console.error("WordPress Bulk Sync Error:", error);
      res.status(500).json({ error: "Failed to bulk sync to WordPress", details: error.message });
    }
  });

  // Challonge Proxy API
  app.all("/api/challonge/*", async (req, res) => {
    const challongePath = req.params[0];
    const apiKey = process.env.CHALLONGE_API_KEY;

    if (!apiKey) {
      return res.status(500).json({ error: "CHALLONGE_API_KEY is not configured on the server." });
    }

    // Reconstruct the URL
    const query = new URLSearchParams(req.query as any);
    query.set("api_key", apiKey);
    
    const url = `https://api.challonge.com/v1/${challongePath}.json?${query.toString()}`;

    try {
      const response = await fetch(url, {
        method: req.method,
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
        },
        body: ["POST", "PUT", "PATCH"].includes(req.method) ? JSON.stringify(req.body) : undefined,
      });

      if (!response.ok) {
        const errorText = await response.text();
        let errorData;
        try {
          errorData = JSON.parse(errorText);
        } catch (e) {
          errorData = { message: errorText };
        }
        return res.status(response.status).json({ 
          error: "Challonge API Error", 
          details: errorData.errors || errorData.message || errorText 
        });
      }

      const data = await response.json();
      res.status(response.status).json(data);
    } catch (error: any) {
      console.error("Challonge Proxy Error:", error);
      res.status(500).json({ error: "Failed to communicate with Challonge API", details: error.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
