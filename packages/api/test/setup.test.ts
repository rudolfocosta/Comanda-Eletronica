import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let app: Awaited<ReturnType<typeof import('../src/app.js').buildApp>>;
let sqlite: typeof import('../src/db/index.js').sqlite;
let tempDir = '';
let setupDbPath = '';

describe('Configuração inicial (first-run)', () => {
  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'comanda-setup-test-'));
    setupDbPath = join(tempDir, 'setup.db');
    process.env.DB_PATH = setupDbPath;
    process.env.JWT_SECRET = 'test-secret-key-at-least-32-characters-long';
    await vi.resetModules();
    const { runMigrations } = await import('../src/migrate.js');
    runMigrations();
    sqlite = (await import('../src/db/index.js')).sqlite;
    app = await (await import('../src/app.js')).buildApp();
  });

  afterAll(async () => {
    await app?.close();
    sqlite?.close();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  });

  it('permite montar o primeiro administrador uma única vez', async () => {
    const before = await app.inject({ url: '/api/v1/setup/status' });
    expect(before.statusCode).toBe(200);
    expect(before.json()).toEqual({ needsSetup: true });

    const created = await app.inject({ method: 'POST', url: '/api/v1/setup', payload: { name: 'Admin Inicial', login: 'admin-inicial', password: 'senha-de-configuracao-forte' } });
    expect(created.statusCode).toBe(201);
    expect(created.json().role).toBe('admin');
    expect(created.json().passwordHash).toBeUndefined();

    const after = await app.inject({ url: '/api/v1/setup/status' });
    expect(after.json()).toEqual({ needsSetup: false });

    const second = await app.inject({ method: 'POST', url: '/api/v1/setup', payload: { name: 'Outro Admin', login: 'outro-admin', password: 'senha-de-configuracao-forte' } });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('setup_complete');

    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { login: 'admin-inicial', password: 'senha-de-configuracao-forte' } });
    expect(login.statusCode).toBe(200);
    expect(login.json().user.role).toBe('admin');
  });
});
