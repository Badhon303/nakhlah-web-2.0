import type { Access } from 'payload'
import { User } from '@/payload-types'

export const OnlyAdminAccess: Access<User> = ({ req }) => {
  return req.user?.role === 'admin'
}
