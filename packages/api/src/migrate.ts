import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sqlite } from './db/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = resolve(here, '../drizzle');
const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

sqlite.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (strftime(\'%Y-%m-%dT%H:%M:%fZ\', \'now\')));');
for (const file of files) {
  const applied = sqlite.prepare('SELECT 1 FROM _migrations WHERE name = ?').get(file);
  if (applied) continue;
  const sql = readFileSync(join(migrationsDir, file), 'utf8');
  const run = sqlite.transaction(() => {
    sqlite.exec(sql);
    sqlite.prepare('INSERT INTO _migrations (name) VALUES (?)').run(file);
  });
  run();
  console.log(`migration applied: ${file}`);
}
console.log('migrations ok');
