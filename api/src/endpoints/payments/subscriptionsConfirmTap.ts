import type { PayloadHandler, PayloadRequest } from 'payload'
import { retrieveCharge } from '@/lib/tap/client'
import { processTapSubscriptionCharge } from '@/lib/payments/processTapSubscriptionCharge'

/**
 * POST /api/payments/subscriptions/tap/confirm
 * Auth: logged-in user.
 * Body: { chargeId }
 *
 * Called after the user is redirected back from Tap's 3DS challenge.
 * Retrieves the charge, verifies it's CAPTURED and belongs to this user, then
 * creates the `user-subscriptions` doc (idempotent — safe to call more than
 * once). The `/payments/tap/webhook` handler performs the same creation as a
 * backup in case the browser never makes it back here.
 */
export const SubscriptionsConfirmTap: PayloadHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!req.json) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  let chargeId: string | undefined
  try {
    const body = await req.json()
    chargeId = body?.chargeId
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!chargeId) {
    return Response.json({ error: 'chargeId is required' }, { status: 400 })
  }

  let charge
  try {
    charge = await retrieveCharge(chargeId)
  } catch (err) {
    payload.logger.error({ err }, 'SubscriptionsConfirmTap: failed to retrieve Tap charge')
    return Response.json({ error: 'Failed to retrieve charge' }, { status: 502 })
  }

  const [, customUserId] = (charge.reference?.order || '').split(':')
  if (customUserId !== String(user.id)) {
    return Response.json({ error: 'Charge does not belong to this user' }, { status: 403 })
  }

  if (charge.status !== 'CAPTURED') {
    payload.logger.warn(
      { chargeId, status: charge.status, response: charge.response },
      'SubscriptionsConfirmTap: charge did not capture',
    )
    return Response.json(
      {
        error: `Payment not completed (status: ${charge.status})`,
        code: charge.response?.code,
        reason: charge.response?.message,
      },
      { status: 400 },
    )
  }

  try {
    const result = await processTapSubscriptionCharge(payload, charge)

    if (result.alreadyProcessed) {
      return Response.json(
        { message: 'Subscription already active', alreadyProcessed: true },
        { status: 200 },
      )
    }

    return Response.json({ message: 'Subscription activated' }, { status: 200 })
  } catch (err) {
    payload.logger.error(
      { err, chargeId },
      'SubscriptionsConfirmTap: failed to activate subscription',
    )
    return Response.json({ error: 'Failed to activate subscription' }, { status: 500 })
  }
}
