import { breakdownByMedicine, buildHistory, countEntries } from '@/features/history/logic/build-history';
import { rangeDays, type DateRange } from '@/features/history/logic/date-range';
import type { HistoryCounts, HistoryEntry } from '@/features/history/types';
import { describeRecord, formatShare, recordedLate } from '@/features/history/utils/format';
import type { Medicine } from '@/features/medicines/types';
import type { Prescription } from '@/features/prescriptions/types';
import type { DoseLogEntry, MedicationSchedule } from '@/features/schedules/types';
import { formatDayHeading, formatLongDate, formatTime, fromIsoDate, toIsoDate } from '@/utils/date';

/**
 * Reports are made on the phone from the signed-in patient's own records
 * (the same data the History screen uses). Nothing is sent to a server, and
 * a report only ever states what was recorded in Carevia: no judgements,
 * scores or medical advice.
 */
export type ReportType = 'activity' | 'adherence' | 'summary' | 'prescriptions' | 'full';

export const REPORT_TYPES: readonly { value: ReportType; label: string; description: string }[] = [
  {
    value: 'summary',
    label: 'Taken / Skipped / Missed Summary',
    description: 'Totals for the period, overall and for each medicine.',
  },
  {
    value: 'adherence',
    label: 'Medication Adherence Report',
    description: 'How many planned doses were marked as taken, by medicine and by day.',
  },
  {
    value: 'activity',
    label: 'Medication Activity Report',
    description: 'Every planned dose, day by day: its time and what was recorded.',
  },
  {
    value: 'prescriptions',
    label: 'Prescription Records Report',
    description: 'Prescriptions dated in the period and the medicines added from them.',
  },
  {
    value: 'full',
    label: 'Selected Date Range Report',
    description: 'Everything above for the dates you choose.',
  },
];

export interface ReportRow {
  label: string;
  value: string;
}

export interface ReportSection {
  heading: string;
  rows: ReportRow[];
  /** Shown instead of rows when there are none. */
  empty?: string;
}

export interface Report {
  type: ReportType;
  title: string;
  patientName: string;
  range: DateRange;
  days: number;
  generatedAt: string;
  sections: ReportSection[];
  notes: string[];
  /** Made from made-up demonstration data, not the patient's records. */
  sample: boolean;
}

export interface ReportInput {
  type: ReportType;
  range: DateRange;
  now: Date;
  patientName: string;
  ownUserId: string | null;
  schedules: MedicationSchedule[];
  medicines: Medicine[];
  log: DoseLogEntry[];
  prescriptions: Prescription[];
  sample?: boolean;
}

const TAKEN_NOTE =
  '"Taken" means the dose was marked as taken in Carevia by the patient or their caregiver. Carevia cannot confirm that a medicine was actually taken. A dose counts as missed only when nothing was marked within its time window; doses still due today are not counted.';
const OWN_RECORDS_NOTE = 'This report contains only the records kept in Carevia. It is not medical advice.';
const SAMPLE_NOTE = 'SAMPLE REPORT: made from made-up demonstration data, not from real records.';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function totalsSection(counts: HistoryCounts): ReportSection {
  if (counts.counted === 0 && counts.due === 0) {
    return { heading: 'Totals', rows: [], empty: 'No past planned doses in this period.' };
  }
  const rows: ReportRow[] = [
    { label: 'Planned doses counted', value: String(counts.counted) },
    {
      label: 'Marked as taken',
      value: counts.counted ? `${counts.taken} (${formatShare(counts.taken / counts.counted)})` : '0',
    },
    { label: 'Skipped', value: String(counts.skipped) },
    { label: 'Missed (nothing marked in time)', value: String(counts.missed) },
  ];
  if (counts.due) rows.push({ label: 'Still due today (not counted)', value: String(counts.due) });
  return { heading: 'Totals', rows };
}

function byMedicineSection(entries: HistoryEntry[]): ReportSection {
  return {
    heading: 'By medicine',
    rows: breakdownByMedicine(entries).map((m) => ({
      label: [m.name, m.strength].filter(Boolean).join(' '),
      value: m.counted
        ? `${m.taken} of ${m.counted} marked as taken (${formatShare(m.taken / m.counted)}) · ${m.skipped} skipped · ${m.missed} missed`
        : 'No past planned doses',
    })),
    empty: 'No medicines with planned doses in this period.',
  };
}

function byDaySection(entries: HistoryEntry[]): ReportSection {
  const days = new Map<string, HistoryEntry[]>();
  for (const e of entries) days.set(e.day, [...(days.get(e.day) ?? []), e]);
  return {
    heading: 'By day',
    rows: [...days.keys()].sort().map((day) => {
      const c = countEntries(days.get(day)!);
      return {
        label: formatDayHeading(fromIsoDate(day)),
        value: c.counted ? `${c.taken} of ${c.counted} marked as taken` : `${plural(c.due, 'dose')} still due`,
      };
    }),
    empty: 'No past planned doses in this period.',
  };
}

function doseValue(entry: HistoryEntry, ownUserId: string | null): string {
  const { dose, status } = entry;
  if (status === 'missed') return 'Missed: nothing marked in time';
  if (status === 'due') return 'Due: not marked yet';
  if (!dose.record) return status;
  const late = recordedLate(dose.scheduledAt, dose.dueWindowMinutes, dose.record) ? ' (marked late)' : '';
  return `${describeRecord(dose.record, ownUserId)}${late}`;
}

