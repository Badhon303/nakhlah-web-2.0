import type { PayloadHandler, PayloadRequest } from 'payload'
import { createCharge, getCurrency } from '@/lib/tap/client'

/**
 * POST /api/payments/subscriptions/tap/create
 * Auth: logged-in user.
 * Body: { planId, source?: string, customer: { firstName, lastName, phoneCountryCode, phoneNumber } }
 *
 * Starts a Tap subscription checkout. Tap has no subscription object — this
 * charges the first period immediately with `save_card: true`, which returns
 * a `customer.id` / `card.id` / `payment_agreement.id` triplet used by
 * `renewTapSubscriptionsTask` for every later period. A phone number is
 * required by Tap in order to save the card.
 *
 * `source` defaults to `src_card` — recurring/merchant-initiated renewals are
 * only reliably supported for card-based methods (Tap does document
 * save-card support for mada too). Only override this if you've confirmed
 * with Tap that save-card + recurring works for the method you want.
 *
 * We do NOT create the `user-subscriptions` doc here — that happens only once
 * the charge is confirmed CAPTURED, via `/subscriptions/tap/confirm` (after
 * the user's 3DS redirect) or the Tap webhook (backup path).
 */
export const SubscriptionsCreateTap: PayloadHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!req.json) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  let planId: string | undefined
  let source = 'src_card'
  let customer: {
    firstName?: string
    lastName?: string
    phoneCountryCode?: string | number
    phoneNumber?: string | number
  } = {}
  try {
    const body = await req.json()
    planId = body?.planId
    customer = body?.customer || {}
    source = body?.source || 'src_card'
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!planId) {
    return Response.json({ error: 'planId is required' }, { status: 400 })
  }

  if (!customer.phoneCountryCode || !customer.phoneNumber) {
    return Response.json(
      { error: 'customer.phoneCountryCode and customer.phoneNumber are required to save the card' },
      { status: 400 },
    )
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

  // Prevent duplicate subscriptions — if the user already has an active
  // subscription (any provider), direct them elsewhere.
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
        error: 'You already have an active subscription. Cancel it before starting a new one.',
        code: 'ALREADY_SUBSCRIBED',
      },
      { status: 409 },
    )
  }

  try {
    const origin =
      process.env.TAP_SUBSCRIPTION_RETURN_URL?.replace(/[?#].*$/, '') ||
      req.headers.get('origin') ||
      req.headers.get('referer')?.replace(/\/[^/]*$/, '') ||
      process.env.PUBLIC_SERVER_URL?.replace(/\/$/, '') ||
      ''

    if (!origin) {
      payload.logger.error(
        'SubscriptionsCreateTap: could not resolve a redirect origin — set TAP_SUBSCRIPTION_RETURN_URL or PUBLIC_SERVER_URL',
      )
      return Response.json({ error: 'Payment redirect is not configured' }, { status: 500 })
    }

    const redirectUrl =
      process.env.TAP_SUBSCRIPTION_RETURN_URL || `${origin}/subscription/payment-success`
    const selfProto = req.headers.get('x-forwarded-proto') || 'https'
    const selfHost = req.headers.get('host')
    const postUrl =
      process.env.TAP_WEBHOOK_URL ||
      (selfHost ? `${selfProto}://${selfHost}/api/payments/tap/webhook` : '')

    const charge = await createCharge({
      amount: plan.price,
      currency: getCurrency(),
      customerInitiated: true,
      saveCard: true,
      threeDSecure: true,
      description: `${plan.name} subscription`,
      customer: {
        first_name: customer.firstName || user.email,
        last_name: customer.lastName,
        email: user.email,
        phone: { country_code: customer.phoneCountryCode, number: customer.phoneNumber },
      },
      source: { id: source },
      orderReference: `sub:${user.id}:${plan.id}`,
      postUrl,
      redirectUrl,
    })

    const approvalUrl = charge.transaction?.url || charge.redirect?.url

    return Response.json(
      { chargeId: charge.id, approvalUrl, status: charge.status },
      { status: 200 },
    )
  } catch (err) {
    payload.logger.error({ err }, 'SubscriptionsCreateTap: failed to create Tap charge')
    const reason = err instanceof Error ? err.message : String(err)

    if (
      reason.includes('1108') ||
      reason.toLowerCase().includes('save card features are not enabled')
    ) {
      return Response.json(
        {
          error:
            'Tap recurring subscriptions are not available because Save Card is not enabled for this merchant account.',
          code: 'TAP_SAVE_CARD_NOT_ENABLED',
          action: 'Contact your Tap account manager to enable Save Card features.',
        },
        { status: 409 },
      )
    }

    return Response.json({ error: 'Failed to create subscription', reason }, { status: 502 })
  }
}
