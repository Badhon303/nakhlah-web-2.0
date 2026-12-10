/**
 * Resolves media filenames to their corresponding IDs in the questionnaires-media collection.
 * Media files must already be uploaded before bulk upload.
 */
export async function resolveMediaFilenames(
  payload: any,
  filenames: string[],
): Promise<{ mediaMap: Map<string, string>; errors: string[] }> {
  const mediaMap = new Map<string, string>()
  const errors: string[] = []

  // Deduplicate filenames
  const uniqueFilenames = [...new Set(filenames.filter((f) => f && f.trim() !== ''))]

  if (uniqueFilenames.length === 0) {
    return { mediaMap, errors }
  }

  // Query all media files matching the given filenames
  for (const filename of uniqueFilenames) {
    try {
      const result = await payload.find({
        collection: 'questionnaires-media',
        where: {
          filename: {
            equals: filename,
          },
        },
        limit: 1,
      })

      if (result.docs.length > 0) {
        mediaMap.set(filename, result.docs[0].id)
      } else {
        errors.push(`Media file not found: "${filename}"`)
      }
    } catch (err) {
      errors.push(`Error looking up media file: "${filename}"`)
    }
  }

  return { mediaMap, errors }
}
