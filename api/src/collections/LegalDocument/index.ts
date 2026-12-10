import type { GlobalConfig } from 'payload'

export const LegalDocument: GlobalConfig = {
  slug: 'legal-documents',
  label: '📝 Legal Documents',
  access: {
    read: () => true,
  },
  admin: {
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
    // group: 'Learning Path',
  },
  fields: [
    {
      name: 'termsAndConditions',
      type: 'richText',
      label: 'Terms and Conditions',
      required: true,
    },
    {
      name: 'privacyPolicy',
      type: 'richText',
      label: 'Privacy Policy',
      required: true,
    },
    {
      name: 'updatedBy',
      label: 'Last Updated By',
      type: 'relationship',
      relationTo: 'users', // assumes you have a 'users' collection
      admin: {
        position: 'sidebar', // optional: show on sidebar
        readOnly: true,
      },
      access: {
        read: ({ req }) => {
          // Return false if there is no user logged in (i.e., public API request)
          return !!req.user
        },
      },
    },
    {
      name: 'updatedAt',
      type: 'date',
      admin: {
        readOnly: true,
        position: 'sidebar',
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'd MMM yyyy h:mm:ss a',
        },
      },
      hooks: {
        beforeChange: [() => new Date().toISOString()],
      },
    },
  ],
  hooks: {
    beforeChange: [
      ({ req, data }) => {
        if (req.user) {
          data.updatedBy = req.user.id // auto-set logged-in user
        }
        return data
      },
    ],
  },
}
