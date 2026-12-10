import type { PayloadHandler, PayloadRequest } from 'payload'
import { cancelBillingSubscription, createBillingSubscription } from '@/lib/paypal/client'
import { createCharge, getCurrency } from '@/lib/tap/client'

type PaymentMethod = 'paypal' | 'tap'

const parseTapSource = (rawSource: unknown, customer: TapCustomer, fallback: string): string => {
  if (typeof rawSource === 'string') return rawSource
  if (rawSource && typeof rawSource === 'object') {
    const value = rawSource as {
      id?: string
      phone?: { country_code?: string | number; number?: string | number }
    }
    if (value.phone?.country_code && value.phone?.number) {
      customer.phoneCountryCode ??= value.phone.country_code
      customer.phoneNumber ??= value.phone.number
    }
    return value.id || fallback
  }
  return fallback
}

type TapCustomer = {
  firstName?: string
  lastName?: string
  phoneCountryCode?: string | number
  phoneNumber?: string | number
}

/**
 * POST /api/payments/subscriptions/switch
 * Auth: logged-in user.
 * Body:
 *   { newPlanId, paymentMethod?: 'paypal' | 'tap' }
 *   Tap additionally requires `customer: { phoneCountryCode, phoneNumber }`.
 *
 * `paymentMethod` selects the gateway for the NEW subscription. If omitted,
 * the current subscription's provider is preserved for backwards compatibility.
 * Switching between PayPal and Tap is supported. The old subscription keeps
 * access until its current period ends.
 */
