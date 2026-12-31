import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import {
  constantTimeEqualHex,
  generateSaltHex,
  hashPbkdf2Sha256,
  normalizeSecurityAnswerClient,
} from '../lib/cryptoHash';
import {
  checkIsFirebaseAdmin,
  FirebaseAdminAuthConfig,
  FirebaseSecurityQuestionHash,
  loadAdminAuthConfigFromFirebase,
  saveAdminAuthConfigToFirebase,
} from '../lib/firebaseSync';

const PRESET_QUESTIONS = [
  'What was the name of your first school?',
  'What city were you born in?',
  "What is your mother's maiden name?",
  'What was the name of your first pet?',
  'What is the name of your closest childhood friend?',
  'What was the first phone model you owned?',
  'What is your favorite food?',
  'What street did you grow up on?',
  'Custom question...',
] as const;

interface SecurityQuestionPrompt {
  id: string;
  question: string;
}

interface SecurityStatusData {
  username: string;
  source: 'env' | 'setup';
  canEditCredentials: boolean;
  hasSecurityQuestions: boolean;
  questions: SecurityQuestionPrompt[];
  updatedAt: string | null;
}

interface QuestionDraft {
  selected: string;
  custom: string;
  answer: string;
}

interface AdminSecurityTabProps {
  adminFetch: (url: string, options?: RequestInit) => Promise<Response>;
  backendMode: 'server' | 'firebase';
  activeUsername: string;
  onCredentialsChanged: (update: {
    username?: string;
    token?: string;
    fbConfig?: FirebaseAdminAuthConfig;
  }) => void;
  onNotice: (kind: 'ok' | 'err', text: string) => void;
}

const DEFAULT_QUESTION_DRAFTS: QuestionDraft[] = [
  { selected: PRESET_QUESTIONS[0], custom: '', answer: '' },
  { selected: PRESET_QUESTIONS[1], custom: '', answer: '' },
  { selected: PRESET_QUESTIONS[2], custom: '', answer: '' },
];

