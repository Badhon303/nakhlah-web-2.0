import type { Payload } from 'payload'

export const EMAIL_QUEUE = 'emails'

interface QueueEmailArgs {
  to: string
  subject: string
  html: string
}

/**
 * Queues a transactional email for delivery via the Payload jobs queue.
 *
 * If queueing itself fails (e.g. the database is unreachable), we fall back to
 * sending inline so the email is still attempted rather than dropped.
 */
export const queueEmail = async (payload: Payload, args: QueueEmailArgs): Promise<void> => {
  try {
    await payload.jobs.queue({
      task: 'sendEmail',
      queue: EMAIL_QUEUE,
      input: args,
    })
  } catch (err) {
    payload.logger.error({ err, to: args.to }, 'queueEmail: failed to queue, sending inline')

    try {
      await payload.sendEmail(args)
    } catch (sendErr) {
      payload.logger.error({ err: sendErr, to: args.to }, 'queueEmail: inline send also failed')
    }
  }
}
