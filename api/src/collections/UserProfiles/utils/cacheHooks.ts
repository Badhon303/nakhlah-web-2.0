import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'
import { invalidateCache, CacheKeys } from '@/utils/cache/cache'

const getUserId = (user: unknown): string | undefined => {
  if (!user) return undefined
  return typeof user === 'string' ? user : (user as { id?: string }).id
}

/**
 * Invalidates the cached learner profile whenever a profile is created,
 * updated, or deleted, so callers of `getLearnerProfile` never read stale
 * progress/gamification/streak data for more than the cache TTL.
 */
export const profileCacheAfterChange: CollectionAfterChangeHook = async ({ doc }) => {
  const userId = getUserId(doc?.user)
  if (userId) {
    await invalidateCache(CacheKeys.learnerProfile(userId))
  }
}

export const profileCacheAfterDelete: CollectionAfterDeleteHook = async ({ doc }) => {
  const userId = getUserId(doc?.user)
  if (userId) {
    await invalidateCache(CacheKeys.learnerProfile(userId))
  }
}
