import ExcelJS from 'exceljs'
import { sql } from 'drizzle-orm'

/**
 * GET /api/lessons/bulk-upload-template
 *
 * Downloads the current questionnaires data from the separate collections
 * (levels, units, tasks, lessons) as an Excel file.
 * If the database is empty, it returns a template with example rows.
 *
 * Requires admin/instructor/operator role.
 */
export const BulkUploadTemplateHandler = async (req: any) => {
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

    // Fetch data from all collections
    const [levelsResult, unitsResult, tasksResult, lessonsResult] = await Promise.all([
      req.payload.find({
        collection: 'levels',
        sort: 'levelOrder',
        limit: 100,
        depth: 0,
      }),
      req.payload.find({
        collection: 'units',
        sort: ['levelOrder', 'unitOrder'],
        limit: 500,
        depth: 1, // Populate unitIcon
      }),
      req.payload.find({
        collection: 'tasks',
        sort: ['levelOrder', 'unitOrder', 'taskOrder'],
        limit: 2000,
        depth: 0,
      }),
      req.payload.find({
        collection: 'lessons',
        sort: ['levelOrder', 'unitOrder', 'taskOrder', 'lessonOrder'],
        limit: 10000,
        depth: 2, // Populate question media relationships
      }),
    ])

    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'Nakhlah Admin'
    workbook.created = new Date()

    const sheet = workbook.addWorksheet('Questions')

    // Define columns — separate image and audio columns for questionMedia
    sheet.columns = [
      { header: 'levelTitle', key: 'levelTitle', width: 20 },
      { header: 'unitTitle', key: 'unitTitle', width: 20 },
      { header: 'unitDescription', key: 'unitDescription', width: 25 },
      { header: 'unitIconMediaFilename', key: 'unitIconMediaFilename', width: 25 },
      { header: 'achievementTitle', key: 'achievementTitle', width: 25 },
      { header: 'taskTitle', key: 'taskTitle', width: 20 },
      { header: 'isGiftBox', key: 'isGiftBox', width: 12 },
      { header: 'lessonTitle', key: 'lessonTitle', width: 20 },
      { header: 'isExam', key: 'isExam', width: 10 },
      { header: 'questionType', key: 'questionType', width: 18 },
      { header: 'questionTitle', key: 'questionTitle', width: 35 },
      { header: 'questionImageFilename', key: 'questionImageFilename', width: 25 },
      { header: 'questionAudioFilename', key: 'questionAudioFilename', width: 25 },
      { header: 'questionImageUrl', key: 'questionImageUrl', width: 30 },
      { header: 'questionAudioUrl', key: 'questionAudioUrl', width: 30 },
      { header: 'answer', key: 'answer', width: 60 },
    ]

    // Style header row
    const headerRow = sheet.getRow(1)
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF2E7D32' },
    }
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' }

    let hasData = false

    if (levelsResult.docs.length > 0) {
      // Build lookup maps: id → document
      const levelById = new Map<string, any>()
      for (const l of levelsResult.docs) {
        levelById.set(l.id, l)
      }

      const unitById = new Map<string, any>()
      for (const u of unitsResult.docs) {
        unitById.set(u.id, u)
      }

      // Collect all media IDs for reverse resolution (ID → filename)
      const mediaIds = collectMediaIds(unitsResult.docs, lessonsResult.docs)
      const mediaMap = await resolveMediaIdsToFilenames(req, mediaIds)

      // Build a map of taskId → lessons for quick lookup
      const lessonsByTaskId = new Map<string, any[]>()
      for (const lesson of lessonsResult.docs) {
        const taskId = typeof lesson.task === 'string' ? lesson.task : lesson.task?.id
        if (taskId) {
          if (!lessonsByTaskId.has(taskId)) {
            lessonsByTaskId.set(taskId, [])
          }
          lessonsByTaskId.get(taskId)!.push(lesson)
        }
      }

      // Iterate over tasks (sorted) so giftBox tasks without lessons are still exported
      for (const task of tasksResult.docs) {
        const unitId = typeof task.unit === 'string' ? task.unit : task.unit?.id
        const unit = unitById.get(unitId)
        if (!unit) continue

        const levelId = typeof unit.level === 'string' ? unit.level : unit.level?.id
        const level = levelById.get(levelId)
        if (!level) continue

        // Resolve unit icon filename
        let unitIconFilename = ''
        if (unit.unitIcon) {
          const iconId = typeof unit.unitIcon === 'string' ? unit.unitIcon : unit.unitIcon?.id
          unitIconFilename = mediaMap.get(iconId) || ''
          if (!unitIconFilename && typeof unit.unitIcon === 'object' && unit.unitIcon?.filename) {
            unitIconFilename = unit.unitIcon.filename
          }
        }

        const lessons = lessonsByTaskId.get(task.id) || []

        // GiftBox task with no lessons at all — output one row with empty lesson/question fields
        if (lessons.length === 0 && task.isGiftBox) {
          hasData = true
          sheet.addRow({
            levelTitle: level.title || '',
            unitTitle: unit.title || '',
            unitDescription: unit.unitDescription || '',
            unitIconMediaFilename: unitIconFilename || '',
            achievementTitle: unit.achievementTitle || '',
            taskTitle: task.title || '',
            isGiftBox: 'TRUE',
            lessonTitle: '',
            isExam: 'FALSE',
            questionType: '',
            questionTitle: '',
            questionImageFilename: '',
            questionAudioFilename: '',
            questionImageUrl: '',
            questionAudioUrl: '',
            answer: '',
          })
          continue
        }

        for (const lesson of lessons) {
          const questions = lesson.questions || []

          // Exam lessons or giftbox task lessons with no questions — output one row with empty question fields
          if (questions.length === 0 && (lesson.isExam || task.isGiftBox)) {
            hasData = true
            sheet.addRow({
              levelTitle: level.title || '',
              unitTitle: unit.title || '',
              unitDescription: unit.unitDescription || '',
              unitIconMediaFilename: unitIconFilename || '',
              achievementTitle: unit.achievementTitle || '',
              taskTitle: task.title || '',
              isGiftBox: task.isGiftBox ? 'TRUE' : 'FALSE',
              lessonTitle: lesson.title || '',
              isExam: lesson.isExam ? 'TRUE' : 'FALSE',
              questionType: '',
              questionTitle: '',
              questionImageFilename: '',
              questionAudioFilename: '',
              questionImageUrl: '',
              questionAudioUrl: '',
              answer: '',
            })
            continue
          }

          for (const question of questions) {
            hasData = true

            // Resolve question media — separate image and audio filenames and URLs
            let questionImageFilename = ''
            let questionAudioFilename = ''
            let questionImageUrl = ''
            let questionAudioUrl = ''

            if (question.questionMedia && question.questionMedia.length > 0) {
              for (const qm of question.questionMedia) {
                const mediaType = qm.mediaType || ''
                let filename = ''

                if (qm.media) {
                  if (typeof qm.media === 'object' && qm.media?.filename) {
                    filename = qm.media.filename
                  } else {
                    const mediaId = typeof qm.media === 'string' ? qm.media : qm.media?.id
                    filename = mediaMap.get(mediaId) || ''
                  }
                }

                if (mediaType === 'image') {
                  if (filename) {
                    questionImageFilename = filename
                  }
                  if (qm.mediaUrl) {
                    questionImageUrl = qm.mediaUrl
                  }
                } else if (mediaType === 'audio') {
                  if (filename) {
                    questionAudioFilename = filename
                  }
                  if (qm.mediaUrl) {
                    questionAudioUrl = qm.mediaUrl
                  }
                } else if (!mediaType && filename) {
                  const ext = filename.split('.').pop()?.toLowerCase() || ''
                  if (['mp3', 'wav', 'ogg', 'aac', 'm4a', 'webm'].includes(ext)) {
                    questionAudioFilename = filename
                  } else {
                    questionImageFilename = filename
                  }
                }
              }
            }

            const answer = buildAnswerJson(question, mediaMap)

            sheet.addRow({
              levelTitle: level.title || '',
              unitTitle: unit.title || '',
              unitDescription: unit.unitDescription || '',
              unitIconMediaFilename: unitIconFilename || '',
              achievementTitle: unit.achievementTitle || '',
              taskTitle: task.title || '',
              isGiftBox: task.isGiftBox ? 'TRUE' : 'FALSE',
              lessonTitle: lesson.title || '',
              isExam: lesson.isExam ? 'TRUE' : 'FALSE',
              questionType: question.questionType || '',
              questionTitle: question.questionTitle || '',
              questionImageFilename,
              questionAudioFilename,
              questionImageUrl,
              questionAudioUrl,
              answer,
            })
          }
        }
      }
    }

    // If no data in DB, add demo rows as examples
    if (!hasData) {
      const demoRows = getDemoData()
      for (const row of demoRows) {
        sheet.addRow(row)
      }
    }

    // Add an Instructions sheet
    addInstructionsSheet(workbook)

    // Add Answer Format sheet
    addAnswerFormatsSheet(workbook)

    // Generate the Excel file as buffer
    const buffer = await workbook.xlsx.writeBuffer()

    const filename = hasData
      ? 'questionnaires-export.xlsx'
      : 'questionnaires-bulk-upload-template.xlsx'

    // Return as downloadable file
    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buffer.byteLength),
      },
    })
  } catch (error: any) {
    console.error('Template generation error:', error)
    return Response.json(
      {
        success: false,
        error: `Failed to generate template: ${error.message || 'Unknown error'}`,
      },
      { status: 500 },
    )
  }
}

