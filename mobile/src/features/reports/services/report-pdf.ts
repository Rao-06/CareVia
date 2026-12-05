import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import type { Report } from '../logic/build-report';
import { reportFileTitle, reportToHtml } from '../logic/report-html';

export type PdfResult = { status: 'shared' } | { status: 'unavailable' } | { status: 'failed'; message: string };

/**
 * Makes a PDF of the report on the phone and opens the phone's share sheet,
 * where the patient can save it to Files or Drive, print it, or send it with
 * their own apps. Carevia does not upload it anywhere. The file is written to
 * Carevia's private cache folder, which other apps cannot read and the system
 * clears when space is needed.
 */
export async function shareReportPdf(report: Report): Promise<PdfResult> {
  try {
    if (!(await Sharing.isAvailableAsync())) return { status: 'unavailable' };
    const { uri } = await Print.printToFileAsync({ html: reportToHtml(report) });
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: reportFileTitle(report),
    });
    return { status: 'shared' };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    // An app built before the PDF modules were added cannot make PDFs until it is rebuilt.
    if (/native module|ExpoPrint|ExpoSharing|not available/i.test(text)) {
      return {
        status: 'failed',
        message: 'This copy of the app cannot make PDFs yet. Rebuild it (npx expo run:android) and try again.',
      };
    }
    return { status: 'failed', message: 'The PDF could not be made. Please try again, or share the report as text.' };
  }
}

/**
 * The report as a PDF, base64-encoded, for attaching to an email. Made on the
 * phone like the download. Null when this phone cannot make it (the email
 * then carries the report as text instead).
 */
export async function reportPdfBase64(report: Report): Promise<string | null> {
  try {
    const { base64 } = await Print.printToFileAsync({ html: reportToHtml(report), base64: true });
    return base64 ?? null;
  } catch {
    return null;
  }
}
