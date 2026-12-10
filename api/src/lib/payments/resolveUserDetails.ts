import type { Payload } from 'payload'

/** Look up the user's email and fullName from their profile. */
export const resolveUserDetails = async (
  payload: Payload,
  userId: string,
): Promise<{ email: string; fullName?: string | null }> => {
  const user = await payload.findByID({
    collection: 'users',
    id: userId,
    depth: 1,
    overrideAccess: true,
  })

  let fullName: string | null | undefined

  try {
    const profileResult = await payload.find({
      collection: 'user-profile',
      where: { user: { equals: userId } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    fullName = profileResult.docs[0]?.fullName
  } catch {
    // Profile lookup is best-effort — email alone is sufficient.
  }

  return { email: user.email, fullName }
}
