import { TouchEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  Crown,
  Database,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Package,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  Users,
  Wallet,
  Wifi,
} from 'lucide-react';
import { AdminSecurityTab } from './AdminSecurityTab';
import { AtigoLogo, MtnLogo, TelecelLogo } from './BrandLogos';
import { BUNDLE_PLANS, NETWORK_META } from '../data/catalog';
import { DeliveryTrackerData, formatNetworkCode } from '../lib/datamartApi';
import {
  constantTimeEqualHex,
  generateSaltHex,
  hashPbkdf2Sha256,
} from '../lib/cryptoHash';
import { formatRelativeTime } from '../lib/timeAgo';
import {
  BroadcastNotification,
  checkIsFirebaseAdmin,
  clearSupportThreadInFirebase,
  createBroadcastNotificationInFirebase,
  deleteBroadcastNotificationInFirebase,
  deleteFirebaseAccount,
  deleteVerifiedNumberFromFirebase,
  DEFAULT_NETWORK_AVAILABILITY,
  FirebaseAdminAuthConfig,
  FirebaseRecentlyDeletedAccount,
  getCurrentFirebaseUid,
  loadAdminAuthConfigFromFirebase,
  loadAllFirebaseAccounts,
  loadAllFlaggedOrdersFromFirebase,
  loadFirebaseAccountDetail,
  loadGlobalPricingFromFirebase,
  loadRecentlyDeletedFromFirebase,
  loadVerifiedNumbersFromFirebase,
  markSupportThreadReadInFirebase,
  NetworkAvailabilitySnapshot,
  permanentlyDeleteAccountFromFirebase,
  restoreDeletedAccountFromFirebase,
  saveAdminAuthConfigToFirebase,
  saveGlobalPricingToFirebase,
  saveNetworkAvailabilityToFirebase,
  saveVerifiedNumberInFirebase,
  sendSupportMessageToFirebase,
  setFirebaseAccountVip,
  subscribeAllSupportThreads,
  subscribeBroadcastNotifications,
  subscribeNetworkAvailability,
  subscribeSupportMessages,
  updateOrderStatusInFirebase,
  VerifiedNetworkName,
  VerifiedNumberRecord,
} from '../lib/firebaseSync';

const FIREBASE_SESSION_TOKEN = '__FIREBASE_ADMIN_SESSION__';

const ORDER_STATUS_OPTIONS = [
  'Pending',
  'Processing',
  'Waiting',
  'Delivered',
  'Completed',
  'Failed',
  'Refunded',
  'Cancelled',
] as const;

interface AdminAccountSummary {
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

interface AdminOrderRecord {
  id: string;
  network: string;
  planLabel: string;
  recipient: string;
  gb: number;
  amount: number;
  status: string;
  createdAt: string;
  updatedAt?: string;
  source?: string;
  orderReference?: string;
  docId?: string;
}

interface AdminTxRecord {
  id: string;
  type: string;
  method: string;
  description: string;
  amount: number;
  balanceAfter: number;
  createdAt: string;
  reference: string;
}

interface AdminMessage {
  id: string;
  from: 'user' | 'admin';
  text: string;
  createdAt: string;
  readByAdmin: boolean;
}

interface AdminAccountDetail extends AdminAccountSummary {
  orders: AdminOrderRecord[];
  transactions: AdminTxRecord[];
  messages: AdminMessage[];
}

interface AdminMessageThread {
  accountId: string;
  name: string;
  email: string;
  phone: string;
  unreadCount: number;
  totalCount: number;
  lastMessage: AdminMessage;
  messages: AdminMessage[];
}

interface AdminBundlePriceRow {
  key: string;
  network: 'MTN' | 'ATigo' | 'Telecel';
  gb: number;
  wholesalePrice: number;
  effectivePrice: number;
  customOverride: number | null;
}

interface AdminCheckerPriceRow {
  name: string;
  description: string;
  basePrice: number;
  effectivePrice: number;
  customOverride: number | null;
  inStock: boolean;
  stockCount: number;
}

const API_BASE = String(import.meta.env.VITE_STOREFRONT_API_URL || '')
  .trim()
  .replace(/\/+$/, '');

const CONVERSATION_ENDED_TEXT =
  'Conversation ended by GigaMart Agent. You are now back with the GigaMart Virtual Assistant — ask any basic question anytime, or tap "Speak with an agent" if you need human support again.';

function isConversationEndedMessage(text: string): boolean {
  const normalized = (text || '').trim().toLowerCase();
  return (
    normalized === CONVERSATION_ENDED_TEXT.toLowerCase() ||
    normalized.startsWith('conversation ended by gigamart agent')
  );
}

export type AdminTab =
  | 'accounts'
  | 'vip'
  | 'flagged'
  | 'pause-deposits'
  | 'messages'
  | 'notifications'
  | 'pricing'
  | 'availability'
  | 'tracker'
  | 'verify'
  | 'recently-deleted'
  | 'security';

export const ADMIN_TAB_ORDER: AdminTab[] = [
  'accounts',
  'vip',
  'flagged',
  'pause-deposits',
  'messages',
  'notifications',
  'pricing',
  'availability',
  'tracker',
  'verify',
  'recently-deleted',
  'security',
];

export interface AdminPanelMeta {
  accountsCount: number;
  vipCount: number;
  recentlyDeletedCount: number;
  unreadMessages: number;
  notificationsCount: number;
  verifiedCount: number;
  outOfStockCount: number;
  flaggedCount: number;
  depositsFrozen?: boolean;
}

interface AdminPanelViewProps {
  onBack?: () => void;
  onPricingChanged?: () => void;
  onOrderStatusChanged?: () => void;
  hideBackButton?: boolean;
  activeTab?: AdminTab;
  onTabChange?: (tab: AdminTab) => void;
  onMetaChange?: (meta: AdminPanelMeta) => void;
  onPanelAuthChange?: (authenticated: boolean) => void;
}

function normalizeGhanaPhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('233') && digits.length >= 12) {
    return `0${digits.slice(3, 12)}`;
  }
  if (digits.length === 9 && /^[235]/.test(digits)) {
    return `0${digits}`;
  }
  return digits.slice(0, 10);
}

