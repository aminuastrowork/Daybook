import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileDown,
  FileText,
  Mail,
  Trash2,
} from 'lucide-react';
import type { DailyUpdate, ExportedReport, TimeEntry, WorkCategory } from '../types.ts';
import {
  addDaysISO,
  CATEGORY_COLORS,
  formatDisplayDate,
  formatDurationMinutes,
  formatShortDate,
  getTodayISO,
  getWeekBounds,
  WORK_CATEGORIES,
} from '../lib/validation.ts';
import { exportTechnicalReportPDF } from '../lib/pdfExport.ts';
import { exportTechnicalReportToGoogleDocs } from '../lib/googleDocsExport.ts';
import { sendTechnicalReportEmail } from '../lib/gmailExport.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { EmailReportModal } from './EmailReportModal.tsx';

interface WeeklyReportViewProps {
  authorName: string;
  authorEmail: string;
  updates: DailyUpdate[];
  timeEntries: TimeEntry[];
  exportedReports: ExportedReport[];
  knownProjects: string[];
  reportMode: 'daily' | 'weekly';
  onChangeReportMode: (mode: 'daily' | 'weekly') => void;
  reportAnchorDate: string;
  onChangeReportAnchorDate: (date: string) => void;
  hasDocsToken: boolean;
  onRequestDocsToken: () => Promise<string | null>;
  onInvalidateDocsToken: () => void;
  onRecordExportedReport: (input: {
    weekStart: string;
    weekEnd: string;
    title: string;
    documentId: string;
    documentUrl: string;
    totalHours: number;
    entryCount: number;
  }) => Promise<void>;
  onDeleteExportedReport: (reportId: string) => Promise<void>;
}

