import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Extract the path from the query parameter Vercel provides for catch-all routes
  const { path: pathParam } = req.query;
  
  // Vercel's catch-all route puts the path segments into an array
  const challongePath = Array.isArray(pathParam) ? pathParam.join('/') : pathParam;
  
  const apiKey = process.env.CHALLONGE_API_KEY;

  if (!apiKey) {
    console.error("CHALLONGE_API_KEY is missing from environment variables.");
    return res.status(500).json({ error: "CHALLONGE_API_KEY is not configured on the server." });
  }

  // Reconstruct the query parameters, excluding the 'path' parameter added by Vercel
  const queryParams = new URLSearchParams();
  Object.entries(req.query).forEach(([key, value]) => {
    if (key !== 'path') {
      if (Array.isArray(value)) {
        value.forEach(v => queryParams.append(key, v));
      } else if (value !== undefined) {
        queryParams.append(key, value);
      }
    }
  });
  
  // Add the API key to the query parameters
  queryParams.set("api_key", apiKey);

  const challongeUrl = `https://api.challonge.com/v1/${challongePath}.json?${queryParams.toString()}`;

  console.log(`Proxying ${req.method} request to: ${challongeUrl.replace(apiKey, 'REDACTED')}`);

  try {
    const fetchOptions: RequestInit = {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
    };

    if (["POST", "PUT", "PATCH"].includes(req.method!) && req.body) {
      fetchOptions.body = JSON.stringify(req.body);
    }

    const response = await fetch(challongeUrl, fetchOptions);
    const data = await response.json();

    if (!response.ok) {
      console.error(`Challonge API responded with ${response.status}:`, data);
    }

    res.status(response.status).json(data);
  } catch (error: any) {
    console.error("Challonge Proxy Error:", error);
    res.status(500).json({ error: "Failed to communicate with Challonge API", details: error.message });
  }
}