export function AdminSecurityTab({
  adminFetch,
  backendMode,
  activeUsername,
  onCredentialsChanged,
  onNotice,
}: AdminSecurityTabProps) {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SecurityStatusData | null>(null);
  const [loadError, setLoadError] = useState('');

  // Security questions setup / update state
  const [editingQuestions, setEditingQuestions] = useState(false);
  const [questionDrafts, setQuestionDrafts] = useState<QuestionDraft[]>(
    DEFAULT_QUESTION_DRAFTS
  );
  const [sqCurrentPassword, setSqCurrentPassword] = useState('');
  const [sqExistingAnswers, setSqExistingAnswers] = useState<Record<string, string>>({});
  const [sqBusy, setSqBusy] = useState(false);
  const [sqError, setSqError] = useState('');

  // Username change state
  const [newUsername, setNewUsername] = useState('');
  const [userCurrentPassword, setUserCurrentPassword] = useState('');
  const [userBusy, setUserBusy] = useState(false);
  const [userError, setUserError] = useState('');

  // Password change state
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwAnswers, setPwAnswers] = useState<Record<string, string>>({});
  const [showOldPw, setShowOldPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');

  const buildHashedQuestionsForFirebase = async (
    prepared: { question: string; answer: string }[],
    ids?: string[]
  ): Promise<FirebaseSecurityQuestionHash[]> => {
    const out: FirebaseSecurityQuestionHash[] = [];
    for (let i = 0; i < prepared.length; i += 1) {
      const salt = generateSaltHex(16);
      const norm = normalizeSecurityAnswerClient(prepared[i].answer);
      const answerHash = await hashPbkdf2Sha256(norm, salt);
      out.push({
        id: ids?.[i] || `sq_${i + 1}_${generateSaltHex(3)}`,
        question: prepared[i].question,
        salt,
        answerHash,
      });
    }
    return out;
  };

  const syncToFirebaseIfAdmin = async (params: {
    username: string;
    plainPassword?: string;
    existingFbConfig?: FirebaseAdminAuthConfig | null;
    securityQuestions?: FirebaseSecurityQuestionHash[];
  }): Promise<FirebaseAdminAuthConfig | undefined> => {
    const isAdm = await checkIsFirebaseAdmin().catch(() => false);
    if (!isAdm) return undefined;
    const prevCfg =
      params.existingFbConfig !== undefined
        ? params.existingFbConfig
        : (await loadAdminAuthConfigFromFirebase().catch(() => ({ ok: false as const, data: null })))
            .data ?? null;

    let salt = prevCfg?.salt ?? '';
    let passwordHash = prevCfg?.passwordHash ?? '';
    if (params.plainPassword) {
      salt = generateSaltHex(16);
      passwordHash = await hashPbkdf2Sha256(params.plainPassword, salt);
    }
    if (!salt || !passwordHash) return undefined;

    const saved = await saveAdminAuthConfigToFirebase({
      username: params.username,
      salt,
      passwordHash,
      securityQuestions:
        params.securityQuestions ?? prevCfg?.securityQuestions ?? [],
    });
    return saved.ok ? saved.data : undefined;
  };

  const loadSecurityStatus = async () => {
    setLoading(true);
    setLoadError('');
    try {
      if (backendMode === 'server') {
        const res = await adminFetch('/api/admin/security');
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const json = (await res.json()) as {
            status: 'success' | 'error';
            message?: string;
            data?: SecurityStatusData;
          };
          if (res.ok && json.status === 'success' && json.data) {
            setStatus(json.data);
            setNewUsername(json.data.username);
            setEditingQuestions(!json.data.hasSecurityQuestions);
            return;
          }
          if (res.status < 500) {
            setLoadError(json.message || 'Could not load admin security settings.');
            return;
          }
        }
      }

      // Firebase mode or server unreachable fallback
      const fbRes = await loadAdminAuthConfigFromFirebase();
      if (fbRes.ok && fbRes.data) {
        const cfg = fbRes.data;
        const mapped: SecurityStatusData = {
          username: cfg.username || activeUsername || 'admin',
          source: 'setup',
          canEditCredentials: true,
          hasSecurityQuestions: cfg.securityQuestions.length > 0,
          questions: cfg.securityQuestions.map((q) => ({
            id: q.id,
            question: q.question,
          })),
          updatedAt: cfg.updatedAtIso || null,
        };
        setStatus(mapped);
        setNewUsername(mapped.username);
        setEditingQuestions(!mapped.hasSecurityQuestions);
      } else {
        setLoadError(
          fbRes.error || 'Could not load security settings from Firebase or the server.'
        );
      }
    } catch {
      setLoadError('Network error while loading security settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSecurityStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendMode]);

  const handleSaveQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    setSqError('');
    if (!status) return;

    const prepared = questionDrafts.map((d) => ({
      question: d.selected === 'Custom question...' ? d.custom.trim() : d.selected,
      answer: d.answer.trim(),
    }));

    if (prepared.some((q) => q.question.length < 5)) {
      setSqError('Each security question must be at least 5 characters long.');
      return;
    }
    if (prepared.some((q) => q.answer.length < 2)) {
      setSqError('Please provide an answer (at least 2 characters) for every question.');
      return;
    }
    const lowerPrompts = new Set(prepared.map((q) => q.question.toLowerCase()));
    if (lowerPrompts.size !== prepared.length) {
      setSqError('Please pick 3 different security questions.');
      return;
    }
    if (!sqCurrentPassword) {
      setSqError('Enter your current admin password to save security questions.');
      return;
    }

    const existingAnswersPayload = status.hasSecurityQuestions
      ? status.questions.map((q) => ({
          id: q.id,
          answer: sqExistingAnswers[q.id] ?? '',
        }))
      : undefined;

    if (
      status.hasSecurityQuestions &&
      existingAnswersPayload?.some((a) => !a.answer.trim())
    ) {
      setSqError('Please answer all of your current security questions before replacing them.');
      return;
    }

    setSqBusy(true);
    try {
      if (backendMode === 'firebase') {
        const fbRes = await loadAdminAuthConfigFromFirebase();
        if (!fbRes.ok || !fbRes.data) {
          setSqError(fbRes.error || 'Could not load admin credentials from Firebase.');
          return;
        }
        const cfg = fbRes.data;
        const pwHash = await hashPbkdf2Sha256(sqCurrentPassword, cfg.salt);
        if (!constantTimeEqualHex(pwHash, cfg.passwordHash)) {
          setSqError('Current password is incorrect.');
          return;
        }
        if (cfg.securityQuestions.length > 0) {
          for (const q of cfg.securityQuestions) {
            const ans = normalizeSecurityAnswerClient(sqExistingAnswers[q.id] ?? '');
            if (!ans) {
              setSqError('Please answer all of your current security questions first.');
              return;
            }
            const candidateAnsHash = await hashPbkdf2Sha256(ans, q.salt);
            if (!constantTimeEqualHex(candidateAnsHash, q.answerHash)) {
              setSqError('One or more existing security question answers are incorrect.');
              return;
            }
          }
        }

        const hashedQuestions = await buildHashedQuestionsForFirebase(prepared);
        const saved = await saveAdminAuthConfigToFirebase({
          username: cfg.username,
          salt: cfg.salt,
          passwordHash: cfg.passwordHash,
          securityQuestions: hashedQuestions,
        });
        if (!saved.ok || !saved.data) {
          setSqError(saved.error || 'Could not save security questions to Firebase.');
          return;
        }
        const nextPrompts = saved.data.securityQuestions.map((q) => ({
          id: q.id,
          question: q.question,
        }));
        setStatus((prev) =>
          prev ? { ...prev, hasSecurityQuestions: true, questions: nextPrompts } : prev
        );
        onCredentialsChanged({ fbConfig: saved.data });
      } else {
        const res = await adminFetch('/api/admin/security/questions', {
          method: 'POST',
          body: JSON.stringify({
            currentPassword: sqCurrentPassword,
            existingAnswers: existingAnswersPayload,
            questions: prepared,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          status?: 'success' | 'error';
          message?: string;
          data?: { hasSecurityQuestions: boolean; questions: SecurityQuestionPrompt[] };
        };
        if (!res.ok || json.status !== 'success' || !json.data) {
          setSqError(json.message || 'Could not save security questions.');
          return;
        }

        const hashedQuestions = await buildHashedQuestionsForFirebase(
          prepared,
          json.data.questions.map((q) => q.id)
        );
        const fbConfig = await syncToFirebaseIfAdmin({
          username: status.username,
          plainPassword: sqCurrentPassword,
          securityQuestions: hashedQuestions,
        });

        setStatus((prev) =>
          prev
            ? {
                ...prev,
                hasSecurityQuestions: true,
                questions: json.data!.questions,
              }
            : prev
        );
        if (fbConfig) {
          onCredentialsChanged({ fbConfig });
        }
      }

      setSqCurrentPassword('');
      setSqExistingAnswers({});
      setQuestionDrafts(DEFAULT_QUESTION_DRAFTS);
      setPwAnswers({});
      setEditingQuestions(false);
      onNotice(
        'ok',
        'Security questions saved. They will now be required every time you change your password.'
      );
    } catch {
      setSqError('Network error while saving security questions.');
    } finally {
      setSqBusy(false);
    }
  };

  const handleChangeUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError('');
    const trimmed = newUsername.trim();
    if (trimmed.length < 2 || trimmed.length > 64) {
      setUserError('Username must be between 2 and 64 characters.');
      return;
    }
    if (!userCurrentPassword) {
      setUserError('Enter your current password to change your username.');
      return;
    }

    setUserBusy(true);
    try {
      if (backendMode === 'firebase') {
        const fbRes = await loadAdminAuthConfigFromFirebase();
        if (!fbRes.ok || !fbRes.data) {
          setUserError(fbRes.error || 'Could not load admin credentials from Firebase.');
          return;
        }
        const cfg = fbRes.data;
        const candidateHash = await hashPbkdf2Sha256(userCurrentPassword, cfg.salt);
        if (!constantTimeEqualHex(candidateHash, cfg.passwordHash)) {
          setUserError('Current password is incorrect.');
          return;
        }
        const saved = await saveAdminAuthConfigToFirebase({
          username: trimmed,
          salt: cfg.salt,
          passwordHash: cfg.passwordHash,
          securityQuestions: cfg.securityQuestions,
        });
        if (!saved.ok || !saved.data) {
          setUserError(saved.error || 'Could not save new username to Firebase.');
          return;
        }
        setStatus((prev) => (prev ? { ...prev, username: saved.data!.username } : prev));
        setNewUsername(saved.data.username);
        setUserCurrentPassword('');
        onCredentialsChanged({ username: saved.data.username, fbConfig: saved.data });
        onNotice(
          'ok',
          `Admin username changed to "${saved.data.username}". Use this username for future sign-ins.`
        );
        return;
      }

      const res = await adminFetch('/api/admin/security/username', {
        method: 'PATCH',
        body: JSON.stringify({
          newUsername: trimmed,
          currentPassword: userCurrentPassword,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        status?: 'success' | 'error';
        message?: string;
        data?: { username: string };
      };
      if (!res.ok || json.status !== 'success' || !json.data) {
        setUserError(json.message || 'Could not update username.');
        return;
      }

      const updatedUsername = json.data.username;
      const fbConfig = await syncToFirebaseIfAdmin({
        username: updatedUsername,
        plainPassword: userCurrentPassword,
      });

      setStatus((prev) => (prev ? { ...prev, username: updatedUsername } : prev));
      setNewUsername(updatedUsername);
      setUserCurrentPassword('');
      onCredentialsChanged({ username: updatedUsername, fbConfig });
      onNotice(
        'ok',
        `Admin username changed to "${updatedUsername}". Use this username for future sign-ins.`
      );
    } catch {
      setUserError('Network error while updating username.');
    } finally {
      setUserBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (!status?.hasSecurityQuestions) {
      setPwError('Please set your security questions first.');
      return;
    }
    if (!oldPassword) {
      setPwError('Please enter your old password.');
      return;
    }
    const answersPayload = status.questions.map((q) => ({
      id: q.id,
      answer: (pwAnswers[q.id] ?? '').trim(),
    }));
    if (answersPayload.some((a) => !a.answer)) {
      setPwError('Please answer all security questions to verify your identity.');
      return;
    }
    if (newPassword.length < 6) {
      setPwError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }
    if (newPassword === oldPassword) {
      setPwError('New password must be different from your old password.');
      return;
    }

    setPwBusy(true);
    try {
      if (backendMode === 'firebase') {
        const fbRes = await loadAdminAuthConfigFromFirebase();
        if (!fbRes.ok || !fbRes.data) {
          setPwError(fbRes.error || 'Could not load admin credentials from Firebase.');
          return;
        }
        const cfg = fbRes.data;
        const oldHash = await hashPbkdf2Sha256(oldPassword, cfg.salt);
        if (!constantTimeEqualHex(oldHash, cfg.passwordHash)) {
          setPwError('Old password is incorrect.');
          return;
        }
        for (const q of cfg.securityQuestions) {
          const ans = normalizeSecurityAnswerClient(pwAnswers[q.id] ?? '');
          if (!ans) {
            setPwError('Please answer all security questions to verify your identity.');
            return;
          }
          const ansHash = await hashPbkdf2Sha256(ans, q.salt);
          if (!constantTimeEqualHex(ansHash, q.answerHash)) {
            setPwError('One or more security question answers are incorrect.');
            return;
          }
        }
        const nextSalt = generateSaltHex(16);
        const nextHash = await hashPbkdf2Sha256(newPassword, nextSalt);
        const saved = await saveAdminAuthConfigToFirebase({
          username: cfg.username,
          salt: nextSalt,
          passwordHash: nextHash,
          securityQuestions: cfg.securityQuestions,
        });
        if (!saved.ok || !saved.data) {
          setPwError(saved.error || 'Could not save new password to Firebase.');
          return;
        }
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setPwAnswers({});
        setShowOldPw(false);
        setShowNewPw(false);
        onCredentialsChanged({ username: saved.data.username, fbConfig: saved.data });
        onNotice('ok', 'Admin password updated and synced across devices!');
        return;
      }

      const res = await adminFetch('/api/admin/security/password', {
        method: 'PATCH',
        body: JSON.stringify({
          currentPassword: oldPassword,
          newPassword,
          answers: answersPayload,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        status?: 'success' | 'error';
        message?: string;
        data?: { token: string; username: string };
      };
      if (!res.ok || json.status !== 'success' || !json.data) {
        setPwError(json.message || 'Could not change password.');
        return;
      }

      const fbConfig = await syncToFirebaseIfAdmin({
        username: json.data.username,
        plainPassword: newPassword,
      });

      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwAnswers({});
      setShowOldPw(false);
      setShowNewPw(false);
      onCredentialsChanged({
        token: json.data.token,
        username: json.data.username,
        fbConfig,
      });
      onNotice('ok', 'Admin password updated! Other active sessions have been signed out.');
    } catch {
      setPwError('Network error while changing password.');
    } finally {
      setPwBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-12 text-center">
        <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#ffc107]" />
        <p className="text-xs text-slate-400 mt-2">Loading security settings...</p>
      </div>
    );
  }

  if (loadError || !status) {
    return (
      <div className="rounded-[20px] bg-rose-500/10 border border-rose-500/35 p-6 text-xs text-rose-200 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>{loadError || 'Unable to load security settings.'}</span>
      </div>
    );
  }

  if (!status.canEditCredentials) {
    return (
      <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#ffc107]" />
          <h2 className="text-base font-extrabold text-white">Admin Credentials</h2>
        </div>
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
          Your admin username (<strong className="text-white">{status.username}</strong>) and password are currently managed through server environment variables (<code className="text-[#ffc107]">ADMIN_USERNAME</code> / <code className="text-[#ffc107]">ADMIN_PASSWORD</code>). Update them in your app Secrets to change your login.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. Security Questions Card */}
      <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-5 sm:p-6 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              {status.hasSecurityQuestions ? (
                <ShieldCheck className="w-5 h-5 text-[#00e676]" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-[#ffc107]" />
              )}
              <span>Security Questions</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {status.hasSecurityQuestions
                ? 'Active. Every password change requires your old password plus all 3 answers below.'
                : 'Required first: set 3 security questions before changing your admin password.'}
            </p>
          </div>
          {status.hasSecurityQuestions && !editingQuestions && (
            <button
              type="button"
              onClick={() => {
                setSqError('');
                setEditingQuestions(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-200 cursor-pointer"
            >
              Update Questions
            </button>
          )}
        </div>

        {status.hasSecurityQuestions && !editingQuestions && (
          <div className="space-y-2">
            {status.questions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-xl bg-[#0c1526] border border-emerald-500/20 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-[13px] text-slate-200"
              >
                <CheckCircle2 className="w-4 h-4 text-[#00e676] shrink-0" />
                <span className="font-bold text-slate-400 mr-1">Q{idx + 1}.</span>
                <span>{q.question}</span>
              </div>
            ))}
          </div>
        )}

        {editingQuestions && (
          <form onSubmit={(e) => void handleSaveQuestions(e)} className="space-y-4">
            {sqError && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{sqError}</span>
              </div>
            )}

            {status.hasSecurityQuestions && (
              <div className="rounded-xl bg-[#0c1526] border border-amber-500/25 p-4 space-y-3">
                <p className="text-xs font-bold text-amber-200">
                  Verify your current security answers first
                </p>
                {status.questions.map((q, idx) => (
                  <div key={q.id}>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Q{idx + 1}. {q.question}
                    </label>
                    <input
                      type="text"
                      value={sqExistingAnswers[q.id] ?? ''}
                      onChange={(e) =>
                        setSqExistingAnswers((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                      placeholder="Your current answer"
                      className="w-full px-3.5 py-2 rounded-xl bg-[#09111f] border border-white/10 text-xs sm:text-sm text-white focus:border-[#ffc107] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              {questionDrafts.map((draft, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-[#0c1526] border border-white/[0.08] p-4 space-y-2.5"
                >
                  <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide">
                    New Security Question {idx + 1}
                  </label>
                  <select
                    value={draft.selected}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuestionDrafts((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, selected: val } : item
                        )
                      );
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#09111f] border border-white/15 text-xs sm:text-sm text-white focus:border-[#ffc107] focus:outline-none"
                  >
                    {PRESET_QUESTIONS.map((pq) => (
                      <option key={pq} value={pq} className="bg-[#0c1526] text-white">
                        {pq}
                      </option>
                    ))}
                  </select>
                  {draft.selected === 'Custom question...' && (
                    <input
                      type="text"
                      maxLength={160}
                      value={draft.custom}
                      onChange={(e) => {
                        const val = e.target.value;
                        setQuestionDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, custom: val } : item
                          )
                        );
                      }}
                      placeholder="Enter your custom question"
                      className="w-full px-3.5 py-2 rounded-xl bg-[#09111f] border border-white/10 text-xs sm:text-sm text-white focus:border-[#ffc107] focus:outline-none"
                    />
                  )}
                  <input
                    type="text"
                    maxLength={120}
                    value={draft.answer}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuestionDrafts((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, answer: val } : item
                        )
                      );
                    }}
                    placeholder="Your answer (case-insensitive)"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#09111f] border border-white/10 text-xs sm:text-sm text-white focus:border-[#ffc107] focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5">
                Confirm Current Admin Password
              </label>
              <input
                type="password"
                autoComplete="current-password"
                value={sqCurrentPassword}
                onChange={(e) => setSqCurrentPassword(e.target.value)}
                placeholder="Enter your current password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white focus:border-[#ffc107] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={sqBusy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs sm:text-sm font-extrabold hover:brightness-105 disabled:opacity-60 cursor-pointer"
              >
                {sqBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {status.hasSecurityQuestions
                    ? 'Save Updated Questions'
                    : 'Save Security Questions'}
                </span>
              </button>
              {status.hasSecurityQuestions && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuestions(false);
                    setSqError('');
                    setSqCurrentPassword('');
                    setSqExistingAnswers({});
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* 2. Change Username Card */}
        <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-5 sm:p-6 space-y-4 shadow-xl">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <UserCog className="w-5 h-5 text-[#ffc107]" />
              <span>Change Username</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Current username: <strong className="text-white">{status.username}</strong>
            </p>
          </div>

          {userError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{userError}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleChangeUsername(e)} className="space-y-3">
            <div>
              <label
                htmlFor="admin-new-username"
                className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5"
              >
                New Username
              </label>
              <input
                id="admin-new-username"
                name="new_admin_handle"
                type="text"
                maxLength={64}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Enter new username"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white focus:border-[#ffc107] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="admin-user-curr-pw"
                className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5"
              >
                Current Password
              </label>
              <input
                id="admin-user-curr-pw"
                type="password"
                autoComplete="current-password"
                value={userCurrentPassword}
                onChange={(e) => setUserCurrentPassword(e.target.value)}
                placeholder="Confirm with your password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white focus:border-[#ffc107] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={userBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs sm:text-sm font-extrabold hover:brightness-105 disabled:opacity-60 cursor-pointer"
            >
              {userBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save Username</span>
            </button>
          </form>
        </section>

        {/* 3. Change Password Card */}
        <section className="rounded-[20px] bg-[#141d2e] border border-white/[0.08] p-5 sm:p-6 space-y-4 shadow-xl">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#ffc107]" />
              <span>Change Password</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Requires your old password and correct answers to all security questions.
            </p>
          </div>

          {!status.hasSecurityQuestions ? (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-4 py-4 text-xs text-amber-100 flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-[#ffc107] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Please set your 3 security questions in the section above first. Once saved, you will be able to change your password here anytime.
              </p>
            </div>
          ) : (
            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
              {pwError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pwError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-old-pw"
                  className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5"
                >
                  Old Password
                </label>
                <div className="relative">
                  <input
                    id="admin-old-pw"
                    type={showOldPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    placeholder="Enter your old password"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOldPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    aria-label={showOldPw ? 'Hide old password' : 'Show old password'}
                  >
                    {showOldPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#0c1526] border border-white/[0.08] p-3.5 space-y-2.5">
                <p className="text-[11px] font-bold text-[#ffc107] uppercase tracking-wide">
                  Answer Your Security Questions
                </p>
                {status.questions.map((q, idx) => (
                  <div key={q.id}>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Q{idx + 1}. {q.question}
                    </label>
                    <input
                      type="text"
                      value={pwAnswers[q.id] ?? ''}
                      onChange={(e) =>
                        setPwAnswers((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                      placeholder="Enter your answer"
                      className="w-full px-3 py-2 rounded-xl bg-[#09111f] border border-white/10 text-xs sm:text-sm text-white focus:border-[#ffc107] focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label
                  htmlFor="admin-new-pw"
                  className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="admin-new-pw"
                    type={showNewPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                  >
                    {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-confirm-new-pw"
                  className="block text-[11px] font-bold text-slate-300 uppercase tracking-wide mb-1.5"
                >
                  Confirm New Password
                </label>
                <input
                  id="admin-confirm-new-pw"
                  type={showNewPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1526] border border-white/15 text-sm text-white focus:border-[#ffc107] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={pwBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#ffc107] text-[#0c1424] text-xs sm:text-sm font-extrabold hover:brightness-105 disabled:opacity-60 cursor-pointer"
              >
                {pwBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Change Password</span>
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
