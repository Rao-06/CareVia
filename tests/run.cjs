/**
 * Runs every logic test in this folder (each *.test.cjs in its own Node
 * process) and prints a summary. The app↔server contract test needs the
 * backend, so it runs separately: `npm run test:contract`.
 *
 * Usage (from mobile/): npm test
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const files = fs
  .readdirSync(__dirname)
  .filter((f) => f.endsWith('.test.cjs') && f !== 'api-contract.test.cjs')
  .sort();

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, [path.join(__dirname, file)], { cwd: root, encoding: 'utf8' });
  const output = `${result.stdout}${result.stderr}`.trim();
  if (result.status === 0) {
    console.log(`✓ ${file}  ${output.split('\n').pop()}`);
  } else {
    failed++;
    console.log(`✗ ${file}\n${output}\n`);
  }
}
console.log(`\n${files.length - failed} of ${files.length} test files passed.`);
process.exit(failed ? 1 : 0);
