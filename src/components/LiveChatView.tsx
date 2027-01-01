import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Loader2,
  Mail,
  MessageSquare,
  Send,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import type { OrderRecord, TransactionRecord } from '../types';
import {
  classifyCustomerMessage,
  findRelevantOrderSummary,
  getOrderStatusTroubleshootReply,
  isConversationEndedMessage,
  isWithinSupportHours,
  LEVEL3_ESCALATION_TEXT,
  SUPPORT_EMAIL,
  WELCOME_MESSAGE_TEXT,
  type OrderTroubleshootStatus,
} from '../lib/supportKnowledgeBase';
import { WhatsAppGlyph } from './BrandLogos';
import {
  sendSupportMessageToFirebase,
  subscribeSupportMessages,
} from '../lib/firebaseSync';

interface LiveChatMessage {
  id: string;
  from: 'agent' | 'user' | 'admin';
  text: string;
  time: string;
  createdAtIso: string;
  createdAtMs: number;
  isLocalOnly?: boolean;
  showSupportEmail?: boolean;
  showSolvedChoice?: boolean;
  showOrderStatusChoice?: boolean;
  showLevel2FollowupChoice?: boolean;
  showEscalationChoice?: boolean;
  showSkipRefChoice?: boolean;
  showEmailForm?: boolean;
  ticketNumber?: string;
}

interface StoredServerMsg {
  id: string;
  from: 'user' | 'admin';
  text: string;
  createdAt: string;
}

interface LiveChatViewProps {
  accountId: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  walletBalance?: number;
  orders?: OrderRecord[];
  transactions?: TransactionRecord[];
  onBack: () => void;
  onOpenWhatsApp: () => void;
  onOpenInfoPages: () => void;
}

type RoutingStage =
  | 'idle'
  | 'awaiting_issue'
  | 'level2_order_status'
  | 'level2_followup'
  | 'ask_escalation'
  | 'collect_ticket_problem'
  | 'collect_ticket_ref'
  | 'collect_email_form'
  | 'routing'
  | 'connected';

interface DailySessionState {
  date: string;
  stage: RoutingStage;
  pendingIssue?: string;
  ticketNumber?: string;
  lastEndedMessageId?: string;
}

const VALID_STAGES = new Set<RoutingStage>([
  'idle',
  'awaiting_issue',
  'level2_order_status',
  'level2_followup',
  'ask_escalation',
  'collect_ticket_problem',
  'collect_ticket_ref',
  'collect_email_form',
  'connected',
]);

