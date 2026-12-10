import { resolveNewBadges } from '@/collections/Questionnaires/utils/resolveNewBadges'
import { getRandomElements } from '../utils/getRandomElements'

import { 
  ChallengeStatus, 
  determineChallengeStatus, 
  calculateDailyChallengeUpdate 
} from '../utils/dailyChallengeUtils'

// Function to check if the last challenge date is yesterday or earlier
const isResetNeeded = (lastChallengeDate: string) => {
  if (!lastChallengeDate) return true

  // Get the current date and set it to the start of the current UTC day (00:00:00.000Z)
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0) // <--- Use UTC Hours

  // Parse the stored date string
  const lastChallenge = new Date(lastChallengeDate)

  // Normalize the stored date to the start of the UTC day it represents
  lastChallenge.setUTCHours(0, 0, 0, 0) // <--- Use UTC Hours

  // If today's midnight is strictly greater than the last challenge's midnight, a reset is needed.
  return today.getTime() > lastChallenge.getTime()
}

// --- Main API Handler ---

export const GetDailyChallenge = async (req: any) => {
  if (!req.user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const quest = req.query.quest as string
    // 1. Fetch Global Gamification Config
    const gamificationInfo = await req.payload.findGlobal({ slug: 'gamification' })

    // 2. Fetch Learner Profile
    const learnerInfo = await req.payload.find({
      collection: 'user-profile',
      where: { 'user.id': { equals: req.user.id } },
    })

    if (!learnerInfo || learnerInfo.totalDocs === 0) {
      return Response.json({ error: 'User profile not found' }, { status: 404 })
    }

    const learnerProfile = learnerInfo.docs[0]
    const learnerDailyQuest = learnerProfile.dailyChallengeActivity
    const learnerGamificationStock = learnerProfile.gamificationStock
    const learnerId = learnerProfile.id

    const dailyQuest = gamificationInfo.dailyQuest
    const allChallengeKeys = Object.keys(dailyQuest)
    const storedChallenges: ChallengeStatus[] = learnerDailyQuest.lastChallenges || [] // This is the array of challenge statuses stored in the profile, can be empty or invalid

    // Check if stored challenges are valid
    const isChallengesValid = Array.isArray(storedChallenges) && storedChallenges.length === 3

    let activeChallengeIds: string[]
    let challengeStatuses: ChallengeStatus[]
    let totalInjazReward = 0
    let shouldUpdateProfile = false

    if (isChallengesValid) {
      activeChallengeIds = storedChallenges.map((c: ChallengeStatus) => c.challengeId)
    } else {
      // Challenges are missing or invalid: select new ones
      activeChallengeIds = getRandomElements(allChallengeKeys, 3)
      shouldUpdateProfile = true // Force update to save new IDs
    }

    const lastChallengeDate = learnerDailyQuest.lastChallengeDate

    // 3. Check if reset is needed (New Day)
    if (isResetNeeded(lastChallengeDate)) {
      // Pick new challenges on reset
      activeChallengeIds = getRandomElements(allChallengeKeys, 3)

      // Calculate the initial status for the new challenges
      // NOTE: We cannot pass storedChallenges here as they belong to yesterday
      challengeStatuses = activeChallengeIds.map((id: string) =>
        determineChallengeStatus(id, learnerDailyQuest, dailyQuest),
      )

      // Check for immediate completion on reset (for progress carried over from yesterday)
      challengeStatuses.forEach((status) => {
        if (status.status === 'completed' && status.details) {
          totalInjazReward += status.details.reward
        }
      })

      shouldUpdateProfile = true // Always update on reset

      // 4. Define the new, reset state
      const resetData = {
        lessonsCompleted: 0,
        injazEarned: 0,
        lessonsPracticed: 0,
        tasksCompleted: 0,
        examsAttended: 0,
        datesSpend: 0,
        lastChallengeDate: new Date().toISOString().split('T')[0], // Update to today's date
        lastChallenges: challengeStatuses, // Store the challenges in the new object array format
      }

      // Update the daily challenge activity (reset all fields)
      await req.payload.update({
        collection: 'user-profile',
        id: learnerId,
        data: { dailyChallengeActivity: resetData },
      })
    } else {
      // 5. If reset is NOT needed, determine status for current challenges
      challengeStatuses = activeChallengeIds.map((id: string) => {
        return determineChallengeStatus(
          id,
          learnerDailyQuest,
          dailyQuest,
          isChallengesValid ? storedChallenges.find((c) => c.challengeId === id) : undefined,
        )
      })
      // --- NEW LOGIC: Check for 'quest' parameter completion ---
      const nonActivityChallenges = [
        'spendMinutes',
        'lessonWithNoMistake',
        'scoreHighPoints',
        'shareTheApp',
      ]

      if (quest && nonActivityChallenges.includes(quest)) {
        const currentChallengeIndex = challengeStatuses.findIndex((c) => c.challengeId === quest)

        if (currentChallengeIndex !== -1) {
          const previousStatus = isChallengesValid
            ? storedChallenges.find((c) => c.challengeId === quest)
            : undefined

          // Only process if the challenge is currently not completed
          if (previousStatus?.status !== 'completed') {
            const challengeReward = dailyQuest[quest]?.reward || 0

            // totalInjazReward += challengeReward
            shouldUpdateProfile = true

            // Manually update the status to 'completed'
            challengeStatuses[currentChallengeIndex] = {
              challengeId: quest,
              status: 'completed',
              details: {
                required: 1,
                current: 1,
                reward: challengeReward,
              },
            }
          }
        }
      }
      // --- END NEW LOGIC ---

      // Determine reward for newly completed challenges (Original Logic for activity-based challenges)
      challengeStatuses.forEach((currentStatus) => {
        if (currentStatus.status === 'completed' && currentStatus.details) {
          // Find the corresponding stored challenge status
          const previousStatus = isChallengesValid
            ? storedChallenges.find(
                (c: ChallengeStatus) => c.challengeId === currentStatus.challengeId,
              )
            : undefined

          // Reward if the challenge is newly completed (i.e., previous status was not 'completed')
          if (previousStatus?.status !== 'completed' && currentStatus.status === 'completed') {
            totalInjazReward += currentStatus.details.reward
            shouldUpdateProfile = true // We need to save the new 'completed' status
          }
        }
      })

      // If any challenge was newly completed (by quest param or activity), update the stored challenges
      if (shouldUpdateProfile) {
        const test = await req.payload.update({
          collection: 'user-profile',
          id: learnerId,
          data: {
            dailyChallengeActivity: {
              ...learnerDailyQuest, // Keep existing activity fields
              lastChallenges: challengeStatuses, // Update with new completed statuses
            },
          },
        })
      }
    }

    // Update Injaz Stock only if there is a reward
    if (totalInjazReward > 0) {
      const currentInjazStock = learnerGamificationStock.injazStock || 0
      const newInjazStock = currentInjazStock + totalInjazReward

      const { newBadges, updatedBadges } = resolveNewBadges({
        injazStock: newInjazStock,
        badgeConfig: gamificationInfo.badges,
        existingBadges: learnerGamificationStock?.badges || [],
      })

      const updatedLearnerInfo = await req.payload.update({
        collection: 'user-profile',
        id: learnerId,
        data: {
          gamificationStock: {
            ...learnerGamificationStock,
            injazStock: newInjazStock,
            badges: newBadges.length > 0 ? updatedBadges : learnerGamificationStock?.badges,
          },
        },
      })
      return Response.json({
        challengeStatuses,
        injazReward: totalInjazReward,
        badges: {
          added: newBadges,
          total: updatedLearnerInfo.gamificationStock.badges,
        },
      })
    }

    // 7. Return the final status
    return Response.json({
      challengeStatuses,
      injazReward: totalInjazReward,
      badges: null,
    })
  } catch (error) {
    console.error('General error in GetDailyChallenge:', error)
    return Response.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
