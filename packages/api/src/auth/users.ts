import type { FastifyInstance } from 'fastify';
import { hash as argonHash, Algorithm } from '@node-rs/argon2';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { authorize } from './auth.js';
import { AppError, conflict, notFound } from '../lib/errors.js';

const createUser = z.object({ name: z.string().trim().min(2).max(120), login: z.string().trim().min(3).max(100).regex(/^[a-zA-Z0-9._-]+$/), password: z.string().min(10).max(200), role: z.enum(['admin','garcom','cozinha','entregador']) });
const updateUser = z.object({ name: z.string().trim().min(2).max(120).optional(), role: z.enum(['admin','garcom','cozinha','entregador']).optional(), active: z.boolean().optional(), password: z.string().min(10).max(200).optional() }).refine((v) => Object.keys(v).length > 0);

export async function registerUserRoutes(app: FastifyInstance) {
  app.get('/usuarios', { preHandler: authorize('admin') }, async (request) => {
    const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).default(0) }).parse(request.query);
    return db.select({ id: users.id, name: users.name, login: users.login, role: users.role, active: users.active, createdAt: users.createdAt }).from(users).limit(query.limit).offset(query.offset).all();
  });
  app.post('/usuarios', { preHandler: authorize('admin') }, async (request, reply) => {
    const parsed = createUser.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados de usuário inválidos.');
    const existing = db.select({ id: users.id }).from(users).where(eq(users.login, parsed.data.login)).get();
    if (existing) throw conflict('Este login já está cadastrado.');
    const passwordHash = await argonHash(parsed.data.password, { algorithm: Algorithm.Argon2id });
    const inserted = db.insert(users).values({ name: parsed.data.name, login: parsed.data.login, passwordHash, role: parsed.data.role }).returning({ id: users.id, name: users.name, login: users.login, role: users.role }).get();
    return reply.code(201).send(inserted);
  });
  app.patch('/usuarios/:id', { preHandler: authorize('admin') }, async (request) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const parsed = updateUser.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados de usuário inválidos.');
    const found = db.select({ id: users.id }).from(users).where(eq(users.id, params.id)).get();
    if (!found) throw notFound('Usuário não encontrado.');
    const { password, ...fields } = parsed.data;
    const updates = { ...fields, ...(password ? { passwordHash: await argonHash(password, { algorithm: Algorithm.Argon2id }) } : {}) };
    return db.update(users).set(updates).where(eq(users.id, params.id)).returning({ id: users.id, name: users.name, login: users.login, role: users.role, active: users.active }).get();
  });
}
