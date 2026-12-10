export const setOrderFields = (data: any) => {
  if (!data.levels) return data

  data.levels.forEach((level: any, levelIdx: number) => {
    level.levelOrder = levelIdx + 1

    if (level.units) {
      level.units.forEach((unit: any, unitIdx: number) => {
        unit.levelOrder = levelIdx + 1
        unit.unitOrder = unitIdx + 1

        if (unit.tasks) {
          unit.tasks.forEach((task: any, taskIdx: number) => {
            task.levelOrder = levelIdx + 1
            task.unitOrder = unitIdx + 1
            task.taskOrder = taskIdx + 1

            if (task.lessons) {
              task.lessons.forEach((lesson: any, lessonIdx: number) => {
                lesson.levelOrder = levelIdx + 1
                lesson.unitOrder = unitIdx + 1
                lesson.taskOrder = taskIdx + 1
                lesson.lessonOrder = lessonIdx + 1
              })
            }
          })
        }
      })
    }
  })

  return data
}
