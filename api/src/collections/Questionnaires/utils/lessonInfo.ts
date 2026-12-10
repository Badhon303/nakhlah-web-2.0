import { sql } from 'drizzle-orm'

export const lessonInfo = async (req: any, lessonId: string) => {
  const data = await req.payload.db.drizzle.execute(
    sql`SELECT id, level_order, unit_order, task_order, lesson_order, is_exam 
    FROM q_lessons 
    WHERE id = ${lessonId} 
    LIMIT 1`,
  )
  return data?.rows[0]
}

export const lessonInfoByOrder = async (
  req: any,
  levelOrder: string,
  unitOrder: string,
  taskOrder: string,
  lessonOrder: string,
) => {
  const data = await req.payload.db.drizzle.execute(
    sql`SELECT id
    FROM q_lessons 
    WHERE level_order = ${levelOrder} AND unit_order = ${unitOrder} AND task_order = ${taskOrder} AND lesson_order = ${lessonOrder}
    LIMIT 1`,
  )
  return data?.rows[0]
}
