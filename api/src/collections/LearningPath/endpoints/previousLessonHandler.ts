import { findPreviousLessonByOrder } from '../utils/helpers'

/**
 * GET /api/lessons/previous-lesson?levelOrder=X&unitOrder=X&taskOrder=X&lessonOrder=X
 *
 * Find the previous lesson in the hierarchy.
 */
export const PreviousLessonHandler = async (req: any) => {
  try {
    const { levelOrder, unitOrder, taskOrder, lessonOrder } = req.query

    if (!levelOrder || !unitOrder || !taskOrder || !lessonOrder) {
      return Response.json({ error: 'Missing required parameters' }, { status: 400 })
    }

    const currentLevelOrder = Number(levelOrder)
    const currentUnitOrder = Number(unitOrder)
    const currentTaskOrder = Number(taskOrder)
    const currentLessonOrder = Number(lessonOrder)

    const previousLesson = await findPreviousLessonByOrder(
      req.payload,
      currentLevelOrder,
      currentUnitOrder,
      currentTaskOrder,
      currentLessonOrder,
    )

    if (!previousLesson) {
      return Response.json(
        {
          error: 'No previous lesson found',
          message: 'This is the first lesson!',
          isFirst: true,
        },
        { status: 404 },
      )
    }

    return Response.json({
      progression: {
        from: {
          levelOrder: currentLevelOrder,
          unitOrder: currentUnitOrder,
          taskOrder: currentTaskOrder,
          lessonOrder: currentLessonOrder,
        },
        to: {
          levelOrder: previousLesson.levelOrder,
          unitOrder: previousLesson.unitOrder,
          taskOrder: previousLesson.taskOrder,
          lessonOrder: previousLesson.lessonOrder,
        },
        changedLevel: previousLesson.levelOrder !== currentLevelOrder,
        changedUnit: previousLesson.unitOrder !== currentUnitOrder,
        changedTask: previousLesson.taskOrder !== currentTaskOrder,
      },
    })
  } catch (error) {
    console.error('Error fetching previous lesson:', error)
    return Response.json({ error: 'Failed to fetch previous lesson' }, { status: 500 })
  }
}
