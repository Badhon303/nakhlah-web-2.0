export const PalmLossByWrongAnswer = async (req: any) => {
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
  const learnerInfoData = learnerInfo.docs[0]
  const learnerStockInfo = learnerInfoData.gamificationStock
  const subscriptionInfo = learnerInfoData.isSubscribed
  if (subscriptionInfo) {
    const gamificationStocks = {
      palmStock: 5,
      dateStock: learnerStockInfo.dateStock,
      injazStock: learnerStockInfo.injazStock,
    }

    return Response.json(gamificationStocks)
  }
  try {
    const updatedLearnerInfo = await req.payload.update({
      collection: 'user-profile',
      id: learnerInfoData.id,
      data: {
        gamificationStock: {
          ...learnerStockInfo,
          palm: {
            palmStock:
              learnerStockInfo.palm.palmStock - 1 < 0 ? 0 : learnerStockInfo.palm.palmStock - 1,
            palmUpdatedAt: new Date(),
          },
        },
      },
    })
    const gamificationStocks = {
      palmStock: updatedLearnerInfo.gamificationStock.palm.palmStock,
      dateStock: updatedLearnerInfo.gamificationStock.dateStock,
      injazStock: updatedLearnerInfo.gamificationStock.injazStock,
    }

    return Response.json(gamificationStocks)
  } catch (error) {
    console.error(`Something went wrong ${error}`)
    return Response.json({ error: 'Failed to fetch gamification stock' }, { status: 500 })
  }
}
