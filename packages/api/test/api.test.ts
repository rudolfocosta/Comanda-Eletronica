import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let app: Awaited<ReturnType<typeof import('../src/app.js').buildApp>>;
let db: typeof import('../src/db/index.js').db;
let sqlite: typeof import('../src/db/index.js').sqlite;
let adminToken = '';
let adminRefreshToken = '';
let waiterToken = '';
let waiterRefreshToken = '';
let kitchenToken = '';
let secondWaiterToken = '';
let productId = 0;
let clonedProductId = 0;
let categoryId = 0;
let individualCustomerId: number | null = null;
let tempDir = '';

async function login(loginName: string, password: string) {
  const result = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { login: loginName, password } });
  return result.json() as { accessToken: string; refreshToken: string };
}

describe('API MVP', () => {
  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'comanda-test-'));
    process.env.DB_PATH = join(tempDir, 'test.db');
    process.env.JWT_SECRET = 'test-secret-key-at-least-32-characters-long';
    process.env.ACCESS_TOKEN_TTL_MIN = '15';
    await vi.resetModules();
    const { runMigrations } = await import('../src/migrate.js');
    runMigrations();
    const dbModule = await import('../src/db/index.js');
    db = dbModule.db;
    sqlite = dbModule.sqlite;
    const schema = await import('../src/db/schema.js');
    const { hash: argonHash, Algorithm } = await import('@node-rs/argon2');
    const passwordHash = await argonHash('senha-de-teste-segura', { algorithm: Algorithm.Argon2id });
    db.insert(schema.users).values([
      { name: 'Admin Teste', login: 'admin', passwordHash, role: 'admin' },
      { name: 'Garçom Teste', login: 'garcom', passwordHash, role: 'garcom' },
      { name: 'Outro Garçom', login: 'garcom2', passwordHash, role: 'garcom' },
      { name: 'Cozinha Teste', login: 'cozinha', passwordHash, role: 'cozinha' },
    ]).run();
    app = await (await import('../src/app.js')).buildApp();
    const adminLogin = await login('admin', 'senha-de-teste-segura');
    adminToken = adminLogin.accessToken;
    adminRefreshToken = adminLogin.refreshToken;
    const waiterLogin = await login('garcom', 'senha-de-teste-segura');
    waiterToken = waiterLogin.accessToken;
    waiterRefreshToken = waiterLogin.refreshToken;
    secondWaiterToken = (await login('garcom2', 'senha-de-teste-segura')).accessToken;
    kitchenToken = (await login('cozinha', 'senha-de-teste-segura')).accessToken;
  });

  afterAll(async () => {
    await app?.close();
    sqlite?.close();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  });

  it('permite health público e exige autenticação nas rotas de negócio', async () => {
    expect((await app.inject({ url: '/health' })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/v1/produtos' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { login: 'admin', password: 'errada' } })).statusCode).toBe(401);
  });

  it('serve o shell SPA em rotas e dá 404 para assets inexistentes', async () => {
    process.env.WEB_DIR = join(process.cwd(), '../web/dist');
    const staticApp = await (await import('../src/app.js')).buildApp();
    try {
      const page = await staticApp.inject({ url: '/login' });
      expect(page.statusCode).toBe(200);
      expect(page.headers['content-type']).toContain('text/html');

      const missingAsset = await staticApp.inject({ url: '/assets/missing.js' });
      expect(missingAsset.statusCode).toBe(404);
      expect(missingAsset.headers['content-type']).toContain('application/json');
    } finally {
      await staticApp.close();
      delete process.env.WEB_DIR;
    }
  });

  it('restringe administração e calcula pedidos com preço confiável do banco', async () => {
    const denied = await app.inject({ method: 'POST', url: '/api/v1/produtos', headers: { authorization: `Bearer ${waiterToken}` }, payload: { name: 'Suco', priceCents: 700 } });
    expect(denied.statusCode).toBe(403);
    const product = await app.inject({ method: 'POST', url: '/api/v1/produtos', headers: { authorization: `Bearer ${adminToken}` }, payload: { name: 'Suco', description: 'Laranja', category: 'Bebida', priceCents: 725 } });
    expect(product.statusCode).toBe(201);
    productId = product.json().id;
    const order = await app.inject({ method: 'POST', url: '/api/v1/pedidos', headers: { authorization: `Bearer ${waiterToken}` }, payload: { type: 'local', tableNumber: 4, items: [{ productId, quantity: 2, priceCents: 1 }] } });
    expect(order.statusCode).toBe(201);
    expect(order.json().subtotalCents).toBe(1450);
    expect(order.json().totalCents).toBe(1450);
    expect(order.json().customerName).toBe('');
  });

  it('isola pedidos do garçom e aplica transições por perfil', async () => {
    const mine = await app.inject({ url: '/api/v1/pedidos', headers: { authorization: `Bearer ${waiterToken}` } });
    expect(mine.statusCode).toBe(200);
    expect(mine.json()).toHaveLength(1);
    const orderId = mine.json()[0].id;
    const wrongOwner = await app.inject({ method: 'PATCH', url: `/api/v1/pedidos/${orderId}/status`, headers: { authorization: `Bearer ${secondWaiterToken}` }, payload: { status: 'cancelado' } });
    expect(wrongOwner.statusCode).toBe(403);
    const started = await app.inject({ method: 'PATCH', url: `/api/v1/pedidos/${orderId}/status`, headers: { authorization: `Bearer ${kitchenToken}` }, payload: { status: 'em_preparo' } });
    expect(started.statusCode).toBe(200);
    const ready = await app.inject({ method: 'PATCH', url: `/api/v1/pedidos/${orderId}/status`, headers: { authorization: `Bearer ${kitchenToken}` }, payload: { status: 'pronto' } });
    expect(ready.statusCode).toBe(200);
    const invalidTransition = await app.inject({ method: 'PATCH', url: `/api/v1/pedidos/${orderId}/status`, headers: { authorization: `Bearer ${kitchenToken}` }, payload: { status: 'finalizado', paymentMethod: 'pix' } });
    expect(invalidTransition.statusCode).toBe(403);
  });

  it('rotaciona o refresh token uma única vez e revoga o token anterior', async () => {
    const refreshed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: adminRefreshToken },
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json().user.role).toBe('admin');
    expect(refreshed.json().refreshToken).not.toBe(adminRefreshToken);

    const products = await app.inject({
      url: '/api/v1/produtos',
      headers: { authorization: `Bearer ${refreshed.json().accessToken}` },
    });
    expect(products.statusCode).toBe(200);

    const reused = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: adminRefreshToken },
    });
    expect(reused.statusCode).toBe(401);

    // Reuso/alvo inválido não pode renovar sessão; logout invalida o token atual.
    const afterReuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: refreshed.json().refreshToken },
    });
    expect(afterReuse.statusCode).toBe(200);
    const currentRefresh = afterReuse.json().refreshToken as string;

    const loggedOut = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      payload: { refreshToken: currentRefresh },
    });
    expect(loggedOut.statusCode).toBe(204);

    const afterLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: currentRefresh },
    });
    expect(afterLogout.statusCode).toBe(401);

    const { createHash } = await import('node:crypto');
    const expiredHash = createHash('sha256').update(waiterRefreshToken).digest('hex');
    sqlite.prepare('UPDATE sessoes SET expira_em = ?, expiracao_absoluta = ? WHERE token_hash = ?')
      .run(new Date(Date.now() - 1000).toISOString(), new Date(Date.now() - 1000).toISOString(), expiredHash);
    const expiredRefresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: waiterRefreshToken },
    });
    expect(expiredRefresh.statusCode).toBe(401);
  });

  it('cria comanda individual: nome na comanda e cliente no cadastro por telefone', async () => {
    const order = await app.inject({
      method: 'POST',
      url: '/api/v1/pedidos',
      headers: { authorization: `Bearer ${waiterToken}` },
      payload: {
        type: 'local',
        tableNumber: 7,
        customerName: 'Maria Silva',
        customerPhone: '(11) 99999-1234',
        items: [{ productId, quantity: 1 }],
      },
    });
    expect(order.statusCode).toBe(201);
    expect(order.json().customerName).toBe('Maria Silva');
    individualCustomerId = order.json().customerId;
    expect(individualCustomerId).toBeGreaterThan(0);

    const customers = await app.inject({
      url: '/api/v1/clientes?search=Maria',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(customers.statusCode).toBe(200);
    expect(customers.json().some((customer: { name: string; phone: string }) => customer.name === 'Maria Silva' && customer.phone === '(11) 99999-1234')).toBe(true);

    const namedOnly = await app.inject({
      method: 'POST',
      url: '/api/v1/pedidos',
      headers: { authorization: `Bearer ${waiterToken}` },
      payload: {
        type: 'local',
        tableNumber: 8,
        customerName: 'João Sem Telefone',
        items: [{ productId, quantity: 1 }],
      },
    });
    expect(namedOnly.statusCode).toBe(201);
    expect(namedOnly.json().customerName).toBe('João Sem Telefone');
    expect(namedOnly.json().customerId).toBeNull();
  });

  it('duplica produto retornando cópia editável com categoria resolvida', async () => {
    const duplicated = await app.inject({
      method: 'POST',
      url: `/api/v1/produtos/${productId}/duplicar`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: 'Suco de L.laranja com hortelã', priceCents: 825 },
    });
    expect(duplicated.statusCode).toBe(201);
    clonedProductId = duplicated.json().id;
    expect(clonedProductId).not.toBe(productId);
    expect(duplicated.json().name).toBe('Suco de L.laranja com hortelã');
    expect(duplicated.json().priceCents).toBe(825);
    expect(duplicated.json().category).toBe('Bebida');
    expect(duplicated.json().active).toBe(true);

    const forbiddenDuplicate = await app.inject({
      method: 'POST',
      url: `/api/v1/produtos/${productId}/duplicar`,
      headers: { authorization: `Bearer ${waiterToken}` },
      payload: {},
    });
    expect(forbiddenDuplicate.statusCode).toBe(403);
  });

  it('cadastra, busca e renomeia categorias refletindo nos produtos', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/categorias',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: 'Sobremesas' },
    });
    expect(created.statusCode).toBe(201);
    categoryId = created.json().id;

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/categorias',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: 'Sobremesas' },
    });
    expect(duplicate.statusCode).toBe(409);

    const searched = await app.inject({
      url: '/api/v1/categorias?search=Sobre',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(searched.statusCode).toBe(200);
    expect(searched.json().map((item: { id: number }) => item.id)).toContain(categoryId);

    const product = await app.inject({
      method: 'POST',
      url: '/api/v1/produtos',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: 'Pudim', categoryId, priceCents: 900 },
    });
    expect(product.statusCode).toBe(201);
    expect(product.json().category).toBe('Sobremesas');

    const renamed = await app.inject({
      method: 'PATCH',
      url: `/api/v1/categorias/${categoryId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: 'Doces' },
    });
    expect(renamed.statusCode).toBe(200);

    const products = await app.inject({
      url: '/api/v1/produtos?search=Pudim',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(products.json()[0].category).toBe('Doces');

    const blockedDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/categorias/${categoryId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(blockedDelete.statusCode).toBe(409);
  });
});
