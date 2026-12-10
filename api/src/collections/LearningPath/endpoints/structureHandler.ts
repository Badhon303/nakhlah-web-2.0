import { getLearnerProfile } from '../utils/helpers'
import { getOrSetCache, CacheKeys } from '@/utils/cache/cache'

/**
 * Fetches the raw levels/units/tasks/lesson-counts data needed to build the
 * journey structure. This is identical for every learner, so it's cached
 * separately from the per-learner progress calculation below.
 * Invalidated via afterChange/afterDelete hooks on levels/units/tasks/lessons.
 */
const getStructureData = (payload: any) =>
  getOrSetCache(CacheKeys.learningStructure(), 3600, async () => {
    // Fetch all levels (usually very few, 3-5)
    const levelsResult = await payload.find({
      collection: 'levels',
      sort: 'levelOrder',
      limit: 100,
      depth: 0,
    })

    // Fetch all units with their icons
    const unitsResult = await payload.find({
      collection: 'units',
      sort: ['levelOrder', 'unitOrder'],
      limit: 500,
      depth: 1, // Populate unitIcon
    })

    // Fetch all tasks (no lessons/questions needed for structure)
    const tasksResult = await payload.find({
      collection: 'tasks',
      sort: ['levelOrder', 'unitOrder', 'taskOrder'],
      limit: 2000,
      depth: 0,
    })

    // Count lessons per task for the lessonCount field
    // Using a map to aggregate
    const lessonCounts: Record<string, number> = {}
    const lessonsResult = await payload.find({
      collection: 'lessons',
      sort: ['levelOrder', 'unitOrder', 'taskOrder', 'lessonOrder'],
      limit: 10000,
      depth: 0,
      select: {
        task: true,
        levelOrder: true,
        unitOrder: true,
        taskOrder: true,
      },
    })
    for (const lesson of lessonsResult.docs) {
      const taskId = typeof lesson.task === 'string' ? lesson.task : lesson.task?.id
      lessonCounts[taskId] = (lessonCounts[taskId] || 0) + 1
    }

    return {
      levels: levelsResult.docs,
      units: unitsResult.docs,
      tasks: tasksResult.docs,
      lessonCounts,
    }
  })

/**
 * GET /api/lessons/journey-structure
 *
 * Returns the lightweight journey structure (levels → units → tasks)
 * using indexed collection queries instead of loading the entire global.
 */
export const StructureHandler = async (req: any) => {
  try {
    if (!req.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Fetch learner profile
    const learner = (await getLearnerProfile(req.payload, req.user.id)) as any
    if (!learner) {
      return Response.json({ error: 'User profile not found' }, { status: 404 })
    }
    const progress = (learner.currentProgress as any) || {
      levelOrder: 0,
      unitOrder: 0,
      taskOrder: 0,
    }

    const {
      levels: levelDocs,
      units: unitDocs,
      tasks: taskDocs,
      lessonCounts,
    } = await getStructureData(req.payload)

    // Build structure
    const levels = levelDocs.map((level: any) => {
      const levelInProgress = level.levelOrder <= progress.levelOrder

      const units = unitDocs
        .filter((u: any) => {
          const levelId = typeof u.level === 'string' ? u.level : u.level?.id
          return levelId === level.id
        })
        .map((unit: any) => {
          const unitInProgress =
            level.levelOrder < progress.levelOrder ||
            (level.levelOrder === progress.levelOrder && unit.unitOrder <= progress.unitOrder)

          const tasks = taskDocs
            .filter((t: any) => {
              const unitId = typeof t.unit === 'string' ? t.unit : t.unit?.id
              return unitId === unit.id
            })
            .map((task: any) => {
              const taskInProgress =
                levelInProgress &&
                (unit.unitOrder < progress.unitOrder ||
                  (unit.unitOrder === progress.unitOrder && task.taskOrder <= progress.taskOrder))

              return {
                id: task.id,
                title: task.title,
                taskOrder: task.taskOrder,
                lessonCount: lessonCounts[task.id] || 0,
                giftBox: task.isGiftBox,
                inProgressOrCompleted: taskInProgress,
              }
            })

          return {
            id: unit.id,
            title: unit.title,
            unitOrder: unit.unitOrder,
            inProgressOrCompleted: unitInProgress,
            tasks,
          }
        })

      return {
        id: level.id,
        title: level.title,
        levelOrder: level.levelOrder,
        inProgressOrCompleted: levelInProgress,
        units,
      }
    })

    return Response.json({ levels })
  } catch (error) {
    console.error('Error fetching structure:', error)
    return Response.json({ error: 'Failed to fetch structure' }, { status: 500 })
  }
}
