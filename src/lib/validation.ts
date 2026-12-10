import type { BlockerStatus, WorkCategory } from '../types.ts';

// Synchronized verbatim with firebase-blueprint.json and firestore.rules
export const VALIDATION_LIMITS = {
  ID_MAX_LENGTH: 128,
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 254,
  TEXT_FIELD_MAX: 5000,
  TASK_MAX: 200,
  PROJECT_NAME_MAX: 100,
  TITLE_MAX: 200,
  TIMESTAMP_STR_MAX: 40,
  MIN_DURATION_MINUTES: 1,
  MAX_DURATION_MINUTES: 1440,
  MIN_DAILY_TARGET: 1,
  MAX_DAILY_TARGET: 16,
  MIN_WEEKLY_TARGET: 1,
  MAX_WEEKLY_TARGET: 80,
  DOCS_URL_PATTERN: /^https:\/\/docs\.google\.com\/document\/d\/[a-zA-Z0-9_\-]+.*$/,
} as const;

export const WORK_CATEGORIES: WorkCategory[] = [
  'Engineering',
  'Architecture',
  'Debugging',
  'Code Review',
  'Meetings',
  'Research',
  'Documentation',
];

export const CATEGORY_COLORS: Record<WorkCategory, string> = {
  Engineering: '#38BDF8',
  Architecture: '#2DD4BF',
  Debugging: '#FBBF24',
  'Code Review': '#818CF8',
  Meetings: '#94A3B8',
  Research: '#22D3EE',
  Documentation: '#34D399',
};

export const BLOCKER_STATUSES: { value: BlockerStatus; label: string; description: string }[] = [
  { value: 'none', label: 'No Blockers', description: 'Work is moving smoothly' },
  { value: 'monitoring', label: 'Monitoring', description: 'Minor risk or dependency pending' },
  { value: 'blocked', label: 'Blocked', description: 'Requires resolution or external input' },
  { value: 'resolved', label: 'Resolved', description: 'Issue occurred today and was cleared' },
];

export function clampString(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function getTodayISO(): string {
  const now = new Date();
  return formatLocalDateISO(now);
}

export function formatLocalDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDateISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysISO(iso: string, deltaDays: number): string {
  const dt = parseLocalDateISO(iso);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDateISO(dt);
}

export function getWeekBounds(isoDate: string): { weekStart: string; weekEnd: string; days: string[] } {
  const dt = parseLocalDateISO(isoDate);
  const day = dt.getDay(); // 0=Sun, 1=Mon
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() + diffToMonday);

  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    days.push(formatLocalDateISO(d));
  }

  return {
    weekStart: days[0],
    weekEnd: days[6],
    days,
  };
}

export function formatDisplayDate(isoDate: string): string {
  if (!VALIDATION_LIMITS.DATE_PATTERN.test(isoDate)) return isoDate;
  const dt = parseLocalDateISO(isoDate);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDate(isoDate: string): string {
  if (!VALIDATION_LIMITS.DATE_PATTERN.test(isoDate)) return isoDate;
  const dt = parseLocalDateISO(isoDate);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatDurationMinutes(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h 00m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatHoursDecimal(totalMinutes: number): string {
  return (totalMinutes / 60).toFixed(1);
}

export function formatTimerHMS(totalMs: number): string {
  const totalSec = Math.max(0, Math.floor(totalMs / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
