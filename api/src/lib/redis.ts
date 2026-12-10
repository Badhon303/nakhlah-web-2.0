import Redis from 'ioredis'

declare global {
  // eslint-disable-next-line no-var
  var __redisClient: Redis | undefined
}

/**
 * Singleton Redis client.
 *
 * Reused across hot-reloads in dev (via globalThis) and across the app in
 * production. If REDIS_URL is not set, `getRedisClient` returns null so
 * callers can gracefully fall back to hitting the database directly.
 */
export const getRedisClient = (): Redis | null => {
  const redisUrl = process.env.REDIS_URL

  if (!redisUrl) {
    return null
  }

  if (!global.__redisClient) {
    global.__redisClient = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      lazyConnect: false,
      retryStrategy: (times) => Math.min(times * 200, 2000),
    })

    global.__redisClient.on('error', (err) => {
      console.error('[Redis] Connection error:', err.message)
    })
  }

  return global.__redisClient
}
