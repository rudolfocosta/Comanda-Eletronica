import type { FastifyInstance } from 'fastify';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { authorize } from '../auth/auth.js';
import { db, sqlite } from '../db/index.js';
import { customers, orderItems, orders, orderStatusLog, products } from '../db/schema.js';
import { orderCustomerInput, upsertCustomerForOrder } from '../customers/routes.js';
import { AppError, forbidden, notFound } from '../lib/errors.js';

const itemInput = z.object({ productId: z.number().int().positive(), quantity: z.number().int().min(1).max(99), note: z.string().trim().max(300).default('') });
const createOrderInput = z.object({
  customerId: z.number().int().positive().nullable().optional(),
  customerName: z.string().trim().min(1).max(160).optional(),
  customerPhone: z.string().trim().max(30).optional(),
  customerAddress: z.string().trim().max(300).optional(),
  customerComplement: z.string().trim().max(200).optional(),
  tableNumber: z.number().int().min(1).max(999).nullable().optional(),
  type: z.enum(['local', 'balcao', 'delivery']),
  deliveryFeeCents: z.number().int().min(0).max(100_000_000).default(0),
  note: z.string().trim().max(1000).default(''),
  items: z.array(itemInput).min(1).max(50),
});
const statuses = ['aberto', 'em_preparo', 'pronto', 'entregue', 'finalizado', 'cancelado'] as const;
const statusInput = z.object({ status: z.enum(statuses), paymentMethod: z.enum(['dinheiro', 'cartao', 'pix']).optional(), changeCents: z.number().int().min(0).optional() });
const transitions: Record<(typeof statuses)[number], readonly (typeof statuses)[number][]> = {
  aberto: ['em_preparo', 'cancelado'], em_preparo: ['pronto', 'cancelado'], pronto: ['entregue'], entregue: ['finalizado'], finalizado: [], cancelado: [],
};

