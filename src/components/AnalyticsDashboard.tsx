import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarCheck, Clock, Flame, SlidersHorizontal } from 'lucide-react';
import type { DailyUpdate, TimeEntry, UserProfile, WorkCategory } from '../types.ts';
import {
  addDaysISO,
  CATEGORY_COLORS,
  formatDurationMinutes,
  formatShortDate,
  getTodayISO,
  getWeekBounds,
  WORK_CATEGORIES,
} from '../lib/validation.ts';

interface AnalyticsDashboardProps {
  updates: DailyUpdate[];
  timeEntries: TimeEntry[];
  knownProjects: string[];
  profile: UserProfile;
  onUpdateTargets: (dailyHours: number, weeklyHours: number) => Promise<void>;
  onSelectDate: (date: string) => void;
}

export function AnalyticsDashboard({
  updates,
  timeEntries,
  knownProjects,
  profile,
  onUpdateTargets,
  onSelectDate,
}: AnalyticsDashboardProps) {
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [hoveredHeatmapDay, setHoveredHeatmapDay] = useState<string | null>(null);
  const [editingTargets, setEditingTargets] = useState(false);
  const [dailyInput, setDailyInput] = useState(String(profile.dailyTargetHours));
  const [weeklyInput, setWeeklyInput] = useState(String(profile.weeklyTargetHours));
  const [savingTargets, setSavingTargets] = useState(false);

  const todayISO = getTodayISO();
  const currentWeek = useMemo(() => getWeekBounds(todayISO), [todayISO]);

  const filteredEntries = useMemo(() => {
    if (projectFilter === 'all') return timeEntries;
    if (projectFilter === '__untagged__') {
      return timeEntries.filter((e) => !(e.projectName || '').trim());
    }
    return timeEntries.filter((e) => (e.projectName || '').trim() === projectFilter);
  }, [timeEntries, projectFilter]);

  const updatesByDate = useMemo(() => {
    const map = new Map<string, DailyUpdate>();
    for (const u of updates) map.set(u.date, u);
    return map;
  }, [updates]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, TimeEntry[]>();
    for (const e of filteredEntries) {
      const list = map.get(e.date) || [];
      list.push(e);
      map.set(e.date, list);
    }
    return map;
  }, [filteredEntries]);

  const weekMinutes = useMemo(() => {
    return timeEntries
      .filter((e) => e.date >= currentWeek.weekStart && e.date <= currentWeek.weekEnd)
      .reduce((acc, e) => acc + e.durationMinutes, 0);
  }, [timeEntries, currentWeek]);

  const weekUpdateCount = useMemo(() => {
    return updates.filter(
      (u) => u.date >= currentWeek.weekStart && u.date <= currentWeek.weekEnd,
    ).length;
  }, [updates, currentWeek]);

  const activeBlockersCount = useMemo(() => {
    return updates.filter(
      (u) => u.blockerStatus === 'blocked' || u.blockerStatus === 'monitoring',
    ).length;
  }, [updates]);

  const currentStreak = useMemo(() => {
    let streak = 0;
    let cursor = todayISO;
    if (!updatesByDate.has(cursor)) {
      cursor = addDaysISO(cursor, -1);
    }
    while (updatesByDate.has(cursor)) {
      streak++;
      cursor = addDaysISO(cursor, -1);
    }
    return streak;
  }, [updatesByDate, todayISO]);

  const chartDays = useMemo(() => {
    const list: string[] = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      list.push(addDaysISO(todayISO, -i));
    }
    return list;
  }, [rangeDays, todayISO]);

  const dayChartData = useMemo(() => {
    return chartDays.map((date) => {
      const entries = entriesByDate.get(date) || [];
      const byCat = new Map<WorkCategory, number>();
      let totalMinutes = 0;
      for (const e of entries) {
        totalMinutes += e.durationMinutes;
        byCat.set(e.category, (byCat.get(e.category) || 0) + e.durationMinutes);
      }
      return {
        date,
        totalMinutes,
        totalHours: totalMinutes / 60,
        byCat,
        hasUpdate: updatesByDate.has(date),
      };
    });
  }, [chartDays, entriesByDate, updatesByDate]);

  const maxChartHours = useMemo(() => {
    const peak = Math.max(
      profile.dailyTargetHours + 1,
      ...dayChartData.map((d) => d.totalHours),
      4,
    );
    return Math.ceil(peak);
  }, [dayChartData, profile.dailyTargetHours]);

  const categoryBreakdown = useMemo(() => {
    const startDate = chartDays[0];
    const totals = new Map<WorkCategory, number>();
    let grandTotal = 0;

    for (const cat of WORK_CATEGORIES) totals.set(cat, 0);
    for (const e of filteredEntries) {
      if (e.date >= startDate && e.date <= todayISO) {
        totals.set(e.category, (totals.get(e.category) || 0) + e.durationMinutes);
        grandTotal += e.durationMinutes;
      }
    }

    const items = WORK_CATEGORIES.map((cat) => ({
      category: cat,
      minutes: totals.get(cat) || 0,
      pct: grandTotal > 0 ? ((totals.get(cat) || 0) / grandTotal) * 100 : 0,
      color: CATEGORY_COLORS[cat],
    }))
      .filter((item) => item.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes);

    return { items, grandTotal };
  }, [chartDays, filteredEntries, todayISO]);

  const projectBreakdown = useMemo(() => {
    const startDate = chartDays[0];
    const totals = new Map<string, { minutes: number; sessions: number }>();
    let grandTotal = 0;

    for (const e of timeEntries) {
      if (e.date >= startDate && e.date <= todayISO) {
        const key = (e.projectName || '').trim() || 'Untagged';
        const prev = totals.get(key) || { minutes: 0, sessions: 0 };
        totals.set(key, {
          minutes: prev.minutes + e.durationMinutes,
          sessions: prev.sessions + 1,
        });
        grandTotal += e.durationMinutes;
      }
    }

    const items = Array.from(totals.entries())
      .map(([project, info]) => ({
        project,
        minutes: info.minutes,
        sessions: info.sessions,
        pct: grandTotal > 0 ? (info.minutes / grandTotal) * 100 : 0,
      }))
      .sort((a, b) => b.minutes - a.minutes);

    return { items, grandTotal };
  }, [chartDays, timeEntries, todayISO]);

  const heatmapWeeks = useMemo(() => {
    const totalDays = 84;
    const endDt = currentWeek.weekEnd;
    const days: { date: string; minutes: number; hasUpdate: boolean }[] = [];
    for (let i = totalDays - 1; i >= 0; i--) {
      const date = addDaysISO(endDt, -i);
      const mins = (entriesByDate.get(date) || []).reduce((acc, e) => acc + e.durationMinutes, 0);
      days.push({
        date,
        minutes: mins,
        hasUpdate: updatesByDate.has(date),
      });
    }
    const cols: typeof days[] = [];
    for (let i = 0; i < days.length; i += 7) {
      cols.push(days.slice(i, i + 7));
    }
    return cols;
  }, [currentWeek.weekEnd, entriesByDate, updatesByDate]);

  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTargets(true);
    try {
      await onUpdateTargets(Number(dailyInput) || 8, Number(weeklyInput) || 40);
      setEditingTargets(false);
    } finally {
      setSavingTargets(false);
    }
  };

  const hoveredDayObj = hoveredDay ? dayChartData.find((d) => d.date === hoveredDay) : null;

  const chartW = 720;
  const chartH = 220;
  const padL = 36;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const barSlotW = plotW / Math.max(1, dayChartData.length);
  const barW = Math.min(28, Math.max(8, barSlotW * 0.58));
  const targetY = padT + plotH - (profile.dailyTargetHours / maxChartHours) * plotH;

  const donutRadius = 56;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let donutOffset = 0;

  return (
    <div className="space-y-6">
      {/* Top 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Hours This Week</span>
            <Clock className="w-4 h-4 text-sky-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-50">
              {(weekMinutes / 60).toFixed(1)}h
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              / {profile.weeklyTargetHours}h goal
            </span>
          </div>
        </div>

        <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Weekly Updates</span>
            <CalendarCheck className="w-4 h-4 text-sky-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-50">
              {weekUpdateCount}
            </span>
            <span className="text-xs text-slate-400">logged this week</span>
          </div>
        </div>

        <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Current Streak</span>
            <Flame className="w-4 h-4 text-amber-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-50">
              {currentStreak}
            </span>
            <span className="text-xs text-slate-400">
              {currentStreak === 1 ? 'consecutive day' : 'consecutive days'}
            </span>
          </div>
        </div>

        <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Open Blockers</span>
            <AlertTriangle
              className={`w-4 h-4 ${activeBlockersCount > 0 ? 'text-amber-400' : 'text-slate-500'}`}
            />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-50">
              {activeBlockersCount}
            </span>
            <span className="text-xs text-slate-400">
              {activeBlockersCount === 0 ? 'all clear' : 'monitoring / blocked'}
            </span>
          </div>
        </div>
      </div>

      {/* Range Controls & Target Configuration */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0D1322]/95 border border-slate-800 rounded-xl px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-slate-400">Window</span>
          <div className="inline-flex items-center gap-1 p-1 bg-[#121A2E] border border-slate-800 rounded-lg">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setRangeDays(days)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  rangeDays === days
                    ? 'bg-sky-400/15 text-sky-300 border border-sky-400/30'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                Last {days} Days
              </button>
            ))}
          </div>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter analytics by project"
            className="px-3 py-1.5 text-xs font-medium bg-[#121A2E] border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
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

        {!editingTargets ? (
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <span className="font-mono tabular-nums">
              Targets: {profile.dailyTargetHours}h/day · {profile.weeklyTargetHours}h/wk
            </span>
            <button
              type="button"
              onClick={() => {
                setDailyInput(String(profile.dailyTargetHours));
                setWeeklyInput(String(profile.weeklyTargetHours));
                setEditingTargets(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              Edit Targets
            </button>
          </div>
        ) : (
          <form onSubmit={handleSaveTargets} className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-slate-300">
              Daily (h):
              <input
                type="number"
                min={1}
                max={16}
                step={0.5}
                value={dailyInput}
                onChange={(e) => setDailyInput(e.target.value)}
                className="w-16 px-2 py-1 bg-[#121A2E] border border-slate-700 rounded font-mono tabular-nums text-slate-100"
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-300">
              Weekly (h):
              <input
                type="number"
                min={1}
                max={80}
                step={1}
                value={weeklyInput}
                onChange={(e) => setWeeklyInput(e.target.value)}
                className="w-16 px-2 py-1 bg-[#121A2E] border border-slate-700 rounded font-mono tabular-nums text-slate-100"
              />
            </label>
            <button
              type="submit"
              disabled={savingTargets}
              className="px-3 py-1.5 font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 cursor-pointer"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditingTargets(false)}
              className="px-2 py-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              Cancel
            </button>
          </form>
        )}
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Stacked Daily Hours Chart */}
        <div className="lg:col-span-7 bg-[#0D1322]/95 border border-slate-800 rounded-xl p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-50">Daily Focus Hours</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Stacked by category against your {profile.dailyTargetHours}h daily target
              </p>
            </div>
            {hoveredDayObj ? (
              <div className="text-right text-xs">
                <p className="font-medium text-slate-100">{formatShortDate(hoveredDayObj.date)}</p>
                <p className="font-mono tabular-nums text-sky-300">
                  {formatDurationMinutes(hoveredDayObj.totalMinutes)}
                  {hoveredDayObj.hasUpdate ? ' · Update logged' : ''}
                </p>
              </div>
            ) : (
              <span className="text-xs text-slate-500">Hover or click a bar</span>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full h-auto min-w-[480px]"
              role="img"
              aria-label="Daily focus hours bar chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padT + plotH - ratio * plotH;
                const val = (ratio * maxChartHours).toFixed(0);
                return (
                  <g key={ratio}>
                    <line
                      x1={padL}
                      x2={chartW - padR}
                      y1={y}
                      y2={y}
                      stroke="#1E293B"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-500 text-[10px] font-mono"
                    >
                      {val}h
                    </text>
                  </g>
                );
              })}

              {/* Daily Target Line */}
              <line
                x1={padL}
                x2={chartW - padR}
                y1={targetY}
                y2={targetY}
                stroke="#475569"
                strokeWidth="1"
                strokeDasharray="4 4"
              />

              {/* Stacked Bars */}
              {dayChartData.map((day, idx) => {
                const cx = padL + idx * barSlotW + barSlotW / 2;
                const x = cx - barW / 2;
                let currentY = padT + plotH;

                const segments: { cat: WorkCategory; y: number; h: number; color: string }[] = [];
                for (const cat of WORK_CATEGORIES) {
                  const mins = day.byCat.get(cat) || 0;
                  if (mins <= 0) continue;
                  const segH = (mins / 60 / maxChartHours) * plotH;
                  currentY -= segH;
                  segments.push({
                    cat,
                    y: currentY,
                    h: segH,
                    color: CATEGORY_COLORS[cat],
                  });
                }

                const showXLabel =
                  rangeDays === 7 ||
                  idx === 0 ||
                  idx === dayChartData.length - 1 ||
                  idx % (rangeDays === 14 ? 2 : 5) === 0;

                return (
                  <g
                    key={day.date}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredDay(day.date)}
                    onMouseLeave={() => setHoveredDay(null)}
                    onClick={() => onSelectDate(day.date)}
                  >
                    <rect
                      x={padL + idx * barSlotW}
                      y={padT}
                      width={barSlotW}
                      height={plotH}
                      fill={hoveredDay === day.date ? 'rgba(30, 41, 59, 0.55)' : 'transparent'}
                    />
                    {segments.length === 0 ? (
                      <rect
                        x={x}
                        y={padT + plotH - 2}
                        width={barW}
                        height={2}
                        rx={1}
                        fill="#1E293B"
                      />
                    ) : (
                      segments.map((seg) => (
                        <rect
                          key={seg.cat}
                          x={x}
                          y={seg.y}
                          width={barW}
                          height={Math.max(1.5, seg.h)}
                          fill={seg.color}
                        />
                      ))
                    )}
                    {showXLabel && (
                      <text
                        x={cx}
                        y={chartH - 8}
                        textAnchor="middle"
                        className="fill-slate-400 text-[10px] font-mono"
                      >
                        {day.date.slice(5)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Category Breakdown Donut & Table */}
        <div className="lg:col-span-5 bg-[#0D1322]/95 border border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-50">Time by Workstream</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Distribution across the last {rangeDays} days
            </p>
          </div>

          {categoryBreakdown.items.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm text-slate-300">No time entries in this window yet.</p>
              <p className="text-xs text-slate-500 mt-1">
                Log focus sessions to visualize your workstream balance.
              </p>
            </div>
          ) : (
            <div className="mt-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-6">
              <div className="relative shrink-0">
                <svg width="144" height="144" viewBox="0 0 144 144">
                  <circle
                    cx="72"
                    cy="72"
                    r={donutRadius}
                    fill="none"
                    stroke="#1E293B"
                    strokeWidth="16"
                  />
                  {categoryBreakdown.items.map((item) => {
                    const segLen = (item.pct / 100) * donutCircumference;
                    const dashArray = `${segLen} ${donutCircumference - segLen}`;
                    const dashOffset = -donutOffset;
                    donutOffset += segLen;
                    return (
                      <circle
                        key={item.category}
                        cx="72"
                        cy="72"
                        r={donutRadius}
                        fill="none"
                        stroke={item.color}
                        strokeWidth="16"
                        strokeDasharray={dashArray}
                        strokeDashoffset={dashOffset}
                        transform="rotate(-90 72 72)"
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-base font-mono font-semibold tabular-nums text-slate-50">
                    {(categoryBreakdown.grandTotal / 60).toFixed(1)}h
                  </span>
                  <span className="text-[11px] text-slate-400">total</span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5">
                {categoryBreakdown.items.map((item) => (
                  <div key={item.category} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="text-slate-300 truncate">{item.category}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                      <span className="text-slate-100 font-medium">
                        {formatDurationMinutes(item.minutes)}
                      </span>
                      <span className="text-slate-500 w-9 text-right">
                        {Math.round(item.pct)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hours by Project / Repository */}
      <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-50">
              Hours by Project / Repository
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Logged time categorized by repository or project tag over the last {rangeDays} days
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {projectBreakdown.items.length} active{' '}
            {projectBreakdown.items.length === 1 ? 'project' : 'projects'}
          </span>
        </div>

        {projectBreakdown.items.length === 0 ? (
          <div className="py-8 text-center border-t border-slate-800/80">
            <p className="text-sm text-slate-300">No logged time entries in this window.</p>
            <p className="text-xs text-slate-500 mt-1">
              Tag a project or repository when starting the timer or logging manual time.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3.5 pt-3 border-t border-slate-800/80">
            {projectBreakdown.items.map((item) => (
              <div key={item.project} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-medium text-sky-300 truncate">
                    {item.project}
                  </span>
                  <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                    <span className="text-slate-400">
                      {item.sessions} {item.sessions === 1 ? 'session' : 'sessions'}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-slate-100 font-semibold">
                      {formatDurationMinutes(item.minutes)}
                    </span>
                    <span className="text-slate-500 w-9 text-right">
                      {Math.round(item.pct)}%
                    </span>
                  </div>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all duration-300"
                    style={{ width: `${Math.max(2, item.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 12-Week Activity & Update Consistency Heatmap */}
      <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-50">12-Week Activity Cadence</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Combines daily technical updates and logged focus hours across the past 12 weeks
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-400">
            {hoveredHeatmapDay ? (
              <span className="font-mono tabular-nums text-sky-300 font-medium">
                {hoveredHeatmapDay} ·{' '}
                {formatDurationMinutes(
                  (entriesByDate.get(hoveredHeatmapDay) || []).reduce(
                    (a, e) => a + e.durationMinutes,
                    0,
                  ),
                )}{' '}
                · {updatesByDate.has(hoveredHeatmapDay) ? 'Update logged' : 'No update'}
              </span>
            ) : (
              <div className="flex items-center gap-1.5">
                <span>Less</span>
                <span className="w-3 h-3 rounded-xs bg-[#121A2E] border border-slate-800" />
                <span className="w-3 h-3 rounded-xs bg-sky-950 border border-sky-900/60" />
                <span className="w-3 h-3 rounded-xs bg-sky-700" />
                <span className="w-3 h-3 rounded-xs bg-sky-500" />
                <span className="w-3 h-3 rounded-xs bg-sky-300" />
                <span>More</span>
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1.5">
            <div className="flex flex-col justify-between py-0.5 pr-2 text-[10px] font-mono text-slate-500">
              <span>Mon</span>
              <span>Wed</span>
              <span>Fri</span>
              <span>Sun</span>
            </div>
            {heatmapWeeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1.5">
                {week.map((cell) => {
                  const score = cell.minutes + (cell.hasUpdate ? 90 : 0);
                  let cellClass = 'bg-[#121A2E] border border-slate-800/90';
                  if (score >= 450) cellClass = 'bg-sky-300';
                  else if (score >= 300) cellClass = 'bg-sky-500';
                  else if (score >= 150) cellClass = 'bg-sky-700';
                  else if (score > 0) cellClass = 'bg-sky-950 border border-sky-900/60';

                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onMouseEnter={() => setHoveredHeatmapDay(cell.date)}
                      onMouseLeave={() => setHoveredHeatmapDay(null)}
                      onClick={() => onSelectDate(cell.date)}
                      title={`${cell.date}: ${formatDurationMinutes(cell.minutes)}`}
                      aria-label={`${cell.date}: ${formatDurationMinutes(cell.minutes)}`}
                      className={`w-4 h-4 rounded-xs transition-transform hover:scale-110 cursor-pointer ${cellClass}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
