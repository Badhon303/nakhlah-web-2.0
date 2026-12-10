import { generateEmailHTML } from './generateEmailHTML'
import { renderReceiptBlock, type ReceiptDetails } from './receiptBlock'

interface SubscriptionActivatedEmailArgs {
  planName: string
  interval: 'month' | 'year'
  price: number
  currentPeriodEnd?: string | null
  fullName?: string | null
  receipt?: ReceiptDetails
}

const formatPrice = (price: number, interval: 'month' | 'year') =>
  `$${price.toFixed(2)} / ${interval === 'month' ? 'month' : 'year'}`

const formatDate = (date?: string | null) => {
  if (!date) return null
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export const generateSubscriptionActivatedEmail = async (
  args: SubscriptionActivatedEmailArgs,
): Promise<string> => {
  const renewalDate = formatDate(args.currentPeriodEnd)

  const contentParts: string[] = []

  if (args.fullName) {
    contentParts.push(`<p>Hi ${args.fullName},</p>`)
  } else {
    contentParts.push('<p>Hi,</p>')
  }

  contentParts.push(
    `<p>Your subscription is now active. Here are the details:</p>`,
    `<ul>
      <li><strong>Plan:</strong> ${args.planName}</li>
      <li><strong>Billing:</strong> ${formatPrice(args.price, args.interval)}</li>
      ${renewalDate ? `<li><strong>Next billing date:</strong> ${renewalDate}</li>` : ''}
    </ul>`,
    `<p>You now have full access to all premium features. Your subscription will renew automatically${
      renewalDate ? ` on ${renewalDate}` : ''
    } until you cancel.</p>`,
    `<p>If you did not authorize this subscription, please contact our support team immediately.</p>`,
  )

  if (args.receipt) {
    contentParts.push(renderReceiptBlock(args.receipt))
  }

  return generateEmailHTML({
    headline: 'Subscription Activated',
    content: contentParts.join('\n'),
    cta: {
      buttonLabel: 'Go to Dashboard',
      url: `${process.env.PUBLIC_SERVER_URL || ''}/dashboard`,
    },
  })
}
