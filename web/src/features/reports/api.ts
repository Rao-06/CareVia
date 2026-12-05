import { apiRequest, apiUrl } from '@/services/api';
import type { DateRange, Granularity } from '@/utils/date-range';

/**
 * Reports (Module 12): aggregate figures only. No report lists individual
 * users or touches medical data; money is verified payments only.
 */

export type ReportKind = 'users' | 'subscriptions' | 'sales' | 'caregivers' | 'platform';
export type ValueFormat = 'count' | 'money' | 'decimal';

export interface ReportColumn {
  key: string;
  label: string;
  format: ValueFormat | 'text';
}

export interface Report {
  kind: ReportKind;
  title: string;
  description: string;
  range: DateRange & { tz: string; granularity: Granularity };
  currency: string;
  summary: { key: string; label: string; value: number | null; format: ValueFormat; note?: string }[];
  series: { columns: (ReportColumn & { format: ValueFormat })[]; rows: ({ bucket: string } & Record<string, number>)[] };
  tables: { title: string; columns: ReportColumn[]; rows: Record<string, string | number>[] }[];
}

export const getReport = (kind: ReportKind, range: DateRange, tz: string, granularity: Granularity, signal?: AbortSignal) =>
  apiRequest<Report>('GET', `/admin/reports/${kind}`, { query: { ...range, tz, granularity }, signal });

/** A plain link: the browser sends the admin cookie, and the backend records the download. */
export const reportCsvUrl = (kind: ReportKind, range: DateRange, tz: string, granularity: Granularity) =>
  apiUrl(`/admin/reports/${kind}/export`, { ...range, tz, granularity });
