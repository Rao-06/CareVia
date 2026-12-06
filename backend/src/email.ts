import type { Config } from './config.js';
import { ApiError } from './http/errors.js';

export interface EmailAttachment {
  /** File name the recipient sees, e.g. "Carevia report.pdf". */
  name: string;
  /** The file, base64-encoded. */
  contentBase64: string;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: EmailAttachment[];
}

export interface Mailer {
  /** False when BREVO_API_KEY or EMAIL_FROM is missing: nothing can be sent. */
  readonly configured: boolean;
  /** Hands the email to Brevo; resolves with Brevo's message id once Brevo has accepted it. */
  send(email: OutgoingEmail): Promise<{ messageId: string | null }>;
}

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 15_000;

/**
 * Sends email through Brevo's transactional email API (free plan: 300 a day).
 * Uses Node's own fetch, so no extra package is needed. The API key is read
 * from the environment and never logged or returned.
 */
export function createMailer(config: Config): Mailer {
  const apiKey = config.BREVO_API_KEY;
  const from = config.EMAIL_FROM;
  if (!apiKey || !from) {
    return {
      configured: false,
      async send() {
        throw new ApiError(503, 'email_not_configured', 'Email is not set up on this Carevia server yet.');
      },
    };
  }
  return {
    configured: true,
    async send(email) {
      let response: Response;
      try {
        response = await fetch(BREVO_URL, {
          method: 'POST',
          headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({
            sender: { email: from, name: config.EMAIL_FROM_NAME },
            to: [{ email: email.to }],
            subject: email.subject,
            textContent: email.text,
            htmlContent: email.html,
            ...(email.attachments?.length
              ? { attachment: email.attachments.map((a) => ({ name: a.name, content: a.contentBase64 })) }
              : {}),
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new ApiError(502, 'email_failed', 'The email service could not be reached. Please try again later.');
      }
      if (!response.ok) {
        // Brevo's reason is for the server log only (it can mention the account); the patient gets a plain message.
        const detail = await response.text().catch(() => '');
        console.error(`[carevia] Brevo refused an email (${response.status}): ${detail.slice(0, 300)}`);
        throw new ApiError(502, 'email_failed', 'The email could not be sent. Please try again later.');
      }
      const data = (await response.json().catch(() => null)) as { messageId?: string } | null;
      return { messageId: data?.messageId ?? null };
    },
  };
}

/**
 * Sends without making the caller wait or fail: for notices that go with an
 * action that has already succeeded (an invitation, an approved payment).
 * Problems are logged for the operator; nothing is retried.
 */
export function sendInBackground(mailer: Mailer, email: OutgoingEmail, what: string): void {
  if (!mailer.configured) return;
  mailer.send(email).catch((error: unknown) => {
    console.error(`[carevia] ${what} email was not sent: ${error instanceof Error ? error.message : String(error)}`);
  });
}

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Carevia's email layout: a green header, a heading, paragraphs and an
 * optional highlighted box (a code, a medicine). Every value is escaped, so
 * nothing a user typed can turn into HTML. Returns the HTML and plain-text versions.
 */
export function brandedEmail(input: {
  heading: string;
  paragraphs: string[];
  /** Shown large in a box, e.g. a reset code or a medicine name. */
  highlight?: { label: string; value: string };
  /** A button with a link, e.g. "This wasn't me". */
  button?: { label: string; url: string };
  footer?: string;
}): { html: string; text: string } {
  const footer = input.footer ?? 'Carevia helps you keep track of your medicines. Carevia does not give medical advice.';
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#E8F8F0;font-family:Arial,Helvetica,sans-serif;color:#103D32">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden">
<tr><td style="background:#075943;padding:18px 24px;color:#FFFFFF;font-size:20px;font-weight:bold">Carevia</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 12px;font-size:20px;color:#064B3B">${escapeHtml(input.heading)}</h1>
${input.paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.5">${escapeHtml(p)}</p>`).join('\n')}
${
  input.highlight
    ? `<div style="margin:16px 0;padding:16px;border-radius:12px;background:#E4F4EC;text-align:center">
<div style="font-size:13px;color:#4E6A61">${escapeHtml(input.highlight.label)}</div>
<div style="font-size:26px;font-weight:bold;letter-spacing:2px;color:#064B3B">${escapeHtml(input.highlight.value)}</div></div>`
    : ''
}
${
  input.button
    ? `<p style="margin:20px 0"><a href="${escapeHtml(input.button.url)}" style="display:inline-block;background:#075943;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:12px">${escapeHtml(input.button.label)}</a></p>`
    : ''
}
<p style="margin:20px 0 0;font-size:12px;color:#4E6A61">${escapeHtml(footer)}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    input.heading,
    '',
    ...input.paragraphs,
    ...(input.highlight ? ['', `${input.highlight.label}: ${input.highlight.value}`] : []),
    ...(input.button ? ['', `${input.button.label}: ${input.button.url}`] : []),
    '',
    footer,
  ].join('\n');
  return { html, text };
}
