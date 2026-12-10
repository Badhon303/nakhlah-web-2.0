import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'
import { levelBeforeChange, levelAfterChange, invalidateStructureCache } from '../utils/orderHooks'

export const Levels: CollectionConfig = {
  slug: 'levels',
  labels: {
    singular: '📗 Level',
    plural: '📗 Levels',
  },
  admin: {
    useAsTitle: 'orderSequence',
    defaultColumns: ['orderSequence', 'title', 'levelOrder', 'updatedAt'],
    listSearchableFields: ['title'],
    group: '📚 Learning Content',
    description: 'Top-level grouping. Each level contains multiple units.',
    pagination: {
      defaultLimit: 25,
    },
    hideAPIURL: process.env.NODE_ENV !== 'development',
  },
  hooks: {
    beforeChange: [levelBeforeChange],
    afterChange: [levelAfterChange, invalidateStructureCache],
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
      name: 'title',
      type: 'text',
      required: true,
      label: 'Level Title',
      admin: {
        description: 'e.g. "Beginner", "Intermediate", "Advanced"',
      },
    },
    {
      name: 'levelOrder',
      type: 'number',
      required: true,
      label: 'Display Order',
      min: 1,
      index: true,
      admin: {
        description: 'Determines the sequence of this level. Lower numbers appear first.',
        position: 'sidebar',
      },
    },
  ],
  timestamps: true,
}
