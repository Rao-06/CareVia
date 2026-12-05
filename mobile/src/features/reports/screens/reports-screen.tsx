import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import {
  AppText,
  BottomSheet,
  DateField,
  GlassButton,
  GlassCard,
  GlassHeader,
  GlassModal,
  ICON_SIZE,
  IconButton,
  LoadingState,
  NoticeBanner,
  Screen,
  SelectField,
} from '@/components/ui';
import { useAuth } from '@/features/auth/context/auth-provider';
import { MAX_RANGE_DAYS } from '@/features/history/constants';
import { lastDays, lastMonth, thisMonth, validateRange, type DateRange } from '@/features/history/logic/date-range';
import { useMedicines } from '@/features/medicines/context/medicines-provider';
import { usePrescriptions } from '@/features/prescriptions/context/prescriptions-provider';
import { useSchedules } from '@/features/schedules/context/schedules-provider';
import { isBackendConfigured } from '@/services/api';
import { spacing, useAppTheme } from '@/theme';
import { formatLongDate, formatTime, toIsoDate } from '@/utils/date';

import { EmailReportCard } from '../components/email-report-card';
import {
  REPORT_TYPES,
  buildReport,
  describeReportPeriod,
  reportToText,
  type Report,
  type ReportType,
} from '../logic/build-report';
import { sampleRecords } from '../logic/sample-data';
import { shareReportPdf } from '../services/report-pdf';

type QuickRange = 'last7' | 'last30' | 'thisMonth' | 'lastMonth';
const QUICK_RANGES: readonly { value: QuickRange | 'custom'; label: string }[] = [
  { value: 'last7', label: 'Last 7 days' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'custom', label: 'Choose dates' },
];
const quickRange = (value: QuickRange, now: Date): DateRange =>
  value === 'last7'
    ? lastDays(now, 7)
    : value === 'last30'
      ? lastDays(now, 30)
      : value === 'thisMonth'
        ? thisMonth(now)
        : lastMonth(now);

/** How many sections (e.g. days of an activity report) are shown before "Show more". */
const SECTIONS_PER_PAGE = 10;

/**
 * Reports: choose a type and dates, generate it on the phone from the
 * patient's own records, preview it, then share it if they want to. Only the
 * patient's own data is used (the same records the History screen shows).
 */
