#!/usr/bin/env node
/**
 * Sobe a API com banco e segredo JWT isolados da instalação real.
 * Uso: node scripts/test-env.mjs [diretorioOpcional]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dir = process.argv[2] ?? join(tmpdir(), 'comanda-test-env');
const apiDir = join(root, 'packages', 'api');
const serverEntry = join(apiDir, 'dist', 'server.js');
const port = Number(process.env.TEST_PORT ?? 8878);

if (!existsSync(serverEntry)) {
  console.error('Build da API ausente. Execute: pnpm --filter @comanda/api build');
  process.exit(1);
}
mkdirSync(dir, { recursive: true });

const webDir = join(root, 'packages', 'web', 'dist');
const env = {
  ...process.env,
  DB_PATH: join(dir, 'comanda.db'),
  JWT_SECRET_FILE: join(dir, '.jwt-secret'),
  WEB_DIR: existsSync(join(webDir, 'index.html')) ? webDir : '',
  PORT: String(port),
  HOST: '127.0.0.1',
};
const url = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, [serverEntry], { env, cwd: root, stdio: 'inherit' });
let ready = false;

for (let attempt = 0; attempt < 30 && child.exitCode === null; attempt++) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  try {
    const response = await fetch(`${url}/health`);
    if (response.ok) {
      ready = true;
      break;
    }
  } catch {
    // A API ainda está iniciando.
  }
}

if (!ready) {
  console.error(`[test-env] API não iniciou em ${url}.`);
  child.kill();
  process.exit(1);
}

console.log(`[test-env] pronto: ${url}`);
console.log(`[test-env] banco isolado: ${env.DB_PATH}`);
console.log('[test-env] encerre com Ctrl+C.');

const shutdown = () => child.kill();
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
child.on('exit', (code) => process.exit(code ?? 0));
