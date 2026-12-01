/**
 * Test helper: runs the API on a local port with an in-process PostgreSQL
 * (PGlite) and db/01-schema.sql, so the mobile app's API services can be
 * checked against the real server without a database password.
 * Usage: npx tsx test/serve-pglite.ts 4100
 * Data is thrown away when it stops. Not for real use.
 */
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';

import { createApp } from '../src/app.js';
import type { Db, Queryable } from '../src/db.js';

const port = Number(process.argv[2] ?? 4100);
const pg = new PGlite();
await pg.exec(await readFile(new URL('../db/01-schema.sql', import.meta.url), 'utf8'));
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
  },
  db,
  reader: null,
});
app.listen(port, '127.0.0.1', () => console.log(`READY ${port}`));
