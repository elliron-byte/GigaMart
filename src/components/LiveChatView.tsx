import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Loader2,
  Mail,
  MessageSquare,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { WhatsAppGlyph } from './BrandLogos';
import {
  sendSupportMessageToFirebase,
  subscribeSupportMessages,
} from '../lib/firebaseSync';

const SUPPORT_EMAIL = 'ellironforson@icloud.com';

interface LiveChatMessage {
  id: string;
  from: 'agent' | 'user' | 'admin';
  text: string;
  time: string;
  createdAtIso: string;
  createdAtMs: number;
  isLocalOnly?: boolean;
  showSupportEmail?: boolean;
  showEmailChoice?: boolean;
  showSolvedChoice?: boolean;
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
  onBack: () => void;
  onOpenWhatsApp: () => void;
  onOpenInfoPages: () => void;
}

type RoutingStage = 'idle' | 'awaiting_issue' | 'ask_email' | 'routing' | 'connected';

interface DailySessionState {
  date: string;
  stage: RoutingStage;
  pendingIssue?: string;
}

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
      // New day: keep permanent message history intact, restart guided triage
      return { date: today, stage: 'idle' };
    }
    const validStage: RoutingStage =
      parsed.stage === 'awaiting_issue' ||
      parsed.stage === 'ask_email' ||
      parsed.stage === 'connected'
        ? parsed.stage
        : 'idle';
    return {
      date: today,
      stage: validStage,
      pendingIssue: typeof parsed.pendingIssue === 'string' ? parsed.pendingIssue : undefined,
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
    text: 'Hello! Welcome to GigaMart Support. Send a message anytime and we will help you right away.',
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
  extras?: Partial<Pick<LiveChatMessage, 'showSupportEmail' | 'showEmailChoice' | 'showSolvedChoice'>>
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

type TriageResult =
  | { kind: 'greeting'; reply: string }
  | { kind: 'thanks'; reply: string }
  | { kind: 'guide'; reply: string }
  | { kind: 'complex'; reply: string };

function classifyUserMessage(raw: string): TriageResult {
  const text = raw.trim();
  const lower = text.toLowerCase();

  // 1. Check explicit complex issues / wrong delivery / payment issues / agent requests FIRST
  const gbValues = Array.from(lower.matchAll(/(\d+(?:\.\d+)?)\s*gb\b/g)).map((m) => m[1]);
  const hasGbMismatch = gbValues.length >= 2 && gbValues[0] !== gbValues[1];

  const complexPatterns = [
    /\b(not received|didn'?t receive|did not receive|haven'?t received|never received|no data|received less|less data|wrong gb|wrong bundle|wrong package|wrong amount|wrong number|incomplete|partial|short|missing|stuck|still pending|pending too long|delay|delayed|waiting too long|failed|error|crash|bug|glitch)\b/,
    /\b(refund|reverse|reversal|deducted|debited|charged twice|double charge|double payment|not credited|not reflected|didn'?t reflect|did not reflect|payment issue|deposit failed|money gone|lost money|scam|dispute|complain|complaint|urgent)\b/,
    /\b(agent|human|real person|representative|customer care|speak to|talk to|chat with|admin|manager|escalate|supervisor|call me)\b/,
    /\bi\s+(bought|paid|sent|ordered|deposited|transferred)\b.*\b(but|however|yet|still|and didn'?t|and did not|wrong|less|nothing|never|not|didn'?t|no)\b/,
  ];

  if (hasGbMismatch || complexPatterns.some((re) => re.test(lower))) {
    return {
      kind: 'complex',
      reply: `That sounds like an issue our team should review personally. Would you like to contact admin through email (${SUPPORT_EMAIL}) first, or should I route your chat to an agent here?`,
    };
  }

  // 2. Simple greetings (start/restart daily guided flow)
  const greetingOnly = /^(hi+|hello+|hey+|helo+|hullo+|hola|yo+|sup|good\s+(morning|afternoon|evening|day)|start|menu|help(\s+me)?|excuse\s+me|please|boss|sir|madam)[!.?\s]*$/i;
  if (greetingOnly.test(lower)) {
    return {
      kind: 'greeting',
      reply:
        'Hello! How can we help you today? Tell us what you need (for example, how to deposit, how to buy data, prices, tracking an order, or an issue with a bundle).',
    };
  }

  // 3. Thanks / solved
  if (/^(thanks?|thank\s+you|thx|ok(ay)?|got\s+it|alright|cool|great|awesome|solved|sorted|all\s+good|bye|goodbye)[!.?\s]*$/i.test(lower)) {
    return {
      kind: 'thanks',
      reply: "You're welcome! Let us know anytime if you need help with anything else.",
    };
  }

  // 4. Simple self-service step-by-step guides
  if (
    lower.includes('deposit') ||
    lower.includes('top up') ||
    lower.includes('topup') ||
    lower.includes('add money') ||
    lower.includes('fund') ||
    lower.includes('load wallet') ||
    lower.includes('momo') ||
    lower.includes('paystack') ||
    lower.includes('wallet')
  ) {
    return {
      kind: 'guide',
      reply:
        'Here is how to deposit money into your GigaMart wallet:\n1. Go to your Dashboard and tap the green Deposit Now button.\n2. Choose Mobile Money (MoMo) or Card via Paystack.\n3. Enter the amount in GHS plus your phone/email details.\n4. Confirm the payment prompt on your phone — your wallet balance updates right after.\n\nDid that solve it, or would you like to speak with an agent?',
    };
  }

  if (
    lower.includes('how to buy') ||
    lower.includes('how do i buy') ||
    lower.includes('buy data') ||
    lower.includes('purchase') ||
    lower.includes('order bundle') ||
    lower.includes('how to order')
  ) {
    return {
      kind: 'guide',
      reply:
        'Here is how to buy a data bundle:\n1. From your Dashboard (or the menu), tap MTN, ATigo, or Telecel.\n2. Pick the data bundle size you want.\n3. Enter the recipient phone number carefully.\n4. Pay using your Wallet Balance or Paystack, then check Orders to track delivery.\n\nDid that solve it, or would you like to speak with an agent?',
    };
  }

  if (
    lower.includes('price') ||
    lower.includes('rate') ||
    lower.includes('how much') ||
    lower.includes('cost') ||
    lower.includes('packages') ||
    lower.includes('bundles')
  ) {
    return {
      kind: 'guide',
      reply:
        'To check current live prices:\n1. Open your Dashboard or tap the top-right menu.\n2. Choose MTN, ATigo, or Telecel.\n3. Every available bundle and its latest price will be shown immediately.\n\nDid that solve it, or would you like to speak with an agent?',
    };
  }

  if (
    lower.includes('track') ||
    lower.includes('status') ||
    lower.includes('history') ||
    lower.includes('where is my') ||
    lower.includes('my order') ||
    lower.includes('delivery time') ||
    lower.includes('how long')
  ) {
    return {
      kind: 'guide',
      reply:
        'To check the status of an order:\n1. Tap the top-right menu button and open Orders.\n2. Find your order to see its live status (Pending, Processing, Delivered, etc.).\n3. Normal delivery takes 2–15 minutes depending on network traffic.\n\nIf an order is taking longer or looks wrong, let us know and we can route you to an agent.',
    };
  }

  if (lower.includes('bulk')) {
    return {
      kind: 'guide',
      reply:
        'Open the Bulk Orders tab from the menu or dashboard to view current bulk ordering availability.\n\nDid that solve it, or would you like to speak with an agent?',
    };
  }

  if (
    lower.includes('password') ||
    lower.includes('sign in') ||
    lower.includes('login') ||
    lower.includes('profile') ||
    lower.includes('theme') ||
    lower.includes('dark mode') ||
    lower.includes('light mode') ||
    lower.includes('notification')
  ) {
    return {
      kind: 'guide',
      reply:
        'Account & settings tips:\n• Profile / Sign Out: tap the top-right menu button.\n• Dark / Light Mode: tap the sun/moon icon in the top header.\n• Notifications: tap the bell icon in the top header.\n• Forgot Password: use "Forgot password?" on the sign-in screen.\n\nDid that solve it, or would you like to speak with an agent?',
    };
  }

  // 5. Anything else complex or unclear → offer email or route to an agent
  return {
    kind: 'complex',
    reply: `That sounds like something our support team should help you with directly. Would you like to contact admin through email (${SUPPORT_EMAIL}) first, or should I route your chat to an agent here?`,
  };
}

function mergeAndSortMessages(
  localMsgs: LiveChatMessage[],
  remoteMsgs: LiveChatMessage[]
): LiveChatMessage[] {
  const map = new Map<string, LiveChatMessage>();
  for (const m of localMsgs) {
    if (m.id === 'welcome') continue;
    map.set(m.id, m);
  }
  for (const m of remoteMsgs) {
    map.set(m.id, m);
  }
  const combined = Array.from(map.values()).sort(
    (a, b) => a.createdAtMs - b.createdAtMs
  );
  if (combined.length === 0) {
    return [makeWelcomeMessage()];
  }
  return combined;
}

export function LiveChatView({
  accountId,
  userName,
  userEmail,
  userPhone,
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
  const [sending, setSending] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const routingTimerRef = useRef<number | null>(null);
  const remoteMessagesRef = useRef<LiveChatMessage[]>([]);
  const localMessagesRef = useRef<LiveChatMessage[]>(loadLocalLog(accountId));
  const hadRemoteMessagesRef = useRef(false);
  const pendingIssueRef = useRef<string | null>(pendingIssue);
  const pendingIssueLocalIdRef = useRef<string | null>(null);

  useEffect(() => {
    pendingIssueRef.current = pendingIssue;
  }, [pendingIssue]);

  useEffect(() => {
    if (!accountId) return;
    if (stage === 'routing') return;
    saveDailyState(accountId, {
      date: getTodayKey(),
      stage,
      pendingIssue: pendingIssue ?? undefined,
    });
  }, [accountId, stage, pendingIssue]);

  // Reload state when accountId changes
  useEffect(() => {
    const cached = loadLocalLog(accountId);
    localMessagesRef.current = cached;
    remoteMessagesRef.current = [];
    hadRemoteMessagesRef.current = false;
    setMessages(mergeAndSortMessages(cached, []));
    const day = loadDailyState(accountId);
    setStage(day.stage);
    setPendingIssue(day.pendingIssue ?? null);
  }, [accountId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, stage]);

  useEffect(() => {
    return () => {
      if (routingTimerRef.current !== null) {
        window.clearTimeout(routingTimerRef.current);
      }
    };
  }, []);

  const commitLocalMessage = (msg: LiveChatMessage) => {
    localMessagesRef.current = [...localMessagesRef.current, msg];
    saveLocalLog(accountId, localMessagesRef.current);
    setMessages(mergeAndSortMessages(localMessagesRef.current, remoteMessagesRef.current));
  };

  const replaceLocalMessageById = (oldId: string, replacement: LiveChatMessage) => {
    localMessagesRef.current = localMessagesRef.current.filter((m) => m.id !== oldId);
    saveLocalLog(accountId, localMessagesRef.current);
    const alreadyRemote = remoteMessagesRef.current.some((m) => m.id === replacement.id);
    if (!alreadyRemote) {
      remoteMessagesRef.current = [...remoteMessagesRef.current, replacement];
    }
    setMessages(mergeAndSortMessages(localMessagesRef.current, remoteMessagesRef.current));
  };

  const handleRemoteCleared = () => {
    clearLocalChatStorage(accountId);
    localMessagesRef.current = [];
    remoteMessagesRef.current = [];
    hadRemoteMessagesRef.current = false;
    setPendingIssue(null);
    pendingIssueLocalIdRef.current = null;
    setStage('idle');
    setMessages([makeWelcomeMessage()]);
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

      if (json.data.length === 0) {
        if (hadRemoteMessagesRef.current) {
          handleRemoteCleared();
        }
        return;
      }

      hadRemoteMessagesRef.current = true;
      const serverMsgs: LiveChatMessage[] = json.data.map((m) => {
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
      const byId = new Map<string, LiveChatMessage>();
      for (const m of remoteMessagesRef.current) byId.set(m.id, m);
      for (const m of serverMsgs) byId.set(m.id, m);
      const mergedRemote = Array.from(byId.values()).sort(
        (a, b) => a.createdAtMs - b.createdAtMs
      );
      remoteMessagesRef.current = mergedRemote;
      const lastAdminToday = mergedRemote.some(
        (m) => m.from === 'admin' && getTodayKey(m.createdAtMs) === getTodayKey()
      );
      if (lastAdminToday) {
        setStage((prev) => (prev === 'routing' ? prev : 'connected'));
      }
      setMessages(mergeAndSortMessages(localMessagesRef.current, remoteMessagesRef.current));
    } catch {
      // Keep current chat state on transient network failure
    }
  };

  useEffect(() => {
    if (!accountId) return;
    const unsubscribe = subscribeSupportMessages(
      accountId,
      (fbMsgs) => {
        if (fbMsgs.length === 0) {
          // Only treat as admin-cleared if this thread previously had remote messages
          if (hadRemoteMessagesRef.current) {
            handleRemoteCleared();
          }
          return;
        }
        hadRemoteMessagesRef.current = true;
        const mapped: LiveChatMessage[] = fbMsgs.map((m) => ({
          id: m.id,
          from: m.from === 'admin' ? 'admin' : 'user',
          text: m.text,
          time: formatIsoTime(m.createdAt),
          createdAtIso: m.createdAt,
          createdAtMs: m.createdAtMs || Date.parse(m.createdAt) || Date.now(),
          isLocalOnly: false,
        }));
        remoteMessagesRef.current = mapped;
        // Remove any local temp copy whose ID was promoted to Firestore
        const remoteIds = new Set(mapped.map((m) => m.id));
        const filteredLocal = localMessagesRef.current.filter((m) => !remoteIds.has(m.id));
        if (filteredLocal.length !== localMessagesRef.current.length) {
          localMessagesRef.current = filteredLocal;
          saveLocalLog(accountId, filteredLocal);
        }
        const lastAdminToday = mapped.some(
          (m) => m.from === 'admin' && getTodayKey(m.createdAtMs) === getTodayKey()
        );
        if (lastAdminToday) {
          setStage((prev) => (prev === 'routing' ? prev : 'connected'));
        }
        setMessages(mergeAndSortMessages(localMessagesRef.current, remoteMessagesRef.current));
      },
      () => {
        // Fallback to server polling if Firestore rules aren't published yet
        void loadServerThread();
      }
    );

    void loadServerThread();
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void loadServerThread();
      }
    }, 4_000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  const postToAgent = async (
    trimmed: string,
    replaceLocalId?: string | null,
    silentOnError = false
  ): Promise<boolean> => {
    if (!replaceLocalId) {
      setSending(true);
    }
    try {
      const fbRes = await sendSupportMessageToFirebase({
        accountId,
        sender: 'user',
        text: trimmed,
        name: userName,
        email: userEmail,
        phone: userPhone,
      });

      const mirrorId = fbRes.ok && fbRes.data ? fbRes.data.id : undefined;
      const serverPromise = fetch('/api/support/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: mirrorId,
          accountId,
          name: userName,
          email: userEmail,
          phone: userPhone,
          text: trimmed,
        }),
      }).catch(() => null);

      if (fbRes.ok && fbRes.data) {
        void serverPromise;
        hadRemoteMessagesRef.current = true;
        const saved = fbRes.data;
        const savedMsg: LiveChatMessage = {
          id: saved.id,
          from: 'user',
          text: saved.text,
          time: formatIsoTime(saved.createdAt),
          createdAtIso: saved.createdAt,
          createdAtMs: saved.createdAtMs || Date.parse(saved.createdAt) || Date.now(),
          isLocalOnly: false,
        };
        if (replaceLocalId) {
          replaceLocalMessageById(replaceLocalId, savedMsg);
        } else {
          if (!remoteMessagesRef.current.some((m) => m.id === savedMsg.id)) {
            remoteMessagesRef.current = [...remoteMessagesRef.current, savedMsg];
          }
          setMessages(mergeAndSortMessages(localMessagesRef.current, remoteMessagesRef.current));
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
          hadRemoteMessagesRef.current = true;
          const saved = json.data;
          const savedMsg: LiveChatMessage = {
            id: saved.id,
            from: 'user',
            text: saved.text,
            time: formatIsoTime(saved.createdAt),
            createdAtIso: saved.createdAt,
            createdAtMs: Date.parse(saved.createdAt) || Date.now(),
            isLocalOnly: false,
          };
          if (replaceLocalId) {
            replaceLocalMessageById(replaceLocalId, savedMsg);
          } else {
            if (!remoteMessagesRef.current.some((m) => m.id === savedMsg.id)) {
              remoteMessagesRef.current = [...remoteMessagesRef.current, savedMsg];
            }
            setMessages(mergeAndSortMessages(localMessagesRef.current, remoteMessagesRef.current));
          }
          return true;
        }
      }

      if (!silentOnError && !replaceLocalId) {
        commitLocalMessage(
          makeLocalMsg(
            'local-sys-err',
            'agent',
            `We couldn't send that message right now. Please try again or email ${SUPPORT_EMAIL}.`,
            { showSupportEmail: true }
          )
        );
      }
      return false;
    } catch {
      if (!silentOnError && !replaceLocalId) {
        commitLocalMessage(
          makeLocalMsg(
            'local-sys-err',
            'agent',
            `Connection issue while sending your message. Please retry or email ${SUPPORT_EMAIL}.`,
            { showSupportEmail: true }
          )
        );
      }
      return false;
    } finally {
      if (!replaceLocalId) {
        setSending(false);
      }
    }
  };

  const startAgentRouting = () => {
    if (stage === 'routing' || stage === 'connected') return;
    setStage('routing');
    commitLocalMessage(
      makeLocalMsg(
        'local-sys-routing',
        'agent',
        'No problem! I am routing your chat to a GigaMart agent right now...'
      )
    );

    routingTimerRef.current = window.setTimeout(() => {
      const hadPendingIssue = Boolean(pendingIssueRef.current);
      setPendingIssue(null);
      pendingIssueLocalIdRef.current = null;

      setStage('connected');
      commitLocalMessage(
        makeLocalMsg(
          'local-sys-connected',
          'agent',
          hadPendingIssue
            ? "Your chat has been routed to an agent and your message above is already in their inbox. Send any extra details (like your phone number or order reference) below and I'll get back to you as soon as I can."
            : "Your chat has been routed to an agent. Please send your message below and I'll get back to you as soon as I can."
        )
      );
    }, 1200);
  };

  const handleEmailChoice = (useEmail: boolean) => {
    if (stage !== 'ask_email') return;
    if (useEmail) {
      setStage('awaiting_issue');
      setPendingIssue(null);
      pendingIssueLocalIdRef.current = null;
      commitLocalMessage(makeLocalMsg('local-sys-yes', 'user', 'Yes, email admin'));
      commitLocalMessage(
        makeLocalMsg(
          'local-sys-email',
          'agent',
          'You can reach our admin directly by email below. Include your name, phone number, and order or payment details so we can help quickly:',
          { showSupportEmail: true }
        )
      );
    } else {
      commitLocalMessage(
        makeLocalMsg('local-sys-no', 'user', 'No, chat with an agent here')
      );
      startAgentRouting();
    }
  };

  const handleSolvedChoice = (solved: boolean) => {
    if (solved) {
      setStage('awaiting_issue');
      commitLocalMessage(makeLocalMsg('local-sys-solved', 'user', 'That helped, thanks!'));
      commitLocalMessage(
        makeLocalMsg(
          'local-sys-done',
          'agent',
          'Glad that helped! Let us know anytime if you need help with anything else.'
        )
      );
    } else {
      commitLocalMessage(makeLocalMsg('local-sys-more', 'user', 'I still need an agent'));
      setStage('ask_email');
      commitLocalMessage(
        makeLocalMsg(
          'local-sys-ask',
          'agent',
          `Would you like to contact admin through email (${SUPPORT_EMAIL}) first, or should I route your chat to an agent here?`,
          { showEmailChoice: true }
        )
      );
    }
  };

  const sendMessage = (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending || stage === 'routing') return;
    setInput('');

    // Ensure if calendar date rolled over while page stayed open, daily triage restarts cleanly
    const day = loadDailyState(accountId);
    const effectiveStage: RoutingStage =
      day.date === getTodayKey() ? stage : 'idle';
    if (effectiveStage !== stage) {
      setStage(effectiveStage);
    }

    // Once connected to an agent TODAY, send every follow-up directly to Firebase & Admin Panel
    if (effectiveStage === 'connected') {
      void postToAgent(trimmed);
      return;
    }

    // If waiting for email vs live agent answer
    if (effectiveStage === 'ask_email') {
      const lower = trimmed.toLowerCase();
      if (lower === 'yes' || lower === 'y' || lower.includes('email')) {
        handleEmailChoice(true);
        return;
      }
      if (
        lower === 'no' ||
        lower === 'n' ||
        lower.includes('nope') ||
        lower.includes('chat') ||
        lower.includes('here') ||
        lower.includes('agent') ||
        lower.includes('route')
      ) {
        const answerMsg = makeLocalMsg('local-sys-ans', 'user', trimmed);
        commitLocalMessage(answerMsg);
        void postToAgent(trimmed, answerMsg.id, true);
        startAgentRouting();
        return;
      }
    }

    // Immediately show AND persist every user message to Firebase + server
    // so conversations appear in Admin Panel in real time and stay saved even if admin is logged out!
    const userMsg = makeLocalMsg('local-sys-u', 'user', trimmed);
    commitLocalMessage(userMsg);
    void postToAgent(trimmed, userMsg.id, true);

    window.setTimeout(() => {
      const result = classifyUserMessage(trimmed);

      if (result.kind === 'greeting') {
        setStage('awaiting_issue');
        commitLocalMessage(makeLocalMsg('local-sys-greet', 'agent', result.reply));
        return;
      }

      if (result.kind === 'thanks') {
        setStage('awaiting_issue');
        commitLocalMessage(makeLocalMsg('local-sys-thanks', 'agent', result.reply));
        return;
      }

      if (result.kind === 'guide') {
        setStage('awaiting_issue');
        commitLocalMessage(
          makeLocalMsg('local-sys-guide', 'agent', result.reply, {
            showSolvedChoice: true,
          })
        );
        return;
      }

      // Complex issue: already saved permanently to Firebase & Admin Panel above
      setPendingIssue(trimmed);
      pendingIssueLocalIdRef.current = userMsg.id;
      setStage('ask_email');
      commitLocalMessage(
        makeLocalMsg('local-sys-ask', 'agent', result.reply, {
          showEmailChoice: true,
        })
      );
    }, 300);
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
                  GigaMart Live Chat
                </h1>
                <p className="text-xs text-white/85 mt-0.5">
                  {stage === 'connected'
                    ? 'Connected to agent — replies appear here'
                    : stage === 'routing'
                    ? 'Routing to an agent...'
                    : 'Guided help & live support 24/7'}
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

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 max-h-[380px] sm:max-h-[420px]">
            {messages.map((m, idx) => {
              const prev = idx > 0 ? messages[idx - 1] : null;
              const showDate =
                !prev || getTodayKey(prev.createdAtMs) !== getTodayKey(m.createdAtMs);
              const isLast = idx === messages.length - 1;
              return (
                <div key={m.id} className="space-y-3">
                  {showDate && (
                    <div className="flex justify-center pt-1">
                      <span className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.08] text-[10.5px] font-semibold text-slate-400">
                        {formatDateDivider(m.createdAtMs)}
                      </span>
                    </div>
                  )}
                  <div
                    className={`flex flex-col ${
                      m.from === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] sm:max-w-[78%] px-4 py-3 rounded-2xl text-[13px] sm:text-sm leading-relaxed ${
                        m.from === 'user'
                          ? 'bg-[#ffc107] text-[#0c1424] font-semibold'
                          : m.from === 'admin'
                          ? 'bg-[#4f1bd8]/25 text-white border border-[#a78bfa]/40'
                          : 'bg-[#0c1526] text-slate-200 border border-white/[0.08]'
                      }`}
                    >
                      <p className="whitespace-pre-line">{m.text}</p>
                      {m.showSupportEmail && (
                        <a
                          href={`mailto:${SUPPORT_EMAIL}`}
                          className="mt-2 inline-flex items-center gap-1.5 font-bold text-[#ffc107] hover:underline break-all"
                        >
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          {SUPPORT_EMAIL}
                        </a>
                      )}
                      {m.showEmailChoice && stage === 'ask_email' && isLast && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleEmailChoice(true)}
                            className="px-3 py-1.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs font-extrabold hover:brightness-105 cursor-pointer"
                          >
                            Yes, email admin
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEmailChoice(false)}
                            className="px-3 py-1.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] border border-white/15 text-white text-xs font-bold cursor-pointer"
                          >
                            No, chat with an agent
                          </button>
                        </div>
                      )}
                      {m.showSolvedChoice && stage === 'awaiting_issue' && isLast && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleSolvedChoice(true)}
                            className="px-3 py-1.5 rounded-xl bg-[#00c853]/20 hover:bg-[#00c853]/30 border border-[#00c853]/40 text-[#00e676] text-xs font-bold cursor-pointer"
                          >
                            That helped, thanks
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSolvedChoice(false)}
                            className="px-3 py-1.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] border border-white/15 text-white text-xs font-bold cursor-pointer"
                          >
                            Speak with an agent
                          </button>
                        </div>
                      )}
                    </div>
                    <span className="text-[10.5px] text-slate-500 mt-1 px-1">
                      {m.from === 'user'
                        ? 'You'
                        : m.from === 'admin'
                        ? 'GigaMart Admin'
                        : 'GigaMart Support'}{' '}
                      · {m.time}
                    </span>
                  </div>
                </div>
              );
            })}

            {stage === 'routing' && (
              <div className="flex items-center gap-2 text-xs text-purple-200 px-3.5 py-2.5 rounded-xl bg-[#4f1bd8]/15 border border-[#4f1bd8]/35 w-fit">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Connecting you to an agent...</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="px-4 sm:px-5 pt-2 pb-3 border-t border-white/[0.06] bg-[#101829]">
            {stage !== 'connected' && stage !== 'routing' && (
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {[
                  'Hello',
                  'How to deposit?',
                  'How to buy data?',
                  'Track my order',
                  'Speak to an agent',
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.06] text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={stage === 'routing' || sending}
                placeholder={
                  stage === 'connected'
                    ? 'Send a message to the agent...'
                    : stage === 'ask_email'
                    ? 'Reply Yes (email) or No (chat here)...'
                    : 'Say hello or describe your issue...'
                }
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#09111f] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-[#4f1bd8] focus:outline-none disabled:opacity-60"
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
              Your chat history stays saved here permanently. For order issues, payment verification, or refunds, email our customer care team or route your chat directly to an agent.
            </p>
          </div>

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
            <span>Mon - Sun: 8AM - 9PM</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
