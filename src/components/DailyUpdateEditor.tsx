import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  ListPlus,
  Mail,
  Save,
  Trash2,
} from 'lucide-react';
import type { BlockerStatus, DailyUpdate, DailyUpdateDraft, WorkCategory } from '../types.ts';
import {
  addDaysISO,
  BLOCKER_STATUSES,
  formatDisplayDate,
  getTodayISO,
  VALIDATION_LIMITS,
  WORK_CATEGORIES,
} from '../lib/validation.ts';

interface DailyUpdateEditorProps {
  selectedDate: string;
  onChangeDate: (date: string) => void;
  existingUpdate: DailyUpdate | undefined;
  previousUpdateWithPlan: DailyUpdate | undefined;
  knownProjects: string[];
  onSave: (draft: DailyUpdateDraft, existsAlready: boolean) => Promise<void>;
  onDelete: (updateId: string) => void | Promise<void>;
  onOpenDailyReport: (date: string) => void;
}

const EMPTY_DRAFT = (date: string): DailyUpdateDraft => ({
  date,
  completedToday: '',
  currentlyWorkingOn: '',
  issuesOrBlockers: '',
  blockerStatus: 'none',
  suggestionsOrDiscoveries: '',
  planForTomorrow: '',
  focusArea: 'Engineering',
  projectName: '',
});

