export const GetLearnerStreak = async (req: any) => {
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
  const learnerStreakInfo = learnerInfo.docs[0].learnerStreak
  const streakInfo = {
    startDate: learnerStreakInfo.startDate,
    lastCompletedDate: learnerStreakInfo.lastCompletedDate,
    currentStreak: learnerStreakInfo.currentStreak,
    missedDays: learnerStreakInfo.missedDays,
    dates: learnerStreakInfo.dates,
  }

  return Response.json(streakInfo)
}
