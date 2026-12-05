import type { VercelRequest, VercelResponse } from '@vercel/node';

const WP_URL = process.env.WORDPRESS_URL;
const WP_USER = process.env.WORDPRESS_USERNAME;
const WP_PASS = process.env.WORDPRESS_APP_PASSWORD;

const getWpAuthHeader = () => {
  if (!WP_USER || !WP_PASS) return null;
  return `Basic ${Buffer.from(`${WP_USER}:${WP_PASS}`).toString("base64")}`;
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { id } = req.query;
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
}
