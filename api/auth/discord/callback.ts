import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { code } = req.query;
  if (!code) return res.status(400).send("No code provided");

  const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID;
  const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
  const DISCORD_GUILD_ID = process.env.DISCORD_GUILD_ID;
  const DISCORD_ALLOWED_ROLE_IDS = (process.env.DISCORD_ALLOWED_ROLE_IDS || "").split(",").map(id => id.trim()).filter(Boolean);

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
}
