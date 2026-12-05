import { randomUUID } from 'node:crypto';

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

import { MEDICINE_FORMS } from '../http/schemas.js';
import type { ImageType } from '../uploads.js';

/**
 * Automatic prescription reading (AI OCR) with Claude.
 *
 * Safety rules (from Carevia's healthcare principles):
 * - Claude only transcribes what is written. It must never guess, complete or
 *   suggest a medicine, strength, amount or instruction.
 * - Every value carries a confidence; anything uncertain is "low" and shown to
 *   the patient as "Please check". Unreadable values are left empty.
 * - Nothing is added to the patient's medicines here. The app shows every
 *   result for the patient to review, correct and confirm first.
 *
 * The same rules apply to the Gemini reader (gemini-reader.ts), which uses
 * this prompt and output shape. The API key lives only on the server (ANTHROPIC_API_KEY). Photos and results
 * are never logged.
 */

export type Confidence = 'high' | 'low' | 'unreadable';
export interface ExtractedField<T> {
  value: T | null;
  confidence: Confidence;
}
export interface Extraction {
  source: 'ai';
  extractedAt: string;
  doctorName: ExtractedField<string>;
  issuedDate: ExtractedField<string>;
  candidates: {
    id: string;
    name: ExtractedField<string>;
    strength: ExtractedField<string>;
    form: ExtractedField<(typeof MEDICINE_FORMS)[number]>;
    doseAmount: ExtractedField<string>;
    instructions: ExtractedField<string>;
    status: 'pending';
    medicineId: null;
  }[];
  warnings: string[];
}

export type ReaderResult = { status: 'ok'; extraction: Extraction } | { status: 'failed'; message: string };

export interface PrescriptionReader {
  /** Shown in the server log and the admin dashboard, e.g. "Claude" or "Gemini". */
  readonly provider: string;
  read(image: Buffer, type: ImageType): Promise<ReaderResult>;
}

const MODEL = 'claude-opus-5-5';
/** The API accepts images up to 5 MB once base64-encoded; base64 adds a third. */
export const MAX_IMAGE_BYTES = Math.floor((5 * 1024 * 1024 * 3) / 4) - 1024;

const confidence = z.enum(['high', 'low', 'unreadable']);
const textField = z.object({ value: z.string().nullable(), confidence });
export const OutputSchema = z.object({
  isPrescription: z.boolean(),
  doctorName: textField,
  issuedDate: textField,
  medicines: z.array(
    z.object({
      name: textField,
      strength: textField,
      form: z.object({ value: z.enum(MEDICINE_FORMS).nullable(), confidence }),
      doseAmount: textField,
      instructions: textField,
    }),
  ),
  warnings: z.array(z.string()),
});
export type Output = z.infer<typeof OutputSchema>;

export const SYSTEM_PROMPT = `You transcribe medical prescriptions from photos for Carevia, a medication-tracking app for patients, many of them elderly. The patient will review and correct everything you return before any medicine is added, so accuracy and honesty about uncertainty matter more than completeness.

Transcribe only what is visibly written on the prescription. Never guess, complete, correct or suggest a medicine name, strength, amount or instruction, and never add dosage information that is not written. If a value is not written or cannot be read, set it to null with confidence "unreadable". Use "high" only when the text is clearly legible and unambiguous; use "low" whenever handwriting, abbreviations, blur or cropping leave any doubt.

Field guidance:
- name: the medicine as written (brand or generic). Do not translate or swap brands.
- strength: e.g. "500 mg", "250 mg/5 ml", exactly as written.
- form: one of the allowed forms only when the prescription states or clearly abbreviates it (e.g. "Tab", "Cap", "Syp" means liquid); otherwise null.
- doseAmount: amount per intake as written, e.g. "1 tablet", "10 ml".
- instructions: frequency, timing and duration as written, expanding common prescription abbreviations into plain words (e.g. "1+0+1" becomes "1 in the morning, 1 at night"; "BD" becomes "twice a day"; "after meals"). If you expand an abbreviation, mark the confidence "low" unless it is completely unambiguous.
- issuedDate: the prescription date as YYYY-MM-DD, or null.
- doctorName: the prescriber's name as written, or null.
- warnings: short, plain sentences for the patient about problems with the photo (for example "Part of the page is cut off" or "The handwriting for the second medicine is hard to read"). No medical advice.
- isPrescription: false if the photo is not a medical prescription; then return no medicines.`;

