import type { Workbook } from 'exceljs'
import { resolveMediaFilenames } from './resolveMediaFilename'

// Valid question types matching the Payload schema
const VALID_QUESTION_TYPES = [
  'learn',
  'true_false',
  'mcq',
  'fill_blank',
  'pair_matching',
  'word_making',
  'sentence_making',
] as const

type QuestionType = (typeof VALID_QUESTION_TYPES)[number]

interface ExcelRow {
  rowNumber: number
  levelTitle: string
  unitTitle: string
  unitDescription?: string
  unitIconMediaFilename?: string
  achievementTitle: string
  taskTitle: string
  isGiftBox: boolean
  lessonTitle: string
  isExam: boolean
  questionType?: QuestionType
  questionTitle?: string
  questionImageFilename?: string
  questionAudioFilename?: string
  questionImageUrl?: string
  questionAudioUrl?: string
  answer?: string
}

interface ParseResult {
  data: {
    levels: any[]
    units: any[]
    tasks: any[]
    lessons: any[]
  } | null
  errors: string[]
  summary: {
    levels: number
    units: number
    tasks: number
    lessons: number
    questions: number
  }
}

/**
 * Parse an Excel workbook into flat arrays for the separate collections
 * (levels, units, tasks, lessons with embedded questions).
 */
