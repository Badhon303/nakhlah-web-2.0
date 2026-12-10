export const RestoreStreakHandler = async (req: any) => {
  let restoreCost = 0
  const missedDaysToRestore = Number(req.routeParams?.missedDaysToRestore)
  if (!missedDaysToRestore || missedDaysToRestore < 1 || missedDaysToRestore > 3) {
    return Response.json(
      { error: 'Invalid days to restore. Choose Number between 1 and 3 days.' },
      { status: 400 },
    )
  }
  const gamificationInfo = await req.payload.findGlobal({
    slug: 'gamification',
  })
  // Fetch Learner Profile
  const learnerInfo = await req.payload.find({
    collection: 'user-profile',
    where: {
      'user.id': {
        equals: req.user.id,
      },
    },
  })
  const learnerInfoData = learnerInfo?.docs[0]
  const LearnerGamificationStockDetailsOfDate = learnerInfoData?.gamificationStock?.dateStock
  switch (missedDaysToRestore) {
    case 1:
      restoreCost = gamificationInfo?.datesLossByStreakRestoreForOneDay
      break
    case 2:
      restoreCost = gamificationInfo?.datesLossByStreakRestoreForTwoDays
      break
    case 3:
      restoreCost = gamificationInfo?.datesLossByStreakRestoreForThreeDays
      break
  }

  if (LearnerGamificationStockDetailsOfDate < restoreCost) {
    Response.json({ message: `Don't have enough dates to restore` })
  }

  if (learnerInfoData.learnerStreak.missedDays >= missedDaysToRestore) {
    learnerInfoData.learnerStreak.missedDays -= missedDaysToRestore

    const restoredDates = learnerInfoData.learnerStreak.dates
      .filter((d: any) => d.status === 'missed')
      .slice(0, missedDaysToRestore)

    restoredDates.forEach((d: any) => (d.status = 'restored'))

    try {
      const updatedLearnerInfo = await req.payload.update({
        collection: 'user-profile',
        id: learnerInfo.docs[0].id,
        data: {
          gamificationStock: {
            ...learnerInfoData.gamificationStock,
            dateStock: learnerInfoData?.gamificationStock?.dateStock - restoreCost,
          },
          learnerStreak: {
            ...learnerInfoData.learnerStreak,
            currentStreak: learnerInfoData?.learnerStreak?.currentStreak + missedDaysToRestore,
          },
        },
      })
      if (updatedLearnerInfo.learnerStreak.missedDays === 0) {
        return Response.json({
          message: `Streak fully restored!`,
          dates: updatedLearnerInfo?.gamificationStock?.dateStock,
        })
      } else {
        return Response.json({
          message: `Streak partially restored! Remaining missed days: ${updatedLearnerInfo.learnerStreak.missedDays}.`,
          dates: updatedLearnerInfo?.gamificationStock?.dateStock,
        })
      }
    } catch (error) {
      return Response.json({ error: 'Something went wrong' }, { status: 400 })
    }
  } else {
    return Response.json({
      message: `Cannot restore more days than missed.`,
    })
  }
}
