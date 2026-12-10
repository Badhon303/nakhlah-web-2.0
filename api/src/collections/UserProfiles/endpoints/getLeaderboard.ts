import type { PayloadHandler } from 'payload'

export const GetLeaderboard: PayloadHandler = async (req) => {
  const { payload } = req

  try {
    const result = await payload.db.drizzle.execute(
      `SELECT 
        ROW_NUMBER() OVER (
          ORDER BY 
            CAST(up.gamification_stock->>'injazStock' AS INTEGER) DESC, 
            up.id ASC
        ) as rank,
        up.id, 
        up.full_name as "fullName",
        u.email,
        gm.url as "profilePictureUrl",
        CAST(up.gamification_stock->>'injazStock' AS INTEGER) as "injazCount"
      FROM user_profile up
      LEFT JOIN users u ON up.user_id = u.id
      LEFT JOIN general_media gm ON up.profile_picture_id = gm.id
      ORDER BY "injazCount" DESC, up.id ASC
      LIMIT 20`,
    )

    return Response.json(
      {
        success: true,
        data: result.rows,
      },
      { status: 200 },
    )
  } catch (error: any) {
    payload.logger.error(`Leaderboard SQL Error: ${error.message}`)

    return Response.json(
      {
        success: false,
        message: 'Could not fetch leaderboard ranking.',
      },
      { status: 500 },
    )
  }
}