export async function registerOrderRoutes(app: FastifyInstance) {
  app.post('/pedidos', { preHandler: authorize('admin', 'garcom') }, async (request, reply) => {
    const actor = request.currentUser!;
    if (!['admin', 'garcom'].includes(actor.role)) throw forbidden();
    const parsed = createOrderInput.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Dados do pedido inválidos.');
    const input = parsed.data;
    if (input.type === 'local' && !input.tableNumber) throw new AppError(400, 'validation_error', 'Informe a mesa para pedidos locais.');
    if (input.type === 'delivery' && !input.customerId && !input.customerName) throw new AppError(400, 'validation_error', 'Selecione o cliente ou informe o nome para delivery.');
    if (input.type !== 'delivery' && input.deliveryFeeCents !== 0) throw new AppError(400, 'validation_error', 'Taxa de entrega só pode ser aplicada a delivery.');

    const quantities = new Map<number, { quantity: number; note: string }>();
    for (const item of input.items) {
      const previous = quantities.get(item.productId);
      if (previous && previous.note !== item.note) throw new AppError(400, 'validation_error', 'Separe itens iguais com observações diferentes.');
      quantities.set(item.productId, { quantity: (previous?.quantity ?? 0) + item.quantity, note: item.note });
    }
    const productIds = [...quantities.keys()];
    const available = db.select({ id: products.id, priceCents: products.priceCents }).from(products).where(and(inArray(products.id, productIds), eq(products.active, true), isNull(products.deletedAt))).all();
    if (available.length !== productIds.length) throw new AppError(400, 'invalid_products', 'Um ou mais produtos não existem ou estão inativos.');
    const priceMap = new Map(available.map((p) => [p.id, p.priceCents]));
    const subtotalCents = [...quantities].reduce((sum, [id, item]) => sum + (priceMap.get(id)! * item.quantity), 0);
    if (!Number.isSafeInteger(subtotalCents)) throw new AppError(400, 'invalid_total', 'Total do pedido excede o limite permitido.');
    if (input.customerId) {
      const customer = db.select({ id: customers.id }).from(customers).where(and(eq(customers.id, input.customerId), isNull(customers.deletedAt))).get();
      if (!customer) throw new AppError(400, 'invalid_customer', 'Cliente não encontrado.');
    }
    const now = new Date().toISOString();
    const create = sqlite.transaction(() => {
      const customer = upsertCustomerForOrder({
        customerId: input.customerId,
        name: input.customerName,
        phone: input.customerPhone,
        address: input.customerAddress,
        complement: input.customerComplement,
      });
      const order = db.insert(orders).values({ customerId: customer.id, customerName: customer.name, waiterId: actor.id, tableNumber: input.tableNumber ?? null, type: input.type, subtotalCents, deliveryFeeCents: input.deliveryFeeCents, totalCents: subtotalCents + input.deliveryFeeCents, note: input.note, createdAt: now, updatedAt: now }).returning().get();
      for (const [productId, item] of quantities) db.insert(orderItems).values({ orderId: order.id, productId, quantity: item.quantity, unitPriceCents: priceMap.get(productId)!, note: item.note }).run();
      db.insert(orderStatusLog).values({ orderId: order.id, fromStatus: null, toStatus: 'aberto', userId: actor.id, createdAt: now }).run();
      return order;
    });
    return reply.code(201).send(create());
  });

  app.get('/pedidos', { preHandler: authorize('admin', 'garcom', 'cozinha', 'entregador') }, async (request) => {
    const query = z.object({ status: z.enum(statuses).optional(), limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).default(0) }).parse(request.query);
    const actor = request.currentUser!;
    const filters = [
      ...(query.status ? [eq(orders.status, query.status)] : []),
      ...(actor.role === 'garcom' ? [eq(orders.waiterId, actor.id)] : []),
      ...(actor.role === 'entregador' ? [inArray(orders.status, ['pronto', 'entregue'])] : []),
      ...(actor.role === 'cozinha' ? [inArray(orders.status, ['aberto', 'em_preparo', 'pronto'])] : []),
    ];
    const result = db.select().from(orders).where(filters.length ? and(...filters) : undefined).orderBy(desc(orders.createdAt)).limit(query.limit).offset(query.offset).all();
    return result.map((order) => ({ ...order, items: db.select({ id: orderItems.id, productId: orderItems.productId, quantity: orderItems.quantity, unitPriceCents: orderItems.unitPriceCents, note: orderItems.note, productName: products.name }).from(orderItems).innerJoin(products, eq(orderItems.productId, products.id)).where(eq(orderItems.orderId, order.id)).all() }));
  });

  app.patch('/pedidos/:id/status', { preHandler: authorize('admin', 'garcom', 'cozinha', 'entregador') }, async (request) => {
    const actor = request.currentUser!;
    const params = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
    const parsed = statusInput.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Status ou pagamento inválido.');
    const order = db.select().from(orders).where(eq(orders.id, params.id)).get();
    if (!order) throw notFound('Pedido não encontrado.');
    if (actor.role === 'garcom' && order.waiterId !== actor.id) throw forbidden();
    const next = parsed.data.status;
    const permitted = actor.role === 'admin'
      || (actor.role === 'garcom' && next === 'cancelado' && ['aberto', 'em_preparo'].includes(order.status))
      || (actor.role === 'cozinha' && ['em_preparo', 'pronto'].includes(next))
      || (actor.role === 'entregador' && next === 'entregue');
    if (!permitted || !transitions[order.status].includes(next)) throw forbidden('Transição de status não permitida para este perfil.');
    if (next === 'finalizado' && !parsed.data.paymentMethod) throw new AppError(400, 'payment_required', 'Informe a forma de pagamento para finalizar.');
    if (parsed.data.changeCents && parsed.data.paymentMethod !== 'dinheiro') throw new AppError(400, 'invalid_change', 'Troco só pode ser informado em pagamento em dinheiro.');
    if ((parsed.data.changeCents ?? 0) > order.totalCents) throw new AppError(400, 'invalid_change', 'O valor do troco não pode exceder o total do pedido.');

    const now = new Date().toISOString();
    const update = sqlite.transaction(() => {
      db.update(orders).set({ status: next, updatedAt: now, ...(next === 'finalizado' ? { paymentMethod: parsed.data.paymentMethod!, changeCents: parsed.data.changeCents ?? 0 } : {}) }).where(eq(orders.id, order.id)).run();
      db.insert(orderStatusLog).values({ orderId: order.id, fromStatus: order.status, toStatus: next, userId: actor.id, createdAt: now }).run();
    });
    update();
    return { id: order.id, fromStatus: order.status, status: next, updatedAt: now };
  });

  app.get('/cozinha/fila', { preHandler: authorize('admin', 'cozinha') }, async (request) => {
    const actor = request.currentUser!;
    if (!['admin', 'cozinha'].includes(actor.role)) throw forbidden();
    const rows = db.select().from(orders).where(inArray(orders.status, ['aberto', 'em_preparo'])).orderBy(orders.createdAt).limit(100).all();
    return rows.map((order) => ({ ...order, items: db.select({ id: orderItems.id, quantity: orderItems.quantity, note: orderItems.note, productName: products.name }).from(orderItems).innerJoin(products, eq(orderItems.productId, products.id)).where(eq(orderItems.orderId, order.id)).all() }));
  });

  app.get('/entregas', { preHandler: authorize('admin', 'entregador') }, async (request) => {
    const actor = request.currentUser!;
    if (!['admin', 'entregador'].includes(actor.role)) throw forbidden();
    return db.select({ orderId: orders.id, type: orders.type, status: orders.status, totalCents: orders.totalCents, customerName: orders.customerName, phone: customers.phone, address: customers.address, complement: customers.complement, createdAt: orders.createdAt }).from(orders).leftJoin(customers, eq(orders.customerId, customers.id)).where(and(inArray(orders.status, ['pronto', 'entregue']), inArray(orders.type, ['delivery', 'local']))).orderBy(orders.createdAt).limit(100).all();
  });
}
