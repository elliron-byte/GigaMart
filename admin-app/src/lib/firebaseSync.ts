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
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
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
  createdAtIso?: string;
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
    const rawCreated = data.createdAt as { toDate?: () => Date } | string | undefined;
    let createdAtIso: string | undefined;
    if (rawCreated && typeof rawCreated === 'object' && typeof rawCreated.toDate === 'function') {
      createdAtIso = rawCreated.toDate().toISOString();
    } else if (typeof rawCreated === 'string' && rawCreated.trim()) {
      const parsed = Date.parse(rawCreated);
      if (Number.isFinite(parsed) && parsed > 0) {
        createdAtIso = new Date(parsed).toISOString();
      }
    }
    return {
      name: String(data.name ?? '').slice(0, 100),
      email: String(data.email ?? '').slice(0, 160),
      phone: String(data.phone ?? '').slice(0, 20),
      greetingStyle: data.greetingStyle === 'english' ? 'english' : 'twi',
      theme: VALID_THEMES.has(rawTheme) ? rawTheme : 'gold',
      createdAtIso,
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

/* -------------------------------------------------------------------------- */
/*  Admin Panel, Global Pricing & Persistent Support Chat (Firestore Live)    */
/* -------------------------------------------------------------------------- */

export interface FirebaseOpResult<T = void> {
  ok: boolean;
  data?: T;
  permissionDenied?: boolean;
  error?: string;
}

export interface GlobalPricingSnapshot {
  bundlePrices: Record<string, number>;
  checkerPrices: Record<string, number>;
  updatedBy?: string;
}

export interface FirebaseSupportThread {
  accountId: string;
  ownerId: string;
  name: string;
  email: string;
  phone: string;
  lastMessage: string;
  lastSender: 'user' | 'admin';
  unreadForAdmin: number;
  messageCount: number;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface FirebaseSupportMessage {
  id: string;
  accountId: string;
  from: 'user' | 'admin';
  senderUid: string;
  text: string;
  createdAt: string;
  createdAtMs: number;
}

export interface FirebaseAdminAccountSummary {
  accountId: string;
  name: string;
  email: string;
  phone: string;
  isVip?: boolean;
  createdAt: string;
  lastSeenAt: string;
  totalDeposited: number;
  totalGbSold: number;
  totalSpent: number;
  ordersCount: number;
  messagesCount: number;
  unreadMessagesCount: number;
}

export interface FirebaseAdminAccountDetail extends FirebaseAdminAccountSummary {
  orders: (OrderRecord & { docId: string })[];
  transactions: TransactionRecord[];
  messages: FirebaseSupportMessage[];
}

export interface FirebaseRecentlyDeletedAccount {
  accountId: string;
  name: string;
  email: string;
  phone: string;
  isVip: boolean;
  deletedAtIso: string;
  deletedAtMs: number;
  expiresAtMs: number;
  ordersCount: number;
  transactionsCount: number;
  totalDeposited: number;
  totalGbSold: number;
  messagesCount: number;
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
  return code === 'permission-denied' || msg.toLowerCase().includes('insufficient permissions');
}

function formatFsError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function isSafeDocId(raw: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(raw);
}

const ALLOWED_ORDER_STATUSES = new Set<string>([
  'Pending',
  'Processing',
  'Waiting',
  'Delivered',
  'Completed',
  'Failed',
  'Refunded',
  'Cancelled',
]);

function normalizeOrderStatus(raw: string): OrderRecord['status'] {
  return (ALLOWED_ORDER_STATUSES.has(raw) ? raw : 'Pending') as OrderRecord['status'];
}

export function getCurrentFirebaseUid(): string | null {
  return auth.currentUser?.uid ?? null;
}

export function getCurrentFirebaseEmail(): string | null {
  return auth.currentUser?.email ?? null;
}

export async function checkIsFirebaseAdmin(uid?: string | null): Promise<boolean> {
  const targetUid = uid ?? auth.currentUser?.uid;
  if (!targetUid || !isSafeDocId(targetUid)) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', targetUid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function subscribeGlobalPricing(
  onUpdate: (pricing: GlobalPricingSnapshot) => void,
  onError?: (err: unknown) => void
): () => void {
  const docRef = doc(db, 'appConfig', 'pricing');
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate({ bundlePrices: {}, checkerPrices: {} });
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const rawBundles =
        data.bundlePrices && typeof data.bundlePrices === 'object'
          ? (data.bundlePrices as Record<string, unknown>)
          : {};
      const rawCheckers =
        data.checkerPrices && typeof data.checkerPrices === 'object'
          ? (data.checkerPrices as Record<string, unknown>)
          : {};

      const bundlePrices: Record<string, number> = {};
      for (const [k, v] of Object.entries(rawBundles)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0 && n <= 100_000) {
          bundlePrices[k] = Number(n.toFixed(2));
        }
      }
      const checkerPrices: Record<string, number> = {};
      for (const [k, v] of Object.entries(rawCheckers)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0 && n <= 100_000) {
          checkerPrices[k] = Number(n.toFixed(2));
        }
      }
      onUpdate({
        bundlePrices,
        checkerPrices,
        updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
      });
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function saveGlobalPricingToFirebase(params: {
  bundlePrices: Record<string, number>;
  checkerPrices: Record<string, number>;
}): Promise<FirebaseOpResult> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    return { ok: false, error: 'Sign in with your Firebase admin account first.' };
  }
  const isValidMapKey = (key: string) => {
    const trimmed = key.trim().slice(0, 40);
    return Boolean(trimmed) && !(trimmed.startsWith('__') && trimmed.endsWith('__'));
  };
  const bundlePrices: Record<string, number> = {};
  for (const [k, v] of Object.entries(params.bundlePrices)) {
    const n = Number(v);
    if (isValidMapKey(k) && Number.isFinite(n) && n > 0 && n <= 100_000) {
      bundlePrices[k.trim().slice(0, 40)] = Number(n.toFixed(2));
    }
  }
  const checkerPrices: Record<string, number> = {};
  for (const [k, v] of Object.entries(params.checkerPrices)) {
    const n = Number(v);
    if (isValidMapKey(k) && Number.isFinite(n) && n > 0 && n <= 100_000) {
      checkerPrices[k.trim().slice(0, 40)] = Number(n.toFixed(2));
    }
  }
  try {
    await setDoc(doc(db, 'appConfig', 'pricing'), {
      bundlePrices,
      checkerPrices,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not save global pricing to Firebase.'),
    };
  }
}

export async function loadGlobalPricingFromFirebase(): Promise<FirebaseOpResult<GlobalPricingSnapshot>> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'pricing'));
    if (!snap.exists()) {
      return { ok: true, data: { bundlePrices: {}, checkerPrices: {} } };
    }
    const data = snap.data() as Record<string, unknown>;
    const rawBundles =
      data.bundlePrices && typeof data.bundlePrices === 'object'
        ? (data.bundlePrices as Record<string, unknown>)
        : {};
    const rawCheckers =
      data.checkerPrices && typeof data.checkerPrices === 'object'
        ? (data.checkerPrices as Record<string, unknown>)
        : {};
    const bundlePrices: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawBundles)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) bundlePrices[k] = Number(n.toFixed(2));
    }
    const checkerPrices: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawCheckers)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) checkerPrices[k] = Number(n.toFixed(2));
    }
    return { ok: true, data: { bundlePrices, checkerPrices } };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not read global pricing from Firebase.'),
    };
  }
}

export interface NetworkAvailabilitySnapshot {
  MTN: boolean;
  ATigo: boolean;
  Telecel: boolean;
  updatedBy?: string;
  updatedAtIso?: string;
}

export const DEFAULT_NETWORK_AVAILABILITY: NetworkAvailabilitySnapshot = {
  MTN: true,
  ATigo: true,
  Telecel: true,
};

function parseNetworkAvailabilityDoc(
  data: Record<string, unknown> | undefined
): NetworkAvailabilitySnapshot {
  if (!data) return { ...DEFAULT_NETWORK_AVAILABILITY };
  return {
    MTN: data.MTN !== false,
    ATigo: data.ATigo !== false,
    Telecel: data.Telecel !== false,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
    updatedAtIso: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : undefined,
  };
}

