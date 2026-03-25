import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Extract the path from the query parameter Vercel provides for catch-all routes
  const { path: pathParam } = req.query;
  const challongePath = Array.isArray(pathParam) ? pathParam.join('/') : pathParam;
  
  const apiKey = process.env.CHALLONGE_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: "CHALLONGE_API_KEY is not configured on the server." });
  }

  // Reconstruct the URL with API key
  const query = new URLSearchParams(req.query as any);
  query.set("api_key", apiKey);
  
  // Remove 'path' from query if it's there (Vercel adds it for catch-all)
  query.delete('path');

  const challongeUrl = `https://api.challonge.com/v1/${challongePath}.json?${query.toString()}`;

  try {
    const response = await fetch(challongeUrl, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: ["POST", "PUT", "PATCH"].includes(req.method!) ? JSON.stringify(req.body) : undefined,
    });

    const data = await response.json();
    res.status(response.status).json(data);
  } catch (error: any) {
    console.error("Challonge Proxy Error:", error);
    res.status(500).json({ error: "Failed to communicate with Challonge API", details: error.message });
  }
}
