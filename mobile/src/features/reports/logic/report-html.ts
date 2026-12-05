import { colors } from '@/theme/colors';
import { formatLongDate, formatTime, toIsoDate } from '@/utils/date';

import { describeReportPeriod, type Report } from './build-report';

/**
 * The printable (PDF) version of a report: the same content as the preview
 * and the shared text, laid out for A4 in Carevia's colours. Every value is
 * escaped, so text from the patient's records (medicine names, notes) can
 * never be read as HTML. No images or remote resources are included.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const text = (value: string) => escapeHtml(value).replace(/\n/g, '<br>');

export function reportFileTitle(report: Report): string {
  return `${report.sample ? 'SAMPLE ' : ''}Carevia ${report.title} ${report.range.from} to ${report.range.to}`;
}

export function reportToHtml(report: Report): string {
  const generated = new Date(report.generatedAt);
  const sections = report.sections
    .map((section) => {
      const body =
        section.rows.length === 0
          ? `<p class="empty">${text(section.empty ?? 'Nothing to show.')}</p>`
          : `<table>${section.rows
              .map((row) => `<tr><th>${text(row.label)}</th><td>${text(row.value)}</td></tr>`)
              .join('')}</table>`;
      return `<section><h2>${text(section.heading)}</h2>${body}</section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(reportFileTitle(report))}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: -apple-system, Roboto, "Segoe UI", Arial, sans-serif; color: ${colors.text}; font-size: 11pt; line-height: 1.45; margin: 0; }
  header { border-bottom: 3px solid ${colors.primary}; padding-bottom: 10px; margin-bottom: 14px; }
  .brand { color: ${colors.primary}; font-weight: 700; font-size: 12pt; letter-spacing: 0.5px; }
  h1 { color: ${colors.primaryDeep}; font-size: 18pt; margin: 4px 0 8px; }
  .meta { color: ${colors.textSecondary}; margin: 0; }
  .meta b { color: ${colors.text}; }
  .sample { background: ${colors.warningSoft}; color: ${colors.warning}; border: 1px solid ${colors.warning}; border-radius: 6px; padding: 8px 10px; font-weight: 700; margin-bottom: 12px; }
  section { margin: 0 0 14px; page-break-inside: avoid; }
  h2 { color: ${colors.primary}; font-size: 12.5pt; margin: 0 0 6px; padding-bottom: 3px; border-bottom: 1px solid ${colors.surfaceMuted}; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; vertical-align: top; padding: 4px 6px; border-bottom: 1px solid ${colors.surfaceMuted}; }
  th { width: 38%; font-weight: 600; color: ${colors.textSecondary}; }
  .empty { color: ${colors.textSecondary}; margin: 0; }
  footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid ${colors.surfaceMuted}; color: ${colors.textSecondary}; font-size: 9pt; }
  footer p { margin: 0 0 4px; }
</style>
</head>
<body>
${report.sample ? '<div class="sample">SAMPLE REPORT: made from made-up demonstration data, not real records.</div>' : ''}
<header>
  <div class="brand">CAREVIA</div>
  <h1>${text(report.title)}</h1>
  <p class="meta"><b>Patient:</b> ${text(report.patientName)}</p>
  <p class="meta"><b>Period:</b> ${text(describeReportPeriod(report))}</p>
  <p class="meta"><b>Made on:</b> ${text(`${formatLongDate(toIsoDate(generated))} at ${formatTime(generated)}`)}</p>
</header>
${sections}
<footer>${report.notes.map((note) => `<p>${text(note)}</p>`).join('')}</footer>
</body>
</html>`;
}
