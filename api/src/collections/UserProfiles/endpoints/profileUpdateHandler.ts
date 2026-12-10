import type { PayloadRequest } from 'payload'

// Define the limit (300KB in bytes)
const MAX_FILE_SIZE = 300 * 1024

export const ProfileUpdateHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const profileQuery = await payload.find({
      collection: 'user-profile',
      where: { user: { equals: user.id } },
      limit: 1,
    })

    if (!profileQuery.docs.length) {
      return Response.json({ error: 'Profile not found' }, { status: 404 })
    }

    const profile = profileQuery.docs[0]
    const contentType = req.headers.get('content-type') ?? ''

    let fullName: string | undefined
    let contactNumber: string | undefined
    let profilePictureId: string | undefined
    let onboardInfo: Record<string, unknown> | undefined

    if (contentType.includes('multipart/form-data')) {
      if (!req.formData) {
        return Response.json({ error: 'FormData not supported' }, { status: 400 })
      }

      const formData = await req.formData()

      // Parse text data
      const payloadJson = formData.get('data')
      if (payloadJson && typeof payloadJson === 'string') {
        try {
          const parsed = JSON.parse(payloadJson)
          fullName = parsed.fullName
          contactNumber = parsed.contactNumber
          onboardInfo = parsed.onboardInfo
        } catch {
          return Response.json({ error: 'Invalid data JSON' }, { status: 400 })
        }
      }

      const file = formData.get('profilePicture') as File | null

      if (file && file.size > 0) {
        // --- NEW SIZE VALIDATION ---
        if (file.size > MAX_FILE_SIZE) {
          return Response.json(
            { error: 'Profile picture must be less than 300KB' },
            { status: 400 },
          )
        }

        // Delete old profile picture if one exists
        const existingPictureId =
          profile.profilePicture && typeof profile.profilePicture === 'object'
            ? (profile.profilePicture as { id: string }).id
            : (profile.profilePicture as string | undefined)

        if (existingPictureId) {
          try {
            await payload.delete({
              collection: 'general-media',
              id: existingPictureId,
            })
          } catch (err) {
            payload.logger.warn({ err }, 'Failed to delete old profile picture')
          }
        }

        const arrayBuffer = await file.arrayBuffer()
        const buffer = Buffer.from(arrayBuffer)

        const uploadedMedia = await payload.create({
          collection: 'general-media',
          data: { alt: `${user.id}-profile-picture` },
          file: {
            data: buffer,
            mimetype: file.type,
            name: file.name,
            size: file.size,
          },
        })

        profilePictureId = String(uploadedMedia.id)
      }
    } else {
      const body = await (req.json ? req.json() : {})
      fullName = body?.fullName
      contactNumber = body?.contactNumber
      onboardInfo = body?.onboardInfo
    }

    // Validate contactNumber
    if (contactNumber) {
      const phoneRegex = /^[+]*[(]{0,1}[0-9]{1,4}[)]{0,1}[-\s\./0-9]*$/
      if (!phoneRegex.test(contactNumber)) {
        return Response.json({ error: 'Invalid contact number.' }, { status: 400 })
      }
    }

    const updateData: Record<string, unknown> = {}
    if (fullName !== undefined) updateData.fullName = fullName
    if (contactNumber !== undefined) updateData.contactNumber = contactNumber
    if (profilePictureId !== undefined) updateData.profilePicture = profilePictureId
    if (onboardInfo !== undefined) {
      const existingOnboardInfo =
        typeof profile.onboardInfo === 'object' && profile.onboardInfo !== null
          ? (profile.onboardInfo as Record<string, unknown>)
          : {}
      updateData.onboardInfo = { ...existingOnboardInfo, ...onboardInfo }
    }

    if (Object.keys(updateData).length === 0) {
      return Response.json({ error: 'No valid fields provided for update' }, { status: 400 })
    }

    const updatedProfile = await payload.update({
      collection: 'user-profile',
      id: String(profile.id),
      data: updateData,
      overrideAccess: true,
    })

    return Response.json(
      { message: 'Profile updated successfully', profile: updatedProfile },
      { status: 200 },
    )
  } catch (error) {
    payload.logger.error({ err: error }, 'ProfileUpdateHandler error')
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
