import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().default(3003),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  INTERNAL_API_KEY: z.string().min(32),
  CATALOG_URL: z.url(),
  LOAN_DAYS: z.coerce.number().int().positive().default(21),
});

export function loadConfig(env = process.env) {
  const e = schema.parse(env);
  return {
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    jwtSecret: e.JWT_SECRET,
    internalApiKey: e.INTERNAL_API_KEY,
    catalogUrl: e.CATALOG_URL,
    loanDays: e.LOAN_DAYS,
  };
}
