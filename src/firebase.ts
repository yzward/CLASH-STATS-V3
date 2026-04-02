import { initializeApp, getApp, getApps } from 'firebase/app';
import { 
  getAuth, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signInAnonymously
} from 'firebase/auth';
import { 
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc, 
  getDoc,
  getDocFromServer, 
  collection, 
  setDoc, 
  getDocs, 
  query, 
  where, 
  onSnapshot,
  addDoc,
  deleteDoc,
  updateDoc,
  increment,
  serverTimestamp
} from 'firebase/firestore';

// Import the Firebase configuration
import firebaseConfig from '../firebase-applet-config.json';

// Initialize Firebase SDK
const app = initializeApp(firebaseConfig);

// Initialize Firestore with modern persistence settings
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
}, firebaseConfig.firestoreDatabaseId || '(default)');

export const auth = getAuth(app);

export { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signInAnonymously,
  doc,
  getDoc,
  collection,
  setDoc,
  getDocs,
  query,
  where,
  onSnapshot,
  addDoc,
  deleteDoc,
  updateDoc,
  increment,
  firebaseConfig,
  initializeApp,
  getAuth,
  getApp,
  getApps
};

/**
 * Increments the global Challonge API request counter in Firestore.
 */
export const incrementChallongeApiCount = async () => {
  const statsRef = doc(db, 'stats', 'challonge');
  try {
    // Use setDoc with merge: true to create the document if it doesn't exist
    await setDoc(statsRef, { 
      challongeApiCount: increment(1) 
    }, { merge: true });
  } catch (error) {
    console.error("Failed to increment Challonge API count:", error);
  }
};

/**
 * Logs API usage for a specific user.
 */
export const logApiUsage = async (user: { uid: string, username: string } | null, type: 'challonge' | 'wordpress' | 'discord' | 'startgg') => {
  if (!user) return;
  const usageRef = doc(db, 'api_usage', user.uid);
  try {
    const field = `${type}Count`;
    await setDoc(usageRef, {
      uid: user.uid,
      username: user.username,
      [field]: increment(1),
      lastActive: serverTimestamp()
    }, { merge: true });
    
    if (type === 'challonge') {
      await incrementChallongeApiCount();
    }
  } catch (error) {
    console.error(`Failed to log ${type} API usage for ${user.username}:`, error);
  }
};

// Validate Connection to Firestore
async function testConnection() {
  try {
    // Attempt to fetch a non-existent document to test connectivity
    // We use getDocFromServer to bypass local cache and force a network request
    await getDocFromServer(doc(db, 'match_logs', 'connection_test'));
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.includes('the client is offline')) {
        console.error("Please check your Firebase configuration. The client is offline.");
      }
      // We ignore permission errors or other errors here as they still imply connectivity
    }
  }
}

testConnection();
