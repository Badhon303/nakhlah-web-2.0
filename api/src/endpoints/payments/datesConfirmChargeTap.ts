import type { PayloadHandler, PayloadRequest } from 'payload'
import { retrieveCharge } from '@/lib/tap/client'
import { processTapDatesCharge } from '@/lib/payments/processTapDatesCharge'

/**
 * POST /api/payments/dates/tap/confirm-charge
 * Auth: logged-in user.
 * Body: { chargeId }
 *
 * Called after the user is redirected back from Tap (3DS or otherwise).
 * Retrieves the charge from Tap, verifies it's CAPTURED and belongs to this
 * user, then credits `gamificationStock.dateStock` (idempotent on the Tap
 * charge id — safe to call more than once). The `/payments/tap/webhook`
 * handler performs the same credit as a backup in case the browser never
 * makes it back here.
 */
export const DatesConfirmChargeTap: PayloadHandler = async (req: PayloadRequest) => {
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
    payload.logger.error({ err }, 'DatesConfirmChargeTap: failed to retrieve Tap charge')
    return Response.json({ error: 'Failed to retrieve charge' }, { status: 502 })
  }

  const [, customUserId] = (charge.reference?.order || '').split(':')
  if (customUserId !== String(user.id)) {
    return Response.json({ error: 'Charge does not belong to this user' }, { status: 403 })
  }

  if (charge.status !== 'CAPTURED') {
    payload.logger.warn(
      { chargeId, status: charge.status, response: charge.response },
      'DatesConfirmChargeTap: charge did not capture',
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
    const result = await processTapDatesCharge(payload, charge, req)

    if (result.alreadyProcessed) {
      return Response.json(
        { message: 'Charge already processed', alreadyProcessed: true },
        { status: 200 },
      )
    }

    return Response.json(
      {
        message: 'Purchase completed',
        creditedDates: result.creditedDates,
        dateStock: result.dateStock,
      },
      { status: 200 },
    )
  } catch (err) {
    payload.logger.error({ err, chargeId }, 'DatesConfirmChargeTap: failed to credit purchase')
    return Response.json({ error: 'Failed to credit purchase' }, { status: 500 })
  }
}
