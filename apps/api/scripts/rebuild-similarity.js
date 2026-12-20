#!/usr/bin/env node
/** CLI: rebuild CF similarity + popularity without a running API. */
process.env.DATABASE_URL = process.env.DATABASE_URL ?? 'file:/home/z/my-project/db/custom.db';
import { rebuildAll } from '../src/modules/recommendations/engine/rebuild.js';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
rebuildAll({})
  .then((stats) => {
    console.log('Rebuild complete:', stats);
    return prisma.$disconnect();
  })
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Rebuild failed:', err);
    process.exit(1);
  });
