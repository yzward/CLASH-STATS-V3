import type { VercelRequest, VercelResponse } from '@vercel/node';

const WP_URL = process.env.WORDPRESS_URL;
const WP_USER = process.env.WORDPRESS_USERNAME;
const WP_PASS = process.env.WORDPRESS_APP_PASSWORD;

const getWpAuthHeader = () => {
  if (!WP_USER || !WP_PASS) return null;
  return `Basic ${Buffer.from(`${WP_USER}:${WP_PASS}`).toString("base64")}`;
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!WP_URL) return res.status(500).json({ error: "WORDPRESS_URL is not configured." });
  
  const authHeader = getWpAuthHeader();
  if (!authHeader) return res.status(500).json({ error: "WordPress credentials are not configured." });

  const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;

  if (req.method === 'GET') {
    try {
      const url = `${baseUrl}/wp-json/sportspress/v2/players?per_page=100`;
      const response = await fetch(url, {
        headers: { Authorization: authHeader },
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`WordPress API error: ${response.status} ${errorText}`);
      }

      const players = await response.json();
      if (!Array.isArray(players)) {
        console.error("WordPress Players Response is not an array:", players);
        return res.json([]);
      }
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
  } else if (req.method === 'POST') {
    const { name } = req.body;
    try {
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
  } else {
    res.status(405).json({ error: 'Method not allowed' });
  }
}
