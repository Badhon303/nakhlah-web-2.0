export const NextLessonHandler = async (req: any) => {
  try {
    const { levelOrder, unitOrder, taskOrder, lessonOrder } = req.query

    // Validate required parameters
    if (!levelOrder || !unitOrder || !taskOrder || !lessonOrder) {
      return Response.json(
        {
          error: 'Missing required parameters: levelOrder, unitOrder, taskOrder, lessonOrder',
        },
        { status: 400 },
      )
    }

    const data = await req.payload.findGlobal({
      slug: 'questionnaires',
      depth: 0, // Don't populate relationships
      select: {
        levels: {
          units: {
            tasks: {
              lessons: {
                questions: false,
              },
            },
          },
        },
      },
    })

    const currentLevelOrder = Number(levelOrder)
    const currentUnitOrder = Number(unitOrder)
    const currentTaskOrder = Number(taskOrder)
    const currentLessonOrder = Number(lessonOrder)

    let nextLesson = null

    // Helper function to find next lesson in hierarchy
    const findNextLesson = () => {
      // Sort levels by levelOrder
      const sortedLevels = [...(data.levels || [])].sort(
        (a, b) => Number(a.levelOrder) - Number(b.levelOrder),
      )

      for (const level of sortedLevels) {
        // Skip levels before current
        if (Number(level.levelOrder) < currentLevelOrder) continue

        const sortedUnits = [...(level.units || [])].sort(
          (a, b) => Number(a.unitOrder) - Number(b.unitOrder),
        )

        for (const unit of sortedUnits) {
          // Skip units before current in same level
          if (
            Number(level.levelOrder) === currentLevelOrder &&
            Number(unit.unitOrder) < currentUnitOrder
          ) {
            continue
          }

          const sortedTasks = [...(unit.tasks || [])].sort(
            (a, b) => Number(a.taskOrder) - Number(b.taskOrder),
          )

          for (const task of sortedTasks) {
            // Skip tasks before current in same unit
            if (
              Number(level.levelOrder) === currentLevelOrder &&
              Number(unit.unitOrder) === currentUnitOrder &&
              Number(task.taskOrder) < currentTaskOrder
            ) {
              continue
            }

            const sortedLessons = [...(task.lessons || [])].sort(
              (a, b) => Number(a.lessonOrder) - Number(b.lessonOrder),
            )

            for (const lesson of sortedLessons) {
              // Check if this is the next lesson
              if (
                level.levelOrder === currentLevelOrder &&
                unit.unitOrder === currentUnitOrder &&
                task.taskOrder === currentTaskOrder
              ) {
                // Same task - look for next lesson
                if (Number(lesson.lessonOrder) > currentLessonOrder) {
                  return {
                    ...lesson,
                    levelOrder: level.levelOrder,
                    unitOrder: unit.unitOrder,
                    taskOrder: task.taskOrder,
                    levelTitle: level.title,
                    unitTitle: unit.title,
                    taskTitle: task.title,
                  }
                }
              } else if (
                Number(level.levelOrder) > currentLevelOrder ||
                (Number(level.levelOrder) === currentLevelOrder &&
                  Number(unit.unitOrder) > currentUnitOrder) ||
                (Number(level.levelOrder) === currentLevelOrder &&
                  Number(unit.unitOrder) === currentUnitOrder &&
                  Number(task.taskOrder) > currentTaskOrder)
              ) {
                // New task/unit/level - return first lesson
                return {
                  ...lesson,
                  levelOrder: level.levelOrder,
                  unitOrder: unit.unitOrder,
                  taskOrder: task.taskOrder,
                  levelTitle: level.title,
                  unitTitle: unit.title,
                  taskTitle: task.title,
                }
              }
            }
          }
        }
      }

      return null // No next lesson found
    }

    nextLesson = findNextLesson()

    if (!nextLesson) {
      return Response.json(
        {
          error: 'No next lesson found',
          message: 'You have completed all lessons!',
          completed: true,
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
          levelOrder: nextLesson.levelOrder,
          unitOrder: nextLesson.unitOrder,
          taskOrder: nextLesson.taskOrder,
          lessonOrder: nextLesson.lessonOrder,
        },
        changedLevel: nextLesson.levelOrder !== currentLevelOrder,
        changedUnit: nextLesson.unitOrder !== currentUnitOrder,
        changedTask: nextLesson.taskOrder !== currentTaskOrder,
      },
    })
  } catch (error) {
    console.error('Error fetching next lesson:', error)
    return Response.json({ error: 'Failed to fetch next lesson' }, { status: 500 })
  }
}
