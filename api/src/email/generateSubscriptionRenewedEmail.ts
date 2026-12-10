import { generateEmailHTML } from './generateEmailHTML'
import { renderReceiptBlock, formatReceiptDate, type ReceiptDetails } from './receiptBlock'

interface SubscriptionRenewedEmailArgs {
  planName: string
  interval: 'month' | 'year'
  currentPeriodEnd?: string | null
  fullName?: string | null
  receipt: ReceiptDetails
}

export const generateSubscriptionRenewedEmail = async (
  args: SubscriptionRenewedEmailArgs,
): Promise<string> => {
  const nextBillingDate = args.currentPeriodEnd ? formatReceiptDate(args.currentPeriodEnd) : null

  const contentParts: string[] = [
    args.fullName ? `<p>Hi ${args.fullName},</p>` : '<p>Hi,</p>',
    `<p>Your <strong>${args.planName}</strong> subscription has renewed for another ${args.interval}, and your payment was received.</p>`,
    renderReceiptBlock(args.receipt),
  ]

  if (nextBillingDate) {
    contentParts.push(
      `<p>Your next billing date is <strong>${nextBillingDate}</strong>. You can cancel anytime from your account settings.</p>`,
    )
  }

  return generateEmailHTML({
    headline: 'Subscription Renewed',
    content: contentParts.join('\n'),
    cta: {
      buttonLabel: 'Go to Dashboard',
      url: `${process.env.PUBLIC_SERVER_URL || ''}/dashboard`,
    },
  })
}
