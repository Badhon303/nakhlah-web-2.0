import { getLearnerProfile, canAccessLesson } from '../utils/helpers'
import { fetchQuestionsWithAnswers } from '../utils/fetchQuestionsWithAnswers'
import { shuffleArray } from '../../Questionnaires/utils/shuffleArray'

/**
 * GET /api/lessons/tasks/:taskId/exam-questions
 *
 * Returns exam questions from all accessible lessons within a task.
 * Shuffles and caps at 10 questions. Excludes 'learn' type questions.
 * Questions are now embedded in the lesson document.
 */
export const ExamQuestionHandler = async (req: any) => {
  try {
    const taskId = req.routeParams!.taskId
    if (!taskId) {
      return Response.json({ error: 'Task Id is required' }, { status: 400 })
    }

    if (!req.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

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

    // Fetch all lessons for this task
    const lessonsResult = await req.payload.find({
      collection: 'lessons',
      where: { task: { equals: taskId } },
      sort: 'lessonOrder',
      limit: 100,
      depth: 2, // Populate media in embedded questions
    })

    if (lessonsResult.totalDocs === 0) {
      return Response.json({ error: 'No lessons found for this task' }, { status: 404 })
    }

    // Filter to accessible lessons only
    const accessibleLessons = lessonsResult.docs.filter((lesson: any) =>
      canAccessLesson(
        {
          levelOrder: lesson.levelOrder,
          unitOrder: lesson.unitOrder,
          taskOrder: lesson.taskOrder,
          lessonOrder: lesson.lessonOrder,
        },
        progress,
      ),
    )

    // Extract questions from all accessible lessons (embedded array)
    const allQuestions: any[] = []
    for (const lesson of accessibleLessons) {
      const questions = await fetchQuestionsWithAnswers(req.payload, lesson.id)
      allQuestions.push(...questions)
    }

    if (allQuestions.length === 0) {
      return Response.json({ error: 'No accessible questions available yet' }, { status: 403 })
    }

    // Filter out 'learn' type questions
    const validExamQuestions = allQuestions.filter((q) => q.questionType !== 'learn')

    // Shuffle and cap at 10
    const MAX_QUESTIONS = 10
    const finalQuestions =
      validExamQuestions.length > MAX_QUESTIONS
        ? shuffleArray(validExamQuestions).slice(0, MAX_QUESTIONS)
        : validExamQuestions

    return Response.json({ docs: finalQuestions })
  } catch (error) {
    console.error('Error fetching exam questions:', error)
    return Response.json({ error: 'Failed to fetch questions' }, { status: 500 })
  }
}
