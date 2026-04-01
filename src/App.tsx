import * as React from 'react';
import { useState, useEffect, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import { GoogleGenAI, Type } from "@google/genai";
import { 
  Trophy, 
  Settings, 
  User, 
  Zap, 
  History, 
  Download, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle,
  ShieldAlert,
  Sword,
  LayoutDashboard,
  LogIn,
  LogOut,
  Upload,
  UserPlus,
  ArrowRight,
  ArrowLeftRight,
  BarChart3,
  Hand,
  Check,
  Send,
  Users,
  Edit,
  Trash2,
  Plus,
  Clock,
  Layout,
  X,
  ChevronRight,
  Target,
  Flag,
  ShieldCheck,
  Database,
  Globe,
  ArrowLeft,
  Heart,
  MessageSquare,
  Play,
  ExternalLink,
  Info,
  FileSpreadsheet
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { 
  db, 
  auth, 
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
  logApiUsage,
  firebaseConfig,
  initializeApp,
  getAuth,
  getApp,
  getApps
} from './firebase';
import { 
  serverTimestamp, 
  orderBy, 
  limit,
  Timestamp
} from 'firebase/firestore';
import { syncTournament, updateMatchResult, reopenMatch } from './services/challongeService';
import { Tournament, Match, Participant, MatchLog, MatchAssignment, UserProfile, CustomRole } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Logo } from './components/Logo';
import { Toaster, toast } from 'sonner';

// Utility for Tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Firestore Error Handling ---
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function handleFirestoreError(error: any, operationType: OperationType, path: string | null) {
  const errorData = {
    message: error.message || String(error),
    code: error.code,
    operationType,
    path
  };
  console.error(`Firestore Error [${operationType}] on [${path}]:`, errorData);
  throw new Error(JSON.stringify(errorData));
}

type ViewMode = 'REF' | 'OPS';

const getTimestampSeconds = (ts: any) => {
  if (!ts) return 0;
  if (ts.seconds !== undefined) return ts.seconds;
  if (ts instanceof Date) return Math.floor(ts.getTime() / 1000);
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return isNaN(d.getTime()) ? 0 : Math.floor(d.getTime() / 1000);
  }
  return 0;
};

