import type { Timestamp } from 'firebase/firestore';

export type WorkCategory =
  | 'Engineering'
  | 'Architecture'
  | 'Debugging'
  | 'Code Review'
  | 'Meetings'
  | 'Research'
  | 'Documentation';

export type BlockerStatus = 'none' | 'monitoring' | 'blocked' | 'resolved';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  dailyTargetHours: number;
  weeklyTargetHours: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DailyUpdate {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  completedToday: string;
  currentlyWorkingOn: string;
  issuesOrBlockers: string;
  blockerStatus: BlockerStatus;
  suggestionsOrDiscoveries: string;
  planForTomorrow: string;
  focusArea: WorkCategory;
  projectName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DailyUpdateDraft {
  date: string;
  completedToday: string;
  currentlyWorkingOn: string;
  issuesOrBlockers: string;
  blockerStatus: BlockerStatus;
  suggestionsOrDiscoveries: string;
  planForTomorrow: string;
  focusArea: WorkCategory;
  projectName: string;
}

export interface TimeEntry {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  task: string;
  category: WorkCategory;
  projectName?: string;
  durationMinutes: number;
  startedAt: string;
  endedAt: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ExportedReport {
  id: string;
  userId: string;
  weekStart: string;
  weekEnd: string;
  title: string;
  documentId: string;
  documentUrl: string;
  totalHours: number;
  entryCount: number;
  createdAt?: Timestamp;
}

export interface ActiveTimerState {
  task: string;
  category: WorkCategory;
  projectName: string;
  startedAtMs: number;
  accumulatedMs: number;
  isRunning: boolean;
}
