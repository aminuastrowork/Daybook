import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileDown,
  FileText,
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
import { exportWeeklyReportPDF } from '../lib/pdfExport.ts';
import { exportWeeklyReportToGoogleDocs } from '../lib/googleDocsExport.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface WeeklyReportViewProps {
  authorName: string;
  authorEmail: string;
  updates: DailyUpdate[];
  timeEntries: TimeEntry[];
  exportedReports: ExportedReport[];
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
  hasDocsToken,
  onRequestDocsToken,
  onInvalidateDocsToken,
  onRecordExportedReport,
  onDeleteExportedReport,
}: WeeklyReportViewProps) {
  const [anchorDate, setAnchorDate] = useState(() => getTodayISO());
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingDocs, setExportingDocs] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error';
    message: string;
    docUrl?: string;
  } | null>(null);
  const [reportToDelete, setReportToDelete] = useState<ExportedReport | null>(null);
  const [deletingReport, setDeletingReport] = useState(false);

  const week = useMemo(() => getWeekBounds(anchorDate), [anchorDate]);

  const weekUpdates = useMemo(() => {
    return updates
      .filter((u) => u.date >= week.weekStart && u.date <= week.weekEnd)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [updates, week]);

  const weekEntries = useMemo(() => {
    return timeEntries
      .filter((e) => e.date >= week.weekStart && e.date <= week.weekEnd)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [timeEntries, week]);

  const totalMinutes = useMemo(
    () => weekEntries.reduce((acc, e) => acc + e.durationMinutes, 0),
    [weekEntries],
  );

  const categorySummary = useMemo(() => {
    const map = new Map<WorkCategory, number>();
    for (const cat of WORK_CATEGORIES) map.set(cat, 0);
    for (const e of weekEntries) {
      map.set(e.category, (map.get(e.category) || 0) + e.durationMinutes);
    }
    return Array.from(map.entries())
      .filter(([, mins]) => mins > 0)
      .sort((a, b) => b[1] - a[1]);
  }, [weekEntries]);

  const handleExportPDF = () => {
    setExportingPdf(true);
    setStatusNotice(null);
    try {
      const fileName = exportWeeklyReportPDF({
        authorName,
        authorEmail,
        weekStart: week.weekStart,
        weekEnd: week.weekEnd,
        updates: weekUpdates,
        timeEntries: weekEntries,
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

      const result = await exportWeeklyReportToGoogleDocs(token, {
        authorName,
        authorEmail,
        weekStart: week.weekStart,
        weekEnd: week.weekEnd,
        updates: weekUpdates,
        timeEntries: weekEntries,
      });

      await onRecordExportedReport({
        weekStart: week.weekStart,
        weekEnd: week.weekEnd,
        title: result.title,
        documentId: result.documentId,
        documentUrl: result.documentUrl,
        totalHours: totalMinutes / 60,
        entryCount: weekUpdates.length,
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

  return (
    <div className="space-y-6">
      {/* Week Controls & Export Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setAnchorDate(addDaysISO(anchorDate, -7))}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors cursor-pointer"
              aria-label="Previous week"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 py-1.5 text-sm font-medium text-slate-900 font-mono tabular-nums whitespace-nowrap">
              {formatShortDate(week.weekStart)} – {formatShortDate(week.weekEnd)}
            </span>
            <button
              type="button"
              onClick={() => setAnchorDate(addDaysISO(anchorDate, 7))}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors cursor-pointer"
              aria-label="Next week"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAnchorDate(getTodayISO())}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            This Week
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={exportingPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <FileDown className="w-4 h-4" />
            {exportingPdf ? 'Generating PDF...' : 'Export PDF'}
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
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <FileText className="w-4 h-4" />
              {exportingDocs ? 'Creating Google Doc...' : 'Export to Google Docs'}
            </button>
          )}
        </div>
      </div>

      {statusNotice && (
        <div
          className={`rounded-xl border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm ${
            statusNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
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
              className="inline-flex items-center gap-1.5 font-medium underline underline-offset-2 hover:opacity-80"
            >
              Open in Google Docs
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Compiled Weekly Report Preview + Export History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Document Preview */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="pb-5 border-b border-slate-200">
            <p className="text-xs text-slate-500 mb-1">
              Weekly Technical Update Report · {week.weekStart} to {week.weekEnd}
            </p>
            <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
              {formatShortDate(week.weekStart)} – {formatDisplayDate(week.weekEnd)}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {authorName} · {authorEmail}
            </p>
          </div>

          {/* Summary Row */}
          <div className="grid grid-cols-3 gap-4 py-4 border-b border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Total Logged Time</p>
              <p className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {formatDurationMinutes(totalMinutes)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Daily Updates</p>
              <p className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {weekUpdates.length} / 7 days
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Time Sessions</p>
              <p className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {weekEntries.length} logged
              </p>
            </div>
          </div>

          {/* Category Summary */}
          {categorySummary.length > 0 && (
            <div className="space-y-2.5 pb-5 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">Time by Category</h3>
              <div className="space-y-2">
                {categorySummary.map(([cat, mins]) => {
                  const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-700 font-medium">{cat}</span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {formatDurationMinutes(mins)} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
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

          {/* Daily Updates Chronological List */}
          <div className="space-y-6">
            <h3 className="text-sm font-semibold text-slate-900">Daily Technical Updates</h3>
            {weekUpdates.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center bg-slate-50 rounded-lg border border-slate-100">
                No daily technical updates logged during this week.
              </p>
            ) : (
              <div className="space-y-6 divide-y divide-slate-100">
                {weekUpdates.map((u) => {
                  const dayMins = weekEntries
                    .filter((e) => e.date === u.date)
                    .reduce((acc, e) => acc + e.durationMinutes, 0);
                  return (
                    <div key={u.id} className="pt-5 first:pt-0 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold text-slate-900">
                          {formatDisplayDate(u.date)}
                        </h4>
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {u.focusArea} · {formatDurationMinutes(dayMins)}
                        </span>
                      </div>
                      <div className="space-y-2.5 text-sm">
                        <div>
                          <span className="text-xs font-semibold text-slate-600">
                            Completed today:{' '}
                          </span>
                          <span className="text-slate-800 whitespace-pre-line">
                            {u.completedToday.trim() || 'None logged'}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs font-semibold text-slate-600">
                            Currently working on:{' '}
                          </span>
                          <span className="text-slate-800 whitespace-pre-line">
                            {u.currentlyWorkingOn.trim() || 'None logged'}
                          </span>
                        </div>
                        {(u.issuesOrBlockers.trim() || u.blockerStatus !== 'none') && (
                          <div>
                            <span className="text-xs font-semibold text-slate-600">
                              Issues or blockers ({u.blockerStatus}):{' '}
                            </span>
                            <span className="text-slate-800 whitespace-pre-line">
                              {u.issuesOrBlockers.trim() || 'None logged'}
                            </span>
                          </div>
                        )}
                        {u.suggestionsOrDiscoveries.trim() && (
                          <div>
                            <span className="text-xs font-semibold text-slate-600">
                              Suggestions or discoveries:{' '}
                            </span>
                            <span className="text-slate-800 whitespace-pre-line">
                              {u.suggestionsOrDiscoveries.trim()}
                            </span>
                          </div>
                        )}
                        <div>
                          <span className="text-xs font-semibold text-slate-600">
                            Plan for tomorrow:{' '}
                          </span>
                          <span className="text-slate-800 whitespace-pre-line">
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
        </div>

        {/* Exported Google Docs History */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Google Docs Exports</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Saved links to weekly reports generated in Google Docs
            </p>
          </div>

          {exportedReports.length === 0 ? (
            <div className="py-8 text-center border-t border-slate-100">
              <FileText className="w-5 h-5 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-600">No Google Docs exported yet.</p>
              <p className="text-xs text-slate-400 mt-1">
                Export any week to create a formatted document in your Google Docs.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {exportedReports.map((rep) => (
                <div key={rep.id} className="py-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <a
                      href={rep.documentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium text-blue-700 hover:underline inline-flex items-center gap-1 break-words"
                    >
                      <span>{rep.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                      {rep.entryCount} updates · {rep.totalHours.toFixed(1)}h
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReportToDelete(rep)}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors shrink-0 cursor-pointer"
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

      <ConfirmDialog
        open={Boolean(reportToDelete)}
        title="Remove Export Record"
        description={
          reportToDelete
            ? `Remove "${reportToDelete.title}" from your Daybook history? This only removes the saved link in Daybook; your Google Doc remains in your Google Drive.`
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
