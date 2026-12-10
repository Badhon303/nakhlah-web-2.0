export const normalizeDbRow = (row: any) => ({
  id: row.id,
  title: row.title,
  levelOrder: Number(row.level_order),
  unitOrder: Number(row.unit_order),
  taskOrder: Number(row.task_order),
  lessonOrder: Number(row.lesson_order),
  isExam:
    row.is_exam === true || row.is_exam === '1' || row.is_exam === 1 || row.is_exam === 'true',
})
