import { sql } from 'drizzle-orm'

/**
 * Extract questions from a lesson document's embedded questions array,
 * formatting them with the relevant answer fields.
 */
export const fetchQuestionsWithAnswers = async (payload: any, lessonId: string) => {
  // Fetch the lesson with depth to populate media uploads in embedded questions
  const lesson = await payload.findByID({
    collection: 'lessons',
    id: lessonId,
    depth: 2, // Try to populate
  })

  if (!lesson || !lesson.questions || lesson.questions.length === 0) {
    return []
  }

  // ── Collect unresolved media IDs ─────────────────────────────
  const unresolvedIds = new Set<string>()

  const collectId = (media: any) => {
    if (!media) return
    if (typeof media === 'string') {
      unresolvedIds.add(media)
    } else if (typeof media === 'object' && media.id && !media.url) {
      unresolvedIds.add(media.id)
    }
  }

  for (const q of lesson.questions) {
    if (q.questionMedia) for (const qm of q.questionMedia) collectId(qm.media)
    if (q.mcqFillBlankAnswer) for (const a of q.mcqFillBlankAnswer) collectId(a.media)
    if (q.pairMatchingAnswer) {
      for (const p of q.pairMatchingAnswer) {
        collectId(p.leftMedia)
        collectId(p.rightMedia)
      }
    }
  }

  // ── Resolve missing media ───────────────────────────────────
  const mediaMap = new Map<string, any>()

  if (unresolvedIds.size > 0) {
    // 1. Try batch resolve from questionnaires-media first
    try {
      const ids = [...unresolvedIds]
      const result = await (payload as any).db.drizzle.execute(
        sql`SELECT * FROM questionnaires_media WHERE id = ANY(${ids})`,
      )
      for (const row of (result as any).rows) {
        mediaMap.set(row.id, {
          id: row.id,
          alt: row.alt ?? null,
          updatedAt: row.updated_at,
          createdAt: row.created_at,
          url: row.url ?? `/api/questionnaires-media/file/${row.filename}`,
          thumbnailURL: row.thumbnail_u_r_l ?? null,
          filename: row.filename,
          mimeType: row.mime_type ?? null,
          filesize: row.filesize ? Number(row.filesize) : null,
          width: row.width ? Number(row.width) : null,
          height: row.height ? Number(row.height) : null,
          focalX: row.focal_x ? Number(row.focal_x) : null,
          focalY: row.focal_y ? Number(row.focal_y) : null,
        })
      }
    } catch (e) {
      console.error('Batch resolution failed, falling back to sequential findByID')
    }

    // 2. For any remaining string IDs, try findByID (the most reliable but slower method)
    for (const id of unresolvedIds) {
      if (!mediaMap.has(id)) {
        try {
          // Try questionnaires-media
          let media = await payload.findByID({
            collection: 'questionnaires-media',
            id,
            depth: 0,
          })
          if (!media) {
            // Try general-media as a last resort
            media = await payload.findByID({
              collection: 'general-media',
              id,
              depth: 0,
            })
          }
          if (media) mediaMap.set(id, media)
        } catch (err) {
          // Ignore errors for individual IDs
        }
      }
    }
  }

  const resolveMedia = (media: any) => {
    if (!media) return media
    const id = typeof media === 'string' ? media : media.id
    if (id && mediaMap.has(id)) return mediaMap.get(id)
    return media
  }

  return lesson.questions.map((q: any) => {
    const result: any = {
      id: q.id,
      questionType: q.questionType,
      questionTitle: q.questionTitle,
      questionMedia: (q.questionMedia || []).map((qm: any) => ({
        id: qm.id,
        mediaType: qm.mediaType,
        media: resolveMedia(qm.media),
        mediaUrl: qm.mediaUrl ?? qm.media_url,
      })),
    }

    switch (q.questionType) {
      case 'learn':
        result.learnAnswer = q.learnAnswer
        break
      case 'true_false':
        result.trueFalseAnswer = q.trueFalseAnswer
        break
      case 'mcq':
      case 'fill_blank':
        result.answers = (q.mcqFillBlankAnswer || []).map((a: any) => ({
          id: a.id,
          title: a.title,
          isCorrect: a.isCorrect ?? a.is_correct,
          mediaType: a.mediaType ?? a.media_type,
          media: resolveMedia(a.media),
          mediaUrl: a.mediaUrl ?? a.media_url,
        }))
        break
      case 'pair_matching':
        result.answers = (q.pairMatchingAnswer || []).map((a: any) => ({
          id: a.id,
          leftTitle: a.leftTitle ?? a.left_title,
          RightTitle: a.RightTitle ?? a.right_title,
          leftMediaType: a.leftMediaType ?? a.left_media_type,
          leftMedia: resolveMedia(a.leftMedia ?? a.left_media),
          leftMediaUrl: a.leftMediaUrl ?? a.left_media_url,
          rightMediaType: a.rightMediaType ?? a.right_media_type,
          rightMedia: resolveMedia(a.rightMedia ?? a.right_media),
          rightMediaUrl: a.rightMediaUrl ?? a.right_media_url,
        }))
        break
      case 'word_making':
      case 'sentence_making':
        result.answers = (q.sentenceWordMakingAnswer || []).map((a: any) => ({
          id: a.id,
          title: a.title,
          orderNumber: a.orderNumber ?? a.order_number,
        }))
        break
    }
    return result
  })
}
