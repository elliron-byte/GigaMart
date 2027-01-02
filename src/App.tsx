import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  AccentTheme,
  ActiveView,
  AppState,
  BundlePlan,
  ColorMode,
  NetworkId,
  NetworkServiceStatus,
  NotificationItem,
  OrderRecord,
  ServiceAvailabilitySnapshot,
  ServiceNetworkKey,
  TransactionRecord,
  UserProfile,
} from './types';
import { BUNDLE_PLANS } from './data/catalog';
import {
  getApiConfigStatus,
  purchaseDataBundle,
  OrderStatusData,
  CancelOrderData,
  mapOrderStatusLabel,
  fetchDataPackages,
  mapDataPackagesToPlans,
  fetchWalletBalance,
  fetchCheckerProducts,
  purchaseCheckerCard,
  purchaseCheckerBulk,
  CheckerProduct,
  CheckerCard,
  WithdrawalRecord,
  verifyPaystackPayment,
  fetchRetailPricing,
  fulfillCustomerOrder,
  CustomerOrderSummary,
  fetchServiceAvailability,
  refreshServiceAvailability,
  fetchPurchaseHistory,
  PurchaseHistoryItem,
} from './lib/datamartApi';
import {
  ACCOUNT_NOT_REGISTERED_CODE,
  createAccountWithEmail,
  formatFirebaseAuthError,
  loadCloudOrders,
  loadCloudTransactions,
  loadCloudUserSettings,
  saveCloudOrder,
  saveCloudTransaction,
  saveCloudUserSettings,
  sendPasswordReset,
  signInWithEmailAccount,
  signInWithGoogleAccount,
  signInWithGoogleIfRegistered,
  signOutFirebaseAccount,
  subscribeBroadcastNotifications,
  subscribeFirebaseAuth,
  subscribeGlobalPricing,
  subscribeNetworkAvailability,
  subscribeOwnOrders,
  subscribeOwnUserSettings,
  testFirestoreConnection,
  DEFAULT_NETWORK_AVAILABILITY,
  type BroadcastNotification,
  type NetworkAvailabilitySnapshot,
} from './lib/firebaseSync';
import { formatRelativeTime, parseTimestampMs } from './lib/timeAgo';
import { resolveMergedOrderStatus } from './lib/orderStatusMerge';
import {
  DepositConfettiOverlay,
  type DepositCelebrationInfo,
} from './components/DepositConfettiOverlay';
import { AuthPage } from './components/AuthPage';
import { GigaMartLogo } from './components/BrandLogos';
import { Header } from './components/Header';
import { HeroBanner } from './components/HeroBanner';
import { NetworkOrderGrid } from './components/NetworkOrderGrid';
import { StatsBanner } from './components/StatsBanner';
import { RecentOrdersCard } from './components/RecentOrdersCard';
import { QuickActionsCard, QuickActionId } from './components/QuickActionsCard';
import { MtnBundlesView } from './components/MtnBundlesView';
import { AtigoBundlesView } from './components/AtigoBundlesView';
import { TelecelBundlesView } from './components/TelecelBundlesView';
import { Footer } from './components/Footer';
import { OrderModal } from './components/OrderModal';
import { DepositView } from './components/DepositView';
import { CustomerTransactionsView } from './components/CustomerTransactionsView';
import { BulkUnderDevelopment } from './components/BulkUnderDevelopment';
import { PurchaseHistoryView } from './components/PurchaseHistoryView';
import { InfoPagesView, InfoPageId } from './components/InfoPagesView';
import { NotificationsView } from './components/NotificationsView';
import { LiveChatView } from './components/LiveChatView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { SubscriptionsView } from './components/SubscriptionsView';
import {
  HelpModal,
  WhatsAppPopover,
} from './components/SupportModals';
import { VerifyNumberModal } from './components/VerifyNumberModal';
import {
  SecurityModal,
  InfoDocModal,
} from './components/ActionModals';