export function subscribeNetworkAvailability(
  onUpdate: (availability: NetworkAvailabilitySnapshot) => void,
  onError?: (err: unknown) => void
): () => void {
  const docRef = doc(db, 'appConfig', 'availability');
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate({ ...DEFAULT_NETWORK_AVAILABILITY });
        return;
      }
      onUpdate(parseNetworkAvailabilityDoc(snap.data() as Record<string, unknown>));
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function loadNetworkAvailabilityFromFirebase(): Promise<
  FirebaseOpResult<NetworkAvailabilitySnapshot>
> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'availability'));
    if (!snap.exists()) {
      return { ok: true, data: { ...DEFAULT_NETWORK_AVAILABILITY } };
    }
    return {
      ok: true,
      data: parseNetworkAvailabilityDoc(snap.data() as Record<string, unknown>),
    };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not read network availability from Firebase.'),
    };
  }
}

export async function saveNetworkAvailabilityToFirebase(params: {
  MTN: boolean;
  ATigo: boolean;
  Telecel: boolean;
}): Promise<FirebaseOpResult<NetworkAvailabilitySnapshot>> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    return { ok: false, error: 'Sign in with your Firebase admin account first.' };
  }
  const updatedAtIso = new Date().toISOString();
  const payload = {
    MTN: Boolean(params.MTN),
    ATigo: Boolean(params.ATigo),
    Telecel: Boolean(params.Telecel),
    updatedBy: uid,
    updatedAtIso,
  };
  try {
    await setDoc(doc(db, 'appConfig', 'availability'), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return { ok: true, data: payload };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not save network availability to Firebase.'),
    };
  }
}

export function subscribeOwnOrders(
  uid: string,
  onUpdate: (orders: OrderRecord[]) => void
): () => void {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !isSafeDocId(uid)) {
    return () => undefined;
  }
  const q = query(
    collection(db, 'users', uid, 'orders'),
    where('ownerId', '==', uid),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const orders = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: String(data.orderId ?? d.id),
            network: String(data.network ?? 'MTN') as OrderRecord['network'],
            planLabel: String(data.planLabel ?? ''),
            recipient: String(data.recipient ?? '—'),
            gb: Number(data.gb ?? 0),
            amount: Number(data.amount ?? 0),
            status: normalizeOrderStatus(String(data.status ?? 'Pending')),
            createdAt: String(data.createdAtIso ?? new Date().toISOString()),
            updatedAt: data.updatedAtIso ? String(data.updatedAtIso) : undefined,
            source: String(data.source ?? 'Single') as OrderRecord['source'],
            orderReference: data.orderReference ? String(data.orderReference) : undefined,
            purchaseId: data.purchaseId ? String(data.purchaseId) : undefined,
            transactionReference: data.transactionReference
              ? String(data.transactionReference)
              : undefined,
            paystackReference: data.paystackReference
              ? String(data.paystackReference)
              : undefined,
          };
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onUpdate(orders);
    },
    (err) => {
      console.error('Orders live listener error:', err);
    }
  );
}

export function subscribeSupportMessages(
  accountId: string,
  onUpdate: (messages: FirebaseSupportMessage[]) => void,
  onError?: (info: { permissionDenied: boolean; error: string }) => void
): () => void {
  const safeId = sanitizeDocId(accountId);
  if (!auth.currentUser || !safeId) {
    return () => undefined;
  }
  const q = query(
    collection(db, 'supportThreads', safeId, 'messages'),
    orderBy('createdAtMs', 'asc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const msgs: FirebaseSupportMessage[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: String(data.messageId ?? d.id),
          accountId: String(data.accountId ?? safeId),
          from: data.sender === 'admin' ? 'admin' : 'user',
          senderUid: String(data.senderUid ?? ''),
          text: String(data.text ?? ''),
          createdAt: String(data.createdAtIso ?? new Date().toISOString()),
          createdAtMs: Number(data.createdAtMs ?? 0),
        };
      });
      onUpdate(msgs);
    },
    (err) => {
      onError?.({
        permissionDenied: isPermissionDeniedError(err),
        error: formatFsError(err, 'Could not load live messages from Firebase.'),
      });
    }
  );
}

