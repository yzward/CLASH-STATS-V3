import type { VercelRequest, VercelResponse } from '@vercel/node';

export default function handler(req: VercelRequest, res: VercelResponse) {
  // Enable CORS for public API
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const protocol = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['host'];
  const baseUrl = `${protocol}://${host}/api/public`;

  res.status(200).json({
    name: "Clash OPS Public API",
    version: "1.0.0",
    description: "Public read-only API for Clash OPS tournament data.",
    endpoints: {
      tournaments: {
        url: `${baseUrl}/tournaments`,
        description: "Get a list of tournaments. Accepts ?limit=N (default 50)",
        method: "GET"
      },
      matches: {
        url: `${baseUrl}/matches`,
        description: "Get a list of recent match logs. Accepts ?limit=N (default 20)",
        method: "GET"
      }
    }
  });
}
