import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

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
