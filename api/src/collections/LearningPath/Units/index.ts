import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'
import { unitBeforeChange, unitAfterChange, invalidateStructureCache } from '../utils/orderHooks'

export const Units: CollectionConfig = {
  slug: 'units',
  labels: {
    singular: '📘 Unit',
    plural: '📘 Units',
  },
  admin: {
    useAsTitle: 'orderSequence',
    defaultColumns: [
      'orderSequence',
      'title',
      'level',
      'unitOrder',
      'achievementTitle',
      'updatedAt',
    ],
    listSearchableFields: ['title', 'achievementTitle'],
    group: '📚 Learning Content',
    description: 'Each unit belongs to a Level and contains Tasks.',
    pagination: {
      defaultLimit: 25,
    },
    hideAPIURL: process.env.NODE_ENV !== 'development',
  },
  hooks: {
    beforeChange: [unitBeforeChange],
    afterChange: [unitAfterChange, invalidateStructureCache],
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
      name: 'level',
      type: 'relationship',
      relationTo: 'levels',
      required: true,
      label: 'Parent Level',
      index: true,
      admin: {
        description: 'Which level does this unit belong to?',
      },
    },
    {
      name: 'title',
      type: 'text',
      required: true,
      label: 'Unit Title',
    },
    {
      name: 'unitDescription',
      type: 'textarea',
      label: 'Description',
      admin: {
        description: 'A short description shown to learners.',
      },
    },
    {
      name: 'unitIcon',
      type: 'upload',
      relationTo: 'questionnaires-media',
      label: 'Unit Icon',
    },
    {
      name: 'achievementTitle',
      type: 'text',
      required: true,
      label: 'Achievement Title',
      admin: {
        description: 'The achievement name shown when a learner completes this unit.',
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
        description: 'Inherited from the parent level. Set automatically.',
        position: 'sidebar',
      },
    },
    {
      name: 'unitOrder',
      type: 'number',
      required: true,
      index: true,
      label: 'Display Order',
      admin: {
        description: 'Sequence within the parent level. Auto-populated if left empty.',
        position: 'sidebar',
      },
    },
  ],
  // Composite index for order-based lookups
  indexes: [
    {
      fields: ['levelOrder', 'unitOrder'],
      unique: true,
    },
  ],
  timestamps: true,
}
