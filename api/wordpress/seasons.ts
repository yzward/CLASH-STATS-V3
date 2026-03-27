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

  try {
    const baseUrl = WP_URL.endsWith('/') ? WP_URL.slice(0, -1) : WP_URL;
    const response = await fetch(`${baseUrl}/wp-json/wp/v2/sp_season?per_page=100`, {
      headers: { Authorization: authHeader },
    });
    const seasons = await response.json();
    if (!Array.isArray(seasons)) {
      console.error("WordPress Seasons Response is not an array:", seasons);
      return res.json([]);
    }
    res.json(seasons);
  } catch (error: any) {
    res.status(500).json({ error: "Failed to fetch seasons from WordPress", details: error.message });
  }
}
