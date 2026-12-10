import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  History,
  LogOut,
  Menu,
  NotebookPen,
  X,
} from 'lucide-react';
import type {
  ActiveTimerState,
  DailyUpdate,
  DailyUpdateDraft,
  ExportedReport,
  TimeEntry,
  UserProfile,
  WorkCategory,
} from './types.ts';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  logout,
  subscribeToAuth,
} from './lib/firebase.ts';
import {
  createTimeEntry,
  deleteDailyUpdate,
  deleteExportedReport,
  deleteTimeEntry,
  ensureUserProfile,
  fetchDailyUpdates,
  fetchExportedReports,
  fetchTimeEntries,
  recordExportedReport,
  saveDailyUpdate,
  updateUserTargets,
} from './lib/firestoreService.ts';
import {
  addDaysISO,
  formatDurationMinutes,
  formatTimerHMS,
  getTodayISO,
  getWeekBounds,
} from './lib/validation.ts';
import { DailyUpdateEditor } from './components/DailyUpdateEditor.tsx';
import { TimeTrackerPanel } from './components/TimeTrackerPanel.tsx';
import { AnalyticsDashboard } from './components/AnalyticsDashboard.tsx';
import { TimelineHistory } from './components/TimelineHistory.tsx';
import { WeeklyReportView } from './components/WeeklyReportView.tsx';
import { GoogleSignInButton } from './components/GoogleSignInButton.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';

type NavTab = 'today' | 'timeline' | 'analytics' | 'reports';

const TIMER_STORAGE_KEY = 'astro_daylog_active_timer_v1';

const DEFAULT_TIMER: ActiveTimerState = {
  task: '',
  category: 'Engineering',
  projectName: '',
  startedAtMs: 0,
  accumulatedMs: 0,
  isRunning: false,
};

function AstroOrbitMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className="w-4 h-4 text-sky-400 shrink-0"
      aria-hidden="true"
    >
      <ellipse
        cx="12"
        cy="12"
        rx="9.5"
        ry="4.2"
        transform="rotate(-28 12 12)"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeOpacity="0.7"
      />
      <path
        d="M12 4.5L13.45 10.55L19.5 12L13.45 13.45L12 19.5L10.55 13.45L4.5 12L10.55 10.55L12 4.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function loadSavedTimer(): ActiveTimerState {
  try {
    const raw =
      window.localStorage.getItem(TIMER_STORAGE_KEY) ||
      window.localStorage.getItem('daybook_active_timer_v1');
    if (!raw) return DEFAULT_TIMER;
    const parsed = JSON.parse(raw) as Partial<ActiveTimerState>;
    return {
      task: typeof parsed.task === 'string' ? parsed.task : '',
      category: (parsed.category as WorkCategory) || 'Engineering',
      projectName: typeof parsed.projectName === 'string' ? parsed.projectName : '',
      startedAtMs: typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : 0,
      accumulatedMs: typeof parsed.accumulatedMs === 'number' ? parsed.accumulatedMs : 0,
      isRunning: Boolean(parsed.isRunning),
    };
  } catch {
    return DEFAULT_TIMER;
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [hasDocsToken, setHasDocsToken] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => getTodayISO());
  const [reportMode, setReportMode] = useState<'daily' | 'weekly'>('daily');
  const [reportAnchorDate, setReportAnchorDate] = useState(() => getTodayISO());

  const [loadingData, setLoadingData] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [updates, setUpdates] = useState<DailyUpdate[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [exportedReports, setExportedReports] = useState<ExportedReport[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);

  const [timerState, setTimerState] = useState<ActiveTimerState>(() => loadSavedTimer());
  const [sidebarTick, setSidebarTick] = useState(() => Date.now());
  const [pendingDeleteUpdateId, setPendingDeleteUpdateId] = useState<string | null>(null);
  const [deletingUpdate, setDeletingUpdate] = useState(false);

  // Persist timer state locally so running stopwatch survives refresh
  useEffect(() => {
    try {
      window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timerState));
    } catch {
      // Ignore storage quota errors
    }
  }, [timerState]);

  // Tick sidebar mini-timer readout when running
  useEffect(() => {
    if (!timerState.isRunning) return;
    setSidebarTick(Date.now());
    const id = window.setInterval(() => setSidebarTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timerState.isRunning]);

  const loadWorkspaceData = useCallback(async (currentUser: User) => {
    setLoadingData(true);
    setDataError(null);
    try {
      const [userProf, userUpdates, userEntries, userReports] = await Promise.all([
        ensureUserProfile(currentUser),
        fetchDailyUpdates(currentUser.uid),
        fetchTimeEntries(currentUser.uid),
        fetchExportedReports(currentUser.uid),
      ]);
      setProfile(userProf);
      setUpdates(userUpdates);
      setTimeEntries(userEntries);
      setExportedReports(userReports);
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : 'Unable to load workspace records from Firestore.',
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToAuth((firebaseUser, tokenPresent) => {
      setUser(firebaseUser);
      setHasDocsToken(tokenPresent);
      setAuthReady(true);

      if (firebaseUser) {
        void loadWorkspaceData(firebaseUser);
      } else {
        setProfile(null);
        setUpdates([]);
        setTimeEntries([]);
        setExportedReports([]);
      }
    });
    return unsubscribe;
  }, [loadWorkspaceData]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setHasDocsToken(Boolean(result.accessToken));
      await loadWorkspaceData(result.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRequestDocsToken = async (): Promise<string | null> => {
    const existing = getAccessToken();
    if (existing) return existing;

    const result = await googleSignIn();
    setUser(result.user);
    setHasDocsToken(Boolean(result.accessToken));
    return result.accessToken;
  };

  const handleInvalidateDocsToken = () => {
    clearAccessToken();
    setHasDocsToken(false);
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setHasDocsToken(false);
    setProfile(null);
  };

  // Daily Update Handlers
  const selectedUpdate = useMemo(
    () => updates.find((u) => u.date === selectedDate),
    [updates, selectedDate],
  );

  const previousUpdateWithPlan = useMemo(() => {
    const yesterday = addDaysISO(selectedDate, -1);
    const exactYesterday = updates.find(
      (u) => u.date === yesterday && u.planForTomorrow.trim().length > 0,
    );
    if (exactYesterday) return exactYesterday;
    return updates.find((u) => u.date < selectedDate && u.planForTomorrow.trim().length > 0);
  }, [updates, selectedDate]);

  const handleSaveDailyUpdate = async (draft: DailyUpdateDraft, existsAlready: boolean) => {
    if (!user) return;
    await saveDailyUpdate(user.uid, draft, existsAlready);
    const refreshed = await fetchDailyUpdates(user.uid);
    setUpdates(refreshed);
  };

  const confirmDeleteDailyUpdate = async () => {
    if (!user || !pendingDeleteUpdateId) return;
    setDeletingUpdate(true);
    try {
      await deleteDailyUpdate(pendingDeleteUpdateId);
      setUpdates((prev) => prev.filter((u) => u.id !== pendingDeleteUpdateId));
      setPendingDeleteUpdateId(null);
    } finally {
      setDeletingUpdate(false);
    }
  };

  const knownProjects = useMemo(() => {
    const set = new Set<string>();
    for (const u of updates) {
      const p = (u.projectName || '').trim();
      if (p) set.add(p);
    }
    for (const e of timeEntries) {
      const p = (e.projectName || '').trim();
      if (p) set.add(p);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [updates, timeEntries]);

  // Time Tracking Handlers
  const dayEntries = useMemo(
    () => timeEntries.filter((e) => e.date === selectedDate),
    [timeEntries, selectedDate],
  );

  const handleStartTimer = (task: string, category: WorkCategory, projectName: string) => {
    setTimerState({
      task,
      category,
      projectName,
      startedAtMs: Date.now(),
      accumulatedMs: 0,
      isRunning: true,
    });
  };

  const handlePauseTimer = () => {
    setTimerState((prev) => {
      if (!prev.isRunning) return prev;
      return {
        ...prev,
        accumulatedMs: prev.accumulatedMs + Math.max(0, Date.now() - prev.startedAtMs),
        isRunning: false,
      };
    });
  };

  const handleResumeTimer = () => {
    setTimerState((prev) => ({
      ...prev,
      startedAtMs: Date.now(),
      isRunning: true,
    }));
  };

  const handleUpdateTimerMeta = (task: string, category: WorkCategory, projectName: string) => {
    setTimerState((prev) => ({ ...prev, task, category, projectName }));
  };

  const handleStopAndLogTimer = async () => {
    if (!user) return;
    const totalMs = timerState.isRunning
      ? timerState.accumulatedMs + Math.max(0, Date.now() - timerState.startedAtMs)
      : timerState.accumulatedMs;
    const durationMinutes = Math.max(1, Math.round(totalMs / 60000));
    const endIso = new Date().toISOString();
    const startIso = new Date(Date.now() - totalMs).toISOString();

    const created = await createTimeEntry(user.uid, {
      date: selectedDate,
      task: timerState.task.trim() || 'Focused engineering work',
      category: timerState.category,
      projectName: timerState.projectName.trim(),
      durationMinutes,
      startedAt: startIso,
      endedAt: endIso,
    });

    setTimeEntries((prev) => [created, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
    setTimerState({
      ...DEFAULT_TIMER,
      category: timerState.category,
      projectName: timerState.projectName,
    });
  };

  const handleAddManualEntry = async (input: {
    date: string;
    task: string;
    category: WorkCategory;
    projectName: string;
    durationMinutes: number;
  }) => {
    if (!user) return;
    const created = await createTimeEntry(user.uid, input);
    setTimeEntries((prev) => [created, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
  };

  const handleDeleteTimeEntry = async (entryId: string) => {
    await deleteTimeEntry(entryId);
    setTimeEntries((prev) => prev.filter((e) => e.id !== entryId));
  };

  const handleUpdateTargets = async (dailyHours: number, weeklyHours: number) => {
    if (!user) return;
    await updateUserTargets(user.uid, dailyHours, weeklyHours);
    setProfile((prev) =>
      prev ? { ...prev, dailyTargetHours: dailyHours, weeklyTargetHours: weeklyHours } : prev,
    );
  };

  const handleRecordExportedReport = async (input: {
    weekStart: string;
    weekEnd: string;
    title: string;
    documentId: string;
    documentUrl: string;
    totalHours: number;
    entryCount: number;
  }) => {
    if (!user) return;
    const created = await recordExportedReport(user.uid, input);
    setExportedReports((prev) => [created, ...prev]);
  };

  const handleDeleteExportedReport = async (reportId: string) => {
    await deleteExportedReport(reportId);
    setExportedReports((prev) => prev.filter((r) => r.id !== reportId));
  };

  const todayISO = getTodayISO();
  const currentWeek = useMemo(() => getWeekBounds(todayISO), [todayISO]);
  const thisWeekMinutes = useMemo(
    () =>
      timeEntries
        .filter((e) => e.date >= currentWeek.weekStart && e.date <= currentWeek.weekEnd)
        .reduce((acc, e) => acc + e.durationMinutes, 0),
    [timeEntries, currentWeek],
  );
  const thisWeekUpdatesCount = useMemo(
    () =>
      updates.filter((u) => u.date >= currentWeek.weekStart && u.date <= currentWeek.weekEnd)
        .length,
    [updates, currentWeek],
  );

  const navItems: { id: NavTab; label: string; icon: typeof NotebookPen }[] = [
    { id: 'today', label: "Today's Update", icon: NotebookPen },
    { id: 'timeline', label: 'Timeline & Logs', icon: History },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
  ];

  const activeNavTitle = navItems.find((item) => item.id === activeTab)?.label || "Today's Update";

  const handleOpenDailyReport = (date: string) => {
    setReportMode('daily');
    setReportAnchorDate(date);
    setActiveTab('reports');
  };

  // 1. Initial Auth Resolving Skeleton
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-[#0D1322] border border-slate-800 rounded-xl p-8 space-y-4">
          <div className="h-5 w-32 bg-slate-800 rounded animate-pulse" />
          <div className="h-4 w-full bg-slate-800/70 rounded animate-pulse" />
          <div className="h-4 w-3/4 bg-slate-800/70 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  // 2. Signed-Out Landing & Auth Gate
  if (!user) {
    return (
      <div className="min-h-screen flex flex-col">
        <header className="bg-[#0D1322]/90 backdrop-blur-sm border-b border-slate-800 px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
          <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
            <AstroOrbitMark />
            AstroDaylogBook
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <GoogleSignInButton onClick={handleSignIn} disabled={authBusy} />
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-10 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-medium text-sky-400">
              Engineering Flight Log · Project Time Tracking · Daily &amp; Weekly Reports
            </p>
            <h1 className="text-4xl lg:text-5xl font-semibold text-slate-50 tracking-tight leading-[1.12] [text-wrap:balance]">
              Daily technical updates and project time tracking, calibrated for clarity.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-xl">
              Capture what you completed, what is in progress, blockers, discoveries, and
              tomorrow&apos;s plan in AstroDaylogBook. Tag hours by repository or project, track
              progress cadence, and send daily or weekly reports via Gmail, PDF, or Google Docs.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <GoogleSignInButton
                onClick={handleSignIn}
                disabled={authBusy}
                label={authBusy ? 'Signing in...' : 'Sign in with Google'}
              />
              <span className="text-xs text-slate-400">
                Syncs across devices and connects Gmail &amp; Google Docs
              </span>
            </div>

            {authError && (
              <p className="text-sm text-rose-200 bg-rose-950/50 border border-rose-800/70 rounded-lg px-4 py-2.5">
                {authError}
              </p>
            )}
          </div>

          <div className="lg:col-span-6 relative">
            {/* Subtle orbital horizon rings behind the sample log card */}
            <svg
              viewBox="0 0 500 420"
              fill="none"
              className="absolute -inset-8 w-[calc(100%+4rem)] h-[calc(100%+4rem)] pointer-events-none opacity-45"
              aria-hidden="true"
            >
              <circle cx="250" cy="210" r="190" stroke="#1E293B" strokeWidth="1" strokeDasharray="3 6" />
              <ellipse
                cx="250"
                cy="210"
                rx="235"
                ry="120"
                transform="rotate(-18 250 210)"
                stroke="#38BDF8"
                strokeOpacity="0.24"
                strokeWidth="1"
              />
              <circle cx="448" cy="146" r="3" fill="#38BDF8" fillOpacity="0.7" />
              <circle cx="54" cy="272" r="2" fill="#818CF8" fillOpacity="0.7" />
            </svg>

            <div className="relative bg-[#0D1322]/95 border border-slate-800 rounded-xl p-6 lg:p-8 space-y-5">
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div>
                  <p className="text-xs text-sky-400">Sample Entry · astro-core</p>
                  <h2 className="text-base font-semibold text-slate-50">Daily Technical Update</h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">{todayISO}</span>
              </div>

              <div className="space-y-3.5 text-sm">
                <div>
                  <p className="text-xs font-medium text-slate-400 mb-0.5">Completed today</p>
                  <p className="text-slate-200">
                    Finalized OAuth token refresh flow and reduced query latency across daily logs.
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-400 mb-0.5">Currently working on</p>
                  <p className="text-slate-200">
                    Building automated daily &amp; weekly PDF, Gmail, and Google Docs report export.
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-400 mb-0.5">Issues or blockers</p>
                  <p className="text-slate-200">Waiting on staging webhook credentials from DevOps.</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-400 mb-0.5">
                    Suggestions or discoveries
                  </p>
                  <p className="text-slate-200">
                    Client-side sorting on scoped queries removed composite index overhead.
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-400 mb-0.5">Plan for tomorrow</p>
                  <p className="text-slate-200">
                    Run integration verification and dispatch daily engineering summary.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const effectiveProfile: UserProfile = profile || {
    uid: user.uid,
    displayName: user.displayName || user.email?.split('@')[0] || 'Engineer',
    email: user.email || '',
    dailyTargetHours: 8,
    weeklyTargetHours: 40,
  };

  const sidebarElapsedMs = timerState.isRunning
    ? timerState.accumulatedMs + Math.max(0, sidebarTick - timerState.startedAtMs)
    : timerState.accumulatedMs;

  return (
    <div className="min-h-screen flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/70 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0D1322] border-r border-slate-800 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0">
              <AstroOrbitMark />
              AstroDaylogBook
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-400 hover:text-slate-100"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1" aria-label="Workspace views">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-sky-400/15 text-sky-300 border border-sky-400/30'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Running Timer Compact Sidebar Readout */}
          {(timerState.isRunning || timerState.accumulatedMs > 0) && (
            <div className="mx-3 mt-4 p-3.5 bg-[#121A2E] border border-slate-800 rounded-lg space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{timerState.isRunning ? 'Timer running' : 'Timer paused'}</span>
                <Clock className="w-3.5 h-3.5 text-sky-400" />
              </div>
              <p className="text-lg font-mono font-semibold tabular-nums text-sky-300">
                {formatTimerHMS(sidebarElapsedMs)}
              </p>
              <p className="text-xs text-slate-300 truncate">
                {timerState.projectName.trim() ? `${timerState.projectName.trim()} · ` : ''}
                {timerState.task.trim() || timerState.category}
              </p>
            </div>
          )}
        </div>

        {/* Account & Google Docs State */}
        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-100 truncate">
              {effectiveProfile.displayName}
            </p>
            <p className="text-xs text-slate-400 truncate">{effectiveProfile.email}</p>
            <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
              <CheckCircle2
                className={`w-3.5 h-3.5 shrink-0 ${
                  hasDocsToken ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
              <span>{hasDocsToken ? 'Docs & Gmail connected' : 'Docs & Gmail ready'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-[#121A2E] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb / Title — 1 Primary Action */}
        <header className="bg-[#0D1322]/90 backdrop-blur-sm border-b border-slate-800 px-6 lg:px-8 py-4 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-slate-100 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 font-medium hidden sm:inline">AstroDaylogBook</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-50 truncate">{activeNavTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'reports' ? (
              <button
                type="button"
                onClick={() => handleOpenDailyReport(selectedDate)}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Send Daily Report
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(todayISO);
                  setActiveTab('today');
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Today&apos;s Log
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-6 lg:px-8 py-6 space-y-6">
          {dataError && (
            <div className="bg-rose-950/50 border border-rose-800/70 text-rose-200 text-sm rounded-xl px-4 py-3">
              {dataError}
            </div>
          )}

          {loadingData ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-[#0D1322] border border-slate-800 rounded-xl p-6 space-y-4">
                <div className="h-6 w-48 bg-slate-800 rounded animate-pulse" />
                <div className="h-24 w-full bg-slate-800/60 rounded animate-pulse" />
                <div className="h-24 w-full bg-slate-800/60 rounded animate-pulse" />
                <div className="h-24 w-full bg-slate-800/60 rounded animate-pulse" />
              </div>
              <div className="lg:col-span-5 bg-[#0D1322] border border-slate-800 rounded-xl p-6 space-y-4">
                <div className="h-6 w-36 bg-slate-800 rounded animate-pulse" />
                <div className="h-28 w-full bg-slate-800/60 rounded animate-pulse" />
                <div className="h-36 w-full bg-slate-800/60 rounded animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'today' && (
                <div className="space-y-6">
                  {/* Compact Weekly Summary Strip */}
                  <div className="bg-[#0D1322]/95 border border-slate-800 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="flex flex-wrap items-center gap-4 text-slate-300">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-100">
                        <CalendarDays className="w-4 h-4 text-sky-400" />
                        Current Week ({currentWeek.weekStart} to {currentWeek.weekEnd})
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatDurationMinutes(thisWeekMinutes)} /{' '}
                        {effectiveProfile.weeklyTargetHours}h logged
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        {thisWeekUpdatesCount} daily{' '}
                        {thisWeekUpdatesCount === 1 ? 'update' : 'updates'} saved
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTab('analytics')}
                      className="text-sky-400 hover:underline font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      View Progress Analytics
                    </button>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                    <div className="xl:col-span-7">
                      <DailyUpdateEditor
                        selectedDate={selectedDate}
                        onChangeDate={setSelectedDate}
                        existingUpdate={selectedUpdate}
                        previousUpdateWithPlan={previousUpdateWithPlan}
                        knownProjects={knownProjects}
                        onSave={handleSaveDailyUpdate}
                        onDelete={(id) => setPendingDeleteUpdateId(id)}
                        onOpenDailyReport={handleOpenDailyReport}
                      />
                    </div>

                    <div className="xl:col-span-5">
                      <TimeTrackerPanel
                        selectedDate={selectedDate}
                        dailyTargetHours={effectiveProfile.dailyTargetHours}
                        dayEntries={dayEntries}
                        knownProjects={knownProjects}
                        timerState={timerState}
                        onStartTimer={handleStartTimer}
                        onPauseTimer={handlePauseTimer}
                        onResumeTimer={handleResumeTimer}
                        onStopAndLogTimer={handleStopAndLogTimer}
                        onUpdateTimerMeta={handleUpdateTimerMeta}
                        onAddManualEntry={handleAddManualEntry}
                        onDeleteEntry={handleDeleteTimeEntry}
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'timeline' && (
                <TimelineHistory
                  updates={updates}
                  timeEntries={timeEntries}
                  knownProjects={knownProjects}
                  onOpenDate={(date) => {
                    setSelectedDate(date);
                    setActiveTab('today');
                  }}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsDashboard
                  updates={updates}
                  timeEntries={timeEntries}
                  knownProjects={knownProjects}
                  profile={effectiveProfile}
                  onUpdateTargets={handleUpdateTargets}
                  onSelectDate={(date) => {
                    setSelectedDate(date);
                    setActiveTab('today');
                  }}
                />
              )}

              {activeTab === 'reports' && (
                <WeeklyReportView
                  authorName={effectiveProfile.displayName}
                  authorEmail={effectiveProfile.email}
                  updates={updates}
                  timeEntries={timeEntries}
                  exportedReports={exportedReports}
                  knownProjects={knownProjects}
                  reportMode={reportMode}
                  onChangeReportMode={setReportMode}
                  reportAnchorDate={reportAnchorDate}
                  onChangeReportAnchorDate={setReportAnchorDate}
                  hasDocsToken={hasDocsToken}
                  onRequestDocsToken={handleRequestDocsToken}
                  onInvalidateDocsToken={handleInvalidateDocsToken}
                  onRecordExportedReport={handleRecordExportedReport}
                  onDeleteExportedReport={handleDeleteExportedReport}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteUpdateId)}
        title="Delete Daily Technical Update"
        description="Are you sure you want to delete this daily technical update? This action cannot be undone, though any time entries logged on this date will remain intact."
        confirmLabel="Delete Update"
        tone="danger"
        busy={deletingUpdate}
        onConfirm={confirmDeleteDailyUpdate}
        onCancel={() => setPendingDeleteUpdateId(null)}
      />
    </div>
  );
}