/**
 * Collect all media IDs from units (icons) and lessons (question media + answer media).
 */
function collectMediaIds(units: any[], lessons: any[]): string[] {
  const ids: string[] = []

  // Unit icons
  for (const unit of units) {
    if (unit.unitIcon) {
      const id = typeof unit.unitIcon === 'string' ? unit.unitIcon : unit.unitIcon?.id
      if (id) ids.push(id)
    }
  }

  // Lesson questions
  for (const lesson of lessons) {
    for (const question of lesson.questions || []) {
      // Question media (can be both image and audio)
      if (question.questionMedia) {
        for (const qm of question.questionMedia) {
          if (qm.media) {
            const id = typeof qm.media === 'string' ? qm.media : qm.media?.id
            if (id) ids.push(id)
          }
        }
      }
      // MCQ/Fill blank answer media
      if (question.mcqFillBlankAnswer) {
        for (const opt of question.mcqFillBlankAnswer) {
          if (opt.media) {
            const id = typeof opt.media === 'string' ? opt.media : opt.media?.id
            if (id) ids.push(id)
          }
        }
      }
      // Pair matching media
      if (question.pairMatchingAnswer) {
        for (const pair of question.pairMatchingAnswer) {
          if (pair.leftMedia) {
            const id = typeof pair.leftMedia === 'string' ? pair.leftMedia : pair.leftMedia?.id
            if (id) ids.push(id)
          }
          if (pair.rightMedia) {
            const id = typeof pair.rightMedia === 'string' ? pair.rightMedia : pair.rightMedia?.id
            if (id) ids.push(id)
          }
        }
      }
    }
  }

  return [...new Set(ids)]
}