export async function parseExcelToQuestionnaires(
  workbook: Workbook,
  payload: any,
): Promise<ParseResult> {
  const errors: string[] = []
  const sheet = workbook.getWorksheet('Questions')

  if (!sheet) {
    return {
      data: null,
      errors: ['Sheet "Questions" not found in the Excel file.'],
      summary: { levels: 0, units: 0, tasks: 0, lessons: 0, questions: 0 },
    }
  }

  // Parse header row to find column indices
  const headerRow = sheet.getRow(1)
  const headers: Record<string, number> = {}
  headerRow.eachCell((cell, colNumber) => {
    const value = String(cell.value || '').trim()
    headers[value] = colNumber
  })

  // Validate required headers
  const requiredHeaders = [
    'levelTitle',
    'unitTitle',
    'achievementTitle',
    'taskTitle',
    'lessonTitle',
    'questionType',
    'questionTitle',
    'answer',
  ]
  const missingHeaders = requiredHeaders.filter((h) => !(h in headers))
  if (missingHeaders.length > 0) {
    return {
      data: null,
      errors: [`Missing required columns: ${missingHeaders.join(', ')}`],
      summary: { levels: 0, units: 0, tasks: 0, lessons: 0, questions: 0 },
    }
  }

  // Parse all data rows
  const rows: ExcelRow[] = []
  const totalRows = sheet.rowCount

  for (let i = 2; i <= totalRows; i++) {
    const row = sheet.getRow(i)

    // Skip completely empty rows
    const levelTitle = getCellValue(row, headers['levelTitle'])
    if (!levelTitle) continue

    const unitTitle = getCellValue(row, headers['unitTitle'])
    const achievementTitle = getCellValue(row, headers['achievementTitle'])
    const taskTitle = getCellValue(row, headers['taskTitle'])
    const lessonTitle = getCellValue(row, headers['lessonTitle'])
    const questionType = getCellValue(row, headers['questionType'])
    const questionTitle = getCellValue(row, headers['questionTitle'])
    const answer = getCellValue(row, headers['answer'])

    // Determine if this row requires question fields
    const isGiftBoxValue = parseBool(getCellValue(row, headers['isGiftBox']))
    const isExamValue = parseBool(getCellValue(row, headers['isExam']))
    const requiresQuestions = !isExamValue && !isGiftBoxValue

    // Validate required fields
    const rowErrors: string[] = []
    if (!unitTitle) rowErrors.push('unitTitle is required')
    if (!achievementTitle) rowErrors.push('achievementTitle is required')
    if (!taskTitle) rowErrors.push('taskTitle is required')
    if (!lessonTitle) rowErrors.push('lessonTitle is required')
    if (requiresQuestions) {
      if (!questionType) rowErrors.push('questionType is required')
      if (!questionTitle) rowErrors.push('questionTitle is required')
      if (!answer) rowErrors.push('answer is required')
    }

    if (questionType && !VALID_QUESTION_TYPES.includes(questionType as QuestionType)) {
      rowErrors.push(
        `Invalid questionType "${questionType}". Must be one of: ${VALID_QUESTION_TYPES.join(', ')}`,
      )
    }

    if (rowErrors.length > 0) {
      errors.push(`Row ${i}: ${rowErrors.join('; ')}`)
      continue
    }

    // Validate answer JSON (only when answer is present)
    if (answer) {
      try {
        JSON.parse(answer)
      } catch {
        errors.push(`Row ${i}: Invalid JSON in answer column`)
        continue
      }
    }

    rows.push({
      rowNumber: i,
      levelTitle,
      unitTitle,
      unitDescription: getCellValue(row, headers['unitDescription']) || undefined,
      unitIconMediaFilename: getCellValue(row, headers['unitIconMediaFilename']) || undefined,
      achievementTitle,
      taskTitle,
      isGiftBox: isGiftBoxValue,
      lessonTitle,
      isExam: isExamValue,
      questionType: questionType ? (questionType as QuestionType) : undefined,
      questionTitle: questionTitle || undefined,
      questionImageFilename: getCellValue(row, headers['questionImageFilename']) || undefined,
      questionAudioFilename: getCellValue(row, headers['questionAudioFilename']) || undefined,
      questionImageUrl: getCellValue(row, headers['questionImageUrl']) || undefined,
      questionAudioUrl: getCellValue(row, headers['questionAudioUrl']) || undefined,
      answer: answer || undefined,
    })
  }

  if (rows.length === 0) {
    return {
      data: null,
      errors: errors.length > 0 ? errors : ['No valid data rows found in the Excel file.'],
      summary: { levels: 0, units: 0, tasks: 0, lessons: 0, questions: 0 },
    }
  }

  // If there are validation errors, return early
  if (errors.length > 0) {
    return {
      data: null,
      errors,
      summary: { levels: 0, units: 0, tasks: 0, lessons: 0, questions: 0 },
    }
  }

  // Collect all media filenames for resolution
  const allMediaFilenames: string[] = []
  for (const row of rows) {
    if (row.unitIconMediaFilename) allMediaFilenames.push(row.unitIconMediaFilename)
    if (row.questionImageFilename) allMediaFilenames.push(row.questionImageFilename)
    if (row.questionAudioFilename) allMediaFilenames.push(row.questionAudioFilename)

    // Extract media filenames from answer JSON
    if (row.answer && row.questionType) {
      try {
        const answerData = JSON.parse(row.answer)
        extractMediaFromAnswer(answerData, row.questionType, allMediaFilenames)
      } catch {
        // Already validated above
      }
    }
  }

  // Resolve media filenames to IDs
  const { mediaMap, errors: mediaErrors } = await resolveMediaFilenames(payload, allMediaFilenames)
  if (mediaErrors.length > 0) {
    errors.push(...mediaErrors)
    return {
      data: null,
      errors,
      summary: { levels: 0, units: 0, tasks: 0, lessons: 0, questions: 0 },
    }
  }

  // Build flat collection structures
  const result = buildCollectionStructures(rows, mediaMap)

  return {
    data: result,
    errors: [],
    summary: {
      levels: result.levels.length,
      units: result.units.length,
      tasks: result.tasks.length,
      lessons: result.lessons.length,
      questions: rows.filter((r) => r.questionType).length,
    },
  }
}

/**
 * Build flat arrays for levels, units, tasks, and lessons (with embedded questions).
 * Each entity gets the appropriate order fields and parent references will be
 * resolved after creation.
 */