/** One section per day, oldest first, each dose with its time and what was recorded. */
function activitySections(entries: HistoryEntry[], ownUserId: string | null): ReportSection[] {
  const days = new Map<string, HistoryEntry[]>();
  for (const e of entries) days.set(e.day, [...(days.get(e.day) ?? []), e]);
  const sections = [...days.keys()].sort().map((day) => ({
    heading: formatDayHeading(fromIsoDate(day)),
    rows: days
      .get(day)!
      .sort((a, b) => a.dose.scheduledAt.localeCompare(b.dose.scheduledAt))
      .map((e) => ({
        label: `${formatTime(new Date(e.dose.scheduledAt))} · ${[e.dose.medicineName, e.dose.strength].filter(Boolean).join(' ')}${e.medicineRemoved ? ' (deleted)' : ''}`,
        value: doseValue(e, ownUserId),
      })),
  }));
  return sections.length ? sections : [{ heading: 'Doses', rows: [], empty: 'No past planned doses in this period.' }];
}

/** The day a prescription belongs to: the date written on it, or the day it was added. */
export function prescriptionDay(p: Prescription): string {
  return p.issuedDate ?? toIsoDate(new Date(p.createdAt));
}

function prescriptionsSection(prescriptions: Prescription[], medicines: Medicine[], range: DateRange): ReportSection {
  const inRange = prescriptions
    .filter((p) => {
      const day = prescriptionDay(p);
      return day >= range.from && day <= range.to;
    })
    .sort((a, b) => prescriptionDay(a).localeCompare(prescriptionDay(b)));
  return {
    heading: 'Prescriptions',
    rows: inRange.map((p) => {
      const added = medicines.filter((m) => m.prescriptionId === p.id);
      const found = p.extraction?.candidates.length ?? null;
      const parts = [
        p.issuedDate ? `Dated ${formatLongDate(p.issuedDate)}` : `Added ${formatLongDate(prescriptionDay(p))}`,
        found !== null ? `${plural(found, 'medicine')} read from the photo` : null,
        added.length ? `Added to medicines: ${added.map((m) => [m.name, m.strength].filter(Boolean).join(' ')).join(', ')}` : 'No medicines added from it',
        p.notes ? `Notes: ${p.notes}` : null,
      ];
      return {
        label: p.doctorName ? `Prescription from ${p.doctorName}` : 'Prescription',
        value: parts.filter(Boolean).join('\n'),
      };
    }),
    empty: 'No prescriptions dated in this period.',
  };
}

/** Builds a report for the chosen type and dates. Pure: the same input always gives the same report. */
export function buildReport(input: ReportInput): Report {
  const { type, range, now, schedules, medicines, log, prescriptions, ownUserId } = input;
  const entries = buildHistory({ now, range, schedules, medicines, log });
  const counts = countEntries(entries);
  const sections: ReportSection[] = [];

  if (type === 'summary') sections.push(totalsSection(counts), byMedicineSection(entries));
  if (type === 'adherence') sections.push(totalsSection(counts), byMedicineSection(entries), byDaySection(entries));
  if (type === 'activity') sections.push(...activitySections(entries, ownUserId));
  if (type === 'prescriptions') sections.push(prescriptionsSection(prescriptions, medicines, range));
  if (type === 'full') {
    sections.push(
      totalsSection(counts),
      byMedicineSection(entries),
      prescriptionsSection(prescriptions, medicines, range),
      ...activitySections(entries, ownUserId),
    );
  }

  const notes = [type === 'prescriptions' ? null : TAKEN_NOTE, OWN_RECORDS_NOTE].filter((n): n is string => n !== null);
  if (input.sample) notes.unshift(SAMPLE_NOTE);

  return {
    type,
    title: REPORT_TYPES.find((t) => t.value === type)!.label,
    patientName: input.patientName,
    range,
    days: rangeDays(range),
    generatedAt: now.toISOString(),
    sections,
    notes,
    sample: input.sample === true,
  };
}

/** "1 December 2026 to 15 December 2026 (15 days)". */
export function describeReportPeriod(report: Pick<Report, 'range' | 'days'>): string {
  const { from, to } = report.range;
  const span = from === to ? formatLongDate(from) : `${formatLongDate(from)} to ${formatLongDate(to)}`;
  return `${span} (${plural(report.days, 'day')})`;
}

/** Plain text for sharing (the patient chooses where it goes). */
export function reportToText(report: Report): string {
  const generated = new Date(report.generatedAt);
  const lines = [
    `Carevia — ${report.title}`,
    ...(report.sample ? ['SAMPLE (demonstration data)'] : []),
    `Patient: ${report.patientName}`,
    `Period: ${describeReportPeriod(report)}`,
    `Made on: ${formatLongDate(toIsoDate(generated))} at ${formatTime(generated)}`,
  ];
  for (const section of report.sections) {
    lines.push('', section.heading.toUpperCase());
    if (section.rows.length === 0) lines.push(section.empty ?? 'Nothing to show.');
    for (const row of section.rows) lines.push(`• ${row.label}: ${row.value.replace(/\n/g, '; ')}`);
  }
  lines.push('', ...report.notes);
  return lines.join('\n');
}
