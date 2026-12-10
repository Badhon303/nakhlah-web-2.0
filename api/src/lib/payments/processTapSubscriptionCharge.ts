import type { Payload } from 'payload'
import { retrieveCharge, type TapChargeResult } from '@/lib/tap/client'
import { sendSubscriptionActivatedEmail } from './sendSubscriptionEmails'

/** Advance `from` by one billing interval. */
const addInterval = (from: Date, interval: 'month' | 'year'): Date => {
  const next = new Date(from)
  if (interval === 'year') next.setFullYear(next.getFullYear() + 1)
  else next.setMonth(next.getMonth() + 1)
  return next
}

/** Sync the `isSubscribed` flag on the user's profile. */
const syncIsSubscribed = async (payload: Payload, userId: string, value: boolean) => {
  try {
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
        data: { isSubscribed: value },
        overrideAccess: true,
      })
    }
  } catch (err) {
    payload.logger.error(
      { err },
      `processTapSubscriptionCharge.syncIsSubscribed: failed for user ${userId}`,
    )
  }
}

/**
 * Shared by the subscription confirm endpoint (called right after the user's
 * 3DS redirect back from Tap) and the Tap webhook (backup path). Both call
 * this with the same *first-charge* Tap charge object; it's idempotent per
 * user (a user only ever has one active Tap subscription at a time — enforced
 * in subscriptionsCreateTap.ts before the charge is created).
 *
 * Encodes `reference.order` as `sub:{userId}:{planId}` (set in
 * subscriptionsCreateTap.ts). Unlike PayPal, Tap has no subscription object —
 * this charge merely establishes the saved card + payment agreement that
 * `renewTapSubscriptionsTask` uses for every subsequent period's charge.
 */
export const processTapSubscriptionCharge = async (
  payload: Payload,
  charge: TapChargeResult,
): Promise<{ alreadyProcessed: boolean }> => {
  if (charge.status !== 'CAPTURED') {
    throw new Error(`Tap charge ${charge.id} is not captured (status: ${charge.status})`)
  }

  const orderRef = charge.reference?.order || ''
  const [kind, userId, planId] = orderRef.split(':')
  if (kind !== 'sub' || !userId || !planId) {
    throw new Error(`processTapSubscriptionCharge: unexpected reference.order "${orderRef}"`)
  }

  if (!charge.customer?.id || !charge.card?.id || !charge.payment_agreement?.id) {
    charge = await retrieveCharge(charge.id)
  }

  const tapCustomerId = charge.customer?.id
  const tapCardId = charge.card?.id
  const tapPaymentAgreementId = charge.payment_agreement?.id
  if (!tapCustomerId || !tapCardId || !tapPaymentAgreementId) {
    payload.logger.error(
      {
        chargeId: charge.id,
        customer: charge.customer,
        card: charge.card,
        agreement: charge.payment_agreement,
      },
      'processTapSubscriptionCharge: saved-card details missing from charge',
    )
    throw new Error(
      `processTapSubscriptionCharge: charge ${charge.id} is missing customer/card/payment_agreement — was save_card enabled?`,
    )
  }

  const existing = await payload.find({
    collection: 'user-subscriptions',
    where: {
      user: { equals: userId },
      source: { equals: 'tap' },
      status: { equals: 'active' },
      cancelAtPeriodEnd: { equals: false },
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existing.docs[0]) {
    return { alreadyProcessed: true }
  }

  const plan = await payload.findByID({
    collection: 'subscription-plans',
    id: planId,
    depth: 0,
    overrideAccess: true,
  })
  if (!plan) throw new Error(`processTapSubscriptionCharge: plan ${planId} not found`)

  const currentPeriodStart = new Date().toISOString()
  const currentPeriodEnd = addInterval(new Date(), plan.interval).toISOString()

  await payload.create({
    collection: 'user-subscriptions',
    data: {
      user: userId,
      plan: planId,
      status: 'active',
      source: 'tap',
      tapCustomerId,
      tapCardId,
      tapPaymentAgreementId,
      currentPeriodStart,
      currentPeriodEnd,
      cancelAtPeriodEnd: false,
    },
    overrideAccess: true,
  })

  await syncIsSubscribed(payload, userId, true)

  await sendSubscriptionActivatedEmail(payload, userId, {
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
        { description: `${plan.name} subscription (1 ${plan.interval})`, amount: plan.price },
      ],
    },
  })

  return { alreadyProcessed: false }
}
