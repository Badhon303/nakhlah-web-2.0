import type { GlobalConfig } from 'payload'

export const HelpCenter: GlobalConfig = {
  slug: 'help-center',
  label: '🆘 Help Center',
  admin: {
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
    // group: 'Learning Path',
  },
  fields: [
    {
      name: 'learningGuide',
      type: 'richText',
      label: 'Learning Guide',
    },
    {
      name: 'paymentAndSubscriptionPolicy',
      type: 'richText',
      label: 'Payment and Subscription Policy',
    },
    {
      name: 'refundPolicyAndCancellationPolicy',
      type: 'richText',
      label: 'Refund and Cancellation Policy',
    },
    {
      name: 'faq',
      type: 'array',
      label: 'FAQ',
      minRows: 1,
      maxRows: 99,
      labels: {
        singular: 'faq',
        plural: 'faqs',
      },
      fields: [
        {
          name: 'question',
          type: 'text',
          maxLength: 999,
          required: true,
          localized: true,
        },
        {
          name: 'answer',
          type: 'text',
          maxLength: 999,
          required: true,
          localized: true,
        },
      ],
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
