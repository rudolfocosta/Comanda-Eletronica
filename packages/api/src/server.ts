import { buildApp } from './app.js';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runMigrations } from './migrate.js';
import { ensureJwtSecretFromEnv } from './auth/jwt-secret.js';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)?$/);
    if (match?.[1] && process.env[match[1]] === undefined) process.env[match[1]] = (match[2] ?? '').trim().replace(/^["']|["']$/g, '');
  }
}

process.env.JWT_SECRET = ensureJwtSecretFromEnv();

runMigrations();

const host = process.env.HOST ?? '0.0.0.0';
const port = Number(process.env.PORT ?? 8787);
const app = await buildApp();
try {
  await app.listen({ host, port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
