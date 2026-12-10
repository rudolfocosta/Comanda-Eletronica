import { integer, sqliteTable, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('usuarios', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('nome').notNull(),
  login: text('login').notNull(),
  passwordHash: text('senha_hash').notNull(),
  role: text('perfil', { enum: ['admin', 'garcom', 'cozinha', 'entregador'] }).notNull(),
  active: integer('ativo', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('criado_em').notNull().$defaultFn(() => new Date().toISOString()),
}, (table) => [uniqueIndex('usuarios_login_uq').on(table.login)]);

export const customers = sqliteTable('clientes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('nome').notNull(),
  phone: text('telefone').notNull(),
  address: text('endereco').notNull().default(''),
  complement: text('complemento').notNull().default(''),
  createdAt: text('criado_em').notNull().$defaultFn(() => new Date().toISOString()),
  deletedAt: text('excluido_em'),
}, (table) => [index('clientes_nome_idx').on(table.name), index('clientes_telefone_idx').on(table.phone)]);

export const categories = sqliteTable('categorias', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('nome').notNull(),
  active: integer('ativo', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('criado_em').notNull().$defaultFn(() => new Date().toISOString()),
  deletedAt: text('excluido_em'),
}, (table) => [uniqueIndex('categorias_nome_uq').on(table.name), index('categorias_nome_idx').on(table.name)]);

export const products = sqliteTable('produtos', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('nome').notNull(),
  description: text('descricao').notNull().default(''),
  category: text('categoria').notNull().default('Geral'),
  categoryId: integer('categoria_id').references(() => categories.id, { onDelete: 'restrict' }),
  priceCents: integer('preco_centavos').notNull(),
  active: integer('ativo', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('criado_em').notNull().$defaultFn(() => new Date().toISOString()),
  deletedAt: text('excluido_em'),
}, (table) => [index('produtos_categoria_idx').on(table.category), index('produtos_nome_idx').on(table.name), index('produtos_categoria_id_idx').on(table.categoryId)]);

export const orders = sqliteTable('pedidos', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  customerId: integer('cliente_id').references(() => customers.id, { onDelete: 'restrict' }),
  customerName: text('nome_cliente').notNull().default(''),
  waiterId: integer('garcom_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  tableNumber: integer('mesa'),
  type: text('tipo', { enum: ['local', 'balcao', 'delivery'] }).notNull(),
  status: text('status', { enum: ['aberto', 'em_preparo', 'pronto', 'entregue', 'finalizado', 'cancelado'] }).notNull().default('aberto'),
  paymentMethod: text('forma_pagamento', { enum: ['dinheiro', 'cartao', 'pix'] }),
  subtotalCents: integer('subtotal_centavos').notNull(),
  discountCents: integer('desconto_centavos').notNull().default(0),
  deliveryFeeCents: integer('taxa_entrega_centavos').notNull().default(0),
  totalCents: integer('total_centavos').notNull(),
  changeCents: integer('troco_centavos').notNull().default(0),
  note: text('observacao').notNull().default(''),
  createdAt: text('criado_em').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text('atualizado_em').notNull().$defaultFn(() => new Date().toISOString()),
}, (table) => [
  index('pedidos_status_criado_idx').on(table.status, table.createdAt),
  index('pedidos_cliente_idx').on(table.customerId),
  index('pedidos_garcom_idx').on(table.waiterId),
]);

export const orderItems = sqliteTable('pedido_itens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  orderId: integer('pedido_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  productId: integer('produto_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
  quantity: integer('quantidade').notNull(),
  unitPriceCents: integer('preco_unitario_centavos').notNull(),
  note: text('observacao').notNull().default(''),
}, (table) => [index('pedido_itens_pedido_idx').on(table.orderId)]);

export const orderStatusLog = sqliteTable('pedido_status_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  orderId: integer('pedido_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  fromStatus: text('de_status'),
  toStatus: text('para_status').notNull(),
  userId: integer('usuario_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  createdAt: text('criado_em').notNull().$defaultFn(() => new Date().toISOString()),
}, (table) => [index('pedido_status_log_pedido_idx').on(table.orderId, table.createdAt)]);

export const sessions = sqliteTable('sessoes', {
  id: text('id').primaryKey(),
  userId: integer('usuario_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  expiresAt: text('expira_em').notNull(),
  expiresAbsoluteAt: text('expiracao_absoluta'),
  revokedAt: text('revogado_em'),
  createdAt: text('criado_em').notNull().$defaultFn(() => new Date().toISOString()),
}, (table) => [index('sessoes_usuario_idx').on(table.userId)]);
