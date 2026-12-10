import { useEffect, useState } from 'react';
import { Mail, Send, X } from 'lucide-react';
import type { DailyUpdate, TimeEntry } from '../types.ts';
import { formatDisplayDate, formatDurationMinutes, formatShortDate } from '../lib/validation.ts';
import { parseEmailList } from '../lib/gmailExport.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface EmailReportModalProps {
  open: boolean;
  mode: 'daily' | 'weekly';
  authorEmail: string;
  rangeStart: string;
  rangeEnd: string;
  projectLabel?: string;
  updates: DailyUpdate[];
  timeEntries: TimeEntry[];
  latestDocUrl?: string;
  hasToken: boolean;
  sending: boolean;
  onClose: () => void;
  onSend: (params: {
    to: string[];
    cc: string[];
    subject: string;
    introNote: string;
    includeDocLink: boolean;
  }) => Promise<void>;
}

const RECIPIENTS_STORAGE_KEY = 'astro_daylog_last_recipients_v1';

function loadSavedRecipients(): { to: string; cc: string } {
  try {
    const raw = window.localStorage.getItem(RECIPIENTS_STORAGE_KEY);
    if (!raw) return { to: '', cc: '' };
    const parsed = JSON.parse(raw) as { to?: unknown; cc?: unknown };
    return {
      to: typeof parsed.to === 'string' ? parsed.to : '',
      cc: typeof parsed.cc === 'string' ? parsed.cc : '',
    };
  } catch {
    return { to: '', cc: '' };
  }
}

function saveRecipients(to: string, cc: string): void {
  try {
    window.localStorage.setItem(RECIPIENTS_STORAGE_KEY, JSON.stringify({ to, cc }));
  } catch {
    // Ignore storage errors
  }
}

function buildDefaultSubject(
  mode: 'daily' | 'weekly',
  rangeStart: string,
  rangeEnd: string,
  projectLabel?: string,
): string {
  const base =
    mode === 'daily'
      ? `Daily Technical Update (${formatDisplayDate(rangeStart)})`
      : `Weekly Technical Update (${formatShortDate(rangeStart)} – ${formatShortDate(rangeEnd)})`;
  return projectLabel ? `${base} · ${projectLabel}` : base;
}

