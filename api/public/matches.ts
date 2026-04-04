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

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const limitQuery = req.query.limit ? parseInt(req.query.limit as string) : 20;
    
    // Fetch recent match logs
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
        // Exclude sensitive data if any
      };
    });

    res.status(200).json({
      success: true,
      count: matches.length,
      data: matches
    });
  } catch (error: any) {
    console.error("Public API Error (Matches):", error);
    res.status(500).json({ 
      success: false, 
      error: "Failed to fetch matches", 
      details: error.message 
    });
  }
}
