import type { FastifyInstance } from 'fastify';
import { hash as argonHash, Algorithm } from '@node-rs/argon2';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { AppError } from '../lib/errors.js';

const setupInput = z.object({
  name: z.string().trim().min(2).max(120),
  login: z.string().trim().min(3).max(100).regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(10).max(200),
});

export async function registerSetupRoutes(app: FastifyInstance) {
  app.get('/setup/status', async () => {
    const row = db.select({ count: sql<number>`count(*)` }).from(users).get();
    return { needsSetup: (row?.count ?? 0) === 0 };
  });

  app.post('/setup', { config: { rateLimit: { max: 3, timeWindow: '5 minutes' } } }, async (request, reply) => {
    const total = db.select({ count: sql<number>`count(*)` }).from(users).get();
    if ((total?.count ?? 0) > 0) throw new AppError(409, 'setup_complete', 'O sistema já possui usuários. Faça login.');
    const parsed = setupInput.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Confira nome, login e senha (mínimo 10 caracteres).');
    const passwordHash = await argonHash(parsed.data.password, { algorithm: Algorithm.Argon2id });
    const created = db.insert(users).values({
      name: parsed.data.name,
      login: parsed.data.login,
      passwordHash,
      role: 'admin',
    }).returning({ id: users.id, name: users.name, login: users.login, role: users.role }).get();
    return reply.code(201).send(created);
  });
}
