import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  DailyUpdate,
  DailyUpdateDraft,
  ExportedReport,
  TimeEntry,
  UserProfile,
  WorkCategory,
} from '../types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { clampString, VALIDATION_LIMITS } from './validation.ts';

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const displayName = clampString(
      user.displayName || user.email?.split('@')[0] || 'Engineer',
      VALIDATION_LIMITS.DISPLAY_NAME_MAX,
    );
    const email = clampString(user.email || '', VALIDATION_LIMITS.EMAIL_MAX);

    const payload = {
      uid: user.uid,
      displayName,
      email,
      dailyTargetHours: 8,
      weeklyTargetHours: 40,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, payload);
    return {
      uid: user.uid,
      displayName,
      email,
      dailyTargetHours: 8,
      weeklyTargetHours: 40,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserTargets(
  userId: string,
  dailyTargetHours: number,
  weeklyTargetHours: number,
): Promise<void> {
  const path = `users/${userId}`;
  const clampedDaily = Math.min(
    VALIDATION_LIMITS.MAX_DAILY_TARGET,
    Math.max(VALIDATION_LIMITS.MIN_DAILY_TARGET, Number(dailyTargetHours) || 8),
  );
  const clampedWeekly = Math.min(
    VALIDATION_LIMITS.MAX_WEEKLY_TARGET,
    Math.max(VALIDATION_LIMITS.MIN_WEEKLY_TARGET, Number(weeklyTargetHours) || 40),
  );

  try {
    await updateDoc(doc(db, 'users', userId), {
      dailyTargetHours: clampedDaily,
      weeklyTargetHours: clampedWeekly,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchDailyUpdates(userId: string): Promise<DailyUpdate[]> {
  const path = 'dailyUpdates';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      limit(180),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DailyUpdate, 'id'>),
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveDailyUpdate(
  userId: string,
  draft: DailyUpdateDraft,
  existsAlready: boolean,
): Promise<void> {
  const docId = `${userId}_${draft.date}`;
  const path = `dailyUpdates/${docId}`;

  const sanitized = {
    completedToday: clampString(draft.completedToday, VALIDATION_LIMITS.TEXT_FIELD_MAX),
    currentlyWorkingOn: clampString(draft.currentlyWorkingOn, VALIDATION_LIMITS.TEXT_FIELD_MAX),
    issuesOrBlockers: clampString(draft.issuesOrBlockers, VALIDATION_LIMITS.TEXT_FIELD_MAX),
    blockerStatus: draft.blockerStatus,
    suggestionsOrDiscoveries: clampString(
      draft.suggestionsOrDiscoveries,
      VALIDATION_LIMITS.TEXT_FIELD_MAX,
    ),
    planForTomorrow: clampString(draft.planForTomorrow, VALIDATION_LIMITS.TEXT_FIELD_MAX),
    focusArea: draft.focusArea,
    projectName: clampString(draft.projectName || '', VALIDATION_LIMITS.PROJECT_NAME_MAX),
  };

  try {
    const ref = doc(db, 'dailyUpdates', docId);
    if (existsAlready) {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId,
        date: draft.date,
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existsAlready ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteDailyUpdate(updateId: string): Promise<void> {
  const path = `dailyUpdates/${updateId}`;
  try {
    await deleteDoc(doc(db, 'dailyUpdates', updateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchTimeEntries(userId: string): Promise<TimeEntry[]> {
  const path = 'timeEntries';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      limit(300),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TimeEntry, 'id'>),
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTimeEntry(
  userId: string,
  input: {
    date: string;
    task: string;
    category: WorkCategory;
    projectName?: string;
    durationMinutes: number;
    startedAt?: string;
    endedAt?: string;
  },
): Promise<TimeEntry> {
  const path = 'timeEntries';
  const task = clampString(input.task, VALIDATION_LIMITS.TASK_MAX) || 'Focus session';
  const projectName = clampString(input.projectName || '', VALIDATION_LIMITS.PROJECT_NAME_MAX);
  const durationMinutes = Math.min(
    VALIDATION_LIMITS.MAX_DURATION_MINUTES,
    Math.max(VALIDATION_LIMITS.MIN_DURATION_MINUTES, Math.round(input.durationMinutes)),
  );
  const startedAt = (input.startedAt || '').slice(0, VALIDATION_LIMITS.TIMESTAMP_STR_MAX);
  const endedAt = (input.endedAt || '').slice(0, VALIDATION_LIMITS.TIMESTAMP_STR_MAX);

  try {
    const ref = await addDoc(collection(db, path), {
      userId,
      date: input.date,
      task,
      category: input.category,
      projectName,
      durationMinutes,
      startedAt,
      endedAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      userId,
      date: input.date,
      task,
      category: input.category,
      projectName,
      durationMinutes,
      startedAt,
      endedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteTimeEntry(entryId: string): Promise<void> {
  const path = `timeEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'timeEntries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchExportedReports(userId: string): Promise<ExportedReport[]> {
  const path = 'exportedReports';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ExportedReport, 'id'>),
      }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordExportedReport(
  userId: string,
  input: {
    weekStart: string;
    weekEnd: string;
    title: string;
    documentId: string;
    documentUrl: string;
    totalHours: number;
    entryCount: number;
  },
): Promise<ExportedReport> {
  const path = 'exportedReports';
  const title = clampString(input.title, VALIDATION_LIMITS.TITLE_MAX);
  const totalHours = Math.max(0, Math.min(168, Number(input.totalHours.toFixed(2))));

  try {
    const ref = await addDoc(collection(db, path), {
      userId,
      weekStart: input.weekStart,
      weekEnd: input.weekEnd,
      title,
      documentId: input.documentId,
      documentUrl: input.documentUrl,
      totalHours,
      entryCount: input.entryCount,
      createdAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      userId,
      weekStart: input.weekStart,
      weekEnd: input.weekEnd,
      title,
      documentId: input.documentId,
      documentUrl: input.documentUrl,
      totalHours,
      entryCount: input.entryCount,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteExportedReport(reportId: string): Promise<void> {
  const path = `exportedReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'exportedReports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
