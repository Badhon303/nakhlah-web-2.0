import { getLearnerProfile, canAccessLesson } from '../utils/helpers'
import { fetchQuestionsWithAnswers } from '../utils/fetchQuestionsWithAnswers'

/**
 * GET /api/lessons/lesson-by-order?levelOrder=X&unitOrder=X&taskOrder=X&lessonOrder=X
 *
 * Fetch a lesson by its order fields and return questions with answers.
 */
export const LessonByOrderHandler = async (req: any) => {
  try {
    const { levelOrder, unitOrder, taskOrder, lessonOrder } = req.query
    if (!levelOrder || !unitOrder || !taskOrder || !lessonOrder) {
      return Response.json({ error: 'Missing query parameters' }, { status: 400 })
    }

    // Find lesson by order
    const lessonsResult = await req.payload.find({
      collection: 'lessons',
      where: {
        levelOrder: { equals: Number(levelOrder) },
        unitOrder: { equals: Number(unitOrder) },
        taskOrder: { equals: Number(taskOrder) },
        lessonOrder: { equals: Number(lessonOrder) },
      },
      limit: 1,
      depth: 0,
    })

    if (lessonsResult.totalDocs === 0) {
      return Response.json({ error: 'Lesson not found' }, { status: 404 })
    }

    const lesson = lessonsResult.docs[0]

    // Fetch learner profile
    if (!req.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const learner = (await getLearnerProfile(req.payload, req.user.id)) as any
    if (!learner) {
      return Response.json({ error: 'User profile not found' }, { status: 404 })
    }

    // Access check
    const allowed = canAccessLesson(
      {
        levelOrder: Number(levelOrder),
        unitOrder: Number(unitOrder),
        taskOrder: Number(taskOrder),
        lessonOrder: Number(lessonOrder),
      },
      (learner.currentProgress as any) || {
        levelOrder: 0,
        unitOrder: 0,
        taskOrder: 0,
        lessonOrder: 0,
      },
    )

    if (!allowed) {
      return Response.json({ error: 'Not allowed to access this lesson yet' }, { status: 403 })
    }

    // Fetch questions
    const questions = await fetchQuestionsWithAnswers(req.payload, lesson.id)

    return Response.json(questions)
  } catch (error) {
    console.error('Error fetching lesson:', error)
    return Response.json({ error: 'Failed to fetch lesson' }, { status: 500 })
  }
}
