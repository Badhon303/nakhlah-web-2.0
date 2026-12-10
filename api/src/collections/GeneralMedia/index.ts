import type { CollectionConfig } from 'payload'

export const GeneralMedia: CollectionConfig = {
  slug: 'general-media',
  labels: {
    singular: '🖼️ General Media',
    plural: '🖼️ General Media',
  },
  access: {
    read: () => true,
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
    },
  ],
  upload: {
    staticDir: 'media',
    mimeTypes: ['image/*'],
  },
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