export function WeeklyReportView({
  authorName,
  authorEmail,
  updates,
  timeEntries,
  exportedReports,
  knownProjects,
  reportMode,
  onChangeReportMode,
  reportAnchorDate,
  onChangeReportAnchorDate,
  hasDocsToken,
  onRequestDocsToken,
  onInvalidateDocsToken,
  onRecordExportedReport,
  onDeleteExportedReport,
}: WeeklyReportViewProps) {
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingDocs, setExportingDocs] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    docUrl?: string;
  } | null>(null);
  const [reportToDelete, setReportToDelete] = useState<ExportedReport | null>(null);
  const [deletingReport, setDeletingReport] = useState(false);

  const week = useMemo(() => getWeekBounds(reportAnchorDate), [reportAnchorDate]);
  const rangeStart = reportMode === 'daily' ? reportAnchorDate : week.weekStart;
  const rangeEnd = reportMode === 'daily' ? reportAnchorDate : week.weekEnd;
  const projectLabel =
    projectFilter === 'all'
      ? undefined
      : projectFilter === '__untagged__'
        ? 'Untagged'
        : projectFilter;

  const periodUpdates = useMemo(() => {
    return updates
      .filter((u) => {
        if (u.date < rangeStart || u.date > rangeEnd) return false;
        const proj = (u.projectName || '').trim();
        if (projectFilter === '__untagged__') return !proj;
        if (projectFilter !== 'all') return proj === projectFilter;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [updates, rangeStart, rangeEnd, projectFilter]);

  const periodEntries = useMemo(() => {
    return timeEntries
      .filter((e) => {
        if (e.date < rangeStart || e.date > rangeEnd) return false;
        const proj = (e.projectName || '').trim();
        if (projectFilter === '__untagged__') return !proj;
        if (projectFilter !== 'all') return proj === projectFilter;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [timeEntries, rangeStart, rangeEnd, projectFilter]);

  const totalMinutes = useMemo(
    () => periodEntries.reduce((acc, e) => acc + e.durationMinutes, 0),
    [periodEntries],
  );

  const projectSummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of periodEntries) {
      const proj = (e.projectName || '').trim() || 'Untagged';
      map.set(proj, (map.get(proj) || 0) + e.durationMinutes);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [periodEntries]);

  const showProjectSummary =
    projectSummary.length > 0 &&
    !(projectSummary.length === 1 && projectSummary[0][0] === 'Untagged');

  const categorySummary = useMemo(() => {
    const map = new Map<WorkCategory, number>();
    for (const cat of WORK_CATEGORIES) map.set(cat, 0);
    for (const e of periodEntries) {
      map.set(e.category, (map.get(e.category) || 0) + e.durationMinutes);
    }
    return Array.from(map.entries())
      .filter(([, mins]) => mins > 0)
      .sort((a, b) => b[1] - a[1]);
  }, [periodEntries]);

  const handleExportPDF = () => {
    setExportingPdf(true);
    setStatusNotice(null);
    try {
      const fileName = exportTechnicalReportPDF({
        mode: reportMode,
        authorName,
        authorEmail,
        rangeStart,
        rangeEnd,
        projectLabel,
        updates: periodUpdates,
        timeEntries: periodEntries,
      });
      setStatusNotice({
        type: 'success',
        message: `Downloaded PDF report (${fileName}).`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'PDF export failed.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportGoogleDocs = async () => {
    setExportingDocs(true);
    setStatusNotice(null);
    try {
      const token = await onRequestDocsToken();
      if (!token) {
        setStatusNotice({
          type: 'error',
          message: 'Please connect Google Docs access to create the document.',
        });
        return;
      }

      const result = await exportTechnicalReportToGoogleDocs(token, {
        mode: reportMode,
        authorName,
        authorEmail,
        rangeStart,
        rangeEnd,
        projectLabel,
        updates: periodUpdates,
        timeEntries: periodEntries,
      });

      await onRecordExportedReport({
        weekStart: rangeStart,
        weekEnd: rangeEnd,
        title: result.title,
        documentId: result.documentId,
        documentUrl: result.documentUrl,
        totalHours: totalMinutes / 60,
        entryCount: periodUpdates.length,
      });

      setStatusNotice({
        type: 'success',
        message: `Created Google Doc "${result.title}".`,
        docUrl: result.documentUrl,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Docs export failed.';
      if (msg.includes('(401)')) {
        onInvalidateDocsToken();
        setStatusNotice({
          type: 'error',
          message: 'Your Google Docs session expired. Please reconnect and try exporting again.',
        });
      } else {
        setStatusNotice({
          type: 'error',
          message: msg,
        });
      }
    } finally {
      setExportingDocs(false);
    }
  };

  const latestPeriodDocUrl = useMemo(() => {
    const match = exportedReports.find(
      (r) => r.weekStart === rangeStart && r.weekEnd === rangeEnd,
    );
    return match?.documentUrl;
  }, [exportedReports, rangeStart, rangeEnd]);

  const handleSendReportEmail = async (params: {
    to: string[];
    cc: string[];
    subject: string;
    introNote: string;
    includeDocLink: boolean;
  }) => {
    setSendingEmail(true);
    setStatusNotice(null);
    try {
      const token = await onRequestDocsToken();
      if (!token) {
        throw new Error('Please connect your Google account to send via Gmail.');
      }

      await sendTechnicalReportEmail(token, {
        mode: reportMode,
        to: params.to,
        cc: params.cc,
        subject: params.subject,
        introNote: params.introNote,
        authorName,
        authorEmail,
        rangeStart,
        rangeEnd,
        projectLabel,
        updates: periodUpdates,
        timeEntries: periodEntries,
        googleDocUrl: params.includeDocLink ? latestPeriodDocUrl : undefined,
      });

      setEmailModalOpen(false);
      setStatusNotice({
        type: 'success',
        message: `${reportMode === 'daily' ? 'Daily' : 'Weekly'} report emailed to ${params.to.join(', ')}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send email.';
      if (msg.includes('(401)') || msg.includes('(403)')) {
        onInvalidateDocsToken();
        throw new Error('Gmail permission or session expired. Please reconnect and confirm again.');
      }
      throw err;
    } finally {
      setSendingEmail(false);
    }
  };

  const confirmDeleteReport = async () => {
    if (!reportToDelete) return;
    setDeletingReport(true);
    try {
      await onDeleteExportedReport(reportToDelete.id);
      setReportToDelete(null);
    } finally {
      setDeletingReport(false);
    }
  };

  const stepDays = reportMode === 'daily' ? 1 : 7;

  return (
    <div className="space-y-6">
      {/* Mode, Range, Project Filter & Export Actions */}
      <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-6 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Daily vs Weekly Mode Switcher */}
            <div className="inline-flex border border-slate-800 rounded-lg bg-[#121A2E] p-0.5">
              <button
                type="button"
                onClick={() => onChangeReportMode('daily')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  reportMode === 'daily'
                    ? 'bg-sky-400/15 text-sky-300 border border-sky-400/30'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                Daily Report
              </button>
              <button
                type="button"
                onClick={() => onChangeReportMode('weekly')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  reportMode === 'weekly'
                    ? 'bg-sky-400/15 text-sky-300 border border-sky-400/30'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                Weekly Report
              </button>
            </div>

            {/* Date / Week Range Navigator */}
            <div className="inline-flex items-center border border-slate-700/80 rounded-lg bg-[#121A2E] p-0.5">
              <button
                type="button"
                onClick={() => onChangeReportAnchorDate(addDaysISO(reportAnchorDate, -stepDays))}
                className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                aria-label={reportMode === 'daily' ? 'Previous day' : 'Previous week'}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {reportMode === 'daily' ? (
                <input
                  type="date"
                  value={reportAnchorDate}
                  onChange={(e) => {
                    if (e.target.value) onChangeReportAnchorDate(e.target.value);
                  }}
                  aria-label="Report date"
                  className="px-2.5 py-1 text-sm font-medium text-slate-100 bg-transparent font-mono tabular-nums focus:outline-none cursor-pointer"
                />
              ) : (
                <span className="px-3 py-1.5 text-sm font-medium text-slate-100 font-mono tabular-nums whitespace-nowrap">
                  {formatShortDate(week.weekStart)} – {formatShortDate(week.weekEnd)}
                </span>
              )}
              <button
                type="button"
                onClick={() => onChangeReportAnchorDate(addDaysISO(reportAnchorDate, stepDays))}
                className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                aria-label={reportMode === 'daily' ? 'Next day' : 'Next week'}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onChangeReportAnchorDate(getTodayISO())}
              className="px-3 py-2 text-xs font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {reportMode === 'daily' ? 'Today' : 'This Week'}
            </button>

            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              aria-label="Filter report by project"
              className="px-3 py-2 text-xs font-medium bg-[#121A2E] border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
            >
              <option value="all">All Projects</option>
              {knownProjects.map((proj) => (
                <option key={proj} value={proj}>
                  {proj}
                </option>
              ))}
              <option value="__untagged__">Untagged</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={exportingPdf}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <FileDown className="w-4 h-4 text-sky-400" />
              {exportingPdf ? 'Generating PDF...' : 'Export PDF'}
            </button>

            <button
              type="button"
              onClick={() => setEmailModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mail className="w-4 h-4" />
              {reportMode === 'daily' ? 'Send Daily Email' : 'Email Report'}
            </button>

            {!hasDocsToken ? (
              <GoogleSignInButton
                onClick={handleExportGoogleDocs}
                disabled={exportingDocs}
                label={exportingDocs ? 'Connecting & Exporting...' : 'Connect & Export to Google Docs'}
              />
            ) : (
              <button
                type="button"
                onClick={handleExportGoogleDocs}
                disabled={exportingDocs}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <FileText className="w-4 h-4 text-sky-400" />
                {exportingDocs ? 'Creating Google Doc...' : 'Export to Google Docs'}
              </button>
            )}
          </div>
        </div>
      </div>

      {statusNotice && (
        <div
          className={`rounded-xl border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm ${
            statusNotice.type === 'success'
              ? 'bg-emerald-950/50 border-emerald-800/70 text-emerald-200'
              : 'bg-rose-950/50 border-rose-800/70 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusNotice.message}</span>
          </div>
          {statusNotice.docUrl && (
            <a
              href={statusNotice.docUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-sky-300 underline underline-offset-2 hover:opacity-80"
            >
              Open in Google Docs
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Compiled Report Preview + Google Docs Export History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Document Preview */}
        <div className="lg:col-span-8 bg-[#0D1322]/95 border border-slate-800 rounded-xl p-8 space-y-6">
          <div className="pb-5 border-b border-slate-800">
            <p className="text-xs text-slate-400 mb-1">
              AstroDaylogBook ·{' '}
              {reportMode === 'daily'
                ? `Daily Technical Update Report · ${rangeStart}`
                : `Weekly Technical Update Report · ${rangeStart} to ${rangeEnd}`}
              {projectLabel ? ` · Project: ${projectLabel}` : ''}
            </p>
            <h2 className="text-2xl font-semibold text-slate-50 tracking-tight">
              {reportMode === 'daily'
                ? formatDisplayDate(rangeStart)
                : `${formatShortDate(rangeStart)} – ${formatDisplayDate(rangeEnd)}`}
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              {authorName} · {authorEmail}
            </p>
          </div>

          {/* Summary Row */}
          <div className="grid grid-cols-3 gap-4 py-4 border-b border-slate-800/80">
            <div>
              <p className="text-xs text-slate-400">Total Logged Time</p>
              <p className="text-lg font-mono font-semibold tabular-nums text-slate-50 mt-0.5">
                {formatDurationMinutes(totalMinutes)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">
                {reportMode === 'daily' ? 'Daily Update' : 'Daily Updates'}
              </p>
              <p className="text-lg font-mono font-semibold tabular-nums text-slate-50 mt-0.5">
                {reportMode === 'daily'
                  ? periodUpdates.length > 0
                    ? 'Logged'
                    : 'Not logged'
                  : `${periodUpdates.length} / 7 days`}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Time Sessions</p>
              <p className="text-lg font-mono font-semibold tabular-nums text-slate-50 mt-0.5">
                {periodEntries.length} logged
              </p>
            </div>
          </div>

          {/* Project Summary */}
          {showProjectSummary && (
            <div className="space-y-2.5 pb-5 border-b border-slate-800/80">
              <h3 className="text-sm font-semibold text-slate-100">
                Time by Project / Repository
              </h3>
              <div className="space-y-2">
                {projectSummary.map(([proj, mins]) => {
                  const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
                  return (
                    <div key={proj} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-sky-300 font-medium">{proj}</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {formatDurationMinutes(mins)} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full bg-sky-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Category Summary */}
          {categorySummary.length > 0 && (
            <div className="space-y-2.5 pb-5 border-b border-slate-800/80">
              <h3 className="text-sm font-semibold text-slate-100">Time by Category</h3>
              <div className="space-y-2">
                {categorySummary.map(([cat, mins]) => {
                  const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-medium">{cat}</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {formatDurationMinutes(mins)} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: CATEGORY_COLORS[cat],
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Technical Updates Chronological List */}
          <div className="space-y-6">
            <h3 className="text-sm font-semibold text-slate-100">Technical Updates</h3>
            {periodUpdates.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center bg-[#121A2E] rounded-lg border border-slate-800">
                No technical updates logged for this {reportMode === 'daily' ? 'date' : 'week'}
                {projectLabel ? ` under ${projectLabel}` : ''}.
              </p>
            ) : (
              <div className="space-y-6 divide-y divide-slate-800/80">
                {periodUpdates.map((u) => {
                  const dayMins = periodEntries
                    .filter((e) => e.date === u.date)
                    .reduce((acc, e) => acc + e.durationMinutes, 0);
                  return (
                    <div key={u.id} className="pt-5 first:pt-0 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold text-slate-50">
                          {formatDisplayDate(u.date)}
                        </h4>
                        <span className="text-xs font-mono tabular-nums text-slate-400">
                          {u.projectName?.trim() ? (
                            <span className="text-sky-300 font-medium">
                              {u.projectName.trim()} ·{' '}
                            </span>
                          ) : null}
                          {u.focusArea} · {formatDurationMinutes(dayMins)}
                        </span>
                      </div>
                      <div className="space-y-2.5 text-sm">
                        <div>
                          <span className="text-xs font-semibold text-slate-400">
                            Completed today:{' '}
                          </span>
                          <span className="text-slate-200 whitespace-pre-line">
                            {u.completedToday.trim() || 'None logged'}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs font-semibold text-slate-400">
                            Currently working on:{' '}
                          </span>
                          <span className="text-slate-200 whitespace-pre-line">
                            {u.currentlyWorkingOn.trim() || 'None logged'}
                          </span>
                        </div>
                        {(u.issuesOrBlockers.trim() || u.blockerStatus !== 'none') && (
                          <div>
                            <span className="text-xs font-semibold text-slate-400">
                              Issues or blockers ({u.blockerStatus}):{' '}
                            </span>
                            <span className="text-slate-200 whitespace-pre-line">
                              {u.issuesOrBlockers.trim() || 'None logged'}
                            </span>
                          </div>
                        )}
                        {u.suggestionsOrDiscoveries.trim() && (
                          <div>
                            <span className="text-xs font-semibold text-slate-400">
                              Suggestions or discoveries:{' '}
                            </span>
                            <span className="text-slate-200 whitespace-pre-line">
                              {u.suggestionsOrDiscoveries.trim()}
                            </span>
                          </div>
                        )}
                        <div>
                          <span className="text-xs font-semibold text-slate-400">
                            Plan for tomorrow:{' '}
                          </span>
                          <span className="text-slate-200 whitespace-pre-line">
                            {u.planForTomorrow.trim() || 'None logged'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Time Log Breakdown */}
          {periodEntries.length > 0 && (
            <div className="pt-5 border-t border-slate-800/80 space-y-3">
              <h3 className="text-sm font-semibold text-slate-100">Time Log Entries</h3>
              <div className="divide-y divide-slate-800/80">
                {periodEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="py-2 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-slate-500 mr-2">{entry.date}</span>
                      <span className="font-medium text-slate-200">{entry.task}</span>
                      <span className="text-slate-400 ml-2">
                        {entry.projectName?.trim() ? (
                          <span className="font-mono text-sky-300">
                            {entry.projectName.trim()} ·{' '}
                          </span>
                        ) : null}
                        {entry.category}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums font-medium text-slate-100 shrink-0">
                      {formatDurationMinutes(entry.durationMinutes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Exported Google Docs History */}
        <div className="lg:col-span-4 bg-[#0D1322]/95 border border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-50">Google Docs Exports</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Saved links to daily and weekly reports generated in Google Docs
            </p>
          </div>

          {exportedReports.length === 0 ? (
            <div className="py-8 text-center border-t border-slate-800/80">
              <FileText className="w-5 h-5 text-slate-600 mx-auto mb-2" />
              <p className="text-sm text-slate-300">No Google Docs exported yet.</p>
              <p className="text-xs text-slate-500 mt-1">
                Export any day or week to create a formatted document in your Google Docs.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 border-t border-slate-800/80">
              {exportedReports.map((rep) => (
                <div key={rep.id} className="py-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <a
                      href={rep.documentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium text-sky-400 hover:underline inline-flex items-center gap-1 break-words"
                    >
                      <span>{rep.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    <p className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                      {rep.entryCount} updates · {rep.totalHours.toFixed(1)}h
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReportToDelete(rep)}
                    className="p-1.5 text-slate-500 hover:text-rose-400 rounded transition-colors shrink-0 cursor-pointer"
                    title="Remove export record"
                    aria-label={`Remove ${rep.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <EmailReportModal
        open={emailModalOpen}
        mode={reportMode}
        authorEmail={authorEmail}
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        projectLabel={projectLabel}
        updates={periodUpdates}
        timeEntries={periodEntries}
        latestDocUrl={latestPeriodDocUrl}
        hasToken={hasDocsToken}
        sending={sendingEmail}
        onClose={() => setEmailModalOpen(false)}
        onSend={handleSendReportEmail}
      />

      <ConfirmDialog
        open={Boolean(reportToDelete)}
        title="Remove Export Record"
        description={
          reportToDelete
            ? `Remove "${reportToDelete.title}" from your AstroDaylogBook history? This only removes the saved link in AstroDaylogBook; your Google Doc remains in your Google Drive.`
            : ''
        }
        confirmLabel="Remove Record"
        tone="danger"
        busy={deletingReport}
        onConfirm={confirmDeleteReport}
        onCancel={() => setReportToDelete(null)}
      />
    </div>
  );
}