const LEGACY_STORAGE_KEY = 'datamart_gh_state_v1';
const ACTIVE_UID_HINT_KEY = 'gigamart_active_uid_v1';
const COLOR_MODE_KEY = 'datamart_color_mode_v1';
const GUEST_ID_KEY = 'gigamart_guest_id_v1';
const LEGACY_STATIC_NOTIFICATION_IDS = new Set(['n-1', 'n-2', 'n-3', 'welcome']);
const VALID_ACCENT_THEMES = new Set<AccentTheme>([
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

function getUserStateStorageKey(uid: string): string {
  return `gigamart_state_v2_${uid}`;
}

function loadLastActiveTheme(): AccentTheme {
  try {
    const uid = localStorage.getItem(ACTIVE_UID_HINT_KEY);
    if (!uid) return 'gold';
    const raw = localStorage.getItem(getUserStateStorageKey(uid));
    if (!raw) return 'gold';
    const parsed = JSON.parse(raw) as { theme?: unknown };
    if (typeof parsed.theme === 'string' && VALID_ACCENT_THEMES.has(parsed.theme as AccentTheme)) {
      return parsed.theme as AccentTheme;
    }
    return 'gold';
  } catch {
    return 'gold';
  }
}

function getReadNotifsStorageKey(uid: string): string {
  return `gigamart_read_notifs_${uid}`;
}

function loadReadNotificationIds(uid: string | null): string[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(getReadNotifsStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveReadNotificationIds(uid: string | null, ids: string[]): void {
  if (!uid) return;
  try {
    localStorage.setItem(getReadNotifsStorageKey(uid), JSON.stringify(ids.slice(-300)));
  } catch {
    // Ignore storage quota errors
  }
}

function loadOrCreateGuestId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_KEY);
    if (existing && existing.trim().length >= 6) return existing.trim();
    const created = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(GUEST_ID_KEY, created);
    return created;
  } catch {
    return `guest-${Date.now().toString(36)}`;
  }
}

function loadInitialColorMode(): ColorMode {
  try {
    return localStorage.getItem(COLOR_MODE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

const DEFAULT_STATE: AppState = {
  balance: 0,
  orders: [],
  transactions: [],
  profile: {
    name: 'Customer',
    email: '',
    phone: '',
    greetingStyle: 'twi',
  },
  theme: 'gold',
  store: {
    storeName: 'Elliron Data Hub',
    slug: 'elliron-data-hub',
    markupPercent: 12,
    whatsapp: '0240000000',
    announcement: 'Fast, reliable MTN, ATigo & Telecel bundles 24/7!',
    isPublished: true,
  },
  notifications: [],
};

function replaceDatamartBrand(value: string): string {
  return value.replace(/\bdata\s*mart(?:\s+gh(?:ana)?)?\b/gi, 'GigaMart');
}

function computeWalletBalanceFromTransactions(txs: TransactionRecord[]): number {
  let total = 0;
  for (const tx of txs) {
    const amt = Number(tx.amount);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    if (tx.type === 'deposit' || tx.type === 'refund') {
      total += amt;
    } else if (tx.type === 'order' || tx.type === 'withdrawal') {
      total -= amt;
    }
  }
  return Number(Math.max(0, total).toFixed(2));
}

const DUPLICATE_ORDER_WINDOW_MS = 10 * 60 * 1000;

function normalizeRecipientPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('233') && digits.length >= 12) return `0${digits.slice(3, 12)}`;
  if (digits.length === 9 && /^[235]/.test(digits)) return `0${digits}`;
  return digits.slice(0, 10);
}

function findDuplicateRecentOrder(
  orders: OrderRecord[],
  network: NetworkId,
  gb: number,
  recipient: string
): OrderRecord | null {
  if (network === 'Checkers' || !Number.isFinite(gb) || gb <= 0) return null;
  const targetPhone = normalizeRecipientPhone(recipient);
  if (!/^0\d{9}$/.test(targetPhone)) return null;
  const cutoff = Date.now() - DUPLICATE_ORDER_WINDOW_MS;
  for (const order of orders) {
    if (order.network !== network) continue;
    if (Number(order.gb) !== Number(gb)) continue;
    if (normalizeRecipientPhone(order.recipient) !== targetPhone) continue;
    if (
      order.status === 'Failed' ||
      order.status === 'Cancelled' ||
      order.status === 'Refunded'
    ) {
      continue;
    }
    const createdMs = Date.parse(order.createdAt);
    if (Number.isFinite(createdMs) && createdMs >= cutoff) {
      return order;
    }
  }
  return null;
}

function parseStoredState(raw: string | null): AppState {
  try {
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const normalizedTxs = Array.isArray(parsed.transactions)
      ? parsed.transactions.map((tx) => ({
          ...tx,
          method: typeof tx.method === 'string' ? replaceDatamartBrand(tx.method) : tx.method,
          description:
            typeof tx.description === 'string'
              ? replaceDatamartBrand(tx.description)
              : tx.description,
        }))
      : [];
    const normalizedNotifications = Array.isArray(parsed.notifications)
      ? parsed.notifications
          .filter((n) => n && typeof n.id === 'string' && !LEGACY_STATIC_NOTIFICATION_IDS.has(n.id))
          .map((n) => ({
            ...n,
            title: typeof n.title === 'string' ? replaceDatamartBrand(n.title) : n.title,
            message: typeof n.message === 'string' ? replaceDatamartBrand(n.message) : n.message,
          }))
      : [];
    const mergedStore = { ...DEFAULT_STATE.store, ...(parsed.store ?? {}) };
    const normalizedStore = {
      ...mergedStore,
      storeName:
        typeof mergedStore.storeName === 'string' &&
        mergedStore.storeName.trim().toLowerCase() === 'benedict data hub'
          ? 'Elliron Data Hub'
          : mergedStore.storeName,
      slug:
        typeof mergedStore.slug === 'string' &&
        mergedStore.slug.trim().toLowerCase() === 'benedict-data-hub'
          ? 'elliron-data-hub'
          : mergedStore.slug,
    };
    return {
      ...DEFAULT_STATE,
      ...parsed,
      balance: Number.isFinite(Number(parsed.balance)) ? Math.max(0, Number(parsed.balance)) : 0,
      profile: { ...DEFAULT_STATE.profile, ...(parsed.profile ?? {}) },
      store: normalizedStore,
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      transactions: normalizedTxs,
      notifications: normalizedNotifications,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function loadUserLocalCache(uid: string | null): AppState {
  if (!uid) return DEFAULT_STATE;
  try {
    return parseStoredState(localStorage.getItem(getUserStateStorageKey(uid)));
  } catch {
    return DEFAULT_STATE;
  }
}

function saveUserLocalCache(uid: string | null, nextState: AppState): void {
  if (!uid) return;
  try {
    localStorage.setItem(ACTIVE_UID_HINT_KEY, uid);
    localStorage.setItem(getUserStateStorageKey(uid), JSON.stringify(nextState));
  } catch {
    // Ignore storage quota errors
  }
}

function generateId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 7).toUpperCase()}${Date.now()
    .toString()
    .slice(-3)}`;
}

function generateCheckerPin(): string {
  const s = () => Math.floor(1000 + Math.random() * 9000);
  return `SN:${s()}${s()} · PIN:${s()}${s()}${s()}`;
}

function mapApiNetworkToNetworkId(raw?: string): NetworkId {
  const upper = String(raw || '').toUpperCase();
  if (upper === 'TELECEL') return 'Telecel';
  if (upper === 'AT_PREMIUM' || upper === 'ATIGO' || upper === 'AT') return 'ATigo';
  if (upper.includes('CHECK') || upper.includes('WAEC') || upper.includes('BECE')) return 'Checkers';
  return 'MTN';
}

function mapHistoryItemToOrderRecord(raw: PurchaseHistoryItem): OrderRecord | null {
  const resolvedRef = String(
    raw.orderReference || raw.reference || raw.geonetReference || raw.originalReference || ''
  ).trim();
  const id = String(resolvedRef || raw._id || raw.id || '').trim();
  if (!id) return null;
  const network = mapApiNetworkToNetworkId(raw.network);
  const gb = Number(raw.capacity ?? 0);
  const amount = Number(raw.price ?? raw.amount ?? 0);
  const createdAt = raw.createdAt || new Date().toISOString();
  const updatedAt = raw.deliveredAt || raw.completedAt || raw.updatedAt || createdAt;
  return {
    id,
    network,
    planLabel: network === 'Checkers' ? `${raw.network || 'Checker'}` : `${gb}GB`,
    recipient: String(raw.phoneNumber || raw.recipient || '—').trim(),
    gb: Number.isFinite(gb) ? gb : 0,
    amount: Number.isFinite(amount) ? amount : 0,
    status: mapOrderStatusLabel(String(raw.orderStatus ?? raw.status ?? 'pending')),
    createdAt,
    updatedAt,
    processingMethod: raw.processingMethod,
    source: network === 'Checkers' ? 'Checker' : 'Single',
    orderReference: resolvedRef || id,
    purchaseId: raw._id || raw.id,
    transactionReference: raw.transactionReference,
  };
}

export default function App() {
  const [state, setState] = useState<AppState>(() => ({
    ...DEFAULT_STATE,
    theme: loadLastActiveTheme(),
  }));
  const [colorMode, setColorMode] = useState<ColorMode>(loadInitialColorMode);
  const INFO_PAGES: InfoPageId[] = ['about', 'faqs', 'terms', 'privacy', 'refund-policy'];
  const HASH_PAGES: ActiveView[] = [...INFO_PAGES, 'notifications', 'profile', 'subscriptions', 'chat'];
  const readPageFromHash = (): ActiveView | null => {
    const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
    return HASH_PAGES.includes(raw as ActiveView) ? (raw as ActiveView) : null;
  };
  const isInfoPage = (view: ActiveView): view is InfoPageId =>
    INFO_PAGES.includes(view as InfoPageId);
  const isHashPage = (view: ActiveView): boolean => HASH_PAGES.includes(view);

  const [activeView, setActiveView] = useState<ActiveView>(
    () => readPageFromHash() ?? 'dashboard'
  );

  const scrollToPageTop = () => {
    const startY =
      window.scrollY ||
      document.documentElement.scrollTop ||
      document.body.scrollTop ||
      0;
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
    if (startY > 10) {
      window.setTimeout(() => {
        const currentY =
          window.scrollY ||
          document.documentElement.scrollTop ||
          document.body.scrollTop ||
          0;
        if (currentY >= startY * 0.85) {
          window.scrollTo(0, 0);
          document.documentElement.scrollTop = 0;
          document.body.scrollTop = 0;
        }
      }, 260);
    }
  };

  const navigateToView = (view: ActiveView) => {
    setActiveView(view);
    if (isHashPage(view)) {
      const nextHash = `#/${view}`;
      if (window.location.hash !== nextHash) {
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
      }
    } else if (readPageFromHash()) {
      window.history.pushState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    window.requestAnimationFrame(() => {
      scrollToPageTop();
    });
  };

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      scrollToPageTop();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [activeView]);

  useEffect(() => {
    const syncFromHash = () => {
      const hashPage = readPageFromHash();
      if (hashPage) {
        setActiveView(hashPage);
        window.requestAnimationFrame(() => scrollToPageTop());
      } else {
        setActiveView((prev) => (isHashPage(prev) ? 'dashboard' : prev));
      }
    };
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('popstate', syncFromHash);
    };
  }, []);
  const [selectedNetwork, setSelectedNetwork] = useState<NetworkId | null>(null);
  const openDepositPage = () => {
    if (depositsFrozen) {
      setCustomerNotice({
        kind: 'error',
        text: 'Deposits are temporarily frozen by the admin. Please try again later.',
      });
      return;
    }
    setWhatsAppOpen(false);
    setSelectedNetwork(null);
    navigateToView('deposit');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void getApiConfigStatus().then((status) => {
      setApiConfigured(status.configured);
      setWithdrawalConfigured(status.withdrawalConfigured);
      setPaystackConfigured(status.paystackConfigured);
      setPaystackMode(status.paystackMode);
    });
  };
  const openProfilePage = () => {
    setWhatsAppOpen(false);
    setSelectedNetwork(null);
    navigateToView('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const [verifyNumberOpen, setVerifyNumberOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [whatsAppOpen, setWhatsAppOpen] = useState(false);

  // Quick Action & Footer modals
  const [securityOpen, setSecurityOpen] = useState(false);
  const [infoDoc, setInfoDoc] = useState<'refer' | 'blog' | 'terms' | 'privacy' | null>(null);
  const [apiConfigured, setApiConfigured] = useState(false);
  const [withdrawalConfigured, setWithdrawalConfigured] = useState(false);
  const [paystackConfigured, setPaystackConfigured] = useState(false);
  const [paystackMode, setPaystackMode] = useState<'test' | 'live' | null>(null);
  const [datamartUserId, setDatamartUserId] = useState('');
  const [liveAccountOrders, setLiveAccountOrders] = useState<OrderRecord[]>([]);
  const [livePlans, setLivePlans] = useState<BundlePlan[]>(BUNDLE_PLANS);
  const [retailPriceMap, setRetailPriceMap] = useState<Record<string, number>>({});
  const [vipWholesalePriceMap, setVipWholesalePriceMap] = useState<Record<string, number>>({});
  const [isVipUser, setIsVipUser] = useState(false);
  const [checkerPriceMap, setCheckerPriceMap] = useState<Record<string, number>>({});
  const [fbBundlePriceMap, setFbBundlePriceMap] = useState<Record<string, number>>({});
  const [fbCheckerPriceMap, setFbCheckerPriceMap] = useState<Record<string, number>>({});
  const depositsFrozen = fbCheckerPriceMap['DEPOSITS_FROZEN'] === 1;
  const [depositCelebration, setDepositCelebration] = useState<DepositCelebrationInfo | null>(null);
  const [guestAccountId] = useState<string>(loadOrCreateGuestId);
  const [checkerProducts, setCheckerProducts] = useState<CheckerProduct[]>([]);
  const [customerNotice, setCustomerNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [serviceAvailability, setServiceAvailability] =
    useState<ServiceAvailabilitySnapshot | null>(null);
  const [fbNetworkAvailability, setFbNetworkAvailability] =
    useState<NetworkAvailabilitySnapshot>(DEFAULT_NETWORK_AVAILABILITY);
  const paystackCallbackCheckedRef = useRef(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseAuthBusy, setFirebaseAuthBusy] = useState(false);
  const [googleAuthPending, setGoogleAuthPending] = useState(false);
  const [switchToSignupSignal, setSwitchToSignupSignal] = useState(0);
  const [firebaseSyncError, setFirebaseSyncError] = useState<string | null>(null);
  const firebaseUidRef = useRef<string | null>(null);
  const hydratedUidRef = useRef<string | null>(null);
  const [cloudAccountCreatedAt, setCloudAccountCreatedAt] = useState<string | null>(null);
  const [broadcastNotifications, setBroadcastNotifications] = useState<BroadcastNotification[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
  const pendingSignupProfileRef = useRef<{ name: string; email: string; phone: string } | null>(
    null
  );

  const extractFirebaseErrorMessage = (err: unknown, fallback: string): string => {
    if (err instanceof Error) {
      try {
        const parsed = JSON.parse(err.message) as { error?: string };
        if (parsed?.error) return parsed.error;
      } catch {
        // Plain Error message
      }
      return err.message || fallback;
    }
    return fallback;
  };

  const syncSettingsToCloud = async (profile: UserProfile, theme: AccentTheme) => {
    const uid = firebaseUidRef.current;
    if (!uid) return;
    try {
      await saveCloudUserSettings(uid, profile, theme);
      setFirebaseSyncError(null);
    } catch (err) {
      setFirebaseSyncError(
        extractFirebaseErrorMessage(err, 'Could not save settings to Firebase.')
      );
    }
  };

  const syncOrderToCloud = async (order: OrderRecord) => {
    const uid = firebaseUidRef.current;
    if (!uid) return;
    try {
      // Firestore rules allow 'Waiting' (not 'Paused'), while source: 'Flagged' identifies paused orders.
      const firestoreOrder: OrderRecord =
        order.status === 'Paused'
          ? { ...order, status: 'Waiting', source: 'Flagged' }
          : order;
      await saveCloudOrder(uid, firestoreOrder);
      setFirebaseSyncError(null);
    } catch (err) {
      setFirebaseSyncError(
        extractFirebaseErrorMessage(err, 'Could not sync order to Firebase.')
      );
    }
  };

  const syncTxToCloud = async (tx: TransactionRecord) => {
    const uid = firebaseUidRef.current;
    if (!uid) return;
    try {
      await saveCloudTransaction(uid, tx);
      setFirebaseSyncError(null);
    } catch (err) {
      setFirebaseSyncError(
        extractFirebaseErrorMessage(err, 'Could not sync transaction to Firebase.')
      );
    }
  };

  const handleFirebaseSignIn = async (mode: 'signin' | 'signup' = 'signin') => {
    setFirebaseAuthBusy(true);
    setGoogleAuthPending(true);
    setFirebaseSyncError(null);
    try {
      if (mode === 'signin') {
        await signInWithGoogleIfRegistered();
      } else {
        await signInWithGoogleAccount();
      }
    } catch (err) {
      if (err instanceof Error && err.message === ACCOUNT_NOT_REGISTERED_CODE) {
        firebaseUidRef.current = null;
        setFirebaseUser(null);
        setSwitchToSignupSignal((prev) => prev + 1);
      }
      setFirebaseSyncError(
        formatFirebaseAuthError(err, 'Google sign-in failed. Please try again.')
      );
    } finally {
      setGoogleAuthPending(false);
      setFirebaseAuthBusy(false);
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setFirebaseAuthBusy(true);
    setFirebaseSyncError(null);
    try {
      await signInWithEmailAccount(email, password);
    } catch (err) {
      setFirebaseSyncError(
        formatFirebaseAuthError(err, 'Could not sign in with that email and password.')
      );
    } finally {
      setFirebaseAuthBusy(false);
    }
  };

  const handleEmailSignUp = async ({
    name,
    email,
    phone,
    password,
  }: {
    name: string;
    email: string;
    phone: string;
    password: string;
  }) => {
    setFirebaseAuthBusy(true);
    setFirebaseSyncError(null);
    pendingSignupProfileRef.current = { name, email, phone };
    try {
      await createAccountWithEmail({ name, email, password });
    } catch (err) {
      pendingSignupProfileRef.current = null;
      setFirebaseSyncError(
        formatFirebaseAuthError(err, 'Could not create your account. Please try again.')
      );
    } finally {
      setFirebaseAuthBusy(false);
    }
  };

  const handleForgotPassword = async (email: string): Promise<boolean> => {
    setFirebaseAuthBusy(true);
    setFirebaseSyncError(null);
    try {
      await sendPasswordReset(email);
      return true;
    } catch (err) {
      setFirebaseSyncError(
        formatFirebaseAuthError(err, 'Could not send password reset email.')
      );
      return false;
    } finally {
      setFirebaseAuthBusy(false);
    }
  };

  const handleFirebaseSignOut = async () => {
    setFirebaseAuthBusy(true);
    setFirebaseSyncError(null);
    try {
      await signOutFirebaseAccount();
      hydratedUidRef.current = null;
      lastSyncRef.current = '';
      navigateToView('dashboard');
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      localStorage.removeItem(ACTIVE_UID_HINT_KEY);
      setLiveAccountOrders([]);
      setCloudAccountCreatedAt(null);
      setCustomerNotice(null);
      setDepositCelebration(null);
      setState(DEFAULT_STATE);
    } catch (err) {
      setFirebaseSyncError(
        formatFirebaseAuthError(err, 'Sign-out failed. Please try again.')
      );
    } finally {
      setFirebaseAuthBusy(false);
    }
  };

  const loadServiceAvailability = async () => {
    const res = await fetchServiceAvailability();
    if (res.ok && res.data) {
      setServiceAvailability(res.data);
      const anyUnknown = Object.values(res.data.networks).some(
        (n) => n.status === 'unknown'
      );
      if (anyUnknown) {
        window.setTimeout(() => {
          void fetchServiceAvailability().then((retry) => {
            if (retry.ok && retry.data) setServiceAvailability(retry.data);
          });
        }, 3000);
      }
    }
  };

  const handleRefreshServiceAvailability = async () => {
    const res = await refreshServiceAvailability();
    if (res.ok && res.data) {
      setServiceAvailability(res.data);
    }
  };

  const loadLiveAccountOrders = async (userId: string) => {
    const uid = userId.trim();
    if (!uid) return;
    try {
      const histRes = await fetchPurchaseHistory(uid, 1, 50);
      if (histRes.ok && histRes.payload.data) {
        const d = histRes.payload.data;
        const items = Array.isArray(d)
          ? d
          : d.purchases ?? d.history ?? d.orders ?? [];
        const mapped = items
          .map(mapHistoryItemToOrderRecord)
          .filter((item): item is OrderRecord => item !== null);
        setLiveAccountOrders(mapped);
      }
    } catch {
      // Keep previously loaded live orders on temporary connection errors
    }
  };

  const refreshLiveAccountData = async () => {
    const [balRes, pkgRes, chkRes, pricingRes] = await Promise.all([
      fetchWalletBalance().catch(() => null),
      fetchDataPackages().catch(() => null),
      fetchCheckerProducts().catch(() => null),
      fetchRetailPricing().catch(() => null),
    ]);

    if (pricingRes?.ok && pricingRes.data) {
      if (pricingRes.data.prices) {
        setRetailPriceMap(pricingRes.data.prices);
      }
      if (pricingRes.data.isVip && pricingRes.data.wholesalePrices) {
        setVipWholesalePriceMap(pricingRes.data.wholesalePrices);
      } else if (pricingRes.data.isVip === false) {
        setVipWholesalePriceMap({});
      }
      if (pricingRes.data.checkerPrices) {
        setCheckerPriceMap(pricingRes.data.checkerPrices);
      }
    }

    let resolvedUserId = datamartUserId;
    if (balRes?.ok && balRes.payload.data?.user?.id) {
      resolvedUserId = String(balRes.payload.data.user.id);
      setDatamartUserId(resolvedUserId);
    }

    if (resolvedUserId && state.orders.length > 0) {
      void loadLiveAccountOrders(resolvedUserId);
    }

    let nextDataPlans: BundlePlan[] | null = null;
    if (pkgRes?.ok && pkgRes.payload.data) {
      const mapped = mapDataPackagesToPlans(pkgRes.payload.data);
      if (mapped.length > 0) {
        const coveredNetworks = new Set(mapped.map((p) => p.network));
        // Never assume unreturned networks or fallback catalog items are in stock
        const keptDataFallback = BUNDLE_PLANS.filter(
          (p) => p.network !== 'Checkers' && !coveredNetworks.has(p.network as 'MTN' | 'ATigo' | 'Telecel')
        ).map((p) => ({ ...p, inStock: false, tag: 'Out of stock' }));
        nextDataPlans = [...mapped, ...keptDataFallback];
      }
    }

    let nextCheckerPlans: BundlePlan[] | null = null;
    if (chkRes?.ok && Array.isArray(chkRes.payload.data) && chkRes.payload.data.length > 0) {
      setCheckerProducts(chkRes.payload.data);
      nextCheckerPlans = chkRes.payload.data.map((prod) => ({
        id: `chk-${String(prod.name).toLowerCase()}`,
        network: 'Checkers' as const,
        label: `${prod.name} Checker`,
        gb: 0,
        price: Number(prod.price),
        validity: prod.inStock ? `${prod.stockCount} in stock` : 'Out of stock',
        subtitle: prod.description || `${prod.name} result checker card`,
        tag: prod.inStock ? undefined : 'Out of stock',
        inStock: prod.inStock === true && Number(prod.stockCount) > 0,
      }));
    }

    if (nextDataPlans || nextCheckerPlans) {
      setLivePlans((prev) => {
        const dataPart = nextDataPlans ?? prev.filter((p) => p.network !== 'Checkers');
        const checkerPart = nextCheckerPlans ?? prev.filter((p) => p.network === 'Checkers');
        return [...dataPart, ...checkerPart];
      });
    }
  };

  const refreshLiveStockOnly = async () => {
    const [pkgRes, chkRes] = await Promise.all([
      fetchDataPackages().catch(() => null),
      fetchCheckerProducts().catch(() => null),
    ]);

    let nextDataPlans: BundlePlan[] | null = null;
    if (pkgRes?.ok && pkgRes.payload.data) {
      const mapped = mapDataPackagesToPlans(pkgRes.payload.data);
      if (mapped.length > 0) {
        const coveredNetworks = new Set(mapped.map((p) => p.network));
        const keptDataFallback = BUNDLE_PLANS.filter(
          (p) => p.network !== 'Checkers' && !coveredNetworks.has(p.network as 'MTN' | 'ATigo' | 'Telecel')
        ).map((p) => ({ ...p, inStock: false, tag: 'Out of stock' }));
        nextDataPlans = [...mapped, ...keptDataFallback];
      }
    }

    let nextCheckerPlans: BundlePlan[] | null = null;
    if (chkRes?.ok && Array.isArray(chkRes.payload.data) && chkRes.payload.data.length > 0) {
      setCheckerProducts(chkRes.payload.data);
      nextCheckerPlans = chkRes.payload.data.map((prod) => ({
        id: `chk-${String(prod.name).toLowerCase()}`,
        network: 'Checkers' as const,
        label: `${prod.name} Checker`,
        gb: 0,
        price: Number(prod.price),
        validity: prod.inStock ? `${prod.stockCount} in stock` : 'Out of stock',
        subtitle: prod.description || `${prod.name} result checker card`,
        tag: prod.inStock ? undefined : 'Out of stock',
        inStock: prod.inStock === true && Number(prod.stockCount) > 0,
      }));
    }

    if (nextDataPlans || nextCheckerPlans) {
      setLivePlans((prev) => {
        const dataPart = nextDataPlans ?? prev.filter((p) => p.network !== 'Checkers');
        const checkerPart = nextCheckerPlans ?? prev.filter((p) => p.network === 'Checkers');
        return [...dataPart, ...checkerPart];
      });
    }
  };

  const refreshPricing = async () => {
    const [pricingRes, chkRes] = await Promise.all([
      fetchRetailPricing().catch(() => null),
      fetchCheckerProducts().catch(() => null),
    ]);
    if (pricingRes?.ok && pricingRes.data) {
      if (pricingRes.data.prices) {
        setRetailPriceMap(pricingRes.data.prices);
      }
      if (pricingRes.data.isVip && pricingRes.data.wholesalePrices) {
        setVipWholesalePriceMap(pricingRes.data.wholesalePrices);
      } else if (pricingRes.data.isVip === false) {
        setVipWholesalePriceMap({});
      }
      setCheckerPriceMap(pricingRes.data.checkerPrices ?? {});
    }
    if (chkRes?.ok && Array.isArray(chkRes.payload.data) && chkRes.payload.data.length > 0) {
      setCheckerProducts(chkRes.payload.data);
      const nextCheckerPlans: BundlePlan[] = chkRes.payload.data.map((prod) => ({
        id: `chk-${String(prod.name).toLowerCase()}`,
        network: 'Checkers' as const,
        label: `${prod.name} Checker`,
        gb: 0,
        price: Number(prod.price),
        validity: prod.inStock ? `${prod.stockCount} in stock` : 'Out of stock',
        subtitle: prod.description || `${prod.name} result checker card`,
        tag: prod.inStock ? undefined : 'Out of stock',
        inStock: prod.inStock === true && Number(prod.stockCount) > 0,
      }));
      setLivePlans((prev) => [
        ...prev.filter((p) => p.network !== 'Checkers'),
        ...nextCheckerPlans,
      ]);
    }
  };

  useEffect(() => {
    fetchRetailPricing(activeAuthUid ?? undefined).then((pricingRes) => {
      if (pricingRes.ok && pricingRes.data) {
        if (pricingRes.data.prices) {
          setRetailPriceMap(pricingRes.data.prices);
        }
        if (pricingRes.data.isVip && pricingRes.data.wholesalePrices) {
          setVipWholesalePriceMap(pricingRes.data.wholesalePrices);
        } else {
          setVipWholesalePriceMap({});
        }
        if (pricingRes.data.checkerPrices) {
          setCheckerPriceMap(pricingRes.data.checkerPrices);
        }
      }
    });

    let cancelled = false;
    let retryTimer: number | undefined;

    const checkStatus = async (attempt = 0) => {
      const status = await getApiConfigStatus();
      if (cancelled) return;
      setApiConfigured(status.configured);
      setWithdrawalConfigured(status.withdrawalConfigured);
      setPaystackConfigured(status.paystackConfigured);
      setPaystackMode(status.paystackMode);
      if (status.configured && attempt === 0) {
        refreshLiveAccountData();
      }

      if (!status.paystackConfigured && attempt < 2) {
        retryTimer = window.setTimeout(() => {
          void checkStatus(attempt + 1);
        }, attempt === 0 ? 2500 : 6000);
      }
    };

    void checkStatus();

    const handleWindowFocus = () => {
      void checkStatus(3);
    };
    window.addEventListener('focus', handleWindowFocus);

    void loadServiceAvailability();
    void refreshLiveStockOnly();
    const availabilityInterval = setInterval(() => {
      if (!document.hidden) {
        void loadServiceAvailability();
        void refreshLiveStockOnly();
      }
    }, 30_000);

    return () => {
      cancelled = true;
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
      window.removeEventListener('focus', handleWindowFocus);
      clearInterval(availabilityInterval);
    };
  }, []);

  const activeAuthUid =
    !authReady || googleAuthPending ? null : (firebaseUser?.uid ?? null);

  useEffect(() => {
    if (!apiConfigured || !datamartUserId || !activeAuthUid || state.orders.length === 0) {
      setLiveAccountOrders([]);
      return;
    }
    void loadLiveAccountOrders(datamartUserId);
    const ordersInterval = setInterval(() => {
      if (!document.hidden) {
        void loadLiveAccountOrders(datamartUserId);
      }
    }, 30_000);
    return () => clearInterval(ordersInterval);
  }, [apiConfigured, datamartUserId, activeAuthUid, state.orders.length]);

  useEffect(() => {
    if (!activeAuthUid || hydratedUidRef.current !== activeAuthUid) return;
    saveUserLocalCache(activeAuthUid, state);
  }, [state, activeAuthUid]);

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
  }, [state.theme]);

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-color-mode', colorMode);
    try {
      localStorage.setItem(COLOR_MODE_KEY, colorMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [colorMode]);

  const toggleColorMode = () => {
    setColorMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  useEffect(() => {
    void testFirestoreConnection();
    const unsubscribe = subscribeFirebaseAuth((user) => {
      firebaseUidRef.current = user?.uid ?? null;
      if (user?.uid) {
        try {
          localStorage.setItem(ACTIVE_UID_HINT_KEY, user.uid);
        } catch {
          // Ignore storage quota errors
        }
        setState(loadUserLocalCache(user.uid));
      } else {
        try {
          localStorage.removeItem(ACTIVE_UID_HINT_KEY);
        } catch {
          // Ignore storage errors
        }
        setState(DEFAULT_STATE);
      }
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    localStorage.removeItem(LEGACY_STORAGE_KEY);

    if (!activeAuthUid || !firebaseUser) {
      hydratedUidRef.current = null;
      lastSyncRef.current = '';
      localStorage.removeItem(ACTIVE_UID_HINT_KEY);
      setLiveAccountOrders([]);
      setCloudAccountCreatedAt(null);
      setIsVipUser(false);
      setVipWholesalePriceMap({});
      setState(DEFAULT_STATE);
      return;
    }

    let cancelled = false;
    const uid = activeAuthUid;
    hydratedUidRef.current = null;
    lastSyncRef.current = '';
    setLiveAccountOrders([]);
    setCloudAccountCreatedAt(null);
    setIsVipUser(false);
    setVipWholesalePriceMap({});
    setState(loadUserLocalCache(uid));

    const loadCloudData = async () => {
      try {
        const [cloudSettings, cloudOrders, cloudTransactions] = await Promise.all([
          loadCloudUserSettings(uid),
          loadCloudOrders(uid),
          loadCloudTransactions(uid),
        ]);
        if (cancelled) return;

        setFirebaseSyncError(null);
        setCloudAccountCreatedAt(cloudSettings?.createdAtIso ?? null);
        setIsVipUser(Boolean(cloudSettings?.isVip));
        const pendingSignup = pendingSignupProfileRef.current;
        pendingSignupProfileRef.current = null;
        const resolvedFallbackName =
          pendingSignup?.name ||
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'Customer';
        const resolvedFallbackEmail = pendingSignup?.email || firebaseUser.email || '';
        const resolvedFallbackPhone = pendingSignup?.phone || '';

        const baseLocal = loadUserLocalCache(uid);

        if (!cloudSettings) {
          const initialProfile: UserProfile = {
            name: resolvedFallbackName,
            email: resolvedFallbackEmail,
            phone: resolvedFallbackPhone,
            greetingStyle: baseLocal.profile.greetingStyle || 'twi',
          };
          void syncSettingsToCloud(initialProfile, baseLocal.theme);
        }

        const orderMap = new Map<string, OrderRecord>();
        for (const localOrder of baseLocal.orders) {
          const key = (localOrder.orderReference || localOrder.id).toLowerCase();
          orderMap.set(key, localOrder);
        }
        for (const cloudOrder of cloudOrders) {
          const key = (cloudOrder.orderReference || cloudOrder.id).toLowerCase();
          if (!orderMap.has(key)) {
            orderMap.set(key, cloudOrder);
          } else {
            const existing = orderMap.get(key)!;
            orderMap.set(key, {
              ...cloudOrder,
              ...existing,
              status:
                cloudOrder.updatedAt &&
                (!existing.updatedAt || cloudOrder.updatedAt > existing.updatedAt)
                  ? cloudOrder.status
                  : existing.status,
            });
          }
        }
        const mergedOrders = Array.from(orderMap.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );

        const txMap = new Map<string, TransactionRecord>();
        for (const localTx of baseLocal.transactions) {
          const key = (localTx.reference || localTx.id).toLowerCase();
          txMap.set(key, localTx);
        }
        for (const cloudTx of cloudTransactions) {
          const key = (cloudTx.reference || cloudTx.id).toLowerCase();
          if (!txMap.has(key)) {
            txMap.set(key, {
              ...cloudTx,
              method: replaceDatamartBrand(cloudTx.method),
              description: replaceDatamartBrand(cloudTx.description),
            });
          }
        }
        const mergedTransactions = Array.from(txMap.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );

        const resolvedBalance =
          mergedTransactions.length > 0
            ? computeWalletBalanceFromTransactions(mergedTransactions)
            : baseLocal.balance;

        const nextTheme = cloudSettings?.theme ?? baseLocal.theme;
        const nextProfile: UserProfile = cloudSettings
          ? {
              name: cloudSettings.name || resolvedFallbackName,
              email: cloudSettings.email || resolvedFallbackEmail,
              phone: cloudSettings.phone || baseLocal.profile.phone,
              greetingStyle: cloudSettings.greetingStyle ?? baseLocal.profile.greetingStyle,
              avatarId: cloudSettings.avatarId ?? baseLocal.profile.avatarId,
            }
          : {
              ...baseLocal.profile,
              name: resolvedFallbackName,
              email: resolvedFallbackEmail,
              phone: resolvedFallbackPhone || baseLocal.profile.phone,
            };

        const hydratedState: AppState = {
          ...DEFAULT_STATE,
          ...baseLocal,
          balance: resolvedBalance,
          theme: nextTheme,
          profile: nextProfile,
          orders: mergedOrders,
          transactions: mergedTransactions,
        };

        hydratedUidRef.current = uid;
        saveUserLocalCache(uid, hydratedState);
        setState(hydratedState);
      } catch (err) {
        if (!cancelled) {
          hydratedUidRef.current = uid;
          setFirebaseSyncError(
            extractFirebaseErrorMessage(
              err,
              'Connected to Firebase Auth, but Firestore rules rejected read access.'
            )
          );
        }
      }
    };

    void loadCloudData();
    const unsubOrders = subscribeOwnOrders(uid, (liveOrders) => {
      if (cancelled || liveOrders.length === 0) return;
      const refundsToSync: TransactionRecord[] = [];
      setState((prev) => {
        const orderMap = new Map<string, OrderRecord>();
        for (const o of prev.orders) {
          orderMap.set((o.orderReference || o.id).toLowerCase(), o);
        }
        const existingTxRefs = new Set(prev.transactions.map((t) => t.reference.toLowerCase()));
        let nextBalance = prev.balance;
        const addedRefundTxs: TransactionRecord[] = [];
        let changed = false;

        for (const rawLive of liveOrders) {
          const liveOrder: OrderRecord =
            rawLive.source === 'Flagged' && rawLive.status === 'Waiting'
              ? { ...rawLive, status: 'Paused', flagged: true }
              : rawLive;
          const key = (liveOrder.orderReference || liveOrder.id).toLowerCase();
          const existing = orderMap.get(key);
          if (!existing) {
            orderMap.set(key, liveOrder);
            changed = true;
          } else if (
            existing.status !== liveOrder.status ||
            existing.source !== liveOrder.source ||
            (liveOrder.updatedAt && existing.updatedAt !== liveOrder.updatedAt)
          ) {
            // If admin rejected/refunded a flagged wallet order, automatically refund it once
            const wasFlagged =
              existing.source === 'Flagged' || existing.flagged || liveOrder.source === 'Flagged';
            if (
              wasFlagged &&
              (liveOrder.status === 'Refunded' || liveOrder.status === 'Cancelled') &&
              existing.status !== 'Refunded' &&
              existing.status !== 'Cancelled'
            ) {
              const refundRef = `FLAG-REFUND-${liveOrder.orderReference || liveOrder.id}`;
              if (!existingTxRefs.has(refundRef.toLowerCase()) && liveOrder.amount > 0) {
                nextBalance = Number((nextBalance + liveOrder.amount).toFixed(2));
                const refundTx: TransactionRecord = {
                  id: generateId('TX'),
                  type: 'refund',
                  method: 'GigaMart Refund',
                  description: `Refunded paused order (${liveOrder.network} ${liveOrder.planLabel} → ${liveOrder.recipient})`,
                  amount: Number(liveOrder.amount.toFixed(2)),
                  balanceAfter: nextBalance,
                  createdAt: new Date().toISOString(),
                  reference: refundRef,
                };
                existingTxRefs.add(refundRef.toLowerCase());
                addedRefundTxs.push(refundTx);
                refundsToSync.push(refundTx);
              }
            }
            orderMap.set(key, {
              ...existing,
              status: liveOrder.status,
              source: liveOrder.source,
              flagged: liveOrder.status === 'Paused',
              purchaseId: liveOrder.purchaseId ?? existing.purchaseId,
              updatedAt: liveOrder.updatedAt ?? existing.updatedAt,
            });
            changed = true;
          }
        }
        if (!changed) return prev;
        const merged = Array.from(orderMap.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        return {
          ...prev,
          balance: nextBalance,
          orders: merged,
          transactions:
            addedRefundTxs.length > 0
              ? [...addedRefundTxs, ...prev.transactions]
              : prev.transactions,
        };
      });
      if (refundsToSync.length > 0) {
        for (const rtx of refundsToSync) {
          void syncTxToCloud(rtx);
        }
      }
    });
    const unsubProfile = subscribeOwnUserSettings(uid, (cloudSettings) => {
      if (cancelled) return;
      setIsVipUser(Boolean(cloudSettings.isVip));
      if (cloudSettings.avatarId) {
        setState((prev) =>
          prev.profile.avatarId === cloudSettings.avatarId
            ? prev
            : { ...prev, profile: { ...prev.profile, avatarId: cloudSettings.avatarId } }
        );
      }
    });

    return () => {
      cancelled = true;
      unsubOrders();
      unsubProfile();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAuthUid]);

  useEffect(() => {
    if (!activeAuthUid) {
      setVipWholesalePriceMap({});
      return;
    }
    let cancelled = false;
    void fetchRetailPricing(activeAuthUid).then((pricingRes) => {
      if (cancelled || !pricingRes.ok || !pricingRes.data) return;
      if (pricingRes.data.prices) {
        setRetailPriceMap(pricingRes.data.prices);
      }
      if (pricingRes.data.isVip && pricingRes.data.wholesalePrices) {
        setVipWholesalePriceMap(pricingRes.data.wholesalePrices);
      } else if (!isVipUser) {
        setVipWholesalePriceMap({});
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeAuthUid, isVipUser]);

  // Verify Paystack redirect callbacks only after Firebase Auth is ready so deposits
  // are guaranteed to save to the signed-in user's Firestore ledger and balance.
  useEffect(() => {
    if (!paystackConfigured || !authReady || !firebaseUser || googleAuthPending) return;
    if (paystackCallbackCheckedRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const callbackRef = (params.get('reference') || params.get('trxref') || '').trim();
    const isWalletDeposit = /^DM-PS-[A-Za-z0-9-]+$/.test(callbackRef);
    const isCustomerOrder = /^DM-ORD-[A-Za-z0-9-]+$/.test(callbackRef);
    if (!isWalletDeposit && !isCustomerOrder) return;

    paystackCallbackCheckedRef.current = true;
    const cleanupUrl = () => {
      params.delete('reference');
      params.delete('trxref');
      const remaining = params.toString();
      const cleanUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    };

    if (isWalletDeposit) {
      verifyPaystackPayment(callbackRef)
        .then((res) => {
          const d = res.payload.data;
          if (res.ok && d?.paid && d.currency === 'GHS') {
            const methodLabel = `Paystack (${d.channel === 'card' ? 'Card' : 'MoMo'})`;
            handleConfirmDeposit({
              amount: d.amount,
              method: methodLabel,
              phone: d.customerEmail || 'Paystack Checkout',
              reference: d.reference,
            });
            setDepositCelebration({
              amount: d.amount,
              method: methodLabel,
              reference: d.reference,
            });
          } else {
            setCustomerNotice({
              kind: 'error',
              text:
                res.payload.message ||
                `Payment ${callbackRef} has not been confirmed yet. Please refresh in a moment.`,
            });
          }
        })
        .catch(() => {
          setCustomerNotice({
            kind: 'error',
            text: `Could not verify deposit ${callbackRef} automatically. Please refresh to retry.`,
          });
        })
        .finally(cleanupUrl);
    } else {
      fulfillCustomerOrder(callbackRef)
        .then((res) => {
          if (res.ok && res.payload.data) {
            const d = res.payload.data;
            const isPaused =
              Boolean(d.flagged) || d.status === 'paused' || d.orderStatus === 'paused';
            handleCustomerOrderFulfilled(d);
            setCustomerNotice({
              kind: isPaused ? 'error' : 'success',
              text: isPaused
                ? `Order paused: duplicate ${d.capacity}GB ${d.network} for ${d.phoneNumber} was flagged automatically. Please contact customer support.`
                : `Payment confirmed! ${d.capacity}GB ${d.network} queued for ${d.phoneNumber}.`,
            });
            cleanupUrl();
            navigateToView('orders');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else if (res.payload.message) {
            setCustomerNotice({ kind: 'error', text: res.payload.message });
            cleanupUrl();
          } else {
            cleanupUrl();
          }
        })
        .catch(() => {
          setCustomerNotice({
            kind: 'error',
            text: `Could not verify order ${callbackRef} automatically. Check Orders or retry.`,
          });
          cleanupUrl();
        });
    }
  }, [paystackConfigured, authReady, firebaseUser, googleAuthPending]);

  // Live global pricing listener: any price change saved in Admin Panel updates on every user's site immediately
  useEffect(() => {
    const unsubPricing = subscribeGlobalPricing((pricing) => {
      setFbBundlePriceMap(pricing.bundlePrices);
      setFbCheckerPriceMap(pricing.checkerPrices);
    });
    const unsubAvailability = subscribeNetworkAvailability(
      (avail) => {
        setFbNetworkAvailability(avail);
      },
      () => {
        // Keep polled backend availability if Firestore rules are not yet updated
      }
    );
    return () => {
      unsubPricing();
      unsubAvailability();
    };
  }, []);

  const effectiveServiceAvailability = useMemo<ServiceAvailabilitySnapshot>(() => {
    const buildEntry = (
      key: ServiceNetworkKey,
      label: string,
      apiCode: 'YELLO' | 'AT_PREMIUM' | 'TELECEL'
    ): NetworkServiceStatus => {
      const polled = serviceAvailability?.networks[key];
      const base: NetworkServiceStatus = polled ?? {
        network: key,
        label,
        apiCode,
        status: 'operational',
        purchasable: true,
        message: `${label} is in stock.`,
        lastCheckedAt: null,
        lastHealthyAt: null,
        lastStatusChangeAt: null,
        latencyMs: null,
        source: 'startup',
        packageCount: null,
        inStockCount: null,
        outOfStockCount: null,
        bundles: {},
        consecutiveFailures: 0,
      };
      if (fbNetworkAvailability[key] === false) {
        return {
          ...base,
          status: 'out_of_stock',
          purchasable: false,
          message: `${label} is currently Out of Stock.`,
          detail: 'Temporarily paused by GigaMart admin.',
          inStockCount: 0,
        };
      }
      return base;
    };

    const networks: Record<ServiceNetworkKey, NetworkServiceStatus> = {
      MTN: buildEntry('MTN', 'MTN', 'YELLO'),
      Telecel: buildEntry('Telecel', 'Telecel', 'TELECEL'),
      ATigo: buildEntry('ATigo', 'AirtelTigo (AT)', 'AT_PREMIUM'),
    };
    const list = Object.values(networks);
    const maintenanceCount = list.filter((n) => n.status === 'maintenance').length;
    const unavailableCount = list.filter((n) => !n.purchasable).length;
    const degradedCount = list.filter((n) => n.status === 'degraded').length;
    const overall: ServiceAvailabilitySnapshot['overall'] =
      maintenanceCount === list.length
        ? 'all_maintenance'
        : unavailableCount === list.length
        ? 'all_unavailable'
        : maintenanceCount > 0
        ? 'partial_maintenance'
        : degradedCount > 0
        ? 'degraded'
        : unavailableCount > 0
        ? 'partial_unavailable'
        : 'operational';

    return {
      overall,
      apiConfigured: serviceAvailability?.apiConfigured ?? apiConfigured,
      pollIntervalMs: serviceAvailability?.pollIntervalMs ?? 30_000,
      networks,
    };
  }, [serviceAvailability, fbNetworkAvailability, apiConfigured]);

  // Load per-user read notification IDs and subscribe live to admin-posted broadcast notifications
  useEffect(() => {
    const uid = firebaseUser?.uid ?? null;
    if (!uid || googleAuthPending) {
      setCloudAccountCreatedAt(null);
      setBroadcastNotifications([]);
      setReadNotificationIds([]);
      return;
    }
    setReadNotificationIds(loadReadNotificationIds(uid));
    const unsub = subscribeBroadcastNotifications(
      (items) => {
        setBroadcastNotifications(items);
      },
      () => {
        // Keep Welcome & personal notifications visible even if /notifications rules aren't published yet
      }
    );
    return () => unsub();
  }, [firebaseUser?.uid, googleAuthPending]);

  const supportAccountId = useMemo(() => {
    if (firebaseUser?.uid) return firebaseUser.uid;
    const email = state.profile.email.trim().toLowerCase();
    if (email) return email;
    const phone = state.profile.phone.trim();
    if (phone) return phone;
    return guestAccountId;
  }, [firebaseUser?.uid, state.profile.email, state.profile.phone, guestAccountId]);

  const lastSyncRef = useRef<string>('');
  const applyOrderStatusOverrides = (overrides: Record<string, string>) => {
    if (!overrides || Object.keys(overrides).length === 0) return;
    setState((prev) => {
      let changed = false;
      const nextOrders = prev.orders.map((order) => {
        const nextStatus =
          overrides[order.id] ||
          (order.orderReference ? overrides[order.orderReference] : undefined);
        if (nextStatus && nextStatus !== order.status) {
          changed = true;
          return { ...order, status: nextStatus as OrderRecord['status'] };
        }
        return order;
      });
      return changed ? { ...prev, orders: nextOrders } : prev;
    });
  };

  const syncAccountSnapshotToServer = async (force = false) => {
    if (!supportAccountId || !activeAuthUid || hydratedUidRef.current !== activeAuthUid) return;
    const hasMeaningfulIdentity = Boolean(
      firebaseUser?.uid ||
      state.profile.email.trim() ||
      state.profile.phone.trim() ||
      state.orders.length > 0 ||
      state.transactions.length > 0
    );
    if (!hasMeaningfulIdentity) return;
    const payload = {
      accountId: supportAccountId,
      name: state.profile.name || 'Customer',
      email: state.profile.email || '',
      phone: state.profile.phone || '',
      orders: state.orders,
      transactions: state.transactions,
    };
    const fingerprint = JSON.stringify({
      accountId: payload.accountId,
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      orders: payload.orders.map((o) => `${o.id}:${o.status}:${o.amount}:${o.gb}`),
      transactions: payload.transactions.map((t) => `${t.reference || t.id}:${t.amount}:${t.type}`),
    });
    if (!force && fingerprint === lastSyncRef.current) return;
    lastSyncRef.current = fingerprint;
    try {
      const res = await fetch('/api/accounts/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as {
        status?: string;
        data?: { orderStatusOverrides?: Record<string, string> };
      } | null;
      if (res.ok && json?.data?.orderStatusOverrides) {
        applyOrderStatusOverrides(json.data.orderStatusOverrides);
      }
    } catch {
      // Allow retry on next state change
      lastSyncRef.current = '';
    }
  };

  useEffect(() => {
    if (!activeAuthUid || hydratedUidRef.current !== activeAuthUid) return;
    const timer = window.setTimeout(() => {
      void syncAccountSnapshotToServer(false);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAuthUid, supportAccountId, state.profile.name, state.profile.email, state.profile.phone, state.orders, state.transactions]);

  const mergedRetailPriceMap = useMemo(
    () => ({ ...retailPriceMap, ...fbBundlePriceMap }),
    [retailPriceMap, fbBundlePriceMap]
  );

  const mergedCheckerPriceMap = useMemo(
    () => ({ ...checkerPriceMap, ...fbCheckerPriceMap }),
    [checkerPriceMap, fbCheckerPriceMap]
  );

  const customerDisplayPlans = useMemo(() => {
    const hasBundleOverrides = Object.keys(mergedRetailPriceMap).length > 0;
    const hasCheckerOverrides = Object.keys(mergedCheckerPriceMap).length > 0;
    if (!isVipUser && !hasBundleOverrides && !hasCheckerOverrides) return livePlans;
    return livePlans.map((plan) => {
      if (plan.network === 'Checkers') {
        if (!hasCheckerOverrides) return plan;
        const rawKey = plan.label.replace(/\s*checker\s*$/i, '').trim().toUpperCase();
        const checkerPrice =
          mergedCheckerPriceMap[rawKey] ??
          mergedCheckerPriceMap[rawKey.replace(/\s+/g, '_')] ??
          mergedCheckerPriceMap[plan.id.replace(/^chk-/i, '').toUpperCase()];
        if (
          typeof checkerPrice === 'number' &&
          Number.isFinite(checkerPrice) &&
          checkerPrice > 0
        ) {
          return { ...plan, price: checkerPrice };
        }
        return plan;
      }
      const prefix = plan.network === 'ATigo' ? 'ATIGO' : plan.network.toUpperCase();
      const key = `${prefix}:${plan.gb}`;
      if (isVipUser) {
        const vipWholesale = vipWholesalePriceMap[key];
        if (typeof vipWholesale === 'number' && Number.isFinite(vipWholesale) && vipWholesale > 0) {
          return { ...plan, price: vipWholesale };
        }
        return plan;
      }
      const retail = mergedRetailPriceMap[key];
      if (typeof retail === 'number' && Number.isFinite(retail) && retail > 0) {
        return { ...plan, price: retail };
      }
      return plan;
    });
  }, [livePlans, isVipUser, vipWholesalePriceMap, mergedRetailPriceMap, mergedCheckerPriceMap]);

  const handleCustomerOrderFulfilled = (summary: CustomerOrderSummary) => {
    const isPaused =
      Boolean(summary.flagged) ||
      summary.status === 'paused' ||
      summary.orderStatus === 'paused';
    const orderRecord: OrderRecord = {
      id: summary.orderReference || summary.purchaseId || summary.reference || generateId('ORD'),
      network: summary.network,
      planLabel: `${summary.capacity}GB`,
      recipient: summary.phoneNumber,
      gb: summary.capacity,
      amount: summary.paidAmount,
      status: isPaused ? 'Paused' : mapOrderStatusLabel(summary.orderStatus),
      createdAt: summary.fulfilledAt || summary.createdAt || new Date().toISOString(),
      source: isPaused ? 'Flagged' : 'Single',
      orderReference: summary.orderReference || summary.reference,
      purchaseId: summary.purchaseId,
      paystackReference: summary.reference,
      wholesaleCost: summary.wholesaleCost,
      profit: summary.profit,
      ...(isPaused
        ? {
            flagged: true,
            matchedOrderRef: summary.matchedOrderRef,
            flagReason:
              'Duplicate order flagged automatically within 10 minutes. Please contact customer support.',
          }
        : {}),
    };

    setState((prev) => {
      if (prev.orders.some((o) => o.paystackReference === summary.reference)) {
        return prev;
      }

      return {
        ...prev,
        orders: [orderRecord, ...prev.orders],
        notifications: [
          {
            id: generateId('N'),
            title: isPaused ? 'Order Paused (Flagged)' : 'Customer Order Fulfilled',
            message: isPaused
              ? `${summary.network} ${summary.capacity}GB to ${summary.phoneNumber} was flagged automatically as a duplicate and paused. Please contact customer support.`
              : `${summary.network} ${summary.capacity}GB paid ₵${summary.paidAmount.toFixed(2)}.`,
            time: 'Just now',
            createdAt: new Date().toISOString(),
            source: 'order',
            read: false,
          },
          ...prev.notifications.slice(0, 9),
        ],
      };
    });

    void syncOrderToCloud(orderRecord);
  };

  const allAccountOrders = useMemo<OrderRecord[]>(() => {
    if (state.orders.length === 0) return [];
    const mergedMap = new Map<string, OrderRecord>();
    const refToKey = new Map<string, string>();

    const registerKeys = (order: OrderRecord, canonicalKey: string) => {
      [order.orderReference, order.purchaseId, order.transactionReference, order.id]
        .filter((v): v is string => Boolean(v && v.trim()))
        .forEach((v) => refToKey.set(v.trim().toLowerCase(), canonicalKey));
    };

    const isFullPhone = (val: string) =>
      /^\d{9,15}$/.test(val.replace(/\D/g, '')) && !val.includes('*');

    for (const order of state.orders) {
      const key = (order.orderReference || order.id).toLowerCase();
      mergedMap.set(key, { ...order });
      registerKeys(order, key);
    }

    for (const live of liveAccountOrders) {
      const candidateKeys = [
        live.orderReference,
        live.purchaseId,
        live.transactionReference,
        live.id,
      ]
        .filter((v): v is string => Boolean(v && v.trim()))
        .map((v) => v.trim().toLowerCase());

      let existingKey: string | undefined;
      for (const ck of candidateKeys) {
        const hit = refToKey.get(ck);
        if (hit) {
          existingKey = hit;
          break;
        }
      }

      if (existingKey) {
        const existing = mergedMap.get(existingKey)!;
        const recipient = isFullPhone(existing.recipient)
          ? existing.recipient
          : isFullPhone(live.recipient)
          ? live.recipient
          : existing.recipient && existing.recipient !== '—'
          ? existing.recipient
          : live.recipient;
        const decision = resolveMergedOrderStatus(existing, live.status, live.updatedAt);
        const merged: OrderRecord = {
          ...existing,
          recipient,
          status: decision.status,
          source: decision.source,
          updatedAt: decision.updatedAt || existing.updatedAt,
          orderReference: live.orderReference || existing.orderReference,
          purchaseId: live.purchaseId || existing.purchaseId,
          transactionReference: live.transactionReference || existing.transactionReference,
          processingMethod: live.processingMethod || existing.processingMethod,
        };
        mergedMap.set(existingKey, merged);
        registerKeys(merged, existingKey);
      }
    }

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [state.orders, liveAccountOrders]);

  const todayStats = useMemo(() => {
    const todayStr = new Date().toDateString();
    const todaysOrders = allAccountOrders.filter(
      (o) => new Date(o.createdAt).toDateString() === todayStr
    );
    const activeTodaysOrders = todaysOrders.filter(
      (o) => o.status !== 'Cancelled' && o.status !== 'Failed' && o.status !== 'Refunded'
    );
    return {
      ordersToday: todaysOrders.length,
      gbSoldToday: activeTodaysOrders.reduce(
        (sum, o) => sum + (Number.isFinite(o.gb) ? o.gb : 0),
        0
      ),
      revenueToday: Number(
        activeTodaysOrders
          .reduce((sum, o) => sum + (Number.isFinite(o.amount) ? o.amount : 0), 0)
          .toFixed(2)
      ),
    };
  }, [allAccountOrders]);

  const handleConfirmDeposit = ({
    amount,
    method,
    phone,
    reference,
  }: {
    amount: number;
    method: string;
    phone: string;
    reference?: string;
  }) => {
    const txRef = reference?.trim() || generateId('DEP');
    const nextBalance = Number((state.balance + amount).toFixed(2));
    const tx: TransactionRecord = {
      id: generateId('TX'),
      type: 'deposit',
      method,
      description: `Wallet deposit (${phone})`,
      amount,
      balanceAfter: nextBalance,
      createdAt: new Date().toISOString(),
      reference: txRef,
    };

    setState((prev) => {
      if (prev.transactions.some((t) => t.reference === txRef)) {
        return prev;
      }
      const resolvedBalance = Number((prev.balance + amount).toFixed(2));
      return {
        ...prev,
        balance: resolvedBalance,
        transactions: [{ ...tx, balanceAfter: resolvedBalance }, ...prev.transactions],
        notifications: [
          {
            id: generateId('N'),
            title: 'Wallet Credited',
            message: `GHS ${amount.toFixed(2)} added to your wallet via ${method}.`,
            time: 'Just now',
            createdAt: new Date().toISOString(),
            source: 'order',
            read: false,
          },
          ...prev.notifications.slice(0, 9),
        ],
      };
    });

    void syncTxToCloud(tx);
  };


  const handleSubmitOrder = async ({
    network,
    plan,
    recipient,
    quantity,
    idempotencyKey,
    skipSms,
    customRef,
  }: {
    network: NetworkId;
    plan: BundlePlan;
    recipient: string;
    quantity: number;
    idempotencyKey?: string;
    skipSms?: boolean;
    customRef?: string;
  }): Promise<{
    ok: boolean;
    error?: string;
    orderReference?: string;
    chargedAmount?: number;
    balanceAfter?: number;
    cards?: CheckerCard[];
    flagged?: boolean;
    message?: string;
  }> => {
    // Freeze purchases immediately if admin or monitor marked the network out of stock / maintenance
    if (network !== 'Checkers') {
      const netStatus = effectiveServiceAvailability.networks[network as ServiceNetworkKey];
      if (netStatus?.status === 'out_of_stock') {
        return {
          ok: false,
          error: `${netStatus.label} is currently Out of Stock. Ordering is paused until stock is turned back on.`,
        };
      }
      if (netStatus?.status === 'maintenance') {
        return {
          ok: false,
          error: `${netStatus.label} is temporarily under maintenance. Please try again later.`,
        };
      }
    }

    // Live Result Checkers purchase (single or bulk 1-20) when DATAMART_API_KEY is configured
    if (network === 'Checkers' && apiConfigured) {
      const checkerType = plan.label.toUpperCase().includes('BECE') ? 'BECE' : 'WAEC';
      const expectedTotal = Number((plan.price * quantity).toFixed(2));
      if (state.balance < expectedTotal) {
        return {
          ok: false,
          error: `Insufficient wallet balance (Balance: ₵${state.balance.toFixed(2)}, Required: ₵${expectedTotal.toFixed(2)}).`,
        };
      }

      if (quantity === 1) {
        const res = await purchaseCheckerCard({
          checkerType,
          phoneNumber: recipient,
          ...(customRef ? { ref: customRef } : {}),
          skipSms: Boolean(skipSms),
        });
        if (!res.ok || !res.payload.data) {
          return {
            ok: false,
            error: res.payload.message || 'Checker purchase failed. Nothing was charged if server returned an error.',
          };
        }
        const card = res.payload.data;
        const now = card.createdAt || new Date().toISOString();
        const chargedAmount =
          Number.isFinite(Number(plan.price)) && plan.price > 0
            ? Number(plan.price.toFixed(2))
            : Number(card.price ?? plan.price);
        const orderRecord: OrderRecord = {
          id: card.reference || card.purchaseId || generateId('CHK'),
          network: 'Checkers',
          planLabel: `${card.checkerType} Checker`,
          recipient,
          gb: 0,
          amount: chargedAmount,
          status: 'Completed',
          createdAt: now,
          source: 'Checker',
          pinSerial: `SN:${card.serialNumber} · PIN:${card.pin}`,
          orderReference: card.reference,
          purchaseId: card.purchaseId,
          transactionReference: card.transactionId,
        };
        const nextBalance = Number(Math.max(0, state.balance - chargedAmount).toFixed(2));
        const tx: TransactionRecord = {
          id: generateId('TX'),
          type: 'order',
          method: 'GigaMart Checkers',
          description: `${card.checkerType} Checker → ${recipient}`,
          amount: chargedAmount,
          balanceAfter: nextBalance,
          createdAt: now,
          reference: card.reference || card.transactionId || orderRecord.id,
        };

        // Persist BEFORE returning card to UI
        setState((prev) => ({
          ...prev,
          balance: Number(Math.max(0, prev.balance - chargedAmount).toFixed(2)),
          orders: [orderRecord, ...prev.orders],
          transactions: [tx, ...prev.transactions],
        }));

        void syncOrderToCloud(orderRecord);
        void syncTxToCloud(tx);

        return {
          ok: true,
          orderReference: card.reference,
          chargedAmount,
          balanceAfter: nextBalance,
          cards: [card],
        };
      }

      // Bulk checker purchase (2..20 cards of one type)
      const res = await purchaseCheckerBulk({
        checkerType,
        phoneNumber: recipient,
        quantity,
        ...(customRef ? { ref: customRef } : {}),
        skipSms: Boolean(skipSms),
      });
      if (!res.ok || !res.payload.data) {
        return {
          ok: false,
          error:
            res.status === 429
              ? 'Another bulk checker purchase is already running. Please wait for it to finish.'
              : res.payload.message || 'Bulk checker purchase failed.',
        };
      }
      const d = res.payload.data;
      const now = new Date().toISOString();
      const cards = d.cards ?? [];
      const unitPrice =
        Number.isFinite(Number(plan.price)) && plan.price > 0
          ? Number(plan.price.toFixed(2))
          : Number(d.pricePerCard ?? plan.price);
      const chargedTotal = Number((unitPrice * Math.max(cards.length, quantity)).toFixed(2));
      const newOrders: OrderRecord[] = cards.map((card) => ({
        id: card.reference || card.purchaseId || generateId('CHK'),
        network: 'Checkers',
        planLabel: `${card.checkerType} Checker`,
        recipient,
        gb: 0,
        amount: unitPrice,
        status: 'Completed',
        createdAt: card.createdAt || now,
        source: 'Checker',
        pinSerial: `SN:${card.serialNumber} · PIN:${card.pin}`,
        orderReference: card.reference,
        purchaseId: card.purchaseId,
      }));
      const nextBalance = Number(Math.max(0, state.balance - chargedTotal).toFixed(2));
      const tx: TransactionRecord = {
        id: generateId('TX'),
        type: 'order',
        method: 'GigaMart Checkers',
        description: `${quantity}x ${d.checkerType} Checker → ${recipient}`,
        amount: chargedTotal,
        balanceAfter: nextBalance,
        createdAt: now,
        reference: cards[0]?.reference || generateId('CHKB'),
      };

      setState((prev) => ({
        ...prev,
        balance: Number(Math.max(0, prev.balance - chargedTotal).toFixed(2)),
        orders: [...newOrders, ...prev.orders],
        transactions: [tx, ...prev.transactions],
      }));

      newOrders.forEach((o) => {
        void syncOrderToCloud(o);
      });
      void syncTxToCloud(tx);

      return {
        ok: true,
        orderReference: cards[0]?.reference,
        chargedAmount: chargedTotal,
        balanceAfter: nextBalance,
        cards,
      };
    }

    // Live DataMart API purchase when DATAMART_API_KEY is configured in Secrets
    if (network !== 'Checkers' && apiConfigured && idempotencyKey) {
      const expectedRetailPrice = Number(plan.price.toFixed(2));
      if (state.balance < expectedRetailPrice) {
        return {
          ok: false,
          error: `Insufficient wallet balance (Balance: ₵${state.balance.toFixed(2)}, Required: ₵${expectedRetailPrice.toFixed(2)}).`,
        };
      }

      // Client-side duplicate check BEFORE calling DataMart (protects across serverless cold starts)
      // Same network + same package (GB) + same phone number within 10 minutes -> pause & flag!
      const localDup = findDuplicateRecentOrder(allAccountOrders, network, plan.gb, recipient);
      if (localDup) {
        const now = new Date().toISOString();
        const flaggedRef = generateId('FLAG');
        const resolvedBalanceAfter = Number(
          Math.max(0, state.balance - expectedRetailPrice).toFixed(2)
        );
        const flaggedMessage =
          'This order was flagged automatically as a duplicate and paused before processing. Please contact customer support.';
        const orderRecord: OrderRecord = {
          id: flaggedRef,
          network,
          planLabel: `${plan.gb}GB`,
          recipient,
          gb: plan.gb,
          amount: expectedRetailPrice,
          status: 'Paused',
          createdAt: now,
          source: 'Flagged',
          orderReference: flaggedRef,
          flagged: true,
          matchedOrderRef: localDup.orderReference || localDup.id,
          flagReason: `Duplicate order within 10 minutes (${network} ${plan.gb}GB to ${recipient}).`,
        };
        const tx: TransactionRecord = {
          id: generateId('TX'),
          type: 'order',
          method: 'GigaMart Wallet',
          description: `${network} ${plan.gb}GB → ${recipient} (Paused)`,
          amount: expectedRetailPrice,
          balanceAfter: resolvedBalanceAfter,
          createdAt: now,
          reference: flaggedRef,
        };
        setState((prev) => ({
          ...prev,
          balance: Number(Math.max(0, prev.balance - expectedRetailPrice).toFixed(2)),
          orders: [orderRecord, ...prev.orders],
          transactions: [tx, ...prev.transactions],
          notifications: [
            {
              id: generateId('N'),
              title: 'Order Paused (Flagged)',
              message: `${network} ${plan.gb}GB to ${recipient} was flagged automatically as a duplicate and paused. Please contact customer support.`,
              time: 'Just now',
              createdAt: now,
              source: 'order',
              read: false,
            },
            ...prev.notifications.slice(0, 9),
          ],
        }));
        void syncOrderToCloud(orderRecord);
        void syncTxToCloud(tx);
        return {
          ok: true,
          flagged: true,
          orderReference: flaggedRef,
          chargedAmount: expectedRetailPrice,
          balanceAfter: resolvedBalanceAfter,
          message: flaggedMessage,
        };
      }

      const res = await purchaseDataBundle({
        phoneNumber: recipient,
        network,
        capacity: plan.gb,
        idempotencyKey,
        accountId: supportAccountId,
        customerName: state.profile.name,
        customerEmail: state.profile.email,
      });

      if (!res.ok || !res.payload.data) {
        void loadServiceAvailability();
        const p = res.payload;
        if (res.status === 409 || p.code === 'REQUEST_IN_PROGRESS') {
          return {
            ok: false,
            error: 'This purchase is already being processed. Please wait a moment.',
          };
        }
        if (
          p.code === 'SERVICE_WALLET_LOW' ||
          p.code === 'INSUFFICIENT_BALANCE' ||
          /insufficient\s+(?:wallet\s+)?balance/i.test(p.message || '')
        ) {
          return {
            ok: false,
            error:
              'This bundle is temporarily unavailable right now. Please try again shortly or contact support.',
          };
        }
        return {
          ok: false,
          error: p.message || 'Purchase failed. Please retry safely.',
        };
      }

      const d = res.payload.data;
      const isServerFlagged =
        res.payload.status === 'flagged' || Boolean(d.flagged) || d.orderStatus === 'paused';
      const now = new Date().toISOString();
      // Always charge the authoritative admin-configured retail price shown on the bundle card
      // (never raw DataMart wholesale price).
      const chargedAmount =
        typeof d.retailPrice === 'number' && Number.isFinite(d.retailPrice) && d.retailPrice > 0
          ? Number(d.retailPrice.toFixed(2))
          : Number.isFinite(Number(plan.price)) && plan.price > 0
          ? expectedRetailPrice
          : Number(d.price);
      const wholesaleCost =
        typeof d.wholesalePrice === 'number' && Number.isFinite(d.wholesalePrice)
          ? Number(d.wholesalePrice.toFixed(2))
          : undefined;
      const resolvedBalanceAfter = Number(Math.max(0, state.balance - chargedAmount).toFixed(2));
      const orderRecord: OrderRecord = {
        id: d.orderReference || d.purchaseId || generateId('ORD'),
        network,
        planLabel: `${d.capacity}GB`,
        recipient,
        gb: d.capacity,
        amount: chargedAmount,
        status: isServerFlagged ? 'Paused' : mapOrderStatusLabel(d.orderStatus),
        createdAt: now,
        processingMethod: d.processingMethod,
        source: isServerFlagged ? 'Flagged' : 'Single',
        orderReference: d.orderReference,
        purchaseId: d.purchaseId,
        transactionReference: d.transactionReference,
        ...(isServerFlagged
          ? {
              flagged: true,
              matchedOrderRef: d.matchedOrderRef,
              flagReason: `Duplicate order within 10 minutes (${network} ${d.capacity}GB to ${recipient}).`,
            }
          : {}),
        ...(wholesaleCost !== undefined
          ? {
              wholesaleCost,
              profit: Number((chargedAmount - wholesaleCost).toFixed(2)),
            }
          : {}),
      };
      const tx: TransactionRecord = {
        id: generateId('TX'),
        type: 'order',
        method: 'GigaMart Wallet',
        description: isServerFlagged
          ? `${network} ${d.capacity}GB → ${recipient} (Paused)`
          : `${network} ${d.capacity}GB → ${recipient}`,
        amount: chargedAmount,
        balanceAfter: resolvedBalanceAfter,
        createdAt: now,
        reference: d.orderReference || d.transactionReference,
      };

      setState((prev) => ({
        ...prev,
        balance: Number(Math.max(0, prev.balance - chargedAmount).toFixed(2)),
        orders: [orderRecord, ...prev.orders],
        transactions: [tx, ...prev.transactions],
        notifications: [
          isServerFlagged
            ? {
                id: generateId('N'),
                title: 'Order Paused (Flagged)',
                message: `${network} ${d.capacity}GB to ${recipient} was flagged automatically as a duplicate and paused. Please contact customer support.`,
                time: 'Just now',
                createdAt: now,
                source: 'order' as const,
                read: false,
              }
            : {
                id: generateId('N'),
                title: 'Order Placed',
                message: `${network} ${d.capacity}GB paid ₵${chargedAmount.toFixed(2)}.`,
                time: 'Just now',
                createdAt: now,
                source: 'order' as const,
                read: false,
              },
          ...prev.notifications.slice(0, 9),
        ],
      }));

      void syncOrderToCloud(orderRecord);
      void syncTxToCloud(tx);

      if (isServerFlagged) {
        return {
          ok: true,
          flagged: true,
          orderReference: d.orderReference,
          chargedAmount,
          balanceAfter: resolvedBalanceAfter,
          message:
            d.message ||
            res.payload.message ||
            'This order was flagged automatically as a duplicate and paused before processing. Please contact customer support.',
        };
      }

      // Refresh order history only so DataMart's wholesale balance never overwrites
      // the deducted GigaMart Wallet package price.
      if (datamartUserId) {
        void loadLiveAccountOrders(datamartUserId);
      }

      return {
        ok: true,
        orderReference: d.orderReference,
        chargedAmount,
        balanceAfter: resolvedBalanceAfter,
      };
    }

    // Local preview fallback when DATAMART_API_KEY is not yet configured (or Checkers)
    const fallbackCharged = Number((plan.price * quantity).toFixed(2));
    const fallbackBalanceAfter = Number(Math.max(0, state.balance - fallbackCharged).toFixed(2));
    const now = new Date().toISOString();
    const newOrders: OrderRecord[] = [];
    for (let i = 0; i < quantity; i++) {
      newOrders.push({
        id: generateId(network === 'Checkers' ? 'CHK' : 'ORD'),
        network,
        planLabel: plan.label,
        recipient,
        gb: plan.gb,
        amount: plan.price,
        status: 'Delivered',
        createdAt: now,
        source: network === 'Checkers' ? 'Checker' : 'Single',
        pinSerial: network === 'Checkers' ? generateCheckerPin() : undefined,
      });
    }
    const tx: TransactionRecord = {
      id: generateId('TX'),
      type: 'order',
      method: 'Wallet',
      description: `${network} ${plan.label}${quantity > 1 ? ` x${quantity}` : ''} → ${recipient}`,
      amount: fallbackCharged,
      balanceAfter: fallbackBalanceAfter,
      createdAt: now,
      reference: newOrders[0].id,
    };

    setState((prev) => {
      const nextBalance = Number(Math.max(0, prev.balance - fallbackCharged).toFixed(2));
      return {
        ...prev,
        balance: nextBalance,
        orders: [...newOrders, ...prev.orders],
        transactions: [{ ...tx, balanceAfter: nextBalance }, ...prev.transactions],
      };
    });

    newOrders.forEach((o) => {
      void syncOrderToCloud(o);
    });
    void syncTxToCloud(tx);

    return {
      ok: true,
      chargedAmount: fallbackCharged,
      balanceAfter: fallbackBalanceAfter,
    };
  };

  const handleSelectNetwork = (network: NetworkId) => {
    if (network === 'MTN') {
      setActiveView('mtn');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (network === 'ATigo') {
      setActiveView('atigo');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (network === 'Telecel') {
      setActiveView('telecel');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSelectedNetwork(network);
  };

  const handleQuickAction = (action: QuickActionId) => {
    switch (action) {
      case 'order':
      case 'data':
        handleSelectNetwork('MTN');
        break;
      case 'deposit':
        openDepositPage();
        break;
      case 'trans':
        setActiveView('transactions');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'bulk':
        setActiveView('bulk');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'security':
        setSecurityOpen(true);
        break;
    }
  };

  const handleChangeTheme = (theme: AccentTheme) => {
    setState((prev) => ({ ...prev, theme }));
    void syncSettingsToCloud(state.profile, theme);
  };

  const handleSaveProfile = (profile: UserProfile) => {
    setState((prev) => ({ ...prev, profile }));
    void syncSettingsToCloud(profile, state.theme);
  };

  const handleSelectAvatar = (avatarId: string) => {
    const nextProfile: UserProfile = { ...state.profile, avatarId };
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, avatarId },
    }));
    void syncSettingsToCloud(nextProfile, state.theme);
  };

  const resolvedAccountCreatedAt = useMemo(() => {
    if (cloudAccountCreatedAt) {
      const parsed = parseTimestampMs(cloudAccountCreatedAt);
      if (parsed) return new Date(parsed).toISOString();
    }
    const authCreationTime = firebaseUser?.metadata?.creationTime;
    if (authCreationTime) {
      const parsed = parseTimestampMs(authCreationTime);
      if (parsed) return new Date(parsed).toISOString();
    }
    return new Date().toISOString();
  }, [cloudAccountCreatedAt, firebaseUser?.metadata?.creationTime]);

  const combinedNotifications = useMemo<NotificationItem[]>(() => {
    const readSet = new Set(readNotificationIds);
    const items: NotificationItem[] = [];

    for (const b of broadcastNotifications) {
      items.push({
        id: b.id,
        title: b.title,
        message: b.message,
        time: formatRelativeTime(b.createdAtIso),
        createdAt: b.createdAtIso,
        source: 'admin',
        read: readSet.has(b.id),
      });
    }

    for (const n of state.notifications) {
      if (LEGACY_STATIC_NOTIFICATION_IDS.has(n.id)) continue;
      items.push({
        ...n,
        message: n.message.replace(/\s*\(wholesale[^)]*\)/gi, ''),
        time: n.createdAt ? formatRelativeTime(n.createdAt) : n.time,
        source: n.source ?? 'order',
        read: n.read || readSet.has(n.id),
      });
    }

    items.push({
      id: 'welcome',
      title: 'Welcome to GigaMart',
      message:
        'Top up your wallet anytime using Mobile Money to start placing instant data orders.',
      time: formatRelativeTime(resolvedAccountCreatedAt),
      createdAt: resolvedAccountCreatedAt,
      source: 'welcome',
      read: readSet.has('welcome'),
    });

    return items.sort(
      (a, b) => (parseTimestampMs(b.createdAt) ?? 0) - (parseTimestampMs(a.createdAt) ?? 0)
    );
  }, [broadcastNotifications, readNotificationIds, state.notifications, resolvedAccountCreatedAt]);

  const handleMarkAllRead = () => {
    const uid = firebaseUser?.uid ?? null;
    const mergedIds = Array.from(
      new Set([...readNotificationIds, ...combinedNotifications.map((n) => n.id)])
    );
    setReadNotificationIds(mergedIds);
    saveReadNotificationIds(uid, mergedIds);
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  };

  const handleMarkOneRead = (id: string) => {
    const uid = firebaseUser?.uid ?? null;
    if (!readNotificationIds.includes(id)) {
      const nextIds = [...readNotificationIds, id];
      setReadNotificationIds(nextIds);
      saveReadNotificationIds(uid, nextIds);
    }
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, read: true } : n
      ),
    }));
  };

  const handleUpdateOrderStatus = (reference: string, data: OrderStatusData) => {
    const refLower = reference.trim().toLowerCase();
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((order) => {
        const matches =
          order.orderReference?.toLowerCase() === refLower ||
          order.id.toLowerCase() === refLower ||
          (data.reference && order.orderReference?.toLowerCase() === data.reference.toLowerCase()) ||
          (data.orderId && order.purchaseId === data.orderId);
        if (!matches) return order;
        const incomingStatus = mapOrderStatusLabel(data.orderStatus);
        const decision = resolveMergedOrderStatus(order, incomingStatus, data.updatedAt);
        const updatedOrder: OrderRecord = {
          ...order,
          status: decision.status,
          source: decision.source,
          processingMethod: data.processingMethod ?? order.processingMethod,
          updatedAt: decision.updatedAt ?? order.updatedAt ?? new Date().toISOString(),
          orderReference: data.reference || order.orderReference,
          purchaseId: data.orderId || order.purchaseId,
          amount: Number.isFinite(data.price) ? data.price : order.amount,
          gb: Number.isFinite(data.capacity) ? data.capacity : order.gb,
        };
        if (!decision.keptExistingStatus) {
          void syncOrderToCloud(updatedOrder);
        }
        return updatedOrder;
      }),
    }));
  };

  const handleOrderCancelled = (reference: string, data: CancelOrderData) => {
    const refLower = reference.trim().toLowerCase();
    const cancelledAt = data.cancelledAt || new Date().toISOString();
    setState((prev) => {
      const updatedOrders = prev.orders.map((order) => {
        const matches =
          order.orderReference?.toLowerCase() === refLower ||
          order.id.toLowerCase() === refLower ||
          (data.reference && order.orderReference?.toLowerCase() === data.reference.toLowerCase()) ||
          (data.orderId && order.purchaseId === data.orderId);
        if (!matches) return order;
        const updatedOrder: OrderRecord = {
          ...order,
          status: 'Cancelled' as const,
          updatedAt: cancelledAt,
          orderReference: data.reference || order.orderReference,
          purchaseId: data.orderId || order.purchaseId,
        };
        void syncOrderToCloud(updatedOrder);
        return updatedOrder;
      });

      const refundRef = data.refundReference || `API-CANCEL-${data.orderId || reference}`;
      const shouldAddRefund =
        Boolean(data.refunded) &&
        !data.alreadyCancelled &&
        Number.isFinite(data.refundAmount) &&
        (data.refundAmount ?? 0) > 0 &&
        !prev.transactions.some((t) => t.reference === refundRef);

      const nextBalance = shouldAddRefund
        ? Number((prev.balance + (data.refundAmount ?? 0)).toFixed(2))
        : prev.balance;

      const refundTx: TransactionRecord | null = shouldAddRefund
        ? {
            id: generateId('TX'),
            type: 'refund' as const,
            method: 'GigaMart Refund',
            description: `Order cancelled (${data.reference || reference})`,
            amount: Number(data.refundAmount ?? 0),
            balanceAfter: nextBalance,
            createdAt: cancelledAt,
            reference: refundRef,
          }
        : null;

      if (refundTx) {
        void syncTxToCloud(refundTx);
      }

      const nextTransactions = refundTx
        ? [refundTx, ...prev.transactions]
        : prev.transactions;

      return {
        ...prev,
        balance: nextBalance,
        orders: updatedOrders,
        transactions: nextTransactions,
      };
    });
  };

  const handleBalanceUpdate = (nextBalance: number) => {
    if (!Number.isFinite(nextBalance) || nextBalance < 0) return;
    setState((prev) => ({
      ...prev,
      balance: Number(nextBalance.toFixed(2)),
    }));
  };

  const handleRecordWithdrawalTx = (record: WithdrawalRecord, isLocalPreview: boolean) => {
    const charged = Number(record.totalCharged ?? record.amount + (record.fee ?? 0));
    const fallbackBalance = Number.isFinite(Number(record.balanceAfter))
      ? Number(record.balanceAfter)
      : Number(Math.max(0, state.balance - charged).toFixed(2));
    const tx: TransactionRecord = {
      id: generateId('TX'),
      type: 'withdrawal',
      method: isLocalPreview ? 'MoMo (Preview)' : `MoMo (${record.recipient.network})`,
      description: `Withdrawal → ${record.recipient.phone}${
        record.recipient.name ? ` (${record.recipient.name})` : ''
      }`,
      amount: charged,
      balanceAfter: fallbackBalance,
      createdAt: record.createdAt || new Date().toISOString(),
      reference: record.reference,
    };

    setState((prev) => {
      const nextBalance = Number.isFinite(Number(record.balanceAfter))
        ? Number(record.balanceAfter)
        : Number(Math.max(0, prev.balance - charged).toFixed(2));
      if (prev.transactions.some((t) => t.reference === record.reference)) {
        return { ...prev, balance: nextBalance };
      }
      return {
        ...prev,
        balance: nextBalance,
        transactions: [{ ...tx, balanceAfter: nextBalance }, ...prev.transactions],
      };
    });

    void syncTxToCloud(tx);
  };

  const handleResetDemoData = () => {
    setState(DEFAULT_STATE);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    if (firebaseUser?.uid) {
      localStorage.removeItem(getUserStateStorageKey(firebaseUser.uid));
    }
    navigateToView('dashboard');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#09111f] text-white flex flex-col items-center justify-center gap-4 px-4">
        <GigaMartLogo size="lg" />
        <div className="w-7 h-7 rounded-full border-2 border-[var(--dm-accent-solid)] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!firebaseUser || googleAuthPending) {
    return (
      <AuthPage
        busy={firebaseAuthBusy}
        error={firebaseSyncError}
        colorMode={colorMode}
        onToggleColorMode={toggleColorMode}
        switchToSignupSignal={switchToSignupSignal}
        onClearError={() => setFirebaseSyncError(null)}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onGoogleSignIn={handleFirebaseSignIn}
        onForgotPassword={handleForgotPassword}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#09111f] text-white flex flex-col">
      <Header
        activeView={activeView}
        colorMode={colorMode}
        onToggleColorMode={toggleColorMode}
        onNavigate={(view) => {
          setWhatsAppOpen(false);
          navigateToView(view);
        }}
        onOpenDeposit={() => openDepositPage()}
        depositsFrozen={depositsFrozen}
        onOpenProfile={openProfilePage}
        onOpenVerifyNumber={() => setVerifyNumberOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenWhatsApp={() => setWhatsAppOpen((prev) => !prev)}
        notifications={combinedNotifications}
        balance={state.balance}
        userName={state.profile.name}
        isVip={isVipUser}
        avatarId={state.profile.avatarId}
        onSignOut={() => void handleFirebaseSignOut()}
      />

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-3.5 sm:pt-4 pb-6">
        {(activeView === 'mtn' || activeView === 'atigo' || activeView === 'telecel') && (
          <div className="mb-3">
            <button
              type="button"
              onClick={() => {
                setActiveView('dashboard');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Dashboard
            </button>
          </div>
        )}
        {customerNotice && (
          <div
            className={`mb-3.5 rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
              customerNotice.kind === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
            }`}
          >
            <span>{customerNotice.text}</span>
            <button
              type="button"
              onClick={() => setCustomerNotice(null)}
              className="text-white/80 hover:text-white font-bold shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeView === 'dashboard' && (
          <div className="space-y-3.5 sm:space-y-4">
            <HeroBanner
              profile={state.profile}
              theme={state.theme}
              onChangeTheme={handleChangeTheme}
              onOpenDeposit={() => openDepositPage()}
              depositsFrozen={depositsFrozen}
              onNavigate={navigateToView}
              onOpenVerifyNumber={() => setVerifyNumberOpen(true)}
              onOpenHelp={() => setHelpOpen(true)}
            />

            <NetworkOrderGrid
              serviceAvailability={effectiveServiceAvailability}
              onSelectNetwork={handleSelectNetwork}
            />

            <StatsBanner
              balance={state.balance}
              ordersToday={todayStats.ordersToday}
              gbSoldToday={todayStats.gbSoldToday}
              revenueToday={todayStats.revenueToday}
              depositsFrozen={depositsFrozen}
              onBalanceClick={() => openDepositPage()}
              onOrdersClick={() => setActiveView('orders')}
            />

            <RecentOrdersCard
              orders={allAccountOrders}
              onViewAll={() => setActiveView('orders')}
              onBuyData={() => handleSelectNetwork('MTN')}
            />

            <QuickActionsCard
              onAction={handleQuickAction}
              depositsFrozen={depositsFrozen}
            />
          </div>
        )}

        {activeView === 'mtn' && (
          <MtnBundlesView
            balance={state.balance}
            plans={customerDisplayPlans}
            defaultPhone={state.profile.phone}
            defaultEmail={state.profile.email}
            apiConfigured={apiConfigured}
            paystackConfigured={paystackConfigured}
            paystackMode={paystackMode}
            serviceStatus={effectiveServiceAvailability.networks.MTN}
            onRefreshAvailability={handleRefreshServiceAvailability}
            onOpenDeposit={() => openDepositPage()}
            depositsFrozen={depositsFrozen}
            onOpenHelp={() => setHelpOpen(true)}
            onOpenInfoPolicies={() => navigateToView('terms')}
            onRefreshAccount={refreshLiveAccountData}
            onCustomerOrderFulfilled={handleCustomerOrderFulfilled}
            onViewOrders={(info) => {
              if (info?.message) {
                setCustomerNotice({
                  kind: info.paused ? 'error' : 'success',
                  text: info.message,
                });
              }
              navigateToView('orders');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSubmitOrder={({ plan, recipient, idempotencyKey }) =>
              handleSubmitOrder({ network: 'MTN', plan, recipient, quantity: 1, idempotencyKey })
            }
          />
        )}

        {activeView === 'atigo' && (
          <AtigoBundlesView
            balance={state.balance}
            plans={customerDisplayPlans}
            defaultPhone={state.profile.phone}
            defaultEmail={state.profile.email}
            apiConfigured={apiConfigured}
            paystackConfigured={paystackConfigured}
            paystackMode={paystackMode}
            serviceStatus={effectiveServiceAvailability.networks.ATigo}
            onRefreshAvailability={handleRefreshServiceAvailability}
            onOpenDeposit={() => openDepositPage()}
            depositsFrozen={depositsFrozen}
            onOpenHelp={() => setHelpOpen(true)}
            onOpenInfoPolicies={() => navigateToView('terms')}
            onRefreshAccount={refreshLiveAccountData}
            onCustomerOrderFulfilled={handleCustomerOrderFulfilled}
            onViewOrders={(info) => {
              if (info?.message) {
                setCustomerNotice({
                  kind: info.paused ? 'error' : 'success',
                  text: info.message,
                });
              }
              navigateToView('orders');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSubmitOrder={({ plan, recipient, idempotencyKey }) =>
              handleSubmitOrder({ network: 'ATigo', plan, recipient, quantity: 1, idempotencyKey })
            }
          />
        )}

        {activeView === 'telecel' && (
          <TelecelBundlesView
            balance={state.balance}
            plans={customerDisplayPlans}
            defaultPhone={state.profile.phone}
            defaultEmail={state.profile.email}
            apiConfigured={apiConfigured}
            paystackConfigured={paystackConfigured}
            paystackMode={paystackMode}
            serviceStatus={effectiveServiceAvailability.networks.Telecel}
            onRefreshAvailability={handleRefreshServiceAvailability}
            onOpenDeposit={() => openDepositPage()}
            depositsFrozen={depositsFrozen}
            onOpenHelp={() => setHelpOpen(true)}
            onOpenInfoPolicies={() => navigateToView('terms')}
            onRefreshAccount={refreshLiveAccountData}
            onCustomerOrderFulfilled={handleCustomerOrderFulfilled}
            onViewOrders={(info) => {
              if (info?.message) {
                setCustomerNotice({
                  kind: info.paused ? 'error' : 'success',
                  text: info.message,
                });
              }
              navigateToView('orders');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSubmitOrder={({ plan, recipient, idempotencyKey }) =>
              handleSubmitOrder({ network: 'Telecel', plan, recipient, quantity: 1, idempotencyKey })
            }
          />
        )}

        {activeView === 'orders' && (
          <PurchaseHistoryView
            orders={state.orders}
            apiConfigured={apiConfigured}
            datamartUserId={datamartUserId}
            storeName={state.store.storeName}
            supportWhatsapp={state.store.whatsapp}
            onBack={() => setActiveView('dashboard')}
            onPlaceNewOrder={() => handleSelectNetwork('MTN')}
            onOpenChat={() => {
              setWhatsAppOpen(false);
              navigateToView('chat');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onRefreshAccount={refreshLiveAccountData}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onOrderCancelled={handleOrderCancelled}
          />
        )}

        {activeView === 'transactions' && (
          <CustomerTransactionsView
            transactions={state.transactions}
            orders={allAccountOrders}
            balance={state.balance}
            onBack={() => setActiveView('dashboard')}
            onRefreshAccount={refreshLiveAccountData}
          />
        )}

        {activeView === 'bulk' && (
          <BulkUnderDevelopment onBack={() => setActiveView('dashboard')} />
        )}

        {activeView === 'deposit' && (
          <DepositView
            balance={state.balance}
            defaultPhone={state.profile.phone}
            defaultEmail={state.profile.email}
            paystackConfigured={paystackConfigured}
            paystackMode={paystackMode}
            serviceAvailability={effectiveServiceAvailability}
            onBack={() => {
              setActiveView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onViewHistory={() => {
              setActiveView('transactions');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenHelp={() => setHelpOpen(true)}
            onOpenChat={() => {
              setWhatsAppOpen(false);
              navigateToView('chat');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenWhatsApp={() => {
              setWhatsAppOpen(true);
            }}
            onConfirmDeposit={handleConfirmDeposit}
            onDepositCelebration={(info) => setDepositCelebration(info)}
            depositsFrozen={depositsFrozen}
          />
        )}

        {activeView === 'notifications' && (
          <NotificationsView
            notifications={combinedNotifications}
            onBack={() => {
              navigateToView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onMarkAllRead={handleMarkAllRead}
            onMarkOneRead={handleMarkOneRead}
          />
        )}
        {activeView === 'profile' && (
          <ProfileSettingsView
            profile={state.profile}
            isVip={isVipUser}
            colorMode={colorMode}
            onChangeColorMode={setColorMode}
            onBack={() => {
              navigateToView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSave={handleSaveProfile}
            onSelectAvatar={handleSelectAvatar}
            onResetDemoData={handleResetDemoData}
            firebaseUser={
              firebaseUser
                ? {
                    uid: firebaseUser.uid,
                    email: firebaseUser.email,
                    displayName: firebaseUser.displayName,
                  }
                : null
            }
            firebaseAuthBusy={firebaseAuthBusy}
            firebaseSyncError={firebaseSyncError}
            onFirebaseSignIn={handleFirebaseSignIn}
            onFirebaseSignOut={handleFirebaseSignOut}
          />
        )}
        {activeView === 'subscriptions' && (
          <SubscriptionsView
            onBack={() => {
              navigateToView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenChat={() => {
              setWhatsAppOpen(false);
              navigateToView('chat');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenWhatsApp={() => {
              setWhatsAppOpen(true);
            }}
          />
        )}
        {activeView === 'chat' && (
          <LiveChatView
            accountId={supportAccountId}
            userName={state.profile.name}
            userEmail={state.profile.email}
            userPhone={state.profile.phone}
            walletBalance={state.balance}
            orders={state.orders}
            transactions={state.transactions}
            onBack={() => {
              navigateToView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenWhatsApp={() => setWhatsAppOpen(true)}
            onOpenInfoPages={() => {
              navigateToView('about');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}
        {isInfoPage(activeView) && (
          <InfoPagesView
            page={activeView}
            onSelectPage={(nextPage) => {
              navigateToView(nextPage);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onBack={() => {
              navigateToView('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenChat={() => {
              setWhatsAppOpen(false);
              navigateToView('chat');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenWhatsApp={() => {
              setWhatsAppOpen(true);
            }}
          />
        )}
      </main>

      <Footer
        onNavigate={navigateToView}
        onSelectNetwork={handleSelectNetwork}
        onOpenProfile={openProfilePage}
        onOpenWhatsApp={() => {
          setWhatsAppOpen(true);
        }}
        onOpenInfo={(doc) => {
          if (doc === 'terms' || doc === 'privacy') {
            navigateToView(doc);
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
          }
          setInfoDoc(doc);
        }}
      />

      {whatsAppOpen && <WhatsAppPopover onClose={() => setWhatsAppOpen(false)} />}

      {depositCelebration && (
        <DepositConfettiOverlay
          info={depositCelebration}
          durationSeconds={7}
          onFinish={() => {
            setDepositCelebration(null);
            navigateToView('dashboard');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {selectedNetwork && (
        <OrderModal
          network={selectedNetwork}
          balance={state.balance}
          plans={customerDisplayPlans}
          checkerProducts={checkerProducts}
          defaultPhone={state.profile.phone}
          apiConfigured={apiConfigured}
          depositsFrozen={depositsFrozen}
          onClose={() => setSelectedNetwork(null)}
          onOpenDeposit={() => openDepositPage()}
          onSubmitOrder={handleSubmitOrder}
        />
      )}

      {verifyNumberOpen && (
        <VerifyNumberModal
          onClose={() => setVerifyNumberOpen(false)}
          onGoToNetwork={(netView) => {
            navigateToView(netView);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

      {securityOpen && (
        <SecurityModal onClose={() => setSecurityOpen(false)} />
      )}

      {infoDoc && (
        <InfoDocModal doc={infoDoc} onClose={() => setInfoDoc(null)} />
      )}
    </div>
  );
}
