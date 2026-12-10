import type { PayloadHandler, PayloadRequest } from 'payload'
import { getBillingSubscription, verifyWebhookSignature } from '@/lib/paypal/client'
import {
  sendSubscriptionActivatedEmail,
  sendSubscriptionCancelledEmail,
  sendSubscriptionRenewedEmail,
} from '@/lib/payments/sendSubscriptionEmails'

/**
 * POST /api/payments/paypal/webhook
 * Auth: PayPal (signature-verified). The source of truth for subscription state.
 *
 * Verifies the webhook signature, logs every event to `webhook-logs`, then
 * processes subscription lifecycle events idempotently keyed on
 * `paypalSubscriptionId`.
 */

interface PayPalWebhookEvent {
  id?: string
  event_type?: string
  resource?: Record<string, any>
}

const isoOrUndefined = (value?: string): string | undefined =>
  value ? new Date(value).toISOString() : undefined

export const PayPalWebhook: PayloadHandler = async (req: PayloadRequest) => {
  const { payload } = req

  if (!req.text) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  // Read the raw body so we can parse it ourselves for signature verification.
  const rawBody = await req.text()
  let event: PayPalWebhookEvent
  try {
    event = JSON.parse(rawBody)
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const h = req.headers
  const transmissionId = h.get('paypal-transmission-id') || ''
  const transmissionTime = h.get('paypal-transmission-time') || ''
  const certUrl = h.get('paypal-cert-url') || ''
  const authAlgo = h.get('paypal-auth-algo') || ''
  const transmissionSig = h.get('paypal-transmission-sig') || ''

  // Verify the signature with PayPal.
  let verified = false
  try {
    verified = await verifyWebhookSignature({
      transmissionId,
      transmissionTime,
      certUrl,
      authAlgo,
      transmissionSig,
      webhookEvent: event,
    })
  } catch (err) {
    payload.logger.error({ err }, 'PayPalWebhook: signature verification threw')
  }

  // Always log the received event (even when unverified or processing fails).
  let logId: string | number | undefined
  try {
    const log = await payload.create({
      collection: 'webhook-logs',
      data: {
        eventType: event.event_type,
        paypalEventId: event.id,
        verified,
        processed: false,
        payload: event as Record<string, unknown>,
      },
      overrideAccess: true,
    })
    logId = log.id
  } catch (err) {
    payload.logger.error({ err }, 'PayPalWebhook: failed to write webhook log')
  }

  if (!verified) {
    return Response.json({ error: 'Webhook signature verification failed' }, { status: 400 })
  }

  try {
    await processEvent(req, event)

    if (logId !== undefined) {
      await payload.update({
        collection: 'webhook-logs',
        id: logId,
        data: { processed: true },
        overrideAccess: true,
      })
    }
  } catch (err) {
    payload.logger.error({ err, eventType: event.event_type }, 'PayPalWebhook: processing failed')
    if (logId !== undefined) {
      await payload.update({
        collection: 'webhook-logs',
        id: logId,
        data: { error: err instanceof Error ? err.message : String(err) },
        overrideAccess: true,
      })
    }
    // Still return 200 so PayPal does not hammer retries for a logged failure
    // we can inspect; subscription state can be reconciled manually.
    return Response.json({ received: true, processed: false }, { status: 200 })
  }

  return Response.json({ received: true }, { status: 200 })
}

/** Find a local user-subscriptions doc by PayPal subscription id. */
const findLocalSubscription = async (req: PayloadRequest, paypalSubscriptionId: string) => {
  const result = await req.payload.find({
    collection: 'user-subscriptions',
    where: { paypalSubscriptionId: { equals: paypalSubscriptionId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return result.docs[0]
}

/** Sync the `isSubscribed` flag on the user's profile. */
const syncIsSubscribed = async (payload: any, userId: string, value: boolean) => {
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
      `syncIsSubscribed: failed to update isSubscribed for user ${userId}`,
    )
  }
}

const processEvent = async (req: PayloadRequest, event: PayPalWebhookEvent): Promise<void> => {
  const { payload } = req
  const resource = event.resource || {}
  const eventType = event.event_type

  switch (eventType) {
    case 'BILLING.SUBSCRIPTION.ACTIVATED': {
      const paypalSubscriptionId: string | undefined = resource.id
      const paypalPlanId: string | undefined = resource.plan_id
      const userId: string | undefined = resource.custom_id
      if (!paypalSubscriptionId || !userId) return

      // Resolve our internal plan from the PayPal plan id.
      let planId: string | undefined
      if (paypalPlanId) {
        const planQuery = await payload.find({
          collection: 'subscription-plans',
          where: { paypalPlanId: { equals: paypalPlanId } },
          limit: 1,
          depth: 0,
          overrideAccess: true,
        })
        planId = planQuery.docs[0]?.id as string | undefined
      }

      const currentPeriodStart = isoOrUndefined(resource.start_time)
      const currentPeriodEnd = isoOrUndefined(resource.billing_info?.next_billing_time)

      const existing = await findLocalSubscription(req, paypalSubscriptionId)

      if (existing) {
        // Idempotent upsert.
        await payload.update({
          collection: 'user-subscriptions',
          id: existing.id,
          data: {
            status: 'active',
            cancelAtPeriodEnd: false,
            ...(planId ? { plan: planId } : {}),
            currentPeriodStart,
            currentPeriodEnd,
          },
          overrideAccess: true,
        })
      } else {
        if (!planId) {
          throw new Error(
            `ACTIVATED webhook: no local plan for paypalPlanId ${paypalPlanId ?? '(none)'}`,
          )
        }
        await payload.create({
          collection: 'user-subscriptions',
          data: {
            user: userId,
            plan: planId,
            status: 'active',
            source: 'paypal',
            paypalSubscriptionId,
            currentPeriodStart,
            currentPeriodEnd,
            cancelAtPeriodEnd: false,
          },
          overrideAccess: true,
        })
      }
      await syncIsSubscribed(payload, userId, true)

      // Send confirmation email with plan details.
      if (planId) {
        const planDoc = await payload.findByID({
          collection: 'subscription-plans',
          id: planId,
          depth: 0,
          overrideAccess: true,
        })
        if (planDoc) {
          await sendSubscriptionActivatedEmail(payload, userId, {
            planName: planDoc.name,
            interval: planDoc.interval,
            price: planDoc.price,
            currentPeriodEnd,
            receipt: {
              receiptNumber: paypalSubscriptionId,
              paidAt: currentPeriodStart || new Date().toISOString(),
              paymentMethod: 'PayPal',
              items: [
                {
                  description: `${planDoc.name} subscription (1 ${planDoc.interval})`,
                  amount: planDoc.price,
                },
              ],
            },
          })
        }
      }
      return
    }

    case 'BILLING.SUBSCRIPTION.CANCELLED': {
      const paypalSubscriptionId: string | undefined = resource.id
      if (!paypalSubscriptionId) return
      const existing = await findLocalSubscription(req, paypalSubscriptionId)
      if (!existing) return
      // Keep status as-is (active) so the user retains access until the period
      // ends. The EXPIRED webhook will flip status to 'expired' and revoke
      // isSubscribed at that point.
      await payload.update({
        collection: 'user-subscriptions',
        id: existing.id,
        data: {
          cancelAtPeriodEnd: true,
          cancelledAt: existing.cancelledAt || new Date().toISOString(),
        },
        overrideAccess: true,
      })

      // Send cancellation email with access-until date.
      const cancelledUserId =
        typeof existing.user === 'object' ? (existing.user as { id: string }).id : existing.user
      const cancelledPlanDoc = await payload.findByID({
        collection: 'subscription-plans',
        id:
          typeof existing.plan === 'object' ? (existing.plan as { id: string }).id : existing.plan,
        depth: 0,
        overrideAccess: true,
      })
      if (cancelledUserId && cancelledPlanDoc) {
        await sendSubscriptionCancelledEmail(payload, String(cancelledUserId), {
          planName: cancelledPlanDoc.name,
          interval: cancelledPlanDoc.interval,
          price: cancelledPlanDoc.price,
          currentPeriodEnd: existing.currentPeriodEnd,
        })
      }
      return
    }

    case 'BILLING.SUBSCRIPTION.SUSPENDED':
    case 'PAYMENT.SALE.DENIED': {
      // SUSPENDED carries the subscription id on resource.id; PAYMENT.SALE.DENIED
      // carries it on resource.billing_agreement_id.
      const paypalSubscriptionId: string | undefined =
        resource.id && eventType === 'BILLING.SUBSCRIPTION.SUSPENDED'
          ? resource.id
          : resource.billing_agreement_id
      if (!paypalSubscriptionId) return
      const existing = await findLocalSubscription(req, paypalSubscriptionId)
      if (!existing) return
      await payload.update({
        collection: 'user-subscriptions',
        id: existing.id,
        data: { status: 'past_due' },
        overrideAccess: true,
      })
      return
    }

    case 'BILLING.SUBSCRIPTION.UPDATED': {
      // Plan change (tier switch) — update the local plan reference.
      const paypalSubscriptionId: string | undefined = resource.id
      const paypalPlanId: string | undefined = resource.plan_id
      if (!paypalSubscriptionId || !paypalPlanId) return
      const existing = await findLocalSubscription(req, paypalSubscriptionId)
      if (!existing) return
      const planQuery = await payload.find({
        collection: 'subscription-plans',
        where: { paypalPlanId: { equals: paypalPlanId } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      const planId = planQuery.docs[0]?.id as string | undefined
      if (!planId) return
      await payload.update({
        collection: 'user-subscriptions',
        id: existing.id,
        data: { plan: planId },
        overrideAccess: true,
      })
      return
    }

    case 'BILLING.SUBSCRIPTION.EXPIRED': {
      const paypalSubscriptionId: string | undefined = resource.id
      if (!paypalSubscriptionId) return
      const existing = await findLocalSubscription(req, paypalSubscriptionId)
      if (!existing) return
      await payload.update({
        collection: 'user-subscriptions',
        id: existing.id,
        data: { status: 'expired' },
        overrideAccess: true,
      })
      const userId =
        typeof existing.user === 'object' ? (existing.user as { id: string }).id : existing.user
      if (userId) await syncIsSubscribed(payload, String(userId), false)
      return
    }

    case 'PAYMENT.SALE.COMPLETED': {
      // Renewal payment — advance the billing period for the next cycle.
      const paypalSubscriptionId: string | undefined = resource.billing_agreement_id
      if (!paypalSubscriptionId) return
      const existing = await findLocalSubscription(req, paypalSubscriptionId)
      if (!existing) return

      // Fetch authoritative period boundaries from PayPal.
      let nextBillingTime: string | undefined
      try {
        const remote = await getBillingSubscription(paypalSubscriptionId)
        nextBillingTime = isoOrUndefined(remote.billing_info?.next_billing_time)
        await payload.update({
          collection: 'user-subscriptions',
          id: existing.id,
          data: {
            status: existing.status === 'past_due' ? 'active' : existing.status,
            cancelAtPeriodEnd: false,
            currentPeriodStart: isoOrUndefined(remote.billing_info?.last_payment?.time),
            currentPeriodEnd: nextBillingTime,
          },
          overrideAccess: true,
        })
      } catch (err) {
        req.payload.logger.warn({ err }, 'PAYMENT.SALE.COMPLETED: failed to fetch remote sub')
      }

      // Send a receipt for the recurring charge. Without this the user is
      // billed every period with no notification.
      try {
        const renewedUserId =
          typeof existing.user === 'object' ? (existing.user as { id: string }).id : existing.user
        const renewedPlanId =
          typeof existing.plan === 'object' ? (existing.plan as { id: string }).id : existing.plan

        if (renewedUserId && renewedPlanId) {
          const planDoc = await payload.findByID({
            collection: 'subscription-plans',
            id: String(renewedPlanId),
            depth: 0,
            overrideAccess: true,
          })

          if (planDoc) {
            // Prefer the actual amount PayPal charged over the local plan price.
            const chargedAmount = Number(resource.amount?.total ?? planDoc.price)

            await sendSubscriptionRenewedEmail(payload, String(renewedUserId), {
              planName: planDoc.name,
              interval: planDoc.interval,
              price: chargedAmount,
              currentPeriodEnd: nextBillingTime,
              receipt: {
                receiptNumber: resource.id || paypalSubscriptionId,
                paidAt: isoOrUndefined(resource.create_time) || new Date().toISOString(),
                paymentMethod: 'PayPal',
                currency: resource.amount?.currency,
                items: [
                  {
                    description: `${planDoc.name} subscription renewal (1 ${planDoc.interval})`,
                    amount: chargedAmount,
                  },
                ],
              },
            })
          }
        }
      } catch (err) {
        req.payload.logger.error({ err }, 'PAYMENT.SALE.COMPLETED: failed to send renewal receipt')
      }
      return
    }

    default:
      // Unhandled event types are logged but otherwise ignored.
      return
  }
}
