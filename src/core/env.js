import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  DISCORD_TOKEN: z.string().min(1, 'DISCORD_TOKEN bos olamaz'),
  CLIENT_ID: z.string().min(1, 'CLIENT_ID bos olamaz'),
  GUILD_ID: z.string().min(1, 'GUILD_ID bos olamaz'),
  OWNER_IDS: z.string().default(''),
  BOT_NAME: z.string().trim().min(1).max(32).default('ClanBot'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATA_DIR: z.string().optional(),
});

function loadEnv() {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n');
    throw new Error(`Ortam degiskenleri gecersiz:\n${details}`);
  }
  return parsed.data;
}

export const env = loadEnv();

export const ownerIds = env.OWNER_IDS.split(',')
  .map((id) => id.trim())
  .filter((id) => id.length > 0);

export function isOwner(userId) {
  return !!userId && ownerIds.includes(userId);
}