export function ReportsScreen() {
  const { colors } = useAppTheme();
  const { session } = useAuth();
  const user = session?.user ?? null;
  const medicines = useMedicines();
  const schedules = useSchedules();
  const prescriptions = usePrescriptions();

  const [type, setType] = useState<ReportType>('summary');
  const [range, setRange] = useState<{ from: string | null; to: string | null }>(() => lastDays(new Date(), 30));
  const [quick, setQuick] = useState<QuickRange | null>('last30');
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [shownSections, setShownSections] = useState(SECTIONS_PER_PAGE);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfProblem, setPdfProblem] = useState<string | null>(null);
  // After "Generate": a "Report ready" popup (download or email); the full report shows below only on request.
  const [popup, setPopup] = useState<'none' | 'ready' | 'email'>('none');
  const [showReport, setShowReport] = useState(false);
  const preview = !isBackendConfigured();

  const header = (
    <GlassHeader
      title="Reports"
      subtitle="Made from your own records"
      left={<IconButton icon="arrow-back" accessibilityLabel="Go back" onPress={() => router.back()} />}
    />
  );

  const loading =
    medicines.state.status === 'loading' ||
    schedules.state.status === 'loading' ||
    prescriptions.state.status === 'loading';
  const failed =
    medicines.state.status === 'error' || schedules.state.status === 'error' || prescriptions.state.status === 'error';

  // Any change to the choices clears the previous report, so a preview always matches what is shown above it.
  const change = () => {
    setReport(null);
    setShowReport(false);
    setError(null);
    setPdfProblem(null);
  };

  const generate = (sample: boolean) => {
    const now = new Date();
    const problem = validateRange(range, now);
    if (problem || !range.from || !range.to) {
      setError(problem);
      setReport(null);
      return;
    }
    const records = sample
      ? sampleRecords(now, user?.id ?? 'sample')
      : {
          schedules: schedules.schedules,
          medicines: medicines.medicines,
          log: schedules.log,
          prescriptions: prescriptions.prescriptions,
        };
    setError(null);
    setPdfProblem(null);
    setShownSections(SECTIONS_PER_PAGE);
    setShowReport(false);
    setPopup('ready');
    setReport(
      buildReport({
        type,
        range: { from: range.from, to: range.to },
        now,
        patientName: user?.fullName ?? '',
        ownUserId: user?.id ?? null,
        sample,
        ...records,
      }),
    );
  };

  const sharePdf = async () => {
    if (!report || pdfBusy) return;
    setPdfBusy(true);
    setPdfProblem(null);
    const result = await shareReportPdf(report);
    setPdfBusy(false);
    if (result.status === 'unavailable') {
      setPdfProblem('This phone cannot share files from Carevia. You can still share the report as text.');
    } else if (result.status === 'failed') {
      setPdfProblem(result.message);
    }
  };

  const share = () => {
    if (!report) return;
    Share.share({ title: `Carevia — ${report.title}`, message: reportToText(report) }).catch(() => undefined);
  };

  if (loading) {
    return (
      <Screen header={header}>
        <LoadingState message="Loading your records…" />
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      {failed ? (
        <NoticeBanner
          tone="danger"
          title="Some records could not be loaded"
          message="A report now would be incomplete. Please check your connection and go back to try again."
        />
      ) : null}

      <GlassCard>
        <AppText variant="heading">1. Choose a report</AppText>
        <SelectField
          label="Report"
          icon="document-text-outline"
          options={REPORT_TYPES}
          value={type}
          hint={REPORT_TYPES.find((t) => t.value === type)?.description}
          onChange={(v) => {
            setType(v);
            change();
          }}
        />
      </GlassCard>

      <GlassCard>
        <AppText variant="heading">2. Choose the dates</AppText>
        <SelectField
          label="Period"
          icon="calendar-outline"
          options={QUICK_RANGES}
          value={quick ?? 'custom'}
          onChange={(v) => {
            const next = v === 'custom' ? null : v;
            setQuick(next);
            if (next) setRange(quickRange(next, new Date()));
            change();
          }}
        />
        <DateField
          label="Start date"
          value={range.from}
          maximumDate={new Date()}
          onChange={(from) => {
            setRange((r) => ({ ...r, from }));
            setQuick(null);
            change();
          }}
        />
        <DateField
          label="End date"
          value={range.to}
          maximumDate={new Date()}
          onChange={(to) => {
            setRange((r) => ({ ...r, to }));
            setQuick(null);
            change();
          }}
        />
        <AppText variant="caption" color="textSecondary">
          Only records from these dates are included, counting both days. Up to {MAX_RANGE_DAYS} days.
        </AppText>
        {error ? <NoticeBanner tone="warning" message={error} /> : null}
      </GlassCard>

      <GlassButton
        title="Generate report"
        disabled={failed}
        icon={<Ionicons name="document-text-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
        onPress={() => generate(false)}
      />
      {pdfBusy ? <LoadingState message="Making your PDF…" /> : null}
      {pdfProblem && !showReport ? <NoticeBanner tone="warning" title="PDF not made" message={pdfProblem} /> : null}
      {preview ? (
        <GlassButton
          title="Try a sample report (demo data)"
          variant="ghost"
          size="sm"
          onPress={() => generate(true)}
        />
      ) : null}

      {report ? (
        <>
          <GlassModal
            visible={popup === 'ready'}
            title="Report ready"
            closeLabel="Close"
            onClose={() => setPopup('none')}
            actions={
              <>
                <GlassButton
                  title="Download PDF"
                  loading={pdfBusy}
                  icon={<Ionicons name="download-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
                  onPress={() => {
                    // The phone's share sheet cannot open over this popup: close it first.
                    setPopup('none');
                    setTimeout(() => void sharePdf(), 400);
                  }}
                />
                {user ? (
                  <GlassButton
                    title="Send to email"
                    variant="outline"
                    icon={<Ionicons name="mail-outline" size={ICON_SIZE.md} color={colors.primary} />}
                    onPress={() => {
                      // Two popups can't animate at once on phones: open the email sheet once this one has closed.
                      setPopup('none');
                      setTimeout(() => setPopup('email'), 350);
                    }}
                  />
                ) : null}
              </>
            }>
            <View style={styles.readyIcon}>
              <Ionicons name="checkmark-circle" size={48} color={colors.success} />
            </View>
            <AppText variant="bodyStrong" align="center">
              {report.title}
            </AppText>
            <AppText color="textSecondary" align="center">
              {describeReportPeriod(report)}
            </AppText>
            {report.sample ? (
              <NoticeBanner tone="warning" title="SAMPLE REPORT" message="Made from made-up demonstration data, not your records." />
            ) : null}
            <GlassButton
              title="View report on screen"
              variant="ghost"
              onPress={() => {
                setShowReport(true);
                setPopup('none');
              }}
            />
          </GlassModal>

          {user ? (
            <BottomSheet visible={popup === 'email'} title="Send to email" onClose={() => setPopup('none')}>
              <EmailReportCard key={report.generatedAt} report={report} ownEmail={user.email} />
            </BottomSheet>
          ) : null}
        </>
      ) : null}

      {report && showReport ? (
        <>
          <GlassCard>
            {report.sample ? (
              <NoticeBanner
                tone="warning"
                title="SAMPLE REPORT"
                message="Made from made-up demonstration data, not your records. Nothing was saved."
              />
            ) : null}
            <AppText variant="heading" color="primaryDeep" accessibilityRole="header">
              {report.title}
            </AppText>
            <ReportLine label="Patient" value={report.patientName} />
            <ReportLine label="Period" value={describeReportPeriod(report)} />
            <ReportLine
              label="Made on"
              value={`${formatLongDate(toIsoDate(new Date(report.generatedAt)))} at ${formatTime(new Date(report.generatedAt))}`}
            />
          </GlassCard>

          {report.sections.slice(0, shownSections).map((section, i) => (
            <GlassCard key={`${section.heading}-${i}`}>
              <AppText variant="heading" accessibilityRole="header">
                {section.heading}
              </AppText>
              {section.rows.length === 0 ? (
                <AppText color="textSecondary">{section.empty ?? 'Nothing to show.'}</AppText>
              ) : (
                section.rows.map((row, j) => <ReportLine key={`${row.label}-${j}`} label={row.label} value={row.value} />)
              )}
            </GlassCard>
          ))}
          {report.sections.length > shownSections ? (
            <GlassButton
              title={`Show more (${report.sections.length - shownSections} more)`}
              variant="outline"
              onPress={() => setShownSections((n) => n + SECTIONS_PER_PAGE)}
            />
          ) : null}

          <GlassCard>
            {report.notes.map((note) => (
              <AppText key={note} variant="caption" color="textSecondary">
                {note}
              </AppText>
            ))}
          </GlassCard>

          <GlassButton
            title="Save or share as PDF"
            loading={pdfBusy}
            icon={<Ionicons name="download-outline" size={ICON_SIZE.md} color={colors.onPrimary} />}
            onPress={sharePdf}
          />
          {pdfProblem ? <NoticeBanner tone="warning" message={pdfProblem} /> : null}
          <GlassButton
            title="Share as text"
            variant="outline"
            icon={<Ionicons name="share-outline" size={ICON_SIZE.md} color={colors.primary} />}
            onPress={share}
          />
          <AppText variant="caption" color="textSecondary" align="center">
            Both open your phone&apos;s share options: save the PDF to Files or Drive, print it, or send it with your own
            email or messaging app. Carevia does not upload or send it anywhere by itself.
          </AppText>

          {user ? (
            <GlassButton
              title="Send to email"
              variant="outline"
              icon={<Ionicons name="mail-outline" size={ICON_SIZE.md} color={colors.primary} />}
              onPress={() => setPopup('email')}
            />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function ReportLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line} accessible>
      <AppText variant="label" color="textSecondary">
        {label}
      </AppText>
      <AppText>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  readyIcon: {
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  line: {
    gap: 2,
  },
});