export function EmailReportModal({
  open,
  mode,
  authorEmail,
  rangeStart,
  rangeEnd,
  projectLabel,
  updates,
  timeEntries,
  latestDocUrl,
  hasToken,
  sending,
  onClose,
  onSend,
}: EmailReportModalProps) {
  const initialRecipients = loadSavedRecipients();
  const [toInput, setToInput] = useState(initialRecipients.to);
  const [ccInput, setCcInput] = useState(initialRecipients.cc);
  const [subject, setSubject] = useState(() =>
    buildDefaultSubject(mode, rangeStart, rangeEnd, projectLabel),
  );
  const [introNote, setIntroNote] = useState('');
  const [includeDocLink, setIncludeDocLink] = useState(Boolean(latestDocUrl));
  const [step, setStep] = useState<'compose' | 'confirm'>('compose');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const saved = loadSavedRecipients();
      if (!toInput && saved.to) setToInput(saved.to);
      if (!ccInput && saved.cc) setCcInput(saved.cc);
      setSubject(buildDefaultSubject(mode, rangeStart, rangeEnd, projectLabel));
      setIncludeDocLink(Boolean(latestDocUrl));
      setStep('compose');
      setErrorMsg(null);
    }
  }, [open, mode, rangeStart, rangeEnd, projectLabel, latestDocUrl]);

  if (!open) return null;

  const totalMinutes = timeEntries.reduce((acc, e) => acc + e.durationMinutes, 0);
  const parsedTo = parseEmailList(toInput);
  const parsedCc = parseEmailList(ccInput);

  const rangeLabel =
    mode === 'daily'
      ? formatDisplayDate(rangeStart)
      : `${formatShortDate(rangeStart)} – ${formatShortDate(rangeEnd)}`;

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (parsedTo.invalid.length > 0) {
      setErrorMsg(`Invalid recipient email: ${parsedTo.invalid.join(', ')}`);
      return;
    }
    if (parsedTo.valid.length === 0) {
      setErrorMsg('Please enter at least one recipient email address.');
      return;
    }
    if (parsedCc.invalid.length > 0) {
      setErrorMsg(`Invalid CC email: ${parsedCc.invalid.join(', ')}`);
      return;
    }
    if (!subject.trim()) {
      setErrorMsg('Please enter an email subject.');
      return;
    }
    setStep('confirm');
  };

  const handleConfirmSend = async () => {
    setErrorMsg(null);
    try {
      await onSend({
        to: parsedTo.valid,
        cc: parsedCc.valid,
        subject: subject.trim(),
        introNote: introNote.trim(),
        includeDocLink: Boolean(latestDocUrl && includeDocLink),
      });
      saveRecipients(parsedTo.valid.join(', '), parsedCc.valid.join(', '));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send email.');
      setStep('compose');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-report-title"
    >
      <div className="w-full max-w-lg bg-[#0D1322] border border-slate-800 rounded-xl shadow-2xl p-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <p className="text-xs text-slate-400">
              Gmail · {rangeLabel}
              {projectLabel ? ` · ${projectLabel}` : ''}
            </p>
            <h3 id="email-report-title" className="text-base font-semibold text-slate-50 mt-0.5">
              {step === 'compose'
                ? mode === 'daily'
                  ? 'Email Daily Technical Report'
                  : 'Email Weekly Technical Report'
                : 'Confirm Email Dispatch'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={sending}
            className="p-1 text-slate-400 hover:text-slate-200 rounded-md cursor-pointer"
            aria-label="Close email dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 'compose' ? (
          <form onSubmit={handleReview} className="mt-5 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="email-to" className="text-xs font-medium text-slate-300">
                  To (comma-separated)
                </label>
                {authorEmail && (
                  <button
                    type="button"
                    onClick={() => {
                      const existing = parsedTo.valid;
                      if (!existing.includes(authorEmail)) {
                        setToInput(
                          existing.length > 0 ? `${existing.join(', ')}, ${authorEmail}` : authorEmail,
                        );
                      }
                    }}
                    className="text-xs text-sky-400 hover:underline cursor-pointer"
                  >
                    Fill my email
                  </button>
                )}
              </div>
              <input
                id="email-to"
                type="text"
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
                placeholder="lead@company.com, manager@company.com"
                className="w-full px-3 py-2 text-sm bg-[#121A2E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
              />
            </div>

            <div>
              <label htmlFor="email-cc" className="block text-xs font-medium text-slate-300 mb-1">
                CC (optional)
              </label>
              <input
                id="email-cc"
                type="text"
                value={ccInput}
                onChange={(e) => setCcInput(e.target.value)}
                placeholder="team@company.com"
                className="w-full px-3 py-2 text-sm bg-[#121A2E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
              />
            </div>

            <div>
              <label
                htmlFor="email-subject"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Subject
              </label>
              <input
                id="email-subject"
                type="text"
                maxLength={180}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#121A2E] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
              />
            </div>

            <div>
              <label htmlFor="email-intro" className="block text-xs font-medium text-slate-300 mb-1">
                Intro Note (optional)
              </label>
              <textarea
                id="email-intro"
                rows={2}
                maxLength={1000}
                value={introNote}
                onChange={(e) => setIntroNote(e.target.value)}
                placeholder={
                  mode === 'daily'
                    ? 'Hi team, here is my daily technical progress update...'
                    : 'Hi team, here is my weekly technical progress summary...'
                }
                className="w-full px-3 py-2 text-sm bg-[#121A2E] border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400 resize-none"
              />
            </div>

            {latestDocUrl && (
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDocLink}
                  onChange={(e) => setIncludeDocLink(e.target.checked)}
                  className="rounded border-slate-600 bg-[#121A2E] text-sky-400 focus:ring-sky-400"
                />
                <span>
                  Include link to exported Google Doc for this {mode === 'daily' ? 'day' : 'week'}
                </span>
              </label>
            )}

            <div className="bg-[#121A2E] border border-slate-800 rounded-lg px-3.5 py-2.5 text-xs text-slate-300 font-mono tabular-nums">
              Includes {updates.length} daily {updates.length === 1 ? 'update' : 'updates'} ·{' '}
              {formatDurationMinutes(totalMinutes)} logged
              {projectLabel ? ` · ${projectLabel}` : ''}
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-200 bg-rose-950/50 border border-rose-800/70 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors cursor-pointer"
              >
                <Mail className="w-4 h-4" />
                Review &amp; Send
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-5 space-y-5">
            <p className="text-sm text-slate-300 leading-relaxed">
              Send this {mode} technical report from your Gmail account ({authorEmail}) to the
              recipients below?
            </p>

            <div className="bg-[#121A2E] border border-slate-800 rounded-lg p-4 space-y-2 text-xs">
              <div>
                <span className="font-semibold text-slate-300">To: </span>
                <span className="text-slate-100">{parsedTo.valid.join(', ')}</span>
              </div>
              {parsedCc.valid.length > 0 && (
                <div>
                  <span className="font-semibold text-slate-300">Cc: </span>
                  <span className="text-slate-100">{parsedCc.valid.join(', ')}</span>
                </div>
              )}
              <div>
                <span className="font-semibold text-slate-300">Subject: </span>
                <span className="text-slate-100">{subject}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-300">Content: </span>
                <span className="text-slate-100 font-mono tabular-nums">
                  {updates.length} {updates.length === 1 ? 'update' : 'updates'} ·{' '}
                  {formatDurationMinutes(totalMinutes)}
                  {projectLabel ? ` · ${projectLabel}` : ''}
                </span>
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-200 bg-rose-950/50 border border-rose-800/70 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setStep('compose')}
                disabled={sending}
                className="px-4 py-2 text-sm font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Back
              </button>
              {!hasToken ? (
                <GoogleSignInButton
                  onClick={handleConfirmSend}
                  disabled={sending}
                  label={sending ? 'Connecting & Sending...' : 'Connect Gmail & Send'}
                />
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmSend}
                  disabled={sending}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  {sending ? 'Sending Email...' : 'Confirm & Send Email'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
