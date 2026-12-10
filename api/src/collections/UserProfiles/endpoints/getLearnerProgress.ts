export const GetLearnerProgress = async (req: any) => {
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
  const learnerProgressInfo = learnerInfo.docs[0].currentProgress
  const formattedData = {
    levelOrder: learnerProgressInfo.levelOrder,
    unitOrder: learnerProgressInfo.unitOrder,
    taskOrder: learnerProgressInfo.taskOrder,
    lessonOrder: learnerProgressInfo.lessonOrder,
  }

  return Response.json(formattedData)
}
