import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { verify as argonVerify } from '@node-rs/argon2';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db, sqlite } from '../db/index.js';
import { sessions, users } from '../db/schema.js';
import { AppError, forbidden, unauthorized } from '../lib/errors.js';

const loginBody = z.object({ login: z.string().trim().min(1).max(100), password: z.string().min(1).max(200) });
const refreshBody = z.object({ refreshToken: z.string().min(20).max(500) });
const refreshDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 7);
const accessMinutes = Number(process.env.ACCESS_TOKEN_TTL_MIN ?? 15);
const absoluteSessionDays = Number(process.env.SESSION_ABSOLUTE_DAYS ?? 30);
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function sessionExpiry(now = Date.now()) {
  return {
    expiresAt: new Date(now + refreshDays * 86_400_000).toISOString(),
    expiresAbsoluteAt: new Date(now + absoluteSessionDays * 86_400_000).toISOString(),
  };
}

function refreshExpiry(session: typeof sessions.$inferSelect, now = Date.now()) {
  const sliding = now + refreshDays * 86_400_000;
  const absolute = session.expiresAbsoluteAt ? Date.parse(session.expiresAbsoluteAt) : sliding;
  return new Date(Math.min(sliding, absolute)).toISOString();
}

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: { id: number; name: string; role: 'admin' | 'garcom' | 'cozinha' | 'entregador' } | null;
  }
  interface FastifyJWT {
    user: { sub: string; role: 'admin' | 'garcom' | 'cozinha' | 'entregador' };
  }
}

export function decorateAuth(app: FastifyInstance) {
  app.decorateRequest('currentUser', null);
}

export async function authenticate(request: { jwtVerify: () => Promise<unknown>; user: { sub: string }; currentUser: { id: number; name: string; role: 'admin'|'garcom'|'cozinha'|'entregador' } | null }) {
  try {
    await request.jwtVerify();
    const id = Number(request.user.sub);
    if (!Number.isSafeInteger(id) || id <= 0) throw unauthorized();
    const user = db.select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(and(eq(users.id, id), eq(users.active, true)))
      .get();
    if (!user) throw unauthorized();
    request.currentUser = user;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw unauthorized();
  }
}

export function authorize(...roles: Array<'admin' | 'garcom' | 'cozinha' | 'entregador'>) {
  return async (request: { currentUser: { role: 'admin' | 'garcom' | 'cozinha' | 'entregador' } | null }) => {
    if (!request.currentUser) throw unauthorized();
    if (!roles.includes(request.currentUser.role)) throw forbidden();
  };
}

export async function registerAuth(app: FastifyInstance) {
  app.post('/auth/login', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const parsed = loginBody.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, 'validation_error', 'Informe login e senha válidos.');
    const user = db.select().from(users).where(and(eq(users.login, parsed.data.login), eq(users.active, true))).get();
    if (!user || !(await argonVerify(user.passwordHash, parsed.data.password))) throw unauthorized('Login ou senha inválidos.');

    const refreshToken = randomBytes(48).toString('base64url');
    const { expiresAt, expiresAbsoluteAt } = sessionExpiry();
    db.insert(sessions).values({ id: randomUUID(), userId: user.id, tokenHash: hashToken(refreshToken), expiresAt, expiresAbsoluteAt }).run();
    const accessToken = app.jwt.sign({ sub: String(user.id), role: user.role }, { expiresIn: `${accessMinutes}m` });
    return reply.send({ accessToken, refreshToken, user: { id: user.id, name: user.name, role: user.role } });
  });

  app.post('/auth/refresh', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const parsed = refreshBody.safeParse(request.body);
    if (!parsed.success) throw unauthorized();
    const tokenHash = hashToken(parsed.data.refreshToken);
    const nowIso = new Date().toISOString();
    const session = db.select().from(sessions)
      .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt), gt(sessions.expiresAt, nowIso)))
      .get();
    if (!session) throw unauthorized('Sessão inválida ou expirada.');
    if (session.expiresAbsoluteAt && Date.parse(session.expiresAbsoluteAt) <= Date.now()) throw unauthorized('Sessão expirada. Faça login novamente.');
    const user = db.select().from(users).where(and(eq(users.id, session.userId), eq(users.active, true))).get();
    if (!user) throw unauthorized();

    const replacement = randomBytes(48).toString('base64url');
    const newSessionId = randomUUID();
    const expiresAt = refreshExpiry(session);
    const rotate = sqlite.transaction(() => {
      db.update(sessions).set({ revokedAt: nowIso }).where(eq(sessions.id, session.id)).run();
      db.insert(sessions).values({ id: newSessionId, userId: user.id, tokenHash: hashToken(replacement), expiresAt, expiresAbsoluteAt: session.expiresAbsoluteAt }).run();
    });
    rotate();
    const accessToken = app.jwt.sign({ sub: String(user.id), role: user.role }, { expiresIn: `${accessMinutes}m` });
    return reply.send({ accessToken, refreshToken: replacement, user: { id: user.id, name: user.name, role: user.role } });
  });

  app.post('/auth/logout', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = refreshBody.safeParse(request.body);
    if (body.success) {
      db.update(sessions)
        .set({ revokedAt: new Date().toISOString() })
        .where(and(eq(sessions.tokenHash, hashToken(body.data.refreshToken)), isNull(sessions.revokedAt)))
        .run();
    }
    return reply.code(204).send();
  });
}
