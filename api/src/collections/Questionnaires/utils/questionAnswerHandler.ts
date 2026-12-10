import { sql } from 'drizzle-orm'
import { fetchMedia } from './fetchMedia'

// Handler for multiple-choice, true/false, and fill-in-the-blank
export const mcqOrFillBlankHandler = async (req: any, questionId: string) => {
  const data = await req.payload.db.drizzle.execute(
    sql`SELECT id, is_correct, media_type, media_id, title
          FROM answer_mcq_or_fill_blank
          WHERE _parent_id = ${questionId}`,
  )
  // 💡 New step: Replace media_id with the full media object for answers
  const answersWithMedia = await Promise.all(
    data.rows.map(async (answer: any) => {
      if (answer.media_id) {
        answer.media = await fetchMedia(req, answer.media_id)
        delete answer.media_id // Remove the ID now that we have the object
      }
      return answer
    }),
  )
  return answersWithMedia
}

// Handler for pair matching
export const pairMatchingHandler = async (req: any, questionId: string) => {
  const data = await req.payload.db.drizzle.execute(
    sql`SELECT *
          FROM answer_pair_matching
          WHERE _parent_id = ${questionId}`,
  )
  // 💡 New step: Replace media IDs with the full media objects
  const answersWithMedia = await Promise.all(
    data.rows.map(async (answer: any) => {
      // Handle Left Media
      if (answer.left_media_id) {
        answer.left_media = await fetchMedia(req, answer.left_media_id)
        delete answer.left_media_id // Remove the ID
      }
      // Handle Right Media
      if (answer.right_media_id) {
        answer.right_media = await fetchMedia(req, answer.right_media_id)
        delete answer.right_media_id // Remove the ID
      }
      return answer
    }),
  )
  return answersWithMedia
}

// Handler for word or sentence making
export const wordOrSentenceMakingHandler = async (req: any, questionId: string) => {
  const data = await req.payload.db.drizzle.execute(
    sql`SELECT *
          FROM answer_word_or_sentence_making
          WHERE _parent_id = ${questionId}`,
  )
  return data.rows
}

export const questionHandler = async (req: any, lessonId: string) => {
  const data = await req.payload.db.drizzle.execute(
    sql`SELECT id, question_type, question_title, learn_answer, true_false_answer
          FROM q_questions
          WHERE _parent_id = ${lessonId}`,
  )
  return data?.rows
}

export const getAllQuestions = async (req: any, lessonsArray: any) => {
  // 1. Use map to create an array of Promises
  // Each promise resolves with the questions for one lesson.
  const questionPromises = lessonsArray.map((lesson: any) => {
    // Call the handler, using the lesson's id as the Id argument
    return questionHandler(req, lesson.id)
  })

  // 2. Use Promise.all() to wait for all promises to resolve
  // 'allQuestions' will be an array where each element is the result
  // (the questions) returned by each questionHandler call.
  const allQuestions = await Promise.all(questionPromises)

  // 'allQuestions' now looks like: [ [q1, q2], [q3, q4, q5] ]
  // If you need a single, flattened array of all questions:
  const flattenedQuestions = allQuestions.flat()

  // You can return the result you need (either the array of arrays or the flattened array)
  return flattenedQuestions
}
