/** Auth data access. Sessions store sha256(token); browser holds raw token. */
import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../../config/prisma.js';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export function newSessionToken() {
  return randomBytes(32).toString('hex');
}

export async function findUserByEmail(email) {
  return prisma.user.findUnique({ where: { email } });
}

export async function createUser({ email, passwordHash, name }) {
  return prisma.user.create({
    data: { email, passwordHash, name, role: 'CUSTOMER', profile: { create: {} } },
    include: { profile: true },
  });
}

export async function createSession({ userId, ip, userAgent, ttlDays }) {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);
  await prisma.session.create({ data: { id: sha256(token), userId, ip, userAgent, expiresAt } });
  return { token, expiresAt };
}

export async function findSession(token) {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { id: sha256(token) },
    include: { user: { select: { id: true, email: true, name: true, role: true, isActive: true } } },
  });
  if (!session) return null;
  if (session.expiresAt <= new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (!session.user?.isActive) return null;
  // rolling expiry: extend when less than half the lifetime remains
  const half = 3.5 * 86_400_000;
  if (session.expiresAt.getTime() - Date.now() < half) {
    const expiresAt = new Date(Date.now() + 7 * 86_400_000);
    await prisma.session.update({ where: { id: session.id }, data: { expiresAt } }).catch(() => {});
    session.expiresAt = expiresAt;
  }
  return session;
}

export async function deleteSession(token) {
  if (!token) return false;
  try {
    await prisma.session.delete({ where: { id: sha256(token) } });
    return true;
  } catch {
    return false;
  }
}

export async function deleteAllUserSessions(userId) {
  await prisma.session.deleteMany({ where: { userId } });
}

/* --------------------------- password reset ------------------------- */

export async function createResetToken(userId, ttlMinutes = 60) {
  const token = randomBytes(24).toString('hex');
  await prisma.passwordResetToken.create({
    data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMinutes * 60_000) },
  });
  return token;
}

export async function findValidResetToken(token) {
  if (!token) return null;
  const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row) return null;
  if (row.usedAt || row.expiresAt <= new Date()) return null;
  return row;
}

export async function markResetTokenUsed(id) {
  await prisma.passwordResetToken.update({ where: { id }, data: { usedAt: new Date() } });
}

export async function updateUserPassword(userId, passwordHash) {
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
}
