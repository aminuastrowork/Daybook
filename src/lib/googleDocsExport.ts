import type { DailyUpdate, TimeEntry, WorkCategory } from '../types.ts';
import {
  formatDisplayDate,
  formatDurationMinutes,
  formatShortDate,
  WORK_CATEGORIES,
} from './validation.ts';

export interface GoogleDocExportResult {
  documentId: string;
  documentUrl: string;
  title: string;
}

interface TextSegment {
  text: string;
  namedStyle?: 'TITLE' | 'SUBTITLE' | 'HEADING_1' | 'HEADING_2' | 'HEADING_3' | 'NORMAL_TEXT';
  bold?: boolean;
}

export async function exportTechnicalReportToGoogleDocs(
  accessToken: string,
  payload: {
    mode: 'daily' | 'weekly';
    authorName: string;
    authorEmail: string;
    rangeStart: string;
    rangeEnd: string;
    projectLabel?: string;
    updates: DailyUpdate[];
    timeEntries: TimeEntry[];
  },
): Promise<GoogleDocExportResult> {
  const title =
    payload.mode === 'daily'
      ? `Daily Technical Update (${formatDisplayDate(payload.rangeStart)})`
      : `Weekly Technical Update (${formatShortDate(payload.rangeStart)} – ${formatShortDate(payload.rangeEnd)})`;

  // Step 1: Create the Google Doc
  const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title }),
  });

  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(`Google Docs creation failed (${createRes.status}): ${errBody}`);
  }

  const createdDoc = (await createRes.json()) as { documentId: string };
  const documentId = createdDoc.documentId;

  // Step 2: Build formatted segments
  const totalMinutes = payload.timeEntries.reduce((acc, item) => acc + item.durationMinutes, 0);
  const sortedUpdates = [...payload.updates].sort((a, b) => a.date.localeCompare(b.date));
  const blockerCount = sortedUpdates.filter(
    (u) => u.blockerStatus === 'blocked' || u.blockerStatus === 'monitoring',
  ).length;
  const projectNote = payload.projectLabel ? `  ·  Project: ${payload.projectLabel}` : '';

  const segments: TextSegment[] = [
    { text: `${title}\n`, namedStyle: 'TITLE' },
    {
      text: `AstroDaylogBook  ·  Author: ${payload.authorName} (${payload.authorEmail})  ·  Range: ${payload.rangeStart} to ${payload.rangeEnd}${projectNote}\n\n`,
      namedStyle: 'SUBTITLE',
    },
    { text: 'Summary\n', namedStyle: 'HEADING_1' },
    {
      text: `• Total Time Logged: ${formatDurationMinutes(totalMinutes)} (${(totalMinutes / 60).toFixed(1)} hrs)\n`,
      namedStyle: 'NORMAL_TEXT',
    },
    {
      text: `• Daily Updates Submitted: ${sortedUpdates.length}\n`,
      namedStyle: 'NORMAL_TEXT',
    },
    {
      text: `• Active / Monitored Blockers: ${blockerCount}\n\n`,
      namedStyle: 'NORMAL_TEXT',
    },
  ];

  // Project Breakdown
  const minutesByProject = new Map<string, number>();
  for (const entry of payload.timeEntries) {
    const proj = (entry.projectName || '').trim() || 'Untagged';
    minutesByProject.set(proj, (minutesByProject.get(proj) || 0) + entry.durationMinutes);
  }
  const activeProjects = Array.from(minutesByProject.entries()).sort((a, b) => b[1] - a[1]);
  if (activeProjects.length > 0 && !(activeProjects.length === 1 && activeProjects[0][0] === 'Untagged')) {
    segments.push({ text: 'Time Allocation by Project / Repository\n', namedStyle: 'HEADING_2' });
    for (const [proj, mins] of activeProjects) {
      const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
      segments.push({
        text: `• ${proj}: ${formatDurationMinutes(mins)} (${pct}%)\n`,
        namedStyle: 'NORMAL_TEXT',
      });
    }
    segments.push({ text: '\n', namedStyle: 'NORMAL_TEXT' });
  }

  // Category Breakdown
  const minutesByCategory = new Map<WorkCategory, number>();
  for (const cat of WORK_CATEGORIES) {
    minutesByCategory.set(cat, 0);
  }
  for (const entry of payload.timeEntries) {
    minutesByCategory.set(
      entry.category,
      (minutesByCategory.get(entry.category) || 0) + entry.durationMinutes,
    );
  }
  const activeCategories = Array.from(minutesByCategory.entries())
    .filter(([, mins]) => mins > 0)
    .sort((a, b) => b[1] - a[1]);

  if (activeCategories.length > 0) {
    segments.push({ text: 'Time Allocation by Category\n', namedStyle: 'HEADING_2' });
    for (const [cat, mins] of activeCategories) {
      const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
      segments.push({
        text: `• ${cat}: ${formatDurationMinutes(mins)} (${pct}%)\n`,
        namedStyle: 'NORMAL_TEXT',
      });
    }
    segments.push({ text: '\n', namedStyle: 'NORMAL_TEXT' });
  }

  // Daily Technical Updates
  segments.push({ text: 'Technical Updates\n', namedStyle: 'HEADING_1' });

  if (sortedUpdates.length === 0) {
    segments.push({
      text: 'No daily technical updates were recorded during this period.\n\n',
      namedStyle: 'NORMAL_TEXT',
    });
  } else {
    for (const update of sortedUpdates) {
      const dayMinutes = payload.timeEntries
        .filter((e) => e.date === update.date)
        .reduce((acc, e) => acc + e.durationMinutes, 0);
      const projPart = update.projectName?.trim() ? `${update.projectName.trim()} · ` : '';

      segments.push({
        text: `${formatDisplayDate(update.date)} — ${projPart}${update.focusArea} (${formatDurationMinutes(dayMinutes)})\n`,
        namedStyle: 'HEADING_2',
      });

      const fields: { label: string; value: string }[] = [
        { label: 'Completed today:', value: update.completedToday },
        { label: 'Currently working on:', value: update.currentlyWorkingOn },
        {
          label: `Issues or blockers (${update.blockerStatus}):`,
          value: update.issuesOrBlockers,
        },
        { label: 'Suggestions or discoveries:', value: update.suggestionsOrDiscoveries },
        { label: 'Plan for tomorrow:', value: update.planForTomorrow },
      ];

      for (const field of fields) {
        segments.push({ text: `${field.label}\n`, namedStyle: 'NORMAL_TEXT', bold: true });
        segments.push({
          text: `${field.value.trim() || 'None logged'}\n\n`,
          namedStyle: 'NORMAL_TEXT',
        });
      }
    }
  }

  // Time Log Appendix
  const sortedEntries = [...payload.timeEntries].sort((a, b) => a.date.localeCompare(b.date));
  if (sortedEntries.length > 0) {
    segments.push({ text: 'Time Log Entries\n', namedStyle: 'HEADING_1' });
    for (const entry of sortedEntries) {
      const projPart = entry.projectName?.trim() ? `[${entry.projectName.trim()}] ` : '';
      segments.push({
        text: `• [${entry.date}] ${projPart}${entry.task} — ${entry.category} (${formatDurationMinutes(entry.durationMinutes)})\n`,
        namedStyle: 'NORMAL_TEXT',
      });
    }
  }

  // Build Google Docs batchUpdate requests starting at document index 1
  const fullText = segments.map((s) => s.text).join('');
  const requests: Record<string, unknown>[] = [
    {
      insertText: {
        location: { index: 1 },
        text: fullText,
      },
    },
  ];

  let cursor = 1;
  for (const seg of segments) {
    const startIndex = cursor;
    const endIndex = cursor + seg.text.length;
    cursor = endIndex;

    if (seg.namedStyle && seg.namedStyle !== 'NORMAL_TEXT') {
      requests.push({
        updateParagraphStyle: {
          range: { startIndex, endIndex },
          paragraphStyle: { namedStyleType: seg.namedStyle },
          fields: 'namedStyleType',
        },
      });
    }

    if (seg.bold) {
      requests.push({
        updateTextStyle: {
          range: { startIndex, endIndex: Math.max(startIndex + 1, endIndex - 1) },
          textStyle: { bold: true },
          fields: 'bold',
        },
      });
    }
  }

  const updateRes = await fetch(
    `https://docs.googleapis.com/v1/documents/${documentId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    },
  );

  if (!updateRes.ok) {
    const errBody = await updateRes.text();
    throw new Error(`Google Docs formatting failed (${updateRes.status}): ${errBody}`);
  }

  return {
    documentId,
    documentUrl: `https://docs.google.com/document/d/${documentId}/edit`,
    title,
  };
}
