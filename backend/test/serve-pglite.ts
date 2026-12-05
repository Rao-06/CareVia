/**
 * Test helper: runs the API on a local port with an in-process PostgreSQL
 * (PGlite) and db/01-schema.sql + db/02-admin.sql, so the mobile app's API
 * services and the admin dashboard can be checked against the real server
 * without a database password.
 * Usage: npx tsx test/serve-pglite.ts 4100
 * To try the admin dashboard, also set SEED_ADMIN_EMAIL and
 * SEED_ADMIN_PASSWORD: that admin is created in the throwaway database.
 * Data is thrown away when it stops. Not for real use.
 */
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { randomUUID } from 'node:crypto';

import { PGlite } from '@electric-sql/pglite';
import bcrypt from 'bcryptjs';

import { createApp } from '../src/app.js';
import { schemaSql } from './schema.js';
import type { Db, Queryable } from '../src/db.js';

const port = Number(process.argv[2] ?? 4100);
const pg = new PGlite();
for (const sql of await schemaSql()) await pg.exec(sql);
const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
if (SEED_ADMIN_EMAIL && SEED_ADMIN_PASSWORD) {
  await pg.query(`INSERT INTO admin_users (id, email, password_hash, full_name, role) VALUES ($1, $2, $3, 'Local Test Admin', 'super_admin')`, [
    randomUUID(),
    SEED_ADMIN_EMAIL.toLowerCase(),
    await bcrypt.hash(SEED_ADMIN_PASSWORD, 10),
  ]);
}
const wrap = (q: { query: PGlite['query'] }): Queryable => ({
  async query<T extends object>(sql: string, params: unknown[] = []) {
    return { rows: (await q.query<T>(sql, params as never[])).rows };
  },
});
const db: Db = { ...wrap(pg), transaction: (work) => pg.transaction((tx) => work(wrap(tx))), close: () => pg.close() };

const app = createApp({
  config: {
    PORT: port,
    DATABASE_URL: 'pglite',
    JWT_SECRET: 'local-contract-test-secret-0123456789abcdef',
    SESSION_DAYS: 30,
    UPLOAD_DIR: await mkdtemp(path.join(tmpdir(), 'carevia-serve-')),
    MAX_UPLOAD_MB: 8,
    ANTHROPIC_API_KEY: undefined,
    GEMINI_API_KEY: undefined,
    GEMINI_MODEL: undefined,
    AI_PROVIDER: undefined,
    BREVO_API_KEY: undefined,
    EMAIL_FROM: undefined,
    EMAIL_FROM_NAME: 'Carevia',
    TRUST_PROXY: false,
  },
  db,
  reader: null,
});
// Express 5 passes a failed listen (e.g. the port is taken) to this callback.
app.listen(port, '127.0.0.1', (error?: Error) => {
  if (error) {
    const busy = (error as NodeJS.ErrnoException).code === 'EADDRINUSE';
    console.error(
      busy
        ? `Port ${port} is already in use: another copy of this server is probably still running. Close it (Ctrl+C in its terminal, or close that terminal) and start again.`
        : `Could not start: ${error.message}`,
    );
    process.exit(1);
  }
  console.log(`READY ${port}`);
});
