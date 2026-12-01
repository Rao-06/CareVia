import { createClaudeReader } from './ai/prescription-reader.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPgDb } from './db.js';

const config = loadConfig();
const db = createPgDb(config.DATABASE_URL);

// Check the database before accepting requests, with a clear message if it fails.
try {
  await db.query('SELECT 1 FROM users LIMIT 1');
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`[carevia] cannot use the database: ${reason}`);
  console.error('[carevia] Check DATABASE_URL in backend/.env and that db/01-schema.sql has been run.');
  process.exit(1);
}

const reader = config.ANTHROPIC_API_KEY ? createClaudeReader(config.ANTHROPIC_API_KEY) : null;
const app = createApp({ config, db, reader });

const server = app.listen(config.PORT, () => {
  console.log(`[carevia] API listening on port ${config.PORT}`);
  console.log(`[carevia] automatic prescription reading: ${reader ? 'on (Claude)' : 'off (no ANTHROPIC_API_KEY)'}`);
});

const shutdown = () => {
  server.close(() => {
    void db.close().finally(() => process.exit(0));
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