function buildCollectionStructures(
  rows: ExcelRow[],
  mediaMap: Map<string, string>,
): {
  levels: any[]
  units: any[]
  tasks: any[]
  lessons: any[]
} {
  // Track unique entities by their composite keys
  const levelMap = new Map<string, any>()
  const unitMap = new Map<string, any>()
  const taskMap = new Map<string, any>()
  const lessonMap = new Map<string, any>()

  // Counters for ordering
  let levelOrderCounter = 0
  let unitOrderCounters = new Map<string, number>() // per level
  let taskOrderCounters = new Map<string, number>() // per unit key
  let lessonOrderCounters = new Map<string, number>() // per task key

  for (const row of rows) {
    // --- Level ---
    const levelKey = row.levelTitle
    if (!levelMap.has(levelKey)) {
      levelOrderCounter++
      levelMap.set(levelKey, {
        title: row.levelTitle,
        levelOrder: levelOrderCounter,
      })
      unitOrderCounters.set(levelKey, 0)
    }
    const level = levelMap.get(levelKey)!

    // --- Unit ---
    const unitKey = `${levelKey}::${row.unitTitle}`
    if (!unitMap.has(unitKey)) {
      const counter = (unitOrderCounters.get(levelKey) || 0) + 1
      unitOrderCounters.set(levelKey, counter)

      unitMap.set(unitKey, {
        title: row.unitTitle,
        unitDescription: row.unitDescription || undefined,
        unitIcon: row.unitIconMediaFilename ? mediaMap.get(row.unitIconMediaFilename) : undefined,
        achievementTitle: row.achievementTitle,
        levelOrder: level.levelOrder,
        unitOrder: counter,
        _levelKey: levelKey, // internal reference for linking
      })
      taskOrderCounters.set(unitKey, 0)
    }
    const unit = unitMap.get(unitKey)!

    // --- Task ---
    const taskKey = `${unitKey}::${row.taskTitle}`
    if (!taskMap.has(taskKey)) {
      const counter = (taskOrderCounters.get(unitKey) || 0) + 1
      taskOrderCounters.set(unitKey, counter)

      taskMap.set(taskKey, {
        title: row.taskTitle,
        isGiftBox: row.isGiftBox,
        levelOrder: level.levelOrder,
        unitOrder: unit.unitOrder,
        taskOrder: counter,
        _unitKey: unitKey, // internal reference for linking
      })
      lessonOrderCounters.set(taskKey, 0)
    }
    const task = taskMap.get(taskKey)!

    // --- Lesson ---
    const lessonKey = `${taskKey}::${row.lessonTitle}`
    if (!lessonMap.has(lessonKey)) {
      const counter = (lessonOrderCounters.get(taskKey) || 0) + 1
      lessonOrderCounters.set(taskKey, counter)

      lessonMap.set(lessonKey, {
        title: row.lessonTitle,
        isExam: row.isExam,
        levelOrder: level.levelOrder,
        unitOrder: unit.unitOrder,
        taskOrder: task.taskOrder,
        lessonOrder: counter,
        questions: [],
        _taskKey: taskKey, // internal reference for linking
      })
    }
    const lesson = lessonMap.get(lessonKey)!

    // Build question and add to lesson (skip for exam/giftbox rows with no question data)
    if (row.questionType && row.questionTitle) {
      const question = buildQuestion(row, mediaMap)
      lesson.questions.push(question)
    }
  }

  return {
    levels: Array.from(levelMap.values()),
    units: Array.from(unitMap.values()),
    tasks: Array.from(taskMap.values()),
    lessons: Array.from(lessonMap.values()),
  }
}

/**
 * Build a single question object from a row.
 * Supports separate image and audio media for each question.
 */
