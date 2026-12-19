import {getApps, initializeApp} from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const BOOTSTRAPPED_ADMIN_EMAIL = 'linhteteducation@gmail.com';
export const SECOND_BOOTSTRAPPED_ADMIN_EMAIL = 'linhtetitservice@gmail.com';

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({prompt: 'select_account'});

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.body.readonly',
  'https://www.googleapis.com/auth/forms.responses.readonly',
] as const;

const driveProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_WORKSPACE_SCOPES) {
  driveProvider.addScope(scope);
}
driveProvider.setCustomParameters({prompt: 'consent select_account'});

// In-memory cache ONLY for Google Drive OAuth access token (never localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let isSigningIn = false;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let firestoreQuotaExceeded = false;
const quotaListeners = new Set<(exceeded: boolean) => void>();

export function isFirestoreQuotaError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error && 'code' in error
      ? String((error as {code?: unknown}).code || '').toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  return (
    code === 'resource-exhausted' ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('resource-exhausted')
  );
}

export function subscribeFirestoreQuotaExceeded(
  listener: (exceeded: boolean) => void,
) {
  quotaListeners.add(listener);
  listener(firestoreQuotaExceeded);
  return () => {
    quotaListeners.delete(listener);
  };
}

function markFirestoreQuotaExceeded() {
  if (firestoreQuotaExceeded) return;
  firestoreQuotaExceeded = true;
  console.warn(
    'Firestore daily read quota exceeded. Live listeners paused until quota resets tomorrow or billing is upgraded.',
  );
  quotaListeners.forEach((listener) => listener(true));
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  if (isFirestoreQuotaError(error)) {
    markFirestoreQuotaExceeded();
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function handleSnapshotError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): void {
  if (isFirestoreQuotaError(error)) {
    markFirestoreQuotaExceeded();
    return;
  }
  handleFirestoreError(error, operationType, path);
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      markFirestoreQuotaExceeded();
      return;
    }
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function initFirebaseAuth(
  onUserChange: (user: User | null, accessToken: string | null) => void,
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedDriveAccessToken = null;
      onUserChange(null, null);
      return;
    }
    if (!isSigningIn) {
      onUserChange(user, cachedDriveAccessToken);
    }
  });
}

export async function signInWithGoogleBasic(): Promise<{user: User}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, basicGoogleProvider);
    return {user: result.user};
  } finally {
    isSigningIn = false;
  }
}

export async function signInAdminWithGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive access token could not be retrieved.');
    }
    cachedDriveAccessToken = credential.accessToken;
    return {user: result.user, accessToken: cachedDriveAccessToken};
  } finally {
    isSigningIn = false;
  }
}

export function formatGoogleSignInError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('popup-closed-by-user') || lower.includes('cancelled-popup-request')) {
    return 'Google ဝင်ရောက်သည့် ဝင်းဒိုးကို ပိတ်လိုက်ပါသည်။ ထပ်မံကြိုးစားပါ။';
  }
  if (lower.includes('popup-blocked')) {
    return 'Browser က Pop-up Window ကို ပိတ်ဆို့ထားပါသည်။ Pop-up ခွင့်ပြုပြီး ထပ်မံကြိုးစားပါ။';
  }
  if (lower.includes('unauthorized-domain')) {
    return 'လက်ရှိ Domain ကို Firebase Authentication -> Authorized domains ထဲတွင် မထည့်ရသေးပါ။';
  }
  if (
    lower.includes('access_denied') ||
    lower.includes('verification') ||
    lower.includes('403')
  ) {
    return 'Google OAuth Consent Screen သည် Testing အဆင့်တွင် ရှိနေသေးသောကြောင့် ခွင့်ပြုထားသော Test User Gmail များသာ ဝင်ရောက်နိုင်ပါသည်။ Google Cloud Console > OAuth consent screen တွင် ဤ Gmail ကို Test users ထဲထည့်ပါ သို့မဟုတ် Publish App ပြုလုပ်ပါ။';
  }
  return msg || 'Google Sign-In မအောင်မြင်ပါ။ ထပ်မံကြိုးစားပါ။';
}

export function getCachedDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export async function signOutAdmin(): Promise<void> {
  cachedDriveAccessToken = null;
  await signOut(auth);
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  const normalizedEmail = (user.email || '').trim().toLowerCase();
  if (
    normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
    normalizedEmail === SECOND_BOOTSTRAPPED_ADMIN_EMAIL
  ) {
    return true;
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) return true;
    if (normalizedEmail) {
      const inviteSnap = await getDoc(doc(db, 'adminInvites', normalizedEmail));
      if (inviteSnap.exists()) return true;
    }
    return false;
  } catch {
    return false;
  }
}
