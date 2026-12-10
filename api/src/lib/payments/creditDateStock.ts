import type { Payload, PayloadRequest } from 'payload'

/**
 * The ONLY function in the payment feature allowed to write to `user-profile`.
 *
 * It increments `gamificationStock.dateStock` by `amount` for the given user,
 * spreading every other key in `gamificationStock` (palm, injazStock, badges, ...)
 * through unchanged. It never reads or writes onboardInfo, currentProgress,
 * learnerStreak, dailyChallengeActivity, openedGiftBoxes, or any other field.
 *
 * Pass `req` (carrying a transactionID) so this update participates in the same
 * Postgres transaction as the date-transactions ledger write.
 *
 * @returns the new dateStock value after crediting.
 */
export const creditDateStock = async ({
  payload,
  userId,
  amount,
  req,
}: {
  payload: Payload
  userId: string
  amount: number
  req?: Partial<PayloadRequest>
}): Promise<number> => {
  if (!Number.isFinite(amount)) {
    throw new Error('creditDateStock: amount must be a finite number')
  }

  // Locate the user's profile by the `user` relationship.
  const profileQuery = await payload.find({
    collection: 'user-profile',
    where: { user: { equals: userId } },
    limit: 1,
    depth: 0,
    req,
    overrideAccess: true,
  })

  let profile = profileQuery.docs[0]

  if (!profile) {
    // Profile doesn't exist yet (e.g. user signed up before profile creation
    // was added to the flow). Create one with collection defaults + the credit.
    const newStock = {
      palm: { palmStock: 5, palmUpdatedAt: new Date().toISOString() },
      dateStock: amount,
      injazStock: 100,
      badges: [],
    }

    await payload.create({
      collection: 'user-profile',
      data: {
        user: userId,
        gamificationStock: newStock,
      },
      req,
      overrideAccess: true,
    })

    return amount
  }

  // Read the current gamificationStock JSON; preserve every untouched key.
  const currentStock = (profile.gamificationStock ?? {}) as Record<string, unknown>
  const currentDateStock = typeof currentStock.dateStock === 'number' ? currentStock.dateStock : 0
  const newDateStock = currentDateStock + amount

  await payload.update({
    collection: 'user-profile',
    id: String(profile.id),
    data: {
      gamificationStock: {
        ...currentStock,
        dateStock: newDateStock,
      },
    },
    req,
    overrideAccess: true,
  })

  return newDateStock
}
