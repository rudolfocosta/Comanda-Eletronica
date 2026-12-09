import type { FastifyInstance } from 'fastify';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { authorize } from '../auth/auth.js';
import { db } from '../db/index.js';
import { orders } from '../db/schema.js';

const dateParam = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

function dayRange(date: string) {
  const from = new Date(`${date}T00:00:00`);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { fromIso: from.toISOString(), toIso: to.toISOString() };
}

export async function registerCashierRoutes(app: FastifyInstance) {
  app.get('/caixa/resumo', { preHandler: authorize('admin') }, async (request) => {
    const date = dateParam.parse(request.query).date ?? new Date().toISOString().slice(0, 10);
    const { fromIso, toIso } = dayRange(date);
    const dayFilter = and(gte(orders.createdAt, fromIso), lt(orders.createdAt, toIso));

    const byStatus = db
      .select({ status: orders.status, count: sql<number>`count(*)`, totalCents: sql<number>`coalesce(sum(${orders.totalCents}), 0)` })
      .from(orders)
      .where(dayFilter)
      .groupBy(orders.status)
      .all();

    const byPayment = db
      .select({ method: orders.paymentMethod, count: sql<number>`count(*)`, totalCents: sql<number>`coalesce(sum(${orders.totalCents}), 0)` })
      .from(orders)
      .where(and(dayFilter, eq(orders.status, 'finalizado')))
      .groupBy(orders.paymentMethod)
      .all();

    const openStatuses = ['aberto', 'em_preparo', 'pronto', 'entregue'];
    return {
      date,
      ordersCount: byStatus.reduce((sum, row) => sum + row.count, 0),
      totalCents: byStatus.filter((row) => row.status === 'finalizado').reduce((sum, row) => sum + row.totalCents, 0),
      openOrders: byStatus.filter((row) => openStatuses.includes(row.status)).reduce((sum, row) => sum + row.count, 0),
      byStatus,
      byPayment,
    };
  });

  app.get('/caixa/pedidos', { preHandler: authorize('admin') }, async (request) => {
    const query = z.object({
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).default(0),
      status: z.enum(['aberto', 'em_preparo', 'pronto', 'entregue', 'finalizado', 'cancelado']).optional(),
    }).parse(request.query);
    return db
      .select()
      .from(orders)
      .where(query.status ? eq(orders.status, query.status) : undefined)
      .orderBy(desc(orders.createdAt))
      .limit(query.limit)
      .offset(query.offset)
      .all();
  });
}
