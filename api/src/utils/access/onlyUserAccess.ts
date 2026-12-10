import type { Access } from 'payload'
import { User } from '@/payload-types'

export const OnlyUserAccess: Access<User> = ({ req }) => {
  if (req.user) {
    if (req.user?.role !== 'user') {
      return false
    }
    return {
      'user.id': {
        equals: req.user.id,
      },
    }
  }
  return false
}
