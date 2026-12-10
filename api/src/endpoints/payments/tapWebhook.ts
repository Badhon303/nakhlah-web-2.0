import type { PayloadHandler, PayloadRequest } from 'payload'
import type { TapChargeResult } from '@/lib/tap/client'
import { verifyWebhookSignature } from '@/lib/tap/client'
import { processTapDatesCharge } from '@/lib/payments/processTapDatesCharge'
import { processTapSubscriptionCharge } from '@/lib/payments/processTapSubscriptionCharge'

/**
 * POST /api/payments/tap/webhook
 * Auth: Tap (`hashstring` header, HMAC-SHA256 signed with the secret key).
 *
 * Tap posts the charge object to this URL (set as `post.url` on every
 * charge) whenever a charge reaches a final captured/failed state. This is
 * the backup path for both Dates purchases and subscription activation — the
 * primary path is the user's browser calling the confirm endpoints right
 * after the 3DS redirect, but Tap explicitly recommends the webhook in case
 * the browser never makes it back (closed tab, lost connection, etc).
 *
 * Both `processTapDatesCharge` and `processTapSubscriptionCharge` are
 * idempotent, so it's safe for this webhook and the confirm endpoints to
 * race or both fire for the same charge.
 */
export const TapWebhook: PayloadHandler = async (req: PayloadRequest) => {
  const { payload } = req

  if (!req.text) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  const rawBody = await req.text()
  let charge: TapChargeResult
  try {
    charge = JSON.parse(rawBody)
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const hashstring = req.headers.get('hashstring')
  const verified = verifyWebhookSignature(charge, hashstring)

  let logId: string | number | undefined
  try {
    const log = await payload.create({
      collection: 'webhook-logs',
      data: {
        source: 'tap',
        eventType: charge.status,
        eventId: charge.id,
        verified,
        processed: false,
        payload: charge as unknown as Record<string, unknown>,
      },
      overrideAccess: true,
    })
    logId = log.id
  } catch (err) {
    payload.logger.error({ err }, 'TapWebhook: failed to write webhook log')
  }

  if (!verified) {
    return Response.json({ error: 'Webhook signature verification failed' }, { status: 400 })
  }

  try {
    await processCharge(payload, charge)

    if (logId !== undefined) {
      await payload.update({
        collection: 'webhook-logs',
        id: logId,
        data: { processed: true },
        overrideAccess: true,
      })
    }
  } catch (err) {
    payload.logger.error({ err, chargeId: charge.id }, 'TapWebhook: processing failed')
    if (logId !== undefined) {
      await payload.update({
        collection: 'webhook-logs',
        id: logId,
        data: { error: err instanceof Error ? err.message : String(err) },
        overrideAccess: true,
      })
    }
    // Still return 200 so Tap does not retry a logged failure we can inspect;
    // the confirm-endpoint path (or manual reconciliation) can pick it up.
    return Response.json({ received: true, processed: false }, { status: 200 })
  }

  return Response.json({ received: true }, { status: 200 })
}

const processCharge = async (
  payload: PayloadRequest['payload'],
  charge: TapChargeResult,
): Promise<void> => {
  // INITIATED/ABANDONED charges are never posted per Tap's docs, but guard
  // anyway — only CAPTURED charges should credit/activate anything.
  if (charge.status !== 'CAPTURED') return

  const orderRef = charge.reference?.order || ''
  const kind = orderRef.split(':')[0]

  if (kind === 'dates') {
    await processTapDatesCharge(payload, charge)
    return
  }

  if (kind === 'sub') {
    await processTapSubscriptionCharge(payload, charge)
    return
  }

  // Renewal (merchant-initiated) charges are handled synchronously in
  // renewTapSubscriptionsTask.ts; nothing further to do here for those.
}
