import type { CollectionConfig } from 'payload'
import { FeedBackAccess } from './access/feedbackAccess'

export const Feedback: CollectionConfig = {
  slug: 'feedback',
  labels: {
    singular: '💬 Feedback',
    plural: '💬 Feedback',
  },
  access: {
    read: FeedBackAccess,
    create: () => true,
    update: FeedBackAccess,
    delete: FeedBackAccess,
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      hasMany: false,
      access: {
        update: ({ req }) => {
          return req.user?.role === 'admin'
        },
        create: ({ req }) => {
          return req.user?.role === 'admin'
        },
      },
      defaultValue: (args) => {
        return args?.user?.id
      },
    },
    {
      name: 'category',
      label: 'Select Feedback Category',
      type: 'select',
      required: true,
      options: [
        { label: 'General Message', value: 'general' },
        { label: 'Bug', value: 'bug' },
        { label: 'Suggestion', value: 'suggestion' },
        { label: 'Complaint', value: 'complaint' },
      ],
      defaultValue: 'general',
    },
    {
      name: 'message',
      type: 'text',
      required: true,
    },
    {
      name: 'status',
      label: 'Select Feedback Status',
      type: 'select',
      required: true,
      options: [
        { label: 'Open', value: 'open' },
        { label: 'In Progress', value: 'in_progress' },
        { label: 'Closed', value: 'closed' },
      ],
      defaultValue: 'open',
      access: {
        update: ({ req }) => {
          return req.user?.role === 'admin'
        },
        create: ({ req }) => {
          return req.user?.role === 'admin'
        },
      },
    },
  ],
}
