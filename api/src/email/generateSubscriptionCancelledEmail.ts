import { generateEmailHTML } from './generateEmailHTML'

interface SubscriptionCancelledEmailArgs {
  planName: string
  interval: 'month' | 'year'
  price: number
  currentPeriodEnd?: string | null
  fullName?: string | null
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

export const generateSubscriptionCancelledEmail = async (
  args: SubscriptionCancelledEmailArgs,
): Promise<string> => {
  const accessEndDate = formatDate(args.currentPeriodEnd)

  const contentParts: string[] = []

  if (args.fullName) {
    contentParts.push(`<p>Hi ${args.fullName},</p>`)
  } else {
    contentParts.push('<p>Hi,</p>')
  }

  contentParts.push(
    `<p>Your subscription has been cancelled. Here's a summary:</p>`,
    `<ul>
      <li><strong>Plan:</strong> ${args.planName}</li>
      <li><strong>Billing:</strong> ${formatPrice(args.price, args.interval)}</li>
      ${
        accessEndDate
          ? `<li><strong>Access until:</strong> ${accessEndDate}</li>`
          : ''
      }
    </ul>`,
  )

  if (accessEndDate) {
    contentParts.push(
      `<p>You'll keep full access to all premium features until <strong>${accessEndDate}</strong>. After that, your subscription will expire and you won't be billed again.</p>`,
    )
  } else {
    contentParts.push(
      '<p>Your subscription has been cancelled and you will not be billed again.</p>',
    )
  }

  contentParts.push(
    `<p>You can resubscribe anytime from your dashboard. We'd love to have you back!</p>`,
  )

  return generateEmailHTML({
    headline: 'Subscription Cancelled',
    content: contentParts.join('\n'),
    cta: {
      buttonLabel: 'Resubscribe',
      url: `${process.env.PUBLIC_SERVER_URL || ''}/pricing`,
    },
  })
}
