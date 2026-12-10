import { resolveNewBadges } from '../utils/resolveNewBadges'
import { streakHandler } from '../utils/streakHandler'
import { findNextLessonByOrder } from '../../LearningPath/utils/helpers'
import { calculateDailyChallengeUpdate } from '../../UserProfiles/utils/dailyChallengeUtils'

export const FullMarksHandler = async (req: any) => {
  try {
    const lessonId = req.routeParams!.lessonId

    if (!lessonId) {
      return Response.json({ error: 'Lesson Id is required' }, { status: 400 })
    }

    // 1. Fetch lesson using Payload API (replaces raw SQL against q_lessons)
    let foundLesson: any
    try {
      foundLesson = await req.payload.findByID({
        collection: 'lessons',
        id: lessonId,
        depth: 0,
      })
    } catch {
      return Response.json({ error: 'Lesson Not Found' }, { status: 404 })
    }

    if (!foundLesson) {
      return Response.json({ error: 'Lesson Not Found' }, { status: 404 })
    }

    const lessonLevelOrder = Number(foundLesson.levelOrder)
    const lessonUnitOrder = Number(foundLesson.unitOrder)
    const lessonTaskOrder = Number(foundLesson.taskOrder)
    const lessonLessonOrder = Number(foundLesson.lessonOrder)

    // 2. Fetch learner profile
    const learnerInfo = await req.payload.find({
      collection: 'user-profile',
      where: { 'user.id': { equals: req.user.id } },
    })

    if (!learnerInfo || learnerInfo.totalDocs === 0) {
      return Response.json({ error: 'User profile not found' }, { status: 404 })
    }

    const learner = learnerInfo.docs[0] as any
    const learnerId = learner.id
    const learnerStreakInfo = learner.learnerStreak
    const learnerGamificationStockInfo = learner.gamificationStock
    const learnerDailyQuest = learner.dailyChallengeActivity
    const learnerProgressInfo = (learner.currentProgress as any) || {
      levelOrder: 0,
      unitOrder: 0,
      taskOrder: 0,
      lessonOrder: 0,
    }
    const currentLevelOrder = learnerProgressInfo.levelOrder
    const currentUnitOrder = learnerProgressInfo.unitOrder
    const currentTaskOrder = learnerProgressInfo.taskOrder
    const currentLessonOrder = learnerProgressInfo.lessonOrder

    // 3. STRICT SEQUENCE CHECK
    const isExactNextLesson =
      lessonLevelOrder === currentLevelOrder &&
      lessonUnitOrder === currentUnitOrder &&
      lessonTaskOrder === currentTaskOrder &&
      lessonLessonOrder === currentLessonOrder

    if (!isExactNextLesson) {
      return Response.json({ error: 'Please maintain the sequence' }, { status: 400 })
    }

    // 4. Find next lesson using indexed collection queries (replaces Questionnaires global)
    const nextLesson = await findNextLessonByOrder(
      req.payload,
      currentLevelOrder,
      currentUnitOrder,
      currentTaskOrder,
      currentLessonOrder,
    )

    if (!nextLesson) {
      return Response.json({ message: 'Course fully completed!', completed: true })
    }

    const learnerStreak = await streakHandler(
      req,
      learnerStreakInfo,
      learnerGamificationStockInfo,
      learnerDailyQuest,
      learnerId,
    )

    // 5. Achievement Check (replaces raw SQL against q_units)
    let achievementTitle = ''
    if (nextLesson.unitOrder !== currentUnitOrder) {
      const unitResult = await req.payload.find({
        collection: 'units',
        where: {
          levelOrder: { equals: currentLevelOrder },
          unitOrder: { equals: currentUnitOrder },
        },
        limit: 1,
        depth: 0,
      })
      achievementTitle = unitResult.docs[0]?.achievementTitle || ''
    }

    // 6. Rewards Logic
    const gamificationInfo = await req.payload.findGlobal({ slug: 'gamification' })
    const injazToAdd = gamificationInfo.injazGainByFullMarks

    const injazGain = foundLesson.isExam
      ? gamificationInfo.injazGainByCompletingExam
      : gamificationInfo.injazGainByCompletingLesson

    const totalInjaz = (learnerGamificationStockInfo?.injazStock || 0) + injazToAdd + injazGain

    const { newBadges, updatedBadges } = resolveNewBadges({
      injazStock: totalInjaz,
      badgeConfig: gamificationInfo.badges,
      existingBadges: learnerGamificationStockInfo?.badges || [],
    })

    // 7. Final Update
    const newDailyActivity = {
      ...learnerDailyQuest,
      lessonsCompleted: (learnerDailyQuest?.lessonsCompleted || 0) + 1,
      injazEarned: (learnerDailyQuest?.injazEarned || 0) + injazGain,
      tasksCompleted:
        (learnerDailyQuest?.tasksCompleted || 0) +
        (nextLesson.taskOrder !== currentTaskOrder ? 1 : 0),
      examsAttended: (learnerDailyQuest?.examsAttended || 0) + (foundLesson.isExam ? 1 : 0),
      lastChallengeDate: new Date().toISOString().split('T')[0],
    }

    const { updatedChallenges, totalInjazReward } = calculateDailyChallengeUpdate(
      newDailyActivity,
      gamificationInfo.dailyQuest
    )
    newDailyActivity.lastChallenges = updatedChallenges

    const finalInjaz = totalInjaz + totalInjazReward

    const { newBadges: finalBadges, updatedBadges: finalUpdatedBadges } = resolveNewBadges({
      injazStock: finalInjaz,
      badgeConfig: gamificationInfo.badges,
      existingBadges: learnerGamificationStockInfo?.badges || [],
    })

    const updatedLearnerInfo = await req.payload.update({
      collection: 'user-profile',
      id: learnerId,
      data: {
        currentProgress: {
          levelOrder: nextLesson.levelOrder,
          unitOrder: nextLesson.unitOrder,
          taskOrder: nextLesson.taskOrder,
          lessonOrder: nextLesson.lessonOrder,
          achievement: achievementTitle,
        },
        gamificationStock: {
          ...learnerGamificationStockInfo,
          dateStock: foundLesson.isExam
            ? (learnerGamificationStockInfo?.dateStock || 0) +
              gamificationInfo.datesGainByCompletingExam
            : learnerGamificationStockInfo?.dateStock || 0,
          injazStock: finalInjaz,
          badges: finalBadges.length > 0 ? finalUpdatedBadges : learnerGamificationStockInfo?.badges,
        },
        dailyChallengeActivity: newDailyActivity,
      },
    })

    return Response.json({
      progression: {
        from: {
          levelOrder: currentLevelOrder,
          unitOrder: currentUnitOrder,
          taskOrder: currentTaskOrder,
          lessonOrder: currentLessonOrder,
        },
        to: {
          levelOrder: nextLesson.levelOrder,
          unitOrder: nextLesson.unitOrder,
          taskOrder: nextLesson.taskOrder,
          lessonOrder: nextLesson.lessonOrder,
        },
        changedLevel: nextLesson.levelOrder !== currentLevelOrder,
        changedUnit: nextLesson.unitOrder !== currentUnitOrder,
        changedTask: nextLesson.taskOrder !== currentTaskOrder,
        achievementTitle: achievementTitle,
      },
      streak: learnerStreak || null,
      injazReceivedByFullMarks: injazToAdd,
      injazReceived: injazGain,
      datesReceived: foundLesson.isExam ? gamificationInfo.datesGainByCompletingExam : 0,
      dailyQuest: updatedLearnerInfo.dailyChallengeActivity,
      badges: {
        added: finalBadges,
        total: updatedLearnerInfo.gamificationStock.badges,
      },
    })
  } catch (error) {
    console.error(error)
    return Response.json({ error: 'Something went wrong' }, { status: 500 })
  }
}
