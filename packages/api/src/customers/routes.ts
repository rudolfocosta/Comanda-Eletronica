import type { FastifyInstance } from 'fastify';
import { and, eq, isNull, like, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { authorize } from '../auth/auth.js';
import { db } from '../db/index.js';
import { customers, orders } from '../db/schema.js';
import { AppError, conflict, notFound } from '../lib/errors.js';

const customerInput = z.object({ name: z.string().trim().min(1).max(160), phone: z.string().trim().min(8).max(30), address: z.string().trim().max(300).default(''), complement: z.string().trim().max(200).default('') });

export async function registerCustomerRoutes(app: FastifyInstance) {
  app.get('/clientes', async (request) => {
    const query = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).default(0), search: z.string().trim().max(100).optional() }).parse(request.query);
    const escaped = query.search?.replace(/[\\%_]/g, '\\$&');
    const filters = [isNull(customers.deletedAt), ...(escaped ? [or(like(customers.name, `%${escaped}%`), like(customers.phone, `%${escaped}%`))!] : [])];
    return db.select({ id: customers.id, name: customers.name, phone: customers.phone, address: customers.address, complement: customers.complement }).from(customers).where(and(...filters)).limit(query.limit).offset(query.offset).all();
  });
  app.post('/clientes', { preHandler: authorize('admin', 'garcom') }, async (request, reply) => {
    const parsed = customerInput.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados do cliente inválidos.');
    const customer = db.insert(customers).values(parsed.data).returning().get();
    return reply.code(201).send(customer);
  });
  app.patch('/clientes/:id', { preHandler: authorize('admin', 'garcom') }, async (request) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const parsed = customerInput.partial().refine((v) => Object.keys(v).length > 0).safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados do cliente inválidos.');
    const result = db.update(customers).set(parsed.data).where(and(eq(customers.id, params.id), isNull(customers.deletedAt))).returning().get();
    if (!result) throw notFound('Cliente não encontrado.');
    return result;
  });
  app.delete('/clientes/:id', { preHandler: authorize('admin') }, async (request, reply) => {
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const hasOrders = db.select({ count: sql<number>`count(*)` }).from(orders).where(eq(orders.customerId, params.id)).get();
    if ((hasOrders?.count ?? 0) > 0) throw conflict('Cliente possui pedidos e não pode ser excluído. Desative-o em vez disso.');
    const result = db.update(customers).set({ deletedAt: new Date().toISOString() }).where(and(eq(customers.id, params.id), isNull(customers.deletedAt))).returning({ id: customers.id }).get();
    if (!result) throw notFound('Cliente não encontrado.');
    return reply.code(204).send();
  });
}
