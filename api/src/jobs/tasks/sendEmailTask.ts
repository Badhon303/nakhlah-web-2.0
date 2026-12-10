import type { TaskConfig } from 'payload'

/**
 * Generic transactional email task.
 *
 * Emails are queued rather than sent inline so that a transient SMTP failure
 * doesn't silently lose a payment confirmation or receipt — the job is
 * retried with exponential backoff, and a permanently failed job stays in the
 * `payload-jobs` collection for inspection.
 */
export const sendEmailTask: TaskConfig<'sendEmail'> = {
  slug: 'sendEmail',
  label: 'Send transactional email',
  retries: {
    attempts: 5,
    backoff: {
      type: 'exponential',
      delay: 30_000,
    },
  },
  inputSchema: [
    {
      name: 'to',
      type: 'email',
      required: true,
    },
    {
      name: 'subject',
      type: 'text',
      required: true,
    },
    {
      name: 'html',
      type: 'code',
      required: true,
    },
  ],
  handler: async ({ input, req }) => {
    await req.payload.sendEmail({
      to: input.to,
      subject: input.subject,
      html: input.html,
    })

    return { output: {} }
  },
}
