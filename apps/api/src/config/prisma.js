/** Prisma client singleton for the API process. */
import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__naPrisma ??
  new PrismaClient({
    datasources: { db: { url: env.databaseUrl } },
    log: env.isProd ? ['error'] : ['warn', 'error'],
  });

if (!env.isProd) globalForPrisma.__naPrisma = prisma;
