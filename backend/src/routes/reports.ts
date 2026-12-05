import express, { Router } from 'express';
import { z } from 'zod';

import { brandedEmail, type Mailer } from '../email.js';
import { currentUser } from '../http/auth.js';
import { badRequest } from '../http/errors.js';
import { createLimiter } from '../http/rate-limit.js';

/** Most report emails one account can send a day (Brevo's free plan allows 300 a day in total). */
export const REPORT_EMAILS_PER_DAY = 10;
/** Largest PDF accepted for attaching. */
export const MAX_REPORT_PDF_BYTES = 5 * 1024 * 1024;

const emailBody = z.object({
  to: z.email().max(254),
  /** Required when `to` is not the account's own email: the patient confirmed sharing health information. */
  consentForOther: z.boolean().default(false),
  title: z.string().trim().min(1).max(120),
  period: z.string().trim().min(1).max(120),
  /** The report as plain text, made on the phone from the patient's own records (the email body fallback). */
  text: z.string().min(1).max(150_000),
  /** The report as a PDF made on the phone, base64-encoded. Attached when given. */
  pdfBase64: z
    .string()
    .max(Math.ceil((MAX_REPORT_PDF_BYTES * 4) / 3) + 4, 'The PDF is too large to email. Please download it instead.')
    .optional(),
});

/** A PDF made on the phone: must really be a PDF (checked from its first bytes), not just say so. */
function checkPdf(base64: string): string {
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length === 0 || bytes.length > MAX_REPORT_PDF_BYTES) {
    throw badRequest('The PDF is too large to email. Please download it instead.', 'invalid_pdf');
  }
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw badRequest('The report file is not a PDF.', 'invalid_pdf');
  return bytes.toString('base64');
}

/** "Medication Adherence Report" → "Carevia - Medication Adherence Report.pdf" (safe for every mail app). */
const pdfName = (title: string) => `Carevia - ${title.replace(/[^\w .()-]+/g, '').trim() || 'Report'}.pdf`;

/**
 * GET /reports/email   whether this server can send email ({ configured })
 * POST /reports/email  emails a report the patient made on the phone, with its PDF attached
 *
 * Only to the account's own email, or to another address the patient
 * confirmed they want to share their health information with. The email
 * itself is built here from plain text (never HTML from the app), and the
 * attachment must be a real PDF. Nothing is stored.
 */
export function reportRoutes(mailer: Mailer): Router {
  const router = Router();
  const limiter = createLimiter({
    windowMs: 24 * 60 * 60_000,
    max: REPORT_EMAILS_PER_DAY,
    message: `You can email up to ${REPORT_EMAILS_PER_DAY} reports a day. Please try again tomorrow, or download the PDF instead.`,
  });

  router.get('/email', (_req, res) => {
    res.json({ configured: mailer.configured });
  });

  // A PDF needs more room than the 200 KB allowed for other requests.
  router.post('/email', express.json({ limit: '8mb' }), async (req, res) => {
    const user = currentUser(req);
    const body = emailBody.parse(req.body ?? {});
    const own = body.to.trim().toLowerCase() === user.email.trim().toLowerCase();
    if (!own && !body.consentForOther) {
      throw badRequest('Please confirm that you want to share your health information with this address.', 'consent_required');
    }
    const pdf = body.pdfBase64 ? checkPdf(body.pdfBase64) : null;
    limiter.hit(user.id);

    const subject = `Carevia report: ${body.title}`;
    const intro = own
      ? `Here is the report you made in Carevia for ${body.period}.`
      : `${user.fullName} chose to share this Carevia report with you. It covers ${body.period}.`;
    const content = brandedEmail({
      heading: body.title,
      paragraphs: pdf
        ? [intro, 'The full report is attached as a PDF. You can open it, save it, or print it.']
        : [intro, ...body.text.split(/\n{2,}/)],
      footer: 'Made in the Carevia app from the patient’s own records. Carevia does not give medical advice.',
    });

    const sent = await mailer.send({
      to: body.to.trim(),
      subject,
      text: pdf ? `${content.text}\n\n---\n\n${body.text}` : content.text,
      html: content.html,
      attachments: pdf ? [{ name: pdfName(body.title), contentBase64: pdf }] : undefined,
    });
    res.json({ to: body.to.trim(), subject, sentAt: new Date().toISOString(), messageId: sent.messageId, attachedPdf: Boolean(pdf) });
  });

  return router;
}
