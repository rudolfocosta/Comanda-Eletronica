import type { FastifyInstance } from 'fastify';
import { and, eq, isNull, like, or } from 'drizzle-orm';
import { z } from 'zod';
import { authorize } from '../auth/auth.js';
import { db } from '../db/index.js';
import { categories, products } from '../db/schema.js';
import { AppError, notFound } from '../lib/errors.js';

const productInput = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().max(1000).default(''),
  category: z.string().trim().min(1).max(80).optional(),
  categoryId: z.number().int().positive().optional(),
  priceCents: z.number().int().min(0).max(100_000_000),
}).refine((value) => Boolean(value.categoryId ?? value.category), { message: 'Informe a categoria.' });

function resolveCategory(input: { category?: string | undefined; categoryId?: number | undefined }) {
  if (input.categoryId) {
    const category = db.select().from(categories).where(and(eq(categories.id, input.categoryId), eq(categories.active, true), isNull(categories.deletedAt))).get();
    if (!category) throw new AppError(400, 'invalid_category', 'Categoria não encontrada ou inativa.');
    return { categoryId: category.id, category: category.name };
  }
  const friendly = input.category ?? 'Geral';
  const existing = db.select().from(categories).where(and(eq(categories.name, friendly), isNull(categories.deletedAt))).get();
  if (existing) {
    if (!existing.active) throw new AppError(400, 'invalid_category', 'Categoria inativa. Escolha outra ou ative a categoria.');
    return { categoryId: existing.id, category: existing.name };
  }
  const created = db.insert(categories).values({ name: friendly }).returning().get();
  return { categoryId: created.id, category: created.name };
}

export async function registerProductRoutes(app: FastifyInstance) {
  app.get('/produtos', async (request) => {
    const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).default(0), search: z.string().trim().max(100).optional(), categoryId: z.coerce.number().int().positive().optional(), includeInactive: z.coerce.boolean().default(false) }).parse(request.query);
    const escaped = query.search?.replace(/[\\%_]/g, '\\$&');
    const filters = [
      isNull(products.deletedAt),
      ...(query.includeInactive && request.currentUser?.role === 'admin' ? [] : [eq(products.active, true)]),
      ...(query.categoryId ? [eq(products.categoryId, query.categoryId)] : []),
      ...(escaped ? [or(like(products.name, `%${escaped}%`), like(products.description, `%${escaped}%`), like(products.category, `%${escaped}%`))!] : []),
    ];
    return db.select({ id: products.id, name: products.name, description: products.description, category: products.category, categoryId: products.categoryId, priceCents: products.priceCents, active: products.active }).from(products).where(and(...filters)).limit(query.limit).offset(query.offset).all();
  });

  app.post('/produtos', { preHandler: authorize('admin') }, async (request, reply) => {
    const parsed = productInput.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados do produto inválidos.');
    const { category, categoryId, ...rest } = parsed.data;
    const resolved = resolveCategory({ category, categoryId });
    const product = db.insert(products).values({ ...rest, ...resolved }).returning().get();
    return reply.code(201).send(product);
  });

  app.post('/produtos/:id/duplicar', { preHandler: authorize('admin') }, async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const source = db.select().from(products).where(and(eq(products.id, params.id), isNull(products.deletedAt))).get();
    if (!source) throw notFound('Produto não encontrado.');
    const overrides = z.object({
      name: z.string().trim().min(1).max(160).optional(),
      description: z.string().max(1000).optional(),
      category: z.string().trim().min(1).max(80).optional(),
      categoryId: z.number().int().positive().optional(),
      priceCents: z.number().int().min(0).max(100_000_000).optional(),
    }).parse(request.body ?? {});
    const resolved = overrides.categoryId !== undefined || overrides.category !== undefined
      ? resolveCategory({ category: overrides.category, categoryId: overrides.categoryId })
      : { categoryId: source.categoryId, category: source.category };
    const product = db.insert(products).values({
      name: overrides.name ?? source.name,
      description: overrides.description ?? source.description,
      category: resolved.category,
      categoryId: resolved.categoryId,
      priceCents: overrides.priceCents ?? source.priceCents,
      active: true,
    }).returning().get();
    return reply.code(201).send(product);
  });

  app.patch('/produtos/:id', { preHandler: authorize('admin') }, async (request) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const updateInput = z.object({
      name: z.string().trim().min(1).max(160).optional(),
      description: z.string().max(1000).optional(),
      category: z.string().trim().min(1).max(80).optional(),
      categoryId: z.number().int().positive().optional(),
      priceCents: z.number().int().min(0).max(100_000_000).optional(),
      active: z.boolean().optional(),
    }).refine((value) => Object.keys(value).length > 0);
    const parsed = updateInput.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados do produto inválidos.');
    const { category, categoryId, ...rest } = parsed.data;
    const resolved = categoryId !== undefined || category !== undefined ? resolveCategory({ category, categoryId }) : {};
    const result = db.update(products).set({ ...rest, ...resolved }).where(and(eq(products.id, params.id), isNull(products.deletedAt))).returning().get();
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
