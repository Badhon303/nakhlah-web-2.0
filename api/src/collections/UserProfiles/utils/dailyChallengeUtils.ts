export interface ChallengeStatus {
  challengeId: string
  status: 'completed' | 'pending'
  details: {
    required: number
    current: number
    reward: number
  } | null
}

export const getChallengeDetails = (
  challengeId: string,
  learnerActivity: any,
  dailyQuest: any,
): { required: number; current: number; activityField: string; reward: number } | null => {
  const mapping: { [key: string]: { required: number; activityField: string; reward: number } } = {
    completeLessonsToday: {
      required: dailyQuest.completeLessonsToday.required,
      activityField: 'lessonsCompleted',
      reward: dailyQuest.completeLessonsToday.reward,
    },
    earnInjazToday: {
      required: dailyQuest.earnInjazToday.required,
      activityField: 'injazEarned',
      reward: dailyQuest.earnInjazToday.reward,
    },
    practiceLessons: {
      required: dailyQuest.practiceLessons.required,
      activityField: 'lessonsPracticed',
      reward: dailyQuest.practiceLessons.reward,
    },
    completeTasks: {
      required: dailyQuest.completeTasks.required,
      activityField: 'tasksCompleted',
      reward: dailyQuest.completeTasks.reward,
    },
    attendExam: {
      required: dailyQuest.attendExam.required,
      activityField: 'examsAttended',
      reward: dailyQuest.attendExam.reward,
    },
    spendDatesForLives: {
      required: dailyQuest.spendDatesForLives.required,
      activityField: 'datesSpend',
      reward: dailyQuest.spendDatesForLives.reward,
    },
  }

  const detail = mapping[challengeId]
  if (detail) {
    return {
      ...detail,
      current: learnerActivity[detail.activityField] || 0,
    }
  }
  return null
}

export const determineChallengeStatus = (
  challengeId: string,
  learnerActivity: any,
  dailyQuest: any,
  storedChallenge?: ChallengeStatus,
): ChallengeStatus => {
  const details = getChallengeDetails(challengeId, learnerActivity, dailyQuest)

  if (details) {
    const isCompleted = details.current >= details.required
    return {
      challengeId,
      status: isCompleted ? 'completed' : 'pending',
      details: {
        required: details.required,
        current: details.current,
        reward: details.reward,
      },
    }
  }

  const challengeReward = dailyQuest[challengeId]?.reward || 0
  const challengeRequired = dailyQuest[challengeId]?.required || 1
  const isAlreadyCompleted = storedChallenge?.status === 'completed'

  return {
    challengeId,
    status: isAlreadyCompleted ? 'completed' : 'pending',
    details: {
      required: challengeRequired,
      current: isAlreadyCompleted ? 1 : 0,
      reward: challengeReward,
    },
  }
}

/**
 * Calculates updated challenge statuses and total reward earned from newly completed challenges.
 */
export const calculateDailyChallengeUpdate = (
  learnerDailyQuest: any,
  dailyQuestConfig: any,
) => {
  const storedChallenges: ChallengeStatus[] = learnerDailyQuest.lastChallenges || []
  
  let totalInjazReward = 0
  const updatedChallenges = storedChallenges.map((stored) => {
    const newStatus = determineChallengeStatus(stored.challengeId, learnerDailyQuest, dailyQuestConfig, stored)
    
    if (stored.status === 'pending' && newStatus.status === 'completed') {
      totalInjazReward += newStatus.details?.reward || 0
    }
    
    return newStatus
  })

  return {
    updatedChallenges,
    totalInjazReward,
  }
}
