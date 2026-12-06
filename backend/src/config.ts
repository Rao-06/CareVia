import 'dotenv/config';

import { z } from 'zod';

/**
 * Environment configuration, validated once at start-up. The server refuses
 * to start with a missing or weak JWT secret rather than run insecurely.
 * Values come from backend/.env (see .env.example) and are never logged.
 */
const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string({ error: 'DATABASE_URL is required (see .env.example).' }).min(1, 'DATABASE_URL is required (see .env.example).'),
  JWT_SECRET: z.string({ error: 'JWT_SECRET is required (see .env.example).' }).min(32, 'JWT_SECRET must be at least 32 characters (see .env.example).'),
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(25).default(8),
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : undefined)),

  // ----- Automatic prescription reading: Claude or Google Gemini (both optional) -----
  /** Google Gemini API key (aistudio.google.com). */
  GEMINI_API_KEY: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : undefined)),
  /** Gemini model code. Empty: the default in src/ai/gemini-reader.ts. */
  GEMINI_MODEL: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : undefined))
    .pipe(z.string().regex(/^[\w.-]+$/, 'GEMINI_MODEL must be a model code such as gemini-3.5-flash.').optional()),
  /**
   * Which service reads prescriptions: "claude" or "gemini". Empty: whichever
   * key is set (Claude when both are).
   */
  AI_PROVIDER: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().toLowerCase() : undefined))
    .pipe(z.enum(['claude', 'gemini'], { error: 'AI_PROVIDER must be "claude" or "gemini".' }).optional()),

  // ----- Email (optional): reports are emailed through Brevo (brevo.com, free plan) -----
  /** Brevo API key. Empty: email is off and the app keeps its demo. */
  BREVO_API_KEY: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : undefined)),
  /** The sender address, verified in Brevo (Senders, Domains & Dedicated IPs → Senders). */
  EMAIL_FROM: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : undefined))
    .pipe(z.email('EMAIL_FROM must be an email address.').optional()),
  /** The sender name people see. */
  EMAIL_FROM_NAME: z.string().trim().min(1).max(60).default('Carevia'),
  /**
   * Where people can open this server from, used for links in emails (e.g.
   * "This wasn't me" after a password change), such as
   * https://api.carevia.example or http://192.168.1.20:4000 on a home network.
   * Empty: http://localhost:PORT, which only works on this computer.
   */
  PUBLIC_URL: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim().replace(/\/+$/, '') : undefined))
    .pipe(z.url({ protocol: /^https?$/, error: 'PUBLIC_URL must be an http(s) address.' }).optional()),

  // ----- Admin dashboard (all optional; defaults are in src/admin/session.ts) -----
  /** Longest an admin sign-in lasts, in hours. Default 8. */
  ADMIN_SESSION_HOURS: z.coerce.number().int().min(1).max(24).optional(),
  /** An admin is signed out after this many minutes without activity. Default 30. */
  ADMIN_IDLE_MINUTES: z.coerce.number().int().min(5).max(240).optional(),
  /**
   * Send the admin cookie only over HTTPS. Default: on when NODE_ENV is
   * "production", off otherwise (the local dev server is plain http).
   */
  /**
   * Set when a reverse proxy (Nginx, a load balancer) sits in front of the
   * server, so sign-in limits and the audit log see the real client address
   * instead of the proxy's. Empty or "false": no proxy (default). A number:
   * how many proxies are in front. Otherwise Express "trust proxy" names or
   * addresses, e.g. "loopback" or "10.0.0.5, 10.0.0.6". "true" is refused:
   * it would let any client fake its address.
   */
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((v, ctx): false | number | string => {
      const value = v?.trim() ?? '';
      if (value === '' || value === 'false') return false;
      if (value === 'true') {
        ctx.addIssue({ code: 'custom', message: 'TRUST_PROXY=true would let clients fake their address. Use "loopback", the number of proxies, or their addresses.' });
        return z.NEVER;
      }
      if (/^\d+$/.test(value)) {
        const n = Number(value);
        if (n < 1 || n > 10) {
          ctx.addIssue({ code: 'custom', message: 'TRUST_PROXY must be between 1 and 10 proxies.' });
          return z.NEVER;
        }
        return n;
      }
      if (!/^[\w.:/,\s-]+$/.test(value)) {
        ctx.addIssue({ code: 'custom', message: 'TRUST_PROXY must be "loopback", a number, or IP addresses / ranges separated by commas.' });
        return z.NEVER;
      }
      return value;
    }),
  ADMIN_COOKIE_SECURE: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
}).superRefine((c, ctx) => {
  if (c.AI_PROVIDER === 'gemini' && !c.GEMINI_API_KEY) {
    ctx.addIssue({ code: 'custom', path: ['GEMINI_API_KEY'], message: 'AI_PROVIDER is "gemini" but GEMINI_API_KEY is empty.' });
  }
  if (c.AI_PROVIDER === 'claude' && !c.ANTHROPIC_API_KEY) {
    ctx.addIssue({ code: 'custom', path: ['ANTHROPIC_API_KEY'], message: 'AI_PROVIDER is "claude" but ANTHROPIC_API_KEY is empty.' });
  }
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
