import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { AppError } from './lib/errors.js';
import { authenticate, decorateAuth, registerAuth } from './auth/auth.js';
import { registerUserRoutes } from './auth/users.js';
import { registerProductRoutes } from './products/routes.js';
import { registerCustomerRoutes } from './customers/routes.js';
import { registerOrderRoutes } from './orders/routes.js';
import { registerCashierRoutes } from './cashier/routes.js';

export async function buildApp(): Promise<FastifyInstance> {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET ausente ou curto demais (mínimo 32 caracteres).');
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info', redact: ['req.headers.authorization', 'req.headers.cookie'] }, bodyLimit: 256 * 1024 });
  decorateAuth(app);
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: false });
  await app.register(jwt, { secret });
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute' });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) return reply.code(error.statusCode).send({ error: { code: error.code, message: error.message } });
    if (error instanceof ZodError) return reply.code(400).send({ error: { code: 'validation_error', message: 'Dados inválidos.' } });
    if ((error as { statusCode?: number }).statusCode === 429) return reply.code(429).send({ error: { code: 'rate_limited', message: 'Muitas tentativas. Aguarde e tente novamente.' } });
    if ((error as { statusCode?: number }).statusCode === 401) return reply.code(401).send({ error: { code: 'unauthorized', message: 'Não autenticado.' } });
    app.log.error({ err: error }, 'unhandled error');
    return reply.code(500).send({ error: { code: 'internal_error', message: 'Erro interno. Tente novamente.' } });
  });

  app.get('/health', async () => ({ status: 'ok' }));
  app.addHook('preHandler', async (request) => {
    if (request.url.startsWith('/health') || request.url.startsWith('/api/v1/auth/login') || request.url.startsWith('/api/v1/auth/refresh')) return;
    await authenticate(request as never);
  });

  await app.register(registerAuth, { prefix: '/api/v1' });
  await app.register(registerUserRoutes, { prefix: '/api/v1' });
  await app.register(registerProductRoutes, { prefix: '/api/v1' });
  await app.register(registerCustomerRoutes, { prefix: '/api/v1' });
  await app.register(registerOrderRoutes, { prefix: '/api/v1' });
  await app.register(registerCashierRoutes, { prefix: '/api/v1' });
  return app;
}
