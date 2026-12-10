import type { CollectionConfig } from 'payload'

export const QuestionnairesMedia: CollectionConfig = {
  slug: 'questionnaires-media',
  labels: {
    singular: '📁 Questionnaires Media',
    plural: '📁 Questionnaires Media',
  },
  access: {
    read: () => true,
  },
  upload: {
    staticDir: 'media',
    mimeTypes: ['image/*', 'audio/*'],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
    },
  ],
  hooks: {
    beforeOperation: [
      async ({ args, operation, req }: any) => {
        if (operation === 'read') {
          const user = req.user
          const privilegedRoles = ['admin', 'instructor', 'operator']
          const isPrivileged = user?.role && privilegedRoles.includes(user.role)
          const isInternal = !req?.headers // ← key fix

          if (!isPrivileged && !isInternal) {
            args.limit = 1
          }
        }
        return args
      },
    ],
  },
}
