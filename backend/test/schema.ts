/**
 * Test helper: the database schema files, in the order they are run. Every
 * test and the local test server load all of them, like a real database.
 */
import { readdir, readFile } from 'node:fs/promises';

export async function schemaSql(): Promise<string[]> {
  const dir = new URL('../db/', import.meta.url);
  const files = (await readdir(dir)).filter((f) => /^\d{2}-.+\.sql$/.test(f) && !f.startsWith('00-')).sort();
  return Promise.all(files.map((f) => readFile(new URL(f, dir), 'utf8')));
}
