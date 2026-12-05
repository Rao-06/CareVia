/**
 * App↔server contract test. Starts the Carevia backend from ../backend on a
 * local port with an in-process PostgreSQL (no database password, no API key,
 * nothing leaves this computer), runs tests/api-contract.test.cjs against it
 * using the app's real API services, then stops the server.
 *
 * Usage (from mobile/): npm run test:contract
 * Needs the backend's packages installed: cd ../backend && npm install
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const backend = path.resolve(root, '..', 'backend');
// Away from 4100, the port the demo backend usually runs on, so a running copy is never in the way.
const port = String(4200 + Math.floor(Math.random() * 700));
// A throwaway administrator in the throwaway database, to give Premium days the way the dashboard does.
process.env.SEED_ADMIN_EMAIL = 'contract-admin@carevia.test';
process.env.SEED_ADMIN_PASSWORD = 'contract-test-password-123';

if (!fs.existsSync(path.join(backend, 'node_modules'))) {
  console.error(`Backend packages not found in ${backend}. Run: cd ../backend && npm install`);
  process.exit(1);
}

const tsx = path.join(backend, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const server = spawn(process.execPath, [tsx, 'test/serve-pglite.ts', port], { cwd: backend, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
const stop = () => {
  if (!server.killed) server.kill();
};

const timeout = setTimeout(() => {
  console.error(`The test server did not start in time.\n${log}`);
  stop();
  process.exit(1);
}, 60_000);

const onData = (chunk) => {
  log += chunk;
  if (!log.includes(`READY ${port}`)) return;
  clearTimeout(timeout);
  server.stdout.off('data', onData);
  const result = spawnSync(process.execPath, [path.join(__dirname, 'api-contract.test.cjs'), port], { cwd: root, encoding: 'utf8' });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  stop();
  process.exit(result.status ?? 1);
};
server.stdout.on('data', onData);
server.stderr.on('data', (chunk) => {
  log += chunk;
});
server.on('exit', (code) => {
  if (!log.includes(`READY ${port}`)) {
    clearTimeout(timeout);
    console.error(`The test server stopped (code ${code}).\n${log}`);
    process.exit(1);
  }
});