/**
 * Resolve media IDs to filenames by querying the questionnaires-media collection.
 */
async function resolveMediaIdsToFilenames(
  req: any,
  ids: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>()

  if (ids.length === 0) return map

  try {
    // Use raw SQL to bypass hooks and ensure we get filenames
    const result = await req.payload.db.drizzle.execute(
      sql`SELECT id, filename FROM questionnaires_media WHERE id IN ${ids}`
    )

    for (const row of result.rows) {
      if (row.id && row.filename) {
        map.set(row.id, row.filename)
      }
    }
  } catch (error) {
    console.error('Raw SQL media resolution failed, falling back to Payload API:', error)
    
    // Fallback to Payload API if SQL fails (e.g. if table name is different)
    const chunkSize = 50
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize)
      try {
        const result = await req.payload.find({
          collection: 'questionnaires-media',
          where: {
            id: {
              in: chunk,
            },
          },
          limit: chunkSize,
          overrideAccess: true,
          disableHooks: true,
        })

        for (const doc of result.docs) {
          if (doc.id && doc.filename) {
            map.set(doc.id, doc.filename)
          }
        }
      } catch (innerError) {
        // Continue with what we have
      }
    }
  }

  return map
}

/**
 * Build the answer JSON string from a question's answer fields.
 * Handles both populated (object) and unpopulated (string ID) media references.
 */
