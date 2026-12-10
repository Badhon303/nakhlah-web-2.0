import type { GlobalConfig } from 'payload'

export const About: GlobalConfig = {
  slug: 'about',
  label: '🛖 About',
  admin: {
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
    // group: 'Learning Path',
  },
  fields: [
    {
      name: 'about',
      type: 'richText',
      label: 'About Nakhlah',
      required: true,
    },
    {
      name: 'jobVacancy',
      type: 'richText',
      label: 'Job Vacancy',
    },
    {
      name: 'fees',
      type: 'richText',
      label: 'Fees',
    },
    {
      name: 'developers',
      type: 'richText',
      label: 'Developers',
    },
    {
      name: 'partners',
      type: 'richText',
      label: 'Partners',
    },
    {
      name: 'websiteUrl',
      type: 'text',
      label: 'Website URL',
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
