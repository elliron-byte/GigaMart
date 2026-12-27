import {
  User,
  createUserWithEmailAndPassword,
  deleteUser,
  getAdditionalUserInfo,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../../firebase';
import { AccentTheme, OrderRecord, TransactionRecord, UserProfile } from '../types';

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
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

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (Firestore client is offline).');
      return false;
    }
    // Permission error on test/connection still confirms Firestore server reachability
    return true;
  }
}

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export const ACCOUNT_NOT_REGISTERED_CODE = 'ACCOUNT_NOT_REGISTERED';

export async function signInWithGoogleAccount(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signInWithGoogleIfRegistered(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  const info = getAdditionalUserInfo(cred);
  const existingSettings = await loadCloudUserSettings(cred.user.uid);
  if (!existingSettings) {
    if (info?.isNewUser) {
      await deleteUser(cred.user).catch(() => signOut(auth));
    } else {
      await signOut(auth).catch(() => undefined);
    }
    throw new Error(ACCOUNT_NOT_REGISTERED_CODE);
  }
  return cred.user;
}

export async function signInWithEmailAccount(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function createAccountWithEmail({
  name,
  email,
  password,
}: {
  name: string;
  email: string;
  password: string;
}): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const trimmedName = name.trim().slice(0, 100);
  if (trimmedName) {
    await updateProfile(cred.user, { displayName: trimmedName }).catch(() => undefined);
  }
  return cred.user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutFirebaseAccount(): Promise<void> {
  await signOut(auth);
}

export function formatFirebaseAuthError(err: unknown, fallback = 'Authentication failed.'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password. Please check your details and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Google sign-in is blocked because "${host}" is not listed in Firebase Authorized Domains. Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled yet in Firebase Console → Authentication → Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Firebase. Check your internet connection.';
    default:
      if (err instanceof Error && err.message === ACCOUNT_NOT_REGISTERED_CODE) {
        return 'No account found for this Google email. Please create an account first before signing in with Google.';
      }
      if (err instanceof Error && err.message) {
        return err.message;
      }
      return fallback;
  }
}

export interface CloudUserSettings {
  name: string;
  email: string;
  phone: string;
  greetingStyle: 'twi' | 'english';
  theme: AccentTheme;
}

const VALID_THEMES = new Set<AccentTheme>([
  'gold',
  'pink',
  'rose',
  'crimson',
  'orange',
  'purple',
  'indigo',
  'ocean',
  'cyan',
  'teal',
  'emerald',
  'lime',
]);

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export async function loadCloudUserSettings(uid: string): Promise<CloudUserSettings | null> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || currentUid !== uid) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const rawTheme = String(data.theme ?? 'gold') as AccentTheme;
    return {
      name: String(data.name ?? '').slice(0, 100),
      email: String(data.email ?? '').slice(0, 160),
      phone: String(data.phone ?? '').slice(0, 20),
      greetingStyle: data.greetingStyle === 'english' ? 'english' : 'twi',
      theme: VALID_THEMES.has(rawTheme) ? rawTheme : 'gold',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudUserSettings(
  uid: string,
  profile: UserProfile,
  theme: AccentTheme
): Promise<void> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || currentUid !== uid) return;
  const docRef = doc(db, 'users', uid);
  const path = `users/${uid}`;
  try {
    const existing = await getDoc(docRef);
    const basePayload = {
      ownerId: uid,
      name: String(profile.name || '').trim().slice(0, 100) || 'User',
      email: String(profile.email || '').trim().slice(0, 160),
      phone: String(profile.phone || '').replace(/\D/g, '').slice(0, 15),
      greetingStyle: profile.greetingStyle === 'english' ? 'english' : 'twi',
      theme: VALID_THEMES.has(theme) ? theme : 'gold',
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await setDoc(docRef, basePayload, { merge: true });
    } else {
      await setDoc(docRef, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudOrders(uid: string): Promise<OrderRecord[]> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || currentUid !== uid) return [];
  const path = `users/${uid}/orders`;
  try {
    const q = query(collection(db, 'users', uid, 'orders'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: String(data.orderId ?? d.id),
          network: (String(data.network ?? 'MTN') as OrderRecord['network']),
          planLabel: String(data.planLabel ?? ''),
          recipient: String(data.recipient ?? '—'),
          gb: Number(data.gb ?? 0),
          amount: Number(data.amount ?? 0),
          status: (String(data.status ?? 'Pending') as OrderRecord['status']),
          createdAt: String(data.createdAtIso ?? new Date().toISOString()),
          updatedAt: data.updatedAtIso ? String(data.updatedAtIso) : undefined,
          source: (String(data.source ?? 'Single') as OrderRecord['source']),
          orderReference: data.orderReference ? String(data.orderReference) : undefined,
          purchaseId: data.purchaseId ? String(data.purchaseId) : undefined,
          transactionReference: data.transactionReference
            ? String(data.transactionReference)
            : undefined,
          paystackReference: data.paystackReference ? String(data.paystackReference) : undefined,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudOrder(uid: string, order: OrderRecord): Promise<void> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || currentUid !== uid) return;
  const docId = sanitizeDocId(order.orderReference || order.id);
  const path = `users/${uid}/orders/${docId}`;
  try {
    const createdAtMs = Number.isFinite(Date.parse(order.createdAt))
      ? Date.parse(order.createdAt)
      : Date.now();
    await setDoc(
      doc(db, 'users', uid, 'orders', docId),
      {
        ownerId: uid,
        orderId: String(order.id).slice(0, 120),
        network: String(order.network).slice(0, 24),
        planLabel: String(order.planLabel).slice(0, 60),
        recipient: String(order.recipient).slice(0, 24),
        gb: Number.isFinite(order.gb) ? order.gb : 0,
        amount: Number.isFinite(order.amount) ? order.amount : 0,
        status: String(order.status).slice(0, 24),
        source: String(order.source).slice(0, 24),
        orderReference: String(order.orderReference || '').slice(0, 120),
        purchaseId: String(order.purchaseId || '').slice(0, 120),
        transactionReference: String(order.transactionReference || '').slice(0, 120),
        paystackReference: String(order.paystackReference || '').slice(0, 120),
        createdAtIso: String(order.createdAt).slice(0, 40),
        updatedAtIso: String(order.updatedAt || order.createdAt).slice(0, 40),
        createdAtMs,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudTransactions(uid: string): Promise<TransactionRecord[]> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || currentUid !== uid) return [];
  const path = `users/${uid}/transactions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'transactions'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: String(data.txId ?? d.id),
          type: (String(data.type ?? 'order') as TransactionRecord['type']),
          method: String(data.method ?? ''),
          description: String(data.description ?? ''),
          amount: Number(data.amount ?? 0),
          balanceAfter: Number(data.balanceAfter ?? 0),
          createdAt: String(data.createdAtIso ?? new Date().toISOString()),
          reference: String(data.reference ?? d.id),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudTransaction(uid: string, tx: TransactionRecord): Promise<void> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || currentUid !== uid) return;
  const docId = sanitizeDocId(tx.reference || tx.id);
  const path = `users/${uid}/transactions/${docId}`;
  try {
    const createdAtMs = Number.isFinite(Date.parse(tx.createdAt))
      ? Date.parse(tx.createdAt)
      : Date.now();
    await setDoc(
      doc(db, 'users', uid, 'transactions', docId),
      {
        ownerId: uid,
        txId: String(tx.id).slice(0, 120),
        type: String(tx.type).slice(0, 24),
        method: String(tx.method).slice(0, 60),
        description: String(tx.description).slice(0, 200),
        amount: Number.isFinite(tx.amount) ? tx.amount : 0,
        balanceAfter: Number.isFinite(tx.balanceAfter) ? tx.balanceAfter : 0,
        reference: String(tx.reference || tx.id).slice(0, 120),
        createdAtIso: String(tx.createdAt).slice(0, 40),
        createdAtMs,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