export async function sendSupportMessageToFirebase(params: {
  accountId: string;
  sender: 'user' | 'admin';
  text: string;
  name?: string;
  email?: string;
  phone?: string;
}): Promise<FirebaseOpResult<FirebaseSupportMessage>> {
  const uid = auth.currentUser?.uid;
  const safeAccountId = sanitizeDocId(params.accountId);
  const cleanText = String(params.text || '').trim().slice(0, 1500);
  if (!uid || !safeAccountId || !cleanText) {
    return { ok: false, error: 'Cannot send empty message.' };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const messageId = `msg_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
  const threadRef = doc(db, 'supportThreads', safeAccountId);
  const msgRef = doc(db, 'supportThreads', safeAccountId, 'messages', messageId);

  try {
    const existingSnap = await getDoc(threadRef).catch(() => null);
    const prevData =
      existingSnap && existingSnap.exists()
        ? (existingSnap.data() as Record<string, unknown>)
        : null;
    const prevCount = Number(prevData?.messageCount ?? 0);
    const prevUnread = Number(prevData?.unreadForAdmin ?? 0);

    const threadPayload = {
      accountId: safeAccountId,
      ownerId: safeAccountId,
      name:
        String(params.name || prevData?.name || 'Customer').trim().slice(0, 100) ||
        'Customer',
      email: String(params.email ?? prevData?.email ?? '').trim().slice(0, 160),
      phone: String(params.phone ?? prevData?.phone ?? '').trim().slice(0, 24),
      lastMessage: cleanText.slice(0, 1000),
      lastSender: params.sender,
      unreadForAdmin:
        params.sender === 'user' ? Math.min(10_000, prevUnread + 1) : 0,
      messageCount: Math.min(100_000, prevCount + 1),
      createdAtIso: String(prevData?.createdAtIso ?? nowIso).slice(0, 40),
      updatedAtIso: nowIso,
      updatedAt: serverTimestamp(),
    };

    const msgPayload = {
      messageId,
      accountId: safeAccountId,
      sender: params.sender,
      senderUid: uid,
      text: cleanText,
      createdAtIso: nowIso,
      createdAtMs: nowMs,
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(threadRef, threadPayload, { merge: Boolean(prevData) });
    batch.set(msgRef, msgPayload);
    await batch.commit();

    return {
      ok: true,
      data: {
        id: messageId,
        accountId: safeAccountId,
        from: params.sender,
        senderUid: uid,
        text: cleanText,
        createdAt: nowIso,
        createdAtMs: nowMs,
      },
    };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not save message to Firebase.'),
    };
  }
}

export function subscribeAllSupportThreads(
  onUpdate: (threads: FirebaseSupportThread[]) => void,
  onError?: (info: { permissionDenied: boolean; error: string }) => void
): () => void {
  if (!auth.currentUser) return () => undefined;
  const q = query(collection(db, 'supportThreads'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const threads: FirebaseSupportThread[] = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            accountId: String(data.accountId ?? d.id),
            ownerId: String(data.ownerId ?? d.id),
            name: String(data.name ?? 'Customer'),
            email: String(data.email ?? ''),
            phone: String(data.phone ?? ''),
            lastMessage: String(data.lastMessage ?? ''),
            lastSender: (data.lastSender === 'admin' ? 'admin' : 'user') as 'user' | 'admin',
            unreadForAdmin: Number(data.unreadForAdmin ?? 0),
            messageCount: Number(data.messageCount ?? 0),
            createdAtIso: String(data.createdAtIso ?? new Date().toISOString()),
            updatedAtIso: String(data.updatedAtIso ?? new Date().toISOString()),
          };
        })
        .sort((a, b) => Date.parse(b.updatedAtIso) - Date.parse(a.updatedAtIso));
      onUpdate(threads);
    },
    (err) => {
      onError?.({
        permissionDenied: isPermissionDeniedError(err),
        error: formatFsError(err, 'Could not load customer messages from Firebase.'),
      });
    }
  );
}

export async function markSupportThreadReadInFirebase(accountId: string): Promise<void> {
  const safeId = sanitizeDocId(accountId);
  if (!auth.currentUser || !safeId) return;
  try {
    await updateDoc(doc(db, 'supportThreads', safeId), {
      unreadForAdmin: 0,
      updatedAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if rules aren't published yet
  }
}

export async function clearSupportThreadInFirebase(
  accountId: string
): Promise<FirebaseOpResult> {
  const safeId = sanitizeDocId(accountId);
  if (!auth.currentUser || !safeId) {
    return { ok: false, error: 'Invalid chat thread ID.' };
  }
  try {
    const msgsCol = collection(db, 'supportThreads', safeId, 'messages');
    while (true) {
      const snap = await getDocs(query(msgsCol, limit(400)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      for (const msgDoc of snap.docs) {
        batch.delete(msgDoc.ref);
      }
      await batch.commit();
      if (snap.docs.length < 400) break;
    }
    await deleteDoc(doc(db, 'supportThreads', safeId));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not clear chat thread from Firebase.'),
    };
  }
}

async function deleteSubcollectionDocs(pathSegments: [string, ...string[]]): Promise<void> {
  const colRef = collection(db, ...pathSegments);
  while (true) {
    const snap = await getDocs(query(colRef, limit(400)));
    if (snap.empty) break;
    const batch = writeBatch(db);
    for (const itemDoc of snap.docs) {
      batch.delete(itemDoc.ref);
    }
    await batch.commit();
    if (snap.docs.length < 400) break;
  }
}

const RETENTION_48H_MS = 48 * 60 * 60 * 1000;

async function writeBatchedPayloads(
  items: Array<{ refPath: [string, ...string[]]; data: Record<string, unknown> }>
): Promise<void> {
  for (let i = 0; i < items.length; i += 350) {
    const chunk = items.slice(i, i + 350);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const [first, ...rest] = item.refPath;
      batch.set(doc(db, first, ...rest), item.data);
    }
    await batch.commit();
  }
}

export async function setFirebaseAccountVip(
  accountId: string,
  isVip: boolean,
  fallbackProfile?: { name?: string; email?: string; phone?: string }
): Promise<FirebaseOpResult<{ accountId: string; isVip: boolean }>> {
  const safeId = sanitizeDocId(accountId);
  if (!auth.currentUser || !safeId) {
    return { ok: false, error: 'Sign in with your Firebase admin account first.' };
  }
  try {
    const userRef = doc(db, 'users', safeId);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      await updateDoc(userRef, {
        isVip: Boolean(isVip),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, {
        ownerId: safeId,
        name: String(fallbackProfile?.name || 'Customer').trim().slice(0, 100) || 'Customer',
        email: String(fallbackProfile?.email || '').trim().slice(0, 160),
        phone: String(fallbackProfile?.phone || '').replace(/\D/g, '').slice(0, 15),
        greetingStyle: 'english',
        theme: 'gold',
        isVip: Boolean(isVip),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { ok: true, data: { accountId: safeId, isVip: Boolean(isVip) } };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not update VIP status in Firebase.'),
    };
  }
}

export async function permanentlyDeleteAccountFromFirebase(
  accountId: string
): Promise<FirebaseOpResult> {
  const safeId = sanitizeDocId(accountId);
  if (!auth.currentUser || !safeId) {
    return { ok: false, error: 'Invalid account ID.' };
  }
  try {
    await deleteSubcollectionDocs(['recentlyDeleted', safeId, 'orders']).catch(() => undefined);
    await deleteSubcollectionDocs(['recentlyDeleted', safeId, 'transactions']).catch(() => undefined);
    await deleteSubcollectionDocs(['recentlyDeleted', safeId, 'messages']).catch(() => undefined);
    await deleteDoc(doc(db, 'recentlyDeleted', safeId));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not permanently delete account from Firebase.'),
    };
  }
}

export async function deleteFirebaseAccount(accountId: string): Promise<FirebaseOpResult> {
  const uid = auth.currentUser?.uid;
  const safeId = sanitizeDocId(accountId);
  if (!uid || !safeId) {
    return { ok: false, error: 'Invalid account ID.' };
  }
  try {
    const [userSnap, ordersSnap, txSnap, threadSnap, msgsSnap] = await Promise.all([
      getDoc(doc(db, 'users', safeId)),
      getDocs(query(collection(db, 'users', safeId, 'orders'), limit(400))).catch(() => null),
      getDocs(query(collection(db, 'users', safeId, 'transactions'), limit(400))).catch(() => null),
      getDoc(doc(db, 'supportThreads', safeId)).catch(() => null),
      getDocs(query(collection(db, 'supportThreads', safeId, 'messages'), limit(400))).catch(() => null),
    ]);

    const userData = userSnap.exists() ? (userSnap.data() as Record<string, unknown>) : null;
    const threadData =
      threadSnap && threadSnap.exists() ? (threadSnap.data() as Record<string, unknown>) : null;

    if (userData || threadData) {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAtMs = nowMs + RETENTION_48H_MS;

      let totalDeposited = 0;
      let totalGbSold = 0;
      const orderPayloads: Array<{ refPath: [string, ...string[]]; data: Record<string, unknown> }> = [];
      if (ordersSnap) {
        for (const od of ordersSnap.docs) {
          const o = od.data() as Record<string, unknown>;
          const st = String(o.status ?? 'Pending');
          const stLower = st.toLowerCase();
          if (stLower !== 'failed' && stLower !== 'cancelled' && stLower !== 'refunded') {
            totalGbSold += Number(o.gb ?? 0);
          }
          const createdAtMs =
            Number(o.createdAtMs) > 0
              ? Number(o.createdAtMs)
              : Date.parse(String(o.createdAtIso || '')) || nowMs;
          const netRaw = String(o.network ?? 'MTN');
          const net = ['MTN', 'ATigo', 'Telecel', 'Checkers'].includes(netRaw) ? netRaw : 'MTN';
          const status = ALLOWED_ORDER_STATUSES.has(st) ? st : 'Pending';
          const cleanOrder: Record<string, unknown> = {
            ownerId: safeId,
            orderId: String(o.orderId ?? od.id).slice(0, 120) || od.id,
            network: net,
            recipient: String(o.recipient ?? '—').slice(0, 24) || '—',
            amount: Math.max(0, Number(o.amount ?? 0)),
            status,
            createdAtMs,
            updatedAt: serverTimestamp(),
          };
          if (o.planLabel) cleanOrder.planLabel = String(o.planLabel).slice(0, 60);
          if (typeof o.gb === 'number' && Number.isFinite(o.gb)) cleanOrder.gb = Math.max(0, o.gb);
          if (o.source) cleanOrder.source = String(o.source).slice(0, 24);
          if (o.orderReference) cleanOrder.orderReference = String(o.orderReference).slice(0, 120);
          if (o.purchaseId) cleanOrder.purchaseId = String(o.purchaseId).slice(0, 120);
          if (o.transactionReference) cleanOrder.transactionReference = String(o.transactionReference).slice(0, 120);
          if (o.paystackReference) cleanOrder.paystackReference = String(o.paystackReference).slice(0, 120);
          if (o.createdAtIso) cleanOrder.createdAtIso = String(o.createdAtIso).slice(0, 40);
          if (o.updatedAtIso) cleanOrder.updatedAtIso = String(o.updatedAtIso).slice(0, 40);
          orderPayloads.push({
            refPath: ['recentlyDeleted', safeId, 'orders', sanitizeDocId(od.id)],
            data: cleanOrder,
          });
        }
      }

      const txPayloads: Array<{ refPath: [string, ...string[]]; data: Record<string, unknown> }> = [];
      if (txSnap) {
        for (const td of txSnap.docs) {
          const t = td.data() as Record<string, unknown>;
          const rawType = String(t.type ?? 'order').toLowerCase();
          const txType = ['deposit', 'order', 'refund', 'withdrawal'].includes(rawType)
            ? rawType
            : 'order';
          const amt = Math.max(0, Number(t.amount ?? 0));
          if (txType === 'deposit') totalDeposited += amt;
          const createdAtMs =
            Number(t.createdAtMs) > 0
              ? Number(t.createdAtMs)
              : Date.parse(String(t.createdAtIso || '')) || nowMs;
          const cleanTx: Record<string, unknown> = {
            ownerId: safeId,
            txId: String(t.txId ?? td.id).slice(0, 120) || td.id,
            type: txType,
            amount: amt,
            reference: String(t.reference ?? td.id).slice(0, 120) || td.id,
            createdAtMs,
            updatedAt: serverTimestamp(),
          };
          if (t.method) cleanTx.method = String(t.method).slice(0, 60);
          if (t.description) cleanTx.description = String(t.description).slice(0, 200);
          if (typeof t.balanceAfter === 'number' && Number.isFinite(t.balanceAfter)) {
            cleanTx.balanceAfter = Math.max(0, t.balanceAfter);
          }
          if (t.createdAtIso) cleanTx.createdAtIso = String(t.createdAtIso).slice(0, 40);
          txPayloads.push({
            refPath: ['recentlyDeleted', safeId, 'transactions', sanitizeDocId(td.id)],
            data: cleanTx,
          });
        }
      }

      const msgPayloads: Array<{ refPath: [string, ...string[]]; data: Record<string, unknown> }> = [];
      if (msgsSnap) {
        for (const md of msgsSnap.docs) {
          const m = md.data() as Record<string, unknown>;
          const text = String(m.text ?? '').trim().slice(0, 1500);
          if (!text) continue;
          const createdAtMs =
            Number(m.createdAtMs) > 0
              ? Number(m.createdAtMs)
              : Date.parse(String(m.createdAtIso || '')) || nowMs;
          msgPayloads.push({
            refPath: ['recentlyDeleted', safeId, 'messages', sanitizeDocId(md.id)],
            data: {
              messageId: String(m.messageId ?? md.id).slice(0, 120) || md.id,
              accountId: safeId,
              sender: m.sender === 'admin' ? 'admin' : 'user',
              senderUid: String(m.senderUid ?? safeId).slice(0, 128) || safeId,
              text,
              createdAtIso: String(m.createdAtIso ?? nowIso).slice(0, 40),
              createdAtMs,
              updatedAt: serverTimestamp(),
            },
          });
        }
      }

      const createdAtRaw = userData?.createdAt as { toDate?: () => Date } | string | undefined;
      let originalCreatedAtIso = '';
      if (createdAtRaw && typeof createdAtRaw === 'object' && typeof createdAtRaw.toDate === 'function') {
        originalCreatedAtIso = createdAtRaw.toDate().toISOString().slice(0, 40);
      } else if (typeof createdAtRaw === 'string') {
        originalCreatedAtIso = createdAtRaw.slice(0, 40);
      }

      const rawTheme = String(userData?.theme ?? 'gold') as AccentTheme;
      const cleanAvatarId =
        typeof userData?.avatarId === 'string' ? userData.avatarId.trim().slice(0, 40) : '';
      const archiveDoc: Record<string, unknown> = {
        accountId: safeId,
        ownerId: safeId,
        name: String(userData?.name ?? threadData?.name ?? 'Customer').trim().slice(0, 100) || 'Customer',
        email: String(userData?.email ?? threadData?.email ?? '').slice(0, 160),
        phone: String(userData?.phone ?? threadData?.phone ?? '').slice(0, 24),
        greetingStyle: userData?.greetingStyle === 'english' ? 'english' : 'twi',
        theme: VALID_THEMES.has(rawTheme) ? rawTheme : 'gold',
        isVip: userData?.isVip === true,
        ...(cleanAvatarId ? { avatarId: cleanAvatarId } : {}),
        deletedAtIso: nowIso,
        deletedAtMs: nowMs,
        expiresAtMs,
        ordersCount: orderPayloads.length,
        transactionsCount: txPayloads.length,
        totalDeposited: Number(totalDeposited.toFixed(2)),
        totalGbSold: Number(totalGbSold.toFixed(2)),
        messagesCount: msgPayloads.length,
        deletedBy: uid,
        updatedAt: serverTimestamp(),
      };
      if (originalCreatedAtIso) archiveDoc.originalCreatedAtIso = originalCreatedAtIso;
      if (threadData) {
        archiveDoc.supportThreadLastMessage = String(threadData.lastMessage ?? '').slice(0, 1000);
        archiveDoc.supportThreadLastSender = threadData.lastSender === 'admin' ? 'admin' : 'user';
        archiveDoc.supportThreadUnreadForAdmin = Math.max(0, Number(threadData.unreadForAdmin ?? 0));
        if (threadData.createdAtIso) {
          archiveDoc.supportThreadCreatedAtIso = String(threadData.createdAtIso).slice(0, 40);
        }
        if (threadData.updatedAtIso) {
          archiveDoc.supportThreadUpdatedAtIso = String(threadData.updatedAtIso).slice(0, 40);
        }
      }

      try {
        await setDoc(doc(db, 'recentlyDeleted', safeId), archiveDoc);
      } catch (archiveErr) {
        if ('avatarId' in archiveDoc && isPermissionDeniedError(archiveErr)) {
          const fallbackArchive = { ...archiveDoc };
          delete fallbackArchive.avatarId;
          await setDoc(doc(db, 'recentlyDeleted', safeId), fallbackArchive);
        } else {
          throw archiveErr;
        }
      }
      await writeBatchedPayloads([...orderPayloads, ...txPayloads, ...msgPayloads]);
    }

    await deleteSubcollectionDocs(['users', safeId, 'orders']);
    await deleteSubcollectionDocs(['users', safeId, 'transactions']);
    await deleteSubcollectionDocs(['supportThreads', safeId, 'messages']).catch(() => undefined);
    await deleteDoc(doc(db, 'supportThreads', safeId)).catch(() => undefined);
    await deleteDoc(doc(db, 'users', safeId));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not move account to Recently Deleted.'),
    };
  }
}

export async function loadRecentlyDeletedFromFirebase(): Promise<
  FirebaseOpResult<FirebaseRecentlyDeletedAccount[]>
> {
  if (!auth.currentUser) {
    return { ok: false, error: 'Sign in with your Firebase account first.' };
  }
  try {
    const snap = await getDocs(query(collection(db, 'recentlyDeleted'), limit(150)));
    const nowMs = Date.now();
    const active: FirebaseRecentlyDeletedAccount[] = [];
    const expiredIds: string[] = [];

    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const expiresAtMs = Number(data.expiresAtMs ?? 0);
      if (!Number.isFinite(expiresAtMs) || nowMs >= expiresAtMs) {
        expiredIds.push(d.id);
        continue;
      }
      active.push({
        accountId: String(data.accountId ?? d.id),
        name: String(data.name ?? 'Customer'),
        email: String(data.email ?? ''),
        phone: String(data.phone ?? ''),
        isVip: data.isVip === true,
        deletedAtIso: String(data.deletedAtIso ?? new Date().toISOString()),
        deletedAtMs: Number(data.deletedAtMs ?? 0),
        expiresAtMs,
        ordersCount: Number(data.ordersCount ?? 0),
        transactionsCount: Number(data.transactionsCount ?? 0),
        totalDeposited: Number(data.totalDeposited ?? 0),
        totalGbSold: Number(data.totalGbSold ?? 0),
        messagesCount: Number(data.messagesCount ?? 0),
      });
    }

    if (expiredIds.length > 0) {
      void Promise.all(expiredIds.map((id) => permanentlyDeleteAccountFromFirebase(id)));
    }

    active.sort((a, b) => b.deletedAtMs - a.deletedAtMs);
    return { ok: true, data: active };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not load Recently Deleted accounts from Firebase.'),
    };
  }
}

export async function restoreDeletedAccountFromFirebase(
  accountId: string
): Promise<FirebaseOpResult> {
  const safeId = sanitizeDocId(accountId);
  if (!auth.currentUser || !safeId) {
    return { ok: false, error: 'Invalid account ID.' };
  }
  try {
    const archiveSnap = await getDoc(doc(db, 'recentlyDeleted', safeId));
    if (!archiveSnap.exists()) {
      return { ok: false, error: 'This account is no longer in Recently Deleted.' };
    }
    const data = archiveSnap.data() as Record<string, unknown>;
    const expiresAtMs = Number(data.expiresAtMs ?? 0);
    if (!Number.isFinite(expiresAtMs) || Date.now() >= expiresAtMs) {
      await permanentlyDeleteAccountFromFirebase(safeId).catch(() => undefined);
      return { ok: false, error: '48-hour recovery window has expired and this account was purged.' };
    }

    const rawTheme = String(data.theme ?? 'gold') as AccentTheme;
    const restoredAvatarId =
      typeof data.avatarId === 'string' ? data.avatarId.trim().slice(0, 40) : '';
    const restoredUserPayload: Record<string, unknown> = {
      ownerId: safeId,
      name: String(data.name ?? 'Customer').slice(0, 100) || 'Customer',
      email: String(data.email ?? '').slice(0, 160),
      phone: String(data.phone ?? '').replace(/\D/g, '').slice(0, 15),
      greetingStyle: data.greetingStyle === 'english' ? 'english' : 'twi',
      theme: VALID_THEMES.has(rawTheme) ? rawTheme : 'gold',
      isVip: data.isVip === true,
      ...(restoredAvatarId ? { avatarId: restoredAvatarId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', safeId), restoredUserPayload);
    } catch (restoreErr) {
      if ('avatarId' in restoredUserPayload && isPermissionDeniedError(restoreErr)) {
        const fallbackUser = { ...restoredUserPayload };
        delete fallbackUser.avatarId;
        await setDoc(doc(db, 'users', safeId), fallbackUser);
      } else {
        throw restoreErr;
      }
    }

    const [ordersSnap, txSnap, msgsSnap] = await Promise.all([
      getDocs(query(collection(db, 'recentlyDeleted', safeId, 'orders'), limit(400))).catch(() => null),
      getDocs(query(collection(db, 'recentlyDeleted', safeId, 'transactions'), limit(400))).catch(() => null),
      getDocs(query(collection(db, 'recentlyDeleted', safeId, 'messages'), limit(400))).catch(() => null),
    ]);

    const restoreWrites: Array<{ refPath: [string, ...string[]]; data: Record<string, unknown> }> = [];
    if (ordersSnap) {
      for (const od of ordersSnap.docs) {
        const o = { ...(od.data() as Record<string, unknown>), ownerId: safeId, updatedAt: serverTimestamp() };
        restoreWrites.push({ refPath: ['users', safeId, 'orders', od.id], data: o });
      }
    }
    if (txSnap) {
      for (const td of txSnap.docs) {
        const t = { ...(td.data() as Record<string, unknown>), ownerId: safeId, updatedAt: serverTimestamp() };
        restoreWrites.push({ refPath: ['users', safeId, 'transactions', td.id], data: t });
      }
    }
    if (restoreWrites.length > 0) {
      await writeBatchedPayloads(restoreWrites);
    }

    const msgDocs = msgsSnap ? msgsSnap.docs : [];
    if (msgDocs.length > 0 || typeof data.supportThreadLastMessage === 'string') {
      await setDoc(doc(db, 'supportThreads', safeId), {
        accountId: safeId,
        ownerId: safeId,
        name: String(data.name ?? 'Customer').slice(0, 100) || 'Customer',
        email: String(data.email ?? '').slice(0, 160),
        phone: String(data.phone ?? '').slice(0, 24),
        lastMessage: String(data.supportThreadLastMessage ?? ''),
        lastSender: data.supportThreadLastSender === 'admin' ? 'admin' : 'user',
        unreadForAdmin: Number(data.supportThreadUnreadForAdmin ?? 0),
        messageCount: msgDocs.length,
        createdAtIso: String(data.supportThreadCreatedAtIso ?? new Date().toISOString()),
        updatedAtIso: String(data.supportThreadUpdatedAtIso ?? new Date().toISOString()),
        updatedAt: serverTimestamp(),
      });
      if (msgDocs.length > 0) {
        await writeBatchedPayloads(
          msgDocs.map((md) => ({
            refPath: ['supportThreads', safeId, 'messages', md.id],
            data: {
              ...(md.data() as Record<string, unknown>),
              accountId: safeId,
              updatedAt: serverTimestamp(),
            },
          }))
        );
      }
    }

    await permanentlyDeleteAccountFromFirebase(safeId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not restore account from Firebase.'),
    };
  }
}

export async function loadAllFirebaseAccounts(): Promise<
  FirebaseOpResult<FirebaseAdminAccountSummary[]>
> {
  if (!auth.currentUser) {
    return { ok: false, error: 'Sign in with your Firebase account first.' };
  }
  try {
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(150)));
    const threadsSnap = await getDocs(query(collection(db, 'supportThreads'), limit(150))).catch(
      () => null
    );

    const threadsByAccount = new Map<string, { messagesCount: number; unread: number }>();
    if (threadsSnap) {
      for (const t of threadsSnap.docs) {
        const d = t.data() as Record<string, unknown>;
        threadsByAccount.set(t.id, {
          messagesCount: Number(d.messageCount ?? 0),
          unread: Number(d.unreadForAdmin ?? 0),
        });
      }
    }

    const summaries: FirebaseAdminAccountSummary[] = await Promise.all(
      usersSnap.docs.map(async (userDoc) => {
        const data = userDoc.data() as Record<string, unknown>;
        const uid = userDoc.id;

        const [ordersSnap, txSnap] = await Promise.all([
          getDocs(query(collection(db, 'users', uid, 'orders'), limit(150))).catch(() => null),
          getDocs(query(collection(db, 'users', uid, 'transactions'), limit(150))).catch(() => null),
        ]);

        let totalGbSold = 0;
        let totalSpent = 0;
        let ordersCount = 0;
        if (ordersSnap) {
          ordersCount = ordersSnap.size;
          for (const od of ordersSnap.docs) {
            const o = od.data() as Record<string, unknown>;
            const st = String(o.status ?? '').toLowerCase();
            if (st !== 'failed' && st !== 'cancelled' && st !== 'refunded') {
              totalGbSold += Number(o.gb ?? 0);
              totalSpent += Number(o.amount ?? 0);
            }
          }
        }

        let totalDeposited = 0;
        if (txSnap) {
          for (const td of txSnap.docs) {
            const tx = td.data() as Record<string, unknown>;
            if (String(tx.type ?? '').toLowerCase() === 'deposit') {
              totalDeposited += Number(tx.amount ?? 0);
            }
          }
        }

        const threadMeta = threadsByAccount.get(uid);
        const updatedAtRaw = data.updatedAt as { toDate?: () => Date } | undefined;
        const createdAtRaw = data.createdAt as { toDate?: () => Date } | undefined;
        const lastSeenAt =
          updatedAtRaw && typeof updatedAtRaw.toDate === 'function'
            ? updatedAtRaw.toDate().toISOString()
            : new Date().toISOString();
        const createdAt =
          createdAtRaw && typeof createdAtRaw.toDate === 'function'
            ? createdAtRaw.toDate().toISOString()
            : lastSeenAt;

        return {
          accountId: uid,
          name: String(data.name ?? 'Customer'),
          email: String(data.email ?? ''),
          phone: String(data.phone ?? ''),
          isVip: data.isVip === true,
          createdAt,
          lastSeenAt,
          totalDeposited: Number(totalDeposited.toFixed(2)),
          totalGbSold: Number(totalGbSold.toFixed(2)),
          totalSpent: Number(totalSpent.toFixed(2)),
          ordersCount,
          messagesCount: threadMeta?.messagesCount ?? 0,
          unreadMessagesCount: threadMeta?.unread ?? 0,
        };
      })
    );

    summaries.sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt));
    return { ok: true, data: summaries };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not load accounts from Firebase.'),
    };
  }
}

export interface FirebaseFlaggedOrderRecord {
  id: string;
  docId: string;
  accountId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  network: string;
  planLabel: string;
  gb: number;
  recipient: string;
  amount: number;
  status: string;
  orderReference: string;
  source: string;
  createdAt: string;
  updatedAt?: string;
  paystackReference?: string;
}

export async function loadAllFlaggedOrdersFromFirebase(): Promise<
  FirebaseOpResult<FirebaseFlaggedOrderRecord[]>
> {
  if (!auth.currentUser) {
    return { ok: false, error: 'Sign in with your Firebase account first.' };
  }
  try {
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(150)));
    const results: FirebaseFlaggedOrderRecord[] = [];
    await Promise.all(
      usersSnap.docs.map(async (userDoc) => {
        const u = userDoc.data() as Record<string, unknown>;
        const uid = userDoc.id;
        const ordersSnap = await getDocs(
          query(collection(db, 'users', uid, 'orders'), limit(150))
        ).catch(() => null);
        if (!ordersSnap) return;
        for (const od of ordersSnap.docs) {
          const o = od.data() as Record<string, unknown>;
          const src = String(o.source ?? '');
          const st = String(o.status ?? '');
          if (src !== 'Flagged' && st !== 'Paused') continue;
          const createdAt = String(o.createdAtIso ?? new Date().toISOString());
          results.push({
            id: String(o.orderId ?? od.id),
            docId: od.id,
            accountId: uid,
            customerName: String(u.name ?? 'Customer'),
            customerEmail: String(u.email ?? ''),
            customerPhone: String(u.phone ?? ''),
            network: String(o.network ?? 'MTN'),
            planLabel: String(o.planLabel ?? `${o.gb ?? 0}GB`),
            gb: Number(o.gb ?? 0),
            recipient: String(o.recipient ?? ''),
            amount: Number(o.amount ?? 0),
            status: st === 'Waiting' ? 'Paused' : st,
            orderReference: String(o.orderReference || o.orderId || od.id),
            source: src || 'Flagged',
            createdAt,
            updatedAt: o.updatedAtIso ? String(o.updatedAtIso) : undefined,
            paystackReference: o.paystackReference ? String(o.paystackReference) : undefined,
          });
        }
      })
    );
    results.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return { ok: true, data: results };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not load flagged orders from Firebase.'),
    };
  }
}

export async function loadFirebaseAccountDetail(
  accountId: string
): Promise<FirebaseOpResult<FirebaseAdminAccountDetail>> {
  const safeId = sanitizeDocId(accountId);
  if (!auth.currentUser || !safeId) {
    return { ok: false, error: 'Invalid account ID.' };
  }
  try {
    const [userSnap, ordersSnap, txSnap, msgsSnap] = await Promise.all([
      getDoc(doc(db, 'users', safeId)),
      getDocs(query(collection(db, 'users', safeId, 'orders'), limit(200))).catch(() => null),
      getDocs(query(collection(db, 'users', safeId, 'transactions'), limit(200))).catch(() => null),
      getDocs(
        query(
          collection(db, 'supportThreads', safeId, 'messages'),
          orderBy('createdAtMs', 'asc'),
          limit(200)
        )
      ).catch(() => null),
    ]);

    const userData = userSnap.exists() ? (userSnap.data() as Record<string, unknown>) : {};
    const orders: (OrderRecord & { docId: string })[] = ordersSnap
      ? ordersSnap.docs
          .map((d) => {
            const o = d.data() as Record<string, unknown>;
            return {
              docId: d.id,
              id: String(o.orderId ?? d.id),
              network: String(o.network ?? 'MTN') as OrderRecord['network'],
              planLabel: String(o.planLabel ?? ''),
              recipient: String(o.recipient ?? '—'),
              gb: Number(o.gb ?? 0),
              amount: Number(o.amount ?? 0),
              status: normalizeOrderStatus(String(o.status ?? 'Pending')),
              createdAt: String(o.createdAtIso ?? new Date().toISOString()),
              updatedAt: o.updatedAtIso ? String(o.updatedAtIso) : undefined,
              source: String(o.source ?? 'Single') as OrderRecord['source'],
              orderReference: o.orderReference ? String(o.orderReference) : undefined,
              purchaseId: o.purchaseId ? String(o.purchaseId) : undefined,
              transactionReference: o.transactionReference
                ? String(o.transactionReference)
                : undefined,
              paystackReference: o.paystackReference ? String(o.paystackReference) : undefined,
            };
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      : [];

    const transactions: TransactionRecord[] = txSnap
      ? txSnap.docs
          .map((d) => {
            const t = d.data() as Record<string, unknown>;
            return {
              id: String(t.txId ?? d.id),
              type: String(t.type ?? 'order') as TransactionRecord['type'],
              method: String(t.method ?? ''),
              description: String(t.description ?? ''),
              amount: Number(t.amount ?? 0),
              balanceAfter: Number(t.balanceAfter ?? 0),
              createdAt: String(t.createdAtIso ?? new Date().toISOString()),
              reference: String(t.reference ?? d.id),
            };
          })
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      : [];

    const messages: FirebaseSupportMessage[] = msgsSnap
      ? msgsSnap.docs.map((d) => {
          const m = d.data() as Record<string, unknown>;
          return {
            id: String(m.messageId ?? d.id),
            accountId: String(m.accountId ?? safeId),
            from: m.sender === 'admin' ? 'admin' : 'user',
            senderUid: String(m.senderUid ?? ''),
            text: String(m.text ?? ''),
            createdAt: String(m.createdAtIso ?? new Date().toISOString()),
            createdAtMs: Number(m.createdAtMs ?? 0),
          };
        })
      : [];

    let totalGbSold = 0;
    let totalSpent = 0;
    for (const o of orders) {
      const st = o.status.toLowerCase();
      if (st !== 'failed' && st !== 'cancelled' && st !== 'refunded') {
        totalGbSold += Number(o.gb ?? 0);
        totalSpent += Number(o.amount ?? 0);
      }
    }
    let totalDeposited = 0;
    for (const t of transactions) {
      if (t.type === 'deposit') totalDeposited += Number(t.amount ?? 0);
    }

    const updatedAtRaw = userData.updatedAt as { toDate?: () => Date } | undefined;
    const createdAtRaw = userData.createdAt as { toDate?: () => Date } | undefined;
    const lastSeenAt =
      updatedAtRaw && typeof updatedAtRaw.toDate === 'function'
        ? updatedAtRaw.toDate().toISOString()
        : new Date().toISOString();
    const createdAt =
      createdAtRaw && typeof createdAtRaw.toDate === 'function'
        ? createdAtRaw.toDate().toISOString()
        : lastSeenAt;

    return {
      ok: true,
      data: {
        accountId: safeId,
        name: String(userData.name ?? 'Customer'),
        email: String(userData.email ?? ''),
        phone: String(userData.phone ?? ''),
        isVip: userData.isVip === true,
        createdAt,
        lastSeenAt,
        totalDeposited: Number(totalDeposited.toFixed(2)),
        totalGbSold: Number(totalGbSold.toFixed(2)),
        totalSpent: Number(totalSpent.toFixed(2)),
        ordersCount: orders.length,
        messagesCount: messages.length,
        unreadMessagesCount: 0,
        orders,
        transactions,
        messages,
      },
    };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not load account details from Firebase.'),
    };
  }
}

export async function updateOrderStatusInFirebase(
  accountId: string,
  orderIdOrRef: string,
  nextStatus: string,
  extra?: { purchaseId?: string; source?: string }
): Promise<FirebaseOpResult> {
  const safeUserId = sanitizeDocId(accountId);
  const safeOrderDocId = sanitizeDocId(orderIdOrRef);
  const normalizedStatus = normalizeOrderStatus(nextStatus);
  if (!auth.currentUser || !safeUserId || !safeOrderDocId) {
    return { ok: false, error: 'Invalid order reference.' };
  }
  try {
    const patch: Record<string, unknown> = {
      status: normalizedStatus,
      updatedAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    };
    if (typeof extra?.purchaseId === 'string' && extra.purchaseId.trim()) {
      patch.purchaseId = extra.purchaseId.trim().slice(0, 120);
    }
    if (typeof extra?.source === 'string' && extra.source.trim()) {
      patch.source = extra.source.trim().slice(0, 24);
    }
    await updateDoc(doc(db, 'users', safeUserId, 'orders', safeOrderDocId), patch);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not update order status in Firebase.'),
    };
  }
}

export interface BroadcastNotification {
  id: string;
  title: string;
  message: string;
  createdBy: string;
  createdAtIso: string;
  createdAtMs: number;
}

export function subscribeBroadcastNotifications(
  onUpdate: (items: BroadcastNotification[]) => void,
  onError?: (errInfo: { permissionDenied: boolean; error: string }) => void
): () => void {
  const q = query(
    collection(db, 'notifications'),
    orderBy('createdAtMs', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: BroadcastNotification[] = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          const createdAtMs = Number(data.createdAtMs ?? 0);
          const createdAtIso =
            typeof data.createdAtIso === 'string' && data.createdAtIso.trim()
              ? data.createdAtIso
              : createdAtMs > 0
              ? new Date(createdAtMs).toISOString()
              : new Date().toISOString();
          return {
            id: String(data.id ?? d.id),
            title: String(data.title ?? '').trim(),
            message: String(data.message ?? '').trim(),
            createdBy: String(data.createdBy ?? ''),
            createdAtIso,
            createdAtMs: createdAtMs > 0 ? createdAtMs : Date.parse(createdAtIso) || Date.now(),
          };
        })
        .filter((item) => item.title.length > 0 && item.message.length > 0)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(list);
    },
    (err) => {
      onError?.({
        permissionDenied: isPermissionDeniedError(err),
        error: formatFsError(err, 'Could not load notifications from Firebase.'),
      });
    }
  );
}

export async function createBroadcastNotificationInFirebase({
  title,
  message,
}: {
  title: string;
  message: string;
}): Promise<FirebaseOpResult<BroadcastNotification>> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) {
    return { ok: false, error: 'Please sign in with your Firebase admin account first.' };
  }
  const cleanTitle = title.trim().slice(0, 120);
  const cleanMessage = message.trim().slice(0, 1500);
  if (!cleanTitle || !cleanMessage) {
    return { ok: false, error: 'Title and message are both required.' };
  }
  const nowMs = Date.now();
  const createdAtIso = new Date(nowMs).toISOString();
  const id = sanitizeDocId(`notif_${nowMs}_${Math.random().toString(36).slice(2, 7)}`);
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      title: cleanTitle,
      message: cleanMessage,
      createdBy: currentUid,
      createdAtIso,
      createdAtMs: nowMs,
      updatedAt: serverTimestamp(),
    });
    return {
      ok: true,
      data: {
        id,
        title: cleanTitle,
        message: cleanMessage,
        createdBy: currentUid,
        createdAtIso,
        createdAtMs: nowMs,
      },
    };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not post notification to Firebase.'),
    };
  }
}

export async function deleteBroadcastNotificationInFirebase(
  notificationId: string
): Promise<FirebaseOpResult> {
  const safeId = sanitizeDocId(notificationId);
  if (!auth.currentUser || !safeId) {
    return { ok: false, error: 'Invalid notification ID.' };
  }
  try {
    await deleteDoc(doc(db, 'notifications', safeId));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not delete notification from Firebase.'),
    };
  }
}

export interface FirebaseSecurityQuestionHash {
  id: string;
  question: string;
  salt: string;
  answerHash: string;
}

export interface FirebaseAdminAuthConfig {
  username: string;
  salt: string;
  passwordHash: string;
  hashAlgo: 'pbkdf2-sha256';
  securityQuestions: FirebaseSecurityQuestionHash[];
  updatedBy: string;
  updatedAtIso: string;
}

export async function loadAdminAuthConfigFromFirebase(): Promise<
  FirebaseOpResult<FirebaseAdminAuthConfig | null>
> {
  if (!auth.currentUser) {
    return { ok: false, error: 'Sign in with your Firebase admin account first.' };
  }
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'adminAuth'));
    if (!snap.exists()) {
      return { ok: true, data: null };
    }
    const data = snap.data() as Record<string, unknown>;
    const username = String(data.username ?? '').trim();
    const salt = String(data.salt ?? '').trim();
    const passwordHash = String(data.passwordHash ?? '').trim();
    const hashAlgo = data.hashAlgo === 'pbkdf2-sha256' ? 'pbkdf2-sha256' : null;
    if (!username || !salt || !passwordHash || !hashAlgo) {
      return { ok: true, data: null };
    }
    const rawQuestions = Array.isArray(data.securityQuestions)
      ? data.securityQuestions
      : [];
    const securityQuestions: FirebaseSecurityQuestionHash[] = rawQuestions
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const id = String(rec.id ?? '').trim();
        const question = String(rec.question ?? '').trim();
        const qSalt = String(rec.salt ?? '').trim();
        const answerHash = String(rec.answerHash ?? '').trim();
        if (!id || !question || !qSalt || !answerHash) return null;
        return { id, question, salt: qSalt, answerHash };
      })
      .filter((q): q is FirebaseSecurityQuestionHash => Boolean(q))
      .slice(0, 5);

    return {
      ok: true,
      data: {
        username,
        salt,
        passwordHash,
        hashAlgo: 'pbkdf2-sha256',
        securityQuestions,
        updatedBy: String(data.updatedBy ?? ''),
        updatedAtIso: String(data.updatedAtIso ?? ''),
      },
    };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not load admin credentials from Firebase.'),
    };
  }
}

export async function saveAdminAuthConfigToFirebase(params: {
  username: string;
  salt: string;
  passwordHash: string;
  securityQuestions: FirebaseSecurityQuestionHash[];
}): Promise<FirebaseOpResult<FirebaseAdminAuthConfig>> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    return { ok: false, error: 'Sign in with your Firebase admin account first.' };
  }
  const username = params.username.trim().slice(0, 64);
  const salt = params.salt.trim().slice(0, 128);
  const passwordHash = params.passwordHash.trim().slice(0, 256);
  if (username.length < 2 || salt.length < 16 || passwordHash.length < 32) {
    return { ok: false, error: 'Invalid admin credential format.' };
  }
  const securityQuestions = params.securityQuestions.slice(0, 5).map((q) => ({
    id: String(q.id).trim().slice(0, 48),
    question: String(q.question).trim().slice(0, 160),
    salt: String(q.salt).trim().slice(0, 128),
    answerHash: String(q.answerHash).trim().slice(0, 256),
  }));
  const updatedAtIso = new Date().toISOString().slice(0, 40);

  try {
    await setDoc(doc(db, 'appConfig', 'adminAuth'), {
      username,
      salt,
      passwordHash,
      hashAlgo: 'pbkdf2-sha256',
      securityQuestions,
      updatedBy: uid,
      updatedAtIso,
      updatedAt: serverTimestamp(),
    });
    return {
      ok: true,
      data: {
        username,
        salt,
        passwordHash,
        hashAlgo: 'pbkdf2-sha256',
        securityQuestions,
        updatedBy: uid,
        updatedAtIso,
      },
    };
  } catch (err) {
    return {
      ok: false,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Could not save admin credentials to Firebase.'),
    };
  }
}

export type VerifiedNetworkName = 'MTN' | 'ATigo' | 'Telecel';

export interface VerifiedNumberRecord {
  id: string;
  phone: string;
  network: VerifiedNetworkName;
  source: 'admin' | 'delivered';
  verifiedAtIso: string;
  verifiedAtMs: number;
  note?: string;
  customerName?: string;
  lastPlan?: string;
  deliveredCount?: number;
}

const VERIFIED_NUMBERS_LOCAL_KEY = 'gigamart_admin_verified_numbers_v1';

function normalizeVerifiedPhone(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('233') && digits.length === 12) return `0${digits.slice(3)}`;
  if (digits.length === 9) return `0${digits}`;
  return digits;
}

function normalizeVerifiedNetwork(raw: unknown): VerifiedNetworkName | null {
  const upper = String(raw ?? '').trim().toUpperCase();
  if (upper === 'MTN' || upper === 'YELLO') return 'MTN';
  if (upper === 'ATIGO' || upper === 'AT_PREMIUM' || upper === 'AT') return 'ATigo';
  if (upper === 'TELECEL' || upper === 'VOD' || upper === 'VODAFONE') return 'Telecel';
  return null;
}

function makeVerifiedId(network: VerifiedNetworkName, phone: string): string {
  return `${network}_${phone}`;
}

function loadLocalVerifiedNumbers(): VerifiedNumberRecord[] {
  try {
    const raw = localStorage.getItem(VERIFIED_NUMBERS_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is VerifiedNumberRecord =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.phone === 'string' &&
        /^0\d{9}$/.test(item.phone) &&
        (item.network === 'MTN' || item.network === 'ATigo' || item.network === 'Telecel')
    );
  } catch {
    return [];
  }
}

function saveLocalVerifiedNumbers(items: VerifiedNumberRecord[]): void {
  try {
    localStorage.setItem(VERIFIED_NUMBERS_LOCAL_KEY, JSON.stringify(items.slice(0, 500)));
  } catch {
    // Ignore localStorage quota errors
  }
}

export async function loadVerifiedNumbersFromFirebase(): Promise<{
  items: VerifiedNumberRecord[];
  permissionDenied: boolean;
}> {
  const localManual = loadLocalVerifiedNumbers();
  const merged = new Map<string, VerifiedNumberRecord>();

  for (const item of localManual) {
    merged.set(item.id, item);
  }

  let permissionDenied = false;

  if (!auth.currentUser) {
    return {
      items: Array.from(merged.values()).sort((a, b) => b.verifiedAtMs - a.verifiedAtMs),
      permissionDenied: false,
    };
  }

  // 1. Load admin-verified entries stored in Firestore (graceful if rules not yet published)
  try {
    const snap = await getDocs(query(collection(db, 'verifiedNumbers'), limit(300)));
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const phone = normalizeVerifiedPhone(data.phone);
      const network = normalizeVerifiedNetwork(data.network);
      if (!network || !/^0\d{9}$/.test(phone)) continue;
      const id = makeVerifiedId(network, phone);
      const verifiedAtMs = Number(data.verifiedAtMs ?? 0) || Date.now();
      const verifiedAtIso = String(
        data.verifiedAtIso || new Date(verifiedAtMs).toISOString()
      );
      merged.set(id, {
        id,
        phone,
        network,
        source: data.source === 'delivered' ? 'delivered' : 'admin',
        note: data.note ? String(data.note) : undefined,
        customerName: data.customerName ? String(data.customerName) : undefined,
        lastPlan: data.lastPlan ? String(data.lastPlan) : undefined,
        verifiedAtIso,
        verifiedAtMs,
      });
    }
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      permissionDenied = true;
    }
  }

  // 2. Auto-discover delivered customer order numbers from users/{uid}/orders
  try {
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(150)));
    await Promise.all(
      usersSnap.docs.map(async (userDoc) => {
        const uData = userDoc.data() as Record<string, unknown>;
        const customerName = String(uData.name ?? '').trim() || undefined;
        const ordersSnap = await getDocs(
          query(collection(db, 'users', userDoc.id, 'orders'), limit(200))
        ).catch(() => null);
        if (!ordersSnap) return;

        for (const od of ordersSnap.docs) {
          const o = od.data() as Record<string, unknown>;
          const st = String(o.status ?? '').trim().toLowerCase();
          if (st !== 'delivered' && st !== 'completed') continue;
          const phone = normalizeVerifiedPhone(o.recipient);
          const network = normalizeVerifiedNetwork(o.network);
          if (!network || !/^0\d{9}$/.test(phone)) continue;

          const id = makeVerifiedId(network, phone);
          const tsIso = String(
            o.updatedAtIso || o.createdAtIso || new Date().toISOString()
          );
          const tsMs = Date.parse(tsIso) || Number(o.createdAtMs ?? 0) || Date.now();
          const lastPlan = String(o.planLabel || (o.gb ? `${o.gb}GB` : '') || '').trim() || undefined;

          const existing = merged.get(id);
          if (!existing) {
            merged.set(id, {
              id,
              phone,
              network,
              source: 'delivered',
              verifiedAtIso: tsIso,
              verifiedAtMs: tsMs,
              customerName,
              lastPlan,
              deliveredCount: 1,
            });
          } else {
            const nextCount = (existing.deliveredCount ?? (existing.source === 'delivered' ? 1 : 0)) + 1;
            const newer = tsMs >= existing.verifiedAtMs;
            merged.set(id, {
              ...existing,
              source: existing.source === 'admin' ? 'admin' : 'delivered',
              deliveredCount: nextCount,
              customerName: existing.customerName || customerName,
              lastPlan: newer && lastPlan ? lastPlan : existing.lastPlan || lastPlan,
              verifiedAtIso: newer ? tsIso : existing.verifiedAtIso,
              verifiedAtMs: newer ? tsMs : existing.verifiedAtMs,
            });
          }
        }
      })
    );
  } catch {
    // Non-fatal if accounts list unavailable
  }

  return {
    items: Array.from(merged.values()).sort((a, b) => b.verifiedAtMs - a.verifiedAtMs),
    permissionDenied,
  };
}

export async function saveVerifiedNumberInFirebase(params: {
  phone: string;
  network: VerifiedNetworkName;
  note?: string;
}): Promise<FirebaseOpResult<VerifiedNumberRecord>> {
  const phone = normalizeVerifiedPhone(params.phone);
  if (!/^0\d{9}$/.test(phone)) {
    return { ok: false, error: 'Enter a valid 10-digit Ghanaian phone number.' };
  }
  const id = makeVerifiedId(params.network, phone);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cleanNote = params.note?.trim().slice(0, 240);

  const record: VerifiedNumberRecord = {
    id,
    phone,
    network: params.network,
    source: 'admin',
    verifiedAtIso: nowIso,
    verifiedAtMs: nowMs,
    ...(cleanNote ? { note: cleanNote } : {}),
  };

  // Always cache locally so admin sees it right away
  const existingLocal = loadLocalVerifiedNumbers().filter((item) => item.id !== id);
  saveLocalVerifiedNumbers([record, ...existingLocal]);

  const uid = auth.currentUser?.uid;
  if (!uid) {
    return { ok: true, data: record };
  }

  try {
    await setDoc(doc(db, 'verifiedNumbers', id), {
      id,
      phone,
      network: params.network,
      verifiedBy: uid,
      source: 'admin',
      ...(cleanNote ? { note: cleanNote } : {}),
      verifiedAtIso: nowIso,
      verifiedAtMs: nowMs,
      updatedAt: serverTimestamp(),
    });
    return { ok: true, data: record };
  } catch (err) {
    return {
      ok: true,
      data: record,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Saved locally; publish firestore.rules to sync across devices.'),
    };
  }
}

export async function deleteVerifiedNumberFromFirebase(id: string): Promise<FirebaseOpResult> {
  const nextLocal = loadLocalVerifiedNumbers().filter((item) => item.id !== id);
  saveLocalVerifiedNumbers(nextLocal);

  if (!auth.currentUser || !isSafeDocId(id)) {
    return { ok: true };
  }

  try {
    await deleteDoc(doc(db, 'verifiedNumbers', id));
    return { ok: true };
  } catch (err) {
    return {
      ok: true,
      permissionDenied: isPermissionDeniedError(err),
      error: formatFsError(err, 'Removed locally.'),
    };
  }
}

