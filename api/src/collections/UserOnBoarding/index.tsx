import type { GlobalConfig } from 'payload'

export const UserOnBoarding: GlobalConfig = {
  slug: 'user-onboarding',
  label: '🧭 User Onboarding',
  access: {
    read: () => true, // allow public read access
  },
  admin: {
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
    // group: 'Learning Path',
  },
  fields: [
    {
      name: 'purpose',
      type: 'group',
      fields: [
        {
          name: 'purposeTitleTop',
          type: 'text',
          label: 'Purpose Top Title',
          required: true,
        },
        {
          name: 'purposeList',
          type: 'array',
          fields: [
            {
              name: 'purposeTitle',
              type: 'text',
              label: 'Purpose Title',
              required: true,
            },
            {
              name: 'purposeMedia',
              type: 'upload',
              relationTo: 'general-media',
              label: 'Upload Purpose Picture',
              required: true,
            },
          ],
        },
      ],
    },
    {
      name: 'Goal',
      type: 'group',
      fields: [
        {
          name: 'goalTimeTopTitle',
          type: 'text',
          label: 'Title to reach Goal in Minutes',
          required: true,
        },
        {
          name: 'goalList',
          type: 'array',
          fields: [
            {
              name: 'goalTime',
              type: 'number',
              label: 'Time to reach Goal in Minutes',
              required: true,
            },
            {
              name: 'goalMedia',
              type: 'upload',
              relationTo: 'general-media',
              label: 'Upload Goal Picture',
              required: true,
            },
          ],
        },
      ],
    },
    {
      name: 'Country',
      type: 'group',
      fields: [
        {
          name: 'countryNameTop',
          type: 'text',
          label: 'Country Name Top Title',
          required: true,
        },
        {
          name: 'countryList',
          type: 'array',
          fields: [
            {
              name: 'countryName',
              type: 'text',
              label: 'Country Name',
              required: true,
            },
            {
              name: 'countryMedia',
              type: 'upload',
              relationTo: 'general-media',
              label: 'Upload Country Flag',
              required: true,
            },
          ],
        },
      ],
    },
    {
      name: 'userSource',
      type: 'group',
      fields: [
        {
          name: 'sourceNameTop',
          type: 'text',
          label: 'Source Name Top Title',
          required: true,
        },
        {
          name: 'sourceList',
          type: 'array',
          fields: [
            {
              name: 'sourceName',
              type: 'text',
              label: 'Source Name',
              required: true,
            },
            {
              name: 'sourcePicture',
              type: 'upload',
              relationTo: 'general-media',
              label: 'Upload Source Picture',
              required: true,
            },
          ],
        },
      ],
    },
    {
      name: 'languageStrength',
      type: 'group',
      fields: [
        {
          name: 'strengthsTitleTop',
          type: 'text',
          label: 'Strengths Title Top',
          required: true,
        },
        {
          name: 'strengthsList',
          type: 'array',
          fields: [
            {
              name: 'strengthsTitle',
              type: 'text',
              label: 'Strengths Title',
              required: true,
            },
            {
              name: 'strengthsMedia',
              type: 'upload',
              relationTo: 'general-media',
              label: 'Upload Strengths Picture',
              required: true,
            },
          ],
        },
      ],
    },
    {
      name: 'age',
      type: 'group',
      fields: [
        {
          name: 'ageTitleTop',
          type: 'text',
          label: 'Age Title Top',
          required: true,
        },
        {
          name: 'ageList',
          type: 'array',
          fields: [
            {
              name: 'ageTitle',
              type: 'text',
              label: 'Age Title',
              required: true,
            },
          ],
        },
      ],
    },
    {
      name: 'interests',
      type: 'group',
      fields: [
        {
          name: 'interestTitleTop',
          type: 'text',
          label: 'Interest Title Top',
          required: true,
        },
        {
          name: 'interestList',
          type: 'array',
          fields: [
            {
              name: 'interestTitle',
              type: 'text',
              label: 'Interest Title',
              required: true,
            },
            {
              name: 'interestPicture',
              type: 'upload',
              relationTo: 'general-media',
              label: 'Upload Interest Picture',
              required: true,
            },
          ],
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
    afterRead: [
      async ({ doc, req }) => {
        // Cache for fetched media items within this request
        const mediaCache = new Map()

        const populateMediaField = async (mediaId: string | any) => {
          if (typeof mediaId === 'object' && mediaId !== null) {
            return mediaId
          }

          if (typeof mediaId === 'string') {
            // Check cache first
            if (mediaCache.has(mediaId)) {
              return mediaCache.get(mediaId)
            }

            try {
              const mediaDoc = await req.payload.findByID({
                collection: 'general-media',
                id: mediaId,
                depth: 0,
              })
              mediaCache.set(mediaId, mediaDoc)
              return mediaDoc
            } catch (error) {
              console.error(`Failed to fetch media ${mediaId}:`, error)
              return { id: mediaId, error: 'Failed to load' }
            }
          }

          return mediaId
        }

        const processFields = async (item: any, fieldsToCheck: string[]) => {
          for (const field of fieldsToCheck) {
            if (item[field]) {
              item[field] = await populateMediaField(item[field])
            }
          }
        }

        // Process each array with relevant fields
        if (doc.purpose?.purposeList) {
          for (const item of doc.purpose.purposeList) {
            await processFields(item, ['purposeMedia'])
          }
        }

        if (doc.Goal?.goalList) {
          for (const item of doc.Goal.goalList) {
            await processFields(item, ['goalMedia'])
          }
        }

        if (doc.Country?.countryList) {
          for (const item of doc.Country.countryList) {
            await processFields(item, ['countryMedia'])
          }
        }

        if (doc.userSource?.sourceList) {
          for (const item of doc.userSource.sourceList) {
            await processFields(item, ['sourcePicture'])
          }
        }

        if (doc.languageStrength?.strengthsList) {
          for (const item of doc.languageStrength.strengthsList) {
            await processFields(item, ['strengthsMedia'])
          }
        }

        if (doc.interests?.interestList) {
          for (const item of doc.interests.interestList) {
            await processFields(item, ['interestPicture'])
          }
        }

        return doc
      },
    ],
  },
}
