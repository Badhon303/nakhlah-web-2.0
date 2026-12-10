import type { CollectionAfterChangeHook } from 'payload'

export const giftBoxLessonHook: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  req,
  operation,
}) => {
  const isNowGiftBox = doc.isGiftBox
  const wasGiftBox = previousDoc?.isGiftBox

  if (operation === 'create' && isNowGiftBox) {
    // Defer until after the current transaction commits
    setImmediate(() => {
      createGiftBoxLesson(req.payload, doc).catch((err) => {
        console.error('[giftBoxLessonHook] deferred lesson creation failed', err?.message)
      })
    })
    return doc
  }

  if (operation === 'update') {
    if (isNowGiftBox && !wasGiftBox) {
      setImmediate(() => {
        handleGiftBoxOn(req.payload, doc).catch((err) => {
          console.error('[giftBoxLessonHook] deferred handleGiftBoxOn failed', err?.message)
        })
      })
    } else if (!isNowGiftBox && wasGiftBox) {
      setImmediate(() => {
        handleGiftBoxOff(req.payload, doc).catch((err) => {
          console.error('[giftBoxLessonHook] deferred handleGiftBoxOff failed', err?.message)
        })
      })
    }
  }

  return doc
}

async function handleGiftBoxOn(payload: any, doc: any) {
  const existing = await payload.find({
    collection: 'lessons',
    where: { task: { equals: doc.id } },
    limit: 1,
    depth: 0,
  })
  if (existing.totalDocs === 0) {
    await createGiftBoxLesson(payload, doc)
  }
}

async function handleGiftBoxOff(payload: any, doc: any) {
  const existing = await payload.find({
    collection: 'lessons',
    where: { task: { equals: doc.id } },
    limit: 100,
    depth: 0,
  })
  for (const lesson of existing.docs) {
    await payload.delete({ collection: 'lessons', id: lesson.id })
  }
}

async function createGiftBoxLesson(payload: any, doc: any) {
  await payload.create({
    collection: 'lessons',
    data: {
      task: doc.id,
      title: `🎁 ${doc.title || 'Gift Box'}`,
      isExam: false,
      levelOrder: doc.levelOrder,
      unitOrder: doc.unitOrder,
      taskOrder: doc.taskOrder,
      lessonOrder: 1,
      questions: [],
    },
  })
}
