import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

const MIN_SECRET_LENGTH = 32;

export function ensureJwtSecretFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_SECRET?.trim();
  if (secret && secret.length >= MIN_SECRET_LENGTH) return secret;
  if (secret) throw new Error('JWT_SECRET está definido, mas é curto demais (mínimo 32 caracteres).');
  return loadOrCreatePersistentSecret(env);
}

function resolveSecretPath(env: NodeJS.ProcessEnv): string | null {
  const explicit = env.JWT_SECRET_FILE?.trim();
  if (explicit) return resolve(explicit);
  const dbPath = env.DB_PATH?.trim();
  if (dbPath) return resolve(dirname(resolve(dbPath)), '.jwt-secret');
  if (env.npm_package_name) return resolve(process.cwd(), 'data/.jwt-secret');
  return null;
}

function loadOrCreatePersistentSecret(env: NodeJS.ProcessEnv): string {
  const secretPath = resolveSecretPath(env);
  if (!secretPath) {
    throw new Error('JWT_SECRET ausente. Defina JWT_SECRET ou DB_PATH/JWT_SECRET_FILE para persistir o segredo da instalação.');
  }

  if (existsSync(secretPath)) {
    const existing = readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= MIN_SECRET_LENGTH) return existing;
    throw new Error(`Arquivo de segredo JWT inválido em ${secretPath}. Gere um novo JWT_SECRET com pelo menos 32 caracteres.`);
  }

  const directory = dirname(secretPath);
  mkdirSync(directory, { recursive: true });
  const secret = randomBytes(48).toString('base64url');
  const temporaryPath = `${secretPath}.tmp-${process.pid}`;
  writeFileSync(temporaryPath, `${secret}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  renameSync(temporaryPath, secretPath);
  return secret;
}