function buildAnswerJson(question: any, mediaMap: Map<string, string>): string {
  try {
    // Helper to get filename from a media field (populated or ID)
    const getMediaFilename = (media: any): string => {
      if (!media) return ''
      if (typeof media === 'object' && media?.filename) return media.filename
      const id = typeof media === 'string' ? media : media?.id
      return mediaMap.get(id) || ''
    }

    switch (question.questionType) {
      case 'learn':
        return JSON.stringify({ content: question.learnAnswer ?? '' })

      case 'true_false':
        return JSON.stringify({ correct: question.trueFalseAnswer === true })

      case 'mcq':
      case 'fill_blank':
        return JSON.stringify(
          (question.mcqFillBlankAnswer || []).map((opt: any) => ({
            title: opt.title || '',
            isCorrect: opt.isCorrect === true,
            ...(opt.mediaType ? { mediaType: opt.mediaType } : {}),
            ...(opt.media
              ? { mediaFilename: getMediaFilename(opt.media) }
              : {}),
          })),
        )

      case 'pair_matching':
        return JSON.stringify(
          (question.pairMatchingAnswer || []).map((pair: any) => ({
            leftTitle: pair.leftTitle || '',
            RightTitle: pair.RightTitle || '',
            ...(pair.leftMediaType ? { leftMediaType: pair.leftMediaType } : {}),
            ...(pair.leftMedia
              ? { leftMediaFilename: getMediaFilename(pair.leftMedia) }
              : {}),
            ...(pair.rightMediaType ? { rightMediaType: pair.rightMediaType } : {}),
            ...(pair.rightMedia
              ? { rightMediaFilename: getMediaFilename(pair.rightMedia) }
              : {}),
          })),
        )

      case 'word_making':
      case 'sentence_making':
        return JSON.stringify(
          (question.sentenceWordMakingAnswer || []).map((item: any) => ({
            title: item.title || '',
            orderNumber: item.orderNumber ?? 0,
          })),
        )

      default:
        return '{}'
    }
  } catch {
    return '{}'
  }
}

/**
 * Add Instructions sheet to workbook.
 */
function addInstructionsSheet(workbook: ExcelJS.Workbook): void {
  const instructionsSheet = workbook.addWorksheet('Instructions')
  instructionsSheet.columns = [
    { header: 'Field', key: 'field', width: 25 },
    { header: 'Required', key: 'required', width: 10 },
    { header: 'Description', key: 'description', width: 60 },
  ]

  const instrHeaderRow = instructionsSheet.getRow(1)
  instrHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  instrHeaderRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1565C0' },
  }

  const instructions = [
    {
      field: 'levelTitle',
      required: 'Yes',
      description: 'Name of the level (e.g., "Beginner", "Intermediate")',
    },
    { field: 'unitTitle', required: 'Yes', description: 'Name of the unit within the level' },
    { field: 'unitDescription', required: 'No', description: 'Description text for the unit' },
    {
      field: 'unitIconMediaFilename',
      required: 'No',
      description: 'Filename of unit icon (must exist in questionnaires-media)',
    },
    {
      field: 'achievementTitle',
      required: 'Yes',
      description: 'Achievement title for completing the unit',
    },
    { field: 'taskTitle', required: 'Yes', description: 'Name of the task within the unit' },
    {
      field: 'isGiftBox',
      required: 'No',
      description:
        'TRUE or FALSE - marks the task as a gift box. GiftBox tasks have one lesson with no questions (leave questionType, questionTitle, answer empty)',
    },
    {
      field: 'lessonTitle',
      required: 'Yes',
      description: 'Name of the lesson within the task',
    },
    {
      field: 'isExam',
      required: 'No',
      description:
        'TRUE or FALSE - marks the lesson as an exam. Exam lessons have no questions (leave questionType, questionTitle, answer empty)',
    },
    {
      field: 'questionType',
      required: 'Conditional',
      description:
        'One of: learn, true_false, mcq, fill_blank, pair_matching, word_making, sentence_making. Not required for exam lessons or giftBox tasks.',
    },
    {
      field: 'questionTitle',
      required: 'Conditional',
      description: 'The question text. Not required for exam lessons or giftBox tasks.',
    },
    {
      field: 'questionImageFilename',
      required: 'No',
      description: 'Filename of an image for the question (must exist in questionnaires-media)',
    },
    {
      field: 'questionAudioFilename',
      required: 'No',
      description: 'Filename of an audio file for the question (must exist in questionnaires-media)',
    },
    {
      field: 'questionImageUrl',
      required: 'No',
      description: 'External HTTPS URL for an image (alternative to questionImageFilename)',
    },
    {
      field: 'questionAudioUrl',
      required: 'No',
      description: 'External HTTPS URL for an audio file (alternative to questionAudioFilename)',
    },
    {
      field: 'answer',
      required: 'Conditional',
      description:
        'JSON string with the answer data (format depends on questionType). Not required for exam lessons or giftBox tasks.',
    },
  ]

  for (const instr of instructions) {
    instructionsSheet.addRow(instr)
  }
}

/**
 * Add Answer Formats reference sheet to workbook.
 */
