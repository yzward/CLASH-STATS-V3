export const db = {} as any;
export const auth = {
  currentUser: null,
  onAuthStateChanged: () => () => {},
  signInWithEmailAndPassword: async () => ({ user: {} }),
  createUserWithEmailAndPassword: async () => ({ user: {} }),
  signOut: async () => {},
  signInWithPopup: async () => ({ user: {} }),
  signInAnonymously: async () => ({ user: {} }),
} as any;

export const GoogleAuthProvider = class {} as any;
export const doc = (...args: any[]) => ({}) as any;
export const getDoc = async (...args: any[]) => ({ exists: () => false, data: () => ({}) }) as any;
export const collection = (...args: any[]) => ({}) as any;
export const setDoc = async (...args: any[]) => ({}) as any;
export const getDocs = async (...args: any[]) => ({ empty: true, docs: [] }) as any;
export const query = (...args: any[]) => ({}) as any;
export const where = (...args: any[]) => ({}) as any;
export const orderBy = (...args: any[]) => ({}) as any;
export const onSnapshot = (...args: any[]) => () => ({}) as any;
export const updateDoc = async (...args: any[]) => ({}) as any;
export const addDoc = async (...args: any[]) => ({ id: 'mock-id' }) as any;
export const serverTimestamp = () => new Date() as any;
export const deleteDoc = async (...args: any[]) => ({}) as any;
export const writeBatch = () => ({ set: () => {}, update: () => {}, delete: () => {}, commit: async () => {} }) as any;
export const increment = () => 1 as any;
export const arrayUnion = () => [] as any;
export const arrayRemove = () => [] as any;
export const limit = () => ({}) as any;
export const Timestamp = { now: () => new Date(), fromDate: (d: any) => d } as any;
export const initializeApp = (...args: any[]) => ({}) as any;
export const getAuth = (...args: any[]) => auth as any;
export const getApp = () => ({}) as any;
export const getApps = () => [] as any;
export const firebaseConfig = {};
export const logApiUsage = async (...args: any[]) => {};
export const signInWithEmailAndPassword = auth.signInWithEmailAndPassword;
export const createUserWithEmailAndPassword = auth.createUserWithEmailAndPassword;
export const signOut = auth.signOut;
export const signInWithPopup = auth.signInWithPopup;
export const signInAnonymously = auth.signInAnonymously;
export const onAuthStateChanged = auth.onAuthStateChanged;
export const incrementChallongeApiCount = async () => {};

