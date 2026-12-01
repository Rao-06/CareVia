import 'dotenv/config';

import { z } from 'zod';

/**
 * Environment configuration, validated once at start-up. The server refuses
 * to start with a missing or weak JWT secret rather than run insecurely.
 * Values come from backend/.env (see .env.example) and are never logged.
 */
const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required (see .env.example).'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters (see .env.example).'),
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(25).default(8),
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : undefined)),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Carevia backend configuration is invalid:\n${problems}`);
  }
  return parsed.data;
}