function getTodayKey(ms: number = Date.now()): string {
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatIsoTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateDivider(ms: number): string {
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return 'Today';
  const todayKey = getTodayKey();
  const msgKey = getTodayKey(ms);
  if (msgKey === todayKey) return 'Today';
  const yesterdayMs = Date.now() - 24 * 60 * 60 * 1000;
  if (msgKey === getTodayKey(yesterdayMs)) return 'Yesterday';
  return dt.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: dt.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

function getLocalLogKey(accountId: string): string {
  return `gigamart_chat_log_${accountId}`;
}

function getDailyStateKey(accountId: string): string {
  return `gigamart_chat_day_${accountId}`;
}

function loadLocalLog(accountId: string): LiveChatMessage[] {
  if (!accountId) return [];
  try {
    const raw = localStorage.getItem(getLocalLogKey(accountId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is LiveChatMessage =>
          Boolean(m && typeof m.id === 'string' && typeof m.text === 'string')
      )
      .map((m) => {
        const ms =
          typeof m.createdAtMs === 'number' && Number.isFinite(m.createdAtMs)
            ? m.createdAtMs
            : Date.parse(m.createdAtIso || '') || Date.now();
        const iso = m.createdAtIso || new Date(ms).toISOString();
        return {
          ...m,
          createdAtMs: ms,
          createdAtIso: iso,
          time: formatIsoTime(iso),
          isLocalOnly: true,
        };
      });
  } catch {
    return [];
  }
}

function saveLocalLog(accountId: string, messages: LiveChatMessage[]): void {
  if (!accountId) return;
  try {
    const localOnly = messages
      .filter((m) => m.isLocalOnly && m.id !== 'welcome')
      .slice(-250);
    localStorage.setItem(getLocalLogKey(accountId), JSON.stringify(localOnly));
  } catch {
    // Ignore storage quota errors
  }
}

function clearLocalChatStorage(accountId: string): void {
  if (!accountId) return;
  try {
    localStorage.removeItem(getLocalLogKey(accountId));
    localStorage.removeItem(getDailyStateKey(accountId));
  } catch {
    // Ignore storage errors
  }
}

function loadDailyState(accountId: string): DailySessionState {
  const today = getTodayKey();
  if (!accountId) return { date: today, stage: 'idle' };
  try {
    const raw = localStorage.getItem(getDailyStateKey(accountId));
    if (!raw) return { date: today, stage: 'idle' };
    const parsed = JSON.parse(raw) as Partial<DailySessionState>;
    if (parsed.date !== today) {
      return { date: today, stage: 'idle' };
    }
    const validStage: RoutingStage =
      parsed.stage && VALID_STAGES.has(parsed.stage) ? parsed.stage : 'idle';
    return {
      date: today,
      stage: validStage,
      pendingIssue: typeof parsed.pendingIssue === 'string' ? parsed.pendingIssue : undefined,
      ticketNumber: typeof parsed.ticketNumber === 'string' ? parsed.ticketNumber : undefined,
      lastEndedMessageId:
        typeof parsed.lastEndedMessageId === 'string' ? parsed.lastEndedMessageId : undefined,
    };
  } catch {
    return { date: today, stage: 'idle' };
  }
}

function saveDailyState(accountId: string, state: DailySessionState): void {
  if (!accountId) return;
  try {
    localStorage.setItem(getDailyStateKey(accountId), JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

function makeWelcomeMessage(): LiveChatMessage {
  const nowMs = Date.now();
  const iso = new Date(nowMs).toISOString();
  return {
    id: 'welcome',
    from: 'agent',
    text: WELCOME_MESSAGE_TEXT,
    time: formatIsoTime(iso),
    createdAtIso: iso,
    createdAtMs: nowMs,
    isLocalOnly: true,
  };
}

function makeLocalMsg(
  prefix: string,
  from: 'agent' | 'user',
  text: string,
  extras?: Partial<
    Pick<
      LiveChatMessage,
      | 'showSupportEmail'
      | 'showSolvedChoice'
      | 'showOrderStatusChoice'
      | 'showLevel2FollowupChoice'
      | 'showEscalationChoice'
      | 'showSkipRefChoice'
      | 'showEmailForm'
      | 'ticketNumber'
    >
  >
): LiveChatMessage {
  const nowMs = Date.now();
  const iso = new Date(nowMs).toISOString();
  return {
    id: `${prefix}-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    from,
    text,
    time: formatIsoTime(iso),
    createdAtIso: iso,
    createdAtMs: nowMs,
    isLocalOnly: true,
    ...extras,
  };
}

function generateTicketNumber(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `GM-TKT-${code}`;
}

function mergeAndSortMessages(
  localMsgs: LiveChatMessage[],
  fbMsgs: LiveChatMessage[],
  serverMsgs: LiveChatMessage[]
): LiveChatMessage[] {
  const byId = new Map<string, LiveChatMessage>();
  for (const m of localMsgs) {
    if (m.id === 'welcome') continue;
    byId.set(m.id, m);
  }
  for (const m of serverMsgs) {
    byId.set(m.id, m);
  }
  for (const m of fbMsgs) {
    byId.set(m.id, m);
  }

  const sorted = Array.from(byId.values()).sort((a, b) => {
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.id.localeCompare(b.id);
  });

  // Secondary guard for legacy duplicate records created under different IDs within 5 seconds
  const deduped: LiveChatMessage[] = [];
  for (const msg of sorted) {
    const cleanText = msg.text.trim();
    const isDuplicate = deduped.some(
      (prev) =>
        prev.from === msg.from &&
        prev.text.trim() === cleanText &&
        Math.abs(prev.createdAtMs - msg.createdAtMs) <= 5_000
    );
    if (!isDuplicate) {
      deduped.push(msg);
    }
  }

  if (deduped.length === 0) {
    return [makeWelcomeMessage()];
  }
  return deduped;
}

const PROBLEM_NATURES = [
  'Deposit / Payment Issue',
  'Data Bundle Delivery Issue',
  'Phone Number Verification',
  'Refund Review Request',
  'Account & Login Help',
  'Other Enquiry',
] as const;

export function LiveChatView({
  accountId,
  userName,
  userEmail,
  userPhone,
  walletBalance,
  orders = [],
  transactions = [],
  onBack,
  onOpenWhatsApp,
  onOpenInfoPages,
}: LiveChatViewProps) {
  const [messages, setMessages] = useState<LiveChatMessage[]>(() => {
    const cached = loadLocalLog(accountId);
    return cached.length > 0 ? cached : [makeWelcomeMessage()];
  });
  const [input, setInput] = useState('');
  const [stage, setStage] = useState<RoutingStage>(() => loadDailyState(accountId).stage);
  const [pendingIssue, setPendingIssue] = useState<string | null>(
    () => loadDailyState(accountId).pendingIssue ?? null
  );
  const [activeTicketNumber, setActiveTicketNumber] = useState<string | null>(
    () => loadDailyState(accountId).ticketNumber ?? null
  );
  const [sending, setSending] = useState(false);

  // Email support request form state (Level 3 Branch B)
  const [emailFormAddress, setEmailFormAddress] = useState(userEmail || '');
  const [emailFormNature, setEmailFormNature] = useState<string>(PROBLEM_NATURES[0]);
  const [emailFormRef, setEmailFormRef] = useState('');
  const [emailFormDescription, setEmailFormDescription] = useState('');
  const [emailFormError, setEmailFormError] = useState('');
  const [emailFormSubmitting, setEmailFormSubmitting] = useState(false);
  const [emailFormSubmittedId, setEmailFormSubmittedId] = useState<string | null>(null);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const inputTextareaRef = useRef<HTMLTextAreaElement>(null);
  const userTriggeredScrollRef = useRef(false);
  const hasInitialScrolledRef = useRef(false);
  const lastMessageIdRef = useRef<string | null>(
    messages.length > 0 ? messages[messages.length - 1].id : null
  );
  const lastSignatureRef = useRef('');
  const routingTimerRef = useRef<number | null>(null);
  const botReplyTimerRef = useRef<number | null>(null);
  const lastCreatedAtMsRef = useRef<number>(
    messages.reduce((max, m) => Math.max(max, m.createdAtMs || 0), 0)
  );
  const fbMessagesRef = useRef<LiveChatMessage[]>([]);
  const serverMessagesRef = useRef<LiveChatMessage[]>([]);
  const localMessagesRef = useRef<LiveChatMessage[]>(loadLocalLog(accountId));
  const firebaseActiveRef = useRef(false);
  const hadFirestoreMessagesRef = useRef(false);
  const pendingIssueRef = useRef<string | null>(pendingIssue);
  const lastHandledEndedIdRef = useRef<string | null>(
    loadDailyState(accountId).lastEndedMessageId ?? null
  );

  const nextMonotonicMs = () => {
    const now = Date.now();
    const next = Math.max(now, lastCreatedAtMsRef.current + 1);
    lastCreatedAtMsRef.current = next;
    return next;
  };

  const makeOrderedLocalMsg = (
    prefix: string,
    from: 'agent' | 'user',
    text: string,
    extras?: Partial<
      Pick<
        LiveChatMessage,
        | 'showSupportEmail'
        | 'showSolvedChoice'
        | 'showOrderStatusChoice'
        | 'showLevel2FollowupChoice'
        | 'showEscalationChoice'
        | 'showSkipRefChoice'
        | 'showEmailForm'
        | 'ticketNumber'
      >
    >
  ): LiveChatMessage => {
    const ms = nextMonotonicMs();
    const base = makeLocalMsg(prefix, from, text, extras);
    const iso = new Date(ms).toISOString();
    return {
      ...base,
      id: `${prefix}_${ms}_${Math.random().toString(36).slice(2, 6)}`,
      createdAtMs: ms,
      createdAtIso: iso,
      time: formatIsoTime(iso),
    };
  };

  const clearPendingBotTimer = () => {
    if (botReplyTimerRef.current !== null) {
      window.clearTimeout(botReplyTimerRef.current);
      botReplyTimerRef.current = null;
    }
  };

  const resizeInputTextarea = (el?: HTMLTextAreaElement | null) => {
    const target = el ?? inputTextareaRef.current;
    if (!target) return;
    target.style.height = 'auto';
    target.style.height = `${Math.min(target.scrollHeight, 140)}px`;
  };

  const applyMergedMessages = (nextList: LiveChatMessage[], autoScroll = false) => {
    const signature = nextList.map((m) => `${m.id}:${m.createdAtMs}:${m.text}`).join('|');
    if (signature === lastSignatureRef.current) return;
    lastSignatureRef.current = signature;
    if (autoScroll) {
      userTriggeredScrollRef.current = true;
    }
    setMessages(nextList);
  };

  useEffect(() => {
    pendingIssueRef.current = pendingIssue;
  }, [pendingIssue]);

  useEffect(() => {
    if (userEmail && !emailFormAddress) {
      setEmailFormAddress(userEmail);
    }
  }, [userEmail, emailFormAddress]);

  useEffect(() => {
    resizeInputTextarea();
  }, [input]);

  useEffect(() => {
    if (!accountId) return;
    if (stage === 'routing') return;
    saveDailyState(accountId, {
      date: getTodayKey(),
      stage,
      pendingIssue: pendingIssue ?? undefined,
      ticketNumber: activeTicketNumber ?? undefined,
      lastEndedMessageId: lastHandledEndedIdRef.current ?? undefined,
    });
  }, [accountId, stage, pendingIssue, activeTicketNumber]);

  // Reload state when accountId changes
  useEffect(() => {
    clearPendingBotTimer();
    const cached = loadLocalLog(accountId);
    localMessagesRef.current = cached;
    fbMessagesRef.current = [];
    serverMessagesRef.current = [];
    firebaseActiveRef.current = false;
    hadFirestoreMessagesRef.current = false;
    hasInitialScrolledRef.current = false;
    const initial = mergeAndSortMessages(cached, [], []);
    lastCreatedAtMsRef.current = initial.reduce(
      (max, m) => Math.max(max, m.createdAtMs || 0),
      0
    );
    lastMessageIdRef.current = initial.length > 0 ? initial[initial.length - 1].id : null;
    lastSignatureRef.current = initial.map((m) => `${m.id}:${m.createdAtMs}:${m.text}`).join('|');
    setMessages(initial);
    const day = loadDailyState(accountId);
    lastHandledEndedIdRef.current = day.lastEndedMessageId ?? null;
    setStage(day.stage);
    setPendingIssue(day.pendingIssue ?? null);
    setActiveTicketNumber(day.ticketNumber ?? null);
  }, [accountId]);

  useEffect(() => {
    const container = chatScrollRef.current;
    if (!container) return;

    const latestId = messages.length > 0 ? messages[messages.length - 1].id : null;
    const latestChanged = Boolean(latestId && latestId !== lastMessageIdRef.current);
    const shouldScrollInitial = !hasInitialScrolledRef.current && messages.length > 0;
    const shouldScrollNew = userTriggeredScrollRef.current || latestChanged || stage === 'routing';

    lastMessageIdRef.current = latestId;
    userTriggeredScrollRef.current = false;

    if (shouldScrollInitial) {
      hasInitialScrolledRef.current = true;
      container.scrollTop = container.scrollHeight;
      return;
    }

    if (shouldScrollNew) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, stage]);

  useEffect(() => {
    return () => {
      clearPendingBotTimer();
      if (routingTimerRef.current !== null) {
        window.clearTimeout(routingTimerRef.current);
      }
    };
  }, []);

  const syncMergedMessages = (autoScroll = false) => {
    const merged = mergeAndSortMessages(
      localMessagesRef.current,
      fbMessagesRef.current,
      serverMessagesRef.current
    );
    lastCreatedAtMsRef.current = Math.max(
      lastCreatedAtMsRef.current,
      merged.reduce((max, m) => Math.max(max, m.createdAtMs || 0), 0)
    );
    applyMergedMessages(merged, autoScroll);
  };

  const commitLocalMessage = (msg: LiveChatMessage) => {
    localMessagesRef.current = [...localMessagesRef.current, msg];
    saveLocalLog(accountId, localMessagesRef.current);
    syncMergedMessages(true);
  };

  const promoteLocalMessageToRemote = (
    oldId: string,
    replacement: LiveChatMessage,
    target: 'fb' | 'server'
  ) => {
    localMessagesRef.current = localMessagesRef.current.filter((m) => m.id !== oldId);
    saveLocalLog(accountId, localMessagesRef.current);
    const ref = target === 'fb' ? fbMessagesRef : serverMessagesRef;
    const idx = ref.current.findIndex((m) => m.id === replacement.id);
    if (idx === -1) {
      ref.current = [...ref.current, replacement];
    } else {
      const copy = [...ref.current];
      copy[idx] = replacement;
      ref.current = copy;
    }
    syncMergedMessages(false);
  };

  const handleRemoteCleared = () => {
    clearPendingBotTimer();
    clearLocalChatStorage(accountId);
    localMessagesRef.current = [];
    fbMessagesRef.current = [];
    serverMessagesRef.current = [];
    hadFirestoreMessagesRef.current = false;
    lastHandledEndedIdRef.current = null;
    lastCreatedAtMsRef.current = Date.now();
    setPendingIssue(null);
    setActiveTicketNumber(null);
    setStage('idle');
    applyMergedMessages([makeWelcomeMessage()], false);
  };

  const syncStageFromRemoteAdminMessages = (remoteMsgs: LiveChatMessage[]) => {
    const today = getTodayKey();
    let latestAdmin: LiveChatMessage | null = null;
    for (const m of remoteMsgs) {
      if (m.from !== 'admin') continue;
      if (getTodayKey(m.createdAtMs) !== today) continue;
      if (!latestAdmin || m.createdAtMs >= latestAdmin.createdAtMs) {
        latestAdmin = m;
      }
    }
    if (!latestAdmin) return;
    if (isConversationEndedMessage(latestAdmin.text)) {
      if (lastHandledEndedIdRef.current !== latestAdmin.id) {
        lastHandledEndedIdRef.current = latestAdmin.id;
        clearPendingBotTimer();
        setPendingIssue(null);
        setActiveTicketNumber(null);
        setStage('idle');
        saveDailyState(accountId, {
          date: today,
          stage: 'idle',
          lastEndedMessageId: latestAdmin.id,
        });
      }
      return;
    }
    setStage((prev) => (prev === 'idle' ? 'connected' : prev));
  };

  const loadServerThread = async () => {
    if (!accountId) return;
    try {
      const res = await fetch(
        `/api/support/messages?accountId=${encodeURIComponent(accountId)}`
      );
      if (!res.ok) return;
      const json = (await res.json()) as {
        status: 'success' | 'error';
        data?: StoredServerMsg[];
      };
      if (json.status !== 'success' || !Array.isArray(json.data)) return;

      // Never wipe chat based on an empty ephemeral server response on Vercel cold starts
      if (json.data.length === 0) return;

      const mappedServerMsgs: LiveChatMessage[] = json.data.map((m) => {
        const ms = Date.parse(m.createdAt) || Date.now();
        return {
          id: m.id,
          from: m.from === 'admin' ? 'admin' : 'user',
          text: m.text,
          time: formatIsoTime(m.createdAt),
          createdAtIso: m.createdAt,
          createdAtMs: ms,
          isLocalOnly: false,
        };
      });

      // When Firestore is live, only merge WhatsApp-bridged admin replies (wa_*) so
      // customer replies from WhatsApp appear immediately as admin messages without duplicating Firestore records.
      const nextServerMsgs = firebaseActiveRef.current
        ? mappedServerMsgs.filter((m) => m.from === 'admin' && m.id.startsWith('wa_'))
        : mappedServerMsgs;

      if (firebaseActiveRef.current && nextServerMsgs.length === 0) return;

      const prevSig = serverMessagesRef.current
        .map((m) => `${m.id}:${m.createdAtMs}:${m.text}`)
        .join('|');
      const nextSig = nextServerMsgs
        .map((m) => `${m.id}:${m.createdAtMs}:${m.text}`)
        .join('|');
      if (prevSig === nextSig) return;

      serverMessagesRef.current = nextServerMsgs;
      syncStageFromRemoteAdminMessages(nextServerMsgs);
      syncMergedMessages(false);
    } catch {
      // Keep current chat state on transient network failure
    }
  };

  useEffect(() => {
    if (!accountId) return;
    const unsubscribe = subscribeSupportMessages(
      accountId,
      (fbMsgs) => {
        firebaseActiveRef.current = true;
        if (fbMsgs.length === 0) {
          // Only treat as admin-cleared if Firestore previously had messages in this session
          if (hadFirestoreMessagesRef.current) {
            handleRemoteCleared();
          }
          return;
        }
        hadFirestoreMessagesRef.current = true;
        const mapped: LiveChatMessage[] = fbMsgs.map((m) => ({
          id: m.id,
          from: m.from === 'admin' ? 'admin' : 'user',
          text: m.text,
          time: formatIsoTime(m.createdAt),
          createdAtIso: m.createdAt,
          createdAtMs: m.createdAtMs || Date.parse(m.createdAt) || Date.now(),
          isLocalOnly: false,
        }));
        fbMessagesRef.current = mapped;
        // Clear any server fallback copy that mirrors a Firestore message ID,
        // while keeping WhatsApp-bridged admin replies (wa_*) synced from the server.
        const fbIds = new Set(mapped.map((m) => m.id));
        const filteredLocal = localMessagesRef.current.filter((m) => !fbIds.has(m.id));
        if (filteredLocal.length !== localMessagesRef.current.length) {
          localMessagesRef.current = filteredLocal;
          saveLocalLog(accountId, filteredLocal);
        }
        const preservedWaMsgs = serverMessagesRef.current.filter(
          (m) => m.from === 'admin' && m.id.startsWith('wa_') && !fbIds.has(m.id)
        );
        serverMessagesRef.current = preservedWaMsgs;
        const combinedRemote =
          preservedWaMsgs.length > 0 ? [...mapped, ...preservedWaMsgs] : mapped;
        syncStageFromRemoteAdminMessages(combinedRemote);
        syncMergedMessages(false);
      },
      () => {
        firebaseActiveRef.current = false;
        void loadServerThread();
      }
    );

    // Fetch once on mount so any WhatsApp replies sent while away appear immediately
    void loadServerThread();

    // Poll every 5s while visible to pull incoming WhatsApp admin replies (and full fallback when Firestore is offline)
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void loadServerThread();
      }
    }, 5_000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  const postToAgent = async (
    trimmed: string,
    localRefMsg?: { id: string; createdAtMs: number } | null,
    silentOnError = false,
    notifyWhatsApp = false
  ): Promise<boolean> => {
    const isFreshSend = !localRefMsg;
    if (isFreshSend) {
      setSending(true);
    }
    const stableMs = localRefMsg?.createdAtMs ?? nextMonotonicMs();
    const stableId =
      localRefMsg?.id ?? `msg_${stableMs}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      const fbRes = await sendSupportMessageToFirebase({
        accountId,
        sender: 'user',
        text: trimmed,
        name: userName,
        email: userEmail,
        phone: userPhone,
        messageId: stableId,
        createdAtMs: stableMs,
      });

      const serverPromise = fetch('/api/support/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: stableId,
          accountId,
          name: userName,
          email: userEmail,
          phone: userPhone,
          text: trimmed,
          notifyWhatsApp,
        }),
      }).catch(() => null);

      if (fbRes.ok && fbRes.data) {
        void serverPromise;
        hadFirestoreMessagesRef.current = true;
        const saved = fbRes.data;
        const savedMsg: LiveChatMessage = {
          id: saved.id,
          from: 'user',
          text: saved.text,
          time: formatIsoTime(saved.createdAt),
          createdAtIso: saved.createdAt,
          createdAtMs: stableMs,
          isLocalOnly: false,
        };
        if (localRefMsg) {
          promoteLocalMessageToRemote(localRefMsg.id, savedMsg, 'fb');
        } else {
          if (!fbMessagesRef.current.some((m) => m.id === savedMsg.id)) {
            fbMessagesRef.current = [...fbMessagesRef.current, savedMsg];
          }
          syncMergedMessages(true);
        }
        return true;
      }

      const res = await serverPromise;
      if (res && res.ok) {
        const json = (await res.json()) as {
          status: 'success' | 'error';
          data?: StoredServerMsg;
        };
        if (json.status === 'success' && json.data) {
          const saved = json.data;
          const savedMsg: LiveChatMessage = {
            id: saved.id,
            from: 'user',
            text: saved.text,
            time: formatIsoTime(saved.createdAt),
            createdAtIso: saved.createdAt,
            createdAtMs: stableMs,
            isLocalOnly: false,
          };
          if (localRefMsg) {
            promoteLocalMessageToRemote(localRefMsg.id, savedMsg, 'server');
          } else {
            if (!serverMessagesRef.current.some((m) => m.id === savedMsg.id)) {
              serverMessagesRef.current = [...serverMessagesRef.current, savedMsg];
            }
            syncMergedMessages(true);
          }
          return true;
        }
      }

      if (!silentOnError && isFreshSend) {
        commitLocalMessage(
          makeOrderedLocalMsg(
            'local-sys-err',
            'agent',
            `We couldn't send that message right now. Please try again or reach our support email (${SUPPORT_EMAIL}).`,
            { showSupportEmail: true }
          )
        );
      }
      return false;
    } catch {
      if (!silentOnError && isFreshSend) {
        commitLocalMessage(
          makeOrderedLocalMsg(
            'local-sys-err',
            'agent',
            `Connection issue while sending your message. Please retry or reach our support email (${SUPPORT_EMAIL}).`,
            { showSupportEmail: true }
          )
        );
      }
      return false;
    } finally {
      if (isFreshSend) {
        setSending(false);
      }
    }
  };

  /**
   * Creates support ticket, retrieves relevant real order info when available,
   * notifies administrator via Firebase & server, and displays ticket number.
   */
  const createTicketAndRouteToAgent = async (
    problemDescription: string,
    transactionRef?: string
  ) => {
    if (stage === 'routing') return;
    if (routingTimerRef.current !== null) {
      window.clearTimeout(routingTimerRef.current);
      routingTimerRef.current = null;
    }

    const ticketNo = activeTicketNumber || generateTicketNumber();
    const cleanRef = (transactionRef || '').trim();
    const orderSummary = findRelevantOrderSummary(orders, transactions, cleanRef);
    const supportOnlineNow = isWithinSupportHours();

    setStage('routing');
    setActiveTicketNumber(ticketNo);
    commitLocalMessage(
      makeOrderedLocalMsg(
        'local-sys-routing',
        'agent',
        'Your chat is being routed to a support agent right now...'
      )
    );

    const ticketPayloadLines = [
      `[SUPPORT TICKET ${ticketNo}]${supportOnlineNow ? '' : ' (Queued)'}`,
      `Issue: ${problemDescription}`,
      cleanRef && cleanRef.toLowerCase() !== 'none' ? `Transaction Ref: ${cleanRef}` : null,
      orderSummary ? orderSummary : null,
    ].filter(Boolean);

    // Notify admin in Firebase & server (creates persistent ticket & inbox alert)
    const ticketMsgId = `tkt_${ticketNo}`;
    const ticketMsgMs = nextMonotonicMs();
    const notifyAdminPromise = Promise.all([
      sendSupportMessageToFirebase({
        accountId,
        sender: 'user',
        text: ticketPayloadLines.join('\n'),
        name: userName,
        email: userEmail,
        phone: userPhone,
        messageId: ticketMsgId,
        createdAtMs: ticketMsgMs,
      }).catch(() => null),
      fetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketNumber: ticketNo,
          accountId,
          name: userName,
          email: userEmail,
          phone: userPhone,
          problemSummary: problemDescription,
          transactionReference: cleanRef,
          orderSummary: orderSummary || '',
          queued: !supportOnlineNow,
        }),
      }).catch(() => null),
    ]);

    routingTimerRef.current = window.setTimeout(async () => {
      routingTimerRef.current = null;
      await notifyAdminPromise;
      setPendingIssue(null);
      setStage('connected');

      const orderLine = orderSummary ? `\n\n${orderSummary}` : '';
      const statusText = supportOnlineNow
        ? `Your chat has been routed to an agent (Ticket #${ticketNo}). Our administrator has been notified.${orderLine}\n\nYou can send additional messages below and an agent will respond right here as soon as possible.`
        : `Your support ticket #${ticketNo} has been created and our administrator has been notified. Because no agent is currently available outside support hours (Mon - Sun: 8AM - 9PM GMT), your request has been queued.${orderLine}\n\nYou can still send extra messages below and an agent will reply here as soon as available.`;

      commitLocalMessage(
        makeOrderedLocalMsg('local-sys-connected', 'agent', statusText, {
          ticketNumber: ticketNo,
        })
      );
    }, 1100);
  };

  /**
   * Direct "Speak with an agent" trigger (chip, sidebar button, or post-guide button).
   * Immediately shows routing status and then confirms it has been routed + ticket created
   * so they can chat and an agent will get back to them.
   */
  const requestLiveAgent = (userPromptText = 'Speak with an agent') => {
    if (stage === 'routing') return;
    if (stage === 'connected') {
      commitLocalMessage(
        makeOrderedLocalMsg(
          'local-sys-already-routed',
          'agent',
          activeTicketNumber
            ? `Your chat has already been routed to an agent (Ticket #${activeTicketNumber}). Please send your message below and I'll get back to you as soon as I can.`
            : "Your chat has been routed to an agent. Please send your message below and I'll get back to you as soon as I can."
        )
      );
      return;
    }

    clearPendingBotTimer();
    const userMsg = makeOrderedLocalMsg('msg', 'user', userPromptText);
    commitLocalMessage(userMsg);
    void postToAgent(userPromptText, userMsg, true);

    const summary =
      pendingIssueRef.current ||
      'Customer requested to speak directly with a support agent.';
    void createTicketAndRouteToAgent(summary);
  };

  const triggerLevel3Escalation = (issueText?: string) => {
    if (issueText) {
      setPendingIssue(issueText);
    }
    setStage('ask_escalation');
    commitLocalMessage(
      makeOrderedLocalMsg('local-sys-l3', 'agent', LEVEL3_ESCALATION_TEXT, {
        showEscalationChoice: true,
      })
    );
  };

  const handleEscalationChoice = (choice: 'agent' | 'email') => {
    if (stage === 'routing') return;
    if (choice === 'agent') {
      commitLocalMessage(
        makeOrderedLocalMsg('local-sys-pick-agent', 'user', 'Connect to a support agent')
      );
      setStage('collect_ticket_problem');
      commitLocalMessage(
        makeOrderedLocalMsg(
          'local-sys-ask-problem',
          'agent',
          'Sure! Please briefly describe the problem you are experiencing so I can open a support ticket for you.'
        )
      );
      return;
    }

    commitLocalMessage(
      makeOrderedLocalMsg('local-sys-pick-email', 'user', 'Send an email to support')
    );
    setEmailFormAddress(userEmail || '');
    setEmailFormDescription(pendingIssueRef.current || '');
    setEmailFormError('');
    setEmailFormSubmittedId(null);
    setStage('collect_email_form');
    commitLocalMessage(
      makeOrderedLocalMsg(
        'local-sys-email-form',
        'agent',
        'Please fill in the email support details below and tap Submit Email Request:',
        { showEmailForm: true }
      )
    );
  };

  const handleOrderStatusChoice = (statusChoice: OrderTroubleshootStatus) => {
    if (stage === 'routing') return;
    clearPendingBotTimer();
    const userMsg = makeOrderedLocalMsg('msg', 'user', statusChoice);
    commitLocalMessage(userMsg);
    void postToAgent(`Order status reported: ${statusChoice}`, userMsg, true);

    const { reply } = getOrderStatusTroubleshootReply(statusChoice);
    setStage('level2_followup');
    commitLocalMessage(
      makeOrderedLocalMsg('local-sys-l2-res', 'agent', reply, {
        showLevel2FollowupChoice: true,
      })
    );
  };

  const handleSolvedChoice = (solved: boolean) => {
    if (stage === 'routing') return;
    if (solved) {
      setStage('awaiting_issue');
      setPendingIssue(null);
      commitLocalMessage(makeOrderedLocalMsg('local-sys-solved', 'user', 'That helped, thanks!'));
      commitLocalMessage(
        makeOrderedLocalMsg(
          'local-sys-done',
          'agent',
          'You’re welcome! Is there anything else I can help you with today?'
        )
      );
    } else {
      requestLiveAgent('Speak with an agent');
    }
  };

  const handleLevel2FollowupChoice = (resolved: boolean) => {
    if (stage === 'routing') return;
    if (resolved) {
      setStage('awaiting_issue');
      setPendingIssue(null);
      commitLocalMessage(makeOrderedLocalMsg('local-sys-l2-ok', 'user', 'That solved it, thanks'));
      commitLocalMessage(
        makeOrderedLocalMsg(
          'local-sys-l2-done',
          'agent',
          'Glad your issue is resolved! Is there anything else I can assist you with?'
        )
      );
    } else {
      commitLocalMessage(makeOrderedLocalMsg('local-sys-l2-no', 'user', 'Still unresolved'));
      triggerLevel3Escalation();
    }
  };

  const handleSkipTransactionRef = () => {
    if (stage !== 'collect_ticket_ref') return;
    commitLocalMessage(makeOrderedLocalMsg('local-sys-skipref', 'user', 'Not applicable / Skip'));
    const issueDesc =
      pendingIssueRef.current || 'Customer requested support ticket assistance.';
    void createTicketAndRouteToAgent(issueDesc, '');
  };

  const handleSubmitEmailRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emailFormSubmitting) return;
    const cleanEmail = emailFormAddress.trim();
    const cleanNature = emailFormNature.trim();
    const cleanRef = emailFormRef.trim();
    const cleanDesc = emailFormDescription.trim();

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEmailFormError('Please enter a valid registered email address.');
      return;
    }
    if (!cleanNature) {
      setEmailFormError('Please select the nature of the problem.');
      return;
    }
    if (!cleanDesc || cleanDesc.length < 5) {
      setEmailFormError('Please enter a short description of what happened.');
      return;
    }

    setEmailFormError('');
    setEmailFormSubmitting(true);
    try {
      const serverRes = await fetch('/api/support/email-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId,
          name: userName,
          phone: userPhone,
          email: cleanEmail,
          nature: cleanNature,
          transactionReference: cleanRef,
          description: cleanDesc,
        }),
      }).catch(() => null);

      const serverJson = serverRes
        ? ((await serverRes.json().catch(() => null)) as {
            status?: string;
            message?: string;
            data?: { requestId?: string };
          } | null)
        : null;

      const fbLines = [
        `[EMAIL SUPPORT REQUEST]`,
        `Registered Email: ${cleanEmail}`,
        `Nature: ${cleanNature}`,
        cleanRef ? `Transaction Ref: ${cleanRef}` : null,
        `Details: ${cleanDesc}`,
      ].filter(Boolean);

      const fbRes = await sendSupportMessageToFirebase({
        accountId,
        sender: 'user',
        text: fbLines.join('\n'),
        name: userName,
        email: cleanEmail,
        phone: userPhone,
      }).catch(() => ({ ok: false as const }));

      const serverOk = Boolean(serverRes?.ok && serverJson?.status === 'success');
      if (!serverOk && !fbRes.ok) {
        setEmailFormError(
          serverJson?.message ||
            `Could not submit your email request right now. Please try again or email ${SUPPORT_EMAIL} directly.`
        );
        return;
      }

      const confirmedId =
        serverJson?.data?.requestId ||
        `GM-EML-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      setEmailFormSubmittedId(confirmedId);
      setStage('awaiting_issue');
      setPendingIssue(null);
      setEmailFormDescription('');
      setEmailFormRef('');
      commitLocalMessage(
        makeOrderedLocalMsg(
          'local-sys-eml-ok',
          'agent',
          `Your email support request (${confirmedId}) has been submitted successfully for ${cleanEmail}.\n\nOur support team will review your ${cleanNature.toLowerCase()} details and get back to you. Is there anything else I can assist you with?`
        )
      );
    } finally {
      setEmailFormSubmitting(false);
    }
  };

  const sendMessage = (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending || stage === 'routing') return;
    setInput('');

    const day = loadDailyState(accountId);
    const effectiveStage: RoutingStage =
      day.date === getTodayKey() ? stage : 'idle';
    if (effectiveStage !== stage) {
      setStage(effectiveStage);
    }

    // Connected to human agent: forward every message directly to Firebase, Admin Panel & WhatsApp
    if (effectiveStage === 'connected') {
      void postToAgent(trimmed, null, false, true);
      return;
    }

    // Level 3 step 1: customer describes problem for support ticket
    if (effectiveStage === 'collect_ticket_problem') {
      clearPendingBotTimer();
      const userMsg = makeOrderedLocalMsg('msg', 'user', trimmed);
      commitLocalMessage(userMsg);
      void postToAgent(`Ticket issue description: ${trimmed}`, userMsg, true);
      setPendingIssue(trimmed);
      setStage('collect_ticket_ref');
      commitLocalMessage(
        makeOrderedLocalMsg(
          'local-sys-ask-ref',
          'agent',
          'Thank you. Please enter your transaction reference if applicable, or tap "Not Applicable / Skip" below to create your support ticket.',
          { showSkipRefChoice: true }
        )
      );
      return;
    }

    // Level 3 step 2: customer enters transaction reference -> retrieve real order info & create ticket
    if (effectiveStage === 'collect_ticket_ref') {
      const userMsg = makeOrderedLocalMsg('local-sys-ref', 'user', trimmed);
      commitLocalMessage(userMsg);
      const cleanRef = /^(none|skip|n\/a|no|not applicable)$/i.test(trimmed)
        ? ''
        : trimmed;
      const issueDesc =
        pendingIssueRef.current || 'Customer requested support ticket assistance.';
      void createTicketAndRouteToAgent(issueDesc, cleanRef);
      return;
    }

    // Level 2 order status follow-up when user types Pending / Processing / Failed / Delivered
    if (effectiveStage === 'level2_order_status') {
      const lower = trimmed.toLowerCase();
      if (lower.includes('pending')) {
        handleOrderStatusChoice('Pending');
        return;
      }
      if (lower.includes('process')) {
        handleOrderStatusChoice('Processing');
        return;
      }
      if (lower.includes('fail')) {
        handleOrderStatusChoice('Failed');
        return;
      }
      if (lower.includes('deliver')) {
        handleOrderStatusChoice('Delivered');
        return;
      }
    }

    // Level 3 escalation reply via text
    if (effectiveStage === 'ask_escalation') {
      const lower = trimmed.toLowerCase();
      if (lower.includes('email')) {
        handleEscalationChoice('email');
        return;
      }
      if (
        lower.includes('agent') ||
        lower.includes('connect') ||
        lower.includes('chat') ||
        lower.includes('support')
      ) {
        handleEscalationChoice('agent');
        return;
      }
    }

    // Direct "Speak with an agent" request
    const classification = classifyCustomerMessage(trimmed, walletBalance);
    if (classification.kind === 'direct_agent') {
      requestLiveAgent(trimmed);
      return;
    }

    // Persist customer message immediately with its exact ID and monotonic timestamp
    clearPendingBotTimer();
    const userMsg = makeOrderedLocalMsg('msg', 'user', trimmed);
    commitLocalMessage(userMsg);
    void postToAgent(trimmed, userMsg, true);

    botReplyTimerRef.current = window.setTimeout(() => {
      botReplyTimerRef.current = null;
      if (classification.kind === 'security_warning') {
        commitLocalMessage(
          makeOrderedLocalMsg('local-sys-sec', 'agent', classification.reply)
        );
        return;
      }

      if (classification.kind === 'greeting') {
        setStage('awaiting_issue');
        commitLocalMessage(
          makeOrderedLocalMsg('local-sys-greet', 'agent', classification.reply)
        );
        return;
      }

      if (classification.kind === 'thanks') {
        setStage('awaiting_issue');
        commitLocalMessage(
          makeOrderedLocalMsg('local-sys-thanks', 'agent', classification.reply)
        );
        return;
      }

      if (classification.kind === 'faq') {
        setStage('awaiting_issue');
        commitLocalMessage(
          makeOrderedLocalMsg('local-sys-faq', 'agent', classification.reply, {
            showSolvedChoice: true,
          })
        );
        return;
      }

      if (classification.kind === 'troubleshoot') {
        setPendingIssue(trimmed);
        if (classification.flow === 'order_status') {
          setStage('level2_order_status');
          commitLocalMessage(
            makeOrderedLocalMsg('local-sys-l2-status', 'agent', classification.reply, {
              showOrderStatusChoice: true,
            })
          );
          return;
        }
        if (classification.flow === 'wrong_number') {
          setStage('level2_followup');
          commitLocalMessage(
            makeOrderedLocalMsg('local-sys-l2-wrong', 'agent', classification.reply, {
              showLevel2FollowupChoice: true,
            })
          );
          return;
        }
        setStage('level2_followup');
        commitLocalMessage(
          makeOrderedLocalMsg('local-sys-l2-gen', 'agent', classification.reply, {
            showLevel2FollowupChoice: true,
          })
        );
        return;
      }

      // Level 3 escalation when unresolved automatically
      triggerLevel3Escalation(trimmed);
    }, 280);
  };

  return (
    <div className="max-w-[960px] mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#141d2e] hover:bg-white/[0.08] border border-white/[0.08] text-[13.5px] font-semibold text-slate-200 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Main Live Chat Thread */}
        <section className="lg:col-span-2 rounded-[22px] bg-[#141d2e] border border-white/[0.08] overflow-hidden shadow-xl shadow-black/25 flex flex-col min-h-[480px] sm:min-h-[540px]">
          <div className="dm-keep-dark bg-[#4f1bd8] px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-white shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-[18px] sm:text-[20px] font-extrabold text-white leading-tight truncate">
                  GigaMart Virtual Assistant
                </h1>
                <p className="text-xs text-white/85 mt-0.5">
                  {stage === 'connected'
                    ? activeTicketNumber
                      ? `Ticket #${activeTicketNumber} — routed to an agent`
                      : 'Routed to an agent — send your message below'
                    : stage === 'routing'
                    ? 'Routing your chat to an agent...'
                    : 'Automated help & live agent escalation 24/7'}
                </p>
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-5 py-2.5 bg-[#0e1729] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-400">Customer care email:</span>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-bold text-[#ffc107] hover:underline break-all"
            >
              {SUPPORT_EMAIL}
            </a>
          </div>

          <div
            ref={chatScrollRef}
            className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 max-h-[410px] sm:max-h-[450px]"
          >
            {(() => {
              let lastAssistantIdx = -1;
              for (let i = messages.length - 1; i >= 0; i -= 1) {
                if (messages[i].from === 'agent') {
                  lastAssistantIdx = i;
                  break;
                }
              }
              return messages.map((m, idx) => {
                const prev = idx > 0 ? messages[idx - 1] : null;
                const showDate =
                  !prev || getTodayKey(prev.createdAtMs) !== getTodayKey(m.createdAtMs);
                const isLast = idx === lastAssistantIdx;
                return (
                <div key={m.id} className="space-y-3">
                  {showDate && (
                    <div className="flex justify-center pt-1">
                      <span className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.08] text-[10.5px] font-semibold text-slate-400">
                        {formatDateDivider(m.createdAtMs)}
                      </span>
                    </div>
                  )}
                  {isConversationEndedMessage(m.text) ? (
                    <div className="flex justify-center py-2">
                      <div className="max-w-[92%] sm:max-w-[82%] px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-center">
                        <p className="text-xs font-extrabold text-amber-300">
                          Conversation Ended
                        </p>
                        <p className="text-[11.5px] text-slate-300 mt-1 leading-relaxed">
                          This chat with the GigaMart Agent has ended. You are now back with the
                          GigaMart Virtual Assistant — ask any basic question anytime, or tap{' '}
                          <span className="font-bold text-white">Speak with an agent</span> if you
                          need human support again.
                        </p>
                        <p className="text-[10px] text-slate-400 mt-1.5">{m.time}</p>
                      </div>
                    </div>
                  ) : (
                  <div
                    className={`flex flex-col ${
                      m.from === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[90%] sm:max-w-[82%] px-4 py-3 rounded-2xl text-[13px] sm:text-sm leading-relaxed ${
                        m.from === 'user'
                          ? 'bg-[#ffc107] text-[#0c1424] font-semibold'
                          : m.from === 'admin'
                          ? 'bg-[#4f1bd8]/25 text-white border border-[#a78bfa]/40'
                          : 'bg-[#0c1526] text-slate-200 border border-white/[0.08]'
                      }`}
                    >
                      {m.ticketNumber && (
                        <div className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#00c853]/15 border border-[#00c853]/35 text-[#00e676] text-[11px] font-extrabold">
                          <Ticket className="w-3.5 h-3.5" />
                          <span>Ticket #{m.ticketNumber}</span>
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">{m.text}</p>

                      {m.showSupportEmail && (
                        <a
                          href={`mailto:${SUPPORT_EMAIL}`}
                          className="mt-2 inline-flex items-center gap-1.5 font-bold text-[#ffc107] hover:underline break-all"
                        >
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          {SUPPORT_EMAIL}
                        </a>
                      )}

                      {m.showSolvedChoice && stage === 'awaiting_issue' && isLast && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleSolvedChoice(true)}
                            className="px-3.5 py-2 rounded-xl bg-[#00c853]/20 hover:bg-[#00c853]/30 border border-[#00c853]/40 text-[#00e676] text-xs font-bold cursor-pointer"
                          >
                            That helped, thanks
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSolvedChoice(false)}
                            className="dm-keep-dark px-3.5 py-2 rounded-xl bg-[#4f1bd8] hover:bg-[#4314be] text-white text-xs font-extrabold cursor-pointer shadow-sm"
                          >
                            Speak with an agent
                          </button>
                        </div>
                      )}

                      {m.showOrderStatusChoice &&
                        stage === 'level2_order_status' &&
                        isLast && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {(
                              ['Pending', 'Processing', 'Failed', 'Delivered'] as const
                            ).map((statusOption) => (
                              <button
                                key={statusOption}
                                type="button"
                                onClick={() => handleOrderStatusChoice(statusOption)}
                                className="dm-chat-chip px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
                              >
                                {statusOption}
                              </button>
                            ))}
                          </div>
                        )}

                      {m.showLevel2FollowupChoice &&
                        stage === 'level2_followup' &&
                        isLast && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handleLevel2FollowupChoice(true)}
                              className="px-3.5 py-2 rounded-xl bg-[#00c853]/20 hover:bg-[#00c853]/30 border border-[#00c853]/40 text-[#00e676] text-xs font-bold cursor-pointer"
                            >
                              That solved it, thanks
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLevel2FollowupChoice(false)}
                              className="dm-keep-dark px-3.5 py-2 rounded-xl bg-[#4f1bd8] hover:bg-[#4314be] text-white text-xs font-extrabold cursor-pointer shadow-sm"
                            >
                              Still unresolved — escalate
                            </button>
                          </div>
                        )}

                      {m.showEscalationChoice && stage === 'ask_escalation' && isLast && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleEscalationChoice('agent')}
                            className="dm-keep-dark px-3.5 py-2 rounded-xl bg-[#4f1bd8] hover:bg-[#4314be] text-white text-xs font-extrabold cursor-pointer shadow-sm"
                          >
                            Connect to a support agent
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEscalationChoice('email')}
                            className="px-3.5 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold hover:brightness-105 cursor-pointer"
                          >
                            Send an email to support
                          </button>
                        </div>
                      )}

                      {m.showSkipRefChoice && stage === 'collect_ticket_ref' && isLast && (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={handleSkipTransactionRef}
                            className="dm-chat-chip px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                          >
                            Not Applicable / Skip
                          </button>
                        </div>
                      )}

                      {m.showEmailForm &&
                        stage === 'collect_email_form' &&
                        isLast &&
                        !emailFormSubmittedId && (
                          <form
                            onSubmit={handleSubmitEmailRequest}
                            className="mt-3 space-y-2.5 pt-3 border-t border-white/[0.1]"
                          >
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                Registered Email Address *
                              </label>
                              <input
                                type="email"
                                required
                                value={emailFormAddress}
                                onChange={(e) => setEmailFormAddress(e.target.value)}
                                placeholder="you@example.com"
                                className="w-full px-3 py-2 rounded-lg bg-[#09111f] border border-white/15 text-xs text-white focus:border-[#4f1bd8] focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                Nature of the Problem *
                              </label>
                              <select
                                value={emailFormNature}
                                onChange={(e) => setEmailFormNature(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg bg-[#09111f] border border-white/15 text-xs text-white focus:border-[#4f1bd8] focus:outline-none"
                              >
                                {PROBLEM_NATURES.map((natureOption) => (
                                  <option key={natureOption} value={natureOption}>
                                    {natureOption}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                Transaction Reference (if applicable)
                              </label>
                              <input
                                type="text"
                                value={emailFormRef}
                                onChange={(e) => setEmailFormRef(e.target.value)}
                                placeholder="e.g. PSK-123456 or ORD-..."
                                className="w-full px-3 py-2 rounded-lg bg-[#09111f] border border-white/15 text-xs text-white focus:border-[#4f1bd8] focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                Short Description of What Happened *
                              </label>
                              <textarea
                                rows={3}
                                required
                                value={emailFormDescription}
                                onChange={(e) => setEmailFormDescription(e.target.value)}
                                placeholder="Briefly describe what happened..."
                                className="w-full px-3 py-2 rounded-lg bg-[#09111f] border border-white/15 text-xs text-white focus:border-[#4f1bd8] focus:outline-none"
                              />
                            </div>
                            {emailFormError && (
                              <p className="text-[11px] font-semibold text-rose-400">
                                {emailFormError}
                              </p>
                            )}
                            <button
                              type="submit"
                              disabled={emailFormSubmitting}
                              className="w-full px-3.5 py-2 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold hover:brightness-105 disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              {emailFormSubmitting && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              <span>
                                {emailFormSubmitting
                                  ? 'Submitting Request...'
                                  : 'Submit Email Support Request'}
                              </span>
                            </button>
                          </form>
                        )}
                    </div>
                    <span className="text-[10.5px] text-slate-500 mt-1 px-1">
                      {m.from === 'user'
                        ? 'You'
                        : m.from === 'admin'
                        ? 'GigaMart Agent'
                        : 'GigaMart Virtual Assistant'}{' '}
                      · {m.time}
                    </span>
                  </div>
                  )}
                </div>
                );
              });
            })()}

            {stage === 'routing' && (
              <div className="flex items-center gap-2 text-xs text-purple-200 px-3.5 py-2.5 rounded-xl bg-[#4f1bd8]/15 border border-[#4f1bd8]/35 w-fit">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Creating support ticket &amp; routing to an agent...</span>
              </div>
            )}
          </div>

          <div className="px-4 sm:px-5 pt-2.5 pb-3 border-t border-white/[0.08] bg-[#0e1729]">
            {stage !== 'connected' && stage !== 'routing' && (
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {[
                  'How do I deposit?',
                  'How to buy data?',
                  'My data hasn’t arrived',
                  'Verify phone number',
                  'Speak with an agent',
                ].map((q) => {
                  const isAgentChip = q === 'Speak with an agent';
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        if (isAgentChip) {
                          requestLiveAgent('Speak with an agent');
                        } else {
                          sendMessage(q);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        isAgentChip ? 'dm-chat-chip-agent' : 'dm-chat-chip'
                      }`}
                    >
                      {q}
                    </button>
                  );
                })}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              className="flex items-end gap-2"
            >
              <textarea
                ref={inputTextareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  resizeInputTextarea(e.target);
                }}
                onKeyDown={(e) => {
                  const isTouchDevice =
                    typeof window !== 'undefined' &&
                    typeof window.matchMedia === 'function' &&
                    window.matchMedia('(pointer: coarse)').matches;
                  if (e.key === 'Enter' && !e.shiftKey && !isTouchDevice) {
                    e.preventDefault();
                    sendMessage(input);
                  }
                }}
                disabled={stage === 'routing' || sending}
                placeholder={
                  stage === 'connected'
                    ? 'Send a message to the agent...'
                    : stage === 'collect_ticket_problem'
                    ? 'Briefly describe your problem...'
                    : stage === 'collect_ticket_ref'
                    ? 'Enter transaction reference (or type Skip)...'
                    : stage === 'level2_order_status'
                    ? 'Reply Pending, Processing, Failed, or Delivered...'
                    : 'Ask the GigaMart Virtual Assistant...'
                }
                className="flex-1 min-h-[44px] max-h-[140px] px-4 py-2.5 rounded-xl bg-[#09111f] border border-white/10 text-sm leading-snug text-white placeholder:text-slate-500 focus:border-[#4f1bd8] focus:outline-none disabled:opacity-60 resize-none overflow-y-auto break-words"
              />
              <button
                type="submit"
                disabled={stage === 'routing' || sending}
                className="w-11 h-11 rounded-xl bg-[#4f1bd8] hover:bg-[#4314be] text-white flex items-center justify-center shrink-0 transition-colors disabled:opacity-60 cursor-pointer"
                aria-label="Send message"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </form>
          </div>
        </section>

        {/* Direct Support Options Card */}
        <aside className="rounded-[22px] bg-[#141d2e] border border-white/[0.08] p-5 space-y-4 shadow-xl shadow-black/25">
          <div>
            <h2 className="text-base font-extrabold text-white">Speak to an Agent</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Our Virtual Assistant answers FAQs &amp; troubleshoots 24/7. Need personal review? Route your chat to an agent or send a support email below.
            </p>
          </div>

          <button
            type="button"
            disabled={stage === 'routing'}
            onClick={() => requestLiveAgent('Speak with an agent')}
            className="dm-keep-dark w-full px-4 py-3 rounded-xl bg-[#4f1bd8] hover:bg-[#4314be] disabled:opacity-60 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
          >
            {stage === 'routing' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <MessageSquare className="w-4 h-4" />
            )}
            <span>
              {stage === 'routing'
                ? 'Routing to an Agent...'
                : stage === 'connected'
                ? activeTicketNumber
                  ? `Ticket #${activeTicketNumber} Active`
                  : 'Chat Routed to Agent'
                : 'Speak with an Agent'}
            </span>
          </button>

          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="w-full px-4 py-3 rounded-xl bg-[#0c1526] hover:bg-white/[0.06] border border-white/[0.1] flex items-center gap-3 transition-colors"
          >
            <span className="w-9 h-9 rounded-lg bg-[#ffc107]/15 text-[#ffc107] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400 font-medium">Customer Care Email</p>
              <p className="text-xs font-bold text-[#ffc107] break-all">
                {SUPPORT_EMAIL}
              </p>
            </div>
          </a>

          <button
            type="button"
            onClick={onOpenWhatsApp}
            className="w-full px-4 py-3 rounded-xl bg-[#00c853]/15 hover:bg-[#00c853]/25 border border-[#00c853]/35 text-[#00e676] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <WhatsAppGlyph className="w-4 h-4 fill-[#00e676]" />
            <span>Open WhatsApp Support</span>
          </button>

          <button
            type="button"
            onClick={onOpenInfoPages}
            className="w-full px-4 py-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-[#ffc107]" />
            <span>Info &amp; Policies</span>
          </button>

          <div className="pt-3 border-t border-white/[0.08] flex items-center gap-2 text-xs text-slate-400">
            <Clock className="w-4 h-4 text-[#ffc107] shrink-0" />
            <span>Human Agents: Mon - Sun, 8AM - 9PM GMT</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
