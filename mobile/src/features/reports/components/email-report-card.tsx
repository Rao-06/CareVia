import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText, Checkbox, GlassButton, GlassCard, GlassInput, ICON_SIZE, InfoRow, NoticeBanner } from '@/components/ui';
import { radius, spacing, useAppTheme } from '@/theme';

import type { Report } from '../logic/build-report';
import { OTHER_ADDRESS_CONSENT, checkReportRecipient } from '../logic/report-email';
import { ApiError } from '@/services/api';

import {
  reportEmailService,
  serverReportEmail,
  type PreparedReportEmail,
  type SentReportEmail,
} from '../services/report-email-service';
import { reportPdfBase64 } from '../services/report-pdf';

type Phase =
  | { kind: 'idle' }
  | { kind: 'preparing' }
  | { kind: 'prepared'; email: PreparedReportEmail }
  | { kind: 'sent'; email: SentReportEmail }
  | { kind: 'error'; message: string };

/**
 * "Email this report": shows the registered email and lets the patient
 * confirm or change the destination.
 * - Real (the server has email set up): sends it, and says it was sent only
 *   after the server confirms the email service accepted it.
 * - DEMO (no server, or no email set up): prepares the email and then says
 *   plainly that nothing was sent.
 * Mount with key={report.generatedAt} so it resets for every new report.
 */
export function EmailReportCard({ report, ownEmail }: { report: Report; ownEmail: string }) {
  const { colors } = useAppTheme();
  const [to, setTo] = useState(ownEmail);
  const [consent, setConsent] = useState(false);
  const [problem, setProblem] = useState<{ field: 'to' | 'consent'; message: string } | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [mode, setMode] = useState<'checking' | 'real' | 'demo'>('checking');

  useEffect(() => {
    let active = true;
    serverReportEmail.available().then((real) => active && setMode(real ? 'real' : 'demo'));
    return () => {
      active = false;
    };
  }, []);

  const isOwn = to.trim().toLowerCase() === ownEmail.trim().toLowerCase();

  const prepare = async () => {
    const check = checkReportRecipient({ to, ownEmail, consentForOther: consent });
    if (!check.ok) {
      setProblem({ field: check.field, message: check.message });
      return;
    }
    setProblem(null);
    setPhase({ kind: 'preparing' });
    try {
      if (mode === 'real') {
        const pdfBase64 = await reportPdfBase64(report);
        setPhase({ kind: 'sent', email: await serverReportEmail.send({ to: check.to, consentForOther: consent, report, pdfBase64 }) });
      } else {
        setPhase({ kind: 'prepared', email: await reportEmailService.prepare(check.to, report) });
      }
    } catch (error) {
      setPhase({
        kind: 'error',
        message:
          error instanceof ApiError && error.status > 0
            ? error.message
            : mode === 'real'
              ? 'The email could not be sent. Please check your connection and try again.'
              : 'The email could not be prepared. Please try again.',
      });
    }
  };

  return (
    <GlassCard>
      <View style={styles.titleRow}>
        <AppText variant="heading" style={styles.flex}>
          Email this report
        </AppText>
        {mode === 'demo' ? (
          <View style={[styles.demoTag, { backgroundColor: colors.warningSoft }]}>
            <AppText variant="label" color="warning">
              DEMO
            </AppText>
          </View>
        ) : null}
      </View>
      {mode === 'demo' ? (
        <AppText variant="caption" color="textSecondary">
          Email is not connected yet. This shows what would be sent, but no email is sent.
        </AppText>
      ) : mode === 'real' ? (
        <AppText variant="caption" color="textSecondary">
          Carevia emails the report from its own address, with the PDF attached. No photos are included.
        </AppText>
      ) : (
        <View style={styles.checking}>
          <ActivityIndicator color={colors.emerald} />
          <AppText variant="caption" color="textSecondary">
            Checking email…
          </AppText>
        </View>
      )}

      <InfoRow icon="person-circle-outline" label="Your registered email" value={ownEmail} />

      {phase.kind === 'sent' ? (
        <>
          <NoticeBanner
            tone="success"
            title="Email sent"
            message={`Carevia handed your report${phase.email.attachedPdf ? ' (PDF attached)' : ''} to its email service for ${phase.email.to}. It usually arrives within a few minutes; check the spam folder if it doesn't.`}
          />
          <InfoRow icon="text-outline" label="Subject" value={phase.email.subject} />
          <GlassButton title="Send to another address" variant="outline" onPress={() => setPhase({ kind: 'idle' })} />
        </>
      ) : phase.kind === 'prepared' ? (
        <>
          <NoticeBanner
            tone="warning"
            title="Demo: no email was sent"
            message={`When email is connected, Carevia would send this report to ${phase.email.to}. For now nothing has left your phone.`}
          />
          <InfoRow icon="mail-outline" label="To" value={phase.email.to} />
          <InfoRow icon="text-outline" label="Subject" value={phase.email.subject} />
          <InfoRow
            icon="document-text-outline"
            label="Contents"
            value="The report shown above, as text. No photos are included."
          />
          <GlassButton
            title="Change the address"
            variant="outline"
            size="sm"
            onPress={() => setPhase({ kind: 'idle' })}
          />
        </>
      ) : (
        <>
          <GlassInput
            label="Send to"
            value={to}
            onChangeText={(v) => {
              setTo(v);
              setConsent(false);
              setProblem(null);
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            hint={isOwn ? 'Your registered email.' : 'Not your registered email.'}
            error={problem?.field === 'to' ? problem.message : null}
          />
          {!isOwn ? (
            <>
              <NoticeBanner
                tone="info"
                message="This report contains your health information. Only send it to someone you trust, such as your doctor."
              />
              <Checkbox
                label={OTHER_ADDRESS_CONSENT}
                checked={consent}
                onChange={(v) => {
                  setConsent(v);
                  setProblem(null);
                }}
                error={problem?.field === 'consent' ? problem.message : null}
              />
            </>
          ) : null}
          {phase.kind === 'preparing' ? (
            <View
              style={[styles.preparing, { backgroundColor: colors.primarySoft }]}
              accessible
              accessibilityLiveRegion="polite"
              accessibilityLabel={mode === 'real' ? 'Sending your report' : 'Preparing your report'}>
              <ActivityIndicator color={colors.emerald} />
              <AppText>{mode === 'real' ? 'Sending your report…' : 'Preparing your report…'}</AppText>
            </View>
          ) : null}
          {phase.kind === 'error' ? <NoticeBanner tone="danger" message={phase.message} /> : null}
          <GlassButton
            title={mode === 'real' ? 'Send email' : 'Prepare email (demo)'}
            variant={mode === 'real' ? 'primary' : 'secondary'}
            disabled={mode === 'checking'}
            loading={phase.kind === 'preparing'}
            icon={<Ionicons name="mail-outline" size={ICON_SIZE.md} color={mode === 'real' ? colors.onPrimary : colors.primary} />}
            onPress={prepare}
          />
        </>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  demoTag: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  checking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  preparing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
  },
});
