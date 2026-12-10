import type { FastifyInstance } from 'fastify';
import { and, asc, eq, isNull, like, sql } from 'drizzle-orm';
import { z } from 'zod';
import { authorize } from '../auth/auth.js';
import { db } from '../db/index.js';
import { categories, products } from '../db/schema.js';
import { AppError, conflict, notFound } from '../lib/errors.js';

const categoryInput = z.object({ name: z.string().trim().min(1).max(80) });

export async function registerCategoryRoutes(app: FastifyInstance) {
  app.get('/categorias', async (request) => {
    const query = z.object({ search: z.string().trim().max(80).optional(), includeInactive: z.coerce.boolean().default(false) }).parse(request.query);
    const filters = [isNull(categories.deletedAt), ...(query.includeInactive && request.currentUser?.role === 'admin' ? [] : [eq(categories.active, true)]), ...(query.search ? [like(categories.name, `%${query.search.replace(/[\\%_]/g, '\\$&')}%`)] : [])];
    return db.select({ id: categories.id, name: categories.name, active: categories.active }).from(categories).where(and(...filters)).orderBy(asc(categories.name)).all();
  });

  app.post('/categorias', { preHandler: authorize('admin') }, async (request, reply) => {
    const parsed = categoryInput.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Informe o nome da categoria.');
    try {
      const category = db.insert(categories).values({ name: parsed.data.name }).returning().get();
      return reply.code(201).send(category);
    } catch (error) {
      if ((error as { code?: string }).code?.includes('SQLITE_CONSTRAINT')) throw conflict('Já existe uma categoria com esse nome.');
      throw error;
    }
  });

  app.patch('/categorias/:id', { preHandler: authorize('admin') }, async (request) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const parsed = categoryInput.partial().extend({ active: z.boolean().optional() }).refine((value) => Object.keys(value).length > 0).safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados da categoria inválidos.');
    const { active, ...rename } = parsed.data;
    const current = db.select().from(categories).where(and(eq(categories.id, params.id), isNull(categories.deletedAt))).get();
    if (!current) throw notFound('Categoria não encontrada.');
    try {
      if (rename.name && rename.name !== current.name) {
        db.update(products).set({ category: rename.name }).where(eq(products.categoryId, params.id)).run();
      }
      const result = db.update(categories).set({ ...rename, ...(active === undefined ? {} : { active }) }).where(eq(categories.id, params.id)).returning().get();
      return result;
    } catch (error) {
      if ((error as { code?: string }).code?.includes('SQLITE_CONSTRAINT')) throw conflict('Já existe uma categoria com esse nome.');
      throw error;
    }
  });

  app.delete('/categorias/:id', { preHandler: authorize('admin') }, async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const used = db.select({ count: sql<number>`count(*)` }).from(products).where(eq(products.categoryId, params.id)).get();
    if ((used?.count ?? 0) > 0) throw conflict('Esta categoria ainda está vinculada a produtos. Reatribua os produtos antes de desativá-la.');
    const result = db.update(categories).set({ active: false, deletedAt: new Date().toISOString() }).where(and(eq(categories.id, params.id), isNull(categories.deletedAt))).returning({ id: categories.id }).get();
    if (!result) throw notFound('Categoria não encontrada.');
    return reply.code(204).send();
  });
}
