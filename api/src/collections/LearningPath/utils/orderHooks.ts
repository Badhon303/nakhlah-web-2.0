import type {
  CollectionBeforeChangeHook,
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
} from 'payload'
import { invalidateCache, CacheKeys } from '@/utils/cache/cache'

const formatOrder = (num: number) => String(num).padStart(2, '0')

/**
 * Invalidates the cached journey structure. Wired as an afterChange/
 * afterDelete hook on levels, units, tasks, and lessons, since a change to
 * any of them affects the structure returned by /journey-structure.
 */
export const invalidateStructureCache: CollectionAfterChangeHook &
  CollectionAfterDeleteHook = async () => {
  await invalidateCache(CacheKeys.learningStructure())
}

/**
 * Level Order Hook
 */
export const levelBeforeChange: CollectionBeforeChangeHook = async ({
  data,
  req,
  operation,
  originalDoc,
}) => {
  const currentLevelOrder = data.levelOrder || originalDoc?.levelOrder

  if (operation === 'create' && !currentLevelOrder) {
    const total = await req.payload.count({
      collection: 'levels',
    })
    data.levelOrder = total.totalDocs + 1
  }

  // Sequence string for Level: "Level 01"
  const finalOrder = data.levelOrder || currentLevelOrder
  data.orderSequence = `Level ${formatOrder(finalOrder)}`

  return data
}

/**
 * Level After Change (Cascade to Units)
 */
export const levelAfterChange: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  if (doc.levelOrder !== previousDoc?.levelOrder) {
    const units = await req.payload.find({
      collection: 'units',
      where: { level: { equals: doc.id } },
      limit: 1000,
      depth: 0,
    })
    for (const unit of units.docs) {
      await req.payload.update({
        collection: 'units',
        id: unit.id,
        data: {
          levelOrder: doc.levelOrder,
        },
      })
    }
  }
}

/**
 * Unit Order Hook
 */
export const unitBeforeChange: CollectionBeforeChangeHook = async ({
  data,
  req,
  operation,
  originalDoc,
}) => {
  const levelId = data.level || originalDoc?.level

  if (levelId) {
    // 1. Fetch parent Level to sync levelOrder
    const parentLevel = await req.payload.findByID({
      collection: 'levels',
      id: typeof levelId === 'string' ? levelId : levelId.id,
      depth: 0,
    })

    if (parentLevel) {
      data.levelOrder = parentLevel.levelOrder
    }
  }

  // 2. Auto-populate unitOrder if not provided
  if (operation === 'create' && !data.unitOrder) {
    const total = await req.payload.count({
      collection: 'units',
      where: {
        level: { equals: levelId },
      },
    })
    data.unitOrder = total.totalDocs + 1
  }

  // 3. Generate Sequence String: "Level 01 --> Unit 01"
  const lOrder = data.levelOrder ?? originalDoc?.levelOrder ?? 0
  const uOrder = data.unitOrder ?? originalDoc?.unitOrder ?? 0
  data.orderSequence = `Level ${formatOrder(lOrder)} --> Unit ${formatOrder(uOrder)}`

  return data
}

/**
 * Unit After Change (Cascade to Tasks)
 */
export const unitAfterChange: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  if (doc.levelOrder !== previousDoc?.levelOrder || doc.unitOrder !== previousDoc?.unitOrder) {
    const tasks = await req.payload.find({
      collection: 'tasks',
      where: { unit: { equals: doc.id } },
      limit: 1000,
      depth: 0,
    })
    for (const task of tasks.docs) {
      await req.payload.update({
        collection: 'tasks',
        id: task.id,
        data: {
          levelOrder: doc.levelOrder,
          unitOrder: doc.unitOrder,
        },
      })
    }
  }
}

/**
 * Task Order Hook
 */
export const taskBeforeChange: CollectionBeforeChangeHook = async ({
  data,
  req,
  operation,
  originalDoc,
}) => {
  const unitId = data.unit || originalDoc?.unit

  if (unitId) {
    // 1. Fetch parent Unit to sync orders
    const parentUnit = await req.payload.findByID({
      collection: 'units',
      id: typeof unitId === 'string' ? unitId : unitId.id,
      depth: 0,
    })

    if (parentUnit) {
      data.levelOrder = parentUnit.levelOrder
      data.unitOrder = parentUnit.unitOrder
    }
  }

  // 2. Auto-populate taskOrder if not provided
  if (operation === 'create' && !data.taskOrder) {
    const total = await req.payload.count({
      collection: 'tasks',
      where: {
        unit: { equals: unitId },
      },
    })
    data.taskOrder = total.totalDocs + 1
  }

  // 3. Generate Sequence String: "Level 01 --> Unit 01 --> Task 01"
  const lOrder = data.levelOrder ?? originalDoc?.levelOrder ?? 0
  const uOrder = data.unitOrder ?? originalDoc?.unitOrder ?? 0
  const tOrder = data.taskOrder ?? originalDoc?.taskOrder ?? 0
  data.orderSequence = `Level ${formatOrder(lOrder)} --> Unit ${formatOrder(uOrder)} --> Task ${formatOrder(tOrder)}`

  return data
}

/**
 * Task After Change (Cascade to Lessons)
 */
export const taskAfterChange: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  if (
    doc.levelOrder !== previousDoc?.levelOrder ||
    doc.unitOrder !== previousDoc?.unitOrder ||
    doc.taskOrder !== previousDoc?.taskOrder
  ) {
    const lessons = await req.payload.find({
      collection: 'lessons',
      where: { task: { equals: doc.id } },
      limit: 1000,
      depth: 0,
    })
    for (const lesson of lessons.docs) {
      await req.payload.update({
        collection: 'lessons',
        id: lesson.id,
        data: {
          levelOrder: doc.levelOrder,
          unitOrder: doc.unitOrder,
          taskOrder: doc.taskOrder,
        },
      })
    }
  }
}

/**
 * Lesson Order Hook
 */
export const lessonBeforeChange: CollectionBeforeChangeHook = async ({
  data,
  req,
  operation,
  originalDoc,
}) => {
  const taskId = data.task || originalDoc?.task

  if (taskId) {
    // 1. Fetch parent task to sync orders
    const parentTask = await req.payload.findByID({
      collection: 'tasks',
      id: typeof taskId === 'string' ? taskId : taskId.id,
      depth: 0,
    })

    if (parentTask) {
      data.levelOrder = parentTask.levelOrder
      data.unitOrder = parentTask.unitOrder
      data.taskOrder = parentTask.taskOrder
    }
  }

  // 2. Auto-populate lessonOrder if not provided
  if (operation === 'create' && !data.lessonOrder) {
    const total = await req.payload.count({
      collection: 'lessons',
      where: {
        task: { equals: taskId },
      },
    })
    data.lessonOrder = total.totalDocs + 1
  }

  // 3. Generate Sequence String
  const lOrder = data.levelOrder ?? originalDoc?.levelOrder ?? 0
  const uOrder = data.unitOrder ?? originalDoc?.unitOrder ?? 0
  const tOrder = data.taskOrder ?? originalDoc?.taskOrder ?? 0
  const loOrder = data.lessonOrder ?? originalDoc?.lessonOrder ?? 0

  data.orderSequence = `Level ${formatOrder(lOrder)} --> Unit ${formatOrder(uOrder)} --> Task ${formatOrder(tOrder)} --> Lesson ${formatOrder(loOrder)}`

  return data
}
