import type { Payload } from 'payload'
import { getOrSetCache, CacheKeys } from '@/utils/cache/cache'

const fetchLearnerProfile = async (payload: Payload, userId: string) => {
  const result = await payload.find({
    collection: 'user-profile',
    where: {
      'user.id': { equals: userId },
    },
    limit: 1,
  })

  if (!result || result.totalDocs === 0) {
    return null
  }
  return result.docs[0]
}

/**
 * Helper to fetch learner profile by user ID.
 * Used across multiple endpoints. Centralized to avoid duplication.
 *
 * Cached for a short TTL — the profile is invalidated on any write via the
 * `user-profile` collection's afterChange/afterDelete hooks, so the cache
 * mainly absorbs bursts of reads within the same few seconds.
 *
 * `gamificationStock` (palm/date/injaz counts, badges) changes very
 * frequently and is often read as the base of a read-modify-write update
 * (e.g. makeLearnerProgressHandler). Pass `skipCache: true` in those cases
 * to always read the live value straight from the database.
 */
export const getLearnerProfile = async (
  payload: Payload,
  userId: string,
  options?: { skipCache?: boolean },
) => {
  if (options?.skipCache) {
    return fetchLearnerProfile(payload, userId)
  }

  return getOrSetCache(CacheKeys.learnerProfile(userId), 30, () =>
    fetchLearnerProfile(payload, userId),
  )
}

/**
 * Determines whether a learner can access a specific position in the hierarchy.
 * Returns 'completed', 'inProgress', or 'locked'.
 */
export const getLessonStatus = (
  lessonOrders: { levelOrder: number; unitOrder: number; taskOrder: number; lessonOrder: number },
  learnerOrders: { levelOrder: number; unitOrder: number; taskOrder: number; lessonOrder: number },
): 'completed' | 'inProgress' | 'locked' => {
  const { levelOrder: ll, unitOrder: lu, taskOrder: lt, lessonOrder: llo } = lessonOrders
  const { levelOrder: pl, unitOrder: pu, taskOrder: pt, lessonOrder: plo } = learnerOrders

  if (ll < pl) return 'completed'
  if (ll === pl) {
    if (lu < pu) return 'completed'
    if (lu === pu) {
      if (lt < pt) return 'completed'
      if (lt === pt) {
        if (llo < plo) return 'completed'
        if (llo === plo) return 'inProgress'
      }
    }
  }
  return 'locked'
}

/**
 * Check if a learner can access a lesson (status is 'completed' or 'inProgress').
 */
export const canAccessLesson = (
  lessonOrders: { levelOrder: number; unitOrder: number; taskOrder: number; lessonOrder: number },
  learnerOrders: { levelOrder: number; unitOrder: number; taskOrder: number; lessonOrder: number },
): boolean => {
  const status = getLessonStatus(lessonOrders, learnerOrders)
  return status !== 'locked'
}

/**
 * Find the next lesson in the hierarchy using indexed collection queries
 * instead of loading the entire questionnaire tree.
 */
export const findNextLessonByOrder = async (
  payload: Payload,
  currentLevelOrder: number,
  currentUnitOrder: number,
  currentTaskOrder: number,
  currentLessonOrder: number,
) => {
  // 1. Try next lesson in the same task
  const nextInTask = await payload.find({
    collection: 'lessons',
    where: {
      levelOrder: { equals: currentLevelOrder },
      unitOrder: { equals: currentUnitOrder },
      taskOrder: { equals: currentTaskOrder },
      lessonOrder: { greater_than: currentLessonOrder },
    },
    sort: 'lessonOrder',
    limit: 1,
    depth: 0,
  })

  if (nextInTask.totalDocs > 0) return nextInTask.docs[0]

  // 2. Try first lesson of next task in the same unit
  const nextInUnit = await payload.find({
    collection: 'lessons',
    where: {
      levelOrder: { equals: currentLevelOrder },
      unitOrder: { equals: currentUnitOrder },
      taskOrder: { greater_than: currentTaskOrder },
    },
    sort: ['taskOrder', 'lessonOrder'],
    limit: 1,
    depth: 0,
  })

  if (nextInUnit.totalDocs > 0) return nextInUnit.docs[0]

  // 3. Try first lesson of next unit in the same level
  const nextInLevel = await payload.find({
    collection: 'lessons',
    where: {
      levelOrder: { equals: currentLevelOrder },
      unitOrder: { greater_than: currentUnitOrder },
    },
    sort: ['unitOrder', 'taskOrder', 'lessonOrder'],
    limit: 1,
    depth: 0,
  })

  if (nextInLevel.totalDocs > 0) return nextInLevel.docs[0]

  // 4. Try first lesson of next level
  const nextLevel = await payload.find({
    collection: 'lessons',
    where: {
      levelOrder: { greater_than: currentLevelOrder },
    },
    sort: ['levelOrder', 'unitOrder', 'taskOrder', 'lessonOrder'],
    limit: 1,
    depth: 0,
  })

  if (nextLevel.totalDocs > 0) return nextLevel.docs[0]

  return null // Course fully completed
}

/**
 * Find the previous lesson in the hierarchy.
 */
export const findPreviousLessonByOrder = async (
  payload: Payload,
  currentLevelOrder: number,
  currentUnitOrder: number,
  currentTaskOrder: number,
  currentLessonOrder: number,
) => {
  // 1. Try previous lesson in the same task
  const prevInTask = await payload.find({
    collection: 'lessons',
    where: {
      levelOrder: { equals: currentLevelOrder },
      unitOrder: { equals: currentUnitOrder },
      taskOrder: { equals: currentTaskOrder },
      lessonOrder: { less_than: currentLessonOrder },
    },
    sort: '-lessonOrder',
    limit: 1,
    depth: 0,
  })

  if (prevInTask.totalDocs > 0) return prevInTask.docs[0]

  // 2. Try last lesson of previous task in the same unit
  const prevInUnit = await payload.find({
    collection: 'lessons',
    where: {
      levelOrder: { equals: currentLevelOrder },
      unitOrder: { equals: currentUnitOrder },
      taskOrder: { less_than: currentTaskOrder },
    },
    sort: ['-taskOrder', '-lessonOrder'],
    limit: 1,
    depth: 0,
  })

  if (prevInUnit.totalDocs > 0) return prevInUnit.docs[0]

  // 3. Try last lesson of previous unit in the same level
  const prevInLevel = await payload.find({
    collection: 'lessons',
    where: {
      levelOrder: { equals: currentLevelOrder },
      unitOrder: { less_than: currentUnitOrder },
    },
    sort: ['-unitOrder', '-taskOrder', '-lessonOrder'],
    limit: 1,
    depth: 0,
  })

  if (prevInLevel.totalDocs > 0) return prevInLevel.docs[0]

  // 4. Try last lesson of previous level
  const prevLevel = await payload.find({
    collection: 'lessons',
    where: {
      levelOrder: { less_than: currentLevelOrder },
    },
    sort: ['-levelOrder', '-unitOrder', '-taskOrder', '-lessonOrder'],
    limit: 1,
    depth: 0,
  })

  if (prevLevel.totalDocs > 0) return prevLevel.docs[0]

  return null // First lesson
}
