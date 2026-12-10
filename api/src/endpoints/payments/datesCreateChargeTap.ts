import type { PayloadHandler, PayloadRequest } from 'payload'
import { createCharge, getCurrency } from '@/lib/tap/client'

/**
 * POST /api/payments/dates/tap/create-charge
 * Auth: logged-in user.
 * Body: { packageId, source?: string, customer?: { firstName?, lastName?, phoneCountryCode?, phoneNumber? } }
 *
 * Starts a one-time Dates top-up purchase via Tap. The canonical price is
 * always read server-side from `date-packages`; client-supplied amounts are
 * never trusted. Mirrors `datesCreateOrder.ts` (PayPal) — call
 * `/dates/tap/confirm-charge` after the user is redirected back to credit the
 * balance.
 *
 * `source` defaults to `src_all`, which shows every payment method enabled on
 * the Tap merchant dashboard (cards, mada, KNET, Benefit, Apple Pay, etc.).
 * Pass `source: 'src_card'` (or a specific method id, e.g. `src_kw.knet`) to
 * restrict the hosted checkout page to that one.
 */
export const DatesCreateChargeTap: PayloadHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!req.json) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  let packageId: string | undefined
  let source = 'src_all'
  let customer: {
    firstName?: string
    lastName?: string
    phoneCountryCode?: string | number
    phoneNumber?: string | number
  } = {}
  try {
    const body = await req.json()
    packageId = body?.packageId
    customer = body?.customer || {}
    source = body?.source || 'src_all'
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!packageId) {
    return Response.json({ error: 'packageId is required' }, { status: 400 })
  }

  let pkg
  try {
    pkg = await payload.findByID({
      collection: 'date-packages',
      id: packageId,
      overrideAccess: true,
    })
  } catch {
    return Response.json({ error: 'Package not found' }, { status: 404 })
  }

  if (!pkg || !pkg.isActive) {
    return Response.json({ error: 'Package is not available' }, { status: 400 })
  }

  try {
    const origin =
      process.env.TAP_DATES_RETURN_URL?.replace(/[?#].*$/, '') ||
      req.headers.get('origin') ||
      req.headers.get('referer')?.replace(/\/[^/]*$/, '') ||
      process.env.PUBLIC_SERVER_URL?.replace(/\/$/, '') ||
      ''

    if (!origin) {
      payload.logger.error(
        'DatesCreateChargeTap: could not resolve a redirect origin — set TAP_DATES_RETURN_URL or PUBLIC_SERVER_URL',
      )
      return Response.json({ error: 'Payment redirect is not configured' }, { status: 500 })
    }

    const redirectUrl = `${origin}/dates/payment-success`
    const selfProto = req.headers.get('x-forwarded-proto') || 'https'
    const selfHost = req.headers.get('host')
    const postUrl =
      process.env.TAP_WEBHOOK_URL ||
      (selfHost ? `${selfProto}://${selfHost}/api/payments/tap/webhook` : '')

    const charge = await createCharge({
      amount: pkg.price,
      currency: getCurrency(),
      customerInitiated: true,
      saveCard: false,
      threeDSecure: true,
      description: pkg.name,
      customer: {
        first_name: customer.firstName || user.email,
        last_name: customer.lastName,
        email: user.email,
        ...(customer.phoneCountryCode && customer.phoneNumber
          ? { phone: { country_code: customer.phoneCountryCode, number: customer.phoneNumber } }
          : {}),
      },
      source: { id: source },
      orderReference: `dates:${user.id}:${pkg.id}`,
      postUrl,
      redirectUrl,
    })

    const approvalUrl = charge.transaction?.url || charge.redirect?.url

    return Response.json(
      { chargeId: charge.id, status: charge.status, approvalUrl },
      { status: 200 },
    )
  } catch (err) {
    payload.logger.error({ err }, 'DatesCreateChargeTap: failed to create Tap charge')
    return Response.json({ error: 'Failed to create charge' }, { status: 502 })
  }
}
