import { sql } from 'drizzle-orm'

export const getDailyQuest = async (req: any) => {
  try {
    const result = await req.payload.db.drizzle.execute(
      sql`
        SELECT 
          g.*,
          m1.id as m1_id, m1.filename as m1_filename, m1.url as m1_url,
          m2.id as m2_id, m2.filename as m2_filename, m2.url as m2_url,
          m3.id as m3_id, m3.filename as m3_filename, m3.url as m3_url,
          m4.id as m4_id, m4.filename as m4_filename, m4.url as m4_url,
          m5.id as m5_id, m5.filename as m5_filename, m5.url as m5_url,
          m6.id as m6_id, m6.filename as m6_filename, m6.url as m6_url,
          m7.id as m7_id, m7.filename as m7_filename, m7.url as m7_url,
          m8.id as m8_id, m8.filename as m8_filename, m8.url as m8_url,
          m9.id as m9_id, m9.filename as m9_filename, m9.url as m9_url,
          m10.id as m10_id, m10.filename as m10_filename, m10.url as m10_url
        FROM gamification g
        LEFT JOIN general_media m1 ON g.daily_quest_complete_lessons_today_icon_id = m1.id
        LEFT JOIN general_media m2 ON g.daily_quest_earn_injaz_today_icon_id = m2.id
        LEFT JOIN general_media m3 ON g.daily_quest_practice_lessons_icon_id = m3.id
        LEFT JOIN general_media m4 ON g.daily_quest_complete_tasks_icon_id = m4.id
        LEFT JOIN general_media m5 ON g.daily_quest_attend_exam_icon_id = m5.id
        LEFT JOIN general_media m6 ON g.daily_quest_spend_dates_for_lives_icon_id = m6.id
        LEFT JOIN general_media m7 ON g.daily_quest_spend_minutes_icon_id = m7.id
        LEFT JOIN general_media m8 ON g.daily_quest_lesson_with_no_mistake_icon_id = m8.id
        LEFT JOIN general_media m9 ON g.daily_quest_score_high_points_icon_id = m9.id
        LEFT JOIN general_media m10 ON g.daily_quest_share_the_app_icon_id = m10.id
        LIMIT 1;
      `,
    )

    const row = result.rows[0]
    if (!row) return Response.json({ error: 'No daily quest data found' }, { status: 404 })

    const formatIcon = (prefix: string) => {
      if (!row[`${prefix}_id`]) return null
      return {
        id: row[`${prefix}_id`],
        filename: row[`${prefix}_filename`],
        url: row[`${prefix}_url`],
      }
    }

    const dailyQuestData = {
      completeLessons: {
        name: 'Complete Lessons Today',
        required: row.daily_quest_complete_lessons_today_required,
        reward: row.daily_quest_complete_lessons_today_reward,
        icon: formatIcon('m1'),
      },
      earnInjaz: {
        name: 'Earn Injaz Today',
        required: row.daily_quest_earn_injaz_today_required,
        reward: row.daily_quest_earn_injaz_today_reward,
        icon: formatIcon('m2'),
      },
      practiceLessons: {
        name: 'Practice Lessons',
        required: row.daily_quest_practice_lessons_required,
        reward: row.daily_quest_practice_lessons_reward,
        icon: formatIcon('m3'),
      },
      completeTasks: {
        name: 'Complete Tasks',
        required: row.daily_quest_complete_tasks_required,
        reward: row.daily_quest_complete_tasks_reward,
        icon: formatIcon('m4'),
      },
      attendExam: {
        name: 'Attend Exam',
        required: row.daily_quest_attend_exam_required,
        reward: row.daily_quest_attend_exam_reward,
        icon: formatIcon('m5'),
      },
      spendDates: {
        name: 'Spend Dates for Lives',
        required: row.daily_quest_spend_dates_for_lives_required,
        reward: row.daily_quest_spend_dates_for_lives_reward,
        icon: formatIcon('m6'),
      },
      spendMinutes: {
        name: 'Spend Minutes',
        required: row.daily_quest_spend_minutes_required,
        reward: row.daily_quest_spend_minutes_reward,
        icon: formatIcon('m7'),
      },
      noMistakes: {
        name: 'Lesson with No Mistakes',
        required: row.daily_quest_lesson_with_no_mistake_required,
        reward: row.daily_quest_lesson_with_no_mistake_reward,
        icon: formatIcon('m8'),
      },
      highScore: {
        name: 'Score High Points',
        required: row.daily_quest_score_high_points_required,
        reward: row.daily_quest_score_high_points_reward,
        icon: formatIcon('m9'),
      },
      shareApp: {
        name: 'Share the App',
        required: row.daily_quest_share_the_app_required,
        reward: row.daily_quest_share_the_app_reward,
        icon: formatIcon('m10'),
      },
    }

    return Response.json({ data: dailyQuestData })
  } catch (error: any) {
    console.error('SQL Error in getDailyQuest:', error.message)
    return Response.json({ error: error.message }, { status: 500 })
  }
}
