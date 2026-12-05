import type { Config } from '../config.js';
import { createGeminiReader } from './gemini-reader.js';
import { createClaudeReader, type PrescriptionReader } from './prescription-reader.js';

type ReaderSettings = Pick<Config, 'AI_PROVIDER' | 'ANTHROPIC_API_KEY' | 'GEMINI_API_KEY' | 'GEMINI_MODEL'>;

/** Which service reads prescriptions, or null when none is set up (reading is then off). */
export function readerProvider(config: ReaderSettings): 'claude' | 'gemini' | null {
  if (config.AI_PROVIDER) return config.AI_PROVIDER;
  if (config.ANTHROPIC_API_KEY) return 'claude';
  if (config.GEMINI_API_KEY) return 'gemini';
  return null;
}

export function createReader(config: ReaderSettings): PrescriptionReader | null {
  const provider = readerProvider(config);
  if (provider === 'claude' && config.ANTHROPIC_API_KEY) return createClaudeReader(config.ANTHROPIC_API_KEY);
  if (provider === 'gemini' && config.GEMINI_API_KEY) return createGeminiReader(config.GEMINI_API_KEY, config.GEMINI_MODEL);
  return null;
}
