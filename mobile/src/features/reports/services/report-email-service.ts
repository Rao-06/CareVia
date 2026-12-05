import { apiRequest, isBackendConfigured } from '@/services/api';

import { describeReportPeriod, reportToText, type Report } from '../logic/build-report';
import { reportEmailSubject } from '../logic/report-email';

/**
 * Emailing a report.
 *
 * Real: when the Carevia server has email set up (Brevo, see backend
 * README), `serverReportEmail` sends it through POST /reports/email and the
 * screen says it was sent only after the server confirms the email service
 * accepted it.
 *
 * Demo: without a server, or when the server has no email set up, the demo
 * prepares the email exactly as it would be sent (recipient, subject, text)
 * but sends nothing: `delivered` is always false and the screen says
 * "No email was sent". No report leaves the phone.
 */
export interface PreparedReportEmail {
  to: string;
  subject: string;
  body: string;
  preparedAt: string;
  /** Only ever true when a real email service confirmed it was handed over for delivery. */
  delivered: boolean;
}

export interface ReportEmailService {
  readonly mode: 'demo';
  /** Whether this service can send real email. The demo cannot. */
  readonly delivers: false;
  prepare(to: string, report: Report): Promise<PreparedReportEmail>;
}

/** Pause so the "Preparing your report…" step is visible; nothing is sent during it. */
const PREPARE_DELAY_MS = 1200;

export const demoReportEmailService: ReportEmailService = {
  mode: 'demo',
  delivers: false,
  async prepare(to, report) {
    await new Promise((resolve) => setTimeout(resolve, PREPARE_DELAY_MS));
    return {
      to,
      subject: reportEmailSubject(report),
      body: reportToText(report),
      preparedAt: new Date().toISOString(),
      delivered: false,
    };
  },
};

export const reportEmailService: ReportEmailService = demoReportEmailService;

export interface SentReportEmail {
  to: string;
  subject: string;
  sentAt: string;
  /** True when the server attached the PDF. */
  attachedPdf?: boolean;
}

/** Real email through the Carevia server. */
export const serverReportEmail = {
  /** True when this app talks to a server that has email set up. */
  async available(): Promise<boolean> {
    if (!isBackendConfigured()) return false;
    try {
      return (await apiRequest<{ configured: boolean }>('GET', '/reports/email')).configured;
    } catch {
      return false;
    }
  },

  /**
   * Sends the report with its PDF attached (made on the phone), and the text
   * as a fallback. The server checks the address, consent and PDF again.
   */
  send(input: { to: string; consentForOther: boolean; report: Report; pdfBase64?: string | null }): Promise<SentReportEmail> {
    const { report } = input;
    return apiRequest<SentReportEmail>('POST', '/reports/email', {
      json: {
        to: input.to,
        consentForOther: input.consentForOther,
        title: `${report.sample ? '[SAMPLE] ' : ''}${report.title}`,
        period: describeReportPeriod(report),
        text: reportToText(report),
        ...(input.pdfBase64 ? { pdfBase64: input.pdfBase64 } : {}),
      },
      timeoutMs: 60_000,
    });
  },
};
