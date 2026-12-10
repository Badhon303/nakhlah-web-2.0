export const DeleteOwnAccountHandler = async (req: any) => {
  try {
    const { user } = req
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const userProfile = await req.payload.find({
      collection: 'user-profile',
      where: {
        user: { equals: user.id },
      },
    })

    if (userProfile.docs.length > 0) {
      await req.payload.delete({
        collection: 'user-profile',
        where: {
          user: { equals: user.id },
        },
        overrideAccess: true,
      })
    }

    // This endpoint is authenticated with the current user's token, so the
    // target ID always comes from the verified request rather than the body.
    await req.payload.delete({
      collection: 'users',
      id: user.id,
      overrideAccess: true,
    })

    return Response.json({ message: 'Account deleted successfully' }, { status: 200 })
  } catch (error) {
    console.error('Error deleting account:', error)
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
