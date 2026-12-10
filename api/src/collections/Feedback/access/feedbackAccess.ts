import type { Access } from 'payload'
import { User } from '@/payload-types'

export const FeedBackAccess: Access<User> = ({ req }) => {
  if (req.user) {
    if (req.user?.role === 'admin') {
      return true
    }

    return {
      'user.id': {
        equals: req.user.id,
      },
    }
  }
  return false
}
