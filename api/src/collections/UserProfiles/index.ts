import type { CollectionConfig } from 'payload'
import { UserAndAdminAccess } from '@/utils/access/userAndAdminAccess'
import { GetGamificationStocks } from './endpoints/getGamificationStocks'
import { GetLearnerStreak } from './endpoints/getLearnerStreak'
import { GetLearnerProgress } from './endpoints/getLearnerProgress'
import { PalmRefillByDateLoss } from './endpoints/palmRefillByDateLoss'
import { GetDailyChallenge } from './endpoints/getDailyChallenge'
import { validateOnboardInfo } from './schema/onboardInfoSchema'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'
import { DeleteOwnAccountHandler } from './endpoints/deleteOwnProfileHandler'
import { ProfileUpdateHandler } from './endpoints/profileUpdateHandler'
import { GetLeaderboard } from './endpoints/getLeaderboard'
import { profileCacheAfterChange, profileCacheAfterDelete } from './utils/cacheHooks'

export const UserProfiles: CollectionConfig = {
  slug: 'user-profile',
  labels: {
    singular: '🙎‍♂️ Users profile',
    plural: '🙎‍♂️ Users Profile',
  },
  admin: {
    useAsTitle: 'user',
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
    // group: 'Settings',
  },
  access: {
    read: UserAndAdminAccess,
    update: OnlyAdminAccess,
    delete: OnlyAdminAccess,
  },
  hooks: {
    afterChange: [profileCacheAfterChange],
    afterDelete: [profileCacheAfterDelete],
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      unique: true,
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
      name: 'profilePicture',
      type: 'upload',
      relationTo: 'general-media',
    },
    {
      name: 'fullName',
      type: 'text',
      label: 'Full Name',
      maxLength: 999,
    },
    {
      name: 'contactNumber',
      type: 'text',
      label: 'Contact Number',
      maxLength: 30, // Increased slightly to accommodate formatting characters like spaces/hyphens
      validate: (value: unknown) => {
        const stringValue = value as string | undefined

        if (!stringValue || stringValue.trim() === '') return true // Allow empty if not required

        // This regex allows optional leading '+', parentheses, spaces, and hyphens,
        // requiring between 7 and 15 actual digits (the global standard).
        const looseGlobalPhoneRegex = /^\+?([0-9\s\-()]{7,25})$/

        // Most form libraries expect 'true' if valid, or a 'string' error message if invalid
        if (looseGlobalPhoneRegex.test(stringValue.trim())) {
          return true
        }

        return 'Please enter a valid phone number'
      },
    },
    {
      name: 'onboardInfo',
      type: 'json',
      label: 'Onboard Info',
      defaultValue: {
        age: '',
        purpose: '',
        goalTime: 0,
        country: '',
        userSource: '',
        languageStrength: '',
      },
      validate: (value: unknown) => {
        const valid = validateOnboardInfo(value)

        if (!valid) {
          return (
            validateOnboardInfo.errors?.map((e) => `${e.instancePath} ${e.message}`).join(', ') ??
            'Invalid JSON format or missing required fields.'
          )
        }
        return true
      },
    },
    // learner progress
    {
      name: 'currentProgress',
      type: 'json',
      label: 'Current Progress',
      defaultValue: {
        levelOrder: 1,
        unitOrder: 1,
        taskOrder: 1,
        lessonOrder: 1,
        achievement: '',
      },
      access: {
        update: ({ req }) => {
          return req.user?.role === 'admin'
        },
        create: ({ req }) => {
          return req.user?.role === 'admin'
        },
      },
    },
    {
      name: 'learnerStreak',
      type: 'json',
      label: 'Learner Streak',
      defaultValue: {
        startDate: new Date().toISOString().split('T')[0],
        lastCompletedDate: new Date().toISOString().split('T')[0],
        currentStreak: 0,
        missedDays: 0,
        dates: [{ date: new Date().toISOString().split('T')[0], status: 'completed' }],
      },
      access: {
        update: ({ req }) => {
          return req.user?.role === 'admin'
        },
        create: ({ req }) => {
          return req.user?.role === 'admin'
        },
      },
    },
    // learner Gamification Stock
    {
      name: 'gamificationStock',
      type: 'json',
      label: 'Gamification Stock',
      defaultValue: {
        palm: {
          palmStock: 5,
          palmUpdatedAt: new Date(),
        },
        dateStock: 500,
        injazStock: 100,
        badges: [],
      },
      access: {
        update: ({ req }) => {
          return req.user?.role === 'admin'
        },
        create: ({ req }) => {
          return req.user?.role === 'admin'
        },
      },
    },
    {
      name: 'dailyChallengeActivity',
      type: 'json',
      label: 'Daily Challenge Activity',
      defaultValue: {
        lessonsCompleted: 0,
        injazEarned: 0,
        lessonsPracticed: 0,
        tasksCompleted: 0,
        examsAttended: 0,
        datesSpend: 0,
        lastChallengeDate: new Date().toISOString().split('T')[0],
        lastChallenges: [],
      },
      access: {
        update: ({ req }) => {
          return req.user?.role === 'admin'
        },
        create: ({ req }) => {
          return req.user?.role === 'admin'
        },
      },
    },
    {
      name: 'openedGiftBoxes',
      type: 'array',
      access: {
        update: ({ req }) => {
          return req.user?.role === 'admin'
        },
        create: ({ req }) => {
          return req.user?.role === 'admin'
        },
      },
      fields: [
        {
          name: 'taskId',
          type: 'text',
        },
      ],
    },
    {
      name: 'isSubscribed', // required
      type: 'checkbox', // required
      label: 'Is the user subscribed?',
      defaultValue: false,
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
  endpoints: [
    {
      path: '/gamification-stocks',
      method: 'get',
      handler: GetGamificationStocks,
    },
    {
      path: '/learner-streak',
      method: 'get',
      handler: GetLearnerStreak,
    },
    {
      path: '/learner-progress',
      method: 'get',
      handler: GetLearnerProgress,
    },
    {
      path: '/palm-refill',
      method: 'get',
      handler: PalmRefillByDateLoss,
    },
    {
      path: '/daily-quest',
      method: 'get',
      handler: GetDailyChallenge,
    },
    {
      path: '/me',
      method: 'delete',
      handler: DeleteOwnAccountHandler,
    },
    {
      path: '/update-me', // This will be /api/user-profile/update-me
      method: 'patch',
      handler: ProfileUpdateHandler,
    },
    {
      path: '/get-leaderboard',
      method: 'get',
      handler: GetLeaderboard,
    },
  ],
}
