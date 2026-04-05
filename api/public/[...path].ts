import type { VercelRequest, VercelResponse } from '@vercel/node';
import { initializeApp, getApps } from 'firebase/app';
import { getFirestore, collection, getDocs, query, orderBy, limit } from 'firebase/firestore';

// Import the Firebase configuration
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase SDK
const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');

export default async function handler(req: VercelRequest, res: VercelResponse) {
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

  const { path: pathParam } = req.query;
  const routePath = Array.isArray(pathParam) ? pathParam.join('/') : pathParam;

  if (!routePath || routePath === 'index') {
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers['host'];
    const baseUrl = `${protocol}://${host}/api/public`;

    return res.status(200).json({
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

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    if (routePath === 'tournaments') {
      const limitQuery = req.query.limit ? parseInt(req.query.limit as string) : 50;
      const tournamentsRef = collection(db, 'tournaments');
      const q = query(tournamentsRef, orderBy('createdAt', 'desc'), limit(limitQuery));
      const snapshot = await getDocs(q);
      
      const tournaments = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          name: data.name,
          status: data.status,
          type: data.type,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : data.createdAt,
        };
      });

      return res.status(200).json({
        success: true,
        count: tournaments.length,
        data: tournaments
      });
    }

    if (routePath === 'matches') {
      const limitQuery = req.query.limit ? parseInt(req.query.limit as string) : 20;
      const logsRef = collection(db, 'match_logs');
      const q = query(logsRef, orderBy('timestamp', 'desc'), limit(limitQuery));
      const snapshot = await getDocs(q);
      
      const matches = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          tournamentId: data.tournamentId,
          matchId: data.matchId,
          player1: data.player1,
          player2: data.player2,
          winnerId: data.winnerId,
          score: data.score,
          timestamp: data.timestamp?.toDate ? data.timestamp.toDate() : data.timestamp,
        };
      });

      return res.status(200).json({
        success: true,
        count: matches.length,
        data: matches
      });
    }

    return res.status(404).json({ error: 'Endpoint not found' });
  } catch (error: any) {
    console.error(`Public API Error (${routePath}):`, error);
    res.status(500).json({ 
      success: false, 
      error: `Failed to fetch ${routePath}`, 
      details: error.message 
    });
  }
}
