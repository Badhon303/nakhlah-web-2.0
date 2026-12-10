import { getLearnerProfile, getLessonStatus } from '../utils/helpers'

/**
 * GET /api/lessons/tasks/:taskId/lessons
 *
 * Returns all lessons for a given task with learner progress status.
 */
export const LessonHandler = async (req: any) => {
  try {
    const taskId = req.routeParams!.taskId

    if (!req.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Fetch lessons for this task
    const lessonsResult = await req.payload.find({
      collection: 'lessons',
      where: {
        task: { equals: taskId },
      },
      sort: 'lessonOrder',
      limit: 100,
      depth: 0,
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

    // Enrich lessons with status
    const enrichedLessons = lessonsResult.docs.map((lesson: any) => ({
      id: lesson.id,
      title: lesson.title,
      levelOrder: lesson.levelOrder,
      unitOrder: lesson.unitOrder,
      taskOrder: lesson.taskOrder,
      lessonOrder: lesson.lessonOrder,
      isExam: lesson.isExam,
      status: getLessonStatus(
        {
          levelOrder: lesson.levelOrder,
          unitOrder: lesson.unitOrder,
          taskOrder: lesson.taskOrder,
          lessonOrder: lesson.lessonOrder,
        },
        progress,
      ),
    }))

    return Response.json({ docs: enrichedLessons })
  } catch (error) {
    console.error('Error fetching lessons:', error)
    return Response.json({ error: 'Failed to fetch lessons' }, { status: 500 })
  }
}
