const DAY_IN_MS = 24 * 60 * 60 * 1000

const dateKey = (value: string | Date | undefined | null): string | undefined => {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10)
}

const dayNumber = (value: string): number => {
  const [year, month, day] = value.split('-').map(Number)
  return Date.UTC(year, month - 1, day) / DAY_IN_MS
}

const dateKeyFromDayNumber = (value: number): string =>
  new Date(value * DAY_IN_MS).toISOString().slice(0, 10)

export const streakHandler = async (
  req: any,
  learnerStreakInfo: any,
  gamificationStockInfo: any,
  learnerDailyQuest: any,
  profileId: string,
) => {
  const gamificationInfo = await req.payload.findGlobal({
    slug: 'gamification',
  })
  const today = dateKey(new Date()) as string
  const lastCompletedDate = dateKey(learnerStreakInfo.lastCompletedDate)
  const diffDays =
    lastCompletedDate === undefined ? Infinity : dayNumber(today) - dayNumber(lastCompletedDate)
  if (diffDays !== 0) {
    await req.payload.update({
      collection: 'user-profile',
      id: profileId,
      data: {
        gamificationStock: {
          ...gamificationStockInfo,
          injazStock: gamificationStockInfo.injazStock + gamificationInfo.injazGainByDailyStreak,
        },
        dailyChallengeActivity: {
          ...learnerDailyQuest,
          injazEarned: learnerDailyQuest.injazEarned + gamificationInfo.injazGainByDailyStreak,
          lastChallengeDate: new Date().toISOString().split('T')[0], // Update the last challenge date to today
        },
      },
    })
    if (diffDays === 1) {
      // Consecutive day - continue streak
      learnerStreakInfo.currentStreak++
      learnerStreakInfo.lastCompletedDate = today
      learnerStreakInfo.dates.push({
        date: today,
        status: 'completed',
      })

      if (learnerStreakInfo.currentStreak === 7) {
        learnerStreakInfo.currentStreak = 1 // Reset streak
        learnerStreakInfo.dates
        learnerStreakInfo.startDate = null
        learnerStreakInfo.lastCompletedDate = null
        learnerStreakInfo.missedDays = 0
        learnerStreakInfo.dates = []

        // Injaz and Date Rewarded By Full Streak
        try {
          await req.payload.update({
            collection: 'user-profile',
            id: profileId,
            data: {
              learnerStreak: {
                startDate: learnerStreakInfo.startDate,
                lastCompletedDate: learnerStreakInfo.lastCompletedDate,
                currentStreak: learnerStreakInfo.currentStreak,
                missedDays: learnerStreakInfo.missedDays,
                dates: learnerStreakInfo.dates,
              },
            },
          })

          await req.payload.update({
            collection: 'user-profile',
            id: profileId,
            data: {
              gamificationStock: {
                ...gamificationStockInfo,
                dateStock: gamificationStockInfo.dateStock + gamificationInfo.dateGainByFullStreak,
                injazStock:
                  gamificationStockInfo.injazStock + gamificationInfo.injazGainByFullStreak,
              },
              dailyChallengeActivity: {
                ...learnerDailyQuest,
                injazEarned: learnerDailyQuest.injazEarned + gamificationInfo.injazGainByFullStreak,
                lastChallengeDate: new Date().toISOString().split('T')[0], // Update the last challenge date to today
              },
            },
          })
        } catch (error) {
          console.error('Something went wrong: ', error)
        }
        return {
          injazGainByDailyStreakAmount: gamificationInfo.injazGainByDailyStreak,
          injazGainByFullStreakAmount: gamificationInfo.injazGainByFullStreak,
          DatesGainByFullStreakAmount: gamificationInfo.DatesGainByFullStreak,
          message: `Streak completed! You earned rewards.`,
        }
      }

      await req.payload.update({
        collection: 'user-profile',
        id: profileId,
        data: {
          learnerStreak: {
            startDate: learnerStreakInfo.startDate,
            lastCompletedDate: learnerStreakInfo.lastCompletedDate,
            missedDays: learnerStreakInfo.missedDays,
            dates: learnerStreakInfo.dates,
            currentStreak: learnerStreakInfo.currentStreak,
          },
        },
      })
      return {
        injazGainByDailyStreakAmount: gamificationInfo.injazGainByDailyStreak,
        injazGainByFullStreakAmount: null,
        DatesGainByFullStreakAmount: null,
        message: `Streak continued! You earned reward, Current streak: ${learnerStreakInfo.currentStreak} days.`,
      }
    } else if (diffDays > 1 && diffDays <= 4) {
      // Handle missed days
      for (let i = 1; i < diffDays; i++) {
        learnerStreakInfo.dates.push({
          date: dateKeyFromDayNumber(dayNumber(lastCompletedDate as string) + i),
          status: 'missed',
        })
      }
      learnerStreakInfo.missedDays += diffDays - 1

      if (learnerStreakInfo.missedDays >= 4) {
        learnerStreakInfo.currentStreak = 1
        learnerStreakInfo.startDate = today
        learnerStreakInfo.lastCompletedDate = today
        learnerStreakInfo.missedDays = 0
        learnerStreakInfo.dates = [
          {
            date: today,
            status: 'completed',
          },
        ]
        // Update streak in the database
        await req.payload.update({
          collection: 'user-profile',
          id: profileId,
          data: {
            learnerStreak: {
              startDate: learnerStreakInfo.startDate,
              lastCompletedDate: learnerStreakInfo.lastCompletedDate,
              missedDays: learnerStreakInfo.missedDays,
              dates: learnerStreakInfo.dates,
              currentStreak: learnerStreakInfo.currentStreak,
            },
          },
        })
        return {
          injazGainByDailyStreakAmount: gamificationInfo.injazGainByDailyStreak,
          injazGainByFullStreakAmount: null,
          DatesGainByFullStreakAmount: null,
          message: `Streak broken! New streak started. You earned reward for daily streak`,
        }
      }
      learnerStreakInfo.currentStreak++
      learnerStreakInfo.lastCompletedDate = today
      learnerStreakInfo.dates.push({
        date: today,
        status: 'completed',
      })
      await req.payload.update({
        collection: 'user-profile',
        id: profileId,
        data: {
          learnerStreak: {
            startDate: learnerStreakInfo.startDate,
            lastCompletedDate: today,
            missedDays: learnerStreakInfo.missedDays,
            dates: learnerStreakInfo.dates,
            currentStreak: learnerStreakInfo.currentStreak,
          },
        },
      })
      return {
        injazGainByDailyStreakAmount: gamificationInfo.injazGainByDailyStreak,
        injazGainByFullStreakAmount: null,
        DatesGainByFullStreakAmount: null,
        message: `Missed some days! Current streak: ${learnerStreakInfo.currentStreak} days. Missed days: ${learnerStreakInfo.missedDays}. You earned reward for daily streak`,
      }
    } else {
      // Streak completely broken
      learnerStreakInfo.currentStreak = 1
      learnerStreakInfo.startDate = today
      learnerStreakInfo.lastCompletedDate = today
      learnerStreakInfo.missedDays = 0
      learnerStreakInfo.dates = [{ date: today, status: 'completed' }]
      // Update streak in the database
      await req.payload.update({
        collection: 'user-profile',
        id: profileId,
        data: {
          learnerStreak: {
            startDate: learnerStreakInfo.startDate,
            lastCompletedDate: learnerStreakInfo.lastCompletedDate,
            missedDays: learnerStreakInfo.missedDays,
            dates: learnerStreakInfo.dates,
            currentStreak: learnerStreakInfo.currentStreak,
          },
        },
      })
      return {
        injazGainByDailyStreakAmount: gamificationInfo.injazGainByDailyStreak,
        injazGainByFullStreakAmount: null,
        DatesGainByFullStreakAmount: null,
        message: `Streak broken! New streak started. You earned reward for daily streak`,
      }
    }
  } else {
    return {
      injazGainByDailyStreakAmount: null,
      injazGainByFullStreakAmount: null,
      DatesGainByFullStreakAmount: null,
      message: `streak completed for today`,
    }
  }
}