const MAX = { name: 100, strength: 60, doseAmount: 60, instructions: 500, doctorName: 100, warning: 300 };

/** Empty → unreadable; unreadable → no value; long text trimmed. Never fills anything in. */
function clean<T extends string>(f: { value: T | null; confidence: Confidence }, max: number): ExtractedField<T> {
  const value = typeof f.value === 'string' ? (f.value.trim().slice(0, max) as T) : null;
  if (!value || f.confidence === 'unreadable') return { value: null, confidence: 'unreadable' };
  return { value, confidence: f.confidence };
}

export function toExtraction(output: Output, now = new Date()): Extraction {
  const warnings = output.warnings.map((w) => w.trim().slice(0, MAX.warning)).filter(Boolean).slice(0, 8);
  if (!output.isPrescription) {
    warnings.unshift('This photo does not look like a prescription. You can add medicines yourself instead.');
  }
  let issuedDate = clean(output.issuedDate, 10);
  if (issuedDate.value && !/^\d{4}-\d{2}-\d{2}$/.test(issuedDate.value)) {
    issuedDate = { value: null, confidence: 'unreadable' };
    warnings.push('The date on the prescription could not be read clearly.');
  }
  const candidates = (output.isPrescription ? output.medicines : [])
    .map((m) => ({
      id: randomUUID(),
      name: clean(m.name, MAX.name),
      strength: clean(m.strength, MAX.strength),
      form: m.form.value ? { value: m.form.value, confidence: m.form.confidence === 'unreadable' ? 'low' : m.form.confidence } : { value: null, confidence: 'unreadable' as const },
      doseAmount: clean(m.doseAmount, MAX.doseAmount),
      instructions: clean(m.instructions, MAX.instructions),
      status: 'pending' as const,
      medicineId: null,
    }))
    // A row without a readable name is not a medicine the patient can confirm.
    .filter((c) => c.name.value !== null)
    .slice(0, 20);
  if (output.isPrescription && candidates.length === 0) {
    warnings.push('No medicines could be read from this photo. You can add them yourself while looking at it.');
  }
  return {
    source: 'ai',
    extractedAt: now.toISOString(),
    doctorName: clean(output.doctorName, MAX.doctorName),
    issuedDate,
    candidates: candidates as Extraction['candidates'],
    warnings,
  };
}

export const FAILED = 'The photo could not be read automatically. You can add the medicines yourself while looking at it.';

export function createClaudeReader(apiKey: string): PrescriptionReader {
  const client = new Anthropic({ apiKey, timeout: 120_000, maxRetries: 2 });

  return {
    provider: 'Claude',
    async read(image, type) {
      if (image.length > MAX_IMAGE_BYTES) {
        return { status: 'failed', message: 'This photo is too large to read automatically. Please take it again, or add the medicines yourself.' };
      }
      try {
        const response = await client.beta.messages.parse({
          model: MODEL,
          max_tokens: 16000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'high', format: betaZodOutputFormat(OutputSchema) },
          system: SYSTEM_PROMPT,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'image', source: { type: 'base64', media_type: type, data: image.toString('base64') } },
                { type: 'text', text: 'Transcribe this prescription following the rules.' },
              ],
            },
          ],
        });
        if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens' || !response.parsed_output) {
          console.warn(`[carevia] prescription reader: no result (stop_reason=${response.stop_reason})`);
          return { status: 'failed', message: FAILED };
        }
        return { status: 'ok', extraction: toExtraction(response.parsed_output) };
      } catch (error) {
        // Log only the kind of failure, never the photo or its contents.
        if (error instanceof Anthropic.APIError) console.warn(`[carevia] prescription reader: API error ${error.status}`);
        else console.warn('[carevia] prescription reader: request failed');
        return { status: 'failed', message: FAILED };
      }
    },
  };
}
