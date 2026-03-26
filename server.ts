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

  app.use(express.json());

  // Discord Auth URL
  app.get("/api/auth/discord/url", (req, res) => {
    if (!DISCORD_CLIENT_ID) {
      return res.status(500).json({ error: "DISCORD_CLIENT_ID is not configured." });
    }

    const redirectUri = `${req.protocol}://${req.get("host")}/api/auth/discord/callback`;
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

    const redirectUri = `${req.protocol}://${req.get("host")}/api/auth/discord/callback`;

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
                error: '${error.message}' 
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
    const { eventName, eventUrl, standings, totals } = req.body;
    const webhookUrl = process.env.DISCORD_WEBHOOK_URL;

    if (!webhookUrl) {
      return res.status(500).json({ error: "DISCORD_WEBHOOK_URL is not configured." });
    }

    // Format Standings with medals for top 3 and specific win condition format
    const medals = ["🥇", "🥈", "🥉"];
    const divider = "▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬";
    
    // Featured Top 10 (Detailed)
    const featuredStandings = (standings || []).slice(0, 10).map((s: any, i: number) => {
      const rankIndicator = medals[i] || `**${i + 1}.**`;
      const stats = `\`${s.wins || 0}W-${s.losses || 0}L\` • \`${s.points || 0} pts\``;
      const details = `\`BUR:${s.bur || 0} | EXT:${s.ext || 0} | OVR:${s.ovr || 0} | SPN:${s.spn || 0} | PEN:${s.pen || 0}\``;
      
      return `${rankIndicator} **${s.name || 'Unknown'}**\n${stats}\n${details}\n${divider}`;
    }).join('\n');

    // Compact 11+ (High Density)
    const remainingStandings = (standings || []).slice(10).map((s: any, i: number) => {
      return `\`#${i + 11}\` **${s.name}** (${s.wins}-${s.losses}) \`B:${s.bur}|E:${s.ext}|O:${s.ovr}\``;
    }).join(' • ');

    const safeTotals = {
      matches: totals?.matches || 0,
      xtr: totals?.xtr || 0,
      ovr: totals?.ovr || 0,
      bur: totals?.bur || 0,
      spn: totals?.spn || 0,
    };

    // Format Embed
    const fields = [
      {
        name: "📊 Event Totals",
        value: `**Matches:** \`${safeTotals.matches}\`\n**Xtreme:** \`${safeTotals.xtr}\` • **Over:** \`${safeTotals.ovr}\`\n**Burst:** \`${safeTotals.bur}\` • **Spin:** \`${safeTotals.spn}\``,
        inline: false
      },
      {
        name: "🥇 Top 10 Standings",
        value: featuredStandings || "No standings data available",
        inline: false
      }
    ];

    // Only add "Rest of Field" if there are more than 10 players
    if (remainingStandings) {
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

    const embed: any = {
      title: `🏆 ${(eventName || 'Tournament').substring(0, 250)} - Final Results`,
      color: 0x5865F2,
      description: eventUrl ? `🔗 **[View Full Bracket on Challonge](${eventUrl})**` : "Tournament results breakdown.",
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
        body: JSON.stringify({ embeds: [embed] }),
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
