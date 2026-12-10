import ExcelJS from 'exceljs'
import { parseExcelToQuestionnaires } from '../utils/parseExcelToQuestionnaires'

/**
 * POST /api/lessons/bulk-upload
 *
 * Accepts a multipart/form-data request with an Excel file (.xlsx).
 * Parses the file and creates/replaces documents in the separate
 * levels, units, tasks, and lessons collections.
 *
 * Requires admin/instructor/operator role.
 */
export const BulkUploadHandler = async (req: any) => {
  try {
    // Check authentication and authorization
    if (!req.user) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const privilegedRoles = ['admin', 'instructor', 'operator']
    if (!privilegedRoles.includes(req.user.role)) {
      return Response.json(
        { success: false, error: 'Forbidden: insufficient permissions' },
        { status: 403 },
      )
    }

    // Parse the multipart form data
    const formData = await req.formData()
    const file = formData.get('file')

    if (!file || !(file instanceof File)) {
      return Response.json(
        { success: false, error: 'No file uploaded. Please provide an Excel file (.xlsx).' },
        { status: 400 },
      )
    }

    // Validate file type
    const validMimeTypes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
    ]
    if (!validMimeTypes.includes(file.type) && !file.name.endsWith('.xlsx')) {
      return Response.json(
        { success: false, error: 'Invalid file type. Please upload an .xlsx file.' },
        { status: 400 },
      )
    }

    // Read file into buffer
    const arrayBuffer = await file.arrayBuffer()

    // Parse Excel file
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(arrayBuffer)

    // Parse and validate the Excel data
    const result = await parseExcelToQuestionnaires(workbook, req.payload)

    if (result.errors.length > 0) {
      return Response.json(
        {
          success: false,
          errors: result.errors,
        },
        { status: 400 },
      )
    }

    if (!result.data) {
      return Response.json(
        { success: false, error: 'No data could be parsed from the file.' },
        { status: 400 },
      )
    }

    // Delete existing data in reverse-dependency order
    await deleteAllDocuments(req.payload, 'lessons')
    await deleteAllDocuments(req.payload, 'tasks')
    await deleteAllDocuments(req.payload, 'units')
    await deleteAllDocuments(req.payload, 'levels')

    // Create entities top-down, mapping internal keys to real IDs
    const levelIdMap = new Map<string, string>() // levelTitle -> created doc ID
    const unitIdMap = new Map<string, string>() // "levelTitle::unitTitle" -> created doc ID
    const taskIdMap = new Map<string, string>() // "levelTitle::unitTitle::taskTitle" -> created doc ID

    // 1. Create levels
    for (const level of result.data.levels) {
      const doc = await req.payload.create({
        collection: 'levels',
        data: {
          title: level.title,
          levelOrder: level.levelOrder,
        },
        user: req.user,
      })
      levelIdMap.set(level.title, doc.id)
    }

    // 2. Create units
    for (const unit of result.data.units) {
      const levelTitle = unit._levelKey
      const levelId = levelIdMap.get(levelTitle)

      const doc = await req.payload.create({
        collection: 'units',
        data: {
          title: unit.title,
          unitDescription: unit.unitDescription,
          unitIcon: unit.unitIcon,
          achievementTitle: unit.achievementTitle,
          level: levelId,
          levelOrder: unit.levelOrder,
          unitOrder: unit.unitOrder,
        },
        user: req.user,
      })

      const unitKey = `${levelTitle}::${unit.title}`
      unitIdMap.set(unitKey, doc.id)
    }

    // 3. Create tasks
    // Track giftBox task keys — the giftBoxLessonHook afterChange hook on Tasks
    // auto-creates a lesson for giftBox tasks, so we must NOT create one manually.
    const giftBoxTaskKeys = new Set<string>()

    for (const task of result.data.tasks) {
      const unitKey = task._unitKey
      const unitId = unitIdMap.get(unitKey)

      const doc = await req.payload.create({
        collection: 'tasks',
        data: {
          title: task.title,
          isGiftBox: task.isGiftBox,
          unit: unitId,
          levelOrder: task.levelOrder,
          unitOrder: task.unitOrder,
          taskOrder: task.taskOrder,
        },
        user: req.user,
      })

      const taskKey = `${unitKey}::${task.title}`
      taskIdMap.set(taskKey, doc.id)

      if (task.isGiftBox) {
        giftBoxTaskKeys.add(taskKey)
      }
    }

    // 4. Create lessons (with embedded questions)
    // Skip lessons for giftBox tasks — the giftBoxLessonHook already creates them.
    for (const lesson of result.data.lessons) {
      const taskKey = lesson._taskKey
      if (giftBoxTaskKeys.has(taskKey)) continue

      const taskId = taskIdMap.get(taskKey)

      await req.payload.create({
        collection: 'lessons',
        data: {
          title: lesson.title,
          isExam: lesson.isExam,
          task: taskId,
          levelOrder: lesson.levelOrder,
          unitOrder: lesson.unitOrder,
          taskOrder: lesson.taskOrder,
          lessonOrder: lesson.lessonOrder,
          questions: lesson.questions,
        },
        user: req.user,
      })
    }

    return Response.json({
      success: true,
      message: 'Questionnaires data uploaded successfully.',
      summary: result.summary,
    })
  } catch (error: any) {
    console.error('Bulk upload error:', error)
    return Response.json(
      {
        success: false,
        error: `Failed to process the upload: ${error.message || 'Unknown error'}`,
      },
      { status: 500 },
    )
  }
}

/**
 * Delete all documents in a collection in batches.
 */
async function deleteAllDocuments(payload: any, collection: string): Promise<void> {
  const batchSize = 100
  let hasMore = true

  while (hasMore) {
    const result = await payload.find({
      collection,
      limit: batchSize,
      depth: 0,
      select: { id: true },
    })

    if (result.docs.length === 0) {
      hasMore = false
      break
    }

    for (const doc of result.docs) {
      await payload.delete({
        collection,
        id: doc.id,
      })
    }

    hasMore = result.docs.length === batchSize
  }
}
