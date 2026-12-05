/**
 * Creates an administrator for the Carevia admin dashboard. There is no
 * sign-up page and no built-in admin account: admins are only created here,
 * by someone with access to the server and its database.
 *
 *   npm run admin:create -- --email you@example.com --name "Your Name" [--role super_admin|admin]
 *
 * The password is typed at a hidden prompt (twice), never passed on the
 * command line, so it doesn't end up in shell history. The first admin
 * should be a super_admin.
 */
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

import bcrypt from 'bcryptjs';
import { z } from 'zod';

import { loadConfig } from '../config.js';
import { createPgDb } from '../db.js';

const MIN_PASSWORD = 12;

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    role: { type: 'string', default: 'super_admin' },
  },
});

const input = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    name: z.string().trim().min(2).max(80),
    role: z.enum(['super_admin', 'admin']),
  })
  .safeParse(values);

if (!input.success) {
  console.error('Usage: npm run admin:create -- --email you@example.com --name "Your Name" [--role super_admin|admin]');
  for (const issue of input.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

/** Reads one line. On a terminal the typed characters are hidden. */
function ask(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    // Readline echoes what is typed through this internal method; muting it hides the password.
    const hidden = rl as unknown as { _writeToOutput?: (s: string) => void };
    process.stdout.write(question);
    if (process.stdin.isTTY) hidden._writeToOutput = () => undefined;
    rl.question('', (answer) => {
      rl.close();
      if (process.stdin.isTTY) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

const password = await ask(`Password for ${input.data.email} (at least ${MIN_PASSWORD} characters): `);
if (password.length < MIN_PASSWORD || password.length > 200) {
  console.error(`The password must be ${MIN_PASSWORD} to 200 characters long.`);
  process.exit(1);
}
if (password.trim().toLowerCase() === input.data.email) {
  console.error('The password cannot be the email address.');
  process.exit(1);
}
if ((await ask('Type the password again: ')) !== password) {
  console.error('The two passwords do not match. Nothing was created.');
  process.exit(1);
}

const config = loadConfig();
const db = createPgDb(config.DATABASE_URL);
try {
  const id = randomUUID();
  await db.query(`INSERT INTO admin_users (id, email, password_hash, full_name, role) VALUES ($1, $2, $3, $4, $5)`, [
    id,
    input.data.email,
    await bcrypt.hash(password, 12),
    input.data.name,
    input.data.role,
  ]);
  await db.query(
    `INSERT INTO admin_audit_log (action, target_type, target_id, target_label, result, details)
     VALUES ('admin.create', 'admin', $1, $2, 'success', $3::jsonb)`,
    [id, input.data.email, JSON.stringify({ role: input.data.role, via: 'command_line' })],
  );
  console.log(`Created ${input.data.role} ${input.data.email}. They can now sign in to the admin dashboard.`);
} catch (error) {
  const code = typeof error === 'object' && error && 'code' in error ? (error as { code: unknown }).code : null;
  if (code === '23505') console.error('An administrator with this email already exists. Nothing was changed.');
  else if (code === '42P01') console.error('The admin tables are missing. Run db/02-admin.sql first.');
  else console.error(`Could not create the administrator: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await db.close();
}
