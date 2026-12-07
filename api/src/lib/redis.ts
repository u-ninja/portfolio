import { Redis } from 'ioredis'
import { env } from '../config/env.js'

// Optional: with no REDIS_URL everything still works, just straight from Postgres.
export const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false }) : null
redis?.on('error', () => {}) // a Redis outage must never take the chat down; callers fall back to Postgres

export const LAST_KEY = 'kitty:last'
