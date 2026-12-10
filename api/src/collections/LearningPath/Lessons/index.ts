import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'
import { lessonBeforeChange, invalidateStructureCache } from '../utils/orderHooks'
import { StructureHandler } from '../endpoints/structureHandler'
import { LessonsByIdHandler } from '../endpoints/lessonsByIdHandler'
import { LessonByOrderHandler } from '../endpoints/lessonByOrderHandler'
import { LessonHandler } from '../endpoints/lessonHandler'
import { PreviousLessonHandler } from '../endpoints/previousLessonHandler'
import { ExamQuestionHandler } from '../endpoints/examQuestionHandler'
import { MakeLearnerProgressHandler } from '../endpoints/makeLearnerProgressHandler'
import { GetAchievements } from '../endpoints/getAchievements'
// These endpoints don't touch questionnaire data — reuse from old collection
import { RestoreStreakHandler } from '../../Questionnaires/endpoints/restoreStreakHandler'
import { GiftBoxHandler } from '../../Questionnaires/endpoints/giftBoxHandler'
import { FullMarksHandler } from '../../Questionnaires/endpoints/fullMarksHandler'
import { PalmLossByWrongAnswer } from '../../Questionnaires/endpoints/palmLossByWrongAnswer'
import { BulkUploadHandler } from '../../Questionnaires/endpoints/bulkUploadHandler'
import { BulkUploadTemplateHandler } from '../../Questionnaires/endpoints/bulkUploadTemplateHandler'