export const SubscriptionsSwitch: PayloadHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  if (!req.json) return Response.json({ error: 'Unsupported request format' }, { status: 400 })

  let newPlanId: string | undefined
  let requestedPaymentMethod: string | undefined
  let tapSource = 'src_card'
  let tapCustomer: TapCustomer = {}

  try {
    const body = await req.json()
    newPlanId = body?.newPlanId
    requestedPaymentMethod = body?.paymentMethod
    tapCustomer = body?.customer || {}
    tapSource = parseTapSource(body?.source, tapCustomer, 'src_card')
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!newPlanId) {
    return Response.json({ error: 'newPlanId is required' }, { status: 400 })
  }

  if (requestedPaymentMethod && !['paypal', 'tap'].includes(requestedPaymentMethod)) {
    return Response.json(
      { error: 'paymentMethod must be either "paypal" or "tap"' },
      { status: 400 },
    )
  }

  let newPlan
  try {
    newPlan = await payload.findByID({
      collection: 'subscription-plans',
      id: newPlanId,
      overrideAccess: true,
    })
  } catch {
    return Response.json({ error: 'Plan not found' }, { status: 404 })
  }

  if (!newPlan || !newPlan.isActive) {
    return Response.json({ error: 'Plan is not available' }, { status: 400 })
  }

  const activeSubs = await payload.find({
    collection: 'user-subscriptions',
    where: {
      user: { equals: user.id },
      status: { equals: 'active' },
    },
    depth: 1,
    limit: 1,
    overrideAccess: true,
  })
  const currentSub = activeSubs.docs[0]

  if (!currentSub) {
    return Response.json(
      { error: 'No active subscription found. Use the create endpoint instead.' },
      { status: 400 },
    )
  }

  if (currentSub.source === 'revenuecat') {
    return Response.json(
      {
        error:
          'This subscription was purchased through the App Store / Google Play. Purchase the new plan in-app to switch.',
        code: 'MANAGE_VIA_STORE',
      },
      { status: 400 },
    )
  }

  const currentPlanId =
    typeof currentSub.plan === 'object' ? (currentSub.plan as { id: string }).id : currentSub.plan
  if (String(currentPlanId) === String(newPlanId)) {
    return Response.json({ error: 'You are already on this plan' }, { status: 400 })
  }

  const paymentMethod = (requestedPaymentMethod || currentSub.source) as PaymentMethod
  if (paymentMethod !== 'paypal' && paymentMethod !== 'tap') {
    return Response.json({ error: 'Unsupported current payment method' }, { status: 400 })
  }

  // Validate the target gateway before cancelling the current subscription.
  if (paymentMethod === 'paypal' && !newPlan.paypalPlanId) {
    return Response.json(
      { error: 'Plan is not yet synced with PayPal. Try again shortly.' },
      { status: 409 },
    )
  }

  if (paymentMethod === 'tap') {
    if (tapSource === 'src_sa.stcpay') {
      return Response.json(
        {
          error: 'STC Pay does not support recurring payments. Use a card-based Tap method.',
          code: 'TAP_RECURRING_UNSUPPORTED',
        },
        { status: 400 },
      )
    }
    if (!tapCustomer.phoneCountryCode || !tapCustomer.phoneNumber) {
      return Response.json(
        {
          error:
            'customer.phoneCountryCode and customer.phoneNumber are required when switching to Tap',
        },
        { status: 400 },
      )
    }
  }

  // Cancel the old provider relationship, then preserve access locally until
  // the old paid period ends. Tap has no remote subscription object.
  try {
    if (currentSub.source === 'paypal') {
      if (!currentSub.paypalSubscriptionId) {
        return Response.json({ error: 'PayPal subscription ID is missing' }, { status: 400 })
      }
      await cancelBillingSubscription(
        currentSub.paypalSubscriptionId,
        'Plan switch requested by user',
      )
    }

    await payload.update({
      collection: 'user-subscriptions',
      id: currentSub.id,
      data: {
        cancelAtPeriodEnd: true,
        cancelledAt: currentSub.cancelledAt || new Date().toISOString(),
      },
      overrideAccess: true,
    })
  } catch (err) {
    payload.logger.error(
      { err, source: currentSub.source },
      'SubscriptionsSwitch: failed to cancel current subscription',
    )
    return Response.json(
      {
        error:
          currentSub.source === 'paypal'
            ? 'Failed to cancel current subscription with PayPal'
            : 'Failed to cancel current subscription',
        reason: err instanceof Error ? err.message : undefined,
      },
      { status: 502 },
    )
  }

  if (paymentMethod === 'paypal') {
    try {
      const subscription = await createBillingSubscription({
        planId: newPlan.paypalPlanId!,
        customId: String(user.id),
        returnUrl: process.env.PAYPAL_SUBSCRIPTION_RETURN_URL,
        cancelUrl: process.env.PAYPAL_SUBSCRIPTION_CANCEL_URL,
      })
      const approvalUrl = subscription.links?.find((link) => link.rel === 'approve')?.href

      return Response.json(
        {
          paymentMethod: 'paypal',
          message: 'Previous subscription cancelled. Complete checkout for the new plan.',
          oldSubscriptionId: currentSub.id,
          newSubscriptionId: subscription.id,
          approvalUrl,
          status: subscription.status,
        },
        { status: 200 },
      )
    } catch (err) {
      payload.logger.error({ err }, 'SubscriptionsSwitch: failed to create new PayPal subscription')
      return Response.json(
        {
          error: 'Old subscription cancelled, but failed to create the new PayPal subscription.',
          oldSubscriptionId: currentSub.id,
          reason: err instanceof Error ? err.message : undefined,
        },
        { status: 502 },
      )
    }
  }

  try {
    const origin =
      process.env.TAP_SUBSCRIPTION_RETURN_URL?.replace(/[?#].*$/, '') ||
      req.headers.get('origin') ||
      req.headers.get('referer')?.replace(/\/[^/]*$/, '') ||
      process.env.PUBLIC_SERVER_URL?.replace(/\/$/, '') ||
      ''

    if (!origin) {
      return Response.json(
        {
          error: 'Old subscription cancelled, but the Tap payment redirect is not configured.',
          oldSubscriptionId: currentSub.id,
        },
        { status: 500 },
      )
    }

    const charge = await createCharge({
      amount: newPlan.price,
      currency: getCurrency(),
      customerInitiated: true,
      saveCard: true,
      threeDSecure: true,
      description: `${newPlan.name} subscription`,
      customer: {
        first_name: tapCustomer.firstName || user.email,
        last_name: tapCustomer.lastName,
        email: user.email,
        phone: {
          country_code: tapCustomer.phoneCountryCode!,
          number: tapCustomer.phoneNumber!,
        },
      },
      source: { id: tapSource },
      orderReference: `sub:${user.id}:${newPlan.id}`,
      postUrl:
        process.env.TAP_WEBHOOK_URL ||
        `${process.env.PUBLIC_SERVER_URL || ''}/api/payments/tap/webhook`,
      redirectUrl:
        process.env.TAP_SUBSCRIPTION_RETURN_URL || `${origin}/subscription/payment-success`,
    })
    const approvalUrl = charge.transaction?.url || charge.redirect?.url

    return Response.json(
      {
        paymentMethod: 'tap',
        message: 'Previous subscription cancelled. Complete checkout for the new plan.',
        oldSubscriptionId: currentSub.id,
        chargeId: charge.id,
        approvalUrl,
        status: charge.status,
      },
      { status: 200 },
    )
  } catch (err) {
    payload.logger.error({ err }, 'SubscriptionsSwitch: failed to create new Tap charge')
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
          oldSubscriptionId: currentSub.id,
        },
        { status: 409 },
      )
    }

    return Response.json(
      {
        error: 'Old subscription cancelled, but failed to create the new Tap subscription.',
        oldSubscriptionId: currentSub.id,
        reason,
      },
      { status: 502 },
    )
  }
}