function addAnswerFormatsSheet(workbook: ExcelJS.Workbook): void {
  const answerFormatSheet = workbook.addWorksheet('Answer Formats')
  answerFormatSheet.columns = [
    { header: 'Question Type', key: 'type', width: 20 },
    { header: 'Answer JSON Format', key: 'format', width: 80 },
  ]

  const afHeaderRow = answerFormatSheet.getRow(1)
  afHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  afHeaderRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE65100' },
  }

  const answerFormats = [
    { type: 'learn', format: '{"content": "Explanation text or any JSON value"}' },
    { type: 'true_false', format: '{"correct": true} or {"correct": false}' },
    {
      type: 'mcq',
      format:
        '[{"title": "Option A", "isCorrect": true, "mediaType": "image", "mediaFilename": "opt.png", "mediaUrl": "https://example.com/opt.png"}, {"title": "Option B", "isCorrect": false}]',
    },
    {
      type: 'fill_blank',
      format:
        '[{"title": "Correct Word", "isCorrect": true, "mediaType": "audio", "mediaUrl": "https://example.com/audio.mp3"}, {"title": "Wrong Word", "isCorrect": false}]',
    },
    {
      type: 'pair_matching',
      format:
        '[{"leftTitle": "Cat", "RightTitle": "قطة", "leftMediaType": "image", "leftMediaFilename": "cat.png", "leftMediaUrl": "https://example.com/cat.png", "rightMediaType": "audio", "rightMediaUrl": "https://example.com/cat.mp3"}]',
    },
    {
      type: 'word_making',
      format:
        '[{"title": "H", "orderNumber": 1}, {"title": "e", "orderNumber": 2}, {"title": "l", "orderNumber": 3}]',
    },
    {
      type: 'sentence_making',
      format:
        '[{"title": "I", "orderNumber": 1}, {"title": "am", "orderNumber": 2}, {"title": "happy", "orderNumber": 3}]',
    },
  ]

  for (const af of answerFormats) {
    answerFormatSheet.addRow(af)
  }
}

/**
 * Returns demo data rows when the database is empty.
 */
