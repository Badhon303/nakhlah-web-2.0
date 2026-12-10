import { getLearnerProfile, findNextLessonByOrder } from '../utils/helpers'
import { resolveNewBadges } from '../../Questionnaires/utils/resolveNewBadges'
import { streakHandler } from '../../Questionnaires/utils/streakHandler'
import { calculateDailyChallengeUpdate } from '../../UserProfiles/utils/dailyChallengeUtils'

/**
 * Compare two lesson positions
 * Returns < 0 if a is before b
 * Returns 0 if a is same as b
 * Returns > 0 if a is after b
 */
const compareProgress = (a: any, b: any) => {
  if (a.levelOrder !== b.levelOrder) {
    return a.levelOrder - b.levelOrder
  }
  if (a.unitOrder !== b.unitOrder) {
    return a.unitOrder - b.unitOrder
  }
  if (a.taskOrder !== b.taskOrder) {
    return a.taskOrder - b.taskOrder
  }
  return a.lessonOrder - b.lessonOrder
}

/**
 * GET /api/lessons/make-learner-progress/:lessonId
 *
 * Advances the learner to the next lesson or awards practice rewards.
 * Uses indexed collection queries instead of loading the entire global.
 */
export const MakeLearnerProgressHandler = async (req: any) => {
  try {
    const lessonId = req.routeParams!.lessonId
    if (!lessonId) {
      return Response.json({ error: 'Lesson Id is required' }, { status: 400 })
    }

    // Fetch the lesson directly by ID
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

    // Skip cache: this handler reads gamificationStock as the base of a
    // read-modify-write update, and that field changes too frequently to
    // risk acting on a stale cached value.
    const learner = (await getLearnerProfile(req.payload, req.user.id, {
      skipCache: true,
    })) as any
    if (!learner) {
      return Response.json({ error: 'User profile not found' }, { status: 404 })
    }

    const progress = (learner.currentProgress as any) || {
      levelOrder: 0,
      unitOrder: 0,
      taskOrder: 0,
      lessonOrder: 0,
    }
    const learnerId = learner.id
    const gamificationInfo = await req.payload.findGlobal({ slug: 'gamification' })

    // Determine if this is a completed lesson (practice) or new progression
    const comparison = compareProgress(foundLesson, progress)
    // const isCompletedLesson = comparison < 0 // If it's the current lesson or future, it's progression

    /**
     * Handle streak
     */
    const learnerStreak = await streakHandler(
      req,
      learner.learnerStreak,
      learner.gamificationStock,
      learner.dailyChallengeActivity,
      learnerId,
    )

    if (comparison >= 0) {
      // Progression Mode: Learner is completing the current lesson or attempting to advance

      // 1. Validate requested lesson: Learner can ONLY complete the CURRENT expected lesson
      // We check if the foundLesson is the one the learner is supposed to do.
      // If learner progress says they are at Level 1, Unit 1, Task 1, Lesson 1,
      // they must be completing exactly that.

      if (comparison > 0) {
        // They are trying to complete a FUTURE lesson
        return Response.json(
          {
            error: 'Invalid lesson',
            message: 'You must complete lessons sequentially',
            completed: false,
          },
          { status: 400 },
        )
      }

      // 2. Find NEXT lesson to update learner progress to
      const nextLesson = await findNextLessonByOrder(
        req.payload,
        foundLesson.levelOrder,
        foundLesson.unitOrder,
        foundLesson.taskOrder,
        foundLesson.lessonOrder,
      )

      // 3. Achievement unlock check
      let achievementTitle = ''
      // If the NEXT lesson is in a different unit or level, or if there is no next lesson (course end),
      // we might want to show an achievement for the unit they JUST finished.
      if (
        !nextLesson ||
        nextLesson.unitOrder !== foundLesson.unitOrder ||
        nextLesson.levelOrder !== foundLesson.levelOrder
      ) {
        const unitResult = await req.payload.find({
          collection: 'units',
          where: {
            levelOrder: { equals: foundLesson.levelOrder },
            unitOrder: { equals: foundLesson.unitOrder },
          },
          limit: 1,
          depth: 0,
        })
        achievementTitle = unitResult.docs[0]?.achievementTitle || ''
      }

      // 4. Rewards
      const injazGain = foundLesson.isExam
        ? gamificationInfo.injazGainByCompletingExam
        : gamificationInfo.injazGainByCompletingLesson

      // Daily Challenge Update
      const newDailyActivity = {
        ...learner.dailyChallengeActivity,
        lessonsCompleted: (learner.dailyChallengeActivity?.lessonsCompleted || 0) + 1,
        injazEarned: (learner.dailyChallengeActivity?.injazEarned || 0) + injazGain,
        tasksCompleted:
          (learner.dailyChallengeActivity?.tasksCompleted || 0) +
          (nextLesson && nextLesson.taskOrder !== foundLesson.taskOrder ? 1 : 0),
        examsAttended:
          (learner.dailyChallengeActivity?.examsAttended || 0) + (foundLesson.isExam ? 1 : 0),
        lastChallengeDate: new Date().toISOString().split('T')[0],
      }

      const { updatedChallenges, totalInjazReward } = calculateDailyChallengeUpdate(
        newDailyActivity,
        gamificationInfo.dailyQuest,
      )
      newDailyActivity.lastChallenges = updatedChallenges

      const currentInjaz =
        (learner.gamificationStock?.injazStock || 0) + injazGain + totalInjazReward

      const { newBadges, updatedBadges } = resolveNewBadges({
        injazStock: currentInjaz,
        badgeConfig: gamificationInfo.badges,
        existingBadges: learner.gamificationStock?.badges || [],
      })

      // 5. Update learner
      const updatedLearnerInfo = await req.payload.update({
        collection: 'user-profile',
        id: learnerId,
        data: {
          currentProgress: nextLesson
            ? {
                levelOrder: nextLesson.levelOrder,
                unitOrder: nextLesson.unitOrder,
                taskOrder: nextLesson.taskOrder,
                lessonOrder: nextLesson.lessonOrder,
                achievement: achievementTitle,
              }
            : {
                ...progress,
                achievement: achievementTitle,
              },
          gamificationStock: {
            ...learner.gamificationStock,
            dateStock: foundLesson.isExam
              ? (learner.gamificationStock?.dateStock || 0) +
                gamificationInfo.datesGainByCompletingExam
              : learner.gamificationStock?.dateStock,
            injazStock: currentInjaz,
            badges: newBadges.length > 0 ? updatedBadges : learner.gamificationStock?.badges,
          },
          dailyChallengeActivity: newDailyActivity,
        },
      })

      return Response.json({
        progression: {
          from: progress,
          to: nextLesson
            ? {
                levelOrder: nextLesson.levelOrder,
                unitOrder: nextLesson.unitOrder,
                taskOrder: nextLesson.taskOrder,
                lessonOrder: nextLesson.lessonOrder,
              }
            : null,
          changedLevel: nextLesson?.levelOrder !== progress.levelOrder,
          changedUnit: nextLesson?.unitOrder !== progress.unitOrder,
          changedTask: nextLesson?.taskOrder !== progress.taskOrder,
          achievementTitle,
        },
        streak: learnerStreak || null,
        injazReceived: injazGain,
        datesReceived: foundLesson.isExam ? gamificationInfo.datesGainByCompletingExam : 0,
        dailyQuest: updatedLearnerInfo.dailyChallengeActivity,
        badges: { added: newBadges, total: updatedLearnerInfo.gamificationStock.badges },
        completed: !nextLesson,
      })
    } else {
      // Practice mode: Learner is completing an OLD lesson
      const injazGain = foundLesson.isExam
        ? gamificationInfo.injazGainByPracticingExam
        : gamificationInfo.injazGainByPracticingLesson

      // Daily Challenge Update
      const newDailyActivity = {
        ...learner.dailyChallengeActivity,
        injazEarned: (learner.dailyChallengeActivity?.injazEarned || 0) + injazGain,
        lessonsPracticed: (learner.dailyChallengeActivity?.lessonsPracticed || 0) + 1,
        lastChallengeDate: new Date().toISOString().split('T')[0],
      }

      const { updatedChallenges, totalInjazReward } = calculateDailyChallengeUpdate(
        newDailyActivity,
        gamificationInfo.dailyQuest,
      )
      newDailyActivity.lastChallenges = updatedChallenges

      const currentInjaz =
        (learner.gamificationStock?.injazStock || 0) + injazGain + totalInjazReward

      const { newBadges, updatedBadges } = resolveNewBadges({
        injazStock: currentInjaz,
        badgeConfig: gamificationInfo.badges,
        existingBadges: learner.gamificationStock?.badges || [],
      })

      const updatedLearnerInfo = await req.payload.update({
        collection: 'user-profile',
        id: learnerId,
        data: {
          gamificationStock: {
            ...learner.gamificationStock,
            injazStock: currentInjaz,
            badges: newBadges.length > 0 ? updatedBadges : learner.gamificationStock?.badges,
          },
          dailyChallengeActivity: newDailyActivity,
        },
      })

      return Response.json({
        progression: null,
        streak: learnerStreak || null,
        datesReceived: 0,
        injazReceived: injazGain,
        dailyQuest: updatedLearnerInfo.dailyChallengeActivity,
        badges: { added: newBadges, total: updatedLearnerInfo.gamificationStock.badges },
        practiceMode: true,
      })
    }
  } catch (error) {
    console.error('Error in progress handler:', error)
    return Response.json({ error: 'Failed to process progress' }, { status: 500 })
  }
}
