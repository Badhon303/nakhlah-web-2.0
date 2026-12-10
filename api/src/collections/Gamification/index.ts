import type { GlobalConfig } from 'payload'
import { getBadges } from './endpoints/getBadges'
import { getDailyQuest } from './endpoints/getDailyQuest'

export const Gamification: GlobalConfig = {
  slug: 'gamification',
  label: '🎯 Gamification',
  access: {
    read: () => true,
  },
  admin: {
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'datesGainByFullStreak',
          type: 'number',
          label: 'Amount of Dates Gain By Full Streak',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'injazGainByDailyStreak',
          type: 'number',
          label: 'Amount of Injaz Gain By Daily Streak',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'injazGainByFullStreak',
          type: 'number',
          label: 'Amount of Injaz Gain By Full Streak',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'datesLossByStreakRestoreForOneDay',
          type: 'number',
          label: 'Dates Loss By Streak Restore For One Day',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'datesLossByStreakRestoreForTwoDays',
          type: 'number',
          label: 'Dates Loss By Streak Restore For Two Days',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'datesLossByStreakRestoreForThreeDays',
          type: 'number',
          label: 'Dates Loss By Streak Restore For Three Days',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'palmRefillByDateLoss',
          type: 'number',
          label: 'Dates required to refill Palms',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'injazGainByFullMarks',
          type: 'number',
          label: 'Injaz Gain By Full Marks',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'injazGainByCompletingLesson',
          type: 'number',
          label: 'Injaz Gain By Completing Lesson',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'injazGainByPracticingLesson',
          type: 'number',
          label: 'Injaz Gain By Practicing Lesson',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'injazGainByCompletingExam',
          type: 'number',
          label: 'Injaz Gain By Completing Exam',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'injazGainByPracticingExam',
          type: 'number',
          label: 'Injaz Gain By Practicing Exam',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
        {
          name: 'datesGainByCompletingExam',
          type: 'number',
          label: 'Dates Gain By Completing Exam',
          min: 0,
          max: 9999,
          required: true,
          defaultValue: 0,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'gitBoxMinDate',
          type: 'number',
          label: 'Gift Box Minimum Date',
          min: 0,
          max: 99,
          required: true,
          defaultValue: 0,
          validate: (val: any, { siblingData }: any) => {
            const min = val
            const max = siblingData.gitBoxMaxDate

            if (min !== undefined && max !== undefined && min > max) {
              return 'Minimum Date cannot be greater than Maximum Date.'
            }

            return true
          },
        },
        {
          name: 'gitBoxMaxDate',
          type: 'number',
          label: 'Gift Box Max Date (min 5)',
          min: 5,
          max: 999,
          required: true,
          defaultValue: 5,
          validate: (val: any, { siblingData }: any) => {
            const min = siblingData.gitBoxMinDate
            const max = val

            if (min !== undefined && max !== undefined && max < min) {
              return 'Maximum Date cannot be less than Minimum Date.'
            }

            return true
          },
        },
        {
          name: 'gitBoxMinInjaz',
          type: 'number',
          label: 'Gift Box Minimum Injaz',
          min: 0,
          max: 999,
          required: true,
          defaultValue: 0,
          validate: (val: any, { siblingData }: any) => {
            const min = val
            const max = siblingData.gitBoxMaxInjaz

            if (min !== undefined && max !== undefined && min > max) {
              return 'Minimum Injaz cannot be greater than Maximum Injaz.'
            }

            return true
          },
        },
        {
          name: 'gitBoxMaxInjaz',
          type: 'number',
          label: 'Gift Box Max Injaz (min 5)',
          min: 5,
          max: 9999,
          required: true,
          defaultValue: 5,
          validate: (val: any, { siblingData }: any) => {
            const min = siblingData.gitBoxMinInjaz
            const max = val

            if (min !== undefined && max !== undefined && max < min) {
              return 'Maximum Injaz cannot be less than Minimum Injaz.'
            }

            return true
          },
        },
      ],
    },
    {
      name: 'dailyQuest',
      type: 'group',
      fields: [
        {
          name: 'completeLessonsToday',
          type: 'group',
          label: 'Complete Lessons Today',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 99,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'earnInjazToday',
          type: 'group',
          label: 'Earn Injaz Today',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'practiceLessons',
          type: 'group',
          label: 'Practice Lessons',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'completeTasks',
          type: 'group',
          label: 'Complete Tasks',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'attendExam',
          type: 'group',
          label: 'Attend Exam',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'spendDatesForLives',
          type: 'group',
          label: 'Spend Dates To Purchase Lives',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'spendMinutes',
          type: 'group',
          label: 'Spent Minutes Learning Today',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'lessonWithNoMistake',
          type: 'group',
          label: 'Complete a Lesson with No Mistakes',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'scoreHighPoints',
          type: 'group',
          label: 'Score High On An Exam',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'shareTheApp',
          type: 'group',
          label: 'Share The App',
          fields: [
            {
              name: 'required',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'reward',
              type: 'number',
              min: 0,
              max: 999,
              required: true,
              defaultValue: 0,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
      ],
    },
    {
      name: 'badges',
      type: 'group',
      label: 'Badges',
      fields: [
        {
          name: 'theSweetest',
          type: 'group',
          label: 'The Sweetest',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 1000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'bestTarget',
          type: 'group',
          label: 'Best target',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 2000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'compassSmart',
          type: 'group',
          label: 'Compass Smart',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 3000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'quizKing',
          type: 'group',
          label: 'Quiz King',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 4000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'diamondWinner',
          type: 'group',
          label: 'Diamond Winner',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 5000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'shiningStar',
          type: 'group',
          label: 'Shining Star',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 6000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'quickFixer',
          type: 'group',
          label: 'Quick Fixer',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 7000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'theFastestMan',
          type: 'group',
          label: 'The Fastest Man',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 8000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'smartLearning',
          type: 'group',
          label: 'Smart Learning',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 9000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
        {
          name: 'mostActive',
          type: 'group',
          label: 'Most Active',
          fields: [
            {
              name: 'target',
              type: 'number',
              label: 'Target',
              min: 0,
              max: 99999,
              required: true,
              defaultValue: 10000,
            },
            {
              name: 'icon',
              type: 'upload',
              relationTo: 'general-media',
              access: {
                read: () => true,
              },
            },
          ],
        },
      ],
    },
  ],
  endpoints: [
    {
      path: '/get-daily-quests',
      method: 'get',
      handler: getDailyQuest,
    },
    {
      path: '/get-badges',
      method: 'get',
      handler: getBadges,
    },
  ],
}
