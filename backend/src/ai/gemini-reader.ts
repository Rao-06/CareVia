import type { ImageType } from '../uploads.js';
import { MEDICINE_FORMS } from '../http/schemas.js';
import {
  FAILED,
  OutputSchema,
  SYSTEM_PROMPT,
  toExtraction,
  type PrescriptionReader,
  type ReaderResult,
} from './prescription-reader.js';

/**
 * Automatic prescription reading with Google Gemini, as an alternative to
 * Claude. Same prompt, same output shape and the same safety rules: only what
 * is written is transcribed, every value carries a confidence, and nothing is
 * saved until the patient reviews and confirms it (see prescription-reader.ts).
 *
 * Plain HTTPS to the Gemini API (no SDK). The key lives only on the server
 * (GEMINI_API_KEY) and is sent in a header, never in the URL. Photos and
 * results are never logged.
 */

/** Google retires models for new keys (gemini-2.5-flash went first); GEMINI_MODEL overrides this. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
/** Inline images must keep the whole request under 20 MB; base64 adds a third. */
const MAX_IMAGE_BYTES = 14 * 1024 * 1024;
const TIMEOUT_MS = 120_000;
const RETRY_STATUSES = new Set([429, 500, 503]);

/** Gemini's schema format (an OpenAPI subset) for the same fields as OutputSchema. */
const CONFIDENCE = { type: 'STRING', enum: ['high', 'low', 'unreadable'] };
const textField = {
  type: 'OBJECT',
  properties: { value: { type: 'STRING', nullable: true }, confidence: CONFIDENCE },
  required: ['value', 'confidence'],
};
const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    isPrescription: { type: 'BOOLEAN' },
    doctorName: textField,
    issuedDate: textField,
    medicines: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: textField,
          strength: textField,
          form: {
            type: 'OBJECT',
            properties: { value: { type: 'STRING', enum: [...MEDICINE_FORMS], nullable: true }, confidence: CONFIDENCE },
            required: ['value', 'confidence'],
          },
          doseAmount: textField,
          instructions: textField,
        },
        required: ['name', 'strength', 'form', 'doseAmount', 'instructions'],
      },
    },
    warnings: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['isPrescription', 'doctorName', 'issuedDate', 'medicines', 'warnings'],
};

interface GeminiResponse {
  promptFeedback?: { blockReason?: string };
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
}

type Fetch = typeof fetch;

export interface GeminiReaderOptions {
  /**
   * How much detail Gemini takes from the photo. Handwriting needs the most:
   * at lower levels thin pen strokes blur and names are misread.
   */
  mediaResolution?: 'media_resolution_high' | 'media_resolution_ultra_high';
  /** How carefully Gemini 3 models reason before answering. */
  thinkingLevel?: 'low' | 'medium' | 'high';
}

const READ_INSTRUCTION =
  'Transcribe this prescription following the rules. Read each medicine name letter by letter, including any suffix after the name (such as DS, SR, XR, Forte or Plus), before writing it. If you cannot see every letter clearly, mark the name "low".';

export function createGeminiReader(
  apiKey: string,
  model = DEFAULT_GEMINI_MODEL,
  fetchImpl: Fetch = fetch,
  { mediaResolution = 'media_resolution_ultra_high', thinkingLevel = 'high' }: GeminiReaderOptions = {},
): PrescriptionReader {
  const url = `${ENDPOINT}/${encodeURIComponent(model)}:generateContent`;

  const call = async (image: Buffer, type: ImageType): Promise<Response> => {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: type, data: image.toString('base64') }, mediaResolution: { level: mediaResolution } },
            { text: READ_INSTRUCTION },
          ],
        },
      ],
      // No temperature: Google advises keeping Gemini 3's default.
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        thinkingConfig: { thinkingLevel },
        maxOutputTokens: 32000,
      },
    });
    let response: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!RETRY_STATUSES.has(response.status)) break;
    }
    return response!;
  };

  return {
    provider: 'Gemini',
    async read(image, type): Promise<ReaderResult> {
      if (image.length > MAX_IMAGE_BYTES) {
        return { status: 'failed', message: 'This photo is too large to read automatically. Please take it again, or add the medicines yourself.' };
      }
      try {
        const response = await call(image, type);
        if (!response.ok) {
          // Only the status: Gemini's error text can echo parts of the request.
          console.warn(
            response.status === 404
              ? `[carevia] prescription reader (Gemini): model "${model}" is not available to this key (Google may have retired it). Set GEMINI_MODEL in .env to a current model.`
              : `[carevia] prescription reader (Gemini): API error ${response.status}`,
          );
          return { status: 'failed', message: FAILED };
        }
        const data = (await response.json()) as GeminiResponse;
        const candidate = data.candidates?.[0];
        const text = (candidate?.content?.parts ?? [])
          .filter((p) => !p.thought && typeof p.text === 'string')
          .map((p) => p.text)
          .join('');
        if (data.promptFeedback?.blockReason || !candidate || candidate.finishReason !== 'STOP' || !text) {
          console.warn(
            `[carevia] prescription reader (Gemini): no result (finish=${candidate?.finishReason ?? 'none'}, block=${data.promptFeedback?.blockReason ?? 'none'})`,
          );
          return { status: 'failed', message: FAILED };
        }
        // Checked against the same schema as Claude's output: anything else is a failure, never a guess.
        const parsed = OutputSchema.safeParse(JSON.parse(text));
        if (!parsed.success) {
          console.warn('[carevia] prescription reader (Gemini): answer did not match the expected format');
          return { status: 'failed', message: FAILED };
        }
        return { status: 'ok', extraction: toExtraction(parsed.data) };
      } catch {
        console.warn('[carevia] prescription reader (Gemini): request failed');
        return { status: 'failed', message: FAILED };
      }
    },
  };
}
