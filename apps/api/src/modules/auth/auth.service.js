/** Auth business logic: registration, sessions, password reset. */
import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { errors } from '../../utils/http.js';
import { logger } from '../../utils/logger.js';
import * as repo from './auth.repository.js';

const BCRYPT_ROUNDS = 10;

export async function register({ name, email, password }, { ip, userAgent } = {}) {
  const existing = await repo.findUserByEmail(email);
  if (existing) throw errors.conflict('An account with this email already exists');
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await repo.createUser({ email, passwordHash, name });
  logger.info('User registered', { userId: user.id });
  const { token, expiresAt } = await repo.createSession({
    userId: user.id, ip, userAgent, ttlDays: env.sessionTtlDays,
  });
  return { user: publicUser(user), token, expiresAt };
}

export async function login({ email, password }, { ip, userAgent } = {}) {
  const user = await repo.findUserByEmail(email);
  // uniform error to avoid account enumeration
  const invalid = errors.unauthorized('Invalid email or password');
  if (!user || !user.isActive) throw invalid;
  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) throw invalid;
  const { token, expiresAt } = await repo.createSession({
    userId: user.id, ip, userAgent, ttlDays: env.sessionTtlDays,
  });
  return { user: publicUser(user), token, expiresAt };
}

export async function logout(token) {
  await repo.deleteSession(token);
  return { loggedOut: true };
}

export async function getSessionUser(token) {
  const session = await repo.findSession(token);
  if (!session) return null;
  return { user: publicUser(session.user), session };
}

export async function requestPasswordReset({ email }) {
  const user = await repo.findUserByEmail(email);
  // Always respond identically — never reveal whether the email exists
  const response = { message: 'If an account exists for this email, a reset link has been sent.' };
  if (!user) return response;
  const token = await repo.createResetToken(user.id);
  logger.info('Password reset requested', { userId: user.id });
  if (env.allowResetTokenInResponse) {
    // development convenience when no SMTP is configured (see DEPLOYMENT.md)
    response.devResetToken = token;
    response.devNote = 'SMTP not configured — token returned inline because ALLOW_RESET_TOKEN_IN_RESPONSE is enabled.';
  }
  // Production: send email here (integration point documented in DEPLOYMENT.md)
  return response;
}

export async function resetPassword({ token, password }) {
  const row = await repo.findValidResetToken(token);
  if (!row) throw errors.badRequest('This reset link is invalid or has expired');
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  await repo.updateUserPassword(row.userId, passwordHash);
  await repo.markResetTokenUsed(row.id);
  await repo.deleteAllUserSessions(row.userId); // force re-login everywhere
  return { message: 'Password updated. Please sign in with your new password.' };
}

function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}
