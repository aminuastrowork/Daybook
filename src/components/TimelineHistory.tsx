import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Edit3, Search, ShieldAlert } from 'lucide-react';
import type { BlockerStatus, DailyUpdate, TimeEntry, WorkCategory } from '../types.ts';
import {
  formatDisplayDate,
  formatDurationMinutes,
  WORK_CATEGORIES,
} from '../lib/validation.ts';

interface TimelineHistoryProps {
  updates: DailyUpdate[];
  timeEntries: TimeEntry[];
  knownProjects: string[];
  onOpenDate: (date: string) => void;
}

function BlockerLabel({ status }: { status: BlockerStatus }) {
  if (status === 'blocked') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-400">
        <ShieldAlert className="w-3.5 h-3.5" />
        Blocked
      </span>
    );
  }
  if (status === 'monitoring') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400">
        <AlertTriangle className="w-3.5 h-3.5" />
        Monitoring
      </span>
    );
  }
  if (status === 'resolved') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Resolved
      </span>
    );
  }
  return <span className="text-xs text-slate-500">Clear</span>;
}

export function TimelineHistory({
  updates,
  timeEntries,
  knownProjects,
  onOpenDate,
}: TimelineHistoryProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<WorkCategory | 'all'>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [blockerFilter, setBlockerFilter] = useState<'all' | 'issues' | 'clear'>('all');

  const minutesByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of timeEntries) {
      map.set(e.date, (map.get(e.date) || 0) + e.durationMinutes);
    }
    return map;
  }, [timeEntries]);

  const filteredUpdates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return updates.filter((u) => {
      if (categoryFilter !== 'all' && u.focusArea !== categoryFilter) return false;
      if (projectFilter !== 'all') {
        if (projectFilter === '__untagged__') {
          if ((u.projectName || '').trim()) return false;
        } else if ((u.projectName || '').trim() !== projectFilter) {
          return false;
        }
      }
      if (
        blockerFilter === 'issues' &&
        u.blockerStatus !== 'blocked' &&
        u.blockerStatus !== 'monitoring'
      ) {
        return false;
      }
      if (
        blockerFilter === 'clear' &&
        (u.blockerStatus === 'blocked' || u.blockerStatus === 'monitoring')
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        u.date,
        u.focusArea,
        u.projectName || '',
        u.completedToday,
        u.currentlyWorkingOn,
        u.issuesOrBlockers,
        u.suggestionsOrDiscoveries,
        u.planForTomorrow,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [updates, searchQuery, categoryFilter, projectFilter, blockerFilter]);

  return (
    <div className="space-y-5">
      {/* Search & Filter Toolbar */}
      <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search updates, blockers, discoveries, or dates..."
            aria-label="Search daily updates"
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#121A2E] border border-slate-700/90 rounded-lg text-slate-100 placeholder:text-slate-500 focus:bg-[#141F36] focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter by project"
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

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as WorkCategory | 'all')}
            aria-label="Filter by focus area"
            className="px-3 py-2 text-xs font-medium bg-[#121A2E] border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-400/25 focus:border-sky-400"
          >
            <option value="all">All Focus Areas</option>
            {WORK_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 p-1 bg-[#121A2E] border border-slate-800 rounded-lg">
            {(
              [
                { value: 'all', label: 'All' },
                { value: 'issues', label: 'With Blockers' },
                { value: 'clear', label: 'Clear' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setBlockerFilter(opt.value)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  blockerFilter === opt.value
                    ? 'bg-sky-400/15 text-sky-300 border border-sky-400/30'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results List */}
      {filteredUpdates.length === 0 ? (
        <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl p-12 text-center">
          <p className="text-base font-medium text-slate-100 mb-1">No matching daily updates</p>
          <p className="text-sm text-slate-400 mb-5">
            {updates.length === 0
              ? 'Save your first Daily Technical Update to start building your engineering timeline.'
              : 'Try adjusting your search keywords or filters.'}
          </p>
          <button
            type="button"
            onClick={() => onOpenDate(new Date().toISOString().slice(0, 10))}
            className="px-4 py-2 text-sm font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors cursor-pointer"
          >
            Log Today&apos;s Update
          </button>
        </div>
      ) : (
        <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl divide-y divide-slate-800/80">
          {filteredUpdates.map((update) => {
            const dayMinutes = minutesByDate.get(update.date) || 0;
            return (
              <article key={update.id} className="p-6 hover:bg-slate-800/25 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <h3 className="text-base font-semibold text-slate-50 mr-1">
                      {formatDisplayDate(update.date)}
                    </h3>
                    <span aria-hidden="true">·</span>
                    <span>{update.focusArea}</span>
                    {update.projectName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-sky-300">{update.projectName}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-300">
                      <Clock className="w-3.5 h-3.5 text-slate-500" />
                      {formatDurationMinutes(dayMinutes)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <BlockerLabel status={update.blockerStatus} />
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenDate(update.date)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-sky-400" />
                    Open &amp; Edit
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 text-sm">
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-1">Completed today</p>
                    <p className="text-slate-200 whitespace-pre-line leading-relaxed">
                      {update.completedToday.trim() || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-1">Currently working on</p>
                    <p className="text-slate-200 whitespace-pre-line leading-relaxed">
                      {update.currentlyWorkingOn.trim() || '—'}
                    </p>
                  </div>
                  {(update.issuesOrBlockers.trim() || update.blockerStatus !== 'none') && (
                    <div>
                      <p className="text-xs font-medium text-slate-400 mb-1">Issues or blockers</p>
                      <p className="text-slate-200 whitespace-pre-line leading-relaxed">
                        {update.issuesOrBlockers.trim() || '—'}
                      </p>
                    </div>
                  )}
                  {update.suggestionsOrDiscoveries.trim() && (
                    <div>
                      <p className="text-xs font-medium text-slate-400 mb-1">
                        Suggestions or discoveries
                      </p>
                      <p className="text-slate-200 whitespace-pre-line leading-relaxed">
                        {update.suggestionsOrDiscoveries.trim()}
                      </p>
                    </div>
                  )}
                  {update.planForTomorrow.trim() && (
                    <div className="md:col-span-2 pt-3 border-t border-slate-800/70">
                      <p className="text-xs font-medium text-slate-400 mb-1">Plan for tomorrow</p>
                      <p className="text-slate-200 whitespace-pre-line leading-relaxed">
                        {update.planForTomorrow.trim()}
                      </p>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
