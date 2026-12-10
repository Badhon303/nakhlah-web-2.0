import { getRedisClient } from '@/lib/redis'

/**
 * Cache-aside helper: returns the cached value for `key` if present,
 * otherwise calls `fetcher`, stores the result with the given TTL, and
 * returns it.
 *
 * If Redis is unavailable (not configured, or a connection error occurs),
 * this transparently falls back to calling `fetcher` directly so caching
 * is always a performance optimization, never a hard dependency.
 */
export const getOrSetCache = async <T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
): Promise<T> => {
  const redis = getRedisClient()

  if (!redis) {
    return fetcher()
  }

  try {
    const cached = await redis.get(key)
    if (cached) {
      return JSON.parse(cached) as T
    }
  } catch (error) {
    console.error(`[Cache] Failed to read key "${key}":`, error)
  }

  const fresh = await fetcher()

  try {
    await redis.set(key, JSON.stringify(fresh), 'EX', ttlSeconds)
  } catch (error) {
    console.error(`[Cache] Failed to write key "${key}":`, error)
  }

  return fresh
}

/**
 * Deletes one or more cache keys. Safe no-op if Redis is unavailable.
 */
export const invalidateCache = async (...keys: string[]): Promise<void> => {
  const redis = getRedisClient()
  if (!redis || keys.length === 0) return

  try {
    await redis.del(...keys)
  } catch (error) {
    console.error(`[Cache] Failed to invalidate keys "${keys.join(', ')}":`, error)
  }
}

/**
 * Deletes all keys matching a glob-style pattern (e.g. "learner-profile:*").
 * Uses SCAN to avoid blocking Redis on large keyspaces.
 */
export const invalidateCacheByPattern = async (pattern: string): Promise<void> => {
  const redis = getRedisClient()
  if (!redis) return

  try {
    const stream = redis.scanStream({ match: pattern, count: 100 })
    const keysToDelete: string[] = []

    for await (const keys of stream) {
      keysToDelete.push(...(keys as string[]))
    }

    if (keysToDelete.length > 0) {
      await redis.del(...keysToDelete)
    }
  } catch (error) {
    console.error(`[Cache] Failed to invalidate pattern "${pattern}":`, error)
  }
}

export const CacheKeys = {
  learnerProfile: (userId: string) => `learner-profile:${userId}`,
  learningStructure: () => 'learning:structure:v1',
} as const
