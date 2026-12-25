import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().default(3002),
  MONGO_URL: z.string().min(1),
  MONGO_DB: z.string().default('catalog'),
  JWT_SECRET: z.string().min(32),
  INTERNAL_API_KEY: z.string().min(32),
  SEED_DATA: z.stringbool().default(false),
});

export function loadConfig(env = process.env) {
  const e = schema.parse(env);
  return {
    port: e.PORT,
    mongoUrl: e.MONGO_URL,
    mongoDb: e.MONGO_DB,
    jwtSecret: e.JWT_SECRET,
    internalApiKey: e.INTERNAL_API_KEY,
    seed: e.SEED_DATA,
  };
}
