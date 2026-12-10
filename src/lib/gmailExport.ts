import type { DailyUpdate, TimeEntry, WorkCategory } from '../types.ts';
import {
  formatDisplayDate,
  formatDurationMinutes,
  formatShortDate,
  WORK_CATEGORIES,
} from './validation.ts';

export interface EmailReportPayload {
  mode: 'daily' | 'weekly';
  to: string[];
  cc: string[];
  subject: string;
  introNote: string;
  authorName: string;
  authorEmail: string;
  rangeStart: string;
  rangeEnd: string;
  projectLabel?: string;
  updates: DailyUpdate[];
  timeEntries: TimeEntry[];
  googleDocUrl?: string;
}

const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:\s@"]+@[^\s@<>()[\]\\,;:\s@"]+\.[^\s@<>()[\]\\,;:\s@"]{2,}$/;

export function parseEmailList(raw: string): { valid: string[]; invalid: string[] } {
  const parts = raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of parts) {
    if (EMAIL_PATTERN.test(part)) {
      if (!valid.includes(part)) valid.push(part);
    } else {
      invalid.push(part);
    }
  }
  return { valid, invalid };
}

function stripHeaderControls(value: string): string {
  return value.replace(/[\r\n\0]+/g, ' ').trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function encodeBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function encodeBase64UrlUtf8(input: string): string {
  return encodeBase64Utf8(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function buildReportBodies(payload: EmailReportPayload): { plain: string; html: string } {
  const totalMinutes = payload.timeEntries.reduce((acc, e) => acc + e.durationMinutes, 0);
  const sortedUpdates = [...payload.updates].sort((a, b) => a.date.localeCompare(b.date));
  const blockerCount = sortedUpdates.filter(
    (u) => u.blockerStatus === 'blocked' || u.blockerStatus === 'monitoring',
  ).length;

  const minutesByCat = new Map<WorkCategory, number>();
  for (const cat of WORK_CATEGORIES) minutesByCat.set(cat, 0);
  for (const entry of payload.timeEntries) {
    minutesByCat.set(entry.category, (minutesByCat.get(entry.category) || 0) + entry.durationMinutes);
  }
  const activeCategories = Array.from(minutesByCat.entries())
    .filter(([, mins]) => mins > 0)
    .sort((a, b) => b[1] - a[1]);

  const minutesByProj = new Map<string, number>();
  for (const entry of payload.timeEntries) {
    const proj = (entry.projectName || '').trim() || 'Untagged';
    minutesByProj.set(proj, (minutesByProj.get(proj) || 0) + entry.durationMinutes);
  }
  const activeProjects = Array.from(minutesByProj.entries()).sort((a, b) => b[1] - a[1]);
  const showProjectsSection =
    activeProjects.length > 0 &&
    !(activeProjects.length === 1 && activeProjects[0][0] === 'Untagged');

  const headerTitle =
    payload.mode === 'daily'
      ? `DAILY TECHNICAL UPDATE (${formatDisplayDate(payload.rangeStart)})`
      : `WEEKLY TECHNICAL UPDATE (${formatShortDate(payload.rangeStart)} – ${formatShortDate(payload.rangeEnd)})`;

  const htmlHeading =
    payload.mode === 'daily'
      ? formatDisplayDate(payload.rangeStart)
      : `${formatShortDate(payload.rangeStart)} – ${formatDisplayDate(payload.rangeEnd)}`;

  const htmlKicker =
    payload.mode === 'daily'
      ? `AstroDaylogBook · Daily Technical Update · ${payload.rangeStart}`
      : `AstroDaylogBook · Weekly Technical Update · ${payload.rangeStart} to ${payload.rangeEnd}`;

  // Plain Text Body
  const textLines: string[] = [];
  if (payload.introNote.trim()) {
    textLines.push(payload.introNote.trim(), '');
  }
  textLines.push(
    headerTitle,
    `Author: ${payload.authorName} (${payload.authorEmail})`,
    payload.projectLabel ? `Project Filter: ${payload.projectLabel}` : `Range: ${payload.rangeStart} to ${payload.rangeEnd}`,
    '',
    'SUMMARY',
    `- Total Time Logged: ${formatDurationMinutes(totalMinutes)} (${(totalMinutes / 60).toFixed(1)}h)`,
    `- Daily Updates Submitted: ${sortedUpdates.length}`,
    `- Active / Monitored Blockers: ${blockerCount}`,
  );
  if (payload.googleDocUrl) {
    textLines.push(`- Google Doc: ${payload.googleDocUrl}`);
  }
  textLines.push('');

  if (showProjectsSection) {
    textLines.push('TIME ALLOCATION BY PROJECT / REPOSITORY');
    for (const [proj, mins] of activeProjects) {
      const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
      textLines.push(`- ${proj}: ${formatDurationMinutes(mins)} (${pct}%)`);
    }
    textLines.push('');
  }

  if (activeCategories.length > 0) {
    textLines.push('TIME ALLOCATION BY CATEGORY');
    for (const [cat, mins] of activeCategories) {
      const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
      textLines.push(`- ${cat}: ${formatDurationMinutes(mins)} (${pct}%)`);
    }
    textLines.push('');
  }

  textLines.push('TECHNICAL UPDATES');
  if (sortedUpdates.length === 0) {
    textLines.push('No daily technical updates were recorded during this period.', '');
  } else {
    for (const u of sortedUpdates) {
      const dayMins = payload.timeEntries
        .filter((e) => e.date === u.date)
        .reduce((acc, e) => acc + e.durationMinutes, 0);
      const projPart = u.projectName?.trim() ? `${u.projectName.trim()} · ` : '';
      textLines.push(
        `----------------------------------------`,
        `${formatDisplayDate(u.date)} · ${projPart}${u.focusArea} · ${formatDurationMinutes(dayMins)}`,
        `Completed today:\n${u.completedToday.trim() || 'None logged'}`,
        `Currently working on:\n${u.currentlyWorkingOn.trim() || 'None logged'}`,
      );
      if (u.issuesOrBlockers.trim() || u.blockerStatus !== 'none') {
        textLines.push(
          `Issues or blockers (${u.blockerStatus}):\n${u.issuesOrBlockers.trim() || 'None logged'}`,
        );
      }
      if (u.suggestionsOrDiscoveries.trim()) {
        textLines.push(`Suggestions or discoveries:\n${u.suggestionsOrDiscoveries.trim()}`);
      }
      textLines.push(`Plan for tomorrow:\n${u.planForTomorrow.trim() || 'None logged'}`, '');
    }
  }

  // HTML Body
  const formatMultilineHtml = (val: string) =>
    escapeHtml(val.trim() || 'None logged').replace(/\n/g, '<br/>');

  const projectRowsHtml = activeProjects
    .map(([proj, mins]) => {
      const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
      return `<tr>
        <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;font-family:monospace;color:#0f172a;">${escapeHtml(proj)}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;color:#0f172a;">${escapeHtml(formatDurationMinutes(mins))} (${pct}%)</td>
      </tr>`;
    })
    .join('');

  const categoryRowsHtml = activeCategories
    .map(([cat, mins]) => {
      const pct = totalMinutes > 0 ? Math.round((mins / totalMinutes) * 100) : 0;
      return `<tr>
        <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtml(cat)}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;color:#0f172a;">${escapeHtml(formatDurationMinutes(mins))} (${pct}%)</td>
      </tr>`;
    })
    .join('');

  const updatesHtml =
    sortedUpdates.length === 0
      ? `<p style="color:#64748b;font-size:14px;">No daily technical updates were recorded during this period.</p>`
      : sortedUpdates
          .map((u) => {
            const dayMins = payload.timeEntries
              .filter((e) => e.date === u.date)
              .reduce((acc, e) => acc + e.durationMinutes, 0);
            const showBlockers = u.issuesOrBlockers.trim() || u.blockerStatus !== 'none';
            const projMeta = u.projectName?.trim()
              ? `<span style="font-family:monospace;color:#0f172a;margin-left:8px;">${escapeHtml(u.projectName.trim())}</span> · `
              : '';
            return `
            <div style="margin-bottom:20px;padding:16px;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff;">
              <div style="margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #f1f5f9;">
                <strong style="font-size:15px;color:#0f172a;">${escapeHtml(formatDisplayDate(u.date))}</strong>
                <span style="font-size:12px;color:#64748b;margin-left:8px;">${projMeta}${escapeHtml(u.focusArea)} · ${escapeHtml(formatDurationMinutes(dayMins))}</span>
              </div>
              <p style="margin:0 0 8px;font-size:13px;color:#334155;"><strong>Completed today:</strong><br/>${formatMultilineHtml(u.completedToday)}</p>
              <p style="margin:0 0 8px;font-size:13px;color:#334155;"><strong>Currently working on:</strong><br/>${formatMultilineHtml(u.currentlyWorkingOn)}</p>
              ${showBlockers ? `<p style="margin:0 0 8px;font-size:13px;color:#334155;"><strong>Issues or blockers (${escapeHtml(u.blockerStatus)}):</strong><br/>${formatMultilineHtml(u.issuesOrBlockers)}</p>` : ''}
              ${u.suggestionsOrDiscoveries.trim() ? `<p style="margin:0 0 8px;font-size:13px;color:#334155;"><strong>Suggestions or discoveries:</strong><br/>${formatMultilineHtml(u.suggestionsOrDiscoveries)}</p>` : ''}
              <p style="margin:0;font-size:13px;color:#334155;"><strong>Plan for tomorrow:</strong><br/>${formatMultilineHtml(u.planForTomorrow)}</p>
            </div>`;
          })
          .join('');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <div style="max-width:680px;margin:0 auto;">
      ${
        payload.introNote.trim()
          ? `<p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#1e293b;">${formatMultilineHtml(payload.introNote)}</p>`
          : ''
      }
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:20px;margin-bottom:18px;">
        <div style="font-size:12px;color:#64748b;margin-bottom:4px;">${escapeHtml(htmlKicker)}${payload.projectLabel ? ` · Project: ${escapeHtml(payload.projectLabel)}` : ''}</div>
        <h1 style="margin:0 0 6px;font-size:20px;color:#0f172a;">${escapeHtml(htmlHeading)}</h1>
        <div style="font-size:13px;color:#475569;">${escapeHtml(payload.authorName)} · ${escapeHtml(payload.authorEmail)}</div>
        <div style="margin-top:14px;padding-top:14px;border-top:1px solid #f1f5f9;font-size:13px;color:#334155;">
          <strong>Total Time:</strong> ${escapeHtml(formatDurationMinutes(totalMinutes))} &nbsp;·&nbsp;
          <strong>Updates:</strong> ${sortedUpdates.length} &nbsp;·&nbsp;
          <strong>Blockers:</strong> ${blockerCount}
          ${
            payload.googleDocUrl
              ? `&nbsp;·&nbsp; <a href="${escapeHtml(payload.googleDocUrl)}" style="color:#1d4ed8;">Open Google Doc</a>`
              : ''
          }
        </div>
      </div>

      ${
        showProjectsSection
          ? `<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:18px;">
              <h2 style="margin:0 0 10px;font-size:14px;color:#0f172a;">Time Allocation by Project / Repository</h2>
              <table style="width:100%;border-collapse:collapse;font-size:13px;">${projectRowsHtml}</table>
            </div>`
          : ''
      }

      ${
        activeCategories.length > 0
          ? `<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:18px;">
              <h2 style="margin:0 0 10px;font-size:14px;color:#0f172a;">Time Allocation by Category</h2>
              <table style="width:100%;border-collapse:collapse;font-size:13px;">${categoryRowsHtml}</table>
            </div>`
          : ''
      }

      <h2 style="margin:0 0 12px;font-size:15px;color:#0f172a;">Technical Updates</h2>
      ${updatesHtml}
    </div>
  </body>
</html>`;

  return {
    plain: textLines.join('\n'),
    html,
  };
}

export async function sendTechnicalReportEmail(
  accessToken: string,
  payload: EmailReportPayload,
): Promise<{ id: string; threadId: string }> {
  if (payload.to.length === 0) {
    throw new Error('At least one valid recipient email address is required.');
  }

  const boundary = `astro_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const { plain, html } = buildReportBodies(payload);

  const subject = stripHeaderControls(payload.subject) || 'Technical Update Report';
  const encodedSubject = `=?UTF-8?B?${encodeBase64Utf8(subject)}?=`;

  const headers: string[] = [
    `To: ${payload.to.map(stripHeaderControls).join(', ')}`,
  ];
  if (payload.cc.length > 0) {
    headers.push(`Cc: ${payload.cc.map(stripHeaderControls).join(', ')}`);
  }
  headers.push(
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    plain,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    html,
    '',
    `--${boundary}--`,
  );

  const rawMime = headers.join('\r\n');
  const raw = encodeBase64UrlUtf8(rawMime);

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gmail send failed (${res.status}): ${errText}`);
  }

  return (await res.json()) as { id: string; threadId: string };
}
