import { hash as argonHash, Algorithm } from '@node-rs/argon2';
import { db } from './db/index.js';
import { users } from './db/schema.js';
import { eq } from 'drizzle-orm';

const login = process.env.ADMIN_LOGIN;
const password = process.env.ADMIN_PASSWORD;
if (!login || !password || password.length < 14) {
  console.error('Defina ADMIN_LOGIN e ADMIN_PASSWORD (mínimo 14 caracteres) para criar o administrador inicial.');
  process.exitCode = 1;
} else {
  const found = db.select({ id: users.id }).from(users).where(eq(users.login, login)).get();
  if (found) {
    console.log('Administrador já existe; seed não alterou dados.');
  } else {
    const passwordHash = await argonHash(password, { algorithm: Algorithm.Argon2id });
    db.insert(users).values({ name: process.env.ADMIN_NAME?.trim() || 'Administrador', login, passwordHash, role: 'admin' }).run();
    console.log(`Administrador '${login}' criado. Guarde as credenciais com segurança.`);
  }
}
