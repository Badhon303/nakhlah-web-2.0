export const fetchMedia = async (req: any, mediaId: string) => {
  const mediaDoc = await req.payload.findByID({
    collection: 'questionnaires-media', // Use the correct collection slug for your media files
    id: mediaId,
  })
  return mediaDoc
}
