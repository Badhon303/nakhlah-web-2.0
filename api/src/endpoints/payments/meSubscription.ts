import type { PayloadHandler, PayloadRequest } from 'payload'

/**
 * GET /api/payments/me/subscription
 * Auth: logged-in user.
 *
 * Returns the user's most relevant subscription (active first, else most recent).
 */
export const MeSubscription: PayloadHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const result = await payload.find({
    collection: 'user-subscriptions',
    where: { user: { equals: user.id } },
    sort: '-createdAt',
    depth: 1,
    limit: 50,
    overrideAccess: true,
  })

  if (result.totalDocs === 0) {
    return Response.json({ subscription: null }, { status: 200 })
  }

  const now = new Date()

  // Prefer an active subscription whose period hasn't ended yet.
  const active = result.docs.find((d) => {
    if (d.status !== 'active') return false
    if (!d.currentPeriodEnd) return true
    return new Date(d.currentPeriodEnd) > now
  })

  // Fall back to any active subscription even if period end has passed
  // (the EXPIRED webhook may not have arrived yet).
  const fallbackActive = result.docs.find((d) => d.status === 'active')
  const subscription = active ?? fallbackActive ?? result.docs[0]

  return Response.json({ subscription }, { status: 200 })
}
