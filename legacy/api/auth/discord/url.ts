import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID;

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
}