function formatDateTime(iso: string) {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso || '—';
  return dt.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatWholesale(val: number) {
  if (!Number.isFinite(val) || val > 100000) return 'Anomaly';
  return `₵${val.toFixed(2)}`;
}

function formatRetentionRemaining(expiresAtMs: number, currentNowMs: number): string {
  const remainingMs = Math.max(0, expiresAtMs - currentNowMs);
  if (remainingMs <= 0) return 'Expiring';
  const totalMinutes = Math.floor(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  if (minutes > 0) return `${minutes}m left`;
  return '< 1m left';
}

export function AdminPanelView({
  onBack,
  onPricingChanged,
  onOrderStatusChanged,
  hideBackButton = false,
  activeTab: controlledTab,
  onTabChange,
  onMetaChange,
  onPanelAuthChange,
}: AdminPanelViewProps) {
  // Token kept strictly in React memory (never persisted in browser storage)
  const [token, setToken] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const [adminUser, setAdminUser] = useState<string>('');
  const [authLoading, setAuthLoading] = useState(true);
  const [requiresSetup, setRequiresSetup] = useState(false);
  const [authSource, setAuthSource] = useState<'env' | 'setup' | 'unconfigured'>('unconfigured');
  const [backendMode, setBackendMode] = useState<'server' | 'firebase'>('server');
  const [fbAuthConfig, setFbAuthConfig] = useState<FirebaseAdminAuthConfig | null>(null);

  // Login / First-run setup form
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  // Active tab & selection
  const [internalTab, setInternalTab] = useState<AdminTab>('accounts');
  const activeTab = controlledTab ?? internalTab;
  const tabNavRef = useRef<HTMLElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; at: number; skip: boolean } | null>(null);

  const selectTab = (nextTab: AdminTab) => {
    if (controlledTab === undefined) {
      setInternalTab(nextTab);
    }
    onTabChange?.(nextTab);
    if (nextTab !== 'accounts') setSelectedAccountId(null);
  };

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);

  // Data states
  const [accounts, setAccounts] = useState<AdminAccountSummary[]>([]);
  const [accountDetail, setAccountDetail] = useState<AdminAccountDetail | null>(null);
  const [accountSearch, setAccountSearch] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusSavingId, setStatusSavingId] = useState<string | null>(null);

  const [threads, setThreads] = useState<AdminMessageThread[]>([]);
  const [replyText, setReplyText] = useState('');
  const [replySending, setReplySending] = useState(false);
  const [detailReplyText, setDetailReplyText] = useState('');
  const [detailReplySending, setDetailReplySending] = useState(false);

  const [bundles, setBundles] = useState<AdminBundlePriceRow[]>([]);
  const [checkers, setCheckers] = useState<AdminCheckerPriceRow[]>([]);
  const [pricingFilter, setPricingFilter] = useState<'ALL' | 'MTN' | 'ATigo' | 'Telecel'>('ALL');
  const [bundleDrafts, setBundleDrafts] = useState<Record<string, string>>({});
  const [checkerDrafts, setCheckerDrafts] = useState<Record<string, string>>({});
  const [savingPriceKey, setSavingPriceKey] = useState<string | null>(null);

  const [trackerData, setTrackerData] = useState<DeliveryTrackerData | null>(null);
  const [trackerError, setTrackerError] = useState('');
  const [networkAvail, setNetworkAvail] = useState<NetworkAvailabilitySnapshot>(
    DEFAULT_NETWORK_AVAILABILITY
  );
  const [selectedAvailNetwork, setSelectedAvailNetwork] =
    useState<VerifiedNetworkName | null>(null);
  const [savingAvailNetwork, setSavingAvailNetwork] =
    useState<VerifiedNetworkName | null>(null);
  const [availError, setAvailError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [fbAdminStatus, setFbAdminStatus] = useState<'checking' | 'connected' | 'needs_setup'>('checking');
  const [fbUid] = useState<string>(() => getCurrentFirebaseUid() || '');
  const [uidCopied, setUidCopied] = useState(false);
  const [fbBundleOverrides, setFbBundleOverrides] = useState<Record<string, number>>({});
  const [fbCheckerOverrides, setFbCheckerOverrides] = useState<Record<string, number>>({});
  const serverThreadsRef = useRef<AdminMessageThread[]>([]);
  const fbThreadsRef = useRef<AdminMessageThread[]>([]);
  const [fbThreadsList, setFbThreadsList] = useState<AdminMessageThread[]>([]);
  const detailChatScrollRef = useRef<HTMLDivElement>(null);
  const threadChatScrollRef = useRef<HTMLDivElement>(null);
  const detailTextareaRef = useRef<HTMLTextAreaElement>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const lastDetailScrollStateRef = useRef<{ accountId: string | null; lastMsgId: string | null }>({
    accountId: null,
    lastMsgId: null,
  });
  const lastThreadScrollStateRef = useRef<{ threadId: string | null; lastMsgId: string | null }>({
    threadId: null,
    lastMsgId: null,
  });

  const resizeAdminTextarea = (el?: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  // Broadcast notifications state
  const [broadcastNotifications, setBroadcastNotifications] = useState<BroadcastNotification[]>([]);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifPosting, setNotifPosting] = useState(false);
  const [notifDeletingId, setNotifDeletingId] = useState<string | null>(null);
  const [notifError, setNotifError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmClearChatId, setConfirmClearChatId] = useState<string | null>(null);
  const [clearingChatId, setClearingChatId] = useState<string | null>(null);
  const [confirmEndChatId, setConfirmEndChatId] = useState<string | null>(null);
  const [endingChatId, setEndingChatId] = useState<string | null>(null);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);
  const [deletingAccountId, setDeletingAccountId] = useState<string | null>(null);
  const [recentlyDeleted, setRecentlyDeleted] = useState<FirebaseRecentlyDeletedAccount[]>([]);
  const [recentlyDeletedLoading, setRecentlyDeletedLoading] = useState(false);
  const [restoringAccountId, setRestoringAccountId] = useState<string | null>(null);
  const [purgingAccountId, setPurgingAccountId] = useState<string | null>(null);
  const [confirmPurgeAccountId, setConfirmPurgeAccountId] = useState<string | null>(null);
  const [togglingVipId, setTogglingVipId] = useState<string | null>(null);
  const [vipAddOpen, setVipAddOpen] = useState(false);
  const [vipAddSearch, setVipAddSearch] = useState('');

  // Verified numbers directory & verification form state
  const [verifiedNumbers, setVerifiedNumbers] = useState<VerifiedNumberRecord[]>([]);
  const [verifiedLoading, setVerifiedLoading] = useState(false);
  const [verifyNetwork, setVerifyNetwork] = useState<VerifiedNetworkName>('MTN');
  const [verifyPhoneInput, setVerifyPhoneInput] = useState('');
  const [verifyNoteInput, setVerifyNoteInput] = useState('');
  const [verifyingBusy, setVerifyingBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    status: 'verified' | 'warning' | 'error';
    phone: string;
    network: VerifiedNetworkName;
    title: string;
    detail: string;
    canForceSave?: boolean;
  } | null>(null);
  const [verifiedSearch, setVerifiedSearch] = useState('');
  const [verifiedNetworkFilter, setVerifiedNetworkFilter] = useState<'ALL' | VerifiedNetworkName>('ALL');
  const [verifiedSourceFilter, setVerifiedSourceFilter] = useState<'ALL' | 'delivered' | 'admin'>('ALL');
  const [removingVerifiedId, setRemovingVerifiedId] = useState<string | null>(null);

  // Flagged duplicate orders state
  interface CombinedFlaggedOrder {
    id: string;
    docId?: string;
    accountId?: string;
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
    paymentMethod: 'wallet' | 'momo';
    reason: string;
    matchedOrderRef?: string;
    createdAt: string;
    hasServerRecord: boolean;
  }
  const [flaggedOrders, setFlaggedOrders] = useState<CombinedFlaggedOrder[]>([]);
  const [flaggedLoading, setFlaggedLoading] = useState(false);
  const [flaggedFilter, setFlaggedFilter] = useState<'ALL' | 'paused' | 'approved' | 'refunded'>('ALL');
  const [flaggedActionId, setFlaggedActionId] = useState<string | null>(null);

  const applySession = (nextToken: string | null, nextUsername?: string) => {
    tokenRef.current = nextToken;
    setToken(nextToken);
    if (nextUsername !== undefined) {
      setAdminUser(nextUsername);
    }
  };

  const flashNotice = (kind: 'ok' | 'err', text: string) => {
    setBannerNotice({ kind, text });
    window.setTimeout(() => {
      setBannerNotice((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const verifyAgainstFirebaseConfig = async (
    username: string,
    password: string,
    cfg: FirebaseAdminAuthConfig
  ): Promise<boolean> => {
    const candidateHash = await hashPbkdf2Sha256(password, cfg.salt);
    return (
      username.trim() === cfg.username &&
      constantTimeEqualHex(candidateHash, cfg.passwordHash)
    );
  };

  const syncCredentialsToFirebase = async (
    username: string,
    password: string,
    existingCfg: FirebaseAdminAuthConfig | null
  ) => {
    const isAdm = await checkIsFirebaseAdmin().catch(() => false);
    if (!isAdm) return;
    const salt = generateSaltHex(16);
    const passwordHash = await hashPbkdf2Sha256(password, salt);
    const saved = await saveAdminAuthConfigToFirebase({
      username,
      salt,
      passwordHash,
      securityQuestions: existingCfg?.securityQuestions ?? [],
    });
    if (saved.ok && saved.data) {
      setFbAuthConfig(saved.data);
      setFbAdminStatus('connected');
    }
  };

  const isServerSessionActive = () =>
    backendMode === 'server' &&
    Boolean(tokenRef.current) &&
    tokenRef.current !== FIREBASE_SESSION_TOKEN;

  const adminFetch = async (url: string, options: RequestInit = {}) => {
    const sentToken = tokenRef.current;
    if (backendMode === 'firebase' || sentToken === FIREBASE_SESSION_TOKEN) {
      return new Response(
        JSON.stringify({ status: 'error', message: 'Running in Firebase Admin mode.' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      );
    }
    const headers: Record<string, string> = {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers as Record<string, string> | undefined),
      ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
    };
    const res = await fetch(`${API_BASE}${url}`, { ...options, headers });
    if (res.status === 401) {
      const errBody = (await res
        .clone()
        .json()
        .catch(() => null)) as { code?: string } | null;
      if (
        sentToken &&
        sentToken === tokenRef.current &&
        errBody?.code === 'ADMIN_UNAUTHORIZED'
      ) {
        applySession(null, '');
        setAuthError('Your admin session expired. Please sign in again.');
      }
    }
    return res;
  };

  const fetchAuthStatusWithRetry = async () => {
    if (!API_BASE) return null;
    const attemptFetch = async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 5500);
      try {
        const res = await fetch(`${API_BASE}/api/admin/auth-status`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) {
          return null;
        }
        const json = (await res.json()) as {
          status?: 'success' | 'error';
          data?: {
            requiresSetup: boolean;
            source: 'env' | 'setup' | 'unconfigured';
          };
        };
        if (json.status === 'success' && json.data) {
          return json.data;
        }
        return null;
      } catch {
        return null;
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    const first = await attemptFetch();
    if (first) return first;
    await new Promise((resolve) => window.setTimeout(resolve, 700));
    return attemptFetch();
  };

  const checkAuthStatus = async () => {
    setAuthLoading(true);
    setAuthError('');
    try {
      const [serverData, isAdm] = await Promise.all([
        fetchAuthStatusWithRetry(),
        checkIsFirebaseAdmin().catch(() => false),
      ]);

      const fbRes = isAdm
        ? await loadAdminAuthConfigFromFirebase().catch(() => ({
            ok: false as const,
            data: null,
            permissionDenied: true,
            error: 'Could not read Firebase admin config.',
          }))
        : null;

      if (fbRes?.ok && fbRes.data) {
        setFbAuthConfig(fbRes.data);
        setFbAdminStatus('connected');
      } else if (fbRes?.permissionDenied) {
        setFbAdminStatus('needs_setup');
      } else if (isAdm) {
        setFbAdminStatus('connected');
      }

      if (serverData) {
        setBackendMode('server');
        if (serverData.requiresSetup && fbRes?.ok && fbRes.data) {
          setRequiresSetup(false);
          setAuthSource('setup');
        } else {
          setRequiresSetup(serverData.requiresSetup);
          setAuthSource(serverData.source);
        }
        return;
      }

      // Server unreachable (mobile deployment, cold start timeout, or static hosting)
      if (isAdm) {
        if (fbRes?.ok && fbRes.data) {
          setBackendMode('firebase');
          setFbAuthConfig(fbRes.data);
          setRequiresSetup(false);
          setAuthSource('setup');
          setAuthError('');
          return;
        }
        if (fbRes?.ok && !fbRes.data) {
          setBackendMode('firebase');
          setFbAuthConfig(null);
          setRequiresSetup(true);
          setAuthSource('unconfigured');
          setAuthError('');
          return;
        }
        setAuthError(
          fbRes?.permissionDenied
            ? 'Could not reach admin server, and Firebase Admin Auth needs the updated firestore.rules published (including /appConfig/adminAuth).'
            : fbRes?.error || 'Could not reach admin server or Firebase Admin Auth.'
        );
        return;
      }

      const signedInUid = getCurrentFirebaseUid();
      setAuthError(
        signedInUid
          ? 'Could not reach admin server, and this Firebase account is not linked as an Admin (or firestore.rules needs publishing). Check your connection or tap Retry Connection.'
          : 'Could not reach admin server. Sign in on the storefront with your GigaMart admin Google/email account first for mobile access, or tap Retry Connection.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  useEffect(() => {
    void checkAuthStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    onPanelAuthChange?.(!authLoading && Boolean(token));
    return () => {
      onPanelAuthChange?.(false);
    };
  }, [authLoading, token, onPanelAuthChange]);

  const loadAccounts = async () => {
    if (!tokenRef.current) return;
    const [serverRes, fbRes] = await Promise.all([
      isServerSessionActive()
        ? adminFetch('/api/admin/accounts').catch(() => null)
        : Promise.resolve(null),
      loadAllFirebaseAccounts().catch(() => ({ ok: false as const, permissionDenied: true })),
    ]);

    const merged = new Map<string, AdminAccountSummary>();

    if (serverRes && serverRes.ok) {
      const json = (await serverRes.json()) as { status: string; data?: AdminAccountSummary[] };
      if (json.status === 'success' && Array.isArray(json.data)) {
        for (const a of json.data) {
          merged.set(a.accountId, { ...a, isVip: Boolean(a.isVip) });
        }
      }
    }

    if (fbRes.ok && Array.isArray(fbRes.data)) {
      setFbAdminStatus('connected');
      for (const fa of fbRes.data) {
        const prev = merged.get(fa.accountId);
        merged.set(fa.accountId, {
          ...fa,
          isVip: Boolean(fa.isVip || prev?.isVip),
          ordersCount: Math.max(fa.ordersCount, prev?.ordersCount ?? 0),
          totalDeposited: Math.max(fa.totalDeposited, prev?.totalDeposited ?? 0),
          totalGbSold: Math.max(fa.totalGbSold, prev?.totalGbSold ?? 0),
          totalSpent: Math.max(fa.totalSpent, prev?.totalSpent ?? 0),
          messagesCount: Math.max(fa.messagesCount, prev?.messagesCount ?? 0),
          unreadMessagesCount: Math.max(fa.unreadMessagesCount, prev?.unreadMessagesCount ?? 0),
        });
      }
    } else if (fbRes.permissionDenied) {
      setFbAdminStatus('needs_setup');
    }

    setAccounts(
      Array.from(merged.values()).sort(
        (a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt)
      )
    );
  };

  const loadRecentlyDeleted = async () => {
    if (!tokenRef.current) return;
    setRecentlyDeletedLoading(true);
    try {
      const [fbRes, srvRes] = await Promise.all([
        loadRecentlyDeletedFromFirebase().catch(() => ({
          ok: false as const,
          permissionDenied: true,
        })),
        isServerSessionActive()
          ? adminFetch('/api/admin/recently-deleted').catch(() => null)
          : Promise.resolve(null),
      ]);

      const merged = new Map<string, FirebaseRecentlyDeletedAccount>();
      const cutoff = Date.now();

      if (srvRes && srvRes.ok) {
        const json = (await srvRes.json().catch(() => null)) as {
          status?: string;
          data?: FirebaseRecentlyDeletedAccount[];
        } | null;
        if (json?.status === 'success' && Array.isArray(json.data)) {
          for (const item of json.data) {
            if (Number(item.expiresAtMs ?? 0) > cutoff) {
              merged.set(item.accountId, { ...item, isVip: Boolean(item.isVip) });
            }
          }
        }
      }

      if (fbRes.ok && Array.isArray(fbRes.data)) {
        setFbAdminStatus('connected');
        for (const item of fbRes.data) {
          if (item.expiresAtMs > cutoff) {
            const prev = merged.get(item.accountId);
            merged.set(item.accountId, {
              ...item,
              ordersCount: Math.max(item.ordersCount, prev?.ordersCount ?? 0),
              transactionsCount: Math.max(item.transactionsCount, prev?.transactionsCount ?? 0),
              totalDeposited: Math.max(item.totalDeposited, prev?.totalDeposited ?? 0),
              totalGbSold: Math.max(item.totalGbSold, prev?.totalGbSold ?? 0),
              messagesCount: Math.max(item.messagesCount, prev?.messagesCount ?? 0),
            });
          }
        }
      } else if ('permissionDenied' in fbRes && fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
      }

      setRecentlyDeleted(
        Array.from(merged.values()).sort((a, b) => b.deletedAtMs - a.deletedAtMs)
      );
    } finally {
      setRecentlyDeletedLoading(false);
    }
  };

  const loadAccountDetail = async (id: string, silent = false) => {
    if (!tokenRef.current || !id) return;
    if (!silent) setDetailLoading(true);
    try {
      const [serverRes, fbRes] = await Promise.all([
        isServerSessionActive()
          ? adminFetch(`/api/admin/accounts/${encodeURIComponent(id)}`).catch(() => null)
          : Promise.resolve(null),
        loadFirebaseAccountDetail(id).catch(() => ({ ok: false as const, permissionDenied: true })),
      ]);

      let serverData: AdminAccountDetail | null = null;
      if (serverRes && serverRes.ok) {
        const json = (await serverRes.json()) as { status: string; data?: AdminAccountDetail };
        if (json.status === 'success' && json.data) serverData = json.data;
      }

      if (fbRes.ok && fbRes.data) {
        setFbAdminStatus('connected');
        const fd = fbRes.data;
        const orderMap = new Map<string, AdminOrderRecord>();
        for (const o of serverData?.orders ?? []) {
          orderMap.set(o.id, o);
        }
        for (const fo of fd.orders) {
          const prev = orderMap.get(fo.id);
          orderMap.set(fo.id, { ...prev, ...fo, docId: fo.docId });
        }
        const mergedOrders = Array.from(orderMap.values()).sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
        );

        const txMap = new Map<string, AdminTxRecord>();
        for (const t of serverData?.transactions ?? []) {
          txMap.set(t.reference || t.id, t);
        }
        for (const ft of fd.transactions) {
          txMap.set(ft.reference || ft.id, ft);
        }
        const mergedTx = Array.from(txMap.values()).sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
        );

        const msgMap = new Map<string, AdminMessage>();
        for (const m of serverData?.messages ?? []) {
          msgMap.set(m.id, m);
        }
        for (const fm of fd.messages) {
          msgMap.set(fm.id, {
            id: fm.id,
            from: fm.from,
            text: fm.text,
            createdAt: fm.createdAt,
            readByAdmin: true,
          });
        }
        const mergedMsgs = Array.from(msgMap.values()).sort(
          (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
        );

        let totalGbSold = 0;
        let totalSpent = 0;
        for (const o of mergedOrders) {
          const st = o.status.toLowerCase();
          if (st !== 'failed' && st !== 'cancelled' && st !== 'refunded') {
            totalGbSold += Number(o.gb ?? 0);
            totalSpent += Number(o.amount ?? 0);
          }
        }
        let totalDeposited = 0;
        for (const t of mergedTx) {
          if (t.type === 'deposit') totalDeposited += Number(t.amount ?? 0);
        }

        setAccountDetail({
          accountId: fd.accountId,
          name: fd.name || serverData?.name || 'Customer',
          email: fd.email || serverData?.email || '',
          phone: fd.phone || serverData?.phone || '',
          isVip: Boolean(fd.isVip || serverData?.isVip),
          createdAt: fd.createdAt || serverData?.createdAt || new Date().toISOString(),
          lastSeenAt: fd.lastSeenAt || serverData?.lastSeenAt || new Date().toISOString(),
          totalDeposited: Number(totalDeposited.toFixed(2)),
          totalGbSold: Number(totalGbSold.toFixed(2)),
          totalSpent: Number(totalSpent.toFixed(2)),
          ordersCount: mergedOrders.length,
          messagesCount: mergedMsgs.length,
          unreadMessagesCount: serverData?.unreadMessagesCount ?? 0,
          orders: mergedOrders,
          transactions: mergedTx,
          messages: mergedMsgs,
        });
        return;
      }

      if (fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
      }
      if (serverData) {
        setAccountDetail(serverData);
      }
    } finally {
      if (!silent) setDetailLoading(false);
    }
  };

  const mergeThreadLists = (srv: AdminMessageThread[], fb: AdminMessageThread[]) => {
    setThreads((prevThreads) => {
      const prevById = new Map<string, AdminMessageThread>();
      for (const p of prevThreads) prevById.set(p.accountId, p);

      const map = new Map<string, AdminMessageThread>();
      for (const t of srv) {
        const existingPrev = prevById.get(t.accountId);
        if (!existingPrev) {
          map.set(t.accountId, t);
        } else {
          const msgMap = new Map<string, AdminMessage>();
          for (const m of existingPrev.messages) msgMap.set(m.id, m);
          for (const m of t.messages) msgMap.set(m.id, m);
          const combined = Array.from(msgMap.values()).sort(
            (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
          );
          const prevLastMs = Date.parse(existingPrev.lastMessage?.createdAt || '') || 0;
          const srvLastMs = Date.parse(t.lastMessage?.createdAt || '') || 0;
          const latestMsg =
            combined[combined.length - 1] ??
            (prevLastMs > srvLastMs ? existingPrev.lastMessage : t.lastMessage);
          map.set(t.accountId, {
            ...existingPrev,
            ...t,
            unreadCount: Math.max(t.unreadCount, existingPrev.unreadCount),
            totalCount: Math.max(combined.length, t.totalCount, existingPrev.totalCount),
            lastMessage: latestMsg,
            messages: combined,
          });
        }
      }

      for (const ft of fb) {
        const base = map.get(ft.accountId) ?? prevById.get(ft.accountId);
        if (!base) {
          map.set(ft.accountId, ft);
        } else {
          const msgMap = new Map<string, AdminMessage>();
          for (const m of base.messages) msgMap.set(m.id, m);
          for (const m of ft.messages) msgMap.set(m.id, m);
          const combined = Array.from(msgMap.values()).sort(
            (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
          );
          const baseLastMs = Date.parse(base.lastMessage?.createdAt || '') || 0;
          const fbLastMs = Date.parse(ft.lastMessage?.createdAt || '') || 0;
          const latestCombined = combined[combined.length - 1];
          const latestCombinedMs = Date.parse(latestCombined?.createdAt || '') || 0;
          const lastMessage =
            fbLastMs >= baseLastMs && fbLastMs >= latestCombinedMs
              ? ft.lastMessage
              : latestCombined ?? (fbLastMs >= baseLastMs ? ft.lastMessage : base.lastMessage);

          map.set(ft.accountId, {
            ...base,
            name: ft.name || base.name,
            email: ft.email || base.email,
            phone: ft.phone || base.phone,
            unreadCount: ft.unreadCount,
            totalCount: Math.max(combined.length, ft.totalCount, base.totalCount),
            lastMessage,
            messages: combined,
          });
        }
      }

      return Array.from(map.values()).sort(
        (a, b) =>
          (Date.parse(b.lastMessage?.createdAt || '') || 0) -
          (Date.parse(a.lastMessage?.createdAt || '') || 0)
      );
    });
  };

  const loadMessages = async () => {
    if (!isServerSessionActive()) return;
    const res = await adminFetch('/api/admin/messages').catch(() => null);
    if (!res || !res.ok) return;
    const json = (await res.json()) as { status: string; data?: AdminMessageThread[] };
    if (json.status === 'success' && Array.isArray(json.data)) {
      serverThreadsRef.current = json.data;
      mergeThreadLists(json.data, fbThreadsRef.current);
    }
  };

  const applyCatalogPricing = (
    rawBundles: AdminBundlePriceRow[],
    rawCheckers: AdminCheckerPriceRow[],
    fbBundles: Record<string, number>,
    fbCheckers: Record<string, number>
  ) => {
    const nextBundles = rawBundles.map((b) => {
      const fbPrice = fbBundles[b.key];
      if (typeof fbPrice === 'number' && Number.isFinite(fbPrice) && fbPrice > 0) {
        return { ...b, effectivePrice: fbPrice, customOverride: fbPrice };
      }
      return b;
    });
    const nextCheckers = rawCheckers.map((c) => {
      const fbPrice = fbCheckers[c.name.toUpperCase()] ?? fbCheckers[c.name];
      if (typeof fbPrice === 'number' && Number.isFinite(fbPrice) && fbPrice > 0) {
        return { ...c, effectivePrice: fbPrice, customOverride: fbPrice };
      }
      return c;
    });
    setBundles(nextBundles);
    setCheckers(nextCheckers);
    const bDrafts: Record<string, string> = {};
    for (const b of nextBundles) {
      bDrafts[b.key] = String(b.effectivePrice);
    }
    setBundleDrafts(bDrafts);
    const cDrafts: Record<string, string> = {};
    for (const c of nextCheckers) {
      cDrafts[c.name] = String(c.effectivePrice);
    }
    setCheckerDrafts(cDrafts);
  };

  const loadPricing = async () => {
    if (!tokenRef.current) return;
    const [res, fbPricingRes] = await Promise.all([
      isServerSessionActive()
        ? adminFetch('/api/admin/pricing').catch(() => null)
        : Promise.resolve(null),
      loadGlobalPricingFromFirebase().catch(() => ({ ok: false as const })),
    ]);

    const fbBundles = fbPricingRes.ok && fbPricingRes.data ? fbPricingRes.data.bundlePrices : {};
    const fbCheckers = fbPricingRes.ok && fbPricingRes.data ? fbPricingRes.data.checkerPrices : {};
    setFbBundleOverrides(fbBundles);
    setFbCheckerOverrides(fbCheckers);

    if (res && res.ok) {
      const json = (await res.json().catch(() => null)) as {
        status?: string;
        data?: { bundles: AdminBundlePriceRow[]; checkers: AdminCheckerPriceRow[] };
      } | null;
      if (json?.status === 'success' && json.data) {
        applyCatalogPricing(json.data.bundles, json.data.checkers, fbBundles, fbCheckers);
        return;
      }
    }

    // Fallback catalog pricing when running in Firebase mode
    const fallbackBundles: AdminBundlePriceRow[] = BUNDLE_PLANS.filter(
      (p): p is typeof p & { network: 'MTN' | 'ATigo' | 'Telecel' } =>
        p.network === 'MTN' || p.network === 'ATigo' || p.network === 'Telecel'
    ).map((p) => {
      const key = `${p.network.toUpperCase()}:${p.gb}`;
      return {
        key,
        network: p.network,
        gb: p.gb,
        wholesalePrice: Number((p.price / 1.07).toFixed(2)),
        effectivePrice: p.price,
        customOverride: null,
      };
    });
    const fallbackCheckers: AdminCheckerPriceRow[] = ['BECE', 'WAEC'].map((name) => ({
      name,
      description: `${name} result checker`,
      basePrice: 15.7,
      effectivePrice: 15.7,
      customOverride: null,
      inStock: true,
      stockCount: 1,
    }));
    applyCatalogPricing(fallbackBundles, fallbackCheckers, fbBundles, fbCheckers);
  };

  const loadTracker = async () => {
    if (!tokenRef.current) return;
    setTrackerError('');
    try {
      const res = isServerSessionActive()
        ? await adminFetch('/api/admin/delivery-tracker')
        : await fetch(`${API_BASE}/api/delivery-tracker`, { cache: 'no-store' });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        setTrackerError(
          'Delivery Tracker endpoint is not available yet. Redeploy with DATAMART_API_KEY in Vercel Environment Variables.'
        );
        return;
      }
      const json = (await res.json()) as {
        status: string;
        message?: string;
        data?: DeliveryTrackerData;
      };
      if (res.ok && json.status === 'success' && json.data) {
        setTrackerData(json.data);
      } else {
        setTrackerError(json.message || 'Could not load DataMart delivery tracker right now.');
      }
    } catch {
      setTrackerError('Network error while contacting delivery tracker.');
    }
  };

  const loadVerifiedNumbers = async () => {
    if (!tokenRef.current) return;
    setVerifiedLoading(true);
    try {
      const res = await loadVerifiedNumbersFromFirebase();
      setVerifiedNumbers(res.items);
    } finally {
      setVerifiedLoading(false);
    }
  };

  const loadFlaggedOrders = async () => {
    setFlaggedLoading(true);
    try {
      const [fbRes, srvRes] = await Promise.all([
        loadAllFlaggedOrdersFromFirebase().catch(() => ({
          ok: false as const,
          data: [] as never[],
        })),
        isServerSessionActive()
          ? adminFetch('/api/admin/flagged-orders').catch(() => null)
          : Promise.resolve(null),
      ]);

      const merged = new Map<string, CombinedFlaggedOrder>();
      if (fbRes.ok && Array.isArray(fbRes.data)) {
        for (const f of fbRes.data) {
          const key = (f.orderReference || f.id).toLowerCase();
          merged.set(key, {
            id: f.id,
            docId: f.docId,
            accountId: f.accountId,
            customerName: f.customerName || 'Customer',
            customerEmail: f.customerEmail || '',
            customerPhone: f.customerPhone || '',
            network: f.network,
            planLabel: f.planLabel,
            gb: f.gb,
            recipient: f.recipient,
            amount: f.amount,
            status: f.status,
            orderReference: f.orderReference,
            paymentMethod: f.paystackReference ? 'momo' : 'wallet',
            reason:
              'Duplicate order flagged automatically within 10 minutes (same network, package, and phone).',
            createdAt: f.createdAt,
            hasServerRecord: false,
          });
        }
      }

      if (srvRes?.ok) {
        const json = (await srvRes.json().catch(() => null)) as {
          status?: string;
          data?: Array<{
            id: string;
            orderReference: string;
            network: string;
            capacity: number;
            phoneNumber: string;
            amount: number;
            paymentMethod: 'wallet' | 'momo';
            status: string;
            matchedOrderRef?: string;
            reason: string;
            createdAt: string;
            accountId?: string;
            customerName?: string;
            customerEmail?: string;
          }>;
        } | null;
        if (json?.status === 'success' && Array.isArray(json.data)) {
          for (const s of json.data) {
            const key = (s.orderReference || s.id).toLowerCase();
            const existing = merged.get(key);
            merged.set(key, {
              id: existing?.id || s.id,
              docId: existing?.docId,
              accountId: existing?.accountId || s.accountId,
              customerName: existing?.customerName || s.customerName || 'Customer',
              customerEmail: existing?.customerEmail || s.customerEmail || '',
              customerPhone: existing?.customerPhone || '',
              network: s.network || existing?.network || 'MTN',
              planLabel: existing?.planLabel || `${s.capacity}GB`,
              gb: s.capacity || existing?.gb || 0,
              recipient: s.phoneNumber || existing?.recipient || '',
              amount: s.amount || existing?.amount || 0,
              status:
                existing?.status && existing.status !== 'Paused'
                  ? existing.status
                  : s.status === 'paused'
                  ? 'Paused'
                  : s.status === 'approved'
                  ? 'Processing'
                  : s.status === 'refunded'
                  ? 'Refunded'
                  : s.status,
              orderReference: s.orderReference || existing?.orderReference || s.id,
              paymentMethod: s.paymentMethod || existing?.paymentMethod || 'wallet',
              reason:
                s.reason ||
                existing?.reason ||
                'Duplicate order flagged automatically within 10 minutes.',
              matchedOrderRef: s.matchedOrderRef || existing?.matchedOrderRef,
              createdAt: existing?.createdAt || s.createdAt,
              hasServerRecord: true,
            });
          }
        }
      }

      const list = Array.from(merged.values()).sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );
      setFlaggedOrders(list);
    } finally {
      setFlaggedLoading(false);
    }
  };

  const handleApproveFlaggedOrder = async (item: CombinedFlaggedOrder) => {
    if (!isServerSessionActive()) {
      flashNotice(
        'err',
        'Admin server session is required to unpause and forward this order to DataMart. Please sign in again.'
      );
      return;
    }
    setFlaggedActionId(item.id);
    try {
      const res = await adminFetch(
        `/api/admin/flagged-orders/${encodeURIComponent(item.orderReference || item.id)}/approve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            network: item.network,
            capacity: item.gb,
            phoneNumber: item.recipient,
            orderReference: item.orderReference || item.id,
            amount: item.amount,
            paymentMethod: item.paymentMethod,
            accountId: item.accountId,
            customerName: item.customerName,
            customerEmail: item.customerEmail,
            reason: item.reason,
          }),
        }
      ).catch(() => null);

      const json = (await res?.json().catch(() => null)) as {
        status?: string;
        message?: string;
        data?: { purchaseId?: string; datamartOrderRef?: string };
      } | null;

      if (!res?.ok || json?.status !== 'success') {
        flashNotice(
          'err',
          json?.message ||
            `Could not forward order ${item.orderReference} to DataMart. It remains Paused.`
        );
        return;
      }

      if (item.accountId && (item.docId || item.orderReference || item.id)) {
        const fbRes = await updateOrderStatusInFirebase(
          item.accountId,
          item.docId || item.orderReference || item.id,
          'Processing',
          { purchaseId: json.data?.purchaseId }
        ).catch(() => ({ ok: false as const }));
        if (fbRes.ok) {
          setFbAdminStatus('connected');
        }
      }

      flashNotice(
        'ok',
        `Order ${item.orderReference} unpaused — now showing Processing on the customer's page and forwarded to DataMart.`
      );
      await loadFlaggedOrders();
      onOrderStatusChanged?.();
    } finally {
      setFlaggedActionId(null);
    }
  };

  const handleRefundFlaggedOrder = async (item: CombinedFlaggedOrder) => {
    setFlaggedActionId(item.id);
    try {
      if (item.hasServerRecord && isServerSessionActive()) {
        await adminFetch(
          `/api/admin/flagged-orders/${encodeURIComponent(item.orderReference || item.id)}/reject`,
          { method: 'POST' }
        ).catch(() => undefined);
      }
      if (item.accountId && (item.docId || item.orderReference || item.id)) {
        const fbRes = await updateOrderStatusInFirebase(
          item.accountId,
          item.docId || item.orderReference || item.id,
          'Refunded'
        ).catch(() => ({ ok: false as const }));
        if (fbRes.ok) {
          setFbAdminStatus('connected');
        }
      }
      flashNotice(
        'ok',
        `Order ${item.orderReference} marked Refunded. Customer wallet will be credited automatically.`
      );
      await loadFlaggedOrders();
      onOrderStatusChanged?.();
    } finally {
      setFlaggedActionId(null);
    }
  };

  const refreshAll = async () => {
    if (!token) return;
    setRefreshing(true);
    try {
      await Promise.all([
        loadAccounts(),
        loadRecentlyDeleted(),
        loadFlaggedOrders(),
        loadMessages(),
        loadPricing(),
        loadTracker(),
        loadVerifiedNumbers(),
        selectedAccountId ? loadAccountDetail(selectedAccountId, true) : Promise.resolve(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    void checkIsFirebaseAdmin().then((isAdm) => {
      setFbAdminStatus(isAdm ? 'connected' : 'needs_setup');
    });
    void refreshAll();
    const unsubThreads = subscribeAllSupportThreads(
      (fbThreads) => {
        setFbAdminStatus('connected');
        const mapped: AdminMessageThread[] = fbThreads.map((ft) => ({
          accountId: ft.accountId,
          name: ft.name,
          email: ft.email,
          phone: ft.phone,
          unreadCount: ft.unreadForAdmin,
          totalCount: ft.messageCount,
          lastMessage: {
            id: `last-${ft.accountId}-${Date.parse(ft.updatedAtIso) || 0}`,
            from: ft.lastSender,
            text: ft.lastMessage,
            createdAt: ft.updatedAtIso,
            readByAdmin: ft.unreadForAdmin === 0,
          },
          messages: [],
        }));
        fbThreadsRef.current = mapped;
        setFbThreadsList(mapped);
        mergeThreadLists(serverThreadsRef.current, mapped);
      },
      (errInfo) => {
        if (errInfo.permissionDenied) {
          setFbAdminStatus('needs_setup');
        }
      }
    );

    const unsubNotifs = subscribeBroadcastNotifications(
      (items) => {
        setBroadcastNotifications(items);
        setNotifError('');
      },
      (errInfo) => {
        if (errInfo.permissionDenied) {
          setFbAdminStatus('needs_setup');
          setNotifError(
            'Publish the updated firestore.rules file in Firebase Console to enable posting notifications.'
          );
        } else {
          setNotifError(errInfo.error);
        }
      }
    );

    const unsubAvailability = subscribeNetworkAvailability(
      (avail) => {
        setNetworkAvail(avail);
        setAvailError('');
      },
      () => {
        // Keep current availability state if rules are not yet published
      }
    );

    if (isServerSessionActive()) {
      adminFetch('/api/admin/availability')
        .then((res) => (res.ok ? res.json() : null))
        .then((json: { status?: string; data?: Partial<NetworkAvailabilitySnapshot> } | null) => {
          if (json?.status === 'success' && json.data) {
            setNetworkAvail((prev) => ({
              ...prev,
              MTN: json.data?.MTN !== false,
              ATigo: json.data?.ATigo !== false,
              Telecel: json.data?.Telecel !== false,
            }));
          }
        })
        .catch(() => undefined);
    }

    return () => {
      unsubThreads();
      unsubNotifs();
      unsubAvailability();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const pollMs = activeTab === 'messages' ? 4_000 : 12_000;
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        setNowMs(Date.now());
        void loadMessages();
        if (activeTab === 'accounts' || activeTab === 'vip') void loadAccounts();
        if (activeTab === 'recently-deleted') void loadRecentlyDeleted();
        if (activeTab === 'flagged') void loadFlaggedOrders();
        if (activeTab === 'tracker') void loadTracker();
        if (activeTab === 'verify') void loadVerifiedNumbers();
      }
    }, pollMs);
    return () => {
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, activeTab]);

  useEffect(() => {
    const navEl = tabNavRef.current;
    if (!navEl) return;
    const activeBtn = navEl.querySelector(`[data-tab="${activeTab}"]`) as HTMLElement | null;
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeTab]);

  const handlePostNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = notifTitle.trim();
    const cleanMessage = notifMessage.trim();
    if (!cleanTitle || !cleanMessage) {
      setNotifError('Please enter both a title and a message.');
      return;
    }
    setNotifError('');
    setNotifPosting(true);
    try {
      const res = await createBroadcastNotificationInFirebase({
        title: cleanTitle,
        message: cleanMessage,
      });
      if (!res.ok) {
        if (res.permissionDenied) {
          setFbAdminStatus('needs_setup');
          setNotifError(
            'Permission denied. Make sure you published the latest firestore.rules (including /notifications) and your UID is in admins.'
          );
        } else {
          setNotifError(res.error || 'Could not post notification.');
        }
        return;
      }
      setNotifTitle('');
      setNotifMessage('');
      setNowMs(Date.now());
      flashNotice('ok', 'Notification posted! Every signed-in user can see it live.');
    } finally {
      setNotifPosting(false);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    setNotifDeletingId(id);
    setNotifError('');
    try {
      const res = await deleteBroadcastNotificationInFirebase(id);
      if (!res.ok) {
        if (res.permissionDenied) {
          setFbAdminStatus('needs_setup');
          setNotifError(
            'Permission denied while deleting. Check firestore.rules and admin UID.'
          );
        } else {
          setNotifError(res.error || 'Could not delete notification.');
        }
        return;
      }
      flashNotice('ok', 'Notification deleted.');
    } finally {
      setNotifDeletingId(null);
    }
  };

  useEffect(() => {
    const activeChatId = selectedThreadId || selectedAccountId;
    if (!token || !activeChatId) {
      return;
    }
    const unsubMsgs = subscribeSupportMessages(
      activeChatId,
      (fbMsgs) => {
        const mapped: AdminMessage[] = fbMsgs.map((m) => ({
          id: m.id,
          from: m.from,
          text: m.text,
          createdAt: m.createdAt,
          readByAdmin: true,
        }));
        setThreads((prev) =>
          prev.map((t) => {
            if (t.accountId !== activeChatId) return t;
            const msgMap = new Map<string, AdminMessage>();
            for (const m of t.messages) msgMap.set(m.id, m);
            for (const m of mapped) msgMap.set(m.id, m);
            const combined = Array.from(msgMap.values()).sort(
              (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
            );
            return {
              ...t,
              messages: combined,
              totalCount: Math.max(t.totalCount, combined.length),
              lastMessage: combined[combined.length - 1] ?? t.lastMessage,
            };
          })
        );
        if (selectedAccountId === activeChatId) {
          setAccountDetail((prev) => {
            if (!prev || prev.accountId !== activeChatId) return prev;
            const msgMap = new Map<string, AdminMessage>();
            for (const m of prev.messages) msgMap.set(m.id, m);
            for (const m of mapped) msgMap.set(m.id, m);
            return {
              ...prev,
              messages: Array.from(msgMap.values()).sort(
                (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
              ),
            };
          });
        }
      },
      () => undefined
    );
    return () => unsubMsgs();
  }, [token, selectedThreadId, selectedAccountId]);

  useEffect(() => {
    if (selectedAccountId && token) {
      void loadAccountDetail(selectedAccountId);
    } else {
      setAccountDetail(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAccountId, token]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const trimmedUsername = usernameInput.trim();
    if (!trimmedUsername || trimmedUsername.length < 2) {
      setAuthError('Enter a valid admin username (at least 2 characters).');
      return;
    }
    if (requiresSetup && passwordInput !== confirmPasswordInput) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      if (backendMode === 'firebase') {
        if (requiresSetup) {
          if (passwordInput.length < 4) {
            setAuthError('Password must be at least 4 characters.');
            return;
          }
          const salt = generateSaltHex(16);
          const passwordHash = await hashPbkdf2Sha256(passwordInput, salt);
          const saved = await saveAdminAuthConfigToFirebase({
            username: trimmedUsername,
            salt,
            passwordHash,
            securityQuestions: [],
          });
          if (!saved.ok || !saved.data) {
            setAuthError(saved.error || 'Could not save admin login to Firebase.');
            return;
          }
          setFbAuthConfig(saved.data);
          applySession(FIREBASE_SESSION_TOKEN, saved.data.username);
          setRequiresSetup(false);
          setAuthSource('setup');
          setPasswordInput('');
          setConfirmPasswordInput('');
          return;
        }

        const latestRes = await loadAdminAuthConfigFromFirebase().catch(() => null);
        const cfg = latestRes?.ok && latestRes.data ? latestRes.data : fbAuthConfig;
        if (!cfg) {
          setAuthError('No Firebase admin credentials found. Tap Retry Connection.');
          return;
        }
        const ok = await verifyAgainstFirebaseConfig(trimmedUsername, passwordInput, cfg);
        if (!ok) {
          setAuthError('Invalid admin username or password.');
          return;
        }
        setFbAuthConfig(cfg);
        applySession(FIREBASE_SESSION_TOKEN, cfg.username);
        setPasswordInput('');
        setConfirmPasswordInput('');
        return;
      }

      // Server mode
      const endpoint = requiresSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: trimmedUsername,
          password: passwordInput,
        }),
      }).catch(() => null);

      const ct = res?.headers.get('content-type') || '';
      if (!res || !ct.includes('application/json')) {
        // Server unavailable mid-request -> try Firebase Admin Auth fallback
        const latestRes = await loadAdminAuthConfigFromFirebase().catch(() => null);
        const cfg = latestRes?.ok && latestRes.data ? latestRes.data : fbAuthConfig;
        if (cfg && !requiresSetup) {
          const ok = await verifyAgainstFirebaseConfig(trimmedUsername, passwordInput, cfg);
          if (!ok) {
            setAuthError('Invalid admin username or password.');
            return;
          }
          setBackendMode('firebase');
          setFbAuthConfig(cfg);
          applySession(FIREBASE_SESSION_TOKEN, cfg.username);
          setPasswordInput('');
          setConfirmPasswordInput('');
          return;
        }
        setAuthError('Could not connect to admin server. Tap Retry Connection.');
        return;
      }

      const json = (await res.json()) as {
        status: 'success' | 'error';
        code?: string;
        message?: string;
        data?: { token: string; username: string };
      };

      // Fresh container has empty local store while Firebase Admin Auth already exists
      if (res.status === 409 && json.code === 'ADMIN_SETUP_REQUIRED' && fbAuthConfig) {
        const ok = await verifyAgainstFirebaseConfig(
          trimmedUsername,
          passwordInput,
          fbAuthConfig
        );
        if (!ok) {
          setAuthError('Invalid admin username or password.');
          return;
        }
        const setupRes = await fetch('/api/admin/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: fbAuthConfig.username,
            password: passwordInput,
          }),
        }).catch(() => null);
        const setupJson = setupRes
          ? ((await setupRes.json().catch(() => null)) as {
              status?: string;
              data?: { token: string; username: string };
            } | null)
          : null;
        if (setupRes?.ok && setupJson?.status === 'success' && setupJson.data) {
          applySession(setupJson.data.token, setupJson.data.username);
        } else {
          setBackendMode('firebase');
          applySession(FIREBASE_SESSION_TOKEN, fbAuthConfig.username);
        }
        setRequiresSetup(false);
        setAuthSource('setup');
        setPasswordInput('');
        setConfirmPasswordInput('');
        return;
      }

      if (!res.ok || json.status !== 'success' || !json.data) {
        setAuthError(json.message || 'Authentication failed.');
        return;
      }

      applySession(json.data.token, json.data.username);
      setRequiresSetup(false);
      setAuthSource(requiresSetup ? 'setup' : authSource);
      void syncCredentialsToFirebase(json.data.username, passwordInput, fbAuthConfig);
      setPasswordInput('');
      setConfirmPasswordInput('');
    } catch {
      setAuthError('Could not connect to server.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    const activeToken = tokenRef.current;
    if (isServerSessionActive() && activeToken) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      }).catch(() => undefined);
    }
    applySession(null, '');
    setSelectedAccountId(null);
    setSelectedThreadId(null);
  };

  const handleUpdateOrderStatus = async (
    accountId: string,
    orderId: string,
    nextStatus: string
  ) => {
    setStatusSavingId(orderId);
    try {
      const targetOrder = accountDetail?.orders.find((o) => o.id === orderId);
      const docKey = targetOrder?.docId || targetOrder?.orderReference || orderId;
      const existingSource = String(targetOrder?.source || '');
      const overrideSource =
        existingSource === 'Flagged'
          ? 'Flagged'
          : existingSource.startsWith('AO:')
          ? existingSource
          : `AO:${targetOrder?.status || 'Pending'}`;
      const [fbRes, res] = await Promise.all([
        updateOrderStatusInFirebase(accountId, docKey, nextStatus, {
          source: overrideSource,
        }).catch(() => ({
          ok: false as const,
          permissionDenied: true,
        })),
        adminFetch(
          `/api/admin/accounts/${encodeURIComponent(accountId)}/orders/${encodeURIComponent(orderId)}/status`,
          {
            method: 'PATCH',
            body: JSON.stringify({ status: nextStatus }),
          }
        ),
      ]);
      if (fbRes.ok) {
        setFbAdminStatus('connected');
      } else if (fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
      }
      if (res.ok || fbRes.ok) {
        flashNotice(
          'ok',
          fbRes.ok
            ? `Order status updated to ${nextStatus} (synced live in Firebase).`
            : `Order status updated to ${nextStatus}.`
        );
        await Promise.all([
          loadAccountDetail(accountId, true),
          loadAccounts(),
          loadVerifiedNumbers(),
        ]);
        onOrderStatusChanged?.();
      } else {
        const json = (await res.json().catch(() => null)) as { message?: string } | null;
        flashNotice('err', json?.message || 'Failed to update order status.');
      }
    } finally {
      setStatusSavingId(null);
    }
  };

  const handleSendReply = async (accountId: string, text: string, fromDetail: boolean) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (fromDetail) setDetailReplySending(true);
    else setReplySending(true);
    try {
      const targetMeta =
        threads.find((t) => t.accountId === accountId) ??
        accounts.find((a) => a.accountId === accountId);

      const fbRes = await sendSupportMessageToFirebase({
        accountId,
        sender: 'admin',
        text: trimmed,
        name: targetMeta?.name,
        email: targetMeta?.email,
        phone: targetMeta?.phone,
      }).catch(() => ({ ok: false as const, permissionDenied: true, data: undefined }));

      const res = await adminFetch(`/api/admin/messages/${encodeURIComponent(accountId)}/reply`, {
        method: 'POST',
        body: JSON.stringify({
          id: fbRes.ok && fbRes.data ? fbRes.data.id : undefined,
          text: trimmed,
        }),
      }).catch(() => null);

      if (fbRes.ok) {
        setFbAdminStatus('connected');
      } else if (fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
      }

      if ((res && res.ok) || fbRes.ok) {
        if (fromDetail) {
          setDetailReplyText('');
          if (detailTextareaRef.current) detailTextareaRef.current.style.height = 'auto';
        } else {
          setReplyText('');
          if (replyTextareaRef.current) replyTextareaRef.current.style.height = 'auto';
        }
        flashNotice(
          'ok',
          fbRes.ok
            ? 'Reply saved in Firebase & sent live to customer.'
            : 'Reply sent to customer.'
        );
        await Promise.all([
          loadMessages(),
          loadAccounts(),
          selectedAccountId === accountId
            ? loadAccountDetail(accountId, true)
            : Promise.resolve(),
        ]);
      } else {
        flashNotice('err', 'Could not send reply.');
      }
    } finally {
      if (fromDetail) setDetailReplySending(false);
      else setReplySending(false);
    }
  };

  const handleOpenThread = async (threadId: string) => {
    setSelectedThreadId(threadId);
    setConfirmClearChatId(null);
    const thread = threads.find((t) => t.accountId === threadId);
    if (thread && thread.unreadCount > 0) {
      await Promise.all([
        markSupportThreadReadInFirebase(threadId),
        adminFetch(`/api/admin/messages/${encodeURIComponent(threadId)}/read`, {
          method: 'POST',
        }).catch(() => null),
      ]);
      await Promise.all([loadMessages(), loadAccounts()]);
    }
  };

  const handleClearChat = async (accountId: string) => {
    setClearingChatId(accountId);
    try {
      const [fbRes, srvRes] = await Promise.all([
        clearSupportThreadInFirebase(accountId),
        adminFetch(`/api/admin/messages/${encodeURIComponent(accountId)}`, {
          method: 'DELETE',
        }).catch(() => null),
      ]);

      if (!fbRes.ok && fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
        flashNotice(
          'err',
          'Publish the updated firestore.rules (with delete permission on supportThreads) to clear chats from Firebase.'
        );
        return;
      }

      if (!fbRes.ok && !(srvRes && srvRes.ok)) {
        flashNotice('err', fbRes.error || 'Could not clear chat right now.');
        return;
      }

      serverThreadsRef.current = serverThreadsRef.current.filter(
        (t) => t.accountId !== accountId
      );
      fbThreadsRef.current = fbThreadsRef.current.filter(
        (t) => t.accountId !== accountId
      );
      setFbThreadsList((prev) => prev.filter((t) => t.accountId !== accountId));
      setThreads((prev) => prev.filter((t) => t.accountId !== accountId));
      setAccountDetail((prev) =>
        prev && prev.accountId === accountId
          ? { ...prev, messages: [], messagesCount: 0, unreadMessagesCount: 0 }
          : prev
      );
      if (selectedThreadId === accountId) {
        setSelectedThreadId(null);
      }
      setConfirmClearChatId(null);
      setConfirmEndChatId(null);
      flashNotice('ok', 'Whole chat cleared permanently.');
      await loadAccounts();
    } finally {
      setClearingChatId(null);
    }
  };

  const handleEndConversation = async (accountId: string) => {
    setEndingChatId(accountId);
    try {
      const targetMeta =
        threads.find((t) => t.accountId === accountId) ??
        accounts.find((a) => a.accountId === accountId);

      const fbRes = await sendSupportMessageToFirebase({
        accountId,
        sender: 'admin',
        text: CONVERSATION_ENDED_TEXT,
        name: targetMeta?.name,
        email: targetMeta?.email,
        phone: targetMeta?.phone,
      }).catch(() => ({ ok: false as const, permissionDenied: true, data: undefined }));

      const res = await adminFetch(
        `/api/admin/messages/${encodeURIComponent(accountId)}/end`,
        {
          method: 'POST',
          body: JSON.stringify({
            id: fbRes.ok && fbRes.data ? fbRes.data.id : undefined,
            text: CONVERSATION_ENDED_TEXT,
          }),
        }
      ).catch(() => null);

      if (fbRes.ok) {
        setFbAdminStatus('connected');
      } else if (fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
      }

      if ((res && res.ok) || fbRes.ok) {
        setConfirmEndChatId(null);
        flashNotice(
          'ok',
          'Conversation ended. Customer has been returned to the Virtual Assistant.'
        );
        await Promise.all([
          loadMessages(),
          loadAccounts(),
          selectedAccountId === accountId
            ? loadAccountDetail(accountId, true)
            : Promise.resolve(),
        ]);
      } else {
        flashNotice('err', 'Could not end conversation right now.');
      }
    } finally {
      setEndingChatId(null);
    }
  };

  const handleDeleteAccount = async (accountId: string, accountName?: string) => {
    setDeletingAccountId(accountId);
    try {
      const [fbRes, srvRes] = await Promise.all([
        deleteFirebaseAccount(accountId),
        isServerSessionActive()
          ? adminFetch(`/api/admin/accounts/${encodeURIComponent(accountId)}`, {
              method: 'DELETE',
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (!fbRes.ok && fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
        flashNotice(
          'err',
          'Publish the updated firestore.rules (with delete permission on users) to delete accounts from Firebase.'
        );
        return;
      }

      if (!fbRes.ok && !(srvRes && srvRes.ok)) {
        flashNotice('err', fbRes.error || 'Could not delete this account right now.');
        return;
      }

      setAccounts((prev) => prev.filter((a) => a.accountId !== accountId));
      serverThreadsRef.current = serverThreadsRef.current.filter(
        (t) => t.accountId !== accountId
      );
      fbThreadsRef.current = fbThreadsRef.current.filter(
        (t) => t.accountId !== accountId
      );
      setFbThreadsList((prev) => prev.filter((t) => t.accountId !== accountId));
      setThreads((prev) => prev.filter((t) => t.accountId !== accountId));
      setFlaggedOrders((prev) => prev.filter((o) => o.accountId !== accountId));
      if (selectedAccountId === accountId) {
        setSelectedAccountId(null);
        setAccountDetail(null);
      }
      if (selectedThreadId === accountId) {
        setSelectedThreadId(null);
      }
      setConfirmDeleteAccountId(null);
      flashNotice(
        'ok',
        `Account "${accountName || accountId}" moved to Recently Deleted — recoverable for 48 hours.`
      );
      void loadRecentlyDeleted();
    } finally {
      setDeletingAccountId(null);
    }
  };

  const handleToggleAccountVip = async (
    accountId: string,
    nextVip: boolean,
    fallbackProfile?: { name?: string; email?: string; phone?: string }
  ) => {
    setTogglingVipId(accountId);
    try {
      const targetMeta =
        accounts.find((a) => a.accountId === accountId) ??
        (accountDetail?.accountId === accountId ? accountDetail : undefined);
      const profile = {
        name: fallbackProfile?.name || targetMeta?.name,
        email: fallbackProfile?.email || targetMeta?.email,
        phone: fallbackProfile?.phone || targetMeta?.phone,
      };

      const [fbRes, srvRes] = await Promise.all([
        setFirebaseAccountVip(accountId, nextVip, profile),
        isServerSessionActive()
          ? adminFetch(`/api/admin/accounts/${encodeURIComponent(accountId)}/vip`, {
              method: 'PATCH',
              body: JSON.stringify({
                isVip: nextVip,
                name: profile.name,
                email: profile.email,
                phone: profile.phone,
              }),
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (!fbRes.ok && fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
        flashNotice(
          'err',
          'Publish the updated firestore.rules (allowing admin VIP updates on /users) in Firebase Console.'
        );
        return;
      }

      if (!fbRes.ok && !(srvRes && srvRes.ok)) {
        flashNotice('err', fbRes.error || 'Could not update VIP status right now.');
        return;
      }

      if (fbRes.ok) {
        setFbAdminStatus('connected');
      }

      setAccounts((prev) =>
        prev.map((a) => (a.accountId === accountId ? { ...a, isVip: nextVip } : a))
      );
      setAccountDetail((prev) =>
        prev && prev.accountId === accountId ? { ...prev, isVip: nextVip } : prev
      );
      flashNotice(
        'ok',
        nextVip
          ? `VIP turned ON for ${profile.name || accountId} — they now get live DataMart wholesale prices.`
          : `VIP turned OFF for ${profile.name || accountId} — restored to standard prices.`
      );
    } finally {
      setTogglingVipId(null);
    }
  };

  const handleRestoreDeletedAccount = async (accountId: string, accountName?: string) => {
    setRestoringAccountId(accountId);
    try {
      const [fbRes, srvRes] = await Promise.all([
        restoreDeletedAccountFromFirebase(accountId),
        isServerSessionActive()
          ? adminFetch(
              `/api/admin/recently-deleted/${encodeURIComponent(accountId)}/restore`,
              { method: 'POST' }
            ).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (!fbRes.ok && fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
        flashNotice(
          'err',
          'Publish the updated firestore.rules (including /recentlyDeleted restore rules) in Firebase Console.'
        );
        return;
      }

      if (!fbRes.ok && !(srvRes && srvRes.ok)) {
        flashNotice('err', fbRes.error || 'Could not restore this account right now.');
        return;
      }

      setRecentlyDeleted((prev) => prev.filter((item) => item.accountId !== accountId));
      setConfirmPurgeAccountId(null);
      await Promise.all([loadAccounts(), loadRecentlyDeleted()]);
      flashNotice(
        'ok',
        `Account "${accountName || accountId}" and its records have been restored.`
      );
    } finally {
      setRestoringAccountId(null);
    }
  };

  const handlePurgeDeletedAccount = async (accountId: string, accountName?: string) => {
    setPurgingAccountId(accountId);
    try {
      const [fbRes, srvRes] = await Promise.all([
        permanentlyDeleteAccountFromFirebase(accountId),
        isServerSessionActive()
          ? adminFetch(`/api/admin/recently-deleted/${encodeURIComponent(accountId)}`, {
              method: 'DELETE',
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (!fbRes.ok && fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
        flashNotice(
          'err',
          'Publish the updated firestore.rules in Firebase Console to delete archived accounts.'
        );
        return;
      }

      if (!fbRes.ok && !(srvRes && srvRes.ok)) {
        flashNotice('err', fbRes.error || 'Could not permanently delete this account.');
        return;
      }

      setRecentlyDeleted((prev) => prev.filter((item) => item.accountId !== accountId));
      setConfirmPurgeAccountId(null);
      flashNotice(
        'ok',
        `Account "${accountName || accountId}" was permanently deleted.`
      );
    } finally {
      setPurgingAccountId(null);
    }
  };

  const handleSaveBundlePrice = async (key: string, reset = false) => {
    setSavingPriceKey(key);
    try {
      const rawVal = bundleDrafts[key];
      const numericVal = Number(rawVal);
      const payload = reset ? { key, price: null } : { key, price: numericVal };
      const res = await adminFetch('/api/admin/pricing/bundle', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as { message?: string } | null;

      const nextBundleMap = { ...fbBundleOverrides };
      if (reset) {
        delete nextBundleMap[key];
      } else if (Number.isFinite(numericVal) && numericVal > 0) {
        nextBundleMap[key] = Number(numericVal.toFixed(2));
      }
      const fbRes = await saveGlobalPricingToFirebase({
        bundlePrices: nextBundleMap,
        checkerPrices: fbCheckerOverrides,
      }).catch(() => ({ ok: false as const, permissionDenied: true }));

      if (fbRes.ok) {
        setFbBundleOverrides(nextBundleMap);
        setFbAdminStatus('connected');
      } else if (fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
      }

      if (res.ok || fbRes.ok) {
        flashNotice(
          'ok',
          reset
            ? `${key} reset to default price${fbRes.ok ? ' for all users' : ''}.`
            : `${key} price updated${fbRes.ok ? ' live for all users in Firebase' : ''}.`
        );
        await loadPricing();
        onPricingChanged?.();
      } else {
        flashNotice('err', json?.message || 'Failed to save bundle price.');
      }
    } finally {
      setSavingPriceKey(null);
    }
  };

  const handleSaveCheckerPrice = async (name: string, reset = false) => {
    setSavingPriceKey(`CHK:${name}`);
    try {
      const rawVal = checkerDrafts[name];
      const numericVal = Number(rawVal);
      const upperName = name.toUpperCase();
      const payload = reset ? { name, price: null } : { name, price: numericVal };
      const res = await adminFetch('/api/admin/pricing/checker', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as { message?: string } | null;

      const nextCheckerMap = { ...fbCheckerOverrides };
      if (reset) {
        delete nextCheckerMap[upperName];
        delete nextCheckerMap[name];
      } else if (Number.isFinite(numericVal) && numericVal > 0) {
        nextCheckerMap[upperName] = Number(numericVal.toFixed(2));
      }
      const fbRes = await saveGlobalPricingToFirebase({
        bundlePrices: fbBundleOverrides,
        checkerPrices: nextCheckerMap,
      }).catch(() => ({ ok: false as const, permissionDenied: true }));

      if (fbRes.ok) {
        setFbCheckerOverrides(nextCheckerMap);
        setFbAdminStatus('connected');
      } else if (fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
      }

      if (res.ok || fbRes.ok) {
        flashNotice(
          'ok',
          reset
            ? `${name} reset to default price${fbRes.ok ? ' for all users' : ''}.`
            : `${name} price updated${fbRes.ok ? ' live for all users in Firebase' : ''}.`
        );
        await loadPricing();
        onPricingChanged?.();
      } else {
        flashNotice('err', json?.message || 'Failed to save checker price.');
      }
    } finally {
      setSavingPriceKey(null);
    }
  };

  const filteredAccounts = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q)
    );
  }, [accounts, accountSearch]);

  const totalUnreadMessages = useMemo(
    () => threads.reduce((sum, t) => sum + t.unreadCount, 0),
    [threads]
  );

  const totalDepositedAll = useMemo(
    () => accounts.reduce((sum, a) => sum + a.totalDeposited, 0),
    [accounts]
  );
  const totalGbAll = useMemo(
    () => accounts.reduce((sum, a) => sum + a.totalGbSold, 0),
    [accounts]
  );

  const visibleBundles = useMemo(() => {
    if (pricingFilter === 'ALL') return bundles;
    return bundles.filter((b) => b.network === pricingFilter);
  }, [bundles, pricingFilter]);

  const activeThread = useMemo(
    () => threads.find((t) => t.accountId === selectedThreadId) ?? null,
    [threads, selectedThreadId]
  );

  useEffect(() => {
    resizeAdminTextarea(detailTextareaRef.current);
  }, [detailReplyText]);

  useEffect(() => {
    resizeAdminTextarea(replyTextareaRef.current);
  }, [replyText]);

  useEffect(() => {
    const container = detailChatScrollRef.current;
    if (!container || !accountDetail) return;
    const msgs = accountDetail.messages;
    const lastMsgId = msgs.length > 0 ? msgs[msgs.length - 1].id : null;
    const prev = lastDetailScrollStateRef.current;
    const switchedAccount = prev.accountId !== accountDetail.accountId;
    const newLatestMsg = Boolean(lastMsgId && lastMsgId !== prev.lastMsgId);
    lastDetailScrollStateRef.current = {
      accountId: accountDetail.accountId,
      lastMsgId,
    };
    if (switchedAccount) {
      container.scrollTop = container.scrollHeight;
    } else if (newLatestMsg) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  }, [accountDetail]);

  useEffect(() => {
    const container = threadChatScrollRef.current;
    if (!container || !activeThread) return;
    const msgs = activeThread.messages;
    const lastMsgId = msgs.length > 0 ? msgs[msgs.length - 1].id : null;
    const prev = lastThreadScrollStateRef.current;
    const switchedThread = prev.threadId !== activeThread.accountId;
    const newLatestMsg = Boolean(lastMsgId && lastMsgId !== prev.lastMsgId);
    lastThreadScrollStateRef.current = {
      threadId: activeThread.accountId,
      lastMsgId,
    };
    if (switchedThread) {
      container.scrollTop = container.scrollHeight;
    } else if (newLatestMsg) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  }, [activeThread]);

  const verifiedPhoneSet = useMemo(() => {
    const set = new Set<string>();
    for (const v of verifiedNumbers) {
      set.add(v.phone);
    }
    return set;
  }, [verifiedNumbers]);

  const filteredVerifiedNumbers = useMemo(() => {
    const q = verifiedSearch.trim().toLowerCase();
    return verifiedNumbers.filter((item) => {
      if (verifiedNetworkFilter !== 'ALL' && item.network !== verifiedNetworkFilter) {
        return false;
      }
      if (verifiedSourceFilter === 'delivered' && (vIsOnlyAdmin(item))) {
        return false;
      }
      if (verifiedSourceFilter === 'admin' && item.source !== 'admin') {
        return false;
      }
      if (!q) return true;
      return (
        item.phone.includes(q) ||
        item.network.toLowerCase().includes(q) ||
        (item.customerName || '').toLowerCase().includes(q) ||
        (item.note || '').toLowerCase().includes(q) ||
        (item.lastPlan || '').toLowerCase().includes(q)
      );
    });
  }, [verifiedNumbers, verifiedSearch, verifiedNetworkFilter, verifiedSourceFilter]);

  function vIsOnlyAdmin(item: VerifiedNumberRecord) {
    return item.source === 'admin' && (item.deliveredCount ?? 0) === 0;
  }

  const verifiedCounts = useMemo(() => {
    let delivered = 0;
    let admin = 0;
    for (const v of verifiedNumbers) {
      if (v.source === 'delivered' || (v.deliveredCount ?? 0) > 0) delivered += 1;
      if (v.source === 'admin') admin += 1;
    }
    return { total: verifiedNumbers.length, delivered, admin };
  }, [verifiedNumbers]);

  const outOfStockCount = useMemo(() => {
    let count = 0;
    if (!networkAvail.MTN) count += 1;
    if (!networkAvail.ATigo) count += 1;
    if (!networkAvail.Telecel) count += 1;
    return count;
  }, [networkAvail]);

  const pausedFlaggedCount = useMemo(
    () => flaggedOrders.filter((o) => o.status.toLowerCase() === 'paused').length,
    [flaggedOrders]
  );

  const vipAccounts = useMemo(
    () => accounts.filter((a) => Boolean(a.isVip)),
    [accounts]
  );

  const nonVipAccounts = useMemo(() => {
    const q = vipAddSearch.trim().toLowerCase();
    const list = accounts.filter((a) => !a.isVip);
    if (!q) return list;
    return list.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q)
    );
  }, [accounts, vipAddSearch]);

  const [depositFreezeSaving, setDepositFreezeSaving] = useState(false);
  const depositsFrozen = fbCheckerOverrides['DEPOSITS_FROZEN'] === 1;

  useEffect(() => {
    if (!token) return;
    onMetaChange?.({
      accountsCount: accounts.length,
      vipCount: vipAccounts.length,
      recentlyDeletedCount: recentlyDeleted.length,
      unreadMessages: totalUnreadMessages,
      notificationsCount: broadcastNotifications.length,
      verifiedCount: verifiedNumbers.length,
      outOfStockCount,
      flaggedCount: pausedFlaggedCount,
      depositsFrozen,
    });
  }, [
    token,
    accounts.length,
    vipAccounts.length,
    recentlyDeleted.length,
    totalUnreadMessages,
    broadcastNotifications.length,
    verifiedNumbers.length,
    outOfStockCount,
    pausedFlaggedCount,
    depositsFrozen,
    onMetaChange,
  ]);

  const handleToggleDepositsFrozen = async (nextFrozen: boolean) => {
    setDepositFreezeSaving(true);
    try {
      const nextCheckerMap = { ...fbCheckerOverrides };
      delete nextCheckerMap['__DEPOSITS_FROZEN__'];
      if (nextFrozen) {
        nextCheckerMap['DEPOSITS_FROZEN'] = 1;
      } else {
        delete nextCheckerMap['DEPOSITS_FROZEN'];
      }
      const fbRes = await saveGlobalPricingToFirebase({
        bundlePrices: fbBundleOverrides,
        checkerPrices: nextCheckerMap,
      });
      if (fbRes.ok) {
        setFbCheckerOverrides(nextCheckerMap);
        setFbAdminStatus('connected');
        flashNotice(
          'ok',
          nextFrozen
            ? 'Deposit button is now FROZEN across the entire storefront.'
            : 'Deposit button is now UNFROZEN — customers can deposit again.'
        );
      } else {
        if (fbRes.permissionDenied) {
          setFbAdminStatus('needs_setup');
        }
        flashNotice('err', fbRes.error || 'Could not update deposit freeze setting.');
      }
    } finally {
      setDepositFreezeSaving(false);
    }
  };

  const handleToggleNetworkAvailability = async (
    network: VerifiedNetworkName,
    nextInStock: boolean
  ) => {
    const prevSnapshot = networkAvail;
    const nextSnapshot: NetworkAvailabilitySnapshot = {
      ...networkAvail,
      [network]: nextInStock,
      updatedAtIso: new Date().toISOString(),
    };
    const netLabel =
      network === 'ATigo' ? 'AirtelTigo (AT)' : network;

    setNetworkAvail(nextSnapshot);
    setSavingAvailNetwork(network);
    setAvailError('');
    setBannerNotice(null);

    try {
      const fbRes = await saveNetworkAvailabilityToFirebase({
        MTN: nextSnapshot.MTN,
        ATigo: nextSnapshot.ATigo,
        Telecel: nextSnapshot.Telecel,
      });

      let serverSaved = false;
      if (isServerSessionActive()) {
        try {
          const sRes = await adminFetch(`/api/admin/availability/${network}`, {
            method: 'PUT',
            body: JSON.stringify({ inStock: nextInStock }),
          });
          serverSaved = sRes.ok;
        } catch {
          serverSaved = false;
        }
      }

      if (!fbRes.ok && !serverSaved) {
        setNetworkAvail(prevSnapshot);
        if (fbRes.permissionDenied) {
          setFbAdminStatus('needs_setup');
          setAvailError(
            'Permission denied. Publish the updated firestore.rules file (including /appConfig/availability) in Firebase Console, then try again.'
          );
        } else {
          setAvailError(fbRes.error || 'Could not update network availability.');
        }
        return;
      }

      if (!fbRes.ok && fbRes.permissionDenied) {
        setFbAdminStatus('needs_setup');
        setAvailError(
          'Saved to server only. Publish the updated firestore.rules file so storefront devices update live via Firebase.'
        );
      }

      setBannerNotice({
        kind: 'ok',
        text: nextInStock
          ? `${netLabel} is now In Stock — customers can purchase bundles.`
          : `${netLabel} is now Out of Stock — all ${netLabel} bundles are frozen on the storefront.`,
      });
    } catch {
      setNetworkAvail(prevSnapshot);
      setAvailError('Network error while saving availability. Please try again.');
    } finally {
      setSavingAvailNetwork(null);
    }
  };

  const saveVerifiedRecordAndNotify = async (
    phone: string,
    network: VerifiedNetworkName,
    note?: string,
    detailMsg?: string
  ) => {
    const saved = await saveVerifiedNumberInFirebase({ phone, network, note });
    if (saved.ok) {
      await loadVerifiedNumbers();
      setVerifyResult({
        status: 'verified',
        phone,
        network,
        title: `${network} number verified`,
        detail:
          detailMsg ||
          `${phone} is now listed as Verified on ${network}.`,
      });
      setVerifyPhoneInput('');
      setVerifyNoteInput('');
      flashNotice('ok', `${phone} (${network}) saved with green Verified status.`);
    } else {
      setVerifyResult({
        status: 'error',
        phone,
        network,
        title: 'Could not save verification',
        detail: saved.error || 'Please try again.',
      });
    }
  };

  const handleVerifyNumberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeGhanaPhoneInput(verifyPhoneInput);
    if (!/^0[235]\d{8}$/.test(normalized)) {
      setVerifyResult({
        status: 'error',
        phone: verifyPhoneInput.trim(),
        network: verifyNetwork,
        title: 'Enter a valid 10-digit Ghana number',
        detail: 'Example: 0241234567, 0551234567, 0261234567, or 0201234567.',
      });
      return;
    }

    setVerifyingBusy(true);
    setVerifyResult(null);
    try {
      const cleanNote = verifyNoteInput.trim();
      if (verifyNetwork === 'MTN') {
        const verifyEndpoint = API_BASE ? `${API_BASE}/api/verify-number` : '/api/verify-number';
        const res = await fetch(verifyEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phoneNumber: normalized, phone: normalized }),
        }).catch(() => null);

        const ct = res?.headers.get('content-type') || '';
        if (res && ct.includes('application/json')) {
          const json = (await res.json()) as {
            status?: string;
            message?: string;
            data?: {
              recommendation?: 'sell_any' | 'activate_first';
              isActive?: boolean;
              message?: string;
            };
          };

          if (res.ok && json.status === 'success' && json.data) {
            if (json.data.recommendation === 'activate_first') {
              setVerifyResult({
                status: 'warning',
                phone: normalized,
                network: 'MTN',
                title: 'MTN activation warning',
                detail:
                  json.data.message ||
                  'DataMart says this MTN number should be activated first before normal bundles.',
                canForceSave: true,
              });
              return;
            }
            await saveVerifiedRecordAndNotify(
              normalized,
              'MTN',
              cleanNote,
              json.data.message || `${normalized} passed live MTN verification and is ready for orders.`
            );
            return;
          }

          setVerifyResult({
            status: 'warning',
            phone: normalized,
            network: 'MTN',
            title: 'Live MTN check returned a notice',
            detail:
              json.message ||
              'DataMart could not verify this number right now. You can still save it manually as Verified below.',
            canForceSave: true,
          });
          return;
        }

        // Endpoint unreachable (or missing DATAMART_API_KEY) — check prefix & offer override or direct save
        const mtnPrefixes = NETWORK_META.MTN.prefixes;
        if (mtnPrefixes.includes(normalized.slice(0, 3))) {
          await saveVerifiedRecordAndNotify(
            normalized,
            'MTN',
            cleanNote,
            `${normalized} matches MTN Ghana prefix (${normalized.slice(0, 3)}) and was saved as Verified.`
          );
          return;
        }
        setVerifyResult({
          status: 'warning',
          phone: normalized,
          network: 'MTN',
          title: 'Prefix does not match standard MTN codes',
          detail: `MTN prefixes are ${mtnPrefixes.join(', ')}. If this number was ported to MTN, save it anyway below.`,
          canForceSave: true,
        });
        return;
      }

      // ATigo or Telecel verification
      const expectedPrefixes = NETWORK_META[verifyNetwork].prefixes;
      const prefix = normalized.slice(0, 3);
      if (expectedPrefixes.includes(prefix)) {
        await saveVerifiedRecordAndNotify(
          normalized,
          verifyNetwork,
          cleanNote,
          `${normalized} matches ${verifyNetwork} (${prefix}) and is now marked Verified.`
        );
      } else {
        setVerifyResult({
          status: 'warning',
          phone: normalized,
          network: verifyNetwork,
          title: `Number prefix (${prefix}) differs from standard ${verifyNetwork}`,
          detail: `${verifyNetwork} prefixes are ${expectedPrefixes.join(', ')}. If this number was ported to ${verifyNetwork}, tap Save as Verified Anyway.`,
          canForceSave: true,
        });
      }
    } finally {
      setVerifyingBusy(false);
    }
  };

  const handleForceSaveVerified = async () => {
    if (!verifyResult) return;
    setVerifyingBusy(true);
    try {
      await saveVerifiedRecordAndNotify(
        verifyResult.phone,
        verifyResult.network,
        verifyNoteInput.trim(),
        `${verifyResult.phone} was manually verified by Admin for ${verifyResult.network}.`
      );
    } finally {
      setVerifyingBusy(false);
    }
  };

  const handleRemoveVerifiedEntry = async (id: string, phone: string) => {
    setRemovingVerifiedId(id);
    try {
      const res = await deleteVerifiedNumberFromFirebase(id);
      if (res.ok) {
        await loadVerifiedNumbers();
        flashNotice('ok', `Removed manual verification for ${phone}.`);
      } else {
        flashNotice('err', res.error || 'Could not remove verified entry.');
      }
    } finally {
      setRemovingVerifiedId(null);
    }
  };

  const handleSwipeStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    let skip = false;
    if (target) {
      if (target.closest('input, textarea, select, [data-no-swipe="true"]')) {
        skip = true;
      } else {
        let el: HTMLElement | null = target;
        while (el && el !== e.currentTarget) {
          const style = window.getComputedStyle(el);
          const ox = style.overflowX;
          if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 6) {
            skip = true;
            break;
          }
          el = el.parentElement;
        }
      }
    }
    const t = e.touches[0];
    swipeStartRef.current = { x: t.clientX, y: t.clientY, at: Date.now(), skip };
  };

  const handleSwipeEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.skip || e.changedTouches.length !== 1) return;
    // When viewing an individual account detail or active thread on narrow screens, keep swipe natural or allow tab swipe when deliberate
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const elapsed = Date.now() - start.at;
    if (elapsed > 750) return;
    if (Math.abs(dx) < 58 || Math.abs(dx) < Math.abs(dy) * 1.35) return;

    const currentIdx = ADMIN_TAB_ORDER.indexOf(activeTab);
    if (currentIdx === -1) return;
    if (dx < 0 && currentIdx < ADMIN_TAB_ORDER.length - 1) {
      selectTab(ADMIN_TAB_ORDER[currentIdx + 1]);
    } else if (dx > 0 && currentIdx > 0) {
      selectTab(ADMIN_TAB_ORDER[currentIdx - 1]);
    }
  };

  /* ----------------------------- Auth / Login UI ---------------------------- */
  if (authLoading) {
    return (
      <div className="max-w-[440px] mx-auto py-16 text-center">
        <Loader2 className="w-7 h-7 animate-spin mx-auto text-[#ffc107]" />
        <p className="text-sm text-slate-400 mt-3">Checking admin access...</p>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="max-w-[440px] mx-auto py-6 sm:py-10 space-y-4">
        {!hideBackButton && onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </button>
        )}

        <section className="rounded-[22px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-2xl">
          <div className="h-1.5 dm-rainbow-strip" aria-hidden="true" />
          <div className="p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#ffc107]/15 border border-[#ffc107]/30 flex items-center justify-center text-[#ffc107]">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-white">
                  {requiresSetup ? 'Set Up Admin Login' : 'Admin Panel Sign In'}
                </h1>
                <p className="text-xs text-slate-400">
                  {requiresSetup
                    ? 'Create your initial admin username and password once.'
                    : 'Enter your administrator credentials to continue.'}
                </p>
              </div>
            </div>

            {requiresSetup && (
              <div className="rounded-xl bg-[#ffc107]/10 border border-[#ffc107]/30 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
                No server <span className="font-mono font-bold">ADMIN_PASSWORD</span> is set yet.
                Claim your temporary admin username &amp; password below—it is hashed securely and
                locks automatically after setup.
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Admin Username
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="Enter username"
                  className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  autoComplete={requiresSetup ? 'new-password' : 'current-password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                  required
                />
              </div>

              {requiresSetup && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-4 py-2.5 rounded-xl bg-[#0c1526] border border-white/10 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                    required
                  />
                </div>
              )}

              {authError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{authError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void checkAuthStatus()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry Connection
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 rounded-xl bg-[#ffc107] hover:brightness-105 text-[#0c1424] text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                {requiresSetup ? 'Save & Open Admin Panel' : 'Sign In to Admin Panel'}
              </button>
            </form>
          </div>
        </section>
      </div>
    );
  }

  /* ------------------------------ Authenticated ----------------------------- */
  return (
    <div className="space-y-4">
      {/* Top Admin Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {!hideBackButton && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#141d2e] hover:bg-white/[0.08] border border-white/[0.08] text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Storefront
            </button>
          )}
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#ffc107]" />
              GigaMart Admin Panel
            </h1>
            <p className="text-[11px] text-slate-400">
              Signed in as <span className="text-slate-200 font-semibold">{adminUser}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#141d2e] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-bold text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-bold text-rose-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Lock
          </button>
        </div>
      </div>

      {bannerNotice && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            bannerNotice.kind === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
          }`}
        >
          {bannerNotice.kind === 'ok' ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{bannerNotice.text}</span>
        </div>
      )}

      {fbAdminStatus === 'needs_setup' && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-4 py-3 text-xs text-amber-100 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-amber-200 flex items-center gap-1.5">
              <Database className="w-4 h-4 shrink-0" />
              Finish linking Firebase Admin sync so changes update live for every user
            </p>
            {fbUid && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(fbUid);
                  setUidCopied(true);
                  window.setTimeout(() => setUidCopied(false), 1800);
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-[11px] font-bold cursor-pointer"
              >
                {uidCopied ? 'UID Copied!' : 'Copy My Admin UID'}
              </button>
            )}
          </div>
          <p className="text-amber-100/85 leading-relaxed">
            In Firebase Console: (1) Publish the updated <strong className="text-white">firestore.rules</strong> file, and (2) add a document in collection{' '}
            <strong className="text-white">admins</strong> with ID{' '}
            <span className="font-mono text-white break-all">{fbUid || '<your-uid>'}</span>{' '}
            and field <span className="font-mono text-white">role: &quot;admin&quot;</span>.
          </p>
        </div>
      )}

      {/* Navigation Tabs (kept on page + swipeable left/right) */}
      <div className="space-y-1.5">
        <nav
          ref={tabNavRef}
          aria-label="Admin sections"
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          {(
            [
              { id: 'accounts', label: 'Accounts', icon: Users, badge: accounts.length },
              { id: 'vip', label: 'VIP', icon: Crown, badge: vipAccounts.length },
              { id: 'flagged', label: 'Flagged Orders', icon: ShieldAlert, badge: pausedFlaggedCount },
              {
                id: 'pause-deposits',
                label: 'Pause Deposits',
                icon: Lock,
                badge: depositsFrozen ? 1 : 0,
              },
              { id: 'messages', label: 'Messages', icon: MessageSquare, badge: totalUnreadMessages },
              {
                id: 'notifications',
                label: 'Notifications',
                icon: Bell,
                badge: broadcastNotifications.length,
              },
              { id: 'pricing', label: 'Pricing', icon: Coins, badge: 0 },
              {
                id: 'availability',
                label: 'Availability',
                icon: Wifi,
                badge: outOfStockCount,
              },
              { id: 'tracker', label: 'Delivery Tracker', icon: Activity, badge: 0 },
              { id: 'verify', label: 'Verify Numbers', icon: BadgeCheck, badge: verifiedNumbers.length },
              {
                id: 'recently-deleted',
                label: 'Recently Deleted',
                icon: RotateCcw,
                badge: recentlyDeleted.length,
              },
              { id: 'security', label: 'Security', icon: KeyRound, badge: 0 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                data-tab={tab.id}
                type="button"
                onClick={() => selectTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#ffc107] text-[#0c1424] border-[#ffc107]'
                    : 'bg-[#141d2e] text-slate-200 border-white/[0.08] hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-extrabold tabular-nums ${
                      tab.id === 'pause-deposits'
                        ? active
                          ? 'bg-[#0c1424] text-rose-300'
                          : 'bg-rose-500 text-white'
                        : tab.id === 'messages' || tab.id === 'availability' || tab.id === 'flagged'
                        ? active
                          ? 'bg-[#0c1424] text-[#ffc107]'
                          : tab.id === 'flagged'
                          ? 'bg-orange-500 text-white'
                          : 'bg-rose-500 text-white'
                        : tab.id === 'vip'
                        ? active
                          ? 'bg-[#0c1424] text-[#ffc107]'
                          : 'bg-[#ffc107]/20 text-[#ffc107]'
                        : tab.id === 'verify'
                        ? active
                          ? 'bg-[#0c1424] text-emerald-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                        : active
                        ? 'bg-[#0c1424]/15 text-[#0c1424]'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {tab.id === 'pause-deposits' ? 'ON' : tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <p className="text-[11px] text-slate-500 sm:hidden">
          Swipe left or right anywhere below to switch sections, or use the menu at the top right.
        </p>
      </div>

      <div onTouchStart={handleSwipeStart} onTouchEnd={handleSwipeEnd} className="space-y-4">

      {/* ============================ FLAGGED ORDERS TAB ============================ */}
      {activeTab === 'flagged' && (() => {
        const pausedList = flaggedOrders.filter((o) => o.status.toLowerCase() === 'paused');
        const approvedList = flaggedOrders.filter(
          (o) =>
            o.status.toLowerCase() === 'processing' ||
            o.status.toLowerCase() === 'delivered' ||
            o.status.toLowerCase() === 'completed' ||
            o.status.toLowerCase() === 'approved'
        );
        const refundedList = flaggedOrders.filter(
          (o) => o.status.toLowerCase() === 'refunded' || o.status.toLowerCase() === 'cancelled'
        );
        const totalHeld = pausedList.reduce(
          (sum, o) => sum + (Number.isFinite(o.amount) ? o.amount : 0),
          0
        );
        const visibleFlagged = flaggedOrders.filter((o) => {
          const st = o.status.toLowerCase();
          if (flaggedFilter === 'paused') return st === 'paused';
          if (flaggedFilter === 'approved') {
            return st === 'processing' || st === 'delivered' || st === 'completed' || st === 'approved';
          }
          if (flaggedFilter === 'refunded') return st === 'refunded' || st === 'cancelled';
          return true;
        });

        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[#141d2e] border border-orange-500/30 p-4">
                <p className="text-[11px] font-semibold text-orange-300">Paused (Review)</p>
                <p className="text-2xl font-extrabold text-white tabular-nums mt-1">
                  {pausedList.length}
                </p>
              </div>
              <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-4">
                <p className="text-[11px] font-semibold text-slate-400">Approved</p>
                <p className="text-2xl font-extrabold text-[#34d399] tabular-nums mt-1">
                  {approvedList.length}
                </p>
              </div>
              <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-4">
                <p className="text-[11px] font-semibold text-slate-400">Refunded / Cancelled</p>
                <p className="text-2xl font-extrabold text-slate-200 tabular-nums mt-1">
                  {refundedList.length}
                </p>
              </div>
              <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-4">
                <p className="text-[11px] font-semibold text-slate-400">Amount Held</p>
                <p className="text-2xl font-extrabold text-[#ffc107] tabular-nums mt-1">
                  GH₵ {totalHeld.toFixed(2)}
                </p>
              </div>
            </div>

            <section className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                    <ShieldAlert className="w-5 h-5 text-orange-400" />
                    Flagged Orders
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Duplicate orders (same network, same package &amp; same number within 10 minutes)
                    are paused automatically before reaching DataMart. Unpause an order to show{' '}
                    <span className="font-bold text-sky-300">Processing</span> on the customer&apos;s
                    page and forward it to DataMart.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadFlaggedOrders()}
                  disabled={flaggedLoading}
                  className="self-start sm:self-center inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-100 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${flaggedLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'ALL', label: `All (${flaggedOrders.length})` },
                    { id: 'paused', label: `Paused (${pausedList.length})` },
                    { id: 'approved', label: `Approved (${approvedList.length})` },
                    { id: 'refunded', label: `Refunded (${refundedList.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFlaggedFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      flaggedFilter === f.id
                        ? 'bg-[#ffc107] text-[#0c1424]'
                        : 'bg-[#0c1526] text-slate-300 border border-white/[0.08] hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {flaggedLoading && flaggedOrders.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#ffc107]" />
                  Checking flagged orders...
                </div>
              ) : visibleFlagged.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[#34d399] mx-auto opacity-80" />
                  <p className="text-sm font-bold text-white">No flagged orders here</p>
                  <p className="text-xs text-slate-400">
                    When someone buys the same bundle on the same network and number more than once
                    within 10 minutes, the duplicate orders appear here paused.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleFlagged.map((item) => {
                    const isPaused = item.status.toLowerCase() === 'paused';
                    const isBusy = flaggedActionId === item.id;
                    const logo =
                      item.network === 'Telecel' ? (
                        <TelecelLogo compact />
                      ) : item.network === 'ATigo' ? (
                        <AtigoLogo compact />
                      ) : (
                        <MtnLogo compact />
                      );
                    const netLabel = item.network === 'ATigo' ? 'AirtelTigo' : item.network;
                    return (
                      <article
                        key={`${item.accountId || 'srv'}-${item.orderReference}`}
                        className={`rounded-2xl border p-4 space-y-3 ${
                          isPaused
                            ? 'bg-[#0c1526] border-orange-500/40'
                            : 'bg-[#0c1526] border-white/[0.08]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="shrink-0">{logo}</div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm sm:text-base font-extrabold text-white">
                                  {netLabel} · {item.planLabel}
                                </p>
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                    isPaused
                                      ? 'bg-orange-500/15 text-orange-300 border-orange-500/40'
                                      : item.status.toLowerCase() === 'refunded' ||
                                        item.status.toLowerCase() === 'cancelled'
                                      ? 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                                      : 'bg-emerald-500/15 text-[#34d399] border-emerald-500/30'
                                  }`}
                                >
                                  {isPaused && <PauseCircle className="w-3 h-3" />}
                                  {item.status}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-white/[0.06] text-[10.5px] font-bold text-slate-300 uppercase">
                                  {item.paymentMethod === 'momo' ? 'MoMo' : 'Wallet'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 mt-0.5 font-mono">
                                To: <span className="text-white font-bold">{item.recipient}</span> · Ref:{' '}
                                {item.orderReference}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-base sm:text-lg font-extrabold text-[#ffc107] tabular-nums">
                              GH₵ {Number(item.amount || 0).toFixed(2)}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {formatDateTime(item.createdAt)}
                            </p>
                          </div>
                        </div>

                        <div className="rounded-xl bg-orange-500/[0.08] border border-orange-500/25 px-3 py-2 text-xs text-orange-200 leading-relaxed">
                          <span className="font-bold">Flagged automatically:</span> {item.reason}
                          {item.matchedOrderRef ? (
                            <span className="block text-[11px] text-orange-300/80 font-mono mt-0.5">
                              Matched earlier order: {item.matchedOrderRef}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="inline-flex items-center gap-1">
                              <User className="w-3.5 h-3.5 text-slate-400" />
                              {item.customerName}
                            </span>
                            {item.customerEmail && (
                              <span className="inline-flex items-center gap-1 text-slate-400">
                                <Mail className="w-3.5 h-3.5" />
                                {item.customerEmail}
                              </span>
                            )}
                            {item.customerPhone && (
                              <span className="inline-flex items-center gap-1 font-mono text-slate-400">
                                <Phone className="w-3.5 h-3.5" />
                                {item.customerPhone}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {item.accountId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedThreadId(item.accountId!);
                                  selectTab('messages');
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-200 cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                Message
                              </button>
                            )}
                            {isPaused && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleApproveFlaggedOrder(item)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-bold text-[#34d399] disabled:opacity-50 cursor-pointer"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <PlayCircle className="w-3.5 h-3.5" />
                                  )}
                                  {isBusy ? 'Sending to DataMart...' : 'Unpause & Send to DataMart'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRefundFlaggedOrder(item)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-bold text-rose-200 disabled:opacity-50 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  Refund
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {/* ============================== ACCOUNTS TAB ============================== */}
      {activeTab === 'accounts' && !selectedAccountId && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-4">
              <p className="text-[11px] font-semibold text-slate-400">Total Accounts</p>
              <p className="text-2xl font-extrabold text-white tabular-nums mt-1">
                {accounts.length}
              </p>
            </div>
            <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-4">
              <p className="text-[11px] font-semibold text-slate-400">Total Deposited</p>
              <p className="text-2xl font-extrabold text-[#00e676] tabular-nums mt-1">
                ₵{totalDepositedAll.toFixed(2)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-4">
              <p className="text-[11px] font-semibold text-slate-400">Total GB Sold</p>
              <p className="text-2xl font-extrabold text-[#ffc107] tabular-nums mt-1">
                {totalGbAll} GB
              </p>
            </div>
            <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-4">
              <p className="text-[11px] font-semibold text-slate-400">Unread Messages</p>
              <p className="text-2xl font-extrabold text-[#a78bfa] tabular-nums mt-1">
                {totalUnreadMessages}
              </p>
            </div>
          </div>

          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-xl">
            <div className="p-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                Customer Accounts ({filteredAccounts.length})
              </h2>
              <div className="relative w-full sm:w-[280px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={accountSearch}
                  onChange={(e) => setAccountSearch(e.target.value)}
                  placeholder="Search name, email, or phone..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0c1526] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                />
              </div>
            </div>

            {filteredAccounts.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No accounts recorded yet. Accounts appear here automatically as customers sign in,
                deposit, order, or send support messages.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {filteredAccounts.map((acc) => {
                  const isConfirmingDelete = confirmDeleteAccountId === acc.accountId;
                  const isDeleting = deletingAccountId === acc.accountId;
                  return (
                    <div
                      key={acc.accountId}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteAccountId(null);
                          setSelectedAccountId(acc.accountId);
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span className="w-10 h-10 rounded-xl bg-[#ffc107]/15 border border-[#ffc107]/30 flex items-center justify-center text-[#ffc107] font-extrabold text-sm shrink-0">
                          {(acc.name || 'C').charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-white truncate">{acc.name}</p>
                            {acc.isVip && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ffc107]/20 border border-[#ffc107]/45 text-[#ffc107] text-[10px] font-extrabold">
                                <Crown className="w-3 h-3" />
                                VIP
                              </span>
                            )}
                            {acc.phone && verifiedPhoneSet.has(normalizeGhanaPhoneInput(acc.phone)) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-extrabold">
                                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                Verified
                              </span>
                            )}
                            {acc.unreadMessagesCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold">
                                {acc.unreadMessagesCount} new msg
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 truncate">
                            {acc.email || 'No email'} {acc.phone ? `· ${acc.phone}` : ''}
                          </p>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 sm:gap-4 text-xs shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteAccountId(null);
                            setSelectedAccountId(acc.accountId);
                          }}
                          className="flex flex-wrap items-center gap-3 sm:gap-5 text-left cursor-pointer"
                        >
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase font-semibold">
                              Deposited
                            </p>
                            <p className="font-extrabold text-[#00e676] tabular-nums">
                              ₵{acc.totalDeposited.toFixed(2)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase font-semibold">
                              GB Sold
                            </p>
                            <p className="font-extrabold text-[#ffc107] tabular-nums">
                              {acc.totalGbSold} GB
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase font-semibold">Orders</p>
                            <p className="font-extrabold text-white tabular-nums">{acc.ordersCount}</p>
                          </div>
                        </button>

                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDeleteAccount(acc.accountId, acc.name)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500 text-white text-[11px] font-extrabold hover:bg-rose-600 disabled:opacity-60 cursor-pointer"
                            >
                              {isDeleting ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              Confirm
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteAccountId(null)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 text-[11px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`Delete account ${acc.name}`}
                              onClick={() => setConfirmDeleteAccountId(acc.accountId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-[11px] font-bold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                            <button
                              type="button"
                              aria-label={`Open account ${acc.name}`}
                              onClick={() => setSelectedAccountId(acc.accountId)}
                              className="p-1 text-slate-400 hover:text-white cursor-pointer hidden sm:inline-flex"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ========================== ACCOUNT DETAIL PAGE =========================== */}
      {activeTab === 'accounts' && selectedAccountId && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedAccountId(null)}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to All Accounts
          </button>

          {detailLoading || !accountDetail ? (
            <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-12 text-center">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#ffc107]" />
              <p className="text-xs text-slate-400 mt-2">Loading account details...</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Profile & Totals */}
              <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-12 h-12 rounded-2xl bg-[#ffc107]/15 border border-[#ffc107]/30 flex items-center justify-center text-[#ffc107] shrink-0">
                      <User className="w-6 h-6" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-lg font-extrabold text-white truncate">
                        {accountDetail.name}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 mt-0.5">
                        {accountDetail.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3.5 h-3.5" />
                            {accountDetail.email}
                          </span>
                        )}
                        {accountDetail.phone && (
                          <span className="inline-flex items-center gap-1.5 font-mono">
                            <Phone className="w-3.5 h-3.5" />
                            {accountDetail.phone}
                            {verifiedPhoneSet.has(normalizeGhanaPhoneInput(accountDetail.phone)) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-sans text-[10px] font-extrabold">
                                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                Verified
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[11px] text-slate-400">
                      Joined {formatDateTime(accountDetail.createdAt)} · Last active{' '}
                      {formatDateTime(accountDetail.lastSeenAt)}
                    </p>
                    <button
                      type="button"
                      disabled={togglingVipId === accountDetail.accountId}
                      onClick={() =>
                        void handleToggleAccountVip(
                          accountDetail.accountId,
                          !accountDetail.isVip,
                          {
                            name: accountDetail.name,
                            email: accountDetail.email,
                            phone: accountDetail.phone,
                          }
                        )
                      }
                      aria-pressed={Boolean(accountDetail.isVip)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-extrabold transition-colors disabled:opacity-60 cursor-pointer ${
                        accountDetail.isVip
                          ? 'bg-[#ffc107] border-[#ffc107] text-[#0c1424] hover:brightness-105'
                          : 'bg-[#ffc107]/12 border-[#ffc107]/40 text-[#ffc107] hover:bg-[#ffc107]/22'
                      }`}
                    >
                      {togglingVipId === accountDetail.accountId ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Crown className="w-3.5 h-3.5" />
                      )}
                      {accountDetail.isVip ? 'VIP: ON' : 'VIP'}
                    </button>
                    {confirmDeleteAccountId === accountDetail.accountId ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deletingAccountId === accountDetail.accountId}
                          onClick={() =>
                            void handleDeleteAccount(accountDetail.accountId, accountDetail.name)
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-extrabold hover:bg-rose-600 disabled:opacity-60 cursor-pointer"
                        >
                          {deletingAccountId === accountDetail.accountId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          disabled={deletingAccountId === accountDetail.accountId}
                          onClick={() => setConfirmDeleteAccountId(null)}
                          className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAccountId(accountDetail.accountId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete User
                      </button>
                    )}
                  </div>
                </div>

                {accountDetail.isVip && (
                  <div className="rounded-xl bg-[#ffc107]/10 border border-[#ffc107]/35 px-3.5 py-2.5 text-xs text-amber-100 flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#ffc107] shrink-0" />
                    <span>
                      <strong className="text-[#ffc107]">VIP Wholesale Active:</strong> Only this
                      account sees and pays live DataMart wholesale prices instead of your listed
                      retail prices.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                  <div className="rounded-xl bg-[#0c1526] border border-white/[0.07] p-3.5">
                    <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 text-[#00e676]" /> Deposited
                    </p>
                    <p className="text-xl font-extrabold text-[#00e676] tabular-nums mt-1">
                      ₵{accountDetail.totalDeposited.toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0c1526] border border-white/[0.07] p-3.5">
                    <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-[#ffc107]" /> GB Sold
                    </p>
                    <p className="text-xl font-extrabold text-[#ffc107] tabular-nums mt-1">
                      {accountDetail.totalGbSold} GB
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0c1526] border border-white/[0.07] p-3.5">
                    <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-sky-400" /> Orders
                    </p>
                    <p className="text-xl font-extrabold text-white tabular-nums mt-1">
                      {accountDetail.orders.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0c1526] border border-white/[0.07] p-3.5">
                    <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-[#a78bfa]" /> Messages
                    </p>
                    <p className="text-xl font-extrabold text-[#a78bfa] tabular-nums mt-1">
                      {accountDetail.messages.length}
                    </p>
                  </div>
                </div>
              </section>

              {/* Orders with Manual Status Control */}
              <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden">
                <div className="px-5 py-4 border-b border-white/[0.08]">
                  <h3 className="text-sm sm:text-base font-extrabold text-white">
                    Past Order Records ({accountDetail.orders.length})
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Change any order status manually using the selector on the right.
                  </p>
                </div>

                {accountDetail.orders.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    No orders recorded for this account yet.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06] overflow-x-auto">
                    {accountDetail.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-bold text-white">
                            {ord.network} · {ord.planLabel || `${ord.gb}GB`}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 font-mono">
                            <span>
                              To: {ord.recipient} · Ref: {ord.orderReference || ord.id}
                            </span>
                            {(ord.status === 'Delivered' ||
                              ord.status === 'Completed' ||
                              verifiedPhoneSet.has(normalizeGhanaPhoneInput(ord.recipient || ''))) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-sans text-[10px] font-extrabold">
                                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                Verified
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {formatDateTime(ord.createdAt)} · ₵{Number(ord.amount).toFixed(2)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            aria-label={`Change status for order ${ord.id}`}
                            value={ord.status}
                            disabled={statusSavingId === ord.id}
                            onChange={(e) =>
                              void handleUpdateOrderStatus(
                                accountDetail.accountId,
                                ord.id,
                                e.target.value
                              )
                            }
                            className="px-3 py-2 rounded-xl bg-[#0c1526] border border-white/15 text-xs font-bold text-white focus:border-[#ffc107] focus:outline-none cursor-pointer"
                          >
                            {ORDER_STATUS_OPTIONS.map((st) => (
                              <option key={st} value={st} className="bg-[#0c1526] text-white">
                                {st}
                              </option>
                            ))}
                          </select>
                          {statusSavingId === ord.id && (
                            <Loader2 className="w-4 h-4 animate-spin text-[#ffc107]" />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Deposits & Transactions */}
              <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden">
                <div className="px-5 py-4 border-b border-white/[0.08]">
                  <h3 className="text-sm sm:text-base font-extrabold text-white">
                    Deposits &amp; Transactions ({accountDetail.transactions.length})
                  </h3>
                </div>
                {accountDetail.transactions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    No deposit or transaction records yet.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {accountDetail.transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="p-4 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-white capitalize">
                            {tx.type} · {tx.method}
                          </p>
                          <p className="text-slate-400 truncate mt-0.5">{tx.description}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                            {tx.reference} · {formatDateTime(tx.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`text-sm font-extrabold tabular-nums shrink-0 ${
                            tx.type === 'deposit' || tx.type === 'refund'
                              ? 'text-[#00e676]'
                              : 'text-slate-200'
                          }`}
                        >
                          {tx.type === 'deposit' || tx.type === 'refund' ? '+' : '-'}₵
                          {Number(tx.amount).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Customer Messages inside User Detail Page */}
              <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden">
                <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-extrabold text-white">
                    Support Messages ({accountDetail.messages.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {accountDetail.messages.length > 0 &&
                      !isConversationEndedMessage(
                        accountDetail.messages[accountDetail.messages.length - 1]?.text ?? ''
                      ) &&
                      (confirmEndChatId === accountDetail.accountId ? (
                        <>
                          <button
                            type="button"
                            disabled={endingChatId === accountDetail.accountId}
                            onClick={() => void handleEndConversation(accountDetail.accountId)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-[#0c1424] text-xs font-extrabold hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
                          >
                            {endingChatId === accountDetail.accountId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            Confirm End
                          </button>
                          <button
                            type="button"
                            disabled={endingChatId === accountDetail.accountId}
                            onClick={() => setConfirmEndChatId(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-slate-200 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmClearChatId(null);
                            setConfirmEndChatId(accountDetail.accountId);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          End Conversation
                        </button>
                      ))}
                    {accountDetail.messages.length > 0 &&
                      (confirmClearChatId === accountDetail.accountId ? (
                        <>
                          <button
                            type="button"
                            disabled={clearingChatId === accountDetail.accountId}
                            onClick={() => void handleClearChat(accountDetail.accountId)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-extrabold hover:bg-rose-600 disabled:opacity-60 cursor-pointer"
                          >
                            {clearingChatId === accountDetail.accountId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            Confirm Clear
                          </button>
                          <button
                            type="button"
                            disabled={clearingChatId === accountDetail.accountId}
                            onClick={() => setConfirmClearChatId(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-slate-200 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmEndChatId(null);
                            setConfirmClearChatId(accountDetail.accountId);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-xs font-bold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Clear Chat
                        </button>
                      ))}
                  </div>
                </div>

                <div
                  ref={detailChatScrollRef}
                  className="p-4 space-y-2.5 max-h-[320px] overflow-y-auto overscroll-contain"
                >
                  {accountDetail.messages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">
                      This user has not sent any messages yet.
                    </p>
                  ) : (
                    accountDetail.messages.map((m) =>
                      isConversationEndedMessage(m.text) ? (
                        <div key={m.id} className="flex justify-center py-1.5">
                          <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-center max-w-[90%]">
                            <p className="text-[11px] font-extrabold text-amber-300">
                              Conversation Ended
                            </p>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Customer returned to Virtual Assistant · {formatDateTime(m.createdAt)}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div
                          key={m.id}
                          className={`flex flex-col ${
                            m.from === 'admin' ? 'items-end' : 'items-start'
                          }`}
                        >
                          <div
                            className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap break-words ${
                              m.from === 'admin'
                                ? 'bg-[#4f1bd8] text-white font-medium'
                                : 'bg-[#0c1526] text-slate-200 border border-white/[0.08]'
                            }`}
                          >
                            {m.text}
                          </div>
                          <span className="text-[10px] text-slate-500 mt-1 px-1">
                            {m.from === 'admin' ? 'Admin' : accountDetail.name} ·{' '}
                            {formatDateTime(m.createdAt)}
                          </span>
                        </div>
                      )
                    )
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendReply(accountDetail.accountId, detailReplyText, true);
                  }}
                  className="p-3 border-t border-white/[0.08] bg-[#0e1729] flex items-end gap-2"
                >
                  <textarea
                    ref={detailTextareaRef}
                    rows={1}
                    value={detailReplyText}
                    onChange={(e) => {
                      setDetailReplyText(e.target.value);
                      resizeAdminTextarea(e.target);
                    }}
                    onKeyDown={(e) => {
                      const isTouchDevice =
                        typeof window !== 'undefined' &&
                        typeof window.matchMedia === 'function' &&
                        window.matchMedia('(pointer: coarse)').matches;
                      if (e.key === 'Enter' && !e.shiftKey && !isTouchDevice) {
                        e.preventDefault();
                        void handleSendReply(accountDetail.accountId, detailReplyText, true);
                      }
                    }}
                    placeholder={`Reply to ${accountDetail.name}...`}
                    className="flex-1 min-h-[38px] max-h-[140px] px-3.5 py-2 rounded-xl bg-[#09111f] border border-white/10 text-xs leading-snug text-white focus:border-[#ffc107] focus:outline-none resize-none overflow-y-auto break-words"
                  />
                  <button
                    type="submit"
                    disabled={detailReplySending}
                    className="px-4 py-2 rounded-xl bg-[#4f1bd8] hover:bg-[#4314be] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer shrink-0 h-[38px]"
                  >
                    {detailReplySending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Reply
                  </button>
                </form>
              </section>
            </div>
          )}
        </div>
      )}

      {/* ============================== MESSAGES TAB ============================== */}
      {activeTab === 'messages' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden">
            <div className="px-4 py-3.5 border-b border-white/[0.08]">
              <h2 className="text-sm font-extrabold text-white">
                All Conversations ({threads.length})
              </h2>
            </div>
            {threads.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No routed support messages yet. When a user says they want an agent and skips
                email, their messages arrive here.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-[520px] overflow-y-auto">
                {threads.map((t) => {
                  const active = selectedThreadId === t.accountId;
                  return (
                    <button
                      key={t.accountId}
                      type="button"
                      onClick={() => void handleOpenThread(t.accountId)}
                      className={`w-full p-4 text-left transition-colors cursor-pointer ${
                        active ? 'bg-[#4f1bd8]/20' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-white truncate">{t.name}</p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isConversationEndedMessage(t.lastMessage?.text ?? '') && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[9.5px] font-bold">
                              Ended
                            </span>
                          )}
                          {t.unreadCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold">
                              {t.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-400 truncate mt-1">
                        {isConversationEndedMessage(t.lastMessage?.text ?? '')
                          ? 'Conversation ended'
                          : t.lastMessage?.text}
                      </p>
                      <p className="text-[10.5px] text-slate-500 mt-1">
                        {formatDateTime(t.lastMessage?.createdAt ?? '')}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="lg:col-span-2 rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden flex flex-col min-h-[420px]">
            {!activeThread ? (
              <div className="flex-1 flex items-center justify-center p-10 text-center text-xs text-slate-400">
                Select a conversation on the left to read messages and reply.
              </div>
            ) : (
              <>
                <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-white">{activeThread.name}</h3>
                    <p className="text-[11px] text-slate-400">
                      {activeThread.email || 'No email'}{' '}
                      {activeThread.phone ? `· ${activeThread.phone}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        selectTab('accounts');
                        setSelectedAccountId(activeThread.accountId);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#ffc107]/15 border border-[#ffc107]/30 text-[#ffc107] text-xs font-bold hover:bg-[#ffc107]/25 cursor-pointer"
                    >
                      View Full Account
                    </button>
                    {!isConversationEndedMessage(
                      activeThread.messages[activeThread.messages.length - 1]?.text ??
                        activeThread.lastMessage?.text ??
                        ''
                    ) &&
                      (confirmEndChatId === activeThread.accountId ? (
                        <>
                          <button
                            type="button"
                            disabled={endingChatId === activeThread.accountId}
                            onClick={() => void handleEndConversation(activeThread.accountId)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-[#0c1424] text-xs font-extrabold hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
                          >
                            {endingChatId === activeThread.accountId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            Confirm End
                          </button>
                          <button
                            type="button"
                            disabled={endingChatId === activeThread.accountId}
                            onClick={() => setConfirmEndChatId(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-slate-200 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmClearChatId(null);
                            setConfirmEndChatId(activeThread.accountId);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          End Conversation
                        </button>
                      ))}
                    {confirmClearChatId === activeThread.accountId ? (
                      <>
                        <button
                          type="button"
                          disabled={clearingChatId === activeThread.accountId}
                          onClick={() => void handleClearChat(activeThread.accountId)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-extrabold hover:bg-rose-600 disabled:opacity-60 cursor-pointer"
                        >
                          {clearingChatId === activeThread.accountId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          Confirm Clear
                        </button>
                        <button
                          type="button"
                          disabled={clearingChatId === activeThread.accountId}
                          onClick={() => setConfirmClearChatId(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-slate-200 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmEndChatId(null);
                          setConfirmClearChatId(activeThread.accountId);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-xs font-bold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Clear Chat
                      </button>
                    )}
                  </div>
                </div>

                <div
                  ref={threadChatScrollRef}
                  className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-2.5 max-h-[380px]"
                >
                  {activeThread.messages.map((m) =>
                    isConversationEndedMessage(m.text) ? (
                      <div key={m.id} className="flex justify-center py-1.5">
                        <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-center max-w-[90%]">
                          <p className="text-[11px] font-extrabold text-amber-300">
                            Conversation Ended
                          </p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            Customer returned to Virtual Assistant · {formatDateTime(m.createdAt)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          m.from === 'admin' ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            m.from === 'admin'
                              ? 'bg-[#4f1bd8] text-white'
                              : 'bg-[#0c1526] text-slate-200 border border-white/[0.08]'
                          }`}
                        >
                          {m.text}
                        </div>
                        <span className="text-[10px] text-slate-500 mt-1 px-1">
                          {m.from === 'admin' ? 'Admin' : activeThread.name} ·{' '}
                          {formatDateTime(m.createdAt)}
                        </span>
                      </div>
                    )
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendReply(activeThread.accountId, replyText, false);
                  }}
                  className="p-3 border-t border-white/[0.08] bg-[#0e1729] flex items-end gap-2"
                >
                  <textarea
                    ref={replyTextareaRef}
                    rows={1}
                    value={replyText}
                    onChange={(e) => {
                      setReplyText(e.target.value);
                      resizeAdminTextarea(e.target);
                    }}
                    onKeyDown={(e) => {
                      const isTouchDevice =
                        typeof window !== 'undefined' &&
                        typeof window.matchMedia === 'function' &&
                        window.matchMedia('(pointer: coarse)').matches;
                      if (e.key === 'Enter' && !e.shiftKey && !isTouchDevice) {
                        e.preventDefault();
                        void handleSendReply(activeThread.accountId, replyText, false);
                      }
                    }}
                    placeholder="Type your reply to the customer..."
                    className="flex-1 min-h-[42px] max-h-[140px] px-4 py-2.5 rounded-xl bg-[#09111f] border border-white/10 text-sm leading-snug text-white focus:border-[#4f1bd8] focus:outline-none resize-none overflow-y-auto break-words"
                  />
                  <button
                    type="submit"
                    disabled={replySending}
                    className="px-4 py-2.5 rounded-xl bg-[#4f1bd8] hover:bg-[#4314be] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer shrink-0 h-[42px]"
                  >
                    {replySending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    Send
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {/* =============================== PRICING TAB ============================== */}
      {activeTab === 'pricing' && (
        <div className="space-y-4">
          {/* Result Checkers Pricing */}
          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08]">
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                Result Checkers Pricing
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Override WAEC / BECE checker selling prices manually.
              </p>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {checkers.map((chk) => {
                const saving = savingPriceKey === `CHK:${chk.name}`;
                return (
                  <div
                    key={chk.name}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-white flex items-center gap-2">
                        {chk.name} Checker
                        {chk.customOverride !== null && (
                          <span className="px-2 py-0.5 rounded-md bg-[#ffc107]/15 text-[#ffc107] text-[10px] font-extrabold">
                            Custom
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Base: ₵{chk.basePrice.toFixed(2)} · Stock:{' '}
                        {chk.inStock ? `${chk.stockCount} available` : 'Out of Stock'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-slate-400">₵</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={checkerDrafts[chk.name] ?? ''}
                        onChange={(e) =>
                          setCheckerDrafts((prev) => ({ ...prev, [chk.name]: e.target.value }))
                        }
                        className="w-24 px-3 py-2 rounded-xl bg-[#0c1526] border border-white/15 text-xs font-bold text-white tabular-nums focus:border-[#ffc107] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveCheckerPrice(chk.name, false)}
                        className="px-3 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save
                      </button>
                      {chk.customOverride !== null && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveCheckerPrice(chk.name, true)}
                          className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 cursor-pointer"
                          title="Reset to default price"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Data Bundles Pricing */}
          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-white">
                  Data Package Pricing ({visibleBundles.length})
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Regulate the exact selling price of every bundle manually.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0c1526] border border-white/[0.08]">
                {(['ALL', 'MTN', 'ATigo', 'Telecel'] as const).map((net) => (
                  <button
                    key={net}
                    type="button"
                    onClick={() => setPricingFilter(net)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      pricingFilter === net
                        ? 'bg-[#ffc107] text-[#0c1424]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {net}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {visibleBundles.map((b) => {
                const saving = savingPriceKey === b.key;
                const draftNum = Number(bundleDrafts[b.key]);
                const belowWholesale =
                  Number.isFinite(draftNum) &&
                  b.wholesalePrice < 100000 &&
                  draftNum > 0 &&
                  draftNum < b.wholesalePrice;
                return (
                  <div
                    key={b.key}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-white flex items-center gap-2">
                        {b.network} · {b.gb}GB
                        {b.customOverride !== null && (
                          <span className="px-2 py-0.5 rounded-md bg-[#ffc107]/15 text-[#ffc107] text-[10px] font-extrabold">
                            Custom
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Wholesale: {formatWholesale(b.wholesalePrice)} · Active: ₵
                        {b.effectivePrice.toFixed(2)}
                      </p>
                      {belowWholesale && (
                        <p className="text-[11px] text-rose-300 font-semibold mt-0.5">
                          Warning: below wholesale price
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-slate-400">₵</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={bundleDrafts[b.key] ?? ''}
                        onChange={(e) =>
                          setBundleDrafts((prev) => ({ ...prev, [b.key]: e.target.value }))
                        }
                        className="w-24 px-3 py-2 rounded-xl bg-[#0c1526] border border-white/15 text-xs font-bold text-white tabular-nums focus:border-[#ffc107] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveBundlePrice(b.key, false)}
                        className="px-3 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save
                      </button>
                      {b.customOverride !== null && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveBundlePrice(b.key, true)}
                          className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 cursor-pointer"
                          title="Reset to default price"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* =========================== PAUSE DEPOSITS TAB =========================== */}
      {activeTab === 'pause-deposits' && (
        <div className="space-y-4">
          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden">
            <div
              className={`h-1.5 w-full ${
                depositsFrozen ? 'bg-rose-500' : 'bg-[#00c853]'
              }`}
              aria-hidden="true"
            />
            <div className="p-5 sm:p-7 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                      depositsFrozen
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                        : 'bg-emerald-500/15 border-emerald-500/35 text-[#34d399]'
                    }`}
                  >
                    {depositsFrozen ? (
                      <Lock className="w-6 h-6" />
                    ) : (
                      <Wallet className="w-6 h-6" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xl font-extrabold text-white">Pause Deposits</h2>
                    <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-[540px]">
                      Toggle this switch <strong className="text-rose-300">ON</strong> to freeze
                      every <strong>Deposit</strong> and <strong>Deposit Now</strong> button across
                      the entire website. Toggle it <strong className="text-[#34d399]">OFF</strong>{' '}
                      to let customers deposit normally again.
                    </p>
                  </div>
                </div>

                <span
                  className={`self-start inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-extrabold border whitespace-nowrap ${
                    depositsFrozen
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                      : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      depositsFrozen ? 'bg-rose-400' : 'bg-[#22c55e]'
                    }`}
                  />
                  {depositsFrozen ? 'ON — Deposits Frozen' : 'OFF — Deposits Active'}
                </span>
              </div>

              {/* Big ON / OFF Switch Card */}
              <div
                className={`rounded-2xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5 transition-colors ${
                  depositsFrozen
                    ? 'bg-rose-500/[0.08] border-rose-500/35'
                    : 'bg-[#0c1526] border-white/[0.08]'
                }`}
              >
                <div className="space-y-1">
                  <p className="text-base font-extrabold text-white">
                    {depositsFrozen
                      ? 'All deposit buttons are frozen'
                      : 'Customers can deposit normally'}
                  </p>
                  <p className="text-xs text-slate-400 max-w-[460px]">
                    {depositsFrozen
                      ? 'When any customer taps Deposit or Deposit Now anywhere on your site, nothing happens and no Paystack checkout can be started.'
                      : 'Every Deposit and Deposit Now button on the storefront is currently live and clickable.'}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
                  <span
                    className={`text-xs font-extrabold tracking-wide ${
                      !depositsFrozen ? 'text-emerald-300' : 'text-slate-500'
                    }`}
                  >
                    OFF
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={depositsFrozen}
                    aria-label="Pause all deposits"
                    disabled={depositFreezeSaving}
                    onClick={() => void handleToggleDepositsFrozen(!depositsFrozen)}
                    className={`relative inline-flex h-10 w-[76px] shrink-0 items-center rounded-full border-2 p-1 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffc107] disabled:opacity-60 cursor-pointer ${
                      depositsFrozen
                        ? 'bg-rose-500 border-rose-400'
                        : 'bg-slate-700 border-slate-600'
                    }`}
                  >
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-md transition-transform duration-200 ${
                        depositsFrozen ? 'translate-x-9 text-rose-600' : 'translate-x-0 text-slate-700'
                      }`}
                    >
                      {depositFreezeSaving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : depositsFrozen ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </button>
                  <span
                    className={`text-xs font-extrabold tracking-wide ${
                      depositsFrozen ? 'text-rose-300' : 'text-slate-500'
                    }`}
                  >
                    ON
                  </span>
                </div>
              </div>

              {depositFreezeSaving && (
                <div className="rounded-xl bg-[#0c1526] border border-white/[0.08] px-4 py-2.5 text-xs text-slate-300 inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ffc107]" />
                  Syncing setting live to the storefront...
                </div>
              )}

              {/* Coverage List */}
              <div className="rounded-2xl bg-[#0c1526] border border-white/[0.07] p-4 sm:p-5 space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Buttons linked to this switch
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                  {[
                    'Dashboard "Deposit Now" button',
                    'Balance card "+ Deposit" button',
                    'Quick Actions "Deposit" button',
                    'Header wallet & menu "Deposit"',
                    'MTN, AT & Telecel balance pills',
                    'Order & payment modal "Deposit" links',
                  ].map((item) => (
                    <div
                      key={item}
                      className="flex items-center gap-2 rounded-xl bg-[#141d2e] border border-white/[0.06] px-3 py-2 text-slate-200"
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          depositsFrozen ? 'bg-rose-400' : 'bg-[#22c55e]'
                        }`}
                      />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* =========================== AVAILABILITY TAB ============================= */}
      {activeTab === 'availability' && (
        <div className="space-y-4">
          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Network Availability
                </h2>
                <p className="text-xs text-slate-400 mt-1 max-w-[600px]">
                  Tap any of the three networks below to open its stock switch. Turning a network
                  OFF immediately marks it <strong className="text-red-400">Out of Stock</strong>{' '}
                  on the storefront banner with a red dot and freezes all bundles for that network
                  until you turn it back ON.
                </p>
              </div>
              <span
                className={`dm-keep-dark inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold ${
                  outOfStockCount > 0
                    ? 'bg-red-500/15 border border-red-500/40 text-red-300'
                    : 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    outOfStockCount > 0 ? 'bg-red-500' : 'bg-[#22c55e]'
                  }`}
                  aria-hidden="true"
                />
                {outOfStockCount === 0
                  ? 'All 3 Networks In Stock'
                  : `${outOfStockCount} Network${outOfStockCount > 1 ? 's' : ''} Out of Stock`}
              </span>
            </div>

            {availError && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{availError}</span>
              </div>
            )}

            {/* 3 Clickable Network Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {(
                [
                  {
                    id: 'MTN' as VerifiedNetworkName,
                    name: 'MTN',
                    subtitle: 'MTN Ghana Non-Expiry',
                    logo: <MtnLogo compact />,
                    ringColor: 'ring-[#ffcc00]',
                  },
                  {
                    id: 'ATigo' as VerifiedNetworkName,
                    name: 'AirtelTigo (AT)',
                    subtitle: 'iShare & BigTime Bundles',
                    logo: <AtigoLogo compact />,
                    ringColor: 'ring-[#3898ff]',
                  },
                  {
                    id: 'Telecel' as VerifiedNetworkName,
                    name: 'Telecel',
                    subtitle: 'Telecel Ghana Data Bundles',
                    logo: <TelecelLogo compact />,
                    ringColor: 'ring-[#e60000]',
                  },
                ]
              ).map((net) => {
                const isInStock = networkAvail[net.id];
                const isSelected = selectedAvailNetwork === net.id;
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() =>
                      setSelectedAvailNetwork((prev) => (prev === net.id ? null : net.id))
                    }
                    className={`group rounded-[18px] p-4 border text-left transition-all cursor-pointer flex flex-col gap-3.5 ${
                      isSelected
                        ? `bg-[#0c1526] border-transparent ring-2 ${net.ringColor} shadow-lg`
                        : isInStock
                        ? 'bg-[#0c1526] border-white/[0.08] hover:border-white/25'
                        : 'bg-[#211015] border-red-500/45 hover:border-red-400/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className={isInStock ? '' : 'opacity-70'}>{net.logo}</div>
                      <span
                        className={`dm-keep-dark inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold shrink-0 ${
                          isInStock
                            ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                            : 'bg-red-500/20 border border-red-500/50 text-red-200'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            isInStock ? 'bg-[#22c55e]' : 'bg-red-500'
                          }`}
                          aria-hidden="true"
                        />
                        {isInStock ? 'In Stock' : 'Out of Stock'}
                      </span>
                    </div>

                    <div>
                      <p className="text-[15px] font-extrabold text-white">{net.name}</p>
                      <p className="text-[11.5px] text-slate-400 mt-0.5">{net.subtitle}</p>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-white/[0.06] text-[11px] font-bold">
                      <span className={isSelected ? 'text-[#ffc107]' : 'text-slate-400'}>
                        {isSelected ? 'Control switch open' : 'Tap to open switch'}
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 transition-transform ${
                          isSelected
                            ? 'rotate-90 text-[#ffc107]'
                            : 'text-slate-500 group-hover:translate-x-0.5'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Network Switch Panel */}
            {selectedAvailNetwork ? (() => {
              const infoMap: Record<
                VerifiedNetworkName,
                { name: string; fullName: string; logo: React.ReactNode }
              > = {
                MTN: {
                  name: 'MTN',
                  fullName: 'MTN Ghana Non-Expiry',
                  logo: <MtnLogo compact />,
                },
                ATigo: {
                  name: 'AirtelTigo (AT)',
                  fullName: 'AirtelTigo iShare & BigTime',
                  logo: <AtigoLogo compact />,
                },
                Telecel: {
                  name: 'Telecel',
                  fullName: 'Telecel Ghana Data Bundles',
                  logo: <TelecelLogo compact />,
                },
              };
              const net = infoMap[selectedAvailNetwork];
              const isInStock = networkAvail[selectedAvailNetwork];
              const isSaving = savingAvailNetwork === selectedAvailNetwork;
              return (
                <div className="rounded-[18px] bg-[#0c1526] border border-white/[0.1] p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className={isInStock ? 'shrink-0' : 'shrink-0 opacity-70'}>
                        {net.logo}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-extrabold text-white">{net.name}</h3>
                          <span
                            className={`dm-keep-dark inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                              isInStock
                                ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                                : 'bg-red-500/20 border border-red-500/50 text-red-200'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                isInStock ? 'bg-[#22c55e]' : 'bg-red-500'
                              }`}
                              aria-hidden="true"
                            />
                            {isInStock ? 'In Stock' : 'Out of Stock'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{net.fullName}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {isSaving && (
                        <Loader2 className="w-4 h-4 animate-spin text-[#ffc107]" />
                      )}
                      <span
                        className={`text-xs font-extrabold ${
                          isInStock ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {isInStock ? 'ON · In Stock' : 'OFF · Out of Stock'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isInStock}
                        aria-label={`Toggle ${net.name} data availability`}
                        disabled={isSaving}
                        onClick={() =>
                          void handleToggleNetworkAvailability(selectedAvailNetwork, !isInStock)
                        }
                        className={`relative inline-flex h-9 w-16 shrink-0 items-center rounded-full border-2 transition-colors duration-200 cursor-pointer disabled:opacity-60 ${
                          isInStock
                            ? 'bg-[#22c55e] border-[#22c55e]'
                            : 'bg-red-600 border-red-500'
                        }`}
                      >
                        <span
                          className={`inline-block h-7 w-7 transform rounded-full bg-white shadow-md transition-transform duration-200 ${
                            isInStock ? 'translate-x-8' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <div
                    className={`rounded-xl px-4 py-3 border text-xs leading-relaxed ${
                      isInStock
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
                        : 'bg-red-500/10 border-red-500/35 text-red-100'
                    }`}
                  >
                    {isInStock ? (
                      <p>
                        <strong>Data is In Stock.</strong> The {net.name} storefront banner shows{' '}
                        <strong className="text-emerald-300">In Stock</strong> with a green dot,
                        and customers can purchase all available {net.name} bundles normally.
                      </p>
                    ) : (
                      <p>
                        <strong>Data is Out of Stock.</strong> Every {net.name} data package on
                        the storefront is frozen so no one can purchase it, and the {net.name}{' '}
                        banner shows <strong className="text-red-300">Out of Stock</strong> with a
                        red dot until you turn this switch back ON.
                      </p>
                    )}
                  </div>

                  {networkAvail.updatedAtIso && (
                    <p className="text-[11px] text-slate-500">
                      Last updated: {formatDateTime(networkAvail.updatedAtIso)}
                    </p>
                  )}
                </div>
              );
            })() : (
              <div className="rounded-xl bg-[#0c1526] border border-dashed border-white/15 px-4 py-6 text-center">
                <p className="text-xs font-semibold text-slate-400">
                  Tap <strong className="text-white">MTN</strong>,{' '}
                  <strong className="text-white">AirtelTigo (AT)</strong>, or{' '}
                  <strong className="text-white">Telecel</strong> above to turn its data bundles
                  In Stock or Out of Stock.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =========================== DELIVERY TRACKER TAB ========================= */}
      {activeTab === 'tracker' && (
        <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-white">
                DataMart Delivery Tracker
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {trackerData?.message || 'Live scanner status directly from DataMart.'}
              </p>
            </div>
            {trackerData?.scanner && (
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0c1526] border border-white/10 text-xs font-bold">
                <span
                  className={`w-2 h-2 rounded-full ${
                    trackerData.scanner.active
                      ? 'bg-[#22c55e]'
                      : trackerData.scanner.waiting
                      ? 'bg-[#ffc107]'
                      : 'bg-slate-500'
                  }`}
                />
                {trackerData.scanner.active
                  ? 'Scanner Active'
                  : trackerData.scanner.waiting
                  ? `Waiting${trackerData.scanner.waitSeconds ? ` · ${trackerData.scanner.waitSeconds}s` : ''}`
                  : 'Idle'}
              </span>
            )}
          </div>

          {trackerError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-4 py-3 text-xs text-rose-200">
              {trackerError}
            </div>
          )}

          {trackerData?.stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-[#0c1526] border border-emerald-500/20 p-4 text-center">
                <p className="text-2xl font-extrabold text-[#34d399] tabular-nums">
                  {trackerData.stats.delivered}
                </p>
                <p className="text-[10.5px] font-bold text-slate-400 uppercase mt-1">Delivered</p>
              </div>
              <div className="rounded-xl bg-[#0c1526] border border-amber-500/20 p-4 text-center">
                <p className="text-2xl font-extrabold text-[#ffc107] tabular-nums">
                  {trackerData.stats.pending}
                </p>
                <p className="text-[10.5px] font-bold text-slate-400 uppercase mt-1">Pending</p>
              </div>
              <div className="rounded-xl bg-[#0c1526] border border-orange-500/20 p-4 text-center">
                <p className="text-2xl font-extrabold text-orange-300 tabular-nums">
                  {trackerData.stats.partial}
                </p>
                <p className="text-[10.5px] font-bold text-slate-400 uppercase mt-1">Partial</p>
              </div>
              <div className="rounded-xl bg-[#0c1526] border border-blue-500/20 p-4 text-center">
                <p className="text-2xl font-extrabold text-[#93c5fd] tabular-nums">
                  {trackerData.stats.checked}
                </p>
                <p className="text-[10.5px] font-bold text-slate-400 uppercase mt-1">Checked</p>
              </div>
            </div>
          )}

          {trackerData?.lastDelivered?.summary && (
            <div className="rounded-xl bg-[#06181a] border border-emerald-500/25 p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-[#34d399]">Last Delivered</p>
                <p className="text-xs text-emerald-200/90 font-mono mt-1">
                  {trackerData.lastDelivered.summary}
                </p>
              </div>
              {trackerData.lastDelivered.trackingId && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-900/60 text-emerald-200 font-mono text-xs font-bold shrink-0">
                  #{trackerData.lastDelivered.trackingId}
                </span>
              )}
            </div>
          )}

          {trackerData?.checkingNow?.summary && (
            <div className="rounded-xl bg-[#0c1526] border border-blue-500/25 p-4">
              <p className="text-xs font-bold text-[#93c5fd]">Checking Now</p>
              <p className="text-xs text-blue-200/90 font-mono mt-1">
                {trackerData.checkingNow.summary}
              </p>
            </div>
          )}

          {trackerData?.yourOrders?.inCurrentBatch &&
            trackerData.yourOrders.inCurrentBatch.length > 0 && (
              <div className="rounded-xl bg-[#0c1526] border border-white/[0.08] p-4 space-y-2">
                <p className="text-xs font-bold text-slate-200 uppercase tracking-wide">
                  Orders in Current Batch
                </p>
                <div className="divide-y divide-white/[0.06]">
                  {trackerData.yourOrders.inCurrentBatch.map((item, idx) => (
                    <div
                      key={`${item.phone}-${idx}`}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-mono text-slate-200">
                        {item.phone} · {formatNetworkCode(item.network)} {item.capacity}GB
                      </span>
                      <span className="font-bold text-[#34d399]">{item.deliveryStatus}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          {!trackerData && !trackerError && (
            <div className="p-8 text-center text-xs text-slate-400">
              Loading DataMart delivery tracker...
            </div>
          )}
        </section>
      )}

      {/* =========================== NOTIFICATIONS TAB ============================ */}
      {activeTab === 'notifications' && (
        <div className="space-y-4">
          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-5 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#ffc107]" />
                  Post Notification to All Users
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Announcements posted here appear immediately in the Notifications page for every registered account.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#0c1526] border border-white/10 text-[11px] font-bold text-slate-300">
                {broadcastNotifications.length} published
              </span>
            </div>

            {notifError && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notifError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handlePostNotification(e)} className="space-y-3">
              <div>
                <label
                  htmlFor="admin-notif-title"
                  className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5"
                >
                  Notification Title
                </label>
                <input
                  id="admin-notif-title"
                  type="text"
                  maxLength={120}
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  placeholder="e.g. Fast Delivery Restored or New Promo Prices"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                />
                <p className="text-[10.5px] text-slate-500 mt-1 text-right tabular-nums">
                  {notifTitle.length}/120
                </p>
              </div>

              <div>
                <label
                  htmlFor="admin-notif-message"
                  className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5"
                >
                  Message
                </label>
                <textarea
                  id="admin-notif-message"
                  rows={4}
                  maxLength={1500}
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  placeholder="Write the announcement every user should see..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none resize-y"
                />
                <p className="text-[10.5px] text-slate-500 mt-1 text-right tabular-nums">
                  {notifMessage.length}/1500
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-[11px] text-slate-400">
                  Synced live with Firebase Firestore across all accounts.
                </p>
                <button
                  type="submit"
                  disabled={notifPosting || !notifTitle.trim() || !notifMessage.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs sm:text-sm font-extrabold hover:brightness-105 disabled:opacity-50 transition cursor-pointer"
                >
                  {notifPosting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>{notifPosting ? 'Posting...' : 'Post Notification'}</span>
                </button>
              </div>
            </form>
          </section>

          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-white/[0.08]">
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                Posted Notifications ({broadcastNotifications.length})
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Removing a notification deletes it for all users right away.
              </p>
            </div>

            {broadcastNotifications.length === 0 ? (
              <div className="p-10 text-center space-y-1.5">
                <Bell className="w-6 h-6 text-slate-500 mx-auto" />
                <p className="text-sm font-bold text-slate-300">No announcements posted yet</p>
                <p className="text-xs text-slate-400">
                  Use the form above to send a live notification to every GigaMart account.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {broadcastNotifications.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 flex items-start justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-white">{item.title}</p>
                        <span
                          className="text-[11px] font-medium text-slate-400 tabular-nums"
                          title={new Date(item.createdAtIso).toLocaleString()}
                        >
                          · {formatRelativeTime(item.createdAtIso, nowMs)}
                        </span>
                      </div>
                      <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed whitespace-pre-wrap">
                        {item.message}
                      </p>
                      <p className="text-[10.5px] text-slate-500 pt-0.5">
                        Posted {formatDateTime(item.createdAtIso)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={notifDeletingId === item.id}
                      onClick={() => void handleDeleteNotification(item.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-bold text-rose-200 shrink-0 disabled:opacity-50 cursor-pointer"
                      aria-label={`Delete notification ${item.title}`}
                    >
                      {notifDeletingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden sm:inline">Delete</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =========================== VERIFY NUMBERS TAB =========================== */}
      {activeTab === 'verify' && (
        <div className="space-y-4">
          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-5 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <BadgeCheck className="w-5 h-5 text-emerald-400" />
                  Verify Numbers &amp; Directory
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Verify any phone number on MTN, ATigo, or Telecel. Any number whose data order is delivered automatically joins this list with a green Verified badge.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-extrabold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                {verifiedCounts.total} Verified
              </span>
            </div>

            <form onSubmit={(e) => void handleVerifyNumberSubmit(e)} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5">
                  Select Network
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['MTN', 'ATigo', 'Telecel'] as const).map((net) => {
                    const selected = verifyNetwork === net;
                    const accent =
                      net === 'MTN'
                        ? selected
                          ? 'bg-[#ffcc00] text-[#0c1424] border-[#ffcc00]'
                          : 'bg-[#0c1526] text-slate-200 border-white/10 hover:border-[#ffcc00]/50'
                        : net === 'ATigo'
                        ? selected
                          ? 'bg-[#0072e5] text-white border-[#3898ff]'
                          : 'bg-[#0c1526] text-slate-200 border-white/10 hover:border-[#3898ff]/50'
                        : selected
                        ? 'bg-[#e30613] text-white border-[#ff4d57]'
                        : 'bg-[#0c1526] text-slate-200 border-white/10 hover:border-[#e30613]/50';
                    return (
                      <button
                        key={net}
                        type="button"
                        onClick={() => {
                          setVerifyNetwork(net);
                          setVerifyResult(null);
                        }}
                        className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-extrabold transition cursor-pointer ${accent}`}
                      >
                        {net}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="admin-verify-phone"
                    className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5"
                  >
                    Phone Number
                  </label>
                  <input
                    id="admin-verify-phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={14}
                    value={verifyPhoneInput}
                    onChange={(e) => {
                      setVerifyPhoneInput(e.target.value);
                      setVerifyResult(null);
                    }}
                    placeholder="e.g. 0241234567"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm font-mono text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-verify-note"
                    className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5"
                  >
                    Label / Customer Note (Optional)
                  </label>
                  <input
                    id="admin-verify-note"
                    type="text"
                    maxLength={80}
                    value={verifyNoteInput}
                    onChange={(e) => setVerifyNoteInput(e.target.value)}
                    placeholder="e.g. Kwame · Verified agent line"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                <p className="text-[11px] text-slate-400">
                  {verifyNetwork === 'MTN'
                    ? 'Checks live MTN number status via DataMart and marks verified numbers green.'
                    : `Validates ${verifyNetwork} prefixes (${NETWORK_META[verifyNetwork].prefixes.join(', ')}) and supports ported numbers.`}
                </p>
                <button
                  type="submit"
                  disabled={verifyingBusy || !verifyPhoneInput.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#051811] text-xs sm:text-sm font-extrabold disabled:opacity-50 transition cursor-pointer"
                >
                  {verifyingBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{verifyingBusy ? 'Verifying...' : `Verify ${verifyNetwork} Number`}</span>
                </button>
              </div>
            </form>

            {verifyResult && (
              <div
                className={`rounded-xl border p-4 space-y-2.5 ${
                  verifyResult.status === 'verified'
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                    : verifyResult.status === 'warning'
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-100'
                    : 'bg-rose-500/15 border-rose-400/40 text-rose-100'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs sm:text-sm font-extrabold flex items-center gap-2">
                    {verifyResult.status === 'verified' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{verifyResult.title}</span>
                  </p>
                  {verifyResult.status === 'verified' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500 text-[#051811] text-[11px] font-extrabold">
                      <CheckCircle2 className="w-3 h-3" />
                      Verified
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed opacity-90">{verifyResult.detail}</p>
                {verifyResult.canForceSave && (
                  <button
                    type="button"
                    disabled={verifyingBusy}
                    onClick={() => void handleForceSaveVerified()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#051811] text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Save {verifyResult.phone} ({verifyResult.network}) as Verified Anyway
                  </button>
                )}
              </div>
            )}
          </section>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-3.5">
              <p className="text-[11px] font-semibold text-slate-400">Total Verified</p>
              <p className="text-xl sm:text-2xl font-extrabold text-emerald-400 tabular-nums mt-0.5">
                {verifiedCounts.total}
              </p>
            </div>
            <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-3.5">
              <p className="text-[11px] font-semibold text-slate-400">Delivered Orders</p>
              <p className="text-xl sm:text-2xl font-extrabold text-white tabular-nums mt-0.5">
                {verifiedCounts.delivered}
              </p>
            </div>
            <div className="rounded-2xl bg-[#141d2e] border border-white/[0.08] p-3.5">
              <p className="text-[11px] font-semibold text-slate-400">Admin Verified</p>
              <p className="text-xl sm:text-2xl font-extrabold text-[#ffc107] tabular-nums mt-0.5">
                {verifiedCounts.admin}
              </p>
            </div>
          </div>

          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-xl">
            <div className="p-4 border-b border-white/[0.08] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-white">
                  All Verified Numbers ({filteredVerifiedNumbers.length})
                </h3>
                <div className="relative w-full sm:w-[260px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={verifiedSearch}
                    onChange={(e) => setVerifiedSearch(e.target.value)}
                    placeholder="Search phone, customer, or plan..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0c1526] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0c1526] border border-white/[0.08]">
                  {(['ALL', 'MTN', 'ATigo', 'Telecel'] as const).map((net) => (
                    <button
                      key={net}
                      type="button"
                      onClick={() => setVerifiedNetworkFilter(net)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        verifiedNetworkFilter === net
                          ? 'bg-[#ffc107] text-[#0c1424]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {net}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0c1526] border border-white/[0.08]">
                  {(
                    [
                      { id: 'ALL', label: 'All Sources' },
                      { id: 'delivered', label: 'Delivered Orders' },
                      { id: 'admin', label: 'Admin Verified' },
                    ] as const
                  ).map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => setVerifiedSourceFilter(src.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        verifiedSourceFilter === src.id
                          ? 'bg-emerald-500 text-[#051811]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {src.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {verifiedLoading && verifiedNumbers.length === 0 ? (
              <div className="p-10 text-center">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#ffc107]" />
                <p className="text-xs text-slate-400 mt-2">Loading verified numbers...</p>
              </div>
            ) : filteredVerifiedNumbers.length === 0 ? (
              <div className="p-10 text-center space-y-1.5">
                <BadgeCheck className="w-7 h-7 text-slate-500 mx-auto" />
                <p className="text-sm font-bold text-slate-300">No verified numbers match this view</p>
                <p className="text-xs text-slate-400">
                  Verify a number above or wait for any customer data order to be delivered.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {filteredVerifiedNumbers.map((entry) => {
                  const netBadgeStyle =
                    entry.network === 'MTN'
                      ? 'bg-[#ffcc00]/15 text-[#ffcc00] border-[#ffcc00]/35'
                      : entry.network === 'ATigo'
                      ? 'bg-[#0072e5]/20 text-[#60a5fa] border-[#3898ff]/35'
                      : 'bg-[#e30613]/20 text-[#fda4af] border-[#e30613]/35';

                  return (
                    <div
                      key={entry.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm sm:text-base font-extrabold text-white tracking-wide">
                            {entry.phone}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-300 text-[11px] font-extrabold">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            Verified
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10.5px] font-extrabold ${netBadgeStyle}`}
                          >
                            {entry.network}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                          {(entry.deliveredCount ?? 0) > 0 && (
                            <span>
                              Auto-verified on delivery · {entry.deliveredCount}{' '}
                              {entry.deliveredCount === 1 ? 'order' : 'orders'} delivered
                              {entry.lastPlan ? ` · Last: ${entry.lastPlan}` : ''}
                            </span>
                          )}
                          {entry.customerName && (
                            <span className="text-slate-300 font-semibold">
                              Customer: {entry.customerName}
                            </span>
                          )}
                          {entry.note && (
                            <span className="text-amber-200/90">Note: {entry.note}</span>
                          )}
                        </div>

                        <p className="text-[10.5px] text-slate-500">
                          {entry.source === 'admin' && (entry.deliveredCount ?? 0) > 0
                            ? 'Delivered order & Verified by Admin'
                            : entry.source === 'delivered'
                            ? 'Joined via Delivered Order'
                            : 'Verified by Admin'}{' '}
                          · Updated {formatDateTime(entry.verifiedAtIso)}
                        </p>
                      </div>

                      {entry.source !== 'delivered' && (
                        <button
                          type="button"
                          disabled={removingVerifiedId === entry.id}
                          onClick={() => void handleRemoveVerifiedEntry(entry.id, entry.phone)}
                          className="self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-bold text-rose-200 disabled:opacity-50 cursor-pointer shrink-0"
                          title="Remove manual admin verification"
                        >
                          {removingVerifiedId === entry.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================ VIP TAB ================================= */}
      {activeTab === 'vip' && (
        <div className="space-y-4">
          <section className="rounded-[20px] bg-[#141d2e] border border-[#ffc107]/25 overflow-hidden shadow-xl">
            <div className="p-4 sm:p-5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#ffc107]/15 border border-[#ffc107]/35 flex items-center justify-center text-[#ffc107] shrink-0">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-white">
                    VIP Wholesale Accounts ({vipAccounts.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    VIP members get live DataMart wholesale prices automatically instead of your
                    standard listed prices.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVipAddOpen((prev) => !prev);
                  setVipAddSearch('');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#ffc107] hover:brightness-105 text-[#0c1424] text-xs font-extrabold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {vipAddOpen ? 'Close Add' : 'Add'}
              </button>
            </div>

            {vipAddOpen && (
              <div className="p-4 sm:p-5 bg-[#0c1526]/80 border-b border-white/[0.08] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-white">
                    Add Customer to VIP
                  </p>
                  <div className="relative w-full sm:w-[260px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={vipAddSearch}
                      onChange={(e) => setVipAddSearch(e.target.value)}
                      placeholder="Search account to add..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#141d2e] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:border-[#ffc107] focus:outline-none"
                    />
                  </div>
                </div>

                {nonVipAccounts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center">
                    {accounts.length === 0
                      ? 'No customer accounts found yet.'
                      : 'All matching accounts already have VIP enabled.'}
                  </p>
                ) : (
                  <div className="max-h-[280px] overflow-y-auto divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#141d2e]">
                    {nonVipAccounts.map((acc) => {
                      const busy = togglingVipId === acc.accountId;
                      return (
                        <div
                          key={acc.accountId}
                          className="p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-white truncate">
                              {acc.name}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {acc.email || 'No email'} {acc.phone ? `· ${acc.phone}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleToggleAccountVip(acc.accountId, true, {
                                name: acc.name,
                                email: acc.email,
                                phone: acc.phone,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ffc107] hover:brightness-105 text-[#0c1424] text-xs font-extrabold disabled:opacity-60 cursor-pointer shrink-0"
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Crown className="w-3.5 h-3.5" />
                            )}
                            Turn On VIP
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {vipAccounts.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Crown className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-sm font-bold text-slate-300">No VIP accounts yet</p>
                <p className="text-xs text-slate-400">
                  Tap <strong className="text-white">Add</strong> above or open any customer
                  account and switch on their <strong className="text-white">VIP</strong> button.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {vipAccounts.map((acc) => {
                  const busy = togglingVipId === acc.accountId;
                  return (
                    <div
                      key={acc.accountId}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAccountId(acc.accountId);
                          if (controlledTab === undefined) {
                            setInternalTab('accounts');
                          }
                          onTabChange?.('accounts');
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span className="w-10 h-10 rounded-xl bg-[#ffc107]/20 border border-[#ffc107]/45 flex items-center justify-center text-[#ffc107] shrink-0">
                          <Crown className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-white truncate">{acc.name}</p>
                            <span className="px-2 py-0.5 rounded-md bg-[#ffc107]/20 border border-[#ffc107]/40 text-[#ffc107] text-[10px] font-extrabold">
                              VIP Wholesale
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 truncate">
                            {acc.email || 'No email'} {acc.phone ? `· ${acc.phone}` : ''}
                          </p>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 text-xs shrink-0">
                        <div className="flex items-center gap-4">
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase font-semibold">
                              Orders
                            </p>
                            <p className="font-extrabold text-white tabular-nums">
                              {acc.ordersCount}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase font-semibold">
                              GB Sold
                            </p>
                            <p className="font-extrabold text-[#ffc107] tabular-nums">
                              {acc.totalGbSold} GB
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleToggleAccountVip(acc.accountId, false, {
                              name: acc.name,
                              email: acc.email,
                              phone: acc.phone,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/35 text-slate-200 hover:text-rose-200 text-xs font-bold disabled:opacity-60 cursor-pointer"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Crown className="w-3.5 h-3.5 text-[#ffc107]" />
                          )}
                          Turn Off VIP
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ======================== RECENTLY DELETED TAB ========================= */}
      {activeTab === 'recently-deleted' && (
        <div className="space-y-4">
          <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-xl">
            <div className="p-4 sm:p-5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-white">
                    Recently Deleted ({recentlyDeleted.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Deleted accounts remain recoverable here for 48 hours before they are deleted
                    permanently.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={recentlyDeletedLoading}
                onClick={() => void loadRecentlyDeleted()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-100 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${recentlyDeletedLoading ? 'animate-spin' : ''}`}
                />
                Refresh
              </button>
            </div>

            {recentlyDeletedLoading && recentlyDeleted.length === 0 ? (
              <div className="p-10 text-center">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#ffc107]" />
                <p className="text-xs text-slate-400 mt-2">Checking recently deleted accounts...</p>
              </div>
            ) : recentlyDeleted.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Clock className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-sm font-bold text-slate-300">No recently deleted accounts</p>
                <p className="text-xs text-slate-400">
                  Any account deleted within the last 48 hours appears here so you can restore it.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {recentlyDeleted.map((item) => {
                  const isRestoring = restoringAccountId === item.accountId;
                  const isPurging = purgingAccountId === item.accountId;
                  const isConfirmingPurge = confirmPurgeAccountId === item.accountId;
                  return (
                    <div
                      key={item.accountId}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-white truncate">{item.name}</p>
                          {item.isVip && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ffc107]/20 border border-[#ffc107]/40 text-[#ffc107] text-[10px] font-extrabold">
                              <Crown className="w-3 h-3" />
                              VIP
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10.5px] font-bold tabular-nums">
                            <Clock className="w-3 h-3" />
                            {formatRetentionRemaining(item.expiresAtMs, nowMs)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 truncate">
                          {item.email || 'No email'} {item.phone ? `· ${item.phone}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Deleted {formatDateTime(item.deletedAtIso)} · {item.ordersCount} orders ·{' '}
                          {item.transactionsCount} transactions · ₵{item.totalDeposited.toFixed(2)}{' '}
                          deposited
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isRestoring || isPurging}
                          onClick={() =>
                            void handleRestoreDeletedAccount(item.accountId, item.name)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-[#34d399] text-xs font-extrabold disabled:opacity-60 cursor-pointer"
                        >
                          {isRestoring ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5" />
                          )}
                          Restore
                        </button>

                        {isConfirmingPurge ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isPurging || isRestoring}
                              onClick={() =>
                                void handlePurgeDeletedAccount(item.accountId, item.name)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-extrabold hover:bg-rose-600 disabled:opacity-60 cursor-pointer"
                            >
                              {isPurging ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              Confirm Forever
                            </button>
                            <button
                              type="button"
                              disabled={isPurging}
                              onClick={() => setConfirmPurgeAccountId(null)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 text-xs font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isRestoring}
                            onClick={() => setConfirmPurgeAccountId(item.accountId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-bold disabled:opacity-60 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete Forever
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ============================== SECURITY TAB ============================== */}
      {activeTab === 'security' && (
        <AdminSecurityTab
          adminFetch={adminFetch}
          backendMode={backendMode}
          activeUsername={adminUser}
          onCredentialsChanged={({ username, token: nextToken, fbConfig }) => {
            if (fbConfig) setFbAuthConfig(fbConfig);
            if (nextToken) {
              applySession(nextToken, username ?? adminUser);
            } else if (username) {
              setAdminUser(username);
            }
          }}
          onNotice={flashNotice}
        />
      )}
      </div>
    </div>
  );
}
