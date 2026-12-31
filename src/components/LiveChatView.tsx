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
  showSupportEmail?: boolean;
  showEmailChoice?: boolean;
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

type RoutingStage = 'idle' | 'ask_email' | 'routing' | 'connected';

function formatNow() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatIsoTime(iso: string) {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return formatNow();
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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
  const [messages, setMessages] = useState<LiveChatMessage[]>([
    {
      id: 'welcome',
      from: 'agent',
      text: 'Hello! Welcome to GigaMart Support. How can we help with your orders or wallet today?',
      time: formatNow(),
    },
  ]);
  const [input, setInput] = useState('');
  const [stage, setStage] = useState<RoutingStage>('idle');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const routingTimerRef = useRef<number | null>(null);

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

  const mergeThreadMessages = (incomingMsgs: LiveChatMessage[]) => {
    if (incomingMsgs.length === 0) return;
    setStage((prev) => (prev === 'routing' ? prev : 'connected'));
    setMessages((prev) => {
      const systemPrefix = prev.filter(
        (m) => m.id === 'welcome' || m.id.startsWith('local-sys-')
      );
      const mergedById = new Map<string, LiveChatMessage>();
      for (const m of prev) {
        if (m.id !== 'welcome' && !m.id.startsWith('local-sys-')) {
          mergedById.set(m.id, m);
        }
      }
      for (const m of incomingMsgs) {
        mergedById.set(m.id, m);
      }
      return [...systemPrefix, ...Array.from(mergedById.values())];
    });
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
      if (json.status !== 'success' || !Array.isArray(json.data) || json.data.length === 0) {
        return;
      }

      const serverMsgs: LiveChatMessage[] = json.data.map((m) => ({
        id: m.id,
        from: m.from === 'admin' ? 'admin' : 'user',
        text: m.text,
        time: formatIsoTime(m.createdAt),
      }));
      mergeThreadMessages(serverMsgs);
    } catch {
      // Keep current chat state on transient network failure
    }
  };

  useEffect(() => {
    if (!accountId) return;
    const unsubscribe = subscribeSupportMessages(
      accountId,
      (fbMsgs) => {
        if (fbMsgs.length === 0) return;
        const mapped: LiveChatMessage[] = fbMsgs.map((m) => ({
          id: m.id,
          from: m.from === 'admin' ? 'admin' : 'user',
          text: m.text,
          time: formatIsoTime(m.createdAt),
        }));
        setStage((prev) => (prev === 'routing' ? prev : 'connected'));
        setMessages((prev) => {
          const systemPrefix = prev.filter(
            (m) => m.id === 'welcome' || m.id.startsWith('local-sys-')
          );
          return [...systemPrefix, ...mapped];
        });
      },
      () => {
        // If Firestore rules haven't been published yet, fall back to server polling
        void loadServerThread();
      }
    );

    void loadServerThread();
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void loadServerThread();
      }
    }, 15_000);
    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  const startAgentRouting = () => {
    if (stage === 'routing' || stage === 'connected') return;
    setStage('routing');
    const routingId = `local-sys-routing-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: routingId,
        from: 'agent',
        text: 'No problem! I am routing your chat to a GigaMart agent right now...',
        time: formatNow(),
      },
    ]);

    routingTimerRef.current = window.setTimeout(() => {
      setStage('connected');
      setMessages((prev) => [
        ...prev,
        {
          id: `local-sys-connected-${Date.now()}`,
          from: 'agent',
          text: "Your chat has been routed to an agent. Please send your message below and I'll get back to you as soon as I can.",
          time: formatNow(),
        },
      ]);
    }, 1400);
  };

  const handleEmailChoice = (useEmail: boolean) => {
    if (stage !== 'ask_email') return;
    if (useEmail) {
      setStage('idle');
      setMessages((prev) => [
        ...prev,
        { id: `local-sys-yes-${Date.now()}`, from: 'user', text: 'Yes, email admin', time: formatNow() },
        {
          id: `local-sys-email-${Date.now() + 1}`,
          from: 'agent',
          text: 'You can reach our admin directly by email below. Include your name and order or payment details so we can help quickly:',
          time: formatNow(),
          showSupportEmail: true,
        },
      ]);
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `local-sys-no-${Date.now()}`,
          from: 'user',
          text: 'No, chat with an agent here',
          time: formatNow(),
        },
      ]);
      startAgentRouting();
    }
  };

  const postToAgent = async (trimmed: string) => {
    setSending(true);
    try {
      // Primary: persist directly in Firebase Firestore so messages stay permanently & sync live
      const fbRes = await sendSupportMessageToFirebase({
        accountId,
        sender: 'user',
        text: trimmed,
        name: userName,
        email: userEmail,
        phone: userPhone,
      });

      // Secondary mirror to backend store so fallback admin views also stay in sync
      const serverPromise = fetch('/api/support/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId,
          name: userName,
          email: userEmail,
          phone: userPhone,
          text: trimmed,
        }),
      }).catch(() => null);

      if (fbRes.ok && fbRes.data) {
        void serverPromise;
        // onSnapshot listener immediately renders the saved message; ensure visible even before push
        const saved = fbRes.data;
        setMessages((prev) =>
          prev.some((m) => m.id === saved.id)
            ? prev
            : [
                ...prev,
                {
                  id: saved.id,
                  from: 'user',
                  text: saved.text,
                  time: formatIsoTime(saved.createdAt),
                },
              ]
        );
        return;
      }

      const res = await serverPromise;
      if (res && res.ok) {
        const json = (await res.json()) as {
          status: 'success' | 'error';
          data?: StoredServerMsg;
        };
        if (json.status === 'success' && json.data) {
          const saved = json.data;
          setMessages((prev) =>
            prev.some((m) => m.id === saved.id)
              ? prev
              : [
                  ...prev,
                  {
                    id: saved.id,
                    from: 'user',
                    text: saved.text,
                    time: formatIsoTime(saved.createdAt),
                  },
                ]
          );
          return;
        }
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `local-sys-err-${Date.now()}`,
          from: 'agent',
          text: `We couldn't send that message right now. Please try again or email ${SUPPORT_EMAIL}.`,
          time: formatNow(),
          showSupportEmail: true,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `local-sys-err-${Date.now()}`,
          from: 'agent',
          text: `Connection issue while sending your message. Please retry or email ${SUPPORT_EMAIL}.`,
          time: formatNow(),
          showSupportEmail: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const sendMessage = (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;
    setInput('');

    // Once connected to an agent, forward every message directly to the Admin Panel inbox
    if (stage === 'connected') {
      void postToAgent(trimmed);
      return;
    }

    // If waiting for email vs live agent answer
    if (stage === 'ask_email') {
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
        lower.includes('agent')
      ) {
        setMessages((prev) => [
          ...prev,
          { id: `local-sys-ans-${Date.now()}`, from: 'user', text: trimmed, time: formatNow() },
        ]);
        startAgentRouting();
        return;
      }
    }

    if (stage === 'routing') return;

    const nextId = Date.now();
    setMessages((prev) => [
      ...prev,
      { id: `local-sys-u-${nextId}`, from: 'user', text: trimmed, time: formatNow() },
    ]);

    window.setTimeout(() => {
      const lower = trimmed.toLowerCase();
      if (
        lower.includes('agent') ||
        lower.includes('human') ||
        lower.includes('person') ||
        lower.includes('representative') ||
        lower.includes('customer care') ||
        lower.includes('speak') ||
        lower.includes('talk to') ||
        lower.includes('admin') ||
        lower.includes('contact') ||
        lower.includes('support')
      ) {
        setStage('ask_email');
        setMessages((prev) => [
          ...prev,
          {
            id: `local-sys-ask-${nextId + 1}`,
            from: 'agent',
            text: `Would you like to contact admin through email (${SUPPORT_EMAIL}) first?`,
            time: formatNow(),
            showEmailChoice: true,
          },
        ]);
        return;
      }

      let reply = `Would you like to contact admin through email (${SUPPORT_EMAIL}) first?`;
      let showEmailChoice = true;

      if (
        lower.includes('deposit') ||
        lower.includes('momo') ||
        lower.includes('wallet')
      ) {
        reply =
          'To deposit, click the green Deposit Now button on your dashboard and choose Paystack (Card or Mobile Money).';
        showEmailChoice = false;
      } else if (
        lower.includes('price') ||
        lower.includes('mtn') ||
        lower.includes('rate')
      ) {
        reply =
          'Select any network card (MTN, AirtelTigo, or Telecel) on your dashboard or from the menu to view the latest available rates and bundles.';
        showEmailChoice = false;
      } else if (lower.includes('bulk')) {
        reply = 'Open the Bulk tab to check current bulk ordering availability.';
        showEmailChoice = false;
      }

      if (showEmailChoice) {
        setStage('ask_email');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `local-sys-bot-${nextId + 1}`,
          from: 'agent',
          text: reply,
          time: formatNow(),
          showEmailChoice,
        },
      ]);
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
                    : 'Quick replies 24/7'}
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
            {messages.map((m) => (
              <div
                key={m.id}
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
                  <p>{m.text}</p>
                  {m.showSupportEmail && (
                    <a
                      href={`mailto:${SUPPORT_EMAIL}`}
                      className="mt-2 inline-flex items-center gap-1.5 font-bold text-[#ffc107] hover:underline break-all"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      {SUPPORT_EMAIL}
                    </a>
                  )}
                  {m.showEmailChoice && stage === 'ask_email' && (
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
            ))}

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
                  'Speak to an agent',
                  'How to deposit?',
                  'MTN prices',
                  'Bulk orders',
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
                    : 'Type your message...'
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
              For order issues, payment verification, or refunds, email our customer care team or route your chat directly to an agent here.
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