export function DailyUpdateEditor({
  selectedDate,
  onChangeDate,
  existingUpdate,
  previousUpdateWithPlan,
  knownProjects,
  onSave,
  onDelete,
  onOpenDailyReport,
}: DailyUpdateEditorProps) {
  const [draft, setDraft] = useState<DailyUpdateDraft>(() =>
    existingUpdate
      ? {
          date: existingUpdate.date,
          completedToday: existingUpdate.completedToday,
          currentlyWorkingOn: existingUpdate.currentlyWorkingOn,
          issuesOrBlockers: existingUpdate.issuesOrBlockers,
          blockerStatus: existingUpdate.blockerStatus,
          suggestionsOrDiscoveries: existingUpdate.suggestionsOrDiscoveries,
          planForTomorrow: existingUpdate.planForTomorrow,
          focusArea: existingUpdate.focusArea,
          projectName: existingUpdate.projectName || '',
        }
      : EMPTY_DRAFT(selectedDate),
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (existingUpdate) {
      setDraft({
        date: existingUpdate.date,
        completedToday: existingUpdate.completedToday,
        currentlyWorkingOn: existingUpdate.currentlyWorkingOn,
        issuesOrBlockers: existingUpdate.issuesOrBlockers,
        blockerStatus: existingUpdate.blockerStatus,
        suggestionsOrDiscoveries: existingUpdate.suggestionsOrDiscoveries,
        planForTomorrow: existingUpdate.planForTomorrow,
        focusArea: existingUpdate.focusArea,
        projectName: existingUpdate.projectName || '',
      });
    } else {
      setDraft(EMPTY_DRAFT(selectedDate));
    }
    setSavedNotice(null);
    setErrorMsg(null);
  }, [selectedDate, existingUpdate]);

  const isDirty = existingUpdate
    ? draft.completedToday !== existingUpdate.completedToday ||
      draft.currentlyWorkingOn !== existingUpdate.currentlyWorkingOn ||
      draft.issuesOrBlockers !== existingUpdate.issuesOrBlockers ||
      draft.blockerStatus !== existingUpdate.blockerStatus ||
      draft.suggestionsOrDiscoveries !== existingUpdate.suggestionsOrDiscoveries ||
      draft.planForTomorrow !== existingUpdate.planForTomorrow ||
      draft.focusArea !== existingUpdate.focusArea ||
      draft.projectName !== (existingUpdate.projectName || '')
    : Boolean(
        draft.completedToday.trim() ||
          draft.currentlyWorkingOn.trim() ||
          draft.issuesOrBlockers.trim() ||
          draft.suggestionsOrDiscoveries.trim() ||
          draft.planForTomorrow.trim() ||
          draft.projectName.trim(),
      );

  const handleFieldChange = <K extends keyof DailyUpdateDraft>(
    key: K,
    value: DailyUpdateDraft[K],
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSavedNotice(null);
    setErrorMsg(null);
  };

  const appendBullet = (
    key:
      | 'completedToday'
      | 'currentlyWorkingOn'
      | 'issuesOrBlockers'
      | 'suggestionsOrDiscoveries'
      | 'planForTomorrow',
  ) => {
    setDraft((prev) => {
      const current = prev[key];
      const nextValue = current.trim().length === 0 ? '- ' : `${current.trimEnd()}\n- `;
      return { ...prev, [key]: nextValue.slice(0, VALIDATION_LIMITS.TEXT_FIELD_MAX) };
    });
  };

  const handlePullYesterdayPlan = () => {
    if (!previousUpdateWithPlan?.planForTomorrow.trim()) return;
    setDraft((prev) => {
      const existingText = prev.currentlyWorkingOn.trim();
      const imported = previousUpdateWithPlan.planForTomorrow.trim();
      const combined = existingText ? `${existingText}\n${imported}` : imported;
      return {
        ...prev,
        currentlyWorkingOn: combined.slice(0, VALIDATION_LIMITS.TEXT_FIELD_MAX),
      };
    });
    setSavedNotice(null);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSave(draft, Boolean(existingUpdate));
      setSavedNotice('Update saved');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save update.');
    } finally {
      setSaving(false);
    }
  };

  const todayISO = getTodayISO();

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-6 space-y-6"
    >
      {/* Header & Date Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <span>Daily Technical Update</span>
            <span aria-hidden="true">·</span>
            <span>{existingUpdate ? 'Saved entry' : 'New entry'}</span>
            {isDirty && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400 font-medium">Unsaved changes</span>
              </>
            )}
          </div>
          <h2 className="text-xl font-semibold text-slate-50 tracking-tight">
            {formatDisplayDate(selectedDate)}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center border border-slate-700/80 rounded-lg bg-[#121A2E] p-0.5">
            <button
              type="button"
              onClick={() => onChangeDate(addDaysISO(selectedDate, -1))}
              className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
              title="Previous day"
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <label className="relative flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-300 cursor-pointer">
              <Calendar className="w-3.5 h-3.5 text-sky-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) onChangeDate(e.target.value);
                }}
                className="bg-transparent text-xs font-mono text-slate-100 focus:outline-none cursor-pointer"
                aria-label="Update date"
              />
            </label>
            <button
              type="button"
              onClick={() => onChangeDate(addDaysISO(selectedDate, 1))}
              className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
              title="Next day"
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {selectedDate !== todayISO && (
            <button
              type="button"
              onClick={() => onChangeDate(todayISO)}
              className="px-3 py-2 text-xs font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Jump to Today
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenDailyReport(selectedDate)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5 text-sky-400" />
            Send Daily Report
          </button>
        </div>
      </div>

      {/* Project Tag, Focus Area & Blocker Status Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label
            htmlFor="update-project-input"
            className="block text-xs font-medium text-slate-400 mb-1.5"
          >
            Project / Repository
          </label>
          <input
            id="update-project-input"
            type="text"
            list="astro-known-projects"
            maxLength={VALIDATION_LIMITS.PROJECT_NAME_MAX}
            value={draft.projectName}
            onChange={(e) => handleFieldChange('projectName', e.target.value)}
            placeholder="e.g. astro-api, web-client"
            className="w-full px-3 py-2 text-sm font-mono bg-[#121A2E] border border-slate-700/90 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
          />
          <datalist id="astro-known-projects">
            {knownProjects.map((proj) => (
              <option key={proj} value={proj} />
            ))}
          </datalist>
        </div>

        <div>
          <label
            htmlFor="focus-area-select"
            className="block text-xs font-medium text-slate-400 mb-1.5"
          >
            Primary Focus Area
          </label>
          <select
            id="focus-area-select"
            value={draft.focusArea}
            onChange={(e) => handleFieldChange('focusArea', e.target.value as WorkCategory)}
            className="w-full px-3 py-2 text-sm bg-[#121A2E] border border-slate-700/90 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
          >
            {WORK_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="blocker-status-select"
            className="block text-xs font-medium text-slate-400 mb-1.5"
          >
            Blocker State
          </label>
          <select
            id="blocker-status-select"
            value={draft.blockerStatus}
            onChange={(e) => handleFieldChange('blockerStatus', e.target.value as BlockerStatus)}
            className="w-full px-3 py-2 text-sm bg-[#121A2E] border border-slate-700/90 rounded-lg text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
          >
            {BLOCKER_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label} — {status.description}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 1. Completed today */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label htmlFor="completed-today" className="text-sm font-medium text-slate-100">
            Completed today
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => appendBullet('completedToday')}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5" />
              Add bullet
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {draft.completedToday.length}/{VALIDATION_LIMITS.TEXT_FIELD_MAX}
            </span>
          </div>
        </div>
        <textarea
          id="completed-today"
          rows={3}
          maxLength={VALIDATION_LIMITS.TEXT_FIELD_MAX}
          value={draft.completedToday}
          onChange={(e) => handleFieldChange('completedToday', e.target.value)}
          placeholder="- Shipped webhook signature verification&#10;- Resolved unit test race condition in queue worker"
          className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-[#121A2E] border border-slate-700/90 rounded-lg text-slate-100 placeholder:text-slate-500 focus:bg-[#141F36] focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400 resize-y"
        />
      </div>

      {/* 2. Currently working on */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label htmlFor="currently-working-on" className="text-sm font-medium text-slate-100">
            Currently working on
          </label>
          <div className="flex items-center gap-3">
            {previousUpdateWithPlan?.planForTomorrow.trim() && (
              <button
                type="button"
                onClick={handlePullYesterdayPlan}
                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 font-medium transition-colors cursor-pointer"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                Pull plan from {previousUpdateWithPlan.date}
              </button>
            )}
            <button
              type="button"
              onClick={() => appendBullet('currentlyWorkingOn')}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5" />
              Add bullet
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {draft.currentlyWorkingOn.length}/{VALIDATION_LIMITS.TEXT_FIELD_MAX}
            </span>
          </div>
        </div>
        <textarea
          id="currently-working-on"
          rows={3}
          maxLength={VALIDATION_LIMITS.TEXT_FIELD_MAX}
          value={draft.currentlyWorkingOn}
          onChange={(e) => handleFieldChange('currentlyWorkingOn', e.target.value)}
          placeholder="- Implementing incremental cache invalidation across edge nodes"
          className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-[#121A2E] border border-slate-700/90 rounded-lg text-slate-100 placeholder:text-slate-500 focus:bg-[#141F36] focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400 resize-y"
        />
      </div>

      {/* 3. Issues or blockers */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label htmlFor="issues-or-blockers" className="text-sm font-medium text-slate-100">
            Issues or blockers
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => appendBullet('issuesOrBlockers')}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5" />
              Add bullet
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {draft.issuesOrBlockers.length}/{VALIDATION_LIMITS.TEXT_FIELD_MAX}
            </span>
          </div>
        </div>
        <textarea
          id="issues-or-blockers"
          rows={2}
          maxLength={VALIDATION_LIMITS.TEXT_FIELD_MAX}
          value={draft.issuesOrBlockers}
          onChange={(e) => {
            const val = e.target.value;
            setDraft((prev) => ({
              ...prev,
              issuesOrBlockers: val,
              blockerStatus:
                val.trim().length > 0 && prev.blockerStatus === 'none'
                  ? 'monitoring'
                  : val.trim().length === 0 && prev.blockerStatus === 'monitoring'
                    ? 'none'
                    : prev.blockerStatus,
            }));
            setSavedNotice(null);
          }}
          placeholder="None currently, or describe dependency / staging environment issues..."
          className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-[#121A2E] border border-slate-700/90 rounded-lg text-slate-100 placeholder:text-slate-500 focus:bg-[#141F36] focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400 resize-y"
        />
      </div>

      {/* 4. Suggestions or discoveries */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label
            htmlFor="suggestions-or-discoveries"
            className="text-sm font-medium text-slate-100"
          >
            Suggestions or discoveries
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => appendBullet('suggestionsOrDiscoveries')}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5" />
              Add bullet
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {draft.suggestionsOrDiscoveries.length}/{VALIDATION_LIMITS.TEXT_FIELD_MAX}
            </span>
          </div>
        </div>
        <textarea
          id="suggestions-or-discoveries"
          rows={2}
          maxLength={VALIDATION_LIMITS.TEXT_FIELD_MAX}
          value={draft.suggestionsOrDiscoveries}
          onChange={(e) => handleFieldChange('suggestionsOrDiscoveries', e.target.value)}
          placeholder="- Switching batch reads to single-field queries cut p95 latency by 38%..."
          className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-[#121A2E] border border-slate-700/90 rounded-lg text-slate-100 placeholder:text-slate-500 focus:bg-[#141F36] focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400 resize-y"
        />
      </div>

      {/* 5. Plan for tomorrow */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label htmlFor="plan-for-tomorrow" className="text-sm font-medium text-slate-100">
            Plan for tomorrow
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => appendBullet('planForTomorrow')}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5" />
              Add bullet
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {draft.planForTomorrow.length}/{VALIDATION_LIMITS.TEXT_FIELD_MAX}
            </span>
          </div>
        </div>
        <textarea
          id="plan-for-tomorrow"
          rows={3}
          maxLength={VALIDATION_LIMITS.TEXT_FIELD_MAX}
          value={draft.planForTomorrow}
          onChange={(e) => handleFieldChange('planForTomorrow', e.target.value)}
          placeholder="- Pair on database migration dry-run&#10;- Open PR for telemetry endpoint"
          className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-[#121A2E] border border-slate-700/90 rounded-lg text-slate-100 placeholder:text-slate-500 focus:bg-[#141F36] focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400 resize-y"
        />
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 text-sm text-rose-200 bg-rose-950/50 border border-rose-800/70 rounded-lg px-3.5 py-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800/80">
        <div className="flex items-center gap-3">
          {existingUpdate && (
            <button
              type="button"
              onClick={() => onDelete(existingUpdate.id)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 bg-[#121A2E] border border-rose-800/60 rounded-lg hover:bg-rose-950/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Entry
            </button>
          )}
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              {savedNotice}
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : existingUpdate ? 'Update Entry' : 'Save Daily Update'}
        </button>
      </div>
    </form>
  );
}
