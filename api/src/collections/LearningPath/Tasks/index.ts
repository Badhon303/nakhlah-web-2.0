import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'
import { taskBeforeChange, taskAfterChange, invalidateStructureCache } from '../utils/orderHooks'
import { giftBoxLessonHook } from '../utils/giftBoxLessonHook'

export const Tasks: CollectionConfig = {
  slug: 'tasks',
  labels: {
    singular: '📝 Task',
    plural: '📝 Tasks',
  },
  admin: {
    useAsTitle: 'orderSequence',
    defaultColumns: ['orderSequence', 'title', 'unit', 'taskOrder', 'isGiftBox', 'updatedAt'],
    listSearchableFields: ['title'],
    group: '📚 Learning Content',
    description: 'Each task belongs to a Unit and contains Lessons.',
    pagination: {
      defaultLimit: 25,
    },
    hideAPIURL: process.env.NODE_ENV !== 'development',
  },
  hooks: {
    beforeChange: [taskBeforeChange],
    afterChange: [taskAfterChange, giftBoxLessonHook, invalidateStructureCache],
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
      name: 'unit',
      type: 'relationship',
      relationTo: 'units',
      required: true,
      label: 'Parent Unit',
      index: true,
      admin: {
        description: 'Which unit does this task belong to?',
      },
    },
    {
      name: 'title',
      type: 'text',
      required: true,
      label: 'Task Title',
    },
    {
      name: 'isGiftBox',
      type: 'checkbox',
      label: 'Is Gift Box?',
      defaultValue: false,
      admin: {
        description: 'If checked, completing this task gives the learner a random gift reward.',
      },
    },
    // Denormalized order fields for fast indexed queries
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
        description: 'Inherited from parent unit.',
      },
    },
    {
      name: 'taskOrder',
      type: 'number',
      required: true,
      index: true,
      label: 'Display Order',
      admin: {
        description: 'Sequence within the parent unit. Auto-populated if left empty.',
        position: 'sidebar',
      },
    },
  ],
  indexes: [
    {
      fields: ['levelOrder', 'unitOrder', 'taskOrder'],
      unique: true,
    },
  ],
  timestamps: true,
}
