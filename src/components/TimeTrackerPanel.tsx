import { useEffect, useState } from 'react';
import { Clock, Pause, Play, Plus, Square, Trash2 } from 'lucide-react';
import type { ActiveTimerState, TimeEntry, WorkCategory } from '../types.ts';
import {
  CATEGORY_COLORS,
  formatDurationMinutes,
  formatTimerHMS,
  VALIDATION_LIMITS,
  WORK_CATEGORIES,
} from '../lib/validation.ts';

interface TimeTrackerPanelProps {
  selectedDate: string;
  dailyTargetHours: number;
  dayEntries: TimeEntry[];
  timerState: ActiveTimerState;
  onStartTimer: (task: string, category: WorkCategory) => void;
  onPauseTimer: () => void;
  onResumeTimer: () => void;
  onStopAndLogTimer: () => Promise<void>;
  onUpdateTimerMeta: (task: string, category: WorkCategory) => void;
  onAddManualEntry: (input: {
    date: string;
    task: string;
    category: WorkCategory;
    durationMinutes: number;
  }) => Promise<void>;
  onDeleteEntry: (entryId: string) => Promise<void>;
}

export function TimeTrackerPanel({
  selectedDate,
  dailyTargetHours,
  dayEntries,
  timerState,
  onStartTimer,
  onPauseTimer,
  onResumeTimer,
  onStopAndLogTimer,
  onUpdateTimerMeta,
  onAddManualEntry,
  onDeleteEntry,
}: TimeTrackerPanelProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualTask, setManualTask] = useState('');
  const [manualCategory, setManualCategory] = useState<WorkCategory>('Engineering');
  const [manualHours, setManualHours] = useState('1');
  const [manualMinutes, setManualMinutes] = useState('0');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!timerState.isRunning) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [timerState.isRunning]);

  const elapsedMs = timerState.isRunning
    ? timerState.accumulatedMs + Math.max(0, nowMs - timerState.startedAtMs)
    : timerState.accumulatedMs;

  const hasActiveSession = timerState.isRunning || timerState.accumulatedMs > 0;
  const totalDayMinutes = dayEntries.reduce((acc, e) => acc + e.durationMinutes, 0);
  const targetMinutes = dailyTargetHours * 60;
  const progressPct = Math.min(100, Math.round((totalDayMinutes / Math.max(1, targetMinutes)) * 100));

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = Math.max(0, parseInt(manualHours || '0', 10) || 0);
    const m = Math.max(0, parseInt(manualMinutes || '0', 10) || 0);
    const total = h * 60 + m;

    if (!manualTask.trim()) {
      setErrorMsg('Enter a task description.');
      return;
    }
    if (total < 1 || total > VALIDATION_LIMITS.MAX_DURATION_MINUTES) {
      setErrorMsg('Duration must be between 1 minute and 24 hours.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onAddManualEntry({
        date: selectedDate,
        task: manualTask.trim(),
        category: manualCategory,
        durationMinutes: total,
      });
      setManualTask('');
      setManualHours('1');
      setManualMinutes('0');
      setShowManualForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save time entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStopClick = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onStopAndLogTimer();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to log timer session.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Focus Timer Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <p className="text-xs text-slate-500">Live Focus Timer</p>
            <h3 className="text-base font-semibold text-slate-900">Track Work Session</h3>
          </div>
          <div className="text-right">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
              {formatTimerHMS(elapsedMs)}
            </span>
          </div>
        </div>

        <div className="space-y-3">
          <input
            type="text"
            maxLength={VALIDATION_LIMITS.TASK_MAX}
            value={timerState.task}
            onChange={(e) => onUpdateTimerMeta(e.target.value, timerState.category)}
            placeholder="What are you working on right now?"
            aria-label="Active timer task"
            className="w-full px-3.5 py-2 text-sm bg-slate-50/70 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={timerState.category}
              onChange={(e) => onUpdateTimerMeta(timerState.task, e.target.value as WorkCategory)}
              aria-label="Active timer category"
              className="flex-1 min-w-[140px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              {WORK_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {!hasActiveSession ? (
              <button
                type="button"
                onClick={() =>
                  onStartTimer(timerState.task.trim() || 'Focused engineering work', timerState.category)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Start Timer
              </button>
            ) : (
              <div className="flex items-center gap-2">
                {timerState.isRunning ? (
                  <button
                    type="button"
                    onClick={onPauseTimer}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onResumeTimer}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-900 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleStopClick}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop &amp; Log
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Day Time Log Summary & Entries */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <p className="text-xs text-slate-500">Time Logged · {selectedDate}</p>
            <div className="flex items-baseline gap-2">
              <span className="text-xl font-mono font-semibold tabular-nums text-slate-900">
                {formatDurationMinutes(totalDayMinutes)}
              </span>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                / {dailyTargetHours}h target ({progressPct}%)
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowManualForm((prev) => !prev);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Time
          </button>
        </div>

        {/* Daily target bar */}
        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-5">
          <div
            className="h-full bg-blue-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Manual Time Entry Form */}
        {showManualForm && (
          <form
            onSubmit={handleManualSubmit}
            className="mb-5 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
          >
            <div>
              <label htmlFor="manual-task" className="block text-xs font-medium text-slate-600 mb-1">
                Task / Activity
              </label>
              <input
                id="manual-task"
                type="text"
                maxLength={VALIDATION_LIMITS.TASK_MAX}
                value={manualTask}
                onChange={(e) => setManualTask(e.target.value)}
                placeholder="Code review for API gateway PR"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label
                  htmlFor="manual-category"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Category
                </label>
                <select
                  id="manual-category"
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value as WorkCategory)}
                  className="w-full px-2.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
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
                  htmlFor="manual-hours"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Hours
                </label>
                <input
                  id="manual-hours"
                  type="number"
                  min={0}
                  max={24}
                  value={manualHours}
                  onChange={(e) => setManualHours(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="manual-minutes"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Minutes
                </label>
                <input
                  id="manual-minutes"
                  type="number"
                  min={0}
                  max={59}
                  value={manualMinutes}
                  onChange={(e) => setManualMinutes(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
            </div>

            {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowManualForm(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Adding...' : 'Add Entry'}
              </button>
            </div>
          </form>
        )}

        {/* Time Entries Table */}
        {dayEntries.length === 0 ? (
          <div className="py-8 text-center border-t border-slate-100">
            <Clock className="w-5 h-5 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-600">No time blocks logged for this date.</p>
            <p className="text-xs text-slate-400 mt-0.5">
              Start the live timer above or add a manual entry.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {dayEntries.map((entry) => (
              <div
                key={entry.id}
                className="py-2.5 flex items-center justify-between gap-3 text-sm hover:bg-slate-50/70 px-1 rounded transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-slate-900 font-medium truncate">{entry.task}</p>
                  <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                    <span
                      className="inline-block w-2 h-2 rounded-sm shrink-0"
                      style={{ backgroundColor: CATEGORY_COLORS[entry.category] }}
                      aria-hidden="true"
                    />
                    <span>{entry.category}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-xs font-medium tabular-nums text-slate-700">
                    {formatDurationMinutes(entry.durationMinutes)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                    title="Delete time entry"
                    aria-label={`Delete ${entry.task}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