function buildQuestion(row: ExcelRow, mediaMap: Map<string, string>): any {
  const question: any = {
    questionType: row.questionType,
    questionTitle: row.questionTitle,
  }

  // Question media — build one entry per media type, combining filename + URL
  const questionMedia: any[] = []

  // Image: combine filename and URL into a single entry
  const imageMediaId = row.questionImageFilename
    ? mediaMap.get(row.questionImageFilename)
    : undefined
  if (imageMediaId || row.questionImageUrl) {
    const entry: any = { mediaType: 'image' }
    if (imageMediaId) entry.media = imageMediaId
    if (row.questionImageUrl) entry.mediaUrl = row.questionImageUrl
    questionMedia.push(entry)
  }

  // Audio: combine filename and URL into a single entry
  const audioMediaId = row.questionAudioFilename
    ? mediaMap.get(row.questionAudioFilename)
    : undefined
  if (audioMediaId || row.questionAudioUrl) {
    const entry: any = { mediaType: 'audio' }
    if (audioMediaId) entry.media = audioMediaId
    if (row.questionAudioUrl) entry.mediaUrl = row.questionAudioUrl
    questionMedia.push(entry)
  }

  if (questionMedia.length > 0) {
    question.questionMedia = questionMedia
  }

  // Parse answer based on question type
  const answerData = row.answer ? JSON.parse(row.answer) : {}

  switch (row.questionType) {
    case 'learn':
      question.learnAnswer = answerData.content ?? answerData
      break

    case 'true_false':
      question.trueFalseAnswer = answerData.correct === true
      break

    case 'mcq':
    case 'fill_blank':
      question.mcqFillBlankAnswer = (Array.isArray(answerData) ? answerData : []).map(
        (opt: any) => ({
          title: opt.title || '',
          isCorrect: opt.isCorrect === true,
          mediaType: opt.mediaType || undefined,
          media: opt.mediaFilename ? mediaMap.get(opt.mediaFilename) : undefined,
          mediaUrl: opt.mediaUrl || undefined,
        }),
      )
      break

    case 'pair_matching':
      question.pairMatchingAnswer = (Array.isArray(answerData) ? answerData : []).map(
        (pair: any) => ({
          leftTitle: pair.leftTitle || '',
          RightTitle: pair.RightTitle || '',
          leftMediaType: pair.leftMediaType || undefined,
          leftMedia: pair.leftMediaFilename ? mediaMap.get(pair.leftMediaFilename) : undefined,
          leftMediaUrl: pair.leftMediaUrl || undefined,
          rightMediaType: pair.rightMediaType || undefined,
          rightMedia: pair.rightMediaFilename ? mediaMap.get(pair.rightMediaFilename) : undefined,
          rightMediaUrl: pair.rightMediaUrl || undefined,
        }),
      )
      break

    case 'word_making':
    case 'sentence_making':
      question.sentenceWordMakingAnswer = (Array.isArray(answerData) ? answerData : []).map(
        (item: any) => ({
          title: item.title || '',
          orderNumber: item.orderNumber ?? 0,
        }),
      )
      break
  }

  return question
}

/**
 * Extract media filenames from the answer JSON for resolution.
 */
function extractMediaFromAnswer(
  answerData: any,
  questionType: QuestionType,
  filenames: string[],
): void {
  if (questionType === 'mcq' || questionType === 'fill_blank') {
    if (Array.isArray(answerData)) {
      for (const opt of answerData) {
        if (opt.mediaFilename) filenames.push(opt.mediaFilename)
      }
    }
  } else if (questionType === 'pair_matching') {
    if (Array.isArray(answerData)) {
      for (const pair of answerData) {
        if (pair.leftMediaFilename) filenames.push(pair.leftMediaFilename)
        if (pair.rightMediaFilename) filenames.push(pair.rightMediaFilename)
      }
    }
  }
}

/**
 * Get cell value as trimmed string.
 */
function getCellValue(row: any, colNumber: number | undefined): string {
  if (!colNumber) return ''
  const cell = row.getCell(colNumber)
  if (cell.value === null || cell.value === undefined) return ''
  // Handle rich text cells
  if (typeof cell.value === 'object' && 'richText' in cell.value) {
    return cell.value.richText.map((rt: any) => rt.text).join('')
  }
  return String(cell.value).trim()
}

/**
 * Parse a boolean value from various cell formats.
 */
function parseBool(value: string): boolean {
  if (!value) return false
  const lower = value.toLowerCase().trim()
  return lower === 'true' || lower === 'yes' || lower === '1'
}
