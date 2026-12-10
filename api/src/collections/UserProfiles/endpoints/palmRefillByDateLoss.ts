import { calculateDailyChallengeUpdate } from '../utils/dailyChallengeUtils'

export const PalmRefillByDateLoss = async (req: any) => {
  if (!req.user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Fetch Learner Profile
  const learnerInfo = await req.payload.find({
    collection: 'user-profile',
    where: {
      'user.id': {
        equals: req.user.id,
      },
    },
  })
  if (!learnerInfo || learnerInfo.totalDocs === 0) {
    return Response.json({ error: 'User profile not found' }, { status: 404 })
  }

  const gamificationInfo = await req.payload.findGlobal({
    slug: 'gamification',
  })
  const learnerInfoData = learnerInfo.docs[0]
  const learnerStockInfo = learnerInfoData.gamificationStock
  const learnerDailyQuest = learnerInfoData.dailyChallengeActivity

  if (learnerStockInfo.dateStock < gamificationInfo.palmRefillByDateLoss) {
    return Response.json({ error: `You don't have enough dates to purchase Palm` }, { status: 400 })
  }
  if (learnerStockInfo.palm.palmStock === 5) {
    return Response.json({ error: `You already have 5 Palms` }, { status: 400 })
  } else {
    try {
      const newDailyActivity = {
        ...learnerDailyQuest,
        datesSpend: (learnerDailyQuest?.datesSpend || 0) + gamificationInfo.palmRefillByDateLoss,
        lastChallengeDate: new Date().toISOString().split('T')[0],
      }

      const { updatedChallenges, totalInjazReward } = calculateDailyChallengeUpdate(
        newDailyActivity,
        gamificationInfo.dailyQuest
      )
      newDailyActivity.lastChallenges = updatedChallenges

      const finalInjaz = (learnerStockInfo?.injazStock || 0) + totalInjazReward

      const updatedLearnerInfo = await req.payload.update({
        collection: 'user-profile',
        id: learnerInfoData.id,
        data: {
          gamificationStock: {
            ...learnerStockInfo,
            palm: {
              palmStock: 5,
              palmUpdatedAt: new Date(),
            },
            dateStock: learnerStockInfo.dateStock - gamificationInfo.palmRefillByDateLoss,
            injazStock: finalInjaz,
          },
          dailyChallengeActivity: newDailyActivity,
        },
      })
      const gamificationStocks = {
        palmStock: updatedLearnerInfo.gamificationStock.palm.palmStock,
        dateStock: updatedLearnerInfo.gamificationStock.dateStock,
        injazStock: updatedLearnerInfo.gamificationStock.injazStock,
        badges: updatedLearnerInfo.gamificationStock.badges,
      }

      return Response.json(gamificationStocks)
    } catch (error) {
      console.error(`Something went wrong ${error}`)
      return Response.json({ error: 'Failed to refill' }, { status: 500 })
    }
  }
}
