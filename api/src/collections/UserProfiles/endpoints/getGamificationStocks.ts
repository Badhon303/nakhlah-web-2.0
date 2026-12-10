export const GetGamificationStocks = async (req: any) => {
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
  const learnerProfile = learnerInfo.docs[0]
  const learnerStockInfo = learnerProfile.gamificationStock

  // Palm Gain Per Hour
  const getPalmUpdatedTime = new Date(learnerStockInfo?.palm?.palmUpdatedAt)
  const hourInMilliseconds = 1000 * 60 * 60
  const now = new Date()
  const hourDifference = Math.floor(
    (now.getTime() - getPalmUpdatedTime.getTime()) / hourInMilliseconds,
  )
  if (hourDifference >= 1) {
    try {
      const updatedLearnerInfo = await req.payload.update({
        collection: 'user-profile',
        id: learnerProfile.id,
        data: {
          gamificationStock: {
            ...learnerStockInfo,
            palm: {
              palmStock:
                (learnerStockInfo?.palm?.palmStock || 0) + hourDifference > 5
                  ? 5
                  : (learnerStockInfo?.palm?.palmStock || 0) + hourDifference,
              palmUpdatedAt: new Date(
                getPalmUpdatedTime.getTime() + hourDifference * hourInMilliseconds,
              ),
            },
          },
        },
      })
      const gamificationStocks = {
        palmStock: updatedLearnerInfo.gamificationStock.palm,
        dateStock: updatedLearnerInfo.gamificationStock.dateStock,
        injazStock: updatedLearnerInfo.gamificationStock.injazStock,
      }

      return Response.json(gamificationStocks)
    } catch (error) {
      console.error(`Something went wrong ${error}`)
      return Response.json({ error: 'Failed to fetch gamification stock' }, { status: 500 })
    }
  }
  // 4. Return Current Stock if NO update was needed (hourDifference < 1)
  const gamificationStocks = {
    palmStock: learnerStockInfo?.palm || {
      palmStock: 0,
      palmUpdatedAt: new Date(),
    },
    dateStock: learnerStockInfo?.dateStock || 0,
    injazStock: learnerStockInfo?.injazStock || 0,
  }

  // **Returns a Response for the non-updated data**
  return Response.json(gamificationStocks)
}
