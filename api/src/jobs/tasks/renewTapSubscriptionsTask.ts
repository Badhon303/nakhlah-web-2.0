import type { Payload, TaskConfig } from 'payload'
import type { UserSubscription } from '@/payload-types'
import { createCharge, createTokenFromSavedCard, getCurrency } from '@/lib/tap/client'
import { sendSubscriptionRenewedEmail } from '@/lib/payments/sendSubscriptionEmails'

/** Advance `from` by one billing interval. */
const addInterval = (from: Date, interval: 'month' | 'year'): Date => {
  const next = new Date(from)
  if (interval === 'year') next.setFullYear(next.getFullYear() + 1)
  else next.setMonth(next.getMonth() + 1)
  return next
}

const renewOne = async (payload: Payload, sub: UserSubscription): Promise<void> => {
  const userId = typeof sub.user === 'object' ? sub.user.id : sub.user
  const plan =
    typeof sub.plan === 'object'
      ? sub.plan
      : await payload.findByID({
          collection: 'subscription-plans',
          id: sub.plan,
          depth: 0,
          overrideAccess: true,
        })

  if (!sub.tapCardId || !sub.tapCustomerId || !sub.tapPaymentAgreementId) {
    throw new Error(`Tap subscription ${sub.id} is missing saved-card details`)
  }

  const token = await createTokenFromSavedCard({
    cardId: sub.tapCardId,
    customerId: sub.tapCustomerId,
  })

  const charge = await createCharge({
    amount: plan.price,
    currency: getCurrency(),
    customerInitiated: false,
    saveCard: false,
    threeDSecure: false,
    description: `${plan.name} subscription renewal`,
    customer: { id: sub.tapCustomerId },
    source: { id: token.id },
    paymentAgreementId: sub.tapPaymentAgreementId,
    orderReference: `sub-renewal:${userId}:${plan.id}`,
    postUrl:
      process.env.TAP_WEBHOOK_URL ||
      `${process.env.PUBLIC_SERVER_URL || ''}/api/payments/tap/webhook`,
  })

  if (charge.status !== 'CAPTURED') {
    throw new Error(
      `Renewal charge ${charge.id} for subscription ${sub.id} was not captured (status: ${charge.status})`,
    )
  }

  const currentPeriodStart = new Date().toISOString()
  const currentPeriodEnd = addInterval(new Date(), plan.interval).toISOString()

  await payload.update({
    collection: 'user-subscriptions',
    id: sub.id,
    data: { status: 'active', currentPeriodStart, currentPeriodEnd },
    overrideAccess: true,
  })

  await sendSubscriptionRenewedEmail(payload, String(userId), {
    planName: plan.name,
    interval: plan.interval,
    price: plan.price,
    currentPeriodEnd,
    receipt: {
      receiptNumber: charge.id,
      paidAt: currentPeriodStart,
      paymentMethod: 'Tap Payments',
      currency: charge.currency,
      items: [
        {
          description: `${plan.name} subscription renewal (1 ${plan.interval})`,
          amount: plan.price,
        },
      ],
    },
  })
}

/**
 * Runs daily (see the `schedule` below + the `tap-renewals` `autoRun` entry
 * in payload.config.ts). Tap has no subscription object of its own, so this
 * task is the thing that actually re-bills Tap-sourced subscriptions:
 *
 *   1. Expires subscriptions that are `cancelAtPeriodEnd` and past their
 *      `currentPeriodEnd` (mirrors PayPal's `EXPIRED` webhook).
 *   2. For subscriptions due for renewal, exchanges the saved card for a
 *      fresh one-time token and fires a merchant-initiated (non-3DS) charge
 *      using the stored `payment_agreement.id`. Success advances the period;
 *      failure marks the subscription `past_due` for the next run to retry.
 */
export const renewTapSubscriptionsTask: TaskConfig<'renewTapSubscriptions'> = {
  slug: 'renewTapSubscriptions',
  label: 'Renew due Tap subscriptions',
  schedule: [{ cron: '0 3 * * *', queue: 'tap-renewals' }],
  retries: { attempts: 1 },
  inputSchema: [],
  handler: async ({ req }) => {
    const { payload } = req
    const nowIso = new Date().toISOString()

    // 1. Expire subscriptions past their cancel-at-period-end date.
    const toExpire = await payload.find({
      collection: 'user-subscriptions',
      where: {
        source: { equals: 'tap' },
        cancelAtPeriodEnd: { equals: true },
        status: { not_equals: 'expired' },
        currentPeriodEnd: { less_than_equal: nowIso },
      },
      depth: 0,
      limit: 200,
      overrideAccess: true,
    })

    for (const sub of toExpire.docs) {
      try {
        await payload.update({
          collection: 'user-subscriptions',
          id: sub.id,
          data: { status: 'expired' },
          overrideAccess: true,
        })
        const userId = typeof sub.user === 'object' ? (sub.user as { id: string }).id : sub.user
        if (userId) {
          const profileResult = await payload.find({
            collection: 'user-profile',
            where: { user: { equals: userId } },
            limit: 1,
            depth: 0,
            overrideAccess: true,
          })
          if (profileResult.docs[0]) {
            await payload.update({
              collection: 'user-profile',
              id: profileResult.docs[0].id,
              data: { isSubscribed: false },
              overrideAccess: true,
            })
          }
        }
      } catch (err) {
        payload.logger.error(
          { err, subscriptionId: sub.id },
          'renewTapSubscriptions: expire failed',
        )
      }
    }

    // 2. Renew subscriptions due for their next period (active or previously
    //    past_due, retried on the next daily run).
    const due = await payload.find({
      collection: 'user-subscriptions',
      where: {
        source: { equals: 'tap' },
        cancelAtPeriodEnd: { equals: false },
        status: { in: ['active', 'past_due'] },
        currentPeriodEnd: { less_than_equal: nowIso },
      },
      depth: 1,
      limit: 200,
      overrideAccess: true,
    })

    for (const sub of due.docs) {
      try {
        await renewOne(payload, sub)
      } catch (err) {
        payload.logger.error(
          { err, subscriptionId: sub.id },
          'renewTapSubscriptions: renewal failed',
        )
        await payload
          .update({
            collection: 'user-subscriptions',
            id: sub.id,
            data: { status: 'past_due' },
            overrideAccess: true,
          })
          .catch(() => {})
      }
    }

    return { output: {} }
  },
}
