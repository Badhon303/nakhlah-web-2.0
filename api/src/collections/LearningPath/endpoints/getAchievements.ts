import { getLearnerProfile } from '../utils/helpers'

/**
 * GET /api/lessons/get-achievements
 *
 * Returns all units with achievement status based on learner progress.
 */
export const GetAchievements = async (req: any) => {
  try {
    if (!req.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Fetch all units with their icons populated
    const unitsResult = await req.payload.find({
      collection: 'units',
      sort: ['levelOrder', 'unitOrder'],
      limit: 500,
      depth: 1, // Populate unitIcon
    })

    // Fetch learner profile
    const learner = (await getLearnerProfile(req.payload, req.user.id)) as any
    if (!learner) {
      return Response.json({ error: 'User profile not found' }, { status: 404 })
    }

    const progress = (learner.currentProgress as any) || {
      levelOrder: 0,
      unitOrder: 0,
      taskOrder: 0,
      lessonOrder: 0,
    }
    const learnerLevelOrder = progress.levelOrder
    const learnerUnitOrder = progress.unitOrder

    // Add achievement status
    const unitsWithStatus = unitsResult.docs.map((unit: any) => {
      const isAchieved =
        unit.levelOrder < learnerLevelOrder ||
        (unit.levelOrder === learnerLevelOrder && unit.unitOrder < learnerUnitOrder)

      return {
        id: unit.id,
        title: unit.title,
        unitDescription: unit.unitDescription,
        unitIcon: unit.unitIcon,
        achievementTitle: unit.achievementTitle,
        levelOrder: unit.levelOrder,
        unitOrder: unit.unitOrder,
        achieved: isAchieved,
      }
    })

    return Response.json(unitsWithStatus)
  } catch (error) {
    console.error('Error fetching achievements:', error)
    return Response.json({ error: 'Failed to fetch achievements' }, { status: 500 })
  }
}
