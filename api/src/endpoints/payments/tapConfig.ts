import type { PayloadHandler, PayloadRequest } from 'payload'
import { getCurrency, getMerchantId, getPublicKey } from '@/lib/tap/client'

/**
 * GET /api/payments/tap/config
 * Auth: none — these are public identifiers (never the secret key) needed by
 * the frontend to initialize Tap's Checkout/Card SDKs.
 */
export const TapConfig: PayloadHandler = async (req: PayloadRequest) => {
  try {
    return Response.json(
      { publicKey: getPublicKey(), merchantId: getMerchantId(), currency: getCurrency() },
      { status: 200 },
    )
  } catch (err) {
    req.payload.logger.error({ err }, 'TapConfig: Tap is not configured')
    return Response.json({ error: 'Tap Payments is not configured' }, { status: 500 })
  }
}
