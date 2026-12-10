import type { PayloadHandler, PayloadRequest } from 'payload'
import { cancelBillingSubscription } from '@/lib/paypal/client'

/**
 * POST /api/payments/subscriptions/cancel
 * Auth: logged-in user.
 * Body: { subscriptionId }  (internal `user-subscriptions` doc id)
 *
 * Cancel-at-period-end UX: the user keeps access until the paid period runs out.
 * We flag the local doc with cancelAtPeriodEnd + cancelledAt now, but leave
 * status `active` until the BILLING.SUBSCRIPTION.CANCELLED/EXPIRED webhook lands.
 */
export const SubscriptionsCancel: PayloadHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!req.json) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  let subscriptionId: string | undefined
  try {
    const body = await req.json()
    subscriptionId = body?.subscriptionId
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!subscriptionId) {
    return Response.json({ error: 'subscriptionId is required' }, { status: 400 })
  }

  let sub
  try {
    sub = await payload.findByID({
      collection: 'user-subscriptions',
      id: subscriptionId,
      depth: 0,
      overrideAccess: true,
    })
  } catch {
    return Response.json({ error: 'Subscription not found' }, { status: 404 })
  }

  // Verify ownership.
  const ownerId = typeof sub.user === 'object' ? (sub.user as { id: string }).id : sub.user
  if (String(ownerId) !== String(user.id)) {
    return Response.json({ error: 'You do not own this subscription' }, { status: 403 })
  }

  if (sub.status !== 'active') {
    return Response.json(
      { error: `Subscription is not active (status: ${sub.status})` },
      { status: 400 },
    )
  }

  // RevenueCat-sourced subscriptions (native App Store/Google Play, or the
  // RevenueCat Test Store) can't be cancelled through our backend — the store
  // owns the billing relationship. Direct the user to manage/cancel it from
  // their device; our `user-subscriptions` record will update automatically
  // once RevenueCat's CANCELLATION/EXPIRATION webhook lands.
  if (sub.source === 'revenuecat') {
    return Response.json(
      {
        error:
          'This subscription was purchased through the App Store / Google Play. Please manage or cancel it from your device subscription settings.',
        code: 'MANAGE_VIA_STORE',
      },
      { status: 400 },
    )
  }

  // Tap has no remote subscription object to cancel — cancellation is purely
  // local: renewTapSubscriptionsTask simply stops re-charging the saved card
  // once `cancelAtPeriodEnd` is set, and expires the record once the period
  // ends.
  if (sub.source === 'tap') {
    const updated = await payload.update({
      collection: 'user-subscriptions',
      id: subscriptionId,
      data: {
        cancelAtPeriodEnd: true,
        cancelledAt: new Date().toISOString(),
      },
      overrideAccess: true,
    })

    return Response.json(
      {
        message: 'Subscription will be cancelled at the end of the current period',
        cancelAtPeriodEnd: true,
        currentPeriodEnd: updated.currentPeriodEnd,
      },
      { status: 200 },
    )
  }

  if (!sub.paypalSubscriptionId) {
    return Response.json({ error: 'PayPal subscription ID is missing' }, { status: 400 })
  }

  try {
    await cancelBillingSubscription(sub.paypalSubscriptionId, 'Cancelled by user')
  } catch (err) {
    payload.logger.error({ err }, 'SubscriptionsCancel: PayPal cancel failed')
    return Response.json({ error: 'Failed to cancel subscription with PayPal' }, { status: 502 })
  }

  const updated = await payload.update({
    collection: 'user-subscriptions',
    id: subscriptionId,
    data: {
      cancelAtPeriodEnd: true,
      cancelledAt: new Date().toISOString(),
    },
    overrideAccess: true,
  })

  return Response.json(
    {
      message: 'Subscription will be cancelled at the end of the current period',
      cancelAtPeriodEnd: true,
      currentPeriodEnd: updated.currentPeriodEnd,
    },
    { status: 200 },
  )
}