function getDemoData() {
  return [
    {
      levelTitle: 'Beginner',
      unitTitle: 'Greetings',
      unitDescription: 'Learn basic greetings in Arabic',
      unitIconMediaFilename: '',
      achievementTitle: 'Greetings Master',
      taskTitle: 'Hello & Goodbye',
      isGiftBox: 'FALSE',
      lessonTitle: 'Introduction to Greetings',
      isExam: 'FALSE',
      questionType: 'learn',
      questionTitle: 'Learn how to say Hello in Arabic',
      questionImageFilename: 'hello_arabic.png',
      questionAudioFilename: 'hello_arabic.mp3',
      questionImageUrl: '',
      questionAudioUrl: '',
      answer: JSON.stringify({ content: 'مرحبا (Marhaba) means Hello in Arabic' }),
    },
    {
      levelTitle: 'Beginner',
      unitTitle: 'Greetings',
      unitDescription: 'Learn basic greetings in Arabic',
      unitIconMediaFilename: '',
      achievementTitle: 'Greetings Master',
      taskTitle: 'Hello & Goodbye',
      isGiftBox: 'FALSE',
      lessonTitle: 'Introduction to Greetings',
      isExam: 'FALSE',
      questionType: 'true_false',
      questionTitle: 'مرحبا means "Hello" in Arabic',
      questionImageFilename: '',
      questionAudioFilename: '',
      questionImageUrl: '',
      questionAudioUrl: '',
      answer: JSON.stringify({ correct: true }),
    },
    {
      levelTitle: 'Beginner',
      unitTitle: 'Greetings',
      unitDescription: 'Learn basic greetings in Arabic',
      unitIconMediaFilename: '',
      achievementTitle: 'Greetings Master',
      taskTitle: 'Hello & Goodbye',
      isGiftBox: 'FALSE',
      lessonTitle: 'Greeting Practice',
      isExam: 'FALSE',
      questionType: 'mcq',
      questionTitle: 'Which word means "Goodbye" in Arabic?',
      questionImageFilename: '',
      questionAudioFilename: 'goodbye_audio.mp3',
      questionImageUrl: '',
      questionAudioUrl: '',
      answer: JSON.stringify([
        { title: 'مع السلامة', isCorrect: true },
        { title: 'مرحبا', isCorrect: false },
        { title: 'شكرا', isCorrect: false },
        { title: 'نعم', isCorrect: false },
      ]),
    },
    {
      levelTitle: 'Beginner',
      unitTitle: 'Greetings',
      unitDescription: 'Learn basic greetings in Arabic',
      unitIconMediaFilename: '',
      achievementTitle: 'Greetings Master',
      taskTitle: 'Hello & Goodbye',
      isGiftBox: 'FALSE',
      lessonTitle: 'Greeting Practice',
      isExam: 'FALSE',
      questionType: 'fill_blank',
      questionTitle: 'Complete: ___ means "Thank you" in Arabic',
      questionImageFilename: '',
      questionAudioFilename: '',
      questionImageUrl: '',
      questionAudioUrl: '',
      answer: JSON.stringify([
        { title: 'شكرا', isCorrect: true },
        { title: 'مرحبا', isCorrect: false },
        { title: 'نعم', isCorrect: false },
      ]),
    },
    {
      levelTitle: 'Beginner',
      unitTitle: 'Numbers',
      unitDescription: 'Learn numbers 1-10 in Arabic',
      unitIconMediaFilename: '',
      achievementTitle: 'Numbers Novice',
      taskTitle: 'Numbers 1-5',
      isGiftBox: 'FALSE',
      lessonTitle: 'Match the Numbers',
      isExam: 'FALSE',
      questionType: 'pair_matching',
      questionTitle: 'Match the Arabic numbers with their English equivalents',
      questionImageFilename: 'numbers_chart.png',
      questionAudioFilename: '',
      questionImageUrl: '',
      questionAudioUrl: '',
      answer: JSON.stringify([
        { leftTitle: 'واحد', RightTitle: 'One' },
        { leftTitle: 'اثنان', RightTitle: 'Two' },
        { leftTitle: 'ثلاثة', RightTitle: 'Three' },
      ]),
    },
    {
      levelTitle: 'Beginner',
      unitTitle: 'Numbers',
      unitDescription: 'Learn numbers 1-10 in Arabic',
      unitIconMediaFilename: '',
      achievementTitle: 'Numbers Novice',
      taskTitle: 'Numbers 1-5',
      isGiftBox: 'FALSE',
      lessonTitle: 'Match the Numbers',
      isExam: 'FALSE',
      questionType: 'word_making',
      questionTitle: 'Arrange the letters to spell "واحد" (One)',
      questionImageFilename: '',
      questionAudioFilename: '',
      questionImageUrl: '',
      questionAudioUrl: '',
      answer: JSON.stringify([
        { title: 'و', orderNumber: 1 },
        { title: 'ا', orderNumber: 2 },
        { title: 'ح', orderNumber: 3 },
        { title: 'د', orderNumber: 4 },
      ]),
    },
    {
      levelTitle: 'Intermediate',
      unitTitle: 'Daily Conversations',
      unitDescription: 'Practice daily conversation phrases',
      unitIconMediaFilename: '',
      achievementTitle: 'Conversation Starter',
      taskTitle: 'At the Market',
      isGiftBox: 'FALSE',
      lessonTitle: 'Market Phrases',
      isExam: 'FALSE',
      questionType: 'sentence_making',
      questionTitle: 'Arrange the words: "I want water please"',
      questionImageFilename: '',
      questionAudioFilename: '',
      questionImageUrl: '',
      questionAudioUrl: '',
      answer: JSON.stringify([
        { title: 'أريد', orderNumber: 1 },
        { title: 'ماء', orderNumber: 2 },
        { title: 'من فضلك', orderNumber: 3 },
      ]),
    },
    {
      levelTitle: 'Beginner',
      unitTitle: 'Greetings',
      unitDescription: 'Learn basic greetings in Arabic',
      unitIconMediaFilename: '',
      achievementTitle: 'Greetings Master',
      taskTitle: 'Hello & Goodbye',
      isGiftBox: 'FALSE',
      lessonTitle: 'Greetings Exam',
      isExam: 'TRUE',
      questionType: '',
      questionTitle: '',
      questionImageFilename: '',
      questionAudioFilename: '',
      questionImageUrl: '',
      questionAudioUrl: '',
      answer: '',
    },
    {
      levelTitle: 'Beginner',
      unitTitle: 'Greetings',
      unitDescription: 'Learn basic greetings in Arabic',
      unitIconMediaFilename: '',
      achievementTitle: 'Greetings Master',
      taskTitle: 'Bonus Reward',
      isGiftBox: 'TRUE',
      lessonTitle: 'Gift Lesson',
      isExam: 'FALSE',
      questionType: '',
      questionTitle: '',
      questionImageFilename: '',
      questionAudioFilename: '',
      questionImageUrl: '',
      questionAudioUrl: '',
      answer: '',
    },
  ]
}
