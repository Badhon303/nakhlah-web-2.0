import type { PayloadHandler, PayloadRequest } from 'payload'
import { createBillingSubscription } from '@/lib/paypal/client'

/**
 * POST /api/payments/subscriptions/create
 * Auth: logged-in user.
 * Body: { planId }
 *
 * Starts a subscription checkout. Returns PayPal's approval URL (and the PayPal
 * subscription id) for the frontend to redirect/render. We do NOT create the
 * `user-subscriptions` doc here — that happens only on the
 * BILLING.SUBSCRIPTION.ACTIVATED webhook, the source of truth.
 */
export const SubscriptionsCreate: PayloadHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!req.json) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  let planId: string | undefined
  try {
    const body = await req.json()
    planId = body?.planId
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!planId) {
    return Response.json({ error: 'planId is required' }, { status: 400 })
  }

  let plan
  try {
    plan = await payload.findByID({
      collection: 'subscription-plans',
      id: planId,
      overrideAccess: true,
    })
  } catch {
    return Response.json({ error: 'Plan not found' }, { status: 404 })
  }

  if (!plan || !plan.isActive) {
    return Response.json({ error: 'Plan is not available' }, { status: 400 })
  }

  if (!plan.paypalPlanId) {
    return Response.json(
      { error: 'Plan is not yet synced with PayPal. Try again shortly.' },
      { status: 409 },
    )
  }

  // Prevent duplicate subscriptions — if the user already has an active
  // subscription, direct them to the switch endpoint instead.
  const existingSubs = await payload.find({
    collection: 'user-subscriptions',
    where: {
      user: { equals: user.id },
      status: { equals: 'active' },
    },
    depth: 0,
    limit: 1,
    overrideAccess: true,
  })

  if (existingSubs.docs[0]) {
    return Response.json(
      {
        error: 'You already have an active subscription. Use the switch endpoint to change plans.',
        code: 'ALREADY_SUBSCRIBED',
        switchEndpoint: '/api/payments/subscriptions/switch',
      },
      { status: 409 },
    )
  }

  try {
    const subscription = await createBillingSubscription({
      planId: plan.paypalPlanId,
      // Encodes our internal user id for webhook reconciliation.
      customId: String(user.id),
      returnUrl: process.env.PAYPAL_SUBSCRIPTION_RETURN_URL,
      cancelUrl: process.env.PAYPAL_SUBSCRIPTION_CANCEL_URL,
    })

    const approvalUrl = subscription.links?.find((l) => l.rel === 'approve')?.href

    return Response.json(
      { subscriptionId: subscription.id, approvalUrl, status: subscription.status },
      { status: 200 },
    )
  } catch (err) {
    payload.logger.error({ err }, 'SubscriptionsCreate: failed to create PayPal subscription')
    return Response.json({ error: 'Failed to create subscription' }, { status: 502 })
  }
}
