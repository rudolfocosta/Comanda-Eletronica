import type { FastifyInstance } from 'fastify';
import { and, eq, isNull, like } from 'drizzle-orm';
import { z } from 'zod';
import { authorize } from '../auth/auth.js';
import { db } from '../db/index.js';
import { products } from '../db/schema.js';
import { AppError, notFound } from '../lib/errors.js';

const productInput = z.object({ name: z.string().trim().min(1).max(160), description: z.string().max(1000).default(''), category: z.string().trim().min(1).max(80).default('Geral'), priceCents: z.number().int().min(0).max(100_000_000) });

export async function registerProductRoutes(app: FastifyInstance) {
  app.get('/produtos', async (request) => {
    const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).default(0), search: z.string().trim().max(100).optional(), includeInactive: z.coerce.boolean().default(false) }).parse(request.query);
    const filters = [isNull(products.deletedAt), ...(query.includeInactive && request.currentUser?.role === 'admin' ? [] : [eq(products.active, true)]), ...(query.search ? [like(products.name, `%${query.search.replace(/[\\%_]/g, '\\$&')}%`)] : [])];
    return db.select({ id: products.id, name: products.name, description: products.description, category: products.category, priceCents: products.priceCents, active: products.active }).from(products).where(and(...filters)).limit(query.limit).offset(query.offset).all();
  });
  app.post('/produtos', { preHandler: authorize('admin') }, async (request, reply) => {
    const parsed = productInput.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados do produto inválidos.');
    const product = db.insert(products).values(parsed.data).returning().get();
    return reply.code(201).send(product);
  });
  app.patch('/produtos/:id', { preHandler: authorize('admin') }, async (request) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const parsed = productInput.partial().refine((v) => Object.keys(v).length > 0).safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados do produto inválidos.');
    const result = db.update(products).set(parsed.data).where(and(eq(products.id, params.id), isNull(products.deletedAt))).returning().get();
    if (!result) throw notFound('Produto não encontrado.');
    return result;
  });
  app.delete('/produtos/:id', { preHandler: authorize('admin') }, async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const result = db.update(products).set({ active: false, deletedAt: new Date().toISOString() }).where(and(eq(products.id, params.id), isNull(products.deletedAt))).returning({ id: products.id }).get();
    if (!result) throw notFound('Produto não encontrado.');
    return reply.code(204).send();
  });
}
