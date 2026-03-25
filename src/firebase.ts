import { initializeApp, getApp, getApps } from 'firebase/app';
import { 
  getAuth, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider
} from 'firebase/auth';
import { 
  getFirestore, 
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
  enableMultiTabIndexedDbPersistence
} from 'firebase/firestore';

// Import the Firebase configuration
import firebaseConfig from '../firebase-applet-config.json';

// Initialize Firebase SDK
const app = initializeApp(firebaseConfig);
// Use the named database if provided, otherwise fallback to the default database
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');
export const auth = getAuth(app);

// Enable offline persistence
if (typeof window !== 'undefined') {
  enableMultiTabIndexedDbPersistence(db).catch((err) => {
    if (err.code === 'failed-precondition') {
      // Multiple tabs open, persistence can only be enabled in one tab at a a time.
      console.warn('Firestore persistence failed: Multiple tabs open');
    } else if (err.code === 'unimplemented') {
      // The current browser does not support all of the features required to enable persistence
      console.warn('Firestore persistence failed: Browser not supported');
    }
  });
}

export { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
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

// Validate Connection to Firestore
async function testConnection() {
  try {
    // Attempt to fetch a non-existent document to test connectivity
    // We use getDocFromServer to bypass local cache and force a network request
    await getDocFromServer(doc(db, 'match_logs', 'connection_test'));
    console.log("Firestore connection test successful.");
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.includes('the client is offline')) {
        console.error("Please check your Firebase configuration. The client is offline.");
      } else if (error.message.includes('Missing or insufficient permissions')) {
        console.warn("Firestore connection test: Permission denied (this is expected if the document doesn't exist and rules are strict).");
      } else {
        console.error("Firestore connection test failed:", error.message);
      }
    }
  }
}

testConnection();