function AppContent() {
  const getRolePermissions = (roleName: string, customRoles: CustomRole[]) => {
    if (roleName === 'admin') {
      return { can_manage_users: true, can_assign_matches: true, can_view_logs: true, can_ref_matches: true };
    }
    if (roleName === 'referee') {
      return { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: true };
    }
    const custom = customRoles.find(r => r.name === roleName);
    return custom ? custom.permissions : { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: true };
  };

  const [viewMode, setViewMode] = useState<ViewMode>('REF');
  const [opsTab, setOpsTab] = useState<'ASSIGNMENTS' | 'LOGGED' | 'USERS' | 'TOURNAMENTS' | 'STANDINGS' | 'LEGACY_SCAN'>('ASSIGNMENTS');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showCreateTournament, setShowCreateTournament] = useState(false);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [confirmedMatches, setConfirmedMatches] = useState<Record<string, string>>({});
  const [tournamentId, setTournamentId] = useState('');
  const [communityId, setCommunityId] = useState('');
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [allTournaments, setAllTournaments] = useState<Tournament[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<string>('');
  const [bulkParticipantsInput, setBulkParticipantsInput] = useState('');
  const [isAddingParticipants, setIsAddingParticipants] = useState(false);
  const [wpPlayers, setWpPlayers] = useState<any[]>([]);
  const [isFetchingWp, setIsFetchingWp] = useState(false);
  const [selectedWpPlayers, setSelectedWpPlayers] = useState<number[]>([]);
  const [isSyncingToWp, setIsSyncingToWp] = useState(false);
  const [showStatsLegend, setShowStatsLegend] = useState(false);
  const [wpLeagues, setWpLeagues] = useState<any[]>([]);
  const [wpSeasons, setWpSeasons] = useState<any[]>([]);
  const [wpEvents, setWpEvents] = useState<any[]>([]);
  const [wpPlayerLists, setWpPlayerLists] = useState<any[]>([]);
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>('');
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('');
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [selectedPlayerListId, setSelectedPlayerListId] = useState<string>('560');
  const [playerListData, setPlayerListData] = useState<any>(null);
  const [isFetchingListData, setIsFetchingListData] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [newTournamentName, setNewTournamentName] = useState('');
  const [newTournamentType, setNewTournamentType] = useState('single elimination');
  const [isCreatingTournament, setIsCreatingTournament] = useState(false);
  const [isTwoStage, setIsTwoStage] = useState(false);
  const [groupStageType, setGroupStageType] = useState('round robin');
  const [groupStageGroupSize, setGroupStageGroupSize] = useState(4);
  const [groupStageAdvanceCount, setGroupStageAdvanceCount] = useState(2);
  const [isStartingTournament, setIsStartingTournament] = useState(false);
  const [currentMatch, setCurrentMatch] = useState<Match | null>(null);
  const [matchLogs, setMatchLogs] = useState<MatchLog[]>([]);
  const [assignments, setAssignments] = useState<MatchAssignment[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const allUsersRef = useRef<UserProfile[]>([]);

  useEffect(() => {
    allUsersRef.current = allUsers;
  }, [allUsers]);
  const [standingsFilterType, setStandingsFilterType] = useState<'TOURNAMENT' | 'PLAYER_LIST'>('TOURNAMENT');
  const [standingsTournamentId, setStandingsTournamentId] = useState<string>('');
  const [wpTables, setWpTables] = useState<any[]>([]);
  const [selectedWpTableId, setSelectedWpTableId] = useState<number | null>(null);
  const [isFetchingWpTables, setIsFetchingWpTables] = useState(false);
  const [customRoles, setCustomRoles] = useState<CustomRole[]>([]);
  const [score1, setScore1] = useState(0);
  const [score2, setScore2] = useState(0);
  const [setsWon1, setSetsWon1] = useState(0);
  const [setsWon2, setSetsWon2] = useState(0);
  const [warning1, setWarning1] = useState(0);
  const [warning2, setWarning2] = useState(0);
  const [currentSet, setCurrentSet] = useState(1);
  const [pointCap, setPointCap] = useState(5);
  const handleSetCurrentSet = async (val: number) => {
    setCurrentSet(val);
    if (currentMatch && user) {
      const assignment = assignments.find(a => a.matchId === currentMatch.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
      if (assignment?.id) {
        await updateDoc(doc(db, 'match_assignments', assignment.id), {
          setsToWin: val
        });
      }
    }
  };
  const handleSetPointCap = async (val: number) => {
    setPointCap(val);
    if (currentMatch && user) {
      const assignment = assignments.find(a => a.matchId === currentMatch.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
      if (assignment?.id) {
        await updateDoc(doc(db, 'match_assignments', assignment.id), {
          pointCap: val
        });
      }
    }
  };
  const [scoreHistory, setScoreHistory] = useState<{s1: number, s2: number, sw1: number, sw2: number, w1: number, w2: number, logId?: string, logData?: Omit<MatchLog, 'id'>}[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [user, setUser] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);

  useEffect(() => {
    if (userProfile?.role === 'admin') {
      const unsubscribe = onSnapshot(collection(db, 'api_usage'), (snapshot) => {
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setApiUsage(data);
      }, (error) => handleFirestoreError(error, OperationType.LIST, 'api_usage'));
      return () => unsubscribe();
    }
  }, [userProfile]);
  
  // Login Form State
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isTempRefLogin, setIsTempRefLogin] = useState(false);
  const isTempRefLoginRef = useRef(isTempRefLogin);
  const autoLoginAttempted = useRef(false);
  const loginTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    isTempRefLoginRef.current = isTempRefLogin;
  }, [isTempRefLogin]);
  const [tempRefName, setTempRefName] = useState('');
  const [tempRefRequest, setTempRefRequest] = useState<any>(null);
  const tempRefRequestRef = useRef<any>(null);
  useEffect(() => {
    tempRefRequestRef.current = tempRefRequest;
  }, [tempRefRequest]);
  const [allTempRefRequests, setAllTempRefRequests] = useState<any[]>([]);
  const allTempRefRequestsRef = useRef<any[]>([]);
  useEffect(() => {
    allTempRefRequestsRef.current = allTempRefRequests;
  }, [allTempRefRequests]);
  const [isFinishing, setIsFinishing] = useState(false);
  const [matchFeedback, setMatchFeedback] = useState('');
  const [pendingAssignments, setPendingAssignments] = useState<Record<string, string>>({});
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editingRole, setEditingRole] = useState<CustomRole | null>(null);
  const [newUserForm, setNewUserForm] = useState({ 
    username: '', 
    password: '', 
    role: 'referee',
    permissions: { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: true }
  });
  const [newRoleForm, setNewRoleForm] = useState<Omit<CustomRole, 'id'>>({ 
    name: '', 
    description: '', 
    permissions: { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: false } 
  });
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);
  const [apiUsage, setApiUsage] = useState<any[]>([]);
  const [isSyncingRef, setIsSyncingRef] = useState(false);
  const [bulkUploadFile, setBulkUploadFile] = useState<File | null>(null);
  const [bulkUploadData, setBulkUploadData] = useState<any[]>([]);
  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const [aiMatches, setAiMatches] = useState<Record<string, { match: string; confidence: number; original: string }>>({});
  const [isAiMatching, setIsAiMatching] = useState(false);
  const [isSyncingBulk, setIsSyncingBulk] = useState(false);
  const [isSwapped, setIsSwapped] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    confirmText?: string;
    cancelText?: string;
    variant?: 'primary' | 'danger';
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const loggedFetch = async (url: string, options?: RequestInit, type?: 'challonge' | 'wordpress' | 'discord') => {
    if (type && (userProfile || user)) {
      const u = userProfile || { uid: user.uid, username: user.displayName || user.email || 'Anonymous' };
      logApiUsage({ uid: u.uid, username: u.username }, type);
    }
    return fetch(url, options);
  };

  const getLoggingUser = () => {
    if (!user) return null;
    return userProfile || { uid: user.uid, username: user.displayName || user.email || 'Anonymous' };
  };

  const showConfirm = (title: string, message: string, onConfirm: () => void, variant: 'primary' | 'danger' = 'primary') => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        onConfirm();
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
      },
      variant
    });
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    
    setIsParsingExcel(true);
    const allData: any[] = [];
    
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const data = await new Promise<any[]>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (evt) => {
            try {
              const arrayBuffer = evt.target?.result as ArrayBuffer;
              const data = new Uint8Array(arrayBuffer);
              const wb = XLSX.read(data, { type: 'array' });
              
              let combined: any[] = [];
              wb.SheetNames.forEach(sheetName => {
                const ws = wb.Sheets[sheetName];
                const sheetData = XLSX.utils.sheet_to_json(ws);
                if (Array.isArray(sheetData)) {
                  combined = [...combined, ...sheetData];
                }
              });
              resolve(combined);
            } catch (err) {
              reject(err);
            }
          };
          reader.onerror = () => reject(new Error('File reading failed'));
          reader.readAsArrayBuffer(file);
        });
        allData.push(...data);
      }
      
      setBulkUploadData(prev => [...prev, ...allData]);
      if (files.length > 0) setBulkUploadFile(files[0]);
      toast.success(`Loaded ${files.length} files with ${allData.length} records total.`);
    } catch (error) {
      console.error('Excel Parsing Error:', error);
      toast.error('Failed to parse one or more files');
    } finally {
      setIsParsingExcel(false);
      e.target.value = ''; // Reset to allow re-uploading same file
    }
  };

  const handleParticipantExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setIsParsingExcel(true);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const arrayBuffer = evt.target?.result as ArrayBuffer;
        const data = new Uint8Array(arrayBuffer);
        const wb = XLSX.read(data, { type: 'array' });
        
        let names: string[] = [];
        wb.SheetNames.forEach(sheetName => {
          const ws = wb.Sheets[sheetName];
          const sheetData = XLSX.utils.sheet_to_json(ws);
          if (Array.isArray(sheetData)) {
            sheetData.forEach((row: any) => {
              const name = row.Player || row.Name || row.player || row.name || Object.values(row)[0];
              if (name && typeof name === 'string') {
                names.push(name.trim());
              }
            });
          }
        });
        
        const currentNames = bulkParticipantsInput.split('\n').map(n => n.trim()).filter(Boolean);
        const combined = Array.from(new Set([...currentNames, ...names])).join('\n');
        setBulkParticipantsInput(combined);
        toast.success(`Extracted ${names.length} names from Excel.`);
      } catch (error) {
        console.error('Participant Excel Error:', error);
        toast.error('Failed to parse participant file');
      } finally {
        setIsParsingExcel(false);
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      setIsParsingExcel(false);
      toast.error('Failed to read file');
    };
    reader.readAsArrayBuffer(file);
  };

  const handleAiMatch = async () => {
    if (bulkUploadData.length === 0 || wpPlayers.length === 0) {
      toast.error('Need both upload data and WordPress player list');
      return;
    }

    setIsAiMatching(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const model = "gemini-3-flash-preview";
      
      const playerNamesFromExcel = Array.from(new Set(bulkUploadData.map((row: any) => 
        row.Player || row.Name || row.player || row.name || Object.values(row)[0]
      ).filter(Boolean)));
      
      const existingPlayerNames = wpPlayers.map(p => p.name);

      const matches: Record<string, { match: string; confidence: number; original: string }> = {};

      // Process in batches to avoid token limits or timeouts
      const batchSize = 10;
      for (let i = 0; i < playerNamesFromExcel.length; i += batchSize) {
        const batch = playerNamesFromExcel.slice(i, i + batchSize);
        
        const prompt = `
          I have a list of player names from an Excel sheet and a list of existing player names in my database.
          Some names in the Excel sheet might be misspelled versions of existing players.
          
          Excel Names: ${JSON.stringify(batch)}
          Existing Names: ${JSON.stringify(existingPlayerNames)}
          
          For each name in the Excel list, find the most likely match in the Existing list if it's a high-confidence match (e.g., spelling error, nickname).
          If no high-confidence match exists, return null for that name.
          
          Return a JSON object where keys are the Excel names and values are objects with "match" (the existing name) and "confidence" (0-1).
        `;

        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              additionalProperties: {
                type: Type.OBJECT,
                properties: {
                  match: { type: Type.STRING },
                  confidence: { type: Type.NUMBER }
                },
                required: ["match", "confidence"]
              }
            }
          }
        });

        const result = JSON.parse(response.text);
        Object.assign(matches, result);
      }

      setAiMatches(matches);
      
      // Auto-confirm high confidence matches
      const autoConfirmed: Record<string, string> = {};
      Object.entries(matches).forEach(([original, match]) => {
        if (match.confidence > 0.95) {
          autoConfirmed[original] = match.match;
        }
      });
      setConfirmedMatches(prev => ({ ...prev, ...autoConfirmed }));
      
      toast.success('AI Matching complete. Please review and confirm matches.');
    } catch (error) {
      console.error('AI Matching Error:', error);
      toast.error('AI Matching failed');
    } finally {
      setIsAiMatching(false);
    }
  };

  const handleBulkSyncToClash = async () => {
    if (bulkUploadData.length === 0) return;
    setIsSyncingBulk(true);
    try {
      // Group data by event if possible, or just treat as one event
      // For now, assume it's one event from the sheet
      const eventName = bulkUploadFile?.name.replace(/\.[^/.]+$/, "") || "Legacy Scanned Event";
      
      // Map names using confirmed matches
      const processedData = bulkUploadData.map((row: any) => {
        const originalName = row.Player || row.Name || row.player || row.name || Object.values(row)[0];
        const confirmedMatch = confirmedMatches[originalName];
        return {
          ...row,
          Player: confirmedMatch || originalName
        };
      });

      // Send to WordPress
      const response = await loggedFetch('/api/wordpress/sync-bulk-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventName,
          data: processedData,
          leagueId: selectedLeagueId,
          seasonId: selectedSeasonId,
          eventId: selectedEventId
        })
      }, 'wordpress');

      if (!response.ok) throw new Error('Failed to sync bulk data');
      toast.success('Bulk sync successful');
      setBulkUploadData([]);
      setBulkUploadFile(null);
      setAiMatches({});
      setSelectedEventId('');
      fetchWpEvents(); // Refresh events list
    } catch (error) {
      console.error('Bulk Sync Error:', error);
      toast.error('Bulk sync failed');
    } finally {
      setIsSyncingBulk(false);
    }
  };
  const [maxSets, setMaxSets] = useState(3);
  const [refTab, setRefTab] = useState<'DASHBOARD' | 'SCORER'>('DASHBOARD');
  const [showMatchLog, setShowMatchLog] = useState<Record<string, boolean>>({});
  const [challongeApiCount, setChallongeApiCount] = useState(0);

  const [discordExportOptions, setDiscordExportOptions] = useState({
    mode: 'current' as 'current' | 'overall',
    includeTotals: true,
    includeTop3: false,
    includeTop10: false,
    includeChallongeLink: true
  });
  const [showDiscordConfirm, setShowDiscordConfirm] = useState(false);
  const [showDiscordOptions, setShowDiscordOptions] = useState(false);

  // Refs for tracking previous state to detect new events for notifications
  const prevAssignmentsRef = useRef<MatchAssignment[]>([]);
  const prevSyncStatusRef = useRef<'idle' | 'success' | 'error'>('idle');

  // Ensure accessible tab is selected in OPS mode
  useEffect(() => {
    if (viewMode === 'OPS' && userProfile && userProfile.role !== 'admin') {
      const canAssign = userProfile.permissions?.can_assign_matches;
      const canViewLogs = userProfile.permissions?.can_view_logs;
      const canManageUsers = userProfile.permissions?.can_manage_users;
      
      if (opsTab === 'ASSIGNMENTS' && !canAssign) {
        if (canViewLogs) setOpsTab('LOGGED');
        else if (canManageUsers) setOpsTab('USERS');
      }
    }
  }, [viewMode, userProfile, opsTab]);

  // Set initial viewMode based on permissions
  useEffect(() => {
    if (userProfile) {
      const canRef = userProfile.role === 'admin' || userProfile.role === 'referee' || userProfile.permissions?.can_ref_matches;
      const canManageUsers = userProfile.role === 'admin' || userProfile.permissions?.can_manage_users;
      const canAssign = userProfile.role === 'admin' || userProfile.permissions?.can_assign_matches;
      const canViewLogs = userProfile.role === 'admin' || userProfile.permissions?.can_view_logs;
      const canOps = userProfile.role === 'admin' || userProfile.permissions?.can_assign_matches || userProfile.permissions?.can_manage_users || userProfile.permissions?.can_view_logs;
      
      if (canRef) setViewMode('REF');
      else if (canOps) setViewMode('OPS');
    }
  }, [userProfile]);

  // Auth state listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
        // Listen to user profile in real-time
        const userDocRef = doc(db, 'users', currentUser.uid);
        const unsubProfile = onSnapshot(userDocRef, async (docSnap) => {
          if (docSnap.exists()) {
            let profile = docSnap.data() as UserProfile;
            
            // Auto-upgrade armanialofa@gmail.com to admin if not already
            if (currentUser.email === 'armanialofa@gmail.com' && profile.role !== 'admin') {
              await updateDoc(doc(db, 'users', currentUser.uid), { role: 'admin' });
              // Don't set state yet, next snapshot will have the admin role
              return;
            }

            // Fetch permissions if not explicitly set on user profile
            if (!profile.permissions) {
              if (profile.role === 'admin') {
                profile.permissions = { can_manage_users: true, can_assign_matches: true, can_view_logs: true, can_ref_matches: true };
              } else if (profile.role === 'referee') {
                profile.permissions = { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: true };
              } else if (profile.role === 'temp_ref') {
                profile.permissions = { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: true };
              } else {
                const roleDoc = await getDocs(query(collection(db, 'custom_roles'), where('name', '==', profile.role)));
                if (!roleDoc.empty) {
                  const roleData = roleDoc.docs[0].data() as CustomRole;
                  profile.permissions = roleData.permissions;
                }
              }
            }
            setUserProfile(profile);
          } else {
            setUserProfile(null);
          }
          setIsAuthReady(true);
        }, (err) => {
          console.error("Error fetching user profile:", err);
          setIsAuthReady(true);
        });
        
        // Listen to temp ref request if no profile exists
        const q = query(collection(db, 'temp_ref_requests'), where('uid', '==', currentUser.uid));
        const unsubRequest = onSnapshot(q, async (snapshot) => {
          if (!snapshot.empty) {
            const requestData = snapshot.docs[0].data();
            setTempRefRequest(requestData);

            // If approved, load profile (either targetUid or mock for regular temp ref)
            if (requestData.status === 'approved') {
              if (requestData.targetUid) {
                const targetDoc = await getDoc(doc(db, 'users', requestData.targetUid));
                if (targetDoc.exists()) {
                  setUserProfile(targetDoc.data() as UserProfile);
                }
              } else {
                // Regular temp ref - mock a profile so UI works
                setUserProfile({
                  uid: currentUser.uid,
                  username: requestData.name,
                  email: currentUser.email || 'temp@referee.com',
                  role: 'temp_ref',
                  permissions: { 
                    can_manage_users: false, 
                    can_assign_matches: false, 
                    can_view_logs: false, 
                    can_ref_matches: true 
                  }
                });
              }
            }
          } else {
            setTempRefRequest(null);
          }
        }, (err) => {
          console.error("Error fetching temp ref request:", err);
        });

        return () => {
          unsubProfile();
          unsubRequest();
        };
      } else {
        setUser(null);
        setUserProfile(null);
        setTempRefRequest(null);
        setIsAuthReady(true);
      }
    });
    return () => unsubscribe();
  }, []);

  // Admin: Listen to all temp ref requests
  useEffect(() => {
    if (user && userProfile?.role === 'admin') {
      const q = query(collection(db, 'temp_ref_requests'), orderBy('createdAt', 'desc'));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        setAllTempRefRequests(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      }, (err) => {
        handleFirestoreError(err, OperationType.LIST, 'temp_ref_requests');
      });
      return () => unsubscribe();
    }
  }, [user, userProfile]);

  // Firestore subscriptions
  useEffect(() => {
    if (!db || !isAuthReady || !user || !userProfile) return;

    // Match Logs
    const logsUnsubscribe = onSnapshot(
      query(
        collection(db, 'match_logs'), 
        orderBy('timestamp', 'desc')
      ),
      (snapshot) => {
        setMatchLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as MatchLog[]);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'match_logs')
    );

    // Assignments
    const assignmentsUnsubscribe = onSnapshot(
      collection(db, 'match_assignments'),
      (snapshot) => {
        const newAssignments = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as MatchAssignment[];
        
        // Notification Logic
        if (userProfile) {
          // 1. Referee Notifications: New Assignments
          if (userProfile.role === 'referee' || userProfile.permissions?.can_ref_matches) {
            const myNewAssignments = newAssignments.filter(a => 
              a.assignedToUid === (userProfile?.uid || user.uid) && 
              !prevAssignmentsRef.current.some(pa => pa.id === a.id)
            );
            
            myNewAssignments.forEach(a => {
              toast.info('New Match Assigned', {
                description: `Match #${a.matchId} has been assigned to you.`,
                duration: 5000,
              });
            });
          }

          // 2. Admin Notifications: Referee Activity
          if (userProfile.role === 'admin' && viewMode === 'OPS') {
            newAssignments.forEach(a => {
              const prevA = prevAssignmentsRef.current.find(pa => pa.id === a.id);
              
              // Started Match (status: logged)
              if (a.status === 'logged' && (!prevA || prevA.status !== 'logged')) {
                const ref = assignableUsersRef.current.find(u => u.uid === a.assignedToUid);
                const isTemp = allTempRefRequestsRef.current.some(r => r.uid === a.assignedToUid && r.status === 'approved' && !r.targetUid);
                const isRemote = allTempRefRequestsRef.current.some(r => r.targetUid === a.assignedToUid && r.status === 'approved');
                const label = isTemp ? ' (Temp)' : isRemote ? ' (Remote)' : '';
                const refName = (ref?.username || 'A referee') + label;
                
                toast.success('Match Started', {
                  description: `${refName} started match #${a.matchId}`,
                  icon: <Clock className="text-yellow-400" size={16} />,
                });
              }
              
              // Finished Match (status: submitted)
              if (a.status === 'submitted' && (!prevA || prevA.status !== 'submitted')) {
                const ref = assignableUsersRef.current.find(u => u.uid === a.assignedToUid);
                const isTemp = allTempRefRequestsRef.current.some(r => r.uid === a.assignedToUid && r.status === 'approved' && !r.targetUid);
                const isRemote = allTempRefRequestsRef.current.some(r => r.targetUid === a.assignedToUid && r.status === 'approved');
                const label = isTemp ? ' (Temp)' : isRemote ? ' (Remote)' : '';
                const refName = (ref?.username || 'A referee') + label;
                
                toast.success('Match Finished', {
                  description: `${refName} completed match #${a.matchId}`,
                  icon: <CheckCircle2 className="text-yellow-400" size={16} />,
                });
              }
            });
          }
        }

        prevAssignmentsRef.current = newAssignments;
        setAssignments(newAssignments);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'match_assignments')
    );

    // Users (for Ops to assign matches)
    const usersUnsubscribe = onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        setAllUsers(snapshot.docs.map(doc => doc.data() as UserProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    // Custom Roles
    const rolesUnsubscribe = onSnapshot(
      collection(db, 'custom_roles'),
      (snapshot) => {
        setCustomRoles(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as CustomRole[]);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'custom_roles')
    );

    // Tournaments (to share match data across users)
    const tournamentsUnsubscribe = onSnapshot(
      collection(db, 'tournaments'),
      (snapshot) => {
        const ts = snapshot.docs.map(doc => doc.data() as Tournament);
        setAllTournaments(ts);
        
        if (!snapshot.empty) {
          // Try to find the currently selected tournament in the new list
          setTournament(prev => {
            if (prev) {
              const updated = ts.find(t => t.id === prev.id);
              if (updated) return updated;
            }
            // If none selected or not found, pick the first active one, or just the first one
            const active = ts.find(t => t.status === 'active');
            const t = active || ts[0];
            setTournamentId(id => id || t.url.split('/').pop() || t.id.toString());
            return t;
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'tournaments')
    );

    // Stats
    const statsUnsubscribe = onSnapshot(
      doc(db, 'stats', 'challonge'),
      (snapshot) => {
        if (snapshot.exists()) {
          setChallongeApiCount(snapshot.data().challongeApiCount || 0);
        }
      },
      (err) => console.error("Error fetching stats:", err)
    );

    return () => {
      logsUnsubscribe();
      assignmentsUnsubscribe();
      usersUnsubscribe();
      rolesUnsubscribe();
      tournamentsUnsubscribe();
      statsUnsubscribe();
    };
  }, [isAuthReady, user, userProfile]);

  const handleDiscordLogin = async (isRequest: boolean = false) => {
    setIsLoggingIn(true);
    setAuthError(null);
    
    if (loginTimeoutRef.current) clearTimeout(loginTimeoutRef.current);
    
    // Set a 2-minute timeout to reset loading state if login takes too long
    loginTimeoutRef.current = setTimeout(() => {
      // Don't timeout if we are waiting for a temp ref approval
      if (tempRefRequestRef.current && tempRefRequestRef.current.status === 'pending') {
        return;
      }
      
      setIsLoggingIn(false);
      setAuthError("Login timed out. Refreshing page...");
      // If it timed out, clear the auto-login preference to avoid looping on next refresh
      localStorage.removeItem('clash_last_login');
      
      // Refresh the page after a short delay to clear any stuck state
      setTimeout(() => {
        window.location.reload();
      }, 2000);
    }, 120000);

    try {
      const response = await fetch("/api/auth/discord/url");
      const { url } = await response.json();
      const authWindow = window.open(url, "discord_auth", "width=600,height=800");
      
      if (!authWindow) {
        setIsLoggingIn(false);
        setAuthError("Popup blocked. Please allow popups for this site.");
        if (loginTimeoutRef.current) {
          clearTimeout(loginTimeoutRef.current);
          loginTimeoutRef.current = null;
        }
      }
    } catch (error: any) {
      setAuthError("Failed to start Discord login: " + error.message);
      setIsLoggingIn(false);
      if (loginTimeoutRef.current) {
        clearTimeout(loginTimeoutRef.current);
        loginTimeoutRef.current = null;
      }
    }
  };

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS' || event.data?.type === 'OAUTH_AUTH_ERROR') {
        if (loginTimeoutRef.current) {
          clearTimeout(loginTimeoutRef.current);
          loginTimeoutRef.current = null;
        }
      }

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        const discordUser = event.data.user;
        const email = `discord_${discordUser.id}@discord.local`;
        const password = `discord_${discordUser.id}_secure_pass`; // In a real app, this should be more secure

        try {
          if (isTempRefLoginRef.current) {
            // This is a Temporary Referee Request via Discord
            const result = await signInAnonymously(auth);
            await setDoc(doc(db, 'temp_ref_requests', result.user.uid), {
              id: result.user.uid,
              name: discordUser.username,
              uid: result.user.uid,
              status: 'pending',
              createdAt: serverTimestamp(),
              discordId: discordUser.id,
              avatar: discordUser.avatar ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png` : undefined
            });
            toast.success("Temporary access request sent via Discord! Please wait for admin approval.");
            return;
          }

          let userCredential;
          try {
            userCredential = await signInWithEmailAndPassword(auth, email, password);
          } catch (error: any) {
            if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
              userCredential = await createUserWithEmailAndPassword(auth, email, password);
            } else {
              throw error;
            }
          }

          const user = userCredential.user;
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          
          if (!userDoc.exists()) {
            const profile: UserProfile = {
              uid: user.uid,
              username: discordUser.username,
              role: 'referee', // Default role
              email: email,
              discordId: discordUser.id,
              avatar: discordUser.avatar ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png` : undefined
            };
            await setDoc(doc(db, 'users', user.uid), profile);
            setUserProfile(profile);
          } else {
            const existingProfile = userDoc.data() as UserProfile;
            const updatedProfile = {
              ...existingProfile,
              avatar: discordUser.avatar ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png` : existingProfile.avatar
            };
            await setDoc(doc(db, 'users', user.uid), updatedProfile);
            setUserProfile(updatedProfile);
          }
          localStorage.setItem('clash_last_login', 'discord');
          setUser(user);
        } catch (error: any) {
          setAuthError("Discord Sign-In failed: " + error.message);
        } finally {
          setIsLoggingIn(false);
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        setAuthError(event.data.error || "Discord Sign-In failed");
        setIsLoggingIn(false);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Discord Auto-Login
  useEffect(() => {
    const lastLogin = localStorage.getItem('clash_last_login');
    if (lastLogin === 'discord' && !user && !isLoggingIn && !autoLoginAttempted.current) {
      autoLoginAttempted.current = true;
      // Small delay to ensure everything is ready
      setTimeout(() => {
        handleDiscordLogin();
      }, 1000);
    }
  }, [user, isLoggingIn]);

  // Sync Error Notification for Admins
  useEffect(() => {
    if (userProfile?.role === 'admin' && viewMode === 'OPS') {
      if (syncStatus === 'error' && prevSyncStatusRef.current !== 'error') {
        toast.error('Sync Operation Failed', {
          description: authError || 'An error occurred while syncing with Challonge.',
          duration: 6000,
        });
      }
    }
    prevSyncStatusRef.current = syncStatus;
  }, [syncStatus, userProfile, viewMode, authError]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setAuthError(null);

    if (loginTimeoutRef.current) clearTimeout(loginTimeoutRef.current);
    
    // Set a timeout for manual login too
    loginTimeoutRef.current = setTimeout(() => {
      if (tempRefRequestRef.current && tempRefRequestRef.current.status === 'pending') {
        return;
      }
      setIsLoggingIn(false);
      setAuthError("Login timed out. Please try again.");
    }, 60000);
    
    try {
      if (isTempRefLogin) {
        if (!tempRefName.trim()) {
          throw new Error("Please enter your name.");
        }
        
        // Sign in anonymously FIRST so we have permissions to query users
        let result;
        try {
          result = await signInAnonymously(auth);
        } catch (anonErr: any) {
          console.error("Anonymous sign-in failed:", anonErr.code, anonErr.message);
          if (anonErr.code === 'auth/operation-not-allowed') {
            throw new Error("Temporary sessions are not enabled. Please enable 'Anonymous' authentication in your Firebase Console.");
          }
          throw new Error(`Failed to initialize temporary session: ${anonErr.message}`);
        }

        // Check if name matches an existing user
        const usersRef = collection(db, 'users');
        const qExisting = query(usersRef, where('username', '==', tempRefName.trim()));
        const existingSnap = await getDocs(qExisting);
        let targetUid = null;
        if (!existingSnap.empty) {
          targetUid = existingSnap.docs[0].id;
        }

        await setDoc(doc(db, 'temp_ref_requests', result.user.uid), {
          id: result.user.uid,
          name: tempRefName.trim(),
          uid: result.user.uid,
          status: 'pending',
          createdAt: serverTimestamp(),
          lastActive: serverTimestamp(),
          isRemoteSignIn: !existingSnap.empty,
          targetUid: targetUid
        });
        
        if (targetUid) {
          toast.success("Remote sign-in request sent! Please wait for admin approval.");
        } else {
          toast.success("Temporary access request sent! Please wait for admin approval.");
        }
      } else {
        // Pseudo-email for Firebase Auth
        const cleanUsername = username.trim().toLowerCase();
        const email = `${cleanUsername}@clash.local`;
        localStorage.setItem('clash_last_login', 'password');
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (error: any) {
      console.error("Login error:", error.code, error.message);
      
      if (isTempRefLogin) {
        setAuthError(error.message);
        return;
      }

      // Bootstrap logic for default admin
      const cleanUsername = username.trim().toLowerCase();
      const email = `${cleanUsername}@clash.local`;
      const isDefaultAdmin = cleanUsername === 'drawzy' && password === 'Cla5h4496';
      const isNotFoundError = error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential';

      if (isDefaultAdmin && isNotFoundError) {
        try {
          const cred = await createUserWithEmailAndPassword(auth, email, password);
          const profile: UserProfile = {
            uid: cred.user.uid,
            username: 'Drawzy',
            role: 'admin',
            email: email
          };
          await setDoc(doc(db, 'users', cred.user.uid), profile);
          setUserProfile(profile);
        } catch (createErr: any) {
          if (createErr.code === 'auth/email-already-in-use') {
            setAuthError("The default admin account exists but the password provided doesn't match. Please use Google Sign-In or contact support.");
          } else {
            setAuthError("Bootstrap failed: " + createErr.message);
          }
        }
      } else {
        if (error.code === 'auth/invalid-credential') {
          setAuthError("Invalid username or password. If you are an admin, try Google Sign-In.");
        } else {
          setAuthError(error.message || "Invalid username or password");
        }
      }
    } finally {
      setIsLoggingIn(false);
      if (loginTimeoutRef.current) {
        clearTimeout(loginTimeoutRef.current);
        loginTimeoutRef.current = null;
      }
    }
  };

  const handleLogout = async () => {
    localStorage.removeItem('clash_last_login');
    await signOut(auth);
  };

  const handleCompleteTournament = async () => {
    if (!tournament) return;
    try {
      await updateDoc(doc(db, 'tournaments', tournament.id.toString()), {
        status: 'completed'
      });
      toast.success('Tournament Completed', {
        description: `${tournament.name} has been marked as completed.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tournaments/${tournament.id}`);
    }
  };

  const handleActivateTournament = async (t: Tournament) => {
    try {
      await updateDoc(doc(db, 'tournaments', t.id.toString()), {
        status: 'active'
      });
      toast.success('Tournament Activated', {
        description: `${t.name} is now active.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tournaments/${t.id}`);
    }
  };

  const fetchWpLeagues = async () => {
    try {
      const response = await loggedFetch('/api/wordpress/leagues', undefined, 'wordpress');
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data)) {
          setWpLeagues(data);
        } else {
          console.error('WordPress Leagues data is not an array:', data);
          setWpLeagues([]);
        }
      }
    } catch (error) {
      console.error('Failed to fetch leagues:', error);
      setWpLeagues([]);
    }
  };

  const fetchWpSeasons = async () => {
    try {
      const response = await loggedFetch('/api/wordpress/seasons', undefined, 'wordpress');
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data)) {
          setWpSeasons(data);
        } else {
          console.error('WordPress Seasons data is not an array:', data);
          setWpSeasons([]);
        }
      }
    } catch (error) {
      console.error('Failed to fetch seasons:', error);
      setWpSeasons([]);
    }
  };

  const fetchWpEvents = async () => {
    try {
      const response = await loggedFetch('/api/wordpress/events', undefined, 'wordpress');
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data)) {
          setWpEvents(data);
        } else {
          console.error('WordPress Events data is not an array:', data);
          setWpEvents([]);
        }
      }
    } catch (error) {
      console.error('Failed to fetch events:', error);
      setWpEvents([]);
    }
  };

  const fetchWpPlayerLists = async () => {
    try {
      const response = await loggedFetch('/api/wordpress/player-lists', undefined, 'wordpress');
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data)) {
          setWpPlayerLists(data);
        } else {
          console.error('WordPress Player Lists data is not an array:', data);
          setWpPlayerLists([]);
        }
      }
    } catch (error) {
      console.error('Failed to fetch player lists:', error);
      setWpPlayerLists([]);
    }
  };

  const fetchPlayerListData = async (id: string) => {
    setIsFetchingListData(true);
    try {
      const response = await loggedFetch(`/api/wordpress/player-lists/${id}`, undefined, 'wordpress');
      if (response.ok) {
        const data = await response.json();
        setPlayerListData(data);
      }
    } catch (error) {
      console.error('Failed to fetch player list data:', error);
    } finally {
      setIsFetchingListData(false);
    }
  };

  useEffect(() => {
    if (opsTab === 'STANDINGS' || opsTab === 'LEGACY_SCAN') {
      fetchWpLeagues();
      fetchWpSeasons();
      fetchWpEvents();
      fetchWpPlayerLists();
      if (selectedPlayerListId && opsTab === 'STANDINGS') {
        fetchPlayerListData(selectedPlayerListId);
      }
    }
  }, [opsTab]);

  useEffect(() => {
    if (selectedPlayerListId) {
      fetchPlayerListData(selectedPlayerListId);
    }
  }, [selectedPlayerListId]);

  const fetchWpTables = async () => {
    setIsFetchingWpTables(true);
    try {
      const response = await loggedFetch('/api/wordpress/tables', undefined, 'wordpress');
      if (!response.ok) throw new Error('Failed to fetch tables from WordPress');
      const data = await response.json();
      if (Array.isArray(data)) {
        setWpTables(data);
        if (data.length > 0 && !selectedWpTableId) {
          setSelectedWpTableId(data[0].id);
        }
      } else {
        console.error('WordPress Tables data is not an array:', data);
        setWpTables([]);
      }
    } catch (error: any) {
      console.error('WordPress Fetch Tables Error:', error);
      setWpTables([]);
    } finally {
      setIsFetchingWpTables(false);
    }
  };

  useEffect(() => {
    if (tournament?.id && !standingsTournamentId) {
      setStandingsTournamentId(tournament.id.toString());
    }
  }, [tournament, standingsTournamentId]);

  useEffect(() => {
    if (opsTab === 'STANDINGS' && standingsFilterType === 'PLAYER_LIST') {
      fetchWpPlayerLists();
    }
    if (opsTab === 'LEGACY_SCAN' || opsTab === 'TOURNAMENTS') {
      fetchWpPlayers();
    }
  }, [opsTab, standingsFilterType]);

  const fetchWpPlayers = async () => {
    setIsFetchingWp(true);
    try {
      const response = await loggedFetch('/api/wordpress/players', undefined, 'wordpress');
      if (!response.ok) throw new Error('Failed to fetch players from WordPress');
      const data = await response.json();
      if (Array.isArray(data)) {
        setWpPlayers(data);
        toast.success(`Fetched ${data.length} players from Clash`);
      } else {
        console.error('WordPress Players data is not an array:', data);
        setWpPlayers([]);
      }
    } catch (error: any) {
      console.error('WordPress Fetch Error:', error);
      toast.error('Failed to fetch players from Clash');
      setWpPlayers([]);
    } finally {
      setIsFetchingWp(false);
    }
  };

  const createWpPlayer = async (name: string) => {
    showConfirm(
      'Create Player',
      `Create player "${name}" in WordPress?`,
      async () => {
        try {
          const response = await loggedFetch('/api/wordpress/players', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name })
          }, 'wordpress');

          if (!response.ok) throw new Error('Failed to create player in WordPress');
          const newPlayer = await response.json();
          setWpPlayers([...wpPlayers, newPlayer]);
          toast.success(`Player "${name}" created in Clash`);
        } catch (error: any) {
          console.error('WordPress Create Player Error:', error);
          toast.error('Failed to create player in Clash');
        }
      }
    );
  };

  const bulkAddWpPlayers = async () => {
    if (!tournamentId) {
      toast.error('No tournament selected');
      return;
    }
    if (selectedWpPlayers.length === 0) {
      toast.error('No players selected');
      return;
    }

    const playersToAdd = (Array.isArray(wpPlayers) ? wpPlayers : []).filter(p => selectedWpPlayers.includes(p.id));
    showConfirm(
      'Add Players',
      `Add ${playersToAdd.length} players to Challonge?`,
      async () => {
        setIsSyncing(true);
        setSyncProgress('Adding players to Challonge...');

        try {
          for (const player of playersToAdd) {
            setSyncProgress(`Adding ${player.name}...`);
            const response = await loggedFetch(`/api/challonge/tournaments/${tournamentId}/participants.json`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                participant: { name: player.name }
              })
            }, 'challonge');
            if (!response.ok) console.error(`Failed to add ${player.name}`);
          }
          toast.success('Bulk add complete');
          handleSync(); // Refresh tournament data
        } catch (error: any) {
          console.error('Bulk Add Error:', error);
          toast.error('Failed to complete bulk add');
        } finally {
          setIsSyncing(false);
          setSyncProgress('');
          setSelectedWpPlayers([]);
        }
      }
    );
  };

  const syncToClash = async () => {
    if (!tournament) return;
    setIsSyncingToWp(true);
    try {
      const standings = getStandings(matchLogs, tournament.participants, tournament.id.toString(), tournament.matches);
      const response = await loggedFetch('/api/wordpress/sync-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventName: tournament.name,
          standings,
          tournamentId: tournament.id,
          leagueId: selectedLeagueId,
          seasonId: selectedSeasonId
        })
      }, 'wordpress');

      if (!response.ok) throw new Error('Failed to sync to Clash');
      const result = await response.json();
      toast.success('Sync to Clash successful', { description: result.message });
    } catch (error: any) {
      console.error('Clash Sync Error:', error);
      toast.error('Failed to sync to Clash');
    } finally {
      setIsSyncingToWp(false);
    }
  };

  const unlinkedPlayers = useMemo(() => {
    if (!tournament || !Array.isArray(wpPlayers) || wpPlayers.length === 0) return [];
    return tournament.participants.filter(p => 
      !wpPlayers.some(wp => wp && wp.name && wp.name.toLowerCase() === p.name.toLowerCase())
    );
  }, [tournament, wpPlayers]);

  const handleApproveTempRef = async (request: any) => {
    try {
      // 1. Update request status
      await updateDoc(doc(db, 'temp_ref_requests', request.id), {
        status: 'approved'
      });

      // 2. Create user profile ONLY if it's not a remote sign-in
      if (!request.targetUid) {
        await setDoc(doc(db, 'users', request.uid), {
          uid: request.uid,
          username: request.name,
          role: 'temp_ref',
          permissions: {
            can_manage_users: false,
            can_assign_matches: false,
            can_view_logs: false,
            can_ref_matches: true
          },
          createdAt: serverTimestamp()
        });
      }

      toast.success(request.targetUid ? `Approved remote sign-in for ${request.name}` : `Approved ${request.name} as temporary referee`);
    } catch (error: any) {
      console.error('Approve Temp Ref Error:', error);
      toast.error('Failed to approve request');
    }
  };

  const handleDenyTempRef = async (request: any) => {
    try {
      await updateDoc(doc(db, 'temp_ref_requests', request.id), {
        status: 'denied'
      });
      toast.success(`Denied request from ${request.name}`);
    } catch (error: any) {
      console.error('Deny Temp Ref Error:', error);
      toast.error('Failed to deny request');
    }
  };

  const handleRemoveTempRef = async (request: any) => {
    try {
      // 1. Delete the request document
      await deleteDoc(doc(db, 'temp_ref_requests', request.id));
      
      // 2. If it was an approved temp ref (not remote), delete the user profile too
      if (request.status === 'approved' && !request.targetUid) {
        await deleteDoc(doc(db, 'users', request.uid));
      }
      
      toast.success(`Removed request from ${request.name}`);
    } catch (error: any) {
      console.error('Remove Temp Ref Error:', error);
      toast.error('Failed to remove request');
    }
  };

  const handleCreateTournament = async () => {
    if (!newTournamentName.trim()) {
      toast.error('Please enter a tournament name');
      return;
    }
    setIsCreatingTournament(true);
    try {
      const tournamentData: any = {
        name: newTournamentName,
        tournament_type: newTournamentType,
        url: `sp_${Date.now()}`
      };

      if (isTwoStage) {
        tournamentData.two_stage_tournament = true;
        tournamentData.group_stage_type = groupStageType;
        tournamentData.group_stage_group_size = groupStageGroupSize;
        tournamentData.group_stage_advance_count = groupStageAdvanceCount;
      }

      const response = await loggedFetch('/api/challonge/tournaments.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournament: tournamentData
        })
      }, 'challonge');
      if (!response.ok) throw new Error('Failed to create tournament');
      const data = await response.json();
      toast.success('Tournament created successfully');
      setNewTournamentName('');
      setIsTwoStage(false);
      setTournamentId(data.tournament.url);
      handleSync();
    } catch (error: any) {
      console.error('Create Tournament Error:', error);
      toast.error('Failed to create tournament');
    } finally {
      setIsCreatingTournament(false);
    }
  };

  const handleStartTournament = async () => {
    if (!tournamentId) return;
    showConfirm(
      'Start Tournament',
      'Start this tournament? This will generate the bracket.',
      async () => {
        setIsStartingTournament(true);
        try {
          const response = await loggedFetch(`/api/challonge/tournaments/${tournamentId}/start.json`, {
            method: 'POST'
          }, 'challonge');
          if (!response.ok) throw new Error('Failed to start tournament');
          toast.success('Tournament started!');
          handleSync();
        } catch (error: any) {
          console.error('Start Tournament Error:', error);
          toast.error('Failed to start tournament');
        } finally {
          setIsStartingTournament(false);
        }
      }
    );
  };

  const handleBulkAddParticipants = async () => {
    if (!tournamentId) {
      toast.error('No tournament selected');
      return;
    }
    const names = bulkParticipantsInput.split('\n').map(n => n.trim()).filter(n => n.length > 0);
    if (names.length === 0) {
      toast.error('Please enter at least one name');
      return;
    }

    showConfirm(
      'Add Participants',
      `Add ${names.length} participants to Challonge?`,
      async () => {
        setIsAddingParticipants(true);
        setSyncProgress(`Adding ${names.length} participants...`);

        try {
          for (const name of names) {
            setSyncProgress(`Adding ${name}...`);
            const response = await loggedFetch(`/api/challonge/tournaments/${tournamentId}/participants.json`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                participant: { name }
              })
            }, 'challonge');
            if (!response.ok) {
              const err = await response.json();
              console.error(`Failed to add ${name}:`, err);
            }
          }
          toast.success(`Successfully added ${names.length} participants`);
          setBulkParticipantsInput('');
          handleSync(); // Refresh tournament data
        } catch (error: any) {
          console.error('Bulk Add Error:', error);
          toast.error('Failed to complete bulk add');
        } finally {
          setIsAddingParticipants(false);
          setSyncProgress('');
        }
      }
    );
  };

  const handleSync = async () => {
    let id = tournamentId.trim();
    let community = communityId.trim();
    
    // Extract ID if full URL is pasted
    if (id.includes('challonge.com/')) {
      try {
        const urlStr = id.startsWith('http') ? id : `https://${id}`;
        const url = new URL(urlStr);
        const parts = url.pathname.replace(/^\/|\/$/g, '').split('/');
        const hostnameParts = url.hostname.split('.');
        const subdomain = hostnameParts.length > 2 ? hostnameParts[0] : null;
        
        if (subdomain && subdomain !== 'www' && subdomain !== 'challonge') {
          // Case: [community].challonge.com/[tournament id]
          id = parts[0];
          community = community || subdomain; // Use subdomain from URL if community box is empty
        } else if (parts.length > 1 && (url.hostname === 'challonge.com' || url.hostname === 'www.challonge.com')) {
          // Case: challonge.com/[community]/[tournament id]
          id = parts[1];
          community = community || parts[0];
        } else {
          // Case: challonge.com/[tournament id]
          id = parts[0];
        }
      } catch (e) {
        // Fallback to simple split if URL parsing fails
        id = id.split('challonge.com/').pop()?.split('?')[0] || id;
      }
    }

    // If community is provided, prefix the ID for the API call
    if (community && !id.startsWith(`${community}-`)) {
      id = `${community}-${id}`;
    }
    
    console.log('Syncing tournament with ID:', id);
    
    if (!id) return;
    setIsSyncing(true);
    setSyncProgress('Initializing sync...');
    setSyncStatus('idle');
    setAuthError(null); // Reuse authError for sync errors or add a new one
    try {
      // Reset pending assignments and unaccepted assignments
      setSyncProgress('Cleaning up pending assignments...');
      setPendingAssignments({});

      setSyncProgress('Fetching tournament data from Challonge...');
      const data = await syncTournament(id, getLoggingUser());
      
      setSyncProgress('Processing participants and matches...');
      setTournament(data);
      setSyncStatus('success');
      
      setSyncProgress('Saving to database...');
      // Also save to Firestore so referees can see it
      try {
        await setDoc(doc(db, 'tournaments', data.id.toString()), {
          ...data,
          lastSynced: serverTimestamp(),
          status: 'active'
        }, { merge: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `tournaments/${data.id}`);
      }
      
      setSyncProgress('Sync complete!');
    } catch (error: any) {
      console.error('Sync failed:', error);
      setSyncStatus('error');
      // Extract message from error
      let msg = 'Sync failed. Please check the Tournament ID.';
      try {
        const parsed = JSON.parse(error.message);
        msg = parsed.error || msg;
      } catch {
        msg = error.message || msg;
      }
      setAuthError(msg); // Show in UI
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDeleteTournament = async (tId: number) => {
    showConfirm(
      'Delete Tournament',
      'Are you sure you want to delete this tournament from the list? This will not delete it from Challonge.',
      async () => {
        try {
          // Clear the current selection first to ensure UI updates immediately
          if (tournament?.id === tId) {
            setTournament(null);
            setTournamentId('');
            setCommunityId('');
          }
          
          await deleteDoc(doc(db, 'tournaments', tId.toString()));
          
          toast.success('Tournament Removed', {
            description: 'Tournament has been removed from the local list.',
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `tournaments/${tId}`);
        }
      },
      'danger'
    );
  };

  const assignMatch = async (matchId: number, userUid: string, status: MatchAssignment['status'] = 'grabbed') => {
    if (!tournament || !user) return;
    const path = 'match_assignments';
    const docId = matchId.toString();
    
    try {
      // Clean up any stale assignments with old auto-generated IDs for this match
      const staleAssignments = assignments.filter(a => a.matchId === docId && a.id !== docId);
      for (const stale of staleAssignments) {
        try {
          await deleteDoc(doc(db, path, stale.id));
        } catch (err) {
          // Ignore errors if we can't delete someone else's stale assignment
          console.warn('Could not delete stale assignment:', stale.id);
        }
      }

      if (userUid) {
        const assignment: Omit<MatchAssignment, 'id'> = {
          matchId: matchId.toString(),
          tournamentId: tournament.id.toString(),
          assignedToUid: userUid,
          assignedByUid: user.uid,
          timestamp: serverTimestamp(),
          status: status
        };
        // Use setDoc with matchId as document ID to ensure uniqueness and prevent race conditions
        await setDoc(doc(db, path, docId), assignment);
      } else {
        // Unassigning
        const docRef = doc(db, path, docId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          await deleteDoc(docRef);
        } else {
          // If docId (matchId) doesn't exist, try finding by matchId field
          const q = query(collection(db, path), where('matchId', '==', docId));
          const snap = await getDocs(q);
          for (const d of snap.docs) {
            await deleteDoc(d.ref);
          }
        }
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `${path}/${docId}`);
    }
  };

  const handleConfirmAssignments = async () => {
    const matchIds = Object.keys(pendingAssignments);
    if (matchIds.length === 0) return;
    
    setIsSyncing(true);
    try {
      for (const matchId of matchIds) {
        await assignMatch(Number(matchId), pendingAssignments[matchId], 'assigned');
      }
      setPendingAssignments({});
    } finally {
      setIsSyncing(false);
    }
  };

  // Auto-exit Scorer if assignment is removed
  useEffect(() => {
    if (currentMatch && user && assignments.length > 0) {
      const isAssigned = assignments.some(a => a.matchId === currentMatch.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
      if (!isAssigned) {
        setCurrentMatch(null);
        toast.error("Match Assignment Removed", {
          description: "This match is no longer assigned to you."
        });
      }
    }
  }, [assignments, currentMatch, user]);

  const handleManualSyncRef = async () => {
    setIsSyncingRef(true);
    try {
      // Fetch Tournament from Firestore first
      const tournamentSnapshot = await getDocs(collection(db, 'tournaments'));
      let activeTournament: Tournament | null = null;
      if (!tournamentSnapshot.empty) {
        const ts = tournamentSnapshot.docs.map(doc => doc.data() as Tournament);
        activeTournament = ts.find(t => t.status === 'active') || ts[0];
        setTournament(activeTournament);
        
        // If we have an active tournament, try to sync from Challonge too
        const idToSync = tournamentId || activeTournament.url.split('/').pop() || activeTournament.id.toString();
        if (idToSync) {
          try {
            const data = await syncTournament(idToSync, getLoggingUser());
            setTournament(data);
          } catch (e) {
            console.error("Failed to sync from Challonge during ref refresh:", e);
            // We still have the Firestore data, so we don't fail completely
          }
        }
      }
      
      // Fetch Assignments
      const assignmentsSnapshot = await getDocs(collection(db, 'match_assignments'));
      setAssignments(assignmentsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as MatchAssignment[]);
      
      // Fetch Logs
      const logsSnapshot = await getDocs(query(collection(db, 'match_logs'), orderBy('timestamp', 'desc')));
      setMatchLogs(logsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as MatchLog[]);
      
      toast.success("Data Refreshed", {
        description: "Latest tournament data and assignments loaded."
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'sync_ref');
    } finally {
      setIsSyncingRef(false);
    }
  };

  const handleSaveRole = async () => {
    if (!newRoleForm.name) {
      toast.error('Role name is required');
      return;
    }

    const path = 'custom_roles';
    try {
      if (editingRole) {
        await updateDoc(doc(db, path, editingRole.id), newRoleForm);
        toast.success('Role updated successfully');
      } else {
        await addDoc(collection(db, path), newRoleForm);
        toast.success('Role created successfully');
      }
      setIsRoleModalOpen(false);
      setEditingRole(null);
      setNewRoleForm({ 
        name: '', 
        description: '', 
        permissions: { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: false } 
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, path);
    }
  };

  const handleDeleteRole = async (roleId: string) => {
    const path = 'custom_roles';
    try {
      await deleteDoc(doc(db, path, roleId));
      toast.success('Role deleted successfully');
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, path);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Basic validation
    if (newUserForm.username.trim().length < 3) {
      setAuthError("Username must be at least 3 characters long");
      toast.error("Invalid username");
      return;
    }
    if (newUserForm.password.length < 6) {
      setAuthError("Password must be at least 6 characters long");
      toast.error("Password too short");
      return;
    }

    setIsLoggingIn(true);
    setAuthError(null);

    // Sanitize username for email (remove spaces, special chars)
    const sanitizedUsername = newUserForm.username.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const email = `${sanitizedUsername}@clash.local`;

    try {
      // Create a temporary Firebase app to create the user without logging out the admin
      const tempApp = getApps().find(app => app.name === 'temp') || initializeApp(firebaseConfig, 'temp');
      const tempAuth = getAuth(tempApp);
      
      const cred = await createUserWithEmailAndPassword(tempAuth, email, newUserForm.password);
      const profile: UserProfile = {
        uid: cred.user.uid,
        username: newUserForm.username.trim(),
        role: newUserForm.role,
        email: email,
        permissions: newUserForm.permissions
      };
      
      try {
        await setDoc(doc(db, 'users', cred.user.uid), profile);
      } catch (error: any) {
        // If profile creation fails, we should still clean up the auth user if possible
        // but for now we just report it
        handleFirestoreError(error, OperationType.WRITE, `users/${cred.user.uid}`);
      }
      
      // Sign out of the temporary app
      await signOut(tempAuth);
      
      setIsUserModalOpen(false);
      setNewUserForm({ 
        username: '', 
        password: '', 
        role: 'referee',
        permissions: { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: true }
      });
      toast.success('User created successfully');
    } catch (error: any) {
      console.error("User creation failed:", error);
      let message = error.message;
      
      // Try to parse JSON error from handleFirestoreError
      try {
        const parsed = JSON.parse(error.message);
        if (parsed.error) message = parsed.error.message || parsed.error;
      } catch (e) {
        // Not JSON, use as is
      }

      if (error.code === 'auth/email-already-in-use') {
        setAuthError("A user with this username already exists.");
      } else if (error.code === 'auth/weak-password') {
        setAuthError("The password is too weak.");
      } else if (error.code === 'auth/invalid-email') {
        setAuthError("The generated email is invalid. Try a different username.");
      } else {
        setAuthError("Failed to create user: " + message);
      }
      toast.error("Failed to create user");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setIsLoggingIn(true);
    try {
      await updateDoc(doc(db, 'users', editingUser.uid), {
        username: editingUser.username,
        role: editingUser.role,
        permissions: editingUser.permissions
      });
      setIsUserModalOpen(false);
      setEditingUser(null);
    } catch (error: any) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${editingUser.uid}`);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleDeleteUser = async (uid: string) => {
    try {
      await deleteDoc(doc(db, 'users', uid));
      setIsDeleteModalOpen(false);
      setUserToDelete(null);
      toast.success('User deleted successfully');
    } catch (error: any) {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
    }
  };
  const handleReopenMatch = async (matchId: string) => {
    if (!tournament) return;
    
    const assignment = assignments.find(a => a.matchId === matchId);
    if (assignment?.id) {
      try {
        await reopenMatch(tournament.id, matchId, getLoggingUser());
        try {
          await updateDoc(doc(db, 'match_assignments', assignment.id), {
            status: 'logged'
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `match_assignments/${assignment.id}`);
        }
        if (assignment.setsToWin) {
          setCurrentSet(assignment.setsToWin);
        }
        if (assignment.pointCap) {
          setPointCap(assignment.pointCap);
        }
        toast.success('Match reopened in Challonge and local logs');
        handleSync();
      } catch (error) {
        console.error('Failed to reopen match in Challonge:', error);
        toast.error('Failed to reopen match in Challonge, but local status updated');
        await updateDoc(doc(db, 'match_assignments', assignment.id), {
          status: 'logged'
        });
      }
    }
  };

  const handleStartMatch = async (match: Match) => {
    if (!user) return;
    const assignment = assignments.find(a => a.matchId === match.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
    if (assignment?.id) {
      try {
        await updateDoc(doc(db, 'match_assignments', assignment.id), {
          status: 'logged',
          startTime: serverTimestamp(),
          setsToWin: currentSet,
          pointCap: pointCap
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `match_assignments/${assignment.id}`);
      }
    }
    setCurrentMatch(match);
    if (assignment?.setsToWin) {
      setCurrentSet(assignment.setsToWin);
    }
    if (assignment?.pointCap) {
      setPointCap(assignment.pointCap);
    }
    setMatchFeedback(assignment?.feedback || '');
    
    // Load existing score if match was already in progress
    if (assignment?.status === 'logged') {
      setScore1(assignment.score1 || 0);
      setScore2(assignment.score2 || 0);
      setSetsWon1(assignment.setsWon1 || 0);
      setSetsWon2(assignment.setsWon2 || 0);
      setWarning1(assignment.warning1 || 0);
      setWarning2(assignment.warning2 || 0);
      setScoreHistory(assignment.history || [{s1: 0, s2: 0, sw1: 0, sw2: 0, w1: 0, w2: 0}]);
      setHistoryIndex(assignment.historyIndex !== undefined ? assignment.historyIndex : (assignment.history?.length || 1) - 1);
    } else {
      setScore1(0);
      setScore2(0);
      setSetsWon1(0);
      setSetsWon2(0);
      setWarning1(0);
      setWarning2(0);
      setScoreHistory([{s1: 0, s2: 0, sw1: 0, sw2: 0, w1: 0, w2: 0}]);
      setHistoryIndex(0);
    }
    setRefTab('SCORER');
  };

  const handleFinishMatch = async () => {
    if (!currentMatch || !tournament || !user) return;
    
    if (tournament.status === 'completed') {
      toast.error('Tournament Completed', { 
        description: 'This tournament is marked as completed. You cannot submit new results.' 
      });
      return;
    }

    setIsFinishing(true);
    try {
      const winnerId = setsWon1 > setsWon2 ? currentMatch.player1_id : currentMatch.player2_id;
      if (winnerId) {
        const assignment = assignments.find(a => a.matchId === currentMatch.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
        const setsToWin = assignment?.setsToWin || currentSet;
        const currentPointCap = assignment?.pointCap || pointCap;
        
        let reportScore1 = setsWon1;
        let reportScore2 = setsWon2;
        
        if (setsToWin === 1) {
          // Calculate points from logs for 1-set match
          const logs = matchLogs.filter(l => l.matchId === currentMatch.id.toString());
          let p1 = 0;
          let p2 = 0;
          logs.forEach(log => {
            const pts = log.pointsAwarded;
            if (log.pointType === 'Penalty') {
              if (log.scoringPlayer === 1) p2 += pts;
              else p1 += pts;
            } else if (log.pointType !== 'Warning') {
              if (log.scoringPlayer === 1) p1 += pts;
              else p2 += pts;
            }
          });
          reportScore1 = setsWon1 > setsWon2 ? currentPointCap : p1;
          reportScore2 = setsWon2 > setsWon1 ? currentPointCap : p2;
        }
        
        await updateMatchResult(tournament.id, currentMatch.id, reportScore1, reportScore2, winnerId, getLoggingUser());
      }
      
      // Update assignment status
      const assignment = assignments.find(a => a.matchId === currentMatch.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
      if (assignment?.id) {
        try {
          await updateDoc(doc(db, 'match_assignments', assignment.id), {
            status: 'submitted',
            feedback: matchFeedback
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `match_assignments/${assignment.id}`);
        }
      }

      setMatchFeedback('');
      setCurrentMatch(null);
      setRefTab('DASHBOARD');
      // Refresh tournament data to show updated state
      handleSync();
    } catch (error) {
      console.error('Failed to update Challonge:', error);
      toast.error('Failed to update Challonge', { description: 'Please check your connection.' });
      setCurrentMatch(null);
      setRefTab('DASHBOARD');
    } finally {
      setIsFinishing(false);
    }
  };

  const getPlayerName = (id: number | null) => {
    if (!id) return 'TBD';
    const p = tournament?.participants.find(p => p.id === id || p.group_player_ids?.includes(id));
    return p ? p.name : `Player ${id}`;
  };

  const getMatchStageName = (match: Match) => {
    if (match.group_id) return 'Group Stage';
    
    const type = tournament?.tournament_type;
    if (!type) return match.round > 0 ? 'Upper Bracket' : 'Lower Bracket';

    switch (type) {
      case 'single elimination':
        return 'Single';
      case 'double elimination':
        return match.round > 0 ? 'Upper Bracket' : 'Lower Bracket';
      case 'round robin':
        return 'Round Robin';
      case 'swiss':
        return 'Swiss';
      default:
        return type.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    }
  };

  const recordPoint = async (player: 1 | 2, type: MatchLog['pointType'], pts: number) => {
    if (!currentMatch || !tournament || !db || !user) return;

    if (tournament.status === 'completed') {
      toast.error('Tournament Completed', { 
        description: 'This tournament is marked as completed. You cannot record new points.' 
      });
      return;
    }

    // Check if match is already finished (needed sets won)
    if (setsWon1 >= currentSet || setsWon2 >= currentSet) return;

    const p1Name = getPlayerName(currentMatch.player1_id);
    const p2Name = getPlayerName(currentMatch.player2_id);
    const path = 'match_logs';

    const log: Omit<MatchLog, 'id'> = {
      timestamp: new Date(),
      matchId: currentMatch.id.toString(),
      tournamentId: tournament.id.toString(),
      player1Name: p1Name,
      player2Name: p2Name,
      pointType: type,
      scoringPlayer: player,
      pointsAwarded: pts,
      refereeId: userProfile?.uid || user.uid,
    };

    try {
      const docRef = await addDoc(collection(db, path), log);
      
      let newS1 = score1;
      let newS2 = score2;
      let newSW1 = setsWon1;
      let newSW2 = setsWon2;
      let newW1 = warning1;
      let newW2 = warning2;

      if (type === 'Penalty') {
        if (player === 1) newS2 = score2 + pts;
        else newS1 = score1 + pts;
      } else if (type === 'Warning') {
        if (player === 1) newW1++;
        else newW2++;
      } else {
        if (player === 1) newS1 = score1 + pts;
        else newS2 = score2 + pts;
      }

      // Check for set win
      if (newS1 >= pointCap) {
        newSW1++;
        newS1 = 0;
        newS2 = 0;
      } else if (newS2 >= pointCap) {
        newSW2++;
        newS1 = 0;
        newS2 = 0;
      }

      setScore1(newS1);
      setScore2(newS2);
      setSetsWon1(newSW1);
      setSetsWon2(newSW2);
      setWarning1(newW1);
      setWarning2(newW2);
      
      // Update history
      const newHistory = scoreHistory.slice(0, historyIndex + 1);
      newHistory.push({s1: newS1, s2: newS2, sw1: newSW1, sw2: newSW2, w1: newW1, w2: newW2, logId: docRef.id, logData: log});
      setScoreHistory(newHistory);
      setHistoryIndex(newHistory.length - 1);

      // Sync to assignment
      if (currentMatch && user) {
        const assignment = assignments.find(a => a.matchId === currentMatch.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
        if (assignment?.id) {
          await updateDoc(doc(db, 'match_assignments', assignment.id), {
            score1: newS1,
            score2: newS2,
            setsWon1: newSW1,
            setsWon2: newSW2,
            warning1: newW1,
            warning2: newW2,
            history: newHistory,
            historyIndex: newHistory.length - 1
          });
        }
      }

    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, path);
    }
  };

  const handleUndo = async () => {
    if (historyIndex > 0) {
      const current = scoreHistory[historyIndex];
      const prev = scoreHistory[historyIndex - 1];
      
      let finalHistory = scoreHistory;
      // If there's a logId, we should ideally delete it from Firestore
      if (current.logId && db) {
        try {
          await deleteDoc(doc(db, 'match_logs', current.logId));
          // Clear the logId in the history so redo knows to re-add it
          finalHistory = [...scoreHistory];
          finalHistory[historyIndex] = { ...current, logId: undefined };
          setScoreHistory(finalHistory);
        } catch (e) {
          handleFirestoreError(e, OperationType.DELETE, `match_logs/${current.logId}`);
        }
      }

      setScore1(prev.s1);
      setScore2(prev.s2);
      setSetsWon1(prev.sw1);
      setSetsWon2(prev.sw2);
      setWarning1(prev.w1);
      setWarning2(prev.w2);
      setHistoryIndex(historyIndex - 1);

      // Sync to assignment
      if (currentMatch && user) {
        const assignment = assignments.find(a => a.matchId === currentMatch.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
        if (assignment?.id) {
          await updateDoc(doc(db, 'match_assignments', assignment.id), {
            score1: prev.s1,
            score2: prev.s2,
            setsWon1: prev.sw1,
            setsWon2: prev.sw2,
            warning1: prev.w1,
            warning2: prev.w2,
            history: finalHistory,
            historyIndex: historyIndex - 1
          });
        }
      }
      toast.info('Undo successful');
    }
  };

  const handleRedo = async () => {
    if (historyIndex < scoreHistory.length - 1) {
      const nextIndex = historyIndex + 1;
      const next = scoreHistory[nextIndex];
      
      let finalHistory = scoreHistory;
      // If there's logData but no logId (because it was undone), re-add it
      if (next.logData && !next.logId && db) {
        try {
          const docRef = await addDoc(collection(db, 'match_logs'), next.logData);
          // Update the history with the new logId
          finalHistory = [...scoreHistory];
          finalHistory[nextIndex] = { ...next, logId: docRef.id };
          setScoreHistory(finalHistory);
        } catch (e) {
          handleFirestoreError(e, OperationType.CREATE, 'match_logs');
        }
      }

      setScore1(next.s1);
      setScore2(next.s2);
      setWarning1(next.w1);
      setWarning2(next.w2);
      setHistoryIndex(nextIndex);

      // Sync to assignment
      if (currentMatch && user) {
        const assignment = assignments.find(a => a.matchId === currentMatch.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
        if (assignment?.id) {
          await updateDoc(doc(db, 'match_assignments', assignment.id), {
            score1: next.s1,
            score2: next.s2,
            setsWon1: next.sw1,
            setsWon2: next.sw2,
            warning1: next.w1,
            warning2: next.w2,
            history: finalHistory,
            historyIndex: nextIndex
          });
        }
      }
      toast.info('Redo successful');
    }
  };

  const assignableUsers = useMemo(() => {
    const users = [...allUsers];
    allTempRefRequests.forEach(req => {
      if (req.status === 'approved' && !req.targetUid) {
        // Only add if not already in users (to avoid duplicates if someone was converted)
        if (!users.some(u => u.uid === req.uid)) {
          users.push({
            uid: req.uid,
            username: req.name,
            role: 'temp_ref',
            email: 'temp@clash.local',
            permissions: { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: true }
          } as UserProfile);
        }
      }
    });
    return users;
  }, [allUsers, allTempRefRequests]);

  const assignableUsersRef = useRef<UserProfile[]>([]);
  useEffect(() => {
    assignableUsersRef.current = assignableUsers;
  }, [assignableUsers]);

  // Heartbeat for temp ref requests to track active sessions
  useEffect(() => {
    if (!user || !tempRefRequest || tempRefRequest.status !== 'approved') return;
    
    const interval = setInterval(async () => {
      try {
        await updateDoc(doc(db, 'temp_ref_requests', tempRefRequest.id), {
          lastActive: serverTimestamp()
        });
      } catch (err) {
        console.warn("Failed to update heartbeat:", err);
      }
    }, 30000); // Every 30 seconds
    
    return () => clearInterval(interval);
  }, [user, tempRefRequest]);

  const getRefereeLabel = (uid: string) => {
    const now = Date.now();
    const fiveMinutesAgo = now - 5 * 60 * 1000;
    
    const isTemp = allTempRefRequests.some(r => 
      r.uid === uid && 
      r.status === 'approved' && 
      !r.targetUid &&
      r.lastActive?.toMillis() > fiveMinutesAgo
    );
    const isRemote = allTempRefRequests.some(r => 
      r.targetUid === uid && 
      r.status === 'approved' &&
      r.lastActive?.toMillis() > fiveMinutesAgo
    );
    
    if (isTemp) return <span className="text-[8px] px-1.5 py-0.5 bg-amber-500/10 text-amber-500 rounded font-black uppercase tracking-widest ml-1.5">Temp</span>;
    if (isRemote) return <span className="text-[8px] px-1.5 py-0.5 bg-blue-500/10 text-blue-500 rounded font-black uppercase tracking-widest ml-1.5">Remote</span>;
    return null;
  };

  const myAssignedMatches = useMemo(() => {
    if (!tournament || !user) return [];
    const myIds = assignments.filter(a => a.assignedToUid === (userProfile?.uid || user.uid)).map(a => a.matchId);
    return tournament.matches.filter(m => myIds.includes(m.id.toString()));
  }, [tournament, assignments, user, userProfile]);

  const availableMatches = useMemo(() => {
    if (!tournament) return [];
    const assignedIds = assignments.map(a => a.matchId);
    return tournament.matches.filter(m => m.state === 'open' && !assignedIds.includes(m.id.toString()));
  }, [tournament, assignments]);

  const [isPostingToDiscord, setIsPostingToDiscord] = useState(false);

  const getStandings = (logs: MatchLog[], participants: Participant[], currentTournamentId?: string, matches?: Match[]) => {
    const playerStats: Record<string, any> = {};
    participants.forEach(p => {
      playerStats[p.id.toString()] = {
        name: p.display_name || p.name,
        wins: 0,
        losses: 0,
        points: 0,
        ext: 0,
        ovr: 0,
        bur: 0,
        spn: 0,
        pen: 0
      };
    });

    const filteredLogs = currentTournamentId 
      ? logs.filter(l => String(l.tournamentId) === String(currentTournamentId))
      : logs;

    // Helper to get main participant ID (handles group_player_ids)
    const getMainParticipantId = (id: number | null) => {
      if (id === null) return null;
      const p = participants.find(part => part.id === id || part.group_player_ids?.includes(id));
      return p ? p.id.toString() : id.toString();
    };

    // Group logs by match
    const matchIds = Array.from(new Set(filteredLogs.map(l => String(l.matchId))));
    matchIds.forEach(mId => {
      const mLogs = filteredLogs.filter(l => String(l.matchId) === mId);
      
      // Correctly calculate scores: Penalties give points to the OPPONENT
      const s1 = mLogs.reduce((acc, l) => {
        if (l.pointType === 'Penalty') return acc + (l.scoringPlayer === 2 ? l.pointsAwarded : 0);
        return acc + (l.scoringPlayer === 1 ? l.pointsAwarded : 0);
      }, 0);
      
      const s2 = mLogs.reduce((acc, l) => {
        if (l.pointType === 'Penalty') return acc + (l.scoringPlayer === 1 ? l.pointsAwarded : 0);
        return acc + (l.scoringPlayer === 2 ? l.pointsAwarded : 0);
      }, 0);

      const match = (matches || tournament?.matches || []).find(m => String(m.id) === mId);
      if (match) {
        const p1MainId = getMainParticipantId(match.player1_id);
        const p2MainId = getMainParticipantId(match.player2_id);
        
        const p1Stats = p1MainId ? playerStats[p1MainId] : null;
        const p2Stats = p2MainId ? playerStats[p2MainId] : null;

        if (p1Stats) {
          if (s1 > s2) p1Stats.wins++;
          else if (s2 > s1) p1Stats.losses++;
          p1Stats.points += s1;
        }
        if (p2Stats) {
          if (s2 > s1) p2Stats.wins++;
          else if (s1 > s2) p2Stats.losses++;
          p2Stats.points += s2;
        }

        mLogs.forEach(l => {
          const type = l.pointType.toLowerCase();
          
          if (type === 'penalty') {
            // Penalty is recorded for the player who COMMITTED it
            const committerId = l.scoringPlayer === 1 ? match.player1_id : match.player2_id;
            const mainId = getMainParticipantId(committerId);
            if (mainId) {
              const stats = playerStats[mainId];
              if (stats) stats.pen++;
            }
          } else if (type !== 'warning') {
            const scorerId = l.scoringPlayer === 1 ? match.player1_id : match.player2_id;
            const mainId = getMainParticipantId(scorerId);
            if (mainId) {
              const stats = playerStats[mainId];
              if (stats) {
                if (type === 'xtreme') stats.ext++;
                else if (type === 'over') stats.ovr++;
                else if (type === 'burst') stats.bur++;
                else if (type === 'spin') stats.spn++;
              }
            }
          }
        });
      }
    });

    return Object.values(playerStats).sort((a, b) => 
      b.points - a.points || 
      b.wins - a.wins || 
      b.ext - a.ext || 
      b.ovr - a.ovr || 
      b.bur - a.bur || 
      b.spn - a.spn ||
      a.pen - b.pen
    );
  };

  const handlePostToDiscord = async () => {
    if (!tournament) {
      toast.error("No active tournament selected");
      return;
    }
    setShowDiscordConfirm(true);
  };

  const confirmPostToDiscord = async () => {
    setShowDiscordConfirm(false);
    setIsPostingToDiscord(true);
    try {
      const submittedMatches = tournament.matches.filter(m => {
        const a = assignments.find(as => as.matchId === m.id.toString());
        return a?.status === 'submitted';
      });

      const standings = getStandings(matchLogs, tournament.participants, tournament.id.toString(), tournament.matches);
      const tournamentLogs = matchLogs.filter(l => l.tournamentId.toString() === tournament.id.toString());
      const totals = {
        matches: submittedMatches.length,
        xtr: tournamentLogs.filter(l => l.pointType === 'Xtreme').length,
        ovr: tournamentLogs.filter(l => l.pointType === 'Over').length,
        bur: tournamentLogs.filter(l => l.pointType === 'Burst').length,
        spn: tournamentLogs.filter(l => l.pointType === 'Spin').length,
      };

      const overallStandings = playerListData?.data ? Object.entries(playerListData.data)
        .filter(([_, stats]: [string, any]) => {
          const name = (stats.name || stats.title || "").trim().toLowerCase();
          const points = String(stats.pts || stats.clashpoints || "").trim().toLowerCase();
          return name !== "player" && points !== "clash points";
        })
        .sort(([, a]: [string, any], [, b]: [string, any]) => {
          const ptsA = Number(a.pts || a.clashpoints || 0);
          const ptsB = Number(b.pts || b.clashpoints || 0);
          if (ptsB !== ptsA) return ptsB - ptsA;
          const wA = Number(a.w || 0);
          const wB = Number(b.w || 0);
          if (wB !== wA) return wB - wA;
          return 0;
        })
        .slice(0, 50)
        .map(([_, stats]: [string, any]) => ({
          name: stats.name || stats.title || "Unknown",
          points: stats.pts || stats.clashpoints || 0,
          wins: stats.w || 0,
          losses: stats.l || 0
        })) : [];

      const response = await loggedFetch("/api/discord/post-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventName: tournament.name,
          eventUrl: tournament.url,
          clashUrl: window.location.origin,
          standings: discordExportOptions.mode === 'current' ? standings : [],
          totals: (discordExportOptions.mode === 'current' && discordExportOptions.includeTotals) ? totals : null,
          includeTop3: discordExportOptions.includeTop3,
          includeTop10: discordExportOptions.includeTop10,
          overallStandings: discordExportOptions.mode === 'overall' ? overallStandings : [],
          includeChallongeLink: discordExportOptions.includeChallongeLink,
          mode: discordExportOptions.mode
        }),
      }, 'discord');

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.details || errorData.error || "Failed to post to Discord");
      }
      toast.success("Stats posted to Discord!");
    } catch (error: any) {
      console.error("Discord Post Error:", error);
      toast.error(error.message || "Failed to post to Discord");
    } finally {
      setIsPostingToDiscord(false);
    }
  };

  const exportToExcel = () => {
    if (matchLogs.length === 0) return;

    // Tab 1: Match Logs
    const submittedMatches = tournament?.matches.filter(m => {
      const a = assignments.find(as => as.matchId === m.id.toString());
      return a?.status === 'submitted';
    }) || [];

    const matchLogsData = submittedMatches.map(m => {
      const logs = matchLogs.filter(l => l.matchId === m.id.toString());
      const assignment = assignments.find(a => a.matchId === m.id.toString());
      const setsToWin = assignment?.setsToWin || 1;
      
      // Calculate sets won from logs
      let s1 = 0;
      let s2 = 0;
      let p1Points = 0;
      let p2Points = 0;
      let lastP1 = 0;
      let lastP2 = 0;
      
      const sortedLogs = [...logs].sort((a, b) => {
        const t1 = getTimestampSeconds(a.timestamp);
        const t2 = getTimestampSeconds(b.timestamp);
        return t1 - t2;
      });

      for (const log of sortedLogs) {
        const pts = log.pointsAwarded;
        if (log.pointType === 'Penalty') {
          if (log.scoringPlayer === 1) p2Points += pts;
          else p1Points += pts;
        } else if (log.pointType !== 'Warning') {
          if (log.scoringPlayer === 1) p1Points += pts;
          else p2Points += pts;
        }

        if (p1Points >= 5) {
          s1++;
          lastP1 = p1Points;
          lastP2 = p2Points;
          p1Points = 0;
          p2Points = 0;
        } else if (p2Points >= 5) {
          s2++;
          lastP1 = p1Points;
          lastP2 = p2Points;
          p1Points = 0;
          p2Points = 0;
        }
      }

      // If match is complete but no sets won (e.g. 1 set match that ended early or points reported)
      if (s1 === 0 && s2 === 0 && logs.length > 0) {
        lastP1 = logs.reduce((acc, l) => {
          if (l.pointType === 'Penalty') return acc + (l.scoringPlayer === 2 ? l.pointsAwarded : 0);
          return acc + (l.scoringPlayer === 1 ? l.pointsAwarded : 0);
        }, 0);
        lastP2 = logs.reduce((acc, l) => {
          if (l.pointType === 'Penalty') return acc + (l.scoringPlayer === 1 ? l.pointsAwarded : 0);
          return acc + (l.scoringPlayer === 2 ? l.pointsAwarded : 0);
        }, 0);
      }

      let displayS1 = s1;
      let displayS2 = s2;
      if (setsToWin === 1) {
        displayS1 = s1 > s2 ? 5 : lastP1;
        displayS2 = s2 > s1 ? 5 : lastP2;
      }

      const winner = displayS1 > displayS2 ? getPlayerName(m.player1_id) : displayS2 > displayS1 ? getPlayerName(m.player2_id) : 'Draw';
      const ref = assignableUsers.find(u => u.uid === assignment?.assignedToUid);
      const isTemp = allTempRefRequests.some(r => r.uid === assignment?.assignedToUid && r.status === 'approved' && !r.targetUid);
      const isRemote = allTempRefRequests.some(r => r.targetUid === assignment?.assignedToUid && r.status === 'approved');
      const label = isTemp ? ' (Temp)' : isRemote ? ' (Remote)' : '';
      const referee = (ref?.username || assignment?.assignedToUid || 'Unknown') + label;
      const date = assignment?.timestamp instanceof Timestamp ? assignment.timestamp.toDate().toLocaleString() : '';
      
      // Win condition breakdown
      const p1Ext = logs.filter(l => l.scoringPlayer === 1 && l.pointType === 'Xtreme').length;
      const p1Ovr = logs.filter(l => l.scoringPlayer === 1 && l.pointType === 'Over').length;
      const p1Bur = logs.filter(l => l.scoringPlayer === 1 && l.pointType === 'Burst').length;
      const p1Spn = logs.filter(l => l.scoringPlayer === 1 && l.pointType === 'Spin').length;
      
      const p2Ext = logs.filter(l => l.scoringPlayer === 2 && l.pointType === 'Xtreme').length;
      const p2Ovr = logs.filter(l => l.scoringPlayer === 2 && l.pointType === 'Over').length;
      const p2Bur = logs.filter(l => l.scoringPlayer === 2 && l.pointType === 'Burst').length;
      const p2Spn = logs.filter(l => l.scoringPlayer === 2 && l.pointType === 'Spin').length;

      return {
        Date: date,
        Round: m.suggested_play_order || '',
        'Player 1': getPlayerName(m.player1_id),
        'Score 1': displayS1,
        'P1 EXT': p1Ext,
        'P1 OVR': p1Ovr,
        'P1 BUR': p1Bur,
        'P1 SPN': p1Spn,
        'Player 2': getPlayerName(m.player2_id),
        'Score 2': displayS2,
        'P2 EXT': p2Ext,
        'P2 OVR': p2Ovr,
        'P2 BUR': p2Bur,
        'P2 SPN': p2Spn,
        Winner: winner,
        Referee: referee,
        Feedback: assignment?.feedback || ''
      };
    });

    // Tab 2: Player Standings
    const standings = getStandings(matchLogs, tournament.participants, tournament.id.toString(), tournament.matches);
    const standingsData = standings.map(p => ({
        'Blader Name': p.name,
        'Win/Loss': `${p.wins}W - ${p.losses}L`,
        Wins: p.wins,
        Losses: p.losses,
        'EXT (Extreme - 3pts)': p.ext,
        'OVR (Over - 2pts)': p.ovr,
        'BUR (Burst - 2pts)': p.bur,
        'SPN (Spin - 1pt)': p.spn,
        'PEN (Penalty)': p.pen
      }));

    // Tab 3: Event Totals
    const tournamentLogs = matchLogs.filter(l => String(l.tournamentId) === String(tournament?.id));
    const totals = { ext: 0, ovr: 0, bur: 0, spn: 0, pen: 0 };
    tournamentLogs.forEach(l => {
      const type = l.pointType.toLowerCase();
      if (type === 'xtreme') totals.ext++;
      if (type === 'over') totals.ovr++;
      if (type === 'burst') totals.bur++;
      if (type === 'spin') totals.spn++;
      if (type === 'penalty') totals.pen++;
    });

    const totalsData = [
      { 'Stat Category': 'EXT (Extreme Finish - 3pts)', 'Total Occurrences': totals.ext },
      { 'Stat Category': 'OVR (Over Finish - 2pts)', 'Total Occurrences': totals.ovr },
      { 'Stat Category': 'BUR (Burst Finish - 2pts)', 'Total Occurrences': totals.bur },
      { 'Stat Category': 'SPN (Spin Finish - 1pt)', 'Total Occurrences': totals.spn },
      { 'Stat Category': 'PEN (Penalty)', 'Total Occurrences': totals.pen },
      { 'Stat Category': 'Total Matches Played', 'Total Occurrences': submittedMatches.length }
    ];

    // Tab 4: Raw Logs
    const rawLogsData = matchLogs.map(l => ({
      Timestamp: l.timestamp instanceof Timestamp ? l.timestamp.toDate().toLocaleString() : '',
      'Match ID': l.matchId,
      'Player 1': l.player1Name,
      'Player 2': l.player2Name,
      'Scoring Player': l.scoringPlayer,
      'Point Type': l.pointType,
      'Points Awarded': l.pointsAwarded,
      Referee: (assignableUsers.find(u => u.uid === l.refereeId)?.username || l.refereeId) + 
               (allTempRefRequests.some(r => r.uid === l.refereeId && r.status === 'approved' && !r.targetUid) ? ' (Temp)' : 
                allTempRefRequests.some(r => r.targetUid === l.refereeId && r.status === 'approved') ? ' (Remote)' : '')
    }));

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(matchLogsData);
    const ws2 = XLSX.utils.json_to_sheet(standingsData);
    const ws3 = XLSX.utils.json_to_sheet(totalsData);
    const ws4 = XLSX.utils.json_to_sheet(rawLogsData);

    XLSX.utils.book_append_sheet(wb, ws1, "Match Results");
    XLSX.utils.book_append_sheet(wb, ws2, "Player Standings");
    XLSX.utils.book_append_sheet(wb, ws3, "Event Totals");
    XLSX.utils.book_append_sheet(wb, ws4, "Raw Point Logs");

    XLSX.writeFile(wb, `tournament_sync_${new Date().getTime()}.xlsx`);
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <RefreshCw className="text-primary animate-spin w-12 h-12" />
      </div>
    );
  }

  if (user && !userProfile && tempRefRequest) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="bg-card p-8 rounded-3xl border border-border max-w-md w-full shadow-2xl text-center">
          <Clock className="w-16 h-16 text-primary mx-auto mb-6 animate-pulse" />
          <h1 className="text-2xl font-black text-white mb-4">REQUEST PENDING</h1>
          <p className="text-muted-foreground mb-8">
            Hi {tempRefRequest.name}, your request for temporary referee access has been sent to the admins. 
            Please wait for approval.
          </p>
          <div className="p-4 bg-primary/10 rounded-xl border border-primary/20 text-primary text-sm font-bold mb-8">
            Status: {tempRefRequest.status.toUpperCase()}
          </div>
          <button 
            onClick={handleLogout}
            className="text-muted-foreground hover:text-white transition-colors text-sm font-bold flex items-center justify-center gap-2 mx-auto"
          >
            <LogOut size={16} />
            Cancel Request & Logout
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="bg-card p-8 rounded-3xl border border-border max-w-md w-full shadow-2xl">
          <div className="flex justify-center mb-8">
            <Logo className="w-48 h-auto text-white" />
          </div>
          <h1 className="text-3xl font-black text-white text-center mb-2 tracking-tight">CLASH STATS PRO</h1>
          <p className="text-muted-foreground text-center mb-10 text-sm">Tournament Manager</p>
          
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="flex items-center gap-2 mb-6 bg-primary/10 p-3 rounded-xl border border-primary/20">
              <input 
                type="checkbox" 
                id="temp-ref"
                checked={isTempRefLogin}
                onChange={(e) => setIsTempRefLogin(e.target.checked)}
                className="w-4 h-4 rounded border-border text-primary focus:ring-primary bg-background"
              />
              <label htmlFor="temp-ref" className="text-xs font-bold text-primary uppercase tracking-wider cursor-pointer">
                Temporary Referee Access
              </label>
            </div>

            {isTempRefLogin ? (
              <div>
                <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-2 block">Your Name</label>
                <input 
                  type="text" 
                  value={tempRefName}
                  onChange={(e) => setTempRefName(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50"
                  placeholder="Enter your full name"
                  required
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-2 block">Username</label>
                  <input 
                    type="text" 
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50"
                    placeholder="Enter username"
                    required
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-2 block">Password</label>
                  <input 
                    type="password" 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50"
                    placeholder="Enter password"
                    required
                  />
                </div>
              </>
            )}
            {authError && (
              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-2 text-red-500 text-xs">
                <AlertCircle size={14} />
                {authError}
              </div>
            )}
            <button 
              type="submit"
              disabled={isLoggingIn}
              className="bg-primary hover:bg-accent disabled:opacity-50 text-white px-8 py-4 rounded-xl font-bold transition-all w-full flex items-center justify-center gap-3 shadow-lg shadow-primary/20"
            >
              {isLoggingIn ? <RefreshCw className="animate-spin" size={20} /> : <LogIn size={20} />}
              {isTempRefLogin ? "Request Access" : "Sign In"}
            </button>
            
            {!isTempRefLogin && (
              <>
                <div className="relative my-8">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-border"></div>
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-card px-2 text-muted-foreground">Or continue with</span>
                  </div>
                </div>

                <button 
                  type="button"
                  onClick={() => handleDiscordLogin(isTempRefLogin)}
                  disabled={isLoggingIn}
                  className="bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-white px-8 py-4 rounded-xl font-bold transition-all w-full flex items-center justify-center gap-3"
                >
                  <MessageSquare size={20} className="text-white" />
                  {localStorage.getItem('clash_last_login') === 'discord' && !user && !isTempRefLogin ? "Continue with Discord" : "Sign in with Discord"}
                </button>
              </>
            )}
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground font-sans selection:bg-primary/30">
      <Toaster position="top-right" theme="dark" closeButton richColors />
      {/* Sticky Header */}
      <header className={cn(
        "fixed top-0 left-0 right-0 z-50 bg-card/80 backdrop-blur-md border-b border-border px-2 sm:px-4 py-1.5 sm:py-2 md:py-3",
        refTab === 'SCORER' && "py-1 sm:py-1"
      )}>
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-1 sm:gap-2 md:gap-4">
          <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3">
            {viewMode === 'REF' && refTab === 'SCORER' && (
              <button 
                onClick={() => setRefTab('DASHBOARD')}
                className="p-1.5 sm:p-2 bg-background border border-border rounded-lg text-muted-foreground hover:text-white transition-all mr-1 sm:mr-2"
                title="Back to Dashboard"
              >
                <ArrowLeft size={14} className="sm:size-[18px]" />
              </button>
            )}
            <div className="flex items-center gap-2 sm:gap-3">
              <Logo className={cn(
                "w-16 sm:w-20 md:w-28 h-auto text-white",
                refTab === 'SCORER' && "w-14 sm:w-16"
              )} />
              
              <div className="h-6 sm:h-8 w-px bg-border/50 hidden xs:block" />
              
              <div className="flex items-center gap-2 md:gap-3">
                {userProfile?.avatar ? (
                  <img 
                    src={userProfile.avatar} 
                    alt="Avatar" 
                    className="w-7 h-7 sm:w-9 sm:h-9 rounded-full border border-primary/30 shadow-sm"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-primary/20 flex items-center justify-center border border-primary/30">
                    <User className="text-primary" size={14} />
                  </div>
                )}
                <div className="hidden xs:flex flex-col">
                  <div className="flex items-center gap-1.5">
                    <span className={cn(
                      "text-[9px] sm:text-[11px] md:text-xs uppercase tracking-widest text-white font-black truncate max-w-[60px] sm:max-w-[100px] md:max-w-none",
                      refTab === 'SCORER' && "text-[8px] sm:text-[9px]"
                    )}>
                      {userProfile?.username || 'User'}
                    </span>
                    {userProfile?.role && (
                      <span className="px-1 py-0.5 rounded bg-primary/10 text-primary text-[6px] sm:text-[7px] font-black uppercase tracking-widest border border-primary/20">
                        {userProfile.role}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <div className="w-1 h-1 rounded-full bg-green-500 animate-pulse" />
                    <span className="text-[6px] sm:text-[8px] uppercase tracking-widest text-muted-foreground font-bold">
                      {getRefereeLabel(userProfile?.uid || user.uid)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 md:gap-2 bg-background p-0.5 sm:p-1 rounded-lg border border-border">
            {(userProfile?.role === 'admin' || userProfile?.role === 'referee' || userProfile?.permissions?.can_ref_matches) && (
              <button 
                onClick={() => setViewMode('REF')}
                className={cn(
                  "px-1.5 sm:px-2 md:px-4 py-0.5 sm:py-1 md:py-1.5 rounded-md text-[8px] sm:text-[10px] md:text-sm font-medium transition-all flex items-center gap-1 md:gap-2",
                  viewMode === 'REF' ? "bg-primary text-white shadow-sm" : "text-muted-foreground hover:text-white"
                )}
              >
                <User size={12} className="sm:size-[16px]" />
                Ref
              </button>
            )}
            {(userProfile?.role === 'admin' || userProfile?.permissions?.can_assign_matches || userProfile?.permissions?.can_manage_users || userProfile?.permissions?.can_view_logs) && (
              <button 
                onClick={() => setViewMode('OPS')}
                className={cn(
                  "px-1.5 sm:px-2 md:px-4 py-0.5 sm:py-1 md:py-1.5 rounded-md text-[8px] sm:text-[10px] md:text-sm font-medium transition-all flex items-center gap-1 md:gap-2",
                  viewMode === 'OPS' ? "bg-primary text-white shadow-sm" : "text-muted-foreground hover:text-white"
                )}
              >
                <LayoutDashboard size={12} className="sm:size-[16px]" />
                Ops
              </button>
            )}
            <button 
              onClick={() => setIsSettingsOpen(true)}
              className="p-1 sm:p-1.5 md:p-2 bg-background border border-border rounded-md text-muted-foreground hover:text-white transition-all"
              title="Settings"
            >
              <Settings size={12} className="sm:size-[16px]" />
            </button>
          </div>

          <div className="flex items-center gap-2 md:gap-4">
            <div className="hidden sm:flex items-center gap-3 bg-border/50 px-3 py-1.5 rounded-full border border-border/50">
              <div className={cn(
                "w-2.5 h-2.5 rounded-full shadow-[0_0_8px]",
                syncStatus === 'success' ? "bg-primary shadow-primary/50" : 
                syncStatus === 'error' ? "bg-red-500 shadow-red-500/50" : "bg-muted-foreground shadow-muted-foreground/50"
              )} />
              <span className="text-xs font-mono text-muted-foreground flex items-center gap-2">
                {tournament ? (
                  <>
                    <span className="truncate max-w-[120px]">{tournament.name}</span>
                    {tournament.status === 'completed' && (
                      <span className="bg-green-500/20 text-green-400 px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-tighter shrink-0">COMPLETED</span>
                    )}
                  </>
                ) : 'Disconnected'}
              </span>
            </div>
            <button 
              onClick={handleLogout}
              className="p-1.5 md:p-2 text-muted-foreground hover:text-white transition-colors"
              title="Logout"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className={cn(
        "pt-[70px] sm:pt-[84px] md:pt-[100px] pb-6 sm:pb-12 px-2 sm:px-4 max-w-7xl mx-auto",
        refTab === 'SCORER' && "pt-[50px] sm:pt-[55px] pb-2 sm:pb-2"
      )}>
        <AnimatePresence mode="wait">
          {viewMode === 'REF' ? (
            <motion.div 
              key="ref"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className={cn(
                "space-y-4 sm:space-y-6",
                refTab === 'SCORER' && "space-y-2 sm:space-y-4"
              )}
            >
              {/* Ref Mode Tab Switcher */}
              <div className="flex items-center gap-2 md:gap-4 mb-2">
                <button 
                  onClick={() => setRefTab('DASHBOARD')}
                  className={cn(
                    "flex-1 py-3 md:py-4 rounded-2xl font-black text-[10px] md:text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2 md:gap-3 border-2",
                    refTab === 'DASHBOARD' 
                      ? "bg-primary border-primary text-white shadow-lg shadow-primary/40" 
                      : "bg-card border-border text-muted-foreground hover:border-border/80"
                  )}
                >
                  <LayoutDashboard size={18} />
                  Dashboard
                </button>
                <button 
                  onClick={() => setRefTab('SCORER')}
                  disabled={!currentMatch}
                  className={cn(
                    "flex-1 py-3 md:py-4 rounded-2xl font-black text-[10px] md:text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2 md:gap-3 border-2",
                    refTab === 'SCORER' 
                      ? "bg-primary border-primary text-white shadow-lg shadow-primary/40" 
                      : "bg-card border-border text-muted-foreground hover:border-border/80 disabled:opacity-30 disabled:cursor-not-allowed"
                  )}
                >
                  <Target size={18} />
                  Scorer
                </button>
              </div>

              {refTab === 'DASHBOARD' ? (
                <div className="space-y-8">
                  {/* Dashboard Header */}
                  <div className="bg-card p-6 md:p-8 rounded-[32px] md:rounded-[40px] border border-border shadow-2xl relative overflow-hidden mb-8">
                    <div className="absolute top-0 right-0 p-8 opacity-5">
                      <RefreshCw size={120} className={cn(isSyncingRef && "animate-spin")} />
                    </div>
                    <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 px-2">
                      <div>
                        <h2 className="text-3xl md:text-4xl font-black text-white tracking-tighter uppercase">Ref Dashboard</h2>
                        <p className="text-xs md:text-sm text-muted-foreground font-medium">Manage your assignments and track performance.</p>
                      </div>
                      {tournament?.status === 'completed' && (
                        <span className="bg-green-500/20 text-green-400 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border border-green-500/30 w-fit">
                          Tournament Completed
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-8">
                    {/* My Assignments */}
                    <section>
                      <div className="flex items-center justify-between mb-6 px-2">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-primary/20 rounded-lg">
                            <Clock className="text-yellow-400" size={20} />
                          </div>
                          <h3 className="text-xl font-black text-white uppercase tracking-tight">My Assignments</h3>
                          <button 
                            onClick={handleManualSyncRef}
                            disabled={isSyncingRef}
                            className="p-2 bg-card border border-border rounded-xl text-muted-foreground hover:text-primary transition-all disabled:opacity-50"
                            title="Sync Assignments"
                          >
                            <RefreshCw className={cn(isSyncingRef && "animate-spin")} size={16} />
                          </button>
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-widest">
                          {myAssignedMatches.filter(m => {
                            const a = assignments.find(as => as.matchId === m.id.toString() && as.assignedToUid === (userProfile?.uid || user.uid));
                            return a?.status !== 'submitted';
                          }).length} Active
                        </span>
                      </div>
                      <div className="space-y-4">
                        {myAssignedMatches.filter(m => {
                          const assignment = assignments.find(a => a.matchId === m.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
                          return assignment; // Show all assignments
                        }).sort((a, b) => {
                          const asA = assignments.find(as => as.matchId === a.id.toString() && as.assignedToUid === (userProfile?.uid || user.uid));
                          const asB = assignments.find(as => as.matchId === b.id.toString() && as.assignedToUid === (userProfile?.uid || user.uid));
                          // Active ones first
                          if (asA?.status === 'submitted' && asB?.status !== 'submitted') return 1;
                          if (asA?.status !== 'submitted' && asB?.status === 'submitted') return -1;
                          return 0;
                        }).map(m => {
                          const assignment = assignments.find(a => a.matchId === m.id.toString() && a.assignedToUid === (userProfile?.uid || user.uid));
                          const isLogged = assignment?.status === 'logged';
                          const isSubmitted = assignment?.status === 'submitted';
                          return (
                            <div key={m.id} className={cn(
                              "bg-card p-6 rounded-3xl border transition-all group relative overflow-hidden",
                              isLogged ? "border-amber-500/50 shadow-lg shadow-amber-900/10" : 
                              isSubmitted ? "border-border opacity-60" :
                              "border-border shadow-xl hover:border-primary/30"
                            )}>
                              {isLogged && (
                                <div className="absolute top-0 left-0 w-1 h-full bg-amber-500" />
                              )}
                              <div className="flex justify-between items-start mb-6">
                                <div className="flex items-center gap-2">
                                  <span className={cn(
                                    "text-[10px] px-2.5 py-1 rounded-full font-black uppercase tracking-widest flex items-center gap-1.5",
                                    isLogged ? "bg-amber-500/10 text-amber-500" : 
                                    isSubmitted ? "bg-blue-500/10 text-blue-500" :
                                    assignment?.status === 'assigned' ? "bg-blue-500/10 text-blue-400" :
                                    "bg-yellow-400/10 text-yellow-400"
                                  )}>
                                    {isLogged ? (
                                      <>
                                        <div className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                        LOGGED
                                      </>
                                    ) : isSubmitted ? (
                                      <>
                                        <CheckCircle2 size={10} />
                                        SUBMITTED
                                      </>
                                    ) : assignment?.status === 'assigned' ? (
                                      <>
                                        <Clock size={10} />
                                        ASSIGNED
                                      </>
                                    ) : (
                                      <>
                                        <Hand size={10} />
                                        GRABBED
                                      </>
                                    )}
                                  </span>
                                  {!isSubmitted && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        showConfirm(
                                          'Ungrab Match',
                                          'Are you sure you want to ungrab this match?',
                                          () => assignMatch(m.id, ''),
                                          'danger'
                                        );
                                      }}
                                      className="text-[8px] px-2 py-1 bg-red-500/10 text-red-500 rounded-lg font-black uppercase tracking-widest hover:bg-red-500/20 transition-all border border-red-500/20"
                                    >
                                      Ungrab
                                    </button>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-muted-foreground flex items-center gap-2">
                                  <span className={cn(
                                    "text-[8px] px-1.5 py-0.5 rounded font-black uppercase tracking-widest",
                                    m.round > 0 ? "bg-blue-500/10 text-blue-400" : "bg-orange-500/10 text-orange-400"
                                  )}>
                                    {getMatchStageName(m)}
                                  </span>
                                  MATCH #{m.id}
                                </div>
                              </div>
                              <div className="flex items-center justify-between gap-4 mb-8">
                                <div className="flex-1 text-center">
                                  <p className="text-lg font-black text-white uppercase truncate">{getPlayerName(m.player1_id)}</p>
                                  <p className="text-[10px] text-muted-foreground font-bold mt-1">PLAYER 1</p>
                                </div>
                                <div className="flex flex-col items-center">
                                  <div className="text-xs font-black text-muted-foreground italic mb-1">VS</div>
                                  <div className="w-px h-4 bg-border" />
                                </div>
                                <div className="flex-1 text-center">
                                  <p className="text-lg font-black text-white uppercase truncate">{getPlayerName(m.player2_id)}</p>
                                  <p className="text-[10px] text-muted-foreground font-bold mt-1">PLAYER 2</p>
                                </div>
                              </div>
                              {!isSubmitted ? (
                                <button 
                                  onClick={() => handleStartMatch(m)}
                                  className={cn(
                                    "w-full px-6 py-4 rounded-2xl font-black text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-3 border",
                                    isLogged 
                                      ? "bg-amber-600 border-amber-500 text-white hover:bg-amber-500 shadow-lg shadow-amber-900/20" 
                                      : "bg-background border-border text-muted-foreground hover:text-white hover:bg-primary hover:border-primary"
                                  )}
                                >
                                  {isLogged ? <RefreshCw className="animate-spin" size={18} /> : <Sword size={18} />}
                                  {isLogged ? 'Resume Scoring' : 'Start Match'}
                                </button>
                              ) : (
                                <div className="w-full px-6 py-4 rounded-2xl bg-background border border-border text-muted-foreground font-black text-xs uppercase tracking-widest flex items-center justify-center gap-3">
                                  <CheckCircle2 size={18} />
                                  Match Completed
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {myAssignedMatches.length === 0 && (
                          <div className="bg-card/50 border-2 border-dashed border-border rounded-3xl p-12 text-center">
                            <p className="text-muted-foreground font-bold italic">No active assignments.</p>
                            <p className="text-[10px] text-muted-foreground uppercase tracking-widest mt-2">Grab a match from the list below</p>
                          </div>
                        )}
                      </div>
                    </section>

                    {/* Available Matches - Moved here */}
                    {availableMatches.length > 0 && (
                      <section className="bg-card/50 p-6 rounded-[32px] border border-border/50">
                        <div className="flex items-center gap-3 mb-6 px-2">
                          <div className="p-2 bg-primary/20 rounded-lg">
                            <Hand className="text-yellow-400" size={20} />
                          </div>
                          <h3 className="text-xl font-black text-white uppercase tracking-tight">Available to Grab</h3>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {availableMatches.map(m => (
                            <button 
                              key={m.id}
                              onClick={() => {
                                if (tournament?.status === 'completed') {
                                  toast.error('Tournament Completed', { 
                                    description: 'You cannot grab matches from a completed tournament.' 
                                  });
                                  return;
                                }
                                assignMatch(m.id, userProfile?.uid || user.uid);
                              }}
                              className={cn(
                                "bg-card p-5 rounded-2xl border border-border flex items-center justify-between hover:border-primary/50 transition-all group",
                                tournament?.status === 'completed' && "opacity-50 cursor-not-allowed grayscale"
                              )}
                            >
                              <div className="flex items-center gap-4">
                                <div className="w-10 h-10 bg-background rounded-xl flex items-center justify-center border border-border group-hover:bg-primary/10 group-hover:border-primary/50 transition-all">
                                  <Sword size={18} className="text-muted-foreground group-hover:text-yellow-400" />
                                </div>
                                <div className="text-left">
                                  <p className="text-sm font-black text-white uppercase truncate max-w-[150px]">{getPlayerName(m.player1_id)} vs {getPlayerName(m.player2_id)}</p>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest">#{m.id}</p>
                                    <span className={cn(
                                      "text-[8px] px-1.5 py-0.5 rounded font-black uppercase tracking-widest",
                                      m.round > 0 ? "bg-blue-500/10 text-blue-400" : "bg-orange-500/10 text-orange-400"
                                    )}>
                                      {getMatchStageName(m)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="bg-background px-4 py-2 rounded-xl text-[10px] font-black text-muted-foreground group-hover:bg-primary group-hover:text-white transition-all uppercase tracking-widest">
                                Grab
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Recent Matches - Removed as per request */}
                  </div>
                </div>
              ) : (
                /* Scorer Mode View */
                <div className="max-w-5xl mx-auto h-full flex flex-col">
                  {currentMatch ? (
                    <div className="flex-1 flex flex-col gap-2 sm:gap-4 min-h-0 py-2">
                      {/* Compact Header */}
                      <div className="flex items-center justify-between px-2 sm:px-4 shrink-0">
                        <button 
                          onClick={() => setRefTab('DASHBOARD')}
                          className="p-1.5 sm:p-2 bg-card border border-border rounded-lg sm:rounded-xl text-muted-foreground hover:text-white transition-all"
                        >
                          <ArrowRight className="rotate-180" size={16} />
                        </button>
                        <div className="flex items-center gap-2 sm:gap-3">
                          <span className="text-[8px] sm:text-[10px] font-black bg-primary/20 text-primary px-1.5 py-0.5 rounded-full uppercase tracking-widest">MATCH #{currentMatch.id}</span>
                          <span className="text-[8px] sm:text-[10px] font-black text-muted-foreground uppercase tracking-widest">{getMatchStageName(currentMatch)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button 
                            onClick={handleManualSyncRef}
                            disabled={isSyncingRef}
                            title="Refresh Data"
                            className="p-1.5 sm:p-2 bg-card border border-border rounded-lg sm:rounded-xl text-muted-foreground hover:text-primary transition-all disabled:opacity-50"
                          >
                            <RefreshCw className={cn(isSyncingRef && "animate-spin")} size={16} />
                          </button>
                          <button 
                            onClick={() => setIsSwapped(!isSwapped)}
                            title="Swap Sides"
                            className="p-1.5 sm:p-2 bg-card border border-border rounded-lg sm:rounded-xl text-muted-foreground hover:text-primary transition-all"
                          >
                            <ArrowLeftRight size={16} />
                          </button>
                        </div>
                      </div>

                      {/* Main Scorer Container */}
                      <div className="relative flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-3 min-h-0 px-2 sm:px-0">
                        {/* Player 1 Side (Left) */}
                        <div className={cn(
                          "relative bg-card rounded-2xl sm:rounded-[24px] border border-border p-3 sm:p-4 overflow-hidden transition-all duration-500 flex flex-col justify-center min-h-0",
                          (isSwapped ? score2 : score1) >= 5 ? "ring-2 sm:ring-4 ring-primary/50" : ""
                        )}>
                          {/* Background Large Score */}
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.03] select-none">
                            <span className="text-[100px] sm:text-[120px] font-black leading-none">{isSwapped ? score2 : score1}</span>
                          </div>

                          <div className="relative z-10 flex flex-col h-full justify-between gap-2 sm:gap-4">
                            {/* Player Info */}
                            <div className="flex items-center justify-between gap-2 sm:gap-3">
                              <div className="bg-background/80 backdrop-blur-sm px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border border-border flex items-center gap-2 sm:gap-3 overflow-hidden">
                                  <span className="text-[11px] sm:text-[13px] font-black text-white uppercase tracking-tight truncate max-w-[80px] sm:max-w-[120px]">
                                  {getPlayerName(isSwapped ? currentMatch.player2_id : currentMatch.player1_id)}
                                </span>
                              </div>
                              
                              {/* Warning Indicator */}
                              <div className="flex items-center gap-1.5 sm:gap-2">
                                <div className="flex gap-1 sm:gap-1">
                                  {[...Array(3)].map((_, i) => (
                                    <div key={i} className={cn(
                                      "w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full border border-amber-500/30",
                                      i < (isSwapped ? warning2 : warning1) ? "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]" : "bg-transparent"
                                    )} />
                                  ))}
                                </div>
                                <span className="text-[7px] sm:text-[8px] font-black text-amber-500 uppercase tracking-widest">WRN</span>
                              </div>
                            </div>

                            {/* Score and Main Actions */}
                            <div className="flex items-center justify-between gap-4 sm:gap-6">
                              <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-[1.5]">
                                <ScoreButton label="EXT" pts={3} variant="blue" onClick={() => recordPoint(isSwapped ? 2 : 1, 'Xtreme', 3)} />
                                <ScoreButton label="OVR" pts={2} variant="blue" onClick={() => recordPoint(isSwapped ? 2 : 1, 'Over', 2)} />
                                <ScoreButton label="BUR" pts={2} variant="blue" onClick={() => recordPoint(isSwapped ? 2 : 1, 'Burst', 2)} />
                                <ScoreButton label="SPN" pts={1} variant="blue" onClick={() => recordPoint(isSwapped ? 2 : 1, 'Spin', 1)} />
                                <ScoreButton 
                                  label="WRN" 
                                  pts={0} 
                                  variant="blue" 
                                  onClick={() => recordPoint(isSwapped ? 2 : 1, 'Warning', 0)} 
                                  className="bg-amber-500/10 border-amber-500/30 text-amber-500 hover:bg-amber-500/20"
                                />
                                <ScoreButton 
                                  label="PEN" 
                                  pts={1} 
                                  variant="blue" 
                                  onClick={() => recordPoint(isSwapped ? 2 : 1, 'Penalty', 1)} 
                                  className="bg-orange-500/10 border-orange-500/30 text-orange-500 hover:bg-orange-500/20"
                                />
                              </div>
                              <div className="flex-1 flex flex-col items-center justify-center">
                                <span className={cn(
                                  "text-6xl sm:text-7xl md:text-8xl font-black tabular-nums transition-all duration-500",
                                  (isSwapped ? score2 : score1) >= pointCap ? "text-primary scale-110 drop-shadow-[0_0_20px_rgba(168,85,247,0.4)]" : "text-white"
                                )}>
                                  {isSwapped ? score2 : score1}
                                </span>
                              </div>
                            </div>

                            {/* Bottom Info: SET Control & Sets Won */}
                            <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-border/50">
                              {/* SET Control - Left Side */}
                              {userProfile?.role === 'admin' ? (
                                <div className="flex items-center gap-2 bg-background/60 px-2 py-1 rounded-xl border border-border shadow-sm">
                                  <span className="text-[9px] font-black text-muted-foreground uppercase tracking-widest mr-1">Sets</span>
                                  <button 
                                    onClick={() => handleSetCurrentSet(Math.max(1, currentSet - 1))}
                                    className="w-7 h-7 bg-background border border-border rounded-lg flex items-center justify-center text-sm text-muted-foreground hover:text-white hover:border-primary/50 transition-colors"
                                  >
                                    -
                                  </button>
                                  <span className="text-sm font-black text-white w-4 text-center">{currentSet}</span>
                                  <button 
                                    onClick={() => handleSetCurrentSet(currentSet + 1)}
                                    className="w-7 h-7 bg-background border border-border rounded-lg flex items-center justify-center text-sm text-muted-foreground hover:text-white hover:border-primary/50 transition-colors"
                                  >
                                    +
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 bg-background/60 px-3 py-1 rounded-xl border border-border shadow-sm">
                                  <span className="text-[9px] font-black text-muted-foreground uppercase tracking-widest mr-1">Sets</span>
                                  <span className="text-sm font-black text-white">{currentSet}</span>
                                </div>
                              )}

                              {/* Sets Won - Right Side */}
                              <div className="flex items-center gap-2 flex-row-reverse">
                                <div className="flex gap-1">
                                  {maxSets > 0 && [...Array(maxSets)].map((_, i) => (
                                    <motion.div
                                      key={i}
                                      initial={false}
                                      animate={{ 
                                        scale: i < (isSwapped ? setsWon2 : setsWon1) ? [1, 1.2, 1] : 1,
                                        opacity: i < (isSwapped ? setsWon2 : setsWon1) ? 1 : 0.2
                                      }}
                                      transition={{ duration: 0.3 }}
                                    >
                                      <Heart 
                                        size={14} 
                                        className={cn(
                                          "transition-all duration-300",
                                          i < (isSwapped ? setsWon2 : setsWon1) 
                                            ? "fill-primary text-primary" 
                                            : "text-muted-foreground fill-transparent"
                                        )} 
                                      />
                                    </motion.div>
                                  ))}
                                </div>
                                <span className="text-[9px] font-black text-muted-foreground uppercase tracking-widest">Sets Won</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Player 2 Side (Right) */}
                        <div className={cn(
                          "relative bg-card rounded-2xl sm:rounded-[24px] border border-border p-3 sm:p-4 overflow-hidden transition-all duration-500 flex flex-col justify-center min-h-0",
                          (isSwapped ? score1 : score2) >= pointCap ? "ring-2 sm:ring-4 ring-red-500/50" : ""
                        )}>
                          {/* Background Large Score */}
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.03] select-none">
                            <span className="text-[100px] sm:text-[120px] font-black leading-none">{isSwapped ? score1 : score2}</span>
                          </div>

                          <div className="relative z-10 flex flex-col h-full justify-between gap-2 sm:gap-4">
                            {/* Player Info */}
                            <div className="flex items-center justify-between gap-2 sm:gap-3 flex-row-reverse">
                              <div className="bg-background/80 backdrop-blur-sm px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border border-border flex items-center gap-2 sm:gap-3 overflow-hidden">
                                <span className="text-[11px] sm:text-[13px] font-black text-white uppercase tracking-tight truncate max-w-[80px] sm:max-w-[120px]">
                                  {getPlayerName(isSwapped ? currentMatch.player1_id : currentMatch.player2_id)}
                                </span>
                              </div>

                              {/* Warning Indicator */}
                              <div className="flex items-center gap-1.5 sm:gap-2 flex-row-reverse">
                                <div className="flex gap-1 sm:gap-1">
                                  {[...Array(3)].map((_, i) => (
                                    <div key={i} className={cn(
                                      "w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full border border-amber-500/30",
                                      i < (isSwapped ? warning1 : warning2) ? "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]" : "bg-transparent"
                                    )} />
                                  ))}
                                </div>
                                <span className="text-[7px] sm:text-[8px] font-black text-amber-500 uppercase tracking-widest">WRN</span>
                              </div>
                            </div>

                            {/* Score and Main Actions */}
                            <div className="flex items-center justify-between gap-4 sm:gap-6 flex-row-reverse">
                              <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-[1.5]">
                                <ScoreButton label="EXT" pts={3} variant="red" onClick={() => recordPoint(isSwapped ? 1 : 2, 'Xtreme', 3)} />
                                <ScoreButton label="OVR" pts={2} variant="red" onClick={() => recordPoint(isSwapped ? 1 : 2, 'Over', 2)} />
                                <ScoreButton label="BUR" pts={2} variant="red" onClick={() => recordPoint(isSwapped ? 1 : 2, 'Burst', 2)} />
                                <ScoreButton label="SPN" pts={1} variant="red" onClick={() => recordPoint(isSwapped ? 1 : 2, 'Spin', 1)} />
                                <ScoreButton 
                                  label="WRN" 
                                  pts={0} 
                                  variant="red" 
                                  onClick={() => recordPoint(isSwapped ? 1 : 2, 'Warning', 0)} 
                                  className="bg-amber-500/10 border-amber-500/30 text-amber-500 hover:bg-amber-500/20"
                                />
                                <ScoreButton 
                                  label="PEN" 
                                  pts={1} 
                                  variant="red" 
                                  onClick={() => recordPoint(isSwapped ? 1 : 2, 'Penalty', 1)} 
                                  className="bg-orange-500/10 border-orange-500/30 text-orange-500 hover:bg-orange-500/20"
                                />
                              </div>
                              <div className="flex-1 flex flex-col items-center justify-center">
                                <span className={cn(
                                  "text-6xl sm:text-7xl md:text-8xl font-black tabular-nums transition-all duration-500",
                                  (isSwapped ? score1 : score2) >= pointCap ? "text-red-500 scale-110 drop-shadow-[0_0_20px_rgba(239,68,68,0.4)]" : "text-white"
                                )}>
                                  {isSwapped ? score1 : score2}
                                </span>
                              </div>
                            </div>

                            {/* Bottom Info: Sets Won & Cap Control */}
                            <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-border/50">
                              {/* Sets Won - Left Side */}
                              <div className="flex items-center gap-2">
                                <div className="flex gap-1">
                                  {maxSets > 0 && [...Array(maxSets)].map((_, i) => (
                                    <motion.div
                                      key={i}
                                      initial={false}
                                      animate={{ 
                                        scale: i < (isSwapped ? setsWon1 : setsWon2) ? [1, 1.2, 1] : 1,
                                        opacity: i < (isSwapped ? setsWon1 : setsWon2) ? 1 : 0.2
                                      }}
                                      transition={{ duration: 0.3 }}
                                    >
                                      <Heart 
                                        size={14} 
                                        className={cn(
                                          "transition-all duration-300",
                                          i < (isSwapped ? setsWon1 : setsWon2) 
                                            ? "fill-red-500 text-red-500" 
                                            : "text-muted-foreground fill-transparent"
                                        )} 
                                      />
                                    </motion.div>
                                  ))}
                                </div>
                                <span className="text-[9px] font-black text-muted-foreground uppercase tracking-widest">Sets Won</span>
                              </div>

                              {/* Cap Control - Right Side */}
                              {userProfile?.role === 'admin' ? (
                                <div className="flex items-center gap-2 bg-background/60 px-2 py-1 rounded-xl border border-border shadow-sm">
                                  <span className="text-[9px] font-black text-muted-foreground uppercase tracking-widest mr-1">Cap</span>
                                  <button 
                                    onClick={() => handleSetPointCap(Math.max(1, pointCap - 1))}
                                    className="w-7 h-7 bg-background border border-border rounded-lg flex items-center justify-center text-sm text-muted-foreground hover:text-white hover:border-red-500/50 transition-colors"
                                  >
                                    -
                                  </button>
                                  <span className="text-sm font-black text-white w-4 text-center">{pointCap}</span>
                                  <button 
                                    onClick={() => handleSetPointCap(pointCap + 1)}
                                    className="w-7 h-7 bg-background border border-border rounded-lg flex items-center justify-center text-sm text-muted-foreground hover:text-white hover:border-red-500/50 transition-colors"
                                  >
                                    +
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 bg-background/60 px-3 py-1 rounded-xl border border-border shadow-sm">
                                  <span className="text-[9px] font-black text-muted-foreground uppercase tracking-widest mr-1">Cap</span>
                                  <span className="text-sm font-black text-white">{pointCap}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Undo Button (Floating in the middle) */}
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20">
                          <button 
                            onClick={handleUndo}
                            disabled={historyIndex <= 0}
                            className="bg-card border border-border px-4 py-2 rounded-xl text-muted-foreground hover:text-white disabled:opacity-30 transition-all flex items-center gap-2 shadow-xl backdrop-blur-sm"
                          >
                            <ArrowLeft size={14} />
                            <span className="text-[10px] font-black uppercase tracking-widest">Undo</span>
                          </button>
                        </div>
                      </div>

                      {/* Match Feedback */}
                      <div className="px-2 sm:px-0 mt-6 pt-6 border-t border-border/50">
                        <div className="flex items-center gap-2 mb-3">
                          <MessageSquare size={14} className="text-primary" />
                          <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest block">Match Feedback & Notes</label>
                        </div>
                        <textarea
                          value={matchFeedback}
                          onChange={(e) => setMatchFeedback(e.target.value)}
                          placeholder="Add any feedback, penalties, or special notes about this match..."
                          className="w-full bg-card/50 border border-border rounded-2xl p-4 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 min-h-[100px] resize-none transition-all shadow-inner"
                        />
                      </div>

                      {/* Finish Match Button */}
                      {(setsWon1 >= currentSet || setsWon2 >= currentSet) && (
                        <motion.div 
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="flex justify-center pt-4"
                        >
                          <button 
                            onClick={handleFinishMatch}
                            disabled={isFinishing}
                            className="bg-primary hover:bg-primary/80 text-white px-12 py-5 rounded-[24px] font-black text-sm uppercase tracking-[0.2em] transition-all shadow-2xl shadow-primary/40 flex items-center gap-4 group"
                          >
                            {isFinishing ? <RefreshCw className="animate-spin" size={20} /> : <CheckCircle2 size={20} className="group-hover:scale-110 transition-transform" />}
                            {isFinishing ? 'SUBMITTING...' : 'FINISH MATCH'}
                          </button>
                        </motion.div>
                      )}
                    </div>
                  ) : (
                    <div className="bg-card p-12 rounded-[40px] border border-border text-center">
                      <p className="text-muted-foreground font-bold italic">No active match to score.</p>
                      <button 
                        onClick={() => setRefTab('DASHBOARD')}
                        className="mt-6 bg-primary text-white px-8 py-3 rounded-2xl font-black text-xs uppercase tracking-widest"
                      >
                        Back to Dashboard
                      </button>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div 
              key="ops"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8"
            >
              {/* Ops Header */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-card p-6 rounded-3xl border border-border shadow-xl">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/20 rounded-lg">
                        <LayoutDashboard className="text-yellow-400" size={20} />
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-white">Tournament Control</h3>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Manage your Challonge sync</p>
                      </div>
                    </div>
                    {tournament && (
                      <span className={cn(
                        "text-[10px] px-2 py-0.5 rounded-full font-black uppercase tracking-widest",
                        tournament.status === 'completed' ? "bg-green-500/10 text-green-400" : "bg-blue-500/10 text-blue-400"
                      )}>
                        {tournament.status || 'active'}
                      </span>
                    )}
                  </div>
                  
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest ml-1">Tournament ID or URL</label>
                        <div className="flex gap-2">
                          <input 
                            type="text"
                            value={tournamentId}
                            onChange={(e) => setTournamentId(e.target.value)}
                            placeholder="Enter ID or paste URL"
                            className="flex-1 bg-background border border-border rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                          />
                          <button 
                            onClick={handleSync}
                            disabled={isSyncing}
                            className="bg-primary hover:bg-primary/80 disabled:opacity-50 text-white px-5 rounded-xl font-bold text-sm transition-all flex items-center justify-center min-w-[56px]"
                          >
                            {isSyncing ? <RefreshCw className="animate-spin" size={18} /> : <RefreshCw size={18} />}
                          </button>
                        </div>
                      </div>
                    </div>

                    {isSyncing && (
                      <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black text-primary uppercase tracking-widest">Syncing Tournament</span>
                          <RefreshCw className="animate-spin text-primary" size={12} />
                        </div>
                        <div className="space-y-2">
                          <div className="h-1.5 w-full bg-primary/10 rounded-full overflow-hidden">
                            <motion.div 
                              className="h-full bg-primary"
                              initial={{ width: "0%" }}
                              animate={{ 
                                width: syncProgress.includes('complete') ? "100%" : 
                                       syncProgress.includes('Saving') ? "80%" :
                                       syncProgress.includes('Processing') ? "60%" :
                                       syncProgress.includes('Fetching') ? "40%" : "20%" 
                              }}
                            />
                          </div>
                          <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider animate-pulse">
                            {syncProgress}
                          </p>
                        </div>
                      </div>
                    )}

                    {allTournaments.length > 0 && (
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest ml-1">Recently Synced</label>
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <select 
                              value={tournament?.id || ''}
                              onChange={(e) => {
                                const selected = allTournaments.find(t => t.id.toString() === e.target.value);
                                if (selected) {
                                  setTournament(selected);
                                  // Extract ID and Community from URL
                                  try {
                                    const url = new URL(selected.url.startsWith('http') ? selected.url : `https://${selected.url}`);
                                    const parts = url.pathname.replace(/^\/|\/$/g, '').split('/');
                                    const hostnameParts = url.hostname.split('.');
                                    const subdomain = hostnameParts.length > 2 ? hostnameParts[0] : null;
                                    
                                    if (subdomain && subdomain !== 'www' && subdomain !== 'challonge') {
                                      setCommunityId(subdomain);
                                      setTournamentId(parts[0]);
                                    } else if (parts.length > 1) {
                                      setCommunityId(parts[0]);
                                      setTournamentId(parts[1]);
                                    } else {
                                      setCommunityId('');
                                      setTournamentId(parts[0]);
                                    }
                                  } catch (err) {
                                    setTournamentId(selected.url.split('/').pop() || selected.id.toString());
                                  }
                                }
                              }}
                              className="w-full bg-background border border-border rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 appearance-none text-white pr-10"
                            >
                              <option value="" disabled>Select a tournament...</option>
                              {allTournaments.map(t => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                            <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground">
                              <Layout size={14} />
                            </div>
                          </div>
                          {tournament && (
                            <button 
                              onClick={() => handleDeleteTournament(tournament.id)}
                              className="bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/30 p-3 rounded-xl transition-all"
                              title="Delete from list"
                            >
                              <Trash2 size={18} />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Complete Tournament button removed per user request */}

                    {tournament && tournament.status === 'completed' && (
                      <button 
                        onClick={() => handleActivateTournament(tournament)}
                        className="w-full bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 border border-blue-500/30 px-6 py-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2"
                      >
                        <RefreshCw size={16} />
                        RE-ACTIVATE TOURNAMENT
                      </button>
                    )}
                  </div>

                  {syncStatus === 'error' && authError && (
                    <p className="mt-2 text-[10px] text-red-500 font-bold flex items-center gap-1">
                      <AlertCircle size={10} />
                      {authError}
                    </p>
                  )}
                </div>

                <div className="bg-card p-6 rounded-3xl border border-border shadow-xl flex flex-col justify-between">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 bg-primary/20 rounded-lg">
                      <UserPlus className="text-yellow-400" size={20} />
                    </div>
                    <h3 className="text-lg font-bold text-white">Active Referees</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {assignableUsers.filter(u => u.role === 'referee' || u.role === 'temp_ref' || u.permissions?.can_ref_matches).map(u => (
                      <div key={u.uid} className="bg-background border border-border px-3 py-1.5 rounded-lg text-xs font-bold text-muted-foreground flex items-center gap-2">
                        {u.username}
                        {getRefereeLabel(u.uid)}
                        {(userProfile?.role === 'admin' || userProfile?.permissions?.can_manage_users) && (
                          <div className="flex items-center gap-1 ml-1">
                            <button 
                              onClick={() => {
                                setEditingUser(u);
                                setIsUserModalOpen(true);
                              }}
                              className="text-primary hover:text-primary/80 transition-colors p-1"
                              title="Edit User"
                            >
                              <Edit size={12} />
                            </button>
                            <button 
                              onClick={() => {
                                setUserToDelete(u);
                                setIsDeleteModalOpen(true);
                              }}
                              className="text-red-500 hover:text-red-400 transition-colors p-1"
                              title="Delete User"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-card p-6 rounded-3xl border border-border shadow-xl flex flex-col justify-between">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/20 rounded-lg">
                        <Zap className="text-yellow-400" size={20} />
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-white">API Requests</h3>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-bold">Challonge Counter</p>
                      </div>
                    </div>
                    <div className="text-2xl font-black text-primary tabular-nums">
                      {challongeApiCount.toLocaleString()}
                    </div>
                  </div>
                  <div className="flex flex-col gap-3">
                    <button 
                      onClick={exportToExcel}
                      className="w-full bg-white/5 hover:bg-white/10 text-white border border-white/10 px-6 py-3 rounded-xl font-black text-xs transition-all flex items-center justify-center gap-2"
                    >
                      <Download size={16} />
                      Export to Sheet
                    </button>
                    <button 
                      onClick={syncToClash}
                      disabled={isSyncingToWp || !tournament}
                      className="w-full bg-green-500/10 hover:bg-green-500/20 text-green-500 border border-green-500/20 px-6 py-3 rounded-xl font-black text-xs transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {isSyncingToWp ? <RefreshCw className="animate-spin" size={16} /> : <Send size={16} />}
                      Sync to Clash Stats
                    </button>
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <button 
                          onClick={handlePostToDiscord}
                          disabled={isPostingToDiscord}
                          className="flex-1 bg-[#5865F2] hover:bg-[#4752C4] text-white px-6 py-3 rounded-xl font-black text-xs transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#5865F2]/20 disabled:opacity-50"
                        >
                          {isPostingToDiscord ? <RefreshCw className="animate-spin" size={16} /> : <MessageSquare size={16} />}
                          Post to Discord
                        </button>
                        <button
                          onClick={() => setShowDiscordOptions(!showDiscordOptions)}
                          className={cn(
                            "px-3 rounded-xl border transition-all",
                            showDiscordOptions 
                              ? "bg-primary/20 border-primary text-primary" 
                              : "bg-white/5 border-white/10 text-muted-foreground hover:text-white"
                          )}
                          title="Discord Export Options"
                        >
                          <Settings size={16} />
                        </button>
                      </div>
                      
                      {showDiscordOptions && (
                        <motion.div 
                          initial={{ opacity: 0, y: -10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="flex flex-col gap-4 p-4 bg-white/5 rounded-2xl border border-white/5"
                        >
                          <div className="flex items-center justify-center gap-4 border-b border-white/5 pb-3">
                            <label className="flex items-center gap-2 cursor-pointer group">
                              <input 
                                type="radio" 
                                name="discordMode"
                                checked={discordExportOptions.mode === 'current'}
                                onChange={() => setDiscordExportOptions(prev => ({ ...prev, mode: 'current' }))}
                                className="w-4 h-4 rounded-full border-white/20 bg-transparent text-primary focus:ring-primary/50"
                              />
                              <span className={cn(
                                "text-[10px] font-bold transition-colors uppercase tracking-widest",
                                discordExportOptions.mode === 'current' ? "text-primary" : "text-muted-foreground group-hover:text-white"
                              )}>Current Tournament</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer group">
                              <input 
                                type="radio" 
                                name="discordMode"
                                checked={discordExportOptions.mode === 'overall'}
                                onChange={() => setDiscordExportOptions(prev => ({ ...prev, mode: 'overall' }))}
                                className="w-4 h-4 rounded-full border-white/20 bg-transparent text-primary focus:ring-primary/50"
                              />
                              <span className={cn(
                                "text-[10px] font-bold transition-colors uppercase tracking-widest",
                                discordExportOptions.mode === 'overall' ? "text-primary" : "text-muted-foreground group-hover:text-white"
                              )}>Overall</span>
                            </label>
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-4">
                            <label className="flex items-center gap-2 cursor-pointer group">
                              <input 
                                type="checkbox" 
                                checked={discordExportOptions.includeTop3}
                                onChange={(e) => setDiscordExportOptions(prev => ({ ...prev, includeTop3: e.target.checked, includeTop10: e.target.checked ? false : prev.includeTop10 }))}
                                className="w-4 h-4 rounded border-white/20 bg-transparent text-primary focus:ring-primary/50"
                              />
                              <span className="text-[10px] font-bold text-muted-foreground group-hover:text-white transition-colors uppercase tracking-widest">Top 3</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer group">
                              <input 
                                type="checkbox" 
                                checked={discordExportOptions.includeTop10}
                                onChange={(e) => setDiscordExportOptions(prev => ({ ...prev, includeTop10: e.target.checked, includeTop3: e.target.checked ? false : prev.includeTop3 }))}
                                className="w-4 h-4 rounded border-white/20 bg-transparent text-primary focus:ring-primary/50"
                              />
                              <span className="text-[10px] font-bold text-muted-foreground group-hover:text-white transition-colors uppercase tracking-widest">Top 10</span>
                            </label>
                            {discordExportOptions.mode === 'current' && (
                              <>
                                <label className="flex items-center gap-2 cursor-pointer group">
                                  <input 
                                    type="checkbox" 
                                    checked={discordExportOptions.includeTotals}
                                    onChange={(e) => setDiscordExportOptions(prev => ({ ...prev, includeTotals: e.target.checked }))}
                                    className="w-4 h-4 rounded border-white/20 bg-transparent text-primary focus:ring-primary/50"
                                  />
                                  <span className="text-[10px] font-bold text-muted-foreground group-hover:text-white transition-colors uppercase tracking-widest">Totals</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer group">
                                  <input 
                                    type="checkbox" 
                                    checked={discordExportOptions.includeChallongeLink}
                                    onChange={(e) => setDiscordExportOptions(prev => ({ ...prev, includeChallongeLink: e.target.checked }))}
                                    className="w-4 h-4 rounded border-white/20 bg-transparent text-primary focus:ring-primary/50"
                                  />
                                  <span className="text-[10px] font-bold text-muted-foreground group-hover:text-white transition-colors uppercase tracking-widest">Challonge Link</span>
                                </label>
                              </>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Ops Tabs */}
              <div className="flex flex-wrap items-center gap-2 mb-6 bg-card/50 p-1.5 rounded-2xl border border-border/50">
                {(userProfile?.role === 'admin' || userProfile?.permissions?.can_assign_matches) && (
                  <button 
                    onClick={() => setOpsTab('TOURNAMENTS')}
                    className={cn(
                      "flex-1 min-w-[120px] py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                      opsTab === 'TOURNAMENTS' 
                        ? "bg-primary text-white shadow-lg shadow-primary/20" 
                        : "text-muted-foreground hover:text-white hover:bg-white/5"
                    )}
                  >
                    <Trophy size={14} />
                    Tournaments
                  </button>
                )}
                {(userProfile?.role === 'admin' || userProfile?.permissions?.can_assign_matches) && (
                  <button 
                    onClick={() => setOpsTab('ASSIGNMENTS')}
                    className={cn(
                      "flex-1 min-w-[120px] py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                      opsTab === 'ASSIGNMENTS' 
                        ? "bg-primary text-white shadow-lg shadow-primary/20" 
                        : "text-muted-foreground hover:text-white hover:bg-white/5"
                    )}
                  >
                    <Sword size={14} />
                    Assignments
                  </button>
                )}
                {(userProfile?.role === 'admin' || userProfile?.permissions?.can_view_logs) && (
                  <button 
                    onClick={() => setOpsTab('LOGGED')}
                    className={cn(
                      "flex-1 min-w-[120px] py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                      opsTab === 'LOGGED' 
                        ? "bg-primary text-white shadow-lg shadow-primary/20" 
                        : "text-muted-foreground hover:text-white hover:bg-white/5"
                    )}
                  >
                    <History size={14} />
                    Logs
                  </button>
                )}
                {(userProfile?.role === 'admin' || userProfile?.permissions?.can_view_logs) && (
                  <button 
                    onClick={() => setOpsTab('STANDINGS')}
                    className={cn(
                      "flex-1 min-w-[120px] py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                      opsTab === 'STANDINGS' 
                        ? "bg-primary text-white shadow-lg shadow-primary/20" 
                        : "text-muted-foreground hover:text-white hover:bg-white/5"
                    )}
                  >
                    <BarChart3 size={14} />
                    Standings
                  </button>
                )}
                {(userProfile?.role === 'admin' || userProfile?.permissions?.can_manage_users) && (
                  <button 
                    onClick={() => setOpsTab('USERS')}
                    className={cn(
                      "flex-1 min-w-[120px] py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center justify-center gap-2 relative",
                      opsTab === 'USERS' 
                        ? "bg-primary text-white shadow-lg shadow-primary/20" 
                        : "text-muted-foreground hover:text-white hover:bg-white/5"
                    )}
                  >
                    <Users size={14} />
                    Users
                    {allTempRefRequests.filter(r => r.status === 'pending').length > 0 && (
                      <span className="absolute -top-1 -right-1 w-4 h-4 bg-yellow-500 text-black text-[8px] font-black rounded-full flex items-center justify-center border-2 border-background">
                        {allTempRefRequests.filter(r => r.status === 'pending').length}
                      </span>
                    )}
                  </button>
                )}
                {userProfile?.role === 'admin' && (
                  <button 
                    onClick={() => setOpsTab('LEGACY_SCAN')}
                    className={cn(
                      "flex-1 min-w-[120px] py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center justify-center gap-2",
                      opsTab === 'LEGACY_SCAN' 
                        ? "bg-primary text-white shadow-lg shadow-primary/20" 
                        : "text-muted-foreground hover:text-white hover:bg-white/5"
                    )}
                  >
                    <History size={14} />
                    Scan
                  </button>
                )}
              </div>

              {opsTab === 'TOURNAMENTS' && (
                <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  {/* Create Tournament Toggle */}
                  <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden">
                    <button 
                      onClick={() => setShowCreateTournament(!showCreateTournament)}
                      className="w-full p-6 flex items-center justify-between hover:bg-white/5 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary/20 rounded-lg">
                          <Trophy className="text-primary" size={20} />
                        </div>
                        <h3 className="text-lg font-black text-white uppercase tracking-tight">Create New Tournament</h3>
                      </div>
                      <div className={cn("transition-transform duration-300", showCreateTournament ? "rotate-180" : "")}>
                        <ChevronRight size={20} className="text-muted-foreground rotate-90" />
                      </div>
                    </button>

                    {showCreateTournament && (
                      <motion.div 
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        className="p-6 pt-0 border-t border-border/50"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 mt-6">
                          <div className="space-y-2">
                            <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Tournament Name</label>
                            <input 
                              type="text"
                              value={newTournamentName}
                              onChange={(e) => setNewTournamentName(e.target.value)}
                              placeholder="e.g. Summer Slam 2026"
                              className="w-full bg-background border border-border rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Final Stage Type</label>
                            <select 
                              value={newTournamentType}
                              onChange={(e) => setNewTournamentType(e.target.value)}
                              className="w-full bg-background border border-border rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all appearance-none"
                            >
                              <option value="single elimination">Single Elimination</option>
                              <option value="double elimination">Double Elimination</option>
                              <option value="round robin">Round Robin</option>
                              <option value="swiss">Swiss</option>
                            </select>
                          </div>
                        </div>

                    <div className="mb-6 p-4 bg-background/50 border border-border rounded-2xl">
                      <label className="flex items-center gap-3 cursor-pointer group">
                        <div className={cn(
                          "w-10 h-6 rounded-full transition-all relative",
                          isTwoStage ? "bg-primary" : "bg-white/10"
                        )}>
                          <div className={cn(
                            "absolute top-1 w-4 h-4 rounded-full bg-white transition-all",
                            isTwoStage ? "left-5" : "left-1"
                          )} />
                        </div>
                        <input 
                          type="checkbox" 
                          className="hidden" 
                          checked={isTwoStage}
                          onChange={(e) => setIsTwoStage(e.target.checked)}
                        />
                        <span className="text-xs font-black text-white uppercase tracking-widest group-hover:text-primary transition-colors">Enable Two-Stage Tournament (Group Stage)</span>
                      </label>

                      {isTwoStage && (
                        <motion.div 
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          className="mt-4 pt-4 border-t border-border grid grid-cols-1 md:grid-cols-3 gap-4"
                        >
                          <div className="space-y-2">
                            <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Group Stage Type</label>
                            <select 
                              value={groupStageType}
                              onChange={(e) => setGroupStageType(e.target.value)}
                              className="w-full bg-background border border-border rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all appearance-none"
                            >
                              <option value="round robin">Round Robin</option>
                              <option value="single elimination">Single Elimination</option>
                              <option value="double elimination">Double Elimination</option>
                              <option value="swiss">Swiss</option>
                            </select>
                          </div>
                          <div className="space-y-2">
                            <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Group Size</label>
                            <input 
                              type="number"
                              min="2"
                              value={groupStageGroupSize}
                              onChange={(e) => setGroupStageGroupSize(parseInt(e.target.value))}
                              className="w-full bg-background border border-border rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Advance Count (per group)</label>
                            <input 
                              type="number"
                              min="1"
                              value={groupStageAdvanceCount}
                              onChange={(e) => setGroupStageAdvanceCount(parseInt(e.target.value))}
                              className="w-full bg-background border border-border rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                            />
                          </div>
                        </motion.div>
                      )}
                    </div>

                        <button
                          onClick={handleCreateTournament}
                          disabled={isCreatingTournament || !newTournamentName.trim()}
                          className="w-full bg-primary text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-3 shadow-lg shadow-primary/40 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
                        >
                          {isCreatingTournament ? <RefreshCw className="animate-spin" size={18} /> : <Plus size={18} />}
                          {isCreatingTournament ? 'Creating...' : 'Create Tournament on Challonge'}
                        </button>
                      </motion.div>
                    )}
                  </div>

                  {/* Current Tournament Management */}
                  {tournament && (
                    <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden p-6">
                      <div className="flex items-center justify-between mb-8">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-green-500/20 rounded-lg">
                            <Settings className="text-green-500" size={24} />
                          </div>
                          <div>
                            <h3 className="text-xl font-black text-white uppercase tracking-tight">Manage: {tournament.name}</h3>
                            <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest">Status: {tournament.status}</p>
                          </div>
                        </div>
                        {tournament.status === 'pending' && (
                          <button
                            onClick={handleStartTournament}
                            disabled={isStartingTournament || tournament.participants.length < 2}
                            className="px-8 py-3 bg-green-500 text-white rounded-full font-black text-xs uppercase tracking-widest transition-all flex items-center gap-3 shadow-lg shadow-green-500/40 hover:bg-green-600 disabled:opacity-50"
                          >
                            {isStartingTournament ? <RefreshCw className="animate-spin" size={16} /> : <Play size={16} />}
                            Start Tournament
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                        {/* Bulk Add */}
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
                              <UserPlus size={16} className="text-primary" />
                              Bulk Add Participants
                            </h4>
                            <div className="flex items-center gap-2">
                              <div className="relative">
                                <input 
                                  type="file"
                                  accept=".xlsx, .xls, .csv"
                                  onChange={handleParticipantExcelUpload}
                                  className="absolute inset-0 opacity-0 cursor-pointer z-10"
                                />
                                <button className="px-4 py-2 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-full font-black text-[10px] uppercase tracking-widest hover:bg-blue-500/20 transition-all flex items-center gap-2">
                                  {isParsingExcel ? <RefreshCw className="animate-spin" size={12} /> : <FileSpreadsheet size={12} />}
                                  Upload Excel
                                </button>
                              </div>
                              <button
                                onClick={handleBulkAddParticipants}
                                disabled={isAddingParticipants || !bulkParticipantsInput.trim()}
                                className="px-4 py-2 bg-primary/10 text-primary border border-primary/20 rounded-full font-black text-[10px] uppercase tracking-widest hover:bg-primary/20 transition-all disabled:opacity-50"
                              >
                                {isAddingParticipants ? 'Adding...' : 'Add All'}
                              </button>
                            </div>
                          </div>
                          <textarea
                            value={bulkParticipantsInput}
                            onChange={(e) => setBulkParticipantsInput(e.target.value)}
                            placeholder="Enter names here...&#10;Player One&#10;Player Two"
                            className="w-full h-48 bg-background border border-border rounded-2xl p-4 text-sm text-white placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all resize-none"
                          />
                        </div>

                        {/* Clash Integration */}
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h4 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                              <Layout size={18} className="text-blue-400" />
                              Clash Sync
                            </h4>
                            <div className="flex gap-2">
                              <button
                                onClick={fetchWpPlayers}
                                disabled={isFetchingWp}
                                className="p-2.5 bg-background border border-border rounded-xl text-blue-400 hover:border-blue-400/30 transition-all disabled:opacity-50"
                                title="Fetch Players"
                              >
                                <RefreshCw className={cn(isFetchingWp && "animate-spin")} size={18} />
                              </button>
                              {tournament.status === 'completed' && (
                                <button
                                  onClick={syncToClash}
                                  disabled={isSyncingToWp}
                                  className="px-6 py-2.5 bg-green-500/10 text-green-500 border border-green-500/20 rounded-full font-black text-xs uppercase tracking-widest hover:bg-green-500/20 transition-all flex items-center gap-2"
                                >
                                  {isSyncingToWp ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
                                  Sync Results to Site
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="bg-background border border-border rounded-2xl overflow-hidden shadow-inner">
                            <div className="p-5 border-b border-border space-y-5 bg-white/5">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-muted-foreground uppercase tracking-widest">Available Clash Players</span>
                                <button
                                  onClick={bulkAddWpPlayers}
                                  disabled={isSyncing || selectedWpPlayers.length === 0}
                                  className="px-4 py-1.5 bg-primary text-white rounded-full font-black text-xs uppercase tracking-widest transition-all disabled:opacity-50 shadow-lg shadow-primary/20"
                                >
                                  Add Selected ({selectedWpPlayers.length})
                                </button>
                              </div>

                              <div className="grid grid-cols-2 gap-5">
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest ml-1">League</label>
                                  <select
                                    value={selectedLeagueId}
                                    onChange={(e) => setSelectedLeagueId(e.target.value)}
                                    className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-primary/50 transition-all"
                                  >
                                    <option value="">Select League</option>
                                    {(Array.isArray(wpLeagues) ? wpLeagues : []).map(l => (
                                      <option key={l.id} value={l.id}>{l.name}</option>
                                    ))}
                                  </select>
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest ml-1">Season</label>
                                  <select
                                    value={selectedSeasonId}
                                    onChange={(e) => setSelectedSeasonId(e.target.value)}
                                    className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-primary/50 transition-all"
                                  >
                                    <option value="">Select Season</option>
                                    {(Array.isArray(wpSeasons) ? wpSeasons : []).map(s => (
                                      <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>
                            <div className="h-64 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-black/20">
                              {(Array.isArray(wpPlayers) ? wpPlayers : []).map(p => (
                                <label key={p.id} className={cn(
                                  "flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all border",
                                  selectedWpPlayers.includes(p.id)
                                    ? "bg-primary/10 border-primary shadow-sm"
                                    : "bg-card border-border hover:border-primary/30"
                                )}>
                                  <div className="relative flex items-center justify-center">
                                    <input
                                      type="checkbox"
                                      checked={selectedWpPlayers.includes(p.id)}
                                      onChange={(e) => {
                                        if (e.target.checked) setSelectedWpPlayers([...selectedWpPlayers, p.id]);
                                        else setSelectedWpPlayers(selectedWpPlayers.filter(id => id !== p.id));
                                      }}
                                      className="w-5 h-5 rounded-lg border-border text-primary focus:ring-primary bg-background transition-all"
                                    />
                                    {selectedWpPlayers.includes(p.id) && (
                                      <Check className="absolute pointer-events-none text-primary" size={14} />
                                    )}
                                  </div>
                                  <span className="text-xs font-black text-white uppercase tracking-tight truncate">{p.name}</span>
                                </label>
                              ))}
                              {(!Array.isArray(wpPlayers) || wpPlayers.length === 0) && (
                                <p className="col-span-full text-center py-12 text-xs text-muted-foreground font-bold uppercase tracking-widest italic">
                                  No players fetched yet
                                </p>
                              )}
                            </div>
                          </div>

                          {unlinkedPlayers.length > 0 && (
                            <div className="p-5 bg-yellow-500/5 border border-yellow-500/20 rounded-2xl">
                              <div className="flex items-center gap-2 mb-3">
                                <AlertCircle className="text-yellow-500" size={16} />
                                <span className="text-[10px] font-black text-yellow-500 uppercase tracking-widest">Unlinked Players ({unlinkedPlayers.length})</span>
                              </div>
                              <div className="flex flex-wrap gap-2.5">
                                {unlinkedPlayers.slice(0, 5).map(p => (
                                  <button
                                    key={p.id}
                                    onClick={() => createWpPlayer(p.name)}
                                    className="px-3 py-1.5 bg-yellow-500/10 border border-yellow-500/20 text-yellow-500 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-yellow-500/20 transition-all"
                                  >
                                    + {p.name}
                                  </button>
                                ))}
                                {unlinkedPlayers.length > 5 && (
                                  <span className="text-[10px] font-bold text-muted-foreground self-center ml-2">+{unlinkedPlayers.length - 5} more</span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {opsTab === 'ASSIGNMENTS' ? (
                <div className="space-y-8">
                  {/* Match Assignment Grid */}
                  <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden">
                    <div className="p-6 border-b border-border flex justify-between items-center">
                      <div className="flex items-center gap-4">
                        <h3 className="text-xl font-black text-white flex items-center gap-3 uppercase tracking-tight">
                          <Sword className="text-yellow-400" size={24} />
                          Match Assignments
                        </h3>
                        <button 
                          onClick={handleSync}
                          disabled={isSyncing || !tournamentId}
                          className="bg-background hover:bg-card text-yellow-400 px-4 py-1.5 rounded-full font-black text-[10px] uppercase tracking-widest transition-all flex items-center gap-2 border border-primary/20"
                        >
                          <RefreshCw className={cn(isSyncing && "animate-spin")} size={14} />
                          {isSyncing ? 'Syncing...' : 'Sync from Challonge'}
                        </button>
                        {Object.keys(pendingAssignments).length > 0 && (
                          <button 
                            onClick={handleConfirmAssignments}
                            disabled={isSyncing}
                            className="bg-primary hover:bg-primary/80 text-white px-4 py-1.5 rounded-full font-black text-[10px] uppercase tracking-widest transition-all flex items-center gap-2 shadow-lg shadow-primary/40"
                          >
                            <Send size={14} />
                            Send {Object.keys(pendingAssignments).length} Assignments
                          </button>
                        )}
                      </div>
                      <div className="text-[10px] bg-background border border-border px-3 py-1 rounded-full font-bold text-muted-foreground uppercase tracking-widest">
                        {tournament?.matches.filter(m => m.state === 'open').length || 0} OPEN MATCHES
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-background text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
                            <th className="px-8 py-5">Matchup</th>
                            <th className="px-8 py-5">Status</th>
                            <th className="px-8 py-5">Assigned To</th>
                            <th className="px-8 py-5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {tournament?.matches.filter(m => m.state === 'open').map((m) => {
                            const assignment = assignments.find(a => a.matchId === m.id.toString());
                            const assignedUser = assignableUsers.find(u => u.uid === assignment?.assignedToUid);
                            const pendingUid = pendingAssignments[m.id.toString()];
                            const displayUser = pendingUid !== undefined 
                              ? assignableUsers.find(u => u.uid === pendingUid) 
                              : assignedUser;
                            
                            const isPending = pendingUid !== undefined;

                            return (
                              <tr key={m.id} className="hover:bg-card/30 transition-colors">
                                <td className="px-8 py-6">
                                  <div className="flex items-center gap-4">
                                    <div>
                                      <div className="flex items-center gap-4">
                                        <span className="text-lg font-black text-white">{getPlayerName(m.player1_id)}</span>
                                        <span className="text-xs text-muted-foreground/30 font-bold italic">VS</span>
                                        <span className="text-lg font-black text-white">{getPlayerName(m.player2_id)}</span>
                                      </div>
                                      <div className="flex items-center gap-2 mt-1">
                                        <span className={cn(
                                          "text-[8px] px-1.5 py-0.5 rounded font-black uppercase tracking-widest",
                                          m.round > 0 ? "bg-blue-500/10 text-blue-400" : "bg-orange-500/10 text-orange-400"
                                        )}>
                                          {getMatchStageName(m)}
                                        </span>
                                        <span className="text-[10px] font-mono text-muted-foreground">MATCH #{m.id}</span>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-8 py-6">
                                  <span className={cn(
                                    "text-[10px] px-2.5 py-1 rounded-full font-black uppercase tracking-widest flex items-center gap-1.5 w-fit",
                                    isPending ? "bg-primary/10 text-primary ring-1 ring-primary/50" : 
                                    (assignment?.status === 'grabbed' ? "bg-yellow-400/10 text-yellow-400" : 
                                     assignment?.status === 'assigned' ? "bg-blue-500/10 text-blue-400" :
                                     displayUser ? "bg-primary/10 text-primary" : "bg-background text-muted-foreground")
                                  )}>
                                    {isPending ? (
                                      <>
                                        <div className="w-1 h-1 rounded-full bg-primary animate-pulse" />
                                        PENDING
                                      </>
                                    ) : assignment?.status === 'grabbed' ? (
                                      <>
                                        <Hand size={10} />
                                        GRABBED
                                      </>
                                    ) : assignment?.status === 'assigned' ? (
                                      <>
                                        <Clock size={10} />
                                        ASSIGNED
                                      </>
                                    ) : (
                                      displayUser ? 'LOGGED' : 'UNASSIGNED'
                                    )}
                                  </span>
                                </td>
                                <td className="px-8 py-6">
                                  <div className="flex items-center gap-2">
                                    {displayUser ? (
                                      <div className={cn(
                                        "flex items-center gap-2 px-3 py-1.5 rounded-lg border",
                                        isPending 
                                          ? "bg-primary/20 border-primary/40" 
                                          : "bg-primary/10 border-primary/20"
                                      )}>
                                        <User size={14} className="text-yellow-400" />
                                        <span className="text-sm font-bold text-yellow-300">{displayUser.username}</span>
                                        {getRefereeLabel(displayUser.uid)}
                                      </div>
                                    ) : (
                                      <span className="text-sm text-muted-foreground italic">None</span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-8 py-6 text-right">
                                  <div className="flex items-center justify-end gap-2">
                                    <select 
                                      onChange={(e) => setPendingAssignments(prev => ({
                                        ...prev,
                                        [m.id.toString()]: e.target.value
                                      }))}
                                      value={pendingUid !== undefined ? pendingUid : (assignment?.assignedToUid || '')}
                                      className={cn(
                                        "bg-background border rounded-xl px-4 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/50 min-w-[160px]",
                                        isPending ? "border-primary/50 text-yellow-300" : "border-border text-muted-foreground"
                                      )}
                                    >
                                      <option value="">Unassigned</option>
                                      {assignableUsers.map(u => (
                                        <option key={u.uid} value={u.uid}>{u.username} ({u.role})</option>
                                      ))}
                                    </select>
                                    {isPending && (
                                      <button 
                                        onClick={async () => {
                                          setIsSyncing(true);
                                          try {
                                            await assignMatch(m.id, pendingUid, 'assigned');
                                            setPendingAssignments(prev => {
                                              const next = { ...prev };
                                              delete next[m.id.toString()];
                                              return next;
                                            });
                                            toast.success('Match assigned successfully');
                                          } finally {
                                            setIsSyncing(false);
                                          }
                                        }}
                                        className="p-2 bg-primary text-white rounded-xl hover:bg-primary/80 transition-all"
                                      >
                                        <Check size={16} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {(!tournament || tournament.matches.filter(m => m.state === 'open').length === 0) && (
                            <tr>
                              <td colSpan={4} className="px-8 py-20 text-center text-muted-foreground italic">
                                No open matches found. Sync tournament or wait for bracket progression.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : opsTab === 'STANDINGS' ? (
                <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden">
                    <div className="p-6 border-b border-border flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-6 w-full lg:w-auto">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-primary/20 rounded-lg">
                              <Trophy className="text-yellow-400" size={20} />
                            </div>
                            <h3 className="text-xl font-black text-white uppercase tracking-tight">Player Standings</h3>
                          </div>
                          <a 
                            href="https://clash.co.nz/stats" 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="text-[10px] font-black text-primary hover:text-primary/80 transition-colors flex items-center gap-1 uppercase tracking-widest ml-11"
                          >
                            Official Site <ExternalLink size={10} />
                          </a>
                        </div>

                        <div className="relative flex-1 sm:flex-none">
                          {standingsFilterType === 'TOURNAMENT' ? (
                            <select 
                              value={standingsTournamentId}
                              onChange={(e) => setStandingsTournamentId(e.target.value)}
                              className="w-full sm:w-[240px] bg-background border border-border text-white text-[10px] font-bold uppercase tracking-widest px-4 py-2.5 rounded-xl outline-none focus:border-primary transition-all appearance-none pr-10"
                            >
                              <option value="">All Tournaments</option>
                              {allTournaments.map(t => (
                                <option key={t.id} value={t.id}>{t.name}</option>
                              ))}
                            </select>
                          ) : (
                            <div className="flex gap-2">
                              <select 
                                value={selectedWpTableId || ''}
                                onChange={(e) => setSelectedWpTableId(Number(e.target.value))}
                                className="w-full sm:w-[240px] bg-background border border-border text-white text-[10px] font-bold uppercase tracking-widest px-4 py-2.5 rounded-xl outline-none focus:border-primary transition-all appearance-none pr-10"
                              >
                                <option value="" disabled>Select League Table</option>
                                {(Array.isArray(wpTables) ? wpTables : []).map(t => (
                                  <option key={t.id} value={t.id}>{t.name}</option>
                                ))}
                              </select>
                              <select 
                                value={selectedPlayerListId}
                                onChange={(e) => setSelectedPlayerListId(e.target.value)}
                                className="w-full sm:w-[240px] bg-background border border-border text-white text-[10px] font-bold uppercase tracking-widest px-4 py-2.5 rounded-xl outline-none focus:border-primary transition-all appearance-none pr-10"
                              >
                                <option value="" disabled>Select Player List</option>
                                {(Array.isArray(wpPlayerLists) ? wpPlayerLists : []).map(l => (
                                  <option key={l.id} value={l.id}>{l.title?.rendered || l.name || 'Unnamed List'}</option>
                                ))}
                              </select>
                            </div>
                          )}
                          <ChevronRight className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground rotate-90 pointer-events-none" size={14} />
                        </div>
                      </div>
                      
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
                        {standingsFilterType === 'PLAYER_LIST' && (
                          <button
                            onClick={fetchWpTables}
                            disabled={isFetchingWpTables}
                            className="flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-border rounded-xl text-[10px] font-black text-muted-foreground hover:text-white hover:border-white/20 transition-all uppercase tracking-widest disabled:opacity-50"
                          >
                            <RefreshCw size={14} className={cn("text-green-400", isFetchingWpTables && "animate-spin")} />
                            Refresh
                          </button>
                        )}
                        <button
                          onClick={() => setShowStatsLegend(!showStatsLegend)}
                          className="flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-border rounded-xl text-[10px] font-black text-muted-foreground hover:text-white hover:border-white/20 transition-all uppercase tracking-widest"
                        >
                          <Info size={14} className="text-blue-400" />
                          Stats Info
                        </button>

                        <div className="flex bg-background border border-border p-1 rounded-xl self-start sm:self-auto">
                          <button 
                            onClick={() => setStandingsFilterType('TOURNAMENT')}
                            className={cn(
                              "px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                              standingsFilterType === 'TOURNAMENT' ? "bg-primary text-white shadow-lg shadow-primary/20" : "text-muted-foreground hover:text-white"
                            )}
                          >
                            Tournament
                          </button>
                          <button 
                            onClick={() => setStandingsFilterType('PLAYER_LIST')}
                            className={cn(
                              "px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all",
                              standingsFilterType === 'PLAYER_LIST' ? "bg-primary text-white shadow-lg shadow-primary/20" : "text-muted-foreground hover:text-white"
                            )}
                          >
                            Clash Site
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="p-6 border-b border-border bg-white/5 flex flex-wrap gap-4">
                    </div>

                    {showStatsLegend && (
                      <div className="p-6 bg-blue-500/5 border-b border-border animate-in fade-in slide-in-from-top-2">
                        <div className="mb-4 flex items-center justify-between">
                          <h4 className="text-[10px] font-black text-blue-400 uppercase tracking-[0.2em]">Win Conditions (WCON) Legend</h4>
                          <p className="text-[10px] font-bold text-muted-foreground italic uppercase tracking-widest">Note: /E = Average per event</p>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-6">
                          <div className="space-y-1">
                            <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">EXT - Extreme Finish</p>
                            <p className="text-xs text-muted-foreground leading-relaxed">When a player scores <span className="text-white font-bold">3 points</span> after their opponents Beyblade enter the extreme zone.</p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] font-black text-purple-400 uppercase tracking-widest">OVR - Over Finish</p>
                            <p className="text-xs text-muted-foreground leading-relaxed">Scores <span className="text-white font-bold">2 points</span> when their opponents bey enters one of the over pockets.</p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] font-black text-orange-400 uppercase tracking-widest">BUR - Burst</p>
                            <p className="text-xs text-muted-foreground leading-relaxed">Awards <span className="text-white font-bold">2 points</span> when the opponents Beyblade parts <span className="italic text-white/80">*separate*</span>.</p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] font-black text-indigo-400 uppercase tracking-widest">SPN - Spin Finish</p>
                            <p className="text-xs text-muted-foreground leading-relaxed">Scores <span className="text-white font-bold">1 point</span> to players for being the last Beyblade spinning (or surviving).</p>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] font-black text-pink-400 uppercase tracking-widest">PEN (Penalty)</p>
                            <p className="text-xs text-muted-foreground leading-relaxed">Is when a point is conceded due to a foul.</p>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-background text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
                            <th className="px-8 py-5">Player</th>
                            {standingsFilterType === 'TOURNAMENT' ? (
                              <>
                                <th className="px-8 py-5">Record</th>
                                <th className="px-8 py-5">EXT</th>
                                <th className="px-8 py-5">OVR</th>
                                <th className="px-8 py-5">BUR</th>
                                <th className="px-8 py-5">SPN</th>
                                <th className="px-8 py-5">PEN</th>
                                <th className="px-8 py-5 text-right">Points</th>
                              </>
                            ) : (
                              <>
                                <th className="px-8 py-5">P</th>
                                <th className="px-8 py-5">W</th>
                                <th className="px-8 py-5">L</th>
                                <th className="px-8 py-5">EXT/E</th>
                                <th className="px-8 py-5">OVR/E</th>
                                <th className="px-8 py-5">BUR/E</th>
                                <th className="px-8 py-5">SPN/E</th>
                                <th className="px-8 py-5">PP/E</th>
                                <th className="px-8 py-5 text-right">PTS</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {standingsFilterType === 'TOURNAMENT' ? (
                            getStandings(
                              matchLogs, 
                              standingsTournamentId 
                                ? allTournaments.find(t => String(t.id) === standingsTournamentId)?.participants || []
                                : Array.from(new Set(allTournaments.flatMap(t => t.participants).map(p => p.id))).map(id => allTournaments.flatMap(t => t.participants).find(p => p.id === id)!),
                              standingsTournamentId,
                              allTournaments.find(t => String(t.id) === standingsTournamentId)?.matches || allTournaments.flatMap(t => t.matches)
                            ).map((p, idx) => (
                              <tr key={idx} className="hover:bg-card/30 transition-colors">
                                <td className="px-8 py-6">
                                  <div className="flex items-center gap-3">
                                    <span className="text-xs font-black text-muted-foreground/50 w-4">#{idx + 1}</span>
                                    <div className="flex items-center gap-2">
                                      <span className="text-lg font-black text-white">{p.name}</span>
                                      {Array.isArray(wpPlayers) && !wpPlayers.some(wp => wp.name.toLowerCase() === p.name.toLowerCase()) && (
                                        <button 
                                          onClick={() => createWpPlayer(p.name)}
                                          className="p-1 bg-primary/10 text-primary hover:bg-primary/20 rounded border border-primary/20 transition-all"
                                          title="Create Player in WordPress"
                                        >
                                          <UserPlus size={12} />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="px-8 py-6">
                                  <span className="text-sm font-black text-primary">{p.wins}W - {p.losses}L</span>
                                </td>
                                <td className="px-8 py-6 text-sm font-bold text-blue-400">{p.ext}</td>
                                <td className="px-8 py-6 text-sm font-bold text-blue-400">{p.ovr}</td>
                                <td className="px-8 py-6 text-sm font-bold text-blue-400">{p.bur}</td>
                                <td className="px-8 py-6 text-sm font-bold text-blue-400">{p.spn}</td>
                                <td className="px-8 py-6 text-sm font-bold text-orange-400">{p.pen}</td>
                                <td className="px-8 py-6 text-right">
                                  <span className="text-lg font-black text-white tabular-nums">{p.points}</span>
                                </td>
                              </tr>
                            ))
                          ) : (
                            (() => {
                              const data = playerListData?.data;

                              if (!data || Object.keys(data).length === 0) return (
                                <tr>
                                  <td colSpan={10} className="px-8 py-20 text-center">
                                    <div className="flex flex-col items-center gap-4">
                                      <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center">
                                        <ShieldAlert className="text-muted-foreground/30" size={32} />
                                      </div>
                                      <div className="space-y-1">
                                        <p className="text-sm font-black text-white uppercase tracking-widest">No data found</p>
                                        <p className="text-xs text-muted-foreground italic">
                                          {isFetchingListData ? 'Fetching rankings...' : 'Select a player list to view the latest site rankings.'}
                                        </p>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              );
                              
                              return Object.entries(data)
                                .filter(([_, stats]: [string, any]) => {
                                  const name = (stats.name || stats.title || "").trim().toLowerCase();
                                  const points = String(stats.pts || stats.clashpoints || "").trim().toLowerCase();
                                  // Filter out header row if it contains "Player" as name or "Clash Points" as points
                                  return name !== "player" && points !== "clash points";
                                })
                                .sort(([, a]: [string, any], [, b]: [string, any]) => {
                                  const ptsA = Number(a.pts || a.clashpoints || 0);
                                  const ptsB = Number(b.pts || b.clashpoints || 0);
                                  if (ptsB !== ptsA) return ptsB - ptsA;

                                  const wA = Number(a.w || 0);
                                  const wB = Number(b.w || 0);
                                  if (wB !== wA) return wB - wA;

                                  const extA = Number(a.extfin || a.extfin_avg || a.ext || a.ext_avg || 0);
                                  const extB = Number(b.extfin || b.extfin_avg || b.ext || b.ext_avg || 0);
                                  if (extB !== extA) return extB - extA;

                                  const ovrA = Number(a.ovrfin || a.ovrfin_avg || a.ovr || a.ovr_avg || 0);
                                  const ovrB = Number(b.ovrfin || b.ovrfin_avg || b.ovr || b.ovr_avg || 0);
                                  if (ovrB !== ovrA) return ovrB - ovrA;

                                  const burA = Number(a.burfin || a.burfin_avg || a.bur || a.bur_avg || 0);
                                  const burB = Number(b.burfin || b.burfin_avg || b.bur || b.bur_avg || 0);
                                  if (burB !== burA) return burB - burA;

                                  const spnA = Number(a.spinfin || a.spinfin_avg || a.spn || a.spn_avg || 0);
                                  const spnB = Number(b.spinfin || b.spinfin_avg || b.spn || b.spn_avg || 0);
                                  if (spnB !== spnA) return spnB - spnA;

                                  const penA = Number(a.pp || a.pp_avg || a.pen || a.pen_avg || 0);
                                  const penB = Number(b.pp || b.pp_avg || b.pen || b.pen_avg || 0);
                                  return penA - penB;
                                })
                                .map(([playerId, stats]: [string, any], idx) => (
                                <tr key={playerId} className="hover:bg-card/30 transition-colors">
                                  <td className="px-8 py-6">
                                    <div className="flex items-center gap-3">
                                      <span className="text-xs font-black text-muted-foreground/50 w-4">#{idx + 1}</span>
                                      <span className="text-lg font-black text-white">{stats.name || stats.title || `Player ${playerId}`}</span>
                                    </div>
                                  </td>
                                  <td className="px-8 py-6">
                                    <span className="text-sm font-bold text-muted-foreground">{stats.p || stats.eventsattended || 0}</span>
                                  </td>
                                  <td className="px-8 py-6">
                                    <span className="text-sm font-bold text-green-400">{stats.w || 0}</span>
                                  </td>
                                  <td className="px-8 py-6">
                                    <span className="text-sm font-bold text-red-400">{stats.l || 0}</span>
                                  </td>
                                  <td className="px-8 py-6">
                                    <span className="text-sm font-bold text-blue-400">{stats.extfin || stats.extfin_avg || stats.ext || stats.ext_avg || 0}</span>
                                  </td>
                                  <td className="px-8 py-6">
                                    <span className="text-sm font-bold text-purple-400">{stats.ovrfin || stats.ovrfin_avg || stats.ovr || stats.ovr_avg || 0}</span>
                                  </td>
                                  <td className="px-8 py-6">
                                    <span className="text-sm font-bold text-orange-400">{stats.burfin || stats.burfin_avg || stats.bur || stats.bur_avg || 0}</span>
                                  </td>
                                  <td className="px-8 py-6">
                                    <span className="text-sm font-bold text-indigo-400">{stats.spinfin || stats.spinfin_avg || stats.spn || stats.spn_avg || 0}</span>
                                  </td>
                                  <td className="px-8 py-6">
                                    <span className="text-sm font-bold text-pink-400">{stats.pp || stats.pp_avg || stats.pen || stats.pen_avg || 0}</span>
                                  </td>
                                  <td className="px-8 py-6 text-right">
                                    <span className="text-lg font-black text-white tabular-nums">{stats.pts || stats.clashpoints || 0}</span>
                                  </td>
                                </tr>
                              ));
                            })()
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : opsTab === 'LEGACY_SCAN' ? (
                <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden p-8">
                    <div className="flex items-center gap-4 mb-8">
                      <div className="p-3 bg-primary/20 rounded-2xl">
                        <History className="text-primary" size={32} />
                      </div>
                      <div>
                        <h3 className="text-2xl font-black text-white uppercase tracking-tight">Legacy Event Scan</h3>
                        <p className="text-sm text-muted-foreground">Consolidate past event data with AI matching and sync to Clash stats.</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                      {/* Upload Section */}
                      <div className="lg:col-span-4 space-y-6">
                        <div className="p-8 bg-background/50 border-2 border-dashed border-border rounded-3xl flex flex-col items-center justify-center gap-4 hover:border-primary/50 transition-all group relative overflow-hidden">
                          <input 
                            type="file" 
                            accept=".xlsx, .xls, .csv" 
                            multiple
                            onChange={handleExcelUpload}
                            className="absolute inset-0 opacity-0 cursor-pointer z-10" 
                            id="bulk-excel-upload"
                          />
                          <div className="p-4 bg-primary/10 rounded-full group-hover:bg-primary/20 transition-all">
                            {isParsingExcel ? <RefreshCw className="text-primary animate-spin" size={24} /> : <Upload className="text-primary" size={24} />}
                          </div>
                          <div className="text-center">
                            <span className="block text-sm font-bold text-white uppercase tracking-widest mb-1">
                              {isParsingExcel ? 'Parsing Files...' : bulkUploadFile ? `${bulkUploadFile.name}${bulkUploadData.length > 0 ? ' (and more)' : ''}` : 'Upload Legacy Scan'}
                            </span>
                            <span className="text-[10px] text-muted-foreground uppercase tracking-widest">XLSX, XLS, or CSV (Multiple allowed)</span>
                          </div>
                        </div>

                        {bulkUploadData.length > 0 && (
                          <div className="space-y-4 p-6 bg-muted/20 rounded-3xl border border-border">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <BarChart3 size={14} className="text-primary" />
                                <span className="text-[10px] font-black text-white uppercase tracking-widest">
                                  {bulkUploadData.length} Records Found
                                </span>
                              </div>
                            </div>
                            
                            <button 
                              onClick={handleAiMatch}
                              disabled={isAiMatching || wpPlayers.length === 0}
                              className="w-full flex items-center justify-center gap-2 py-3 bg-primary/10 hover:bg-primary/20 text-primary rounded-xl text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-50"
                            >
                              {isAiMatching ? <RefreshCw className="animate-spin" size={14} /> : <Zap size={14} />}
                              {Object.keys(aiMatches).length > 0 ? 'Re-run AI Matching' : 'Consolidate with AI'}
                            </button>

                            <div className="pt-4 border-t border-border/50 space-y-6">
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest ml-1">Target Event (Optional)</label>
                                <select 
                                  value={selectedEventId}
                                  onChange={(e) => setSelectedEventId(e.target.value)}
                                  className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-primary/50 transition-all"
                                >
                                  <option value="">Create New Event</option>
                                  {wpEvents.map(e => <option key={e.id} value={e.id}>{e.name} ({new Date(e.date).toLocaleDateString()})</option>)}
                                </select>
                                <p className="text-[8px] text-muted-foreground uppercase tracking-widest ml-1">
                                  Select an existing event to update its stats, or leave empty to create a new one.
                                </p>
                              </div>

                              <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest ml-1">League</label>
                                  <select 
                                    value={selectedLeagueId}
                                    onChange={(e) => setSelectedLeagueId(e.target.value)}
                                    className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-primary/50 transition-all"
                                  >
                                    <option value="">Select League</option>
                                    {wpLeagues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                                  </select>
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest ml-1">Season</label>
                                  <select 
                                    value={selectedSeasonId}
                                    onChange={(e) => setSelectedSeasonId(e.target.value)}
                                    className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-primary/50 transition-all"
                                  >
                                    <option value="">Select Season</option>
                                    {wpSeasons.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                  </select>
                                </div>
                              </div>

                              <button 
                                onClick={handleBulkSyncToClash}
                                disabled={isSyncingBulk || bulkUploadData.length === 0 || Object.keys(confirmedMatches).length === 0}
                                className="w-full bg-primary hover:bg-primary/80 disabled:opacity-50 text-white py-4 rounded-2xl font-black text-sm uppercase tracking-widest shadow-lg shadow-primary/40 transition-all flex items-center justify-center gap-3"
                              >
                                {isSyncingBulk ? <RefreshCw className="animate-spin" size={20} /> : <Send size={20} />}
                                Sync to Clash Site
                              </button>
                              {Object.keys(confirmedMatches).length === 0 && Object.keys(aiMatches).length > 0 && (
                                <p className="text-[10px] text-amber-400 text-center mt-3 uppercase font-bold tracking-widest animate-pulse">
                                  Confirm matches before syncing
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* AI Consolidation Results */}
                      <div className="lg:col-span-8 flex flex-col gap-6">
                        <div className="bg-background/30 rounded-3xl border border-border overflow-hidden flex flex-col h-[500px]">
                          <div className="p-6 border-b border-border flex items-center justify-between bg-muted/10">
                            <div className="flex items-center gap-3">
                              <Zap size={16} className="text-primary" />
                              <h4 className="text-[10px] font-black text-white uppercase tracking-widest">AI Consolidation Results</h4>
                            </div>
                            {Object.keys(aiMatches).length > 0 && (
                              <div className="flex items-center gap-4">
                                <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest">
                                  {Object.keys(confirmedMatches).length} / {Object.keys(aiMatches).length} Confirmed
                                </span>
                                <button 
                                  onClick={() => {
                                    const all: Record<string, string> = {};
                                    Object.entries(aiMatches).forEach(([k, v]) => all[k] = v.match);
                                    setConfirmedMatches(all);
                                  }}
                                  className="text-[9px] font-black text-primary uppercase tracking-widest hover:underline"
                                >
                                  Confirm All
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="flex-1 overflow-y-auto p-6 space-y-3 custom-scrollbar">
                            {Object.keys(aiMatches).length > 0 ? (
                              Object.entries(aiMatches).map(([original, match]) => {
                                const isConfirmed = confirmedMatches[original] === match.match;
                                return (
                                  <div key={original} className={cn(
                                    "p-4 rounded-2xl border transition-all flex items-center justify-between gap-6",
                                    isConfirmed ? "bg-primary/5 border-primary/30" : "bg-card/50 border-border"
                                  )}>
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-2 mb-1">
                                        <span className="text-[8px] font-black text-muted-foreground uppercase tracking-widest">Scanned Name</span>
                                        <span className="h-px flex-1 bg-border/30"></span>
                                      </div>
                                      <div className="flex items-center gap-2 mb-3">
                                        <p className="text-xs font-bold text-white truncate">{original}</p>
                                        {Array.isArray(wpPlayers) && !wpPlayers.some(p => p.name.toLowerCase() === original.toLowerCase()) && (
                                          <button 
                                            onClick={() => createWpPlayer(original)}
                                            className="p-1 bg-primary/10 text-primary hover:bg-primary/20 rounded border border-primary/20 transition-all"
                                            title="Create Player in WordPress"
                                          >
                                            <UserPlus size={10} />
                                          </button>
                                        )}
                                      </div>
                                      
                                      <div className="flex items-center gap-3">
                                        <div className="flex-1">
                                          <div className="flex items-center gap-2 mb-1">
                                            <span className="text-[8px] font-black text-primary uppercase tracking-widest">Suggested Match</span>
                                          </div>
                                          <div className="flex items-center gap-2">
                                            <select 
                                              value={confirmedMatches[original] || match.match}
                                              onChange={(e) => setConfirmedMatches(prev => ({ ...prev, [original]: e.target.value }))}
                                              className="flex-1 bg-background border border-border rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-primary"
                                            >
                                              {wpPlayers.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                                            </select>
                                          </div>
                                        </div>
                                        <div className="text-right">
                                          <div className="text-[8px] font-black text-muted-foreground uppercase tracking-widest mb-1">Confidence</div>
                                          <div className={cn(
                                            "text-[10px] font-black uppercase tracking-widest",
                                            match.confidence > 0.8 ? "text-green-400" : "text-amber-400"
                                          )}>
                                            {Math.round(match.confidence * 100)}%
                                          </div>
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex flex-col gap-2">
                                      {isConfirmed ? (
                                        <div className="flex items-center gap-2 text-green-400">
                                          <CheckCircle2 size={20} />
                                          <span className="text-[8px] font-black uppercase tracking-widest">Confirmed</span>
                                        </div>
                                      ) : (
                                        <button 
                                          onClick={() => setConfirmedMatches(prev => ({ ...prev, [original]: match.match }))}
                                          className="px-4 py-2 bg-primary text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-primary/80 transition-all"
                                        >
                                          Confirm
                                        </button>
                                      )}
                                      {!isConfirmed && (
                                        <button 
                                          onClick={() => {
                                            const newMatch = prompt("Enter correct player name:", match.match);
                                            if (newMatch) {
                                              setConfirmedMatches(prev => ({ ...prev, [original]: newMatch }));
                                            }
                                          }}
                                          className="text-[8px] font-black text-muted-foreground uppercase tracking-widest hover:text-white transition-colors"
                                        >
                                          Manual Edit
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              <div className="h-full flex flex-col items-center justify-center text-center p-12 opacity-40">
                                <div className="p-6 bg-muted/20 rounded-full mb-4">
                                  <Zap size={48} className="text-muted-foreground" />
                                </div>
                                <h5 className="text-sm font-black text-white uppercase tracking-widest mb-2">No Scan Results</h5>
                                <p className="text-xs text-muted-foreground max-w-[200px]">
                                  Upload a legacy sheet and run AI matching to consolidate player data.
                                </p>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Data Preview */}
                        {bulkUploadData.length > 0 && (
                          <div className="bg-background/30 rounded-3xl border border-border overflow-hidden">
                            <div className="p-4 border-b border-border bg-muted/10 flex items-center gap-2">
                              <Layout size={14} className="text-muted-foreground" />
                              <h4 className="text-[10px] font-black text-white uppercase tracking-widest">Scanned Data Preview</h4>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse">
                                <thead>
                                  <tr className="bg-muted/30 border-b border-border">
                                    {Object.keys(bulkUploadData[0]).map(key => (
                                      <th key={key} className="px-4 py-3 text-[8px] font-black text-muted-foreground uppercase tracking-widest">{key}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                  {bulkUploadData.slice(0, 5).map((row, i) => (
                                    <tr key={i} className="hover:bg-card/30 transition-colors">
                                      {Object.values(row).map((val: any, j) => (
                                        <td key={j} className="px-4 py-2 text-[10px] text-white/70">{String(val)}</td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : opsTab === 'USERS' ? (
                <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  {/* Temporary Referee Requests Toggle */}
                  {userProfile?.role === 'admin' && (
                    <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden">
                      <button 
                        onClick={() => setShowCreateUser(!showCreateUser)}
                        className="w-full p-6 flex items-center justify-between hover:bg-white/5 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-primary/20 rounded-lg">
                            <UserPlus className="text-yellow-400" size={20} />
                          </div>
                          <h3 className="text-lg font-black text-white uppercase tracking-tight">Temporary Referee Requests</h3>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-[10px] bg-background border border-border px-3 py-1 rounded-full font-bold text-muted-foreground uppercase tracking-widest">
                            {allTempRefRequests.filter(r => r.status === 'pending').length} PENDING
                          </div>
                          <div className={cn("transition-transform duration-300", showCreateUser ? "rotate-180" : "")}>
                            <ChevronRight size={20} className="text-muted-foreground rotate-90" />
                          </div>
                        </div>
                      </button>
                      
                      {showCreateUser && (
                        <motion.div 
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          className="border-t border-border/50"
                        >
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="border-b border-border bg-muted/30">
                                  <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Name</th>
                                  <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Type</th>
                                  <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Requested At</th>
                                  <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">Status</th>
                                  <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border">
                                {allTempRefRequests.map(request => (
                                  <tr 
                                    key={request.id} 
                                    className={cn(
                                      "hover:bg-card/30 transition-colors relative",
                                      request.status === 'pending' && "bg-yellow-500/[0.03] border-l-2 border-yellow-500/50"
                                    )}
                                  >
                                    <td className="px-8 py-6">
                                      <div className="flex items-center gap-2">
                                        {request.status === 'pending' && (
                                          <span className="w-2 h-2 bg-yellow-400 rounded-full animate-pulse shadow-[0_0_8px_rgba(250,204,21,0.5)]" />
                                        )}
                                        <span className="text-sm font-black text-white uppercase">{request.name}</span>
                                      </div>
                                    </td>
                                    <td className="px-8 py-6">
                                      <span className={cn(
                                        "text-[10px] px-2 py-1 rounded font-black uppercase tracking-widest",
                                        request.isRemoteSignIn ? "bg-blue-500/10 text-blue-400" : "bg-purple-500/10 text-purple-400"
                                      )}>
                                        {request.isRemoteSignIn ? `Remote: ${request.name}` : 'New Temp Ref'}
                                      </span>
                                    </td>
                                    <td className="px-8 py-6">
                                      <span className="text-xs font-mono text-muted-foreground">
                                        {request.createdAt instanceof Timestamp ? request.createdAt.toDate().toLocaleString() : 'N/A'}
                                      </span>
                                    </td>
                                    <td className="px-8 py-6">
                                      <span className={cn(
                                        "text-[10px] px-2 py-1 rounded font-black uppercase tracking-widest",
                                        request.status === 'pending' ? "bg-yellow-500/10 text-yellow-400" :
                                        request.status === 'approved' ? "bg-green-500/10 text-green-400" :
                                        "bg-red-500/10 text-red-400"
                                      )}>
                                        {request.status}
                                      </span>
                                    </td>
                                    <td className="px-8 py-6 text-right">
                                      <div className="flex justify-end gap-2">
                                        {request.status === 'pending' && (
                                          <>
                                            <button 
                                              onClick={() => handleDenyTempRef(request)}
                                              className="p-2 bg-red-500/10 text-red-400 hover:bg-red-500/20 rounded-lg transition-all"
                                              title="Deny Request"
                                            >
                                              <X size={16} />
                                            </button>
                                            <button 
                                              onClick={() => handleApproveTempRef(request)}
                                              className="p-2 bg-green-500/10 text-green-400 hover:bg-green-500/20 rounded-lg transition-all"
                                              title="Approve Request"
                                            >
                                              <Check size={16} />
                                            </button>
                                          </>
                                        )}
                                        <button 
                                          onClick={() => {
                                            showConfirm(
                                              'Remove Request',
                                              `Are you sure you want to remove the request from ${request.name}?`,
                                              () => handleRemoveTempRef(request),
                                              'danger'
                                            );
                                          }}
                                          className="p-2 bg-muted/50 text-muted-foreground hover:bg-red-500/20 hover:text-red-400 rounded-lg transition-all"
                                          title="Remove Request"
                                        >
                                          <Trash2 size={16} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                                {allTempRefRequests.length === 0 && (
                                  <tr>
                                    <td colSpan={5} className="px-8 py-12 text-center text-muted-foreground italic">
                                      No temporary referee requests found.
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </motion.div>
                      )}
                    </div>
                  )}

                  {/* User Management */}
                  <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden">
                    <div className="p-6 border-b border-border flex justify-between items-center">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary/20 rounded-lg">
                          <Users className="text-yellow-400" size={24} />
                        </div>
                        <h3 className="text-xl font-black text-white uppercase tracking-tight">User Management</h3>
                      </div>
                      <button 
                        onClick={() => {
                          setEditingUser(null);
                          setNewUserForm({ 
                            username: '', 
                            password: '', 
                            role: 'referee',
                            permissions: { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: true }
                          });
                          setIsUserModalOpen(true);
                        }}
                        className="bg-primary hover:bg-primary/80 text-white px-6 py-2 rounded-xl font-black text-xs uppercase tracking-widest transition-all flex items-center gap-2 shadow-lg shadow-primary/40"
                      >
                        <Plus size={16} />
                        NEW USER
                      </button>
                    </div>
                    
                    <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 bg-background/50">
                      {allUsers.map(u => (
                        <div key={u.uid} className="bg-card p-5 rounded-2xl border border-border flex items-center justify-between group hover:border-primary/30 transition-all">
                          <div className="flex items-center gap-4">
                            <div className="w-12 h-12 bg-background rounded-xl flex items-center justify-center border border-border">
                              <User size={20} className="text-muted-foreground" />
                            </div>
                            <div>
                              <p className="text-base font-black text-white uppercase tracking-tight">{u.username}</p>
                              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-bold">{u.role}</p>
                            </div>
                          </div>
                          <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button 
                              onClick={() => {
                                setEditingUser(u);
                                setIsUserModalOpen(true);
                              }}
                              className="p-2 hover:bg-primary/20 text-muted-foreground hover:text-primary rounded-lg transition-colors"
                            >
                              <Edit size={16} />
                            </button>
                            <button 
                              onClick={() => {
                                setUserToDelete(u);
                                setIsDeleteModalOpen(true);
                              }}
                              className="p-2 hover:bg-red-500/20 text-muted-foreground hover:text-red-500 rounded-lg transition-colors"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Custom Roles */}
                  <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden">
                    <div className="p-6 border-b border-border flex justify-between items-center">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary/20 rounded-lg">
                          <ShieldCheck className="text-yellow-400" size={24} />
                        </div>
                        <h3 className="text-xl font-black text-white uppercase tracking-tight">Custom Roles</h3>
                      </div>
                      <button 
                        onClick={() => {
                          setEditingRole(null);
                          setNewRoleForm({ 
                            name: '', 
                            description: '', 
                            permissions: { can_manage_users: false, can_assign_matches: false, can_view_logs: false, can_ref_matches: false } 
                          });
                          setIsRoleModalOpen(true);
                        }}
                        className="bg-primary hover:bg-primary/80 text-white px-6 py-2 rounded-xl font-black text-xs uppercase tracking-widest transition-all flex items-center gap-2 shadow-lg shadow-primary/40"
                      >
                        <Plus size={16} />
                        Create Role
                      </button>
                    </div>
                    
                    <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {customRoles.map(role => (
                        <div key={role.id} className="bg-background/50 border border-border rounded-2xl p-6 hover:border-primary/30 transition-all group">
                          <div className="flex justify-between items-start mb-4">
                            <h4 className="text-lg font-black text-white uppercase tracking-tight">{role.name}</h4>
                            <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button 
                                onClick={() => {
                                  setEditingRole(role);
                                  setNewRoleForm({
                                    name: role.name,
                                    description: role.description,
                                    permissions: role.permissions
                                  });
                                  setIsRoleModalOpen(true);
                                }}
                                className="p-2 hover:bg-primary/20 text-muted-foreground hover:text-primary rounded-lg transition-colors"
                              >
                                <Edit size={14} />
                              </button>
                              <button 
                                onClick={() => handleDeleteRole(role.id)}
                                className="p-2 hover:bg-red-500/20 text-muted-foreground hover:text-red-500 rounded-lg transition-colors"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                          <p className="text-sm text-muted-foreground mb-6 line-clamp-2">{role.description || 'No description provided.'}</p>
                          
                          <div className="space-y-2">
                            <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-2">Permissions</p>
                            <div className="flex flex-wrap gap-2">
                              {role.permissions.can_manage_users && (
                                <span className="px-2 py-1 bg-blue-500/10 text-blue-400 text-[9px] font-bold rounded uppercase tracking-wider">Users</span>
                              )}
                              {role.permissions.can_assign_matches && (
                                <span className="px-2 py-1 bg-green-500/10 text-green-400 text-[9px] font-bold rounded uppercase tracking-wider">Matches</span>
                              )}
                              {role.permissions.can_view_logs && (
                                <span className="px-2 py-1 bg-purple-500/10 text-purple-400 text-[9px] font-bold rounded uppercase tracking-wider">Logs</span>
                              )}
                              {role.permissions.can_ref_matches && (
                                <span className="px-2 py-1 bg-orange-500/10 text-orange-400 text-[9px] font-bold rounded uppercase tracking-wider">Ref Matches</span>
                              )}
                              {!role.permissions.can_manage_users && !role.permissions.can_assign_matches && !role.permissions.can_view_logs && !role.permissions.can_ref_matches && (
                                <span className="text-[9px] text-muted-foreground italic">No special permissions</span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                      {customRoles.length === 0 && (
                        <div className="col-span-full py-12 flex flex-col items-center justify-center text-muted-foreground">
                          <ShieldCheck size={48} className="mb-4 opacity-10" />
                          <p className="font-bold uppercase tracking-widest text-xs">No custom roles defined</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* API Usage Statistics */}
                  {userProfile?.role === 'admin' && (
                    <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden">
                      <div className="p-6 border-b border-border flex justify-between items-center">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-primary/20 rounded-lg">
                            <BarChart3 className="text-yellow-400" size={24} />
                          </div>
                          <h3 className="text-xl font-black text-white uppercase tracking-tight">API Usage Statistics</h3>
                        </div>
                        <div className="text-[10px] bg-background border border-border px-3 py-1 rounded-full font-bold text-muted-foreground uppercase tracking-widest">
                          {apiUsage.length} USERS TRACKED
                        </div>
                      </div>
                      
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-border bg-muted/30">
                              <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest">User</th>
                              <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest text-center">Challonge</th>
                              <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest text-center">WordPress</th>
                              <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest text-center">Discord</th>
                              <th className="px-8 py-4 text-[10px] font-black text-muted-foreground uppercase tracking-widest text-right">Last Active</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {apiUsage.sort((a, b) => getTimestampSeconds(b.lastActive) - getTimestampSeconds(a.lastActive)).map(usage => (
                              <tr key={usage.id} className="hover:bg-card/30 transition-colors">
                                <td className="px-8 py-6">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 bg-background rounded-lg flex items-center justify-center border border-border">
                                      <User size={14} className="text-muted-foreground" />
                                    </div>
                                    <div>
                                      <p className="text-sm font-black text-white uppercase tracking-tight">{usage.username}</p>
                                      <p className="text-[8px] text-muted-foreground uppercase tracking-widest font-bold">{usage.id}</p>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-8 py-6 text-center">
                                  <span className="text-sm font-mono font-black text-yellow-400 bg-yellow-400/10 px-3 py-1 rounded-full">
                                    {usage.challongeCount || 0}
                                  </span>
                                </td>
                                <td className="px-8 py-6 text-center">
                                  <span className="text-sm font-mono font-black text-blue-400 bg-blue-400/10 px-3 py-1 rounded-full">
                                    {usage.wordpressCount || 0}
                                  </span>
                                </td>
                                <td className="px-8 py-6 text-center">
                                  <span className="text-sm font-mono font-black text-purple-400 bg-purple-400/10 px-3 py-1 rounded-full">
                                    {usage.discordCount || 0}
                                  </span>
                                </td>
                                <td className="px-8 py-6 text-right">
                                  <span className="text-xs font-mono text-muted-foreground">
                                    {usage.lastActive instanceof Timestamp ? usage.lastActive.toDate().toLocaleString() : 'N/A'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                            {apiUsage.length === 0 && (
                              <tr>
                                <td colSpan={5} className="px-8 py-12 text-center text-muted-foreground italic">
                                  No API usage data recorded yet.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-card rounded-3xl border border-border shadow-xl overflow-hidden">
                  <div className="p-6 border-b border-border flex justify-between items-center">
                    <h3 className="text-xl font-black text-white flex items-center gap-3 uppercase tracking-tight">
                      <History className="text-yellow-400" size={24} />
                      Logged Matches
                    </h3>
                    <div className="text-[10px] bg-background border border-border px-3 py-1 rounded-full font-bold text-muted-foreground uppercase tracking-widest">
                      {tournament?.matches.filter(m => m.state === 'complete').length || 0} COMPLETED MATCHES
                    </div>
                  </div>
                  <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {tournament?.matches.filter(m => m.state === 'complete').sort((a,b) => b.id - a.id).map(m => {
                      const logs = matchLogs.filter(l => l.matchId === m.id.toString());
                      const assignment = assignments.find(a => a.matchId === m.id.toString());
                      const setsToWin = assignment?.setsToWin || 1;
                      
                      // Calculate sets won from logs
                      let s1 = 0;
                      let s2 = 0;
                      let p1Points = 0;
                      let p2Points = 0;
                      let lastP1 = 0;
                      let lastP2 = 0;
                      
                      const sortedLogs = [...logs].sort((a, b) => {
                        const t1 = getTimestampSeconds(a.timestamp);
                        const t2 = getTimestampSeconds(b.timestamp);
                        return t1 - t2;
                      });

                      for (const log of sortedLogs) {
                        const pts = log.pointsAwarded;
                        if (log.pointType === 'Penalty') {
                          if (log.scoringPlayer === 1) p2Points += pts;
                          else p1Points += pts;
                        } else if (log.pointType !== 'Warning') {
                          if (log.scoringPlayer === 1) p1Points += pts;
                          else p2Points += pts;
                        }

                        if (p1Points >= 5) {
                          s1++;
                          lastP1 = p1Points;
                          lastP2 = p2Points;
                          p1Points = 0;
                          p2Points = 0;
                        } else if (p2Points >= 5) {
                          s2++;
                          lastP1 = p1Points;
                          lastP2 = p2Points;
                          p1Points = 0;
                          p2Points = 0;
                        }
                      }

                      // If match is complete but no sets won (e.g. 1 set match that ended early or points reported)
                      if (s1 === 0 && s2 === 0 && logs.length > 0) {
                        lastP1 = logs.reduce((acc, l) => {
                          if (l.pointType === 'Penalty') return acc + (l.scoringPlayer === 2 ? l.pointsAwarded : 0);
                          return acc + (l.scoringPlayer === 1 ? l.pointsAwarded : 0);
                        }, 0);
                        lastP2 = logs.reduce((acc, l) => {
                          if (l.pointType === 'Penalty') return acc + (l.scoringPlayer === 1 ? l.pointsAwarded : 0);
                          return acc + (l.scoringPlayer === 2 ? l.pointsAwarded : 0);
                        }, 0);
                      }

                      let displayS1 = s1;
                      let displayS2 = s2;
                      if (setsToWin === 1) {
                        displayS1 = s1 > s2 ? 5 : lastP1;
                        displayS2 = s2 > s1 ? 5 : lastP2;
                      }

                      const referee = assignableUsers.find(u => u.uid === assignment?.assignedToUid);
                      
                      return (
                        <div key={m.id} className="bg-background p-6 rounded-2xl border border-border shadow-xl">
                          <div className="flex justify-between items-center mb-4">
                            <span className={cn(
                              "text-[8px] px-1.5 py-0.5 rounded font-black uppercase tracking-widest",
                              m.round > 0 ? "bg-blue-500/10 text-blue-400" : "bg-orange-500/10 text-orange-400"
                            )}>
                              {getMatchStageName(m)}
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground">MATCH #{m.id}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4 mb-4">
                            <div className="flex-1">
                              <p className="text-xs font-black text-white uppercase truncate">{getPlayerName(m.player1_id)}</p>
                              <p className="text-xl font-black text-yellow-400 mt-1">{displayS1}</p>
                            </div>
                            <div className="text-[10px] font-black text-muted-foreground/30 italic">VS</div>
                            <div className="flex-1 text-right">
                              <p className="text-xs font-black text-white uppercase truncate">{getPlayerName(m.player2_id)}</p>
                              <p className="text-xl font-black text-yellow-400 mt-1">{displayS2}</p>
                            </div>
                          </div>
                          
                          {assignment?.feedback && (
                            <div className="mb-4 p-3 bg-white/5 rounded-xl border border-white/5">
                              <div className="flex items-center gap-2 mb-1">
                                <MessageSquare size={10} className="text-primary" />
                                <span className="text-[8px] font-black text-muted-foreground uppercase tracking-widest">Referee Feedback</span>
                              </div>
                              <p className="text-[10px] text-white/80 leading-relaxed italic">"{assignment.feedback}"</p>
                            </div>
                          )}

                          <div className="pt-4 border-t border-border flex justify-between items-center">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 bg-card rounded-full flex items-center justify-center border border-border">
                                <User size={12} className="text-muted-foreground" />
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-muted-foreground">{referee?.username || 'Unknown Ref'}</span>
                                {getRefereeLabel(assignment?.assignedToUid || '')}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <button 
                                onClick={() => handleReopenMatch(m.id.toString())}
                                className="text-[10px] font-black text-yellow-400 hover:text-yellow-300 uppercase tracking-widest flex items-center gap-1"
                              >
                                <RefreshCw size={10} />
                                Reopen
                              </button>
                              <span className="text-[10px] font-mono text-muted-foreground">
                                {assignment?.timestamp instanceof Timestamp ? assignment.timestamp.toDate().toLocaleDateString() : ''}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {(!tournament || tournament.matches.filter(m => m.state === 'complete').length === 0) && (
                      <div className="col-span-full py-12 text-center text-muted-foreground italic">
                        No completed matches yet.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* User Management Modal */}
        <AnimatePresence>
          {isUserModalOpen && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsUserModalOpen(false)}
                className="absolute inset-0 bg-background/80 backdrop-blur-sm"
              />
              <motion.div 
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                className="relative bg-card border border-border rounded-[32px] p-8 w-full max-w-md shadow-2xl"
              >
                <h3 className="text-2xl font-black text-white mb-6 uppercase tracking-tight">
                  {editingUser ? 'Edit User' : 'Create New User'}
                </h3>
                <form onSubmit={editingUser ? handleUpdateUser : handleCreateUser} className="space-y-4">
                  {authError && (
                    <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-4 flex items-start gap-3">
                      <AlertCircle className="text-destructive shrink-0" size={18} />
                      <p className="text-xs text-destructive font-medium leading-relaxed">{authError}</p>
                    </div>
                  )}
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-2 block">Username</label>
                    <input 
                      type="text" 
                      value={editingUser ? editingUser.username : newUserForm.username}
                      onChange={(e) => editingUser 
                        ? setEditingUser({...editingUser, username: e.target.value})
                        : setNewUserForm({...newUserForm, username: e.target.value})
                      }
                      className="w-full bg-background border border-border rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50"
                      placeholder="Username"
                      required
                    />
                  </div>
                  {!editingUser && (
                    <div>
                      <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-2 block">Password</label>
                      <input 
                        type="password" 
                        value={newUserForm.password}
                        onChange={(e) => setNewUserForm({...newUserForm, password: e.target.value})}
                        className="w-full bg-background border border-border rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50"
                        placeholder="Password"
                        required
                      />
                    </div>
                  )}
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-2 block">Role</label>
                    <select 
                      value={editingUser ? editingUser.role : newUserForm.role}
                      onChange={(e) => {
                        const newRole = e.target.value;
                        const defaultPerms = getRolePermissions(newRole, customRoles);
                        if (editingUser) {
                          setEditingUser({...editingUser, role: newRole, permissions: defaultPerms});
                        } else {
                          setNewUserForm({...newUserForm, role: newRole, permissions: defaultPerms});
                        }
                      }}
                      className="w-full bg-background border border-border rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50"
                    >
                      <option value="referee">Referee</option>
                      <option value="admin">Admin (OPS)</option>
                      {customRoles.map(role => (
                        <option key={role.id} value={role.name}>{role.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Permissions Section */}
                  <div className="pt-2">
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-4 block">Override Permissions</label>
                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { id: 'can_ref_matches', label: 'Ref Matches' },
                        { id: 'can_assign_matches', label: 'Assign' },
                        { id: 'can_view_logs', label: 'Logs' },
                        { id: 'can_manage_users', label: 'Users' }
                      ].map(perm => (
                        <label key={perm.id} className="flex items-center gap-2 p-2 bg-background rounded-lg border border-border cursor-pointer hover:border-primary/50 transition-colors">
                          <input 
                            type="checkbox"
                            checked={editingUser 
                              ? (editingUser.permissions?.[perm.id as keyof UserProfile['permissions']] || false)
                              : (newUserForm.permissions?.[perm.id as keyof UserProfile['permissions']] || false)
                            }
                            onChange={(e) => {
                              const checked = e.target.checked;
                              if (editingUser) {
                                setEditingUser({
                                  ...editingUser, 
                                  permissions: { ...(editingUser.permissions || getRolePermissions(editingUser.role, customRoles)), [perm.id]: checked }
                                });
                              } else {
                                setNewUserForm({
                                  ...newUserForm, 
                                  permissions: { ...newUserForm.permissions, [perm.id]: checked }
                                });
                              }
                            }}
                            className="w-4 h-4 rounded border-border text-primary focus:ring-primary/50"
                          />
                          <span className="text-[10px] font-bold text-white uppercase">{perm.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button 
                      type="button"
                      onClick={() => setIsUserModalOpen(false)}
                      className="flex-1 bg-background hover:bg-card border border-border text-white px-6 py-3 rounded-xl font-bold transition-all"
                    >
                      Cancel
                    </button>
                    <button 
                      type="submit"
                      disabled={isLoggingIn}
                      className="flex-1 bg-primary hover:bg-primary/80 text-white px-6 py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-2"
                    >
                      {isLoggingIn ? <RefreshCw className="animate-spin" size={18} /> : <Check size={18} />}
                      {editingUser ? 'Update' : 'Create'}
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}

          {isRoleModalOpen && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="absolute inset-0 bg-background/80 backdrop-blur-sm"
                onClick={() => setIsRoleModalOpen(false)}
              />
              <motion.div 
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                className="relative w-full max-w-lg bg-card border border-border rounded-[40px] p-8 shadow-2xl overflow-hidden"
              >
                <h3 className="text-2xl font-black text-white mb-6 uppercase tracking-tight">
                  {editingRole ? 'Edit Custom Role' : 'Create Custom Role'}
                </h3>
                <div className="space-y-6">
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-2 block">Role Name</label>
                    <input 
                      type="text" 
                      value={newRoleForm.name}
                      onChange={(e) => setNewRoleForm({...newRoleForm, name: e.target.value})}
                      className="w-full bg-background border border-border rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50"
                      placeholder="e.g. Temp Referee"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-2 block">Description</label>
                    <textarea 
                      value={newRoleForm.description}
                      onChange={(e) => setNewRoleForm({...newRoleForm, description: e.target.value})}
                      className="w-full bg-background border border-border rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50 min-h-[100px]"
                      placeholder="What can this role do?"
                    />
                  </div>
                  
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold block">Permissions</label>
                      <button 
                        onClick={() => setNewRoleForm({
                          ...newRoleForm,
                          permissions: {
                            can_manage_users: false,
                            can_assign_matches: false,
                            can_view_logs: false,
                            can_ref_matches: false
                          }
                        })}
                        className="text-[10px] uppercase tracking-widest text-primary hover:text-primary/80 font-bold transition-colors"
                      >
                        Clear All
                      </button>
                    </div>
                    <div className="space-y-3">
                      <label className="flex items-center justify-between p-3 bg-background rounded-xl border border-border cursor-pointer hover:border-primary/50 transition-colors">
                        <span className="text-sm font-bold text-white">Manage Users</span>
                        <input 
                          type="checkbox"
                          checked={newRoleForm.permissions.can_manage_users}
                          onChange={(e) => setNewRoleForm({
                            ...newRoleForm, 
                            permissions: { ...newRoleForm.permissions, can_manage_users: e.target.checked }
                          })}
                          className="w-5 h-5 rounded border-border text-primary focus:ring-primary/50"
                        />
                      </label>
                      <label className="flex items-center justify-between p-3 bg-background rounded-xl border border-border cursor-pointer hover:border-primary/50 transition-colors">
                        <span className="text-sm font-bold text-white">Assign Matches</span>
                        <input 
                          type="checkbox"
                          checked={newRoleForm.permissions.can_assign_matches}
                          onChange={(e) => setNewRoleForm({
                            ...newRoleForm, 
                            permissions: { ...newRoleForm.permissions, can_assign_matches: e.target.checked }
                          })}
                          className="w-5 h-5 rounded border-border text-primary focus:ring-primary/50"
                        />
                      </label>
                      <label className="flex items-center justify-between p-3 bg-background rounded-xl border border-border cursor-pointer hover:border-primary/50 transition-colors">
                        <span className="text-sm font-bold text-white">View Logs</span>
                        <input 
                          type="checkbox"
                          checked={newRoleForm.permissions.can_view_logs}
                          onChange={(e) => setNewRoleForm({
                            ...newRoleForm, 
                            permissions: { ...newRoleForm.permissions, can_view_logs: e.target.checked }
                          })}
                          className="w-5 h-5 rounded border-border text-primary focus:ring-primary/50"
                        />
                      </label>
                      <label className="flex items-center justify-between p-3 bg-background rounded-xl border border-border cursor-pointer hover:border-primary/50 transition-colors">
                        <span className="text-sm font-bold text-white">Ref Matches</span>
                        <input 
                          type="checkbox"
                          checked={newRoleForm.permissions.can_ref_matches}
                          onChange={(e) => setNewRoleForm({
                            ...newRoleForm, 
                            permissions: { ...newRoleForm.permissions, can_ref_matches: e.target.checked }
                          })}
                          className="w-5 h-5 rounded border-border text-primary focus:ring-primary/50"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button 
                      onClick={() => setIsRoleModalOpen(false)}
                      className="flex-1 bg-background hover:bg-card border border-border text-white px-6 py-3 rounded-xl font-bold transition-all"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={handleSaveRole}
                      className="flex-1 bg-primary hover:bg-primary/80 text-white px-6 py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-2"
                    >
                      <Check size={18} />
                      {editingRole ? 'Update Role' : 'Create Role'}
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}

          {showDiscordConfirm && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowDiscordConfirm(false)}
                className="absolute inset-0 bg-background/80 backdrop-blur-sm"
              />
              <motion.div 
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                className="relative bg-card border border-border rounded-[32px] p-8 w-full max-w-md shadow-2xl"
              >
                <div className="flex flex-col items-center text-center">
                  <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mb-6">
                    <LayoutDashboard className="text-primary" size={32} />
                  </div>
                  <h3 className="text-2xl font-black text-white mb-2 uppercase tracking-tight">Confirm Post</h3>
                  <p className="text-muted-foreground mb-8 text-sm">
                    Are you sure you want to post the <span className="text-white font-bold">{discordExportOptions.mode === 'current' ? 'Current Tournament' : 'Overall Standings'}</span> to Discord?
                  </p>
                  
                  <div className="flex gap-3 w-full">
                    <button 
                      onClick={() => setShowDiscordConfirm(false)}
                      className="flex-1 bg-background hover:bg-card border border-border text-white px-6 py-3 rounded-xl font-bold transition-all"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={confirmPostToDiscord}
                      className="flex-1 bg-primary hover:bg-primary/80 text-white px-6 py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-2"
                    >
                      Post Now
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}

          {isDeleteModalOpen && userToDelete && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsDeleteModalOpen(false)}
                className="absolute inset-0 bg-background/80 backdrop-blur-sm"
              />
              <motion.div 
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                className="relative bg-card border border-border rounded-[32px] p-8 w-full max-w-md shadow-2xl"
              >
                <div className="flex flex-col items-center text-center">
                  <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center mb-6">
                    <Trash2 className="text-red-500" size={32} />
                  </div>
                  <h3 className="text-2xl font-black text-white mb-2 uppercase tracking-tight">Delete User?</h3>
                  <p className="text-muted-foreground mb-8 text-sm">
                    Are you sure you want to delete <span className="text-white font-bold">{userToDelete.username}</span>? This action cannot be undone.
                  </p>
                  
                  <div className="flex gap-3 w-full">
                    <button 
                      onClick={() => setIsDeleteModalOpen(false)}
                      className="flex-1 bg-background hover:bg-card border border-border text-white px-6 py-3 rounded-xl font-bold transition-all"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={() => handleDeleteUser(userToDelete.uid)}
                      className="flex-1 bg-red-500 hover:bg-red-600 text-white px-6 py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-2"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Settings Modal */}
        <AnimatePresence>
          {isSettingsOpen && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsSettingsOpen(false)}
                className="absolute inset-0 bg-background/80 backdrop-blur-sm"
              />
              <motion.div 
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                className="relative bg-card border border-border rounded-[32px] p-8 w-full max-w-md shadow-2xl overflow-hidden"
              >
                {/* Header */}
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-primary/20 rounded-xl">
                      <Settings className="text-primary" size={24} />
                    </div>
                    <h3 className="text-2xl font-black text-white uppercase tracking-tight">System Settings</h3>
                  </div>
                  <button 
                    onClick={() => setIsSettingsOpen(false)}
                    className="p-2 hover:bg-white/5 rounded-full text-muted-foreground hover:text-white transition-all"
                  >
                    <X size={24} />
                  </button>
                </div>

                <div className="space-y-6">
                  {/* User Profile Section */}
                  <div className="bg-white/5 rounded-2xl p-4 border border-white/5">
                    <div className="flex items-center gap-4 mb-4">
                      <div className="w-12 h-12 bg-primary/20 rounded-full flex items-center justify-center text-primary font-black text-xl">
                        {userProfile?.username?.charAt(0).toUpperCase() || 'U'}
                      </div>
                      <div>
                        <h4 className="text-white font-bold">{userProfile?.username || 'User'}</h4>
                        <p className="text-xs text-muted-foreground">{userProfile?.email || 'No email'}</p>
                      </div>
                      <div className="ml-auto">
                        <span className="px-2 py-1 bg-primary/10 text-primary text-[10px] font-black rounded uppercase tracking-widest">
                          {userProfile?.role || 'User'}
                        </span>
                      </div>
                    </div>
                    <button 
                      onClick={() => {
                        setIsSettingsOpen(false);
                        handleLogout();
                      }}
                      className="w-full flex items-center justify-center gap-2 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-500 rounded-xl text-sm font-bold transition-all"
                    >
                      <LogOut size={16} />
                      Sign Out
                    </button>
                  </div>

                  {/* System Status Section */}
                  <div className="space-y-3">
                    <h4 className="text-[10px] font-black text-muted-foreground uppercase tracking-widest px-1">System Status</h4>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white/5 rounded-xl p-3 border border-white/5 flex items-center gap-3">
                        <div className="p-2 bg-green-500/10 rounded-lg">
                          <Database className="text-green-500" size={16} />
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground font-bold uppercase">Database</p>
                          <p className="text-xs text-white font-bold">Connected</p>
                        </div>
                      </div>
                      <div className="bg-white/5 rounded-xl p-3 border border-white/5 flex items-center gap-3">
                        <div className="p-2 bg-blue-500/10 rounded-lg">
                          <Globe className="text-blue-500" size={16} />
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground font-bold uppercase">WP API</p>
                          <p className="text-xs text-white font-bold">Online</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Admin Quick Links */}
                  {userProfile?.role === 'admin' && (
                    <div className="space-y-3">
                      <h4 className="text-[10px] font-black text-muted-foreground uppercase tracking-widest px-1">Admin Quick Links</h4>
                      <div className="grid grid-cols-1 gap-2">
                        <button 
                          onClick={() => {
                            setViewMode('OPS');
                            setOpsTab('USERS');
                            setIsSettingsOpen(false);
                          }}
                          className="flex items-center justify-between p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/5 transition-all group"
                        >
                          <div className="flex items-center gap-3">
                            <Users size={16} className="text-muted-foreground group-hover:text-primary transition-colors" />
                            <span className="text-sm font-bold text-white">Manage Users</span>
                          </div>
                          <ChevronRight size={16} className="text-muted-foreground" />
                        </button>
                        <button 
                          onClick={() => {
                            setViewMode('OPS');
                            setOpsTab('TOURNAMENTS');
                            setIsSettingsOpen(false);
                          }}
                          className="flex items-center justify-between p-3 bg-white/5 hover:bg-white/10 rounded-xl border border-white/5 transition-all group"
                        >
                          <div className="flex items-center gap-3">
                            <Trophy size={16} className="text-muted-foreground group-hover:text-primary transition-colors" />
                            <span className="text-sm font-bold text-white">Tournaments</span>
                          </div>
                          <ChevronRight size={16} className="text-muted-foreground" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* App Info */}
                  <div className="pt-4 border-t border-white/5 text-center">
                    <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest">Clash Stats Pro v1.2.0</p>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Generic Confirm Modal */}
        <AnimatePresence>
          {confirmModal.isOpen && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
              <motion.div
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                className="relative bg-card border border-border rounded-[32px] p-8 w-full max-w-md shadow-2xl"
              >
                <div className="flex flex-col items-center text-center">
                  <div className={cn(
                    "w-16 h-16 rounded-2xl flex items-center justify-center mb-6",
                    confirmModal.variant === 'danger' ? "bg-red-500/10" : "bg-primary/10"
                  )}>
                    {confirmModal.variant === 'danger' ? (
                      <Trash2 className="text-red-500" size={32} />
                    ) : (
                      <CheckCircle2 className="text-primary" size={32} />
                    )}
                  </div>
                  <h3 className="text-2xl font-black text-white mb-2 uppercase tracking-tight">{confirmModal.title}</h3>
                  <p className="text-muted-foreground mb-8 text-sm">
                    {confirmModal.message}
                  </p>
                  
                  <div className="flex gap-3 w-full">
                    <button 
                      onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                      className="flex-1 bg-background hover:bg-card border border-border text-white px-6 py-3 rounded-xl font-bold transition-all"
                    >
                      {confirmModal.cancelText || 'Cancel'}
                    </button>
                    <button 
                      onClick={confirmModal.onConfirm}
                      className={cn(
                        "flex-1 text-white px-6 py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-2",
                        confirmModal.variant === 'danger' ? "bg-red-500 hover:bg-red-600" : "bg-primary hover:bg-primary/80"
                      )}
                    >
                      {confirmModal.confirmText || 'Confirm'}
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}

function ScoreButton({ label, pts, onClick, variant = 'blue', className }: { label: string, pts: number, onClick: () => void, variant?: 'blue' | 'red', className?: string }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "relative py-2 px-1 sm:py-3 sm:px-2 rounded-xl sm:rounded-2xl border-2 font-black transition-all flex flex-col items-center justify-center gap-0.5 sm:gap-1 group overflow-hidden w-full h-full min-h-[44px] sm:min-h-[60px] md:min-h-[80px] touch-none",
        variant === 'blue' 
          ? "border-primary/30 text-primary bg-primary/5 hover:bg-primary/20 hover:border-primary/60 shadow-lg shadow-primary/10" 
          : "border-red-500/30 text-red-500 bg-red-500/5 hover:bg-red-500/20 hover:border-red-500/60 shadow-lg shadow-red-500/10",
        className
      )}
    >
      <span className="text-[7px] sm:text-[9px] md:text-[10px] uppercase tracking-widest leading-none">{label}</span>
      <span className="text-sm sm:text-lg md:text-2xl font-black leading-none">+{pts}</span>
      <div className={cn(
        "absolute bottom-0 left-0 w-full h-1 transition-all duration-300 scale-x-0 group-hover:scale-x-100",
        variant === 'blue' ? "bg-primary shadow-[0_0_10px_rgba(168,85,247,0.8)]" : "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]"
      )} />
    </button>
  );
}