export const Lessons: CollectionConfig = {
  slug: 'lessons',
  labels: {
    singular: '📖 Lesson',
    plural: '📖 Lessons',
  },
  admin: {
    useAsTitle: 'orderSequence',
    defaultColumns: ['orderSequence', 'title', 'task', 'lessonOrder', 'isExam', 'updatedAt'],
    listSearchableFields: ['title'],
    group: '📚 Learning Content',
    description: 'Each lesson belongs to a Task and contains embedded Questions.',
    pagination: {
      defaultLimit: 25,
    },
    hideAPIURL: process.env.NODE_ENV !== 'development',
  },
  hooks: {
    beforeChange: [lessonBeforeChange],
    afterChange: [invalidateStructureCache],
    afterDelete: [invalidateStructureCache],
  },
  access: {
    read: () => true,
    create: OnlyAdminAccess,
    update: OnlyAdminAccess,
    delete: OnlyAdminAccess,
  },
  fields: [
    {
      name: 'orderSequence',
      type: 'text',
      admin: {
        readOnly: true,
        position: 'sidebar',
      },
    },
    {
      name: 'task',
      type: 'relationship',
      relationTo: 'tasks',
      required: true,
      label: 'Parent Task',
      index: true,
      admin: {
        description: 'Which task does this lesson belong to?',
      },
    },
    {
      name: 'title',
      type: 'text',
      required: true,
      label: 'Lesson Title',
    },
    {
      name: 'isExam',
      type: 'checkbox',
      label: 'Is Exam?',
      defaultValue: false,
      admin: {
        description: 'If checked, this lesson is treated as an exam with scoring.',
      },
    },
    // Denormalized order fields — all indexed for fast composite lookups
    {
      name: 'levelOrder',
      type: 'number',
      required: true,
      index: true,
      admin: {
        readOnly: true,
        position: 'sidebar',
        description: 'Inherited from parent hierarchy.',
      },
    },
    {
      name: 'unitOrder',
      type: 'number',
      required: true,
      index: true,
      admin: {
        readOnly: true,
        position: 'sidebar',
      },
    },
    {
      name: 'taskOrder',
      type: 'number',
      required: true,
      index: true,
      admin: {
        readOnly: true,
        position: 'sidebar',
      },
    },
    {
      name: 'lessonOrder',
      type: 'number',
      required: true,
      index: true,
      label: 'Display Order',
      admin: {
        description: 'Sequence within the parent task. Auto-populated if left empty.',
        position: 'sidebar',
      },
    },

    // ─── Embedded Questions Array ─────────────────────────────
    {
      name: 'questions',
      type: 'array',
      label: '❓ Questions',
      admin: {
        description: 'Questions embedded within this lesson. Add, reorder, or remove directly.',
        condition: (data) => !data?.isExam,
        initCollapsed: true,
      },
      fields: [
        {
          name: 'questionType',
          type: 'select',
          required: true,
          label: 'Question Type',
          options: [
            { label: '📖 Learn', value: 'learn' },
            { label: '✅ True or False', value: 'true_false' },
            { label: '🔘 Multiple Choice (MCQ)', value: 'mcq' },
            { label: '✍️ Fill in the Blank', value: 'fill_blank' },
            { label: '🔗 Pair Matching', value: 'pair_matching' },
            { label: '🔤 Word Making', value: 'word_making' },
            { label: '📝 Sentence Making', value: 'sentence_making' },
          ],
          admin: {
            description:
              'Select the type of question. Different answer fields will appear based on this choice.',
          },
        },
        {
          name: 'questionTitle',
          type: 'text',
          required: true,
          label: 'Question Text',
          admin: {
            description: 'The question shown to the learner.',
          },
        },

        // ─── Question Media ───────────────────────────────────────
        {
          name: 'questionMedia',
          type: 'array',
          label: 'Question Media',
          admin: {
            description: 'Optional images or audio to show with the question.',
          },
          fields: [
            {
              name: 'mediaType',
              type: 'select',
              label: 'Media Type',
              options: [
                { label: '🖼️ Image', value: 'image' },
                { label: '🔊 Audio', value: 'audio' },
              ],
            },
            {
              name: 'media',
              type: 'upload',
              relationTo: 'questionnaires-media',
              label: 'Media File',
            },
            {
              name: 'mediaUrl',
              type: 'text',
              // add url validation
              validate: (value: any) => {
                // If no value is provided, it passes validation (unless required: true is set)
                if (!value) return true

                // Ensure we are dealing with a string before checking .startsWith
                if (typeof value === 'string' && !value.startsWith('https')) {
                  return 'Invalid URL'
                }
                return true
              },
            },
          ],
        },

        // ─── Answer: Learn ────────────────────────────────────────
        {
          name: 'learnAnswer',
          type: 'json',
          label: 'Learn Content',
          admin: {
            description: 'The explanatory content shown to the learner.',
            condition: (data, siblingData) => siblingData?.questionType === 'learn',
          },
        },

        // ─── Answer: True/False ───────────────────────────────────
        {
          name: 'trueFalseAnswer',
          type: 'checkbox',
          label: 'Correct Answer (True/False)',
          defaultValue: false,
          admin: {
            description: 'Check if the correct answer is TRUE, leave unchecked for FALSE.',
            condition: (data, siblingData) => siblingData?.questionType === 'true_false',
          },
        },

        // ─── Answer: MCQ / Fill in the Blank ──────────────────────
        {
          name: 'mcqFillBlankAnswer',
          type: 'array',
          label: 'Answer Options',
          admin: {
            description: 'Add answer options. Mark the correct one(s).',
            condition: (data, siblingData) =>
              ['mcq', 'fill_blank'].includes(siblingData?.questionType),
          },
          fields: [
            {
              name: 'title',
              type: 'text',
              label: 'Option Text',
            },
            {
              name: 'isCorrect',
              type: 'checkbox',
              label: 'Correct Answer?',
            },
            {
              name: 'mediaType',
              type: 'select',
              label: 'Media Type',
              options: [
                { label: '🖼️ Image', value: 'image' },
                { label: '🔊 Audio', value: 'audio' },
              ],
            },
            {
              name: 'media',
              type: 'upload',
              relationTo: 'questionnaires-media',
              label: 'Media File',
            },
            {
              name: 'mediaUrl',
              type: 'text',
              // add url validation
              validate: (value: any) => {
                // If no value is provided, it passes validation (unless required: true is set)
                if (!value) return true

                // Ensure we are dealing with a string before checking .startsWith
                if (typeof value === 'string' && !value.startsWith('https')) {
                  return 'Invalid URL'
                }
                return true
              },
            },
          ],
        },

        // ─── Answer: Pair Matching ────────────────────────────────
        {
          name: 'pairMatchingAnswer',
          type: 'array',
          label: 'Matching Pairs',
          admin: {
            description:
              'Define pairs of items to match (e.g., Arabic word ↔ English translation).',
            condition: (data, siblingData) => siblingData?.questionType === 'pair_matching',
          },
          fields: [
            {
              name: 'leftTitle',
              type: 'text',
              label: 'Left Side',
            },
            {
              name: 'RightTitle',
              type: 'text',
              label: 'Right Side',
            },
            {
              name: 'leftMediaType',
              type: 'select',
              label: 'Left Media Type',
              options: [
                { label: '🖼️ Image', value: 'image' },
                { label: '🔊 Audio', value: 'audio' },
              ],
            },
            {
              name: 'leftMedia',
              type: 'upload',
              relationTo: 'questionnaires-media',
              label: 'Left Media File',
            },
            {
              name: 'leftMediaUrl',
              type: 'text',
              // add url validation
              validate: (value: any) => {
                // If no value is provided, it passes validation (unless required: true is set)
                if (!value) return true

                // Ensure we are dealing with a string before checking .startsWith
                if (typeof value === 'string' && !value.startsWith('https')) {
                  return 'Invalid URL'
                }
                return true
              },
            },
            {
              name: 'rightMediaType',
              type: 'select',
              label: 'Right Media Type',
              options: [
                { label: '🖼️ Image', value: 'image' },
                { label: '🔊 Audio', value: 'audio' },
              ],
            },
            {
              name: 'rightMedia',
              type: 'upload',
              relationTo: 'questionnaires-media',
              label: 'Right Media File',
            },
            {
              name: 'rightMediaUrl',
              type: 'text',
              // add url validation
              validate: (value: any) => {
                // If no value is provided, it passes validation (unless required: true is set)
                if (!value) return true

                // Ensure we are dealing with a string before checking .startsWith
                if (typeof value === 'string' && !value.startsWith('https')) {
                  return 'Invalid URL'
                }
                return true
              },
            },
          ],
        },

        // ─── Answer: Word / Sentence Making ───────────────────────
        {
          name: 'sentenceWordMakingAnswer',
          type: 'array',
          label: 'Word/Sentence Parts',
          admin: {
            description:
              'Define the parts in correct order. The app will shuffle them for the learner.',
            condition: (data, siblingData) =>
              ['word_making', 'sentence_making'].includes(siblingData?.questionType),
          },
          fields: [
            {
              name: 'title',
              type: 'text',
              label: 'Part',
              admin: {
                description: 'A letter (word making) or word (sentence making).',
              },
            },
            {
              name: 'orderNumber',
              type: 'number',
              label: 'Correct Order',
              admin: {
                description: 'The correct position of this part.',
              },
            },
          ],
        },
      ],
    },
  ],
  indexes: [
    {
      fields: ['levelOrder', 'unitOrder', 'taskOrder', 'lessonOrder'],
      unique: true,
    },
  ],
  endpoints: [
    // Get lesson by order fields
    { path: '/lesson-by-order', method: 'get', handler: LessonByOrderHandler },
    // Journey structure
    { path: '/journey-structure', method: 'get', handler: StructureHandler },
    // Get lessons for a task
    { path: '/tasks/:taskId/lessons', method: 'get', handler: LessonHandler },
    // Advance learner progress
    {
      path: '/make-learner-progress/:lessonId',
      method: 'get',
      handler: MakeLearnerProgressHandler,
    },
    // Previous lesson
    { path: '/previous-lesson', method: 'get', handler: PreviousLessonHandler },
    // Exam questions
    { path: '/tasks/:taskId/exam-questions', method: 'get', handler: ExamQuestionHandler },
    // Restore streak
    { path: '/restore-streak/:missedDaysToRestore', method: 'get', handler: RestoreStreakHandler },
    // Gift box
    { path: '/gift-box/:taskId', method: 'get', handler: GiftBoxHandler },
    // Full marks reward
    { path: '/full-marks/:lessonId', method: 'get', handler: FullMarksHandler },
    // Wrong answer palm loss
    { path: '/wrong-answer', method: 'get', handler: PalmLossByWrongAnswer },
    // Get achievements
    { path: '/get-achievements', method: 'get', handler: GetAchievements },
    // Bulk upload/export
    { path: '/bulk-upload', method: 'post', handler: BulkUploadHandler },
    { path: '/bulk-upload-template', method: 'get', handler: BulkUploadTemplateHandler },
    // Get single lesson with questions
    { path: '/:lessonId', method: 'get', handler: LessonsByIdHandler },
  ],
  timestamps: true,
}
