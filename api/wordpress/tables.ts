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
    const url = `${baseUrl}/wp-json/sportspress/v2/tables?per_page=100`;
    const response = await fetch(url, {
      headers: { Authorization: authHeader },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`WordPress API error: ${response.status} ${errorText}`);
    }

    const tables = await response.json();
    if (!Array.isArray(tables)) {
      console.error("WordPress Tables Response is not an array:", tables);
      return res.json([]);
    }
    const mappedTables = tables.map((t: any) => {
      let rawData = t.sp_data || t.data || t.sp_table_data || t.table_data || {};
      if (typeof rawData === 'string') {
        try {
          rawData = JSON.parse(rawData);
        } catch (e) {
          console.error("Failed to parse table data string:", e);
        }
      }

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
}
