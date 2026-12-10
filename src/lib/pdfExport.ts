import { jsPDF } from 'jspdf';
import type { DailyUpdate, TimeEntry, WorkCategory } from '../types.ts';
import {
  formatDisplayDate,
  formatDurationMinutes,
  formatShortDate,
  WORK_CATEGORIES,
} from './validation.ts';

export interface ReportExportPayload {
  mode: 'daily' | 'weekly';
  authorName: string;
  authorEmail: string;
  rangeStart: string;
  rangeEnd: string;
  projectLabel?: string;
  updates: DailyUpdate[];
  timeEntries: TimeEntry[];
}

export function exportTechnicalReportPDF(payload: ReportExportPayload): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 48;
  const contentWidth = pageWidth - marginX * 2;
  let cursorY = 52;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - 54) {
      doc.addPage();
      cursorY = 52;
    }
  };

  const writeWrappedText = (
    text: string,
    x: number,
    maxWidth: number,
    lineHeight: number,
    color: [number, number, number] = [30, 41, 59],
    fontSize = 10,
    fontStyle: 'normal' | 'bold' = 'normal',
  ) => {
    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text.trim() || 'None logged', maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 4);
      doc.text(line, x, cursorY);
      cursorY += lineHeight;
    }
  };

  const headingTitle =
    payload.mode === 'daily' ? 'Daily Technical Update Report' : 'Weekly Technical Update Report';
  const dateSubtitle =
    payload.mode === 'daily'
      ? formatDisplayDate(payload.rangeStart)
      : `${formatShortDate(payload.rangeStart)} – ${formatDisplayDate(payload.rangeEnd)}`;
  const projectSuffix = payload.projectLabel ? `  ·  Project: ${payload.projectLabel}` : '';

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(15, 23, 42);
  doc.text(headingTitle, marginX, cursorY);
  cursorY += 20;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${dateSubtitle}  ·  ${payload.authorName} (${payload.authorEmail})${projectSuffix}`,
    marginX,
    cursorY,
  );
  cursorY += 16;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(1);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 22;

  // Summary metrics
  const totalMinutes = payload.timeEntries.reduce((acc, item) => acc + item.durationMinutes, 0);
  const blockerCount = payload.updates.filter(
    (u) => u.blockerStatus === 'blocked' || u.blockerStatus === 'monitoring',
  ).length;
  const sortedUpdates = [...payload.updates].sort((a, b) => a.date.localeCompare(b.date));

  const cardWidth = (contentWidth - 24) / 3;
  const summaryStats = [
    { label: 'TOTAL TIME LOGGED', value: formatDurationMinutes(totalMinutes) },
    {
      label: payload.mode === 'daily' ? 'UPDATE STATUS' : 'DAYS REPORTED',
      value:
        payload.mode === 'daily'
          ? sortedUpdates.length > 0
            ? 'Submitted'
            : 'No entry'
          : `${sortedUpdates.length} update${sortedUpdates.length === 1 ? '' : 's'}`,
    },
    { label: 'ACTIVE BLOCKERS', value: `${blockerCount} flagged` },
  ];

  summaryStats.forEach((stat, idx) => {
    const x = marginX + idx * (cardWidth + 12);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, cardWidth, 48, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(stat.label, x + 12, cursorY + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(stat.value, x + 12, cursorY + 35);
  });
  cursorY += 68;

  // Project Breakdown (if tagged entries exist)
  const minutesByProject = new Map<string, number>();
  for (const entry of payload.timeEntries) {
    const proj = (entry.projectName || '').trim() || 'Untagged';
    minutesByProject.set(proj, (minutesByProject.get(proj) || 0) + entry.durationMinutes);
  }
  const activeProjects = Array.from(minutesByProject.entries()).sort((a, b) => b[1] - a[1]);

  if (activeProjects.length > 0 && !(activeProjects.length === 1 && activeProjects[0][0] === 'Untagged')) {
    ensureSpace(40 + activeProjects.length * 18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Time Allocation by Project / Repository', marginX, cursorY);
    cursorY += 16;

    for (const [project, mins] of activeProjects) {
      const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      doc.text(project, marginX, cursorY);
      doc.text(`${formatDurationMinutes(mins)} (${pct}%)`, pageWidth - marginX, cursorY, {
        align: 'right',
      });
      cursorY += 6;
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, cursorY, contentWidth, 4, 'F');
      doc.setFillColor(15, 23, 42);
      doc.rect(marginX, cursorY, Math.max(4, (contentWidth * pct) / 100), 4, 'F');
      cursorY += 14;
    }
    cursorY += 10;
  }

  // Time Allocation by Category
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
  const activeCategories = Array.from(minutesByCategory.entries()).filter(([, mins]) => mins > 0);

  if (activeCategories.length > 0) {
    ensureSpace(40 + activeCategories.length * 18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Time Allocation by Category', marginX, cursorY);
    cursorY += 16;

    for (const [category, mins] of activeCategories.sort((a, b) => b[1] - a[1])) {
      const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      doc.text(category, marginX, cursorY);
      doc.text(`${formatDurationMinutes(mins)} (${pct}%)`, pageWidth - marginX, cursorY, {
        align: 'right',
      });
      cursorY += 6;
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, cursorY, contentWidth, 4, 'F');
      doc.setFillColor(37, 99, 235);
      doc.rect(marginX, cursorY, Math.max(4, (contentWidth * pct) / 100), 4, 'F');
      cursorY += 14;
    }
    cursorY += 10;
  }

  // Daily Technical Updates
  ensureSpace(36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('Technical Updates', marginX, cursorY);
  cursorY += 18;

  if (sortedUpdates.length === 0) {
    writeWrappedText(
      'No daily technical updates were recorded for this period.',
      marginX,
      contentWidth,
      14,
      [100, 116, 139],
    );
  } else {
    for (const update of sortedUpdates) {
      const dayMinutes = payload.timeEntries
        .filter((e) => e.date === update.date)
        .reduce((acc, e) => acc + e.durationMinutes, 0);

      ensureSpace(64);
      doc.setFillColor(241, 245, 249);
      doc.rect(marginX, cursorY - 12, contentWidth, 22, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(formatDisplayDate(update.date), marginX + 8, cursorY + 3);

      const projText = update.projectName?.trim() ? `${update.projectName.trim()}  ·  ` : '';
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${projText}${update.focusArea}  ·  ${formatDurationMinutes(dayMinutes)} logged`,
        pageWidth - marginX - 8,
        cursorY + 3,
        { align: 'right' },
      );
      cursorY += 22;

      const sections: { title: string; value: string }[] = [
        { title: 'Completed today', value: update.completedToday },
        { title: 'Currently working on', value: update.currentlyWorkingOn },
        {
          title: `Issues or blockers (${update.blockerStatus})`,
          value: update.issuesOrBlockers,
        },
        { title: 'Suggestions or discoveries', value: update.suggestionsOrDiscoveries },
        { title: 'Plan for tomorrow', value: update.planForTomorrow },
      ];

      for (const sec of sections) {
        if (!sec.value.trim() && sec.title.startsWith('Issues') && update.blockerStatus === 'none') {
          continue;
        }
        ensureSpace(28);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(71, 85, 105);
        doc.text(sec.title, marginX + 6, cursorY);
        cursorY += 12;

        writeWrappedText(sec.value || 'None logged', marginX + 6, contentWidth - 12, 13, [30, 41, 59], 9.5);
        cursorY += 6;
      }

      cursorY += 10;
    }
  }

  // Time Log Appendix
  const sortedEntries = [...payload.timeEntries].sort((a, b) => a.date.localeCompare(b.date));
  if (sortedEntries.length > 0) {
    ensureSpace(60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text('Time Log Breakdown', marginX, cursorY);
    cursorY += 18;

    for (const entry of sortedEntries) {
      ensureSpace(20);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(entry.date, marginX, cursorY);

      doc.setTextColor(15, 23, 42);
      const projPrefix = entry.projectName?.trim() ? `[${entry.projectName.trim()}] ` : '';
      const rawTask = `${projPrefix}${entry.task}`;
      const taskLabel = rawTask.length > 54 ? `${rawTask.slice(0, 51)}...` : rawTask;
      doc.text(taskLabel, marginX + 68, cursorY);

      doc.setTextColor(71, 85, 105);
      doc.text(entry.category, pageWidth - marginX - 75, cursorY, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(formatDurationMinutes(entry.durationMinutes), pageWidth - marginX, cursorY, {
        align: 'right',
      });
      cursorY += 16;
    }
  }

  // Footer page numbering
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `AstroDaylogBook  ·  Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 24,
      { align: 'center' },
    );
  }

  const fileName =
    payload.mode === 'daily'
      ? `AstroDaylogBook_Daily_${payload.rangeStart}.pdf`
      : `AstroDaylogBook_Weekly_${payload.rangeStart}_to_${payload.rangeEnd}.pdf`;
  doc.save(fileName);
  return fileName;
}
