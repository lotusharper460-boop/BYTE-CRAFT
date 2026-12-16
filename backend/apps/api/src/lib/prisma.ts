import { PrismaClient, PrismaPg } from '@bytecraft/db';

// Driver-adapter wiring (queryCompiler client): the pg driver connects straight
// to DATABASE_URL — no Rust query engine binary is needed at install or runtime.
// Pool sized for max_connections=100 with a 20s connect timeout.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: 15,
    connectionTimeoutMillis: 20000,
  }),
});
