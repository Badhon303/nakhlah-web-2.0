import { sql } from 'drizzle-orm'

export const getBadges = async (req: any) => {
  try {
    const result = await req.payload.db.drizzle.execute(
      sql`
        SELECT 
          g.*,
          m1.id as m1_id, m1.filename as m1_filename, m1.url as m1_url, m1.mime_type as m1_mime,
          m2.id as m2_id, m2.filename as m2_filename, m2.url as m2_url, m2.mime_type as m2_mime,
          m3.id as m3_id, m3.filename as m3_filename, m3.url as m3_url, m3.mime_type as m3_mime,
          m4.id as m4_id, m4.filename as m4_filename, m4.url as m4_url, m4.mime_type as m4_mime,
          m5.id as m5_id, m5.filename as m5_filename, m5.url as m5_url, m5.mime_type as m5_mime,
          m6.id as m6_id, m6.filename as m6_filename, m6.url as m6_url, m6.mime_type as m6_mime,
          m7.id as m7_id, m7.filename as m7_filename, m7.url as m7_url, m7.mime_type as m7_mime,
          m8.id as m8_id, m8.filename as m8_filename, m8.url as m8_url, m8.mime_type as m8_mime,
          m9.id as m9_id, m9.filename as m9_filename, m9.url as m9_url, m9.mime_type as m9_mime,
          m10.id as m10_id, m10.filename as m10_filename, m10.url as m10_url, m10.mime_type as m10_mime
        FROM gamification g
        LEFT JOIN general_media m1 ON g.badges_the_sweetest_icon_id = m1.id
        LEFT JOIN general_media m2 ON g.badges_best_target_icon_id = m2.id
        LEFT JOIN general_media m3 ON g.badges_compass_smart_icon_id = m3.id
        LEFT JOIN general_media m4 ON g.badges_quiz_king_icon_id = m4.id
        LEFT JOIN general_media m5 ON g.badges_diamond_winner_icon_id = m5.id
        LEFT JOIN general_media m6 ON g.badges_shining_star_icon_id = m6.id
        LEFT JOIN general_media m7 ON g.badges_quick_fixer_icon_id = m7.id
        LEFT JOIN general_media m8 ON g.badges_the_fastest_man_icon_id = m8.id
        LEFT JOIN general_media m9 ON g.badges_smart_learning_icon_id = m9.id
        LEFT JOIN general_media m10 ON g.badges_most_active_icon_id = m10.id
        LIMIT 1;
      `,
    )

    const row = result.rows[0]
    if (!row) return Response.json({ error: 'No data found' }, { status: 404 })

    const formatIcon = (prefix: string) => {
      if (!row[`${prefix}_id`]) return null
      return {
        id: row[`${prefix}_id`],
        filename: row[`${prefix}_filename`],
        url: row[`${prefix}_url`],
        mimeType: row[`${prefix}_mime`],
      }
    }

    const badgesData = {
      theSweetest: {
        name: 'The Sweetest',
        target: row.badges_the_sweetest_target,
        icon: formatIcon('m1'),
      },
      bestTarget: {
        name: 'Best Target',
        target: row.badges_best_target_target,
        icon: formatIcon('m2'),
      },
      compassSmart: {
        name: 'Compass Smart',
        target: row.badges_compass_smart_target,
        icon: formatIcon('m3'),
      },
      quizKing: { name: 'Quiz King', target: row.badges_quiz_king_target, icon: formatIcon('m4') },
      diamondWinner: {
        name: 'Diamond Winner',
        target: row.badges_diamond_winner_target,
        icon: formatIcon('m5'),
      },
      shiningStar: {
        name: 'Shining Star',
        target: row.badges_shining_star_target,
        icon: formatIcon('m6'),
      },
      quickFixer: {
        name: 'Quick Fixer',
        target: row.badges_quick_fixer_target,
        icon: formatIcon('m7'),
      },
      theFastestMan: {
        name: 'The Fastest Man',
        target: row.badges_the_fastest_man_target,
        icon: formatIcon('m8'),
      },
      smartLearning: {
        name: 'Smart Learning',
        target: row.badges_smart_learning_target,
        icon: formatIcon('m9'),
      },
      mostActive: {
        name: 'Most Active',
        target: row.badges_most_active_target,
        icon: formatIcon('m10'),
      },
    }

    return Response.json({ data: badgesData })
  } catch (error: any) {
    console.error('SQL Error in getBadges:', error.message)
    return Response.json({ error: error.message }, { status: 500 })
  }
}
