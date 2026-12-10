import { resolveNewBadges } from '../utils/resolveNewBadges'
import { calculateDailyChallengeUpdate } from '../../UserProfiles/utils/dailyChallengeUtils'

export const GiftBoxHandler = async (req: any) => {
  const taskId = req.routeParams!.taskId
  if (!taskId) {
    return Response.json({ error: 'Task Id is required' }, { status: 400 })
  }

  // 1. Fetch Task Info using Payload API (replaces raw SQL against q_tasks)
  let taskInfoData: any
  try {
    taskInfoData = await req.payload.findByID({
      collection: 'tasks',
      id: taskId,
      depth: 0,
    })
  } catch {
    return Response.json({ error: 'Task not found' }, { status: 404 })
  }

  if (!taskInfoData) {
    return Response.json({ error: 'Task not found' }, { status: 404 })
  }
  if (!taskInfoData.isGiftBox) {
    return Response.json({ error: 'This task is not a gift box' }, { status: 400 })
  }

  // 2. Fetch Learner Profile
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

  const learnerDoc = learnerInfo.docs[0] as any
  const learnerId = learnerDoc.id
  const openedGiftBoxes = learnerDoc.openedGiftBoxes || [] // Array of IDs

  // 3. Logic Change: Check if already opened
  if (openedGiftBoxes.some((g: any) => g.taskId === taskId)) {
    return Response.json({ error: 'Gift box already opened' }, { status: 400 })
  }

  // 4. Determine if the user has reached this task (canOpenGiftBox)
  const progress = (learnerDoc.currentProgress as any) || {
    levelOrder: 0,
    unitOrder: 0,
    taskOrder: 0,
  }
  const { levelOrder, unitOrder, taskOrder } = progress
  const taskLevelOrder = Number(taskInfoData.levelOrder)
  const taskUnitOrder = Number(taskInfoData.unitOrder)
  const taskTaskOrder = Number(taskInfoData.taskOrder)

  let canOpenGiftBox = false

  if (taskLevelOrder < levelOrder) {
    canOpenGiftBox = true
  } else if (taskLevelOrder === levelOrder) {
    if (taskUnitOrder < unitOrder) {
      canOpenGiftBox = true
    } else if (taskUnitOrder === unitOrder) {
      // User can open if they have at least reached/passed this task order
      canOpenGiftBox = taskTaskOrder <= taskOrder
    }
  }

  if (!canOpenGiftBox) {
    return Response.json({ error: 'You have not reached this gift box yet' }, { status: 403 })
  }

  // 5. Calculate Rewards
  const gamificationInfo = await req.payload.findGlobal({
    slug: 'gamification',
  })

  const { gitBoxMinDate, gitBoxMaxDate, gitBoxMinInjaz, gitBoxMaxInjaz } = gamificationInfo
  // Calculate multiples of 50
  const randomDate =
    Math.floor(
      Math.random() * (Math.floor(gitBoxMaxDate / 50) - Math.ceil(gitBoxMinDate / 50) + 1) +
        Math.ceil(gitBoxMinDate / 50),
    ) * 50
  const randomInjaz =
    Math.floor(
      Math.random() * (Math.floor(gitBoxMaxInjaz / 50) - Math.ceil(gitBoxMinInjaz / 50) + 1) +
        Math.ceil(gitBoxMinInjaz / 50),
    ) * 50

  const { newBadges, updatedBadges } = resolveNewBadges({
    injazStock: (learnerDoc.gamificationStock?.injazStock || 0) + randomInjaz,
    badgeConfig: gamificationInfo.badges,
    existingBadges: learnerDoc.gamificationStock?.badges || [],
  })

  const updatedGiftBoxes = [...openedGiftBoxes, { taskId }]

  // 6. Update Profile: Add rewards AND the taskId to openedGiftBoxes
  const newDailyActivity = {
    ...learnerDoc.dailyChallengeActivity,
    injazEarned: (learnerDoc.dailyChallengeActivity?.injazEarned || 0) + randomInjaz,
    lastChallengeDate: new Date().toISOString().split('T')[0],
  }

  const { updatedChallenges, totalInjazReward } = calculateDailyChallengeUpdate(
    newDailyActivity,
    gamificationInfo.dailyQuest
  )
  newDailyActivity.lastChallenges = updatedChallenges

  const finalInjaz = (learnerDoc.gamificationStock?.injazStock || 0) + randomInjaz + totalInjazReward

  const { newBadges: finalBadges, updatedBadges: finalUpdatedBadges } = resolveNewBadges({
    injazStock: finalInjaz,
    badgeConfig: gamificationInfo.badges,
    existingBadges: learnerDoc.gamificationStock?.badges || [],
  })

  const updatedLearnerInfo = await req.payload.update({
    collection: 'user-profile',
    id: learnerId,
    data: {
      openedGiftBoxes: updatedGiftBoxes, // Append current taskId
      gamificationStock: {
        ...learnerDoc.gamificationStock,
        dateStock: (learnerDoc.gamificationStock?.dateStock || 0) + randomDate,
        injazStock: finalInjaz,
        badges: finalBadges.length > 0 ? finalUpdatedBadges : learnerDoc.gamificationStock?.badges,
      },
      dailyChallengeActivity: newDailyActivity,
    },
  })

  return Response.json({
    dateReceived: randomDate,
    injazReceived: randomInjaz,
    badges: {
      added: finalBadges,
      total: updatedLearnerInfo.gamificationStock.badges,
    },
  })
}
