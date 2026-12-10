import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureJwtSecretFromEnv } from '../src/auth/jwt-secret.js';

const tempDirs: string[] = [];

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'comanda-jwt-secret-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('segredo JWT persistente', () => {
  it('usa o segredo explícito válido sem criar arquivo', () => {
    const dir = makeTempDir();
    const secret = 'segredo-explicito-com-pelo-menos-32-caracteres';
    const result = ensureJwtSecretFromEnv({ JWT_SECRET: secret, DB_PATH: join(dir, 'comanda.db') });
    expect(result).toBe(secret);
    expect(existsSync(join(dir, '.jwt-secret'))).toBe(false);
  });

  it('cria um segredo uma vez e o reutiliza na reinicialização', () => {
    const dir = makeTempDir();
    const env = { DB_PATH: join(dir, 'comanda.db') };
    const first = ensureJwtSecretFromEnv(env);
    const second = ensureJwtSecretFromEnv(env);
    expect(first.length).toBeGreaterThanOrEqual(32);
    expect(second).toBe(first);
    expect(readFileSync(join(dir, '.jwt-secret'), 'utf8').trim()).toBe(first);
    if (process.platform !== 'win32') {
      expect(statSync(join(dir, '.jwt-secret')).mode & 0o777).toBe(0o600);
    }
  });

  it('rejeita segredo explícito curto em vez de substituí-lo silenciosamente', () => {
    const dir = makeTempDir();
    expect(() => ensureJwtSecretFromEnv({ JWT_SECRET: 'curto', DB_PATH: join(dir, 'comanda.db') })).toThrow(/curto demais/);
  });
});
