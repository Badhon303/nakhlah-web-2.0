import { getLearnerProfile, canAccessLesson } from '../utils/helpers'
import { fetchQuestionsWithAnswers } from '../utils/fetchQuestionsWithAnswers'

/**
 * GET /api/lessons/lessons/:lessonId
 *
 * Fetch a single lesson's questions with all answers and media.
 * Uses collection-based queries (no N+1 problem).
 */
export const LessonsByIdHandler = async (req: any) => {
  try {
    const lessonId = req.routeParams!.lessonId
    if (!lessonId) {
      return Response.json({ error: 'Lesson Id is required' }, { status: 400 })
    }

    // Fetch the lesson
    const lesson = await req.payload.findByID({
      collection: 'lessons',
      id: lessonId,
      depth: 0,
    })

    if (!lesson) {
      return Response.json({ error: 'Lesson not found' }, { status: 404 })
    }

    // Fetch learner profile
    if (!req.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const learner = (await getLearnerProfile(req.payload, req.user.id)) as any
    if (!learner) {
      return Response.json({ error: 'User profile not found' }, { status: 404 })
    }

    // Check access
    const allowed = canAccessLesson(
      {
        levelOrder: lesson.levelOrder,
        unitOrder: lesson.unitOrder,
        taskOrder: lesson.taskOrder,
        lessonOrder: lesson.lessonOrder,
      },
      (learner.currentProgress as any) || {
        levelOrder: 0,
        unitOrder: 0,
        taskOrder: 0,
        lessonOrder: 0,
      },
    )

    if (!allowed) {
      return Response.json({ error: 'Not allowed to see the questions yet' }, { status: 403 })
    }

    // Fetch questions with answers (single efficient query)
    const questions = await fetchQuestionsWithAnswers(req.payload, lessonId)

    return Response.json(questions)
  } catch (error) {
    console.error('Error fetching lesson:', error)
    return Response.json({ error: 'Failed to fetch lesson' }, { status: 500 })
  }
}
