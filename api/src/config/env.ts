import 'dotenv/config'
import { z } from 'zod';

const envSchema = z.object({
    NODE_ENV: z.enum(['development', "staging", "production"]).default("development"),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(8080),
    DATABASE_URL: z.string().min(1),
    CORS_ORIGIN: z.string().default("http://localhost:3000"),
    // /kitty-chat: the two phone numbers allowed in (comma separated) and the secret that signs their session tokens
    REDIS_URL: z.string().optional(),
    KITTY_PHONES: z.string().optional(),
    // the Next.js proxy sends this in x-proxy-key; the API is on a bare IP, so without it anyone could call the chat routes
    KITTY_PROXY_KEY: z.string().min(32).optional(),
    KITTY_TOKEN_SECRET: z.string().min(32).optional()
})

export const env = envSchema.parse(process.env)