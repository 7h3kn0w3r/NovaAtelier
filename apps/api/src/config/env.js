/**
 * Environment configuration with safe defaults.
 * Reads the monorepo root .env (one file for the whole repo) and this
 * package's own .env if present. Never logs secret values.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_HYBRID_WEIGHTS } from '../../../../packages/shared/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadDotEnv(file) {
  try {
    if (!fs.existsSync(file)) return;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    /* unreadable env file — ignore */
  }
}

// Root .env (shared with the web app) then package-local overrides.
loadDotEnv(path.resolve(__dirname, '../../../../.env'));
loadDotEnv(path.resolve(__dirname, '../../.env'));

function num(key, fallback) {
  const v = Number(process.env[key]);
  return Number.isFinite(v) ? v : fallback;
}

function bool(key, fallback) {
  const v = process.env[key];
  if (v === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

function hybridWeights() {
  const raw = process.env.RECOMMENDER_WEIGHTS;
  if (!raw) return { ...DEFAULT_HYBRID_WEIGHTS };
  try {
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_HYBRID_WEIGHTS };
    for (const key of Object.keys(DEFAULT_HYBRID_WEIGHTS)) {
      const v = Number(parsed[key]);
      if (Number.isFinite(v) && v >= 0) merged[key] = v;
    }
    const sum = Object.values(merged).reduce((a, b) => a + b, 0);
    if (sum <= 0) return { ...DEFAULT_HYBRID_WEIGHTS };
    // normalize to 1 so mis-configured weights still fuse correctly
    return Object.fromEntries(Object.entries(merged).map(([k, v]) => [k, v / sum]));
  } catch {
    return { ...DEFAULT_HYBRID_WEIGHTS };
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: num('API_PORT', 3001),
  // portable fallback: the seeded SQLite db at <repo>/db/custom.db
  databaseUrl: process.env.DATABASE_URL
    ?? `file:${path.resolve(__dirname, '../../../../db/custom.db')}`,

  // security
  corsOrigins: (process.env.API_CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  cookieSecure: bool('COOKIE_SECURE', process.env.NODE_ENV === 'production'),
  sessionTtlDays: num('SESSION_TTL_DAYS', 7),
  // Dev/testing convenience only: lets the reset flow be exercised without SMTP.
  allowResetTokenInResponse: bool('ALLOW_RESET_TOKEN_IN_RESPONSE', process.env.NODE_ENV !== 'production'),

  // rate limits
  rateLimitWindowMin: num('RATE_LIMIT_WINDOW_MIN', 15),
  rateLimitAuthMax: num('RATE_LIMIT_AUTH_MAX', 20),
  rateLimitGlobalMax: num('RATE_LIMIT_GLOBAL_MAX', 600),

  // caching (Redis-compatible interface; in-memory fallback)
  redisUrl: process.env.REDIS_URL ?? null,
  cacheTtlSeconds: num('CACHE_TTL_SECONDS', 45),

  // recommendation engine
  recommenderWeights: hybridWeights(),
  cfTopN: num('CF_SIMILARITY_TOP_N', 20),
  cfRebuildIntervalMin: num('CF_REBUILD_INTERVAL_MIN', 30),
  popularityHalfLifeDays: num('POPULARITY_HALF_LIFE_DAYS', 21),
  engagementLookbackDays: num('ENGAGEMENT_LOOKBACK_DAYS', 90),

  // catalog
  storeCurrency: process.env.STORE_CURRENCY ?? 'USD',

  // integrations (optional)
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME ?? null,
    apiKey: process.env.CLOUDINARY_API_KEY ?? null,
    apiSecret: process.env.CLOUDINARY_API_SECRET ?? null,
    folder: process.env.CLOUDINARY_FOLDER ?? 'nova-atelier',
  },
};

export function cloudinaryConfigured() {
  return Boolean(env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret);
}
