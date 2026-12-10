// src/components/CustomLogout.tsx
import { Logout } from '@payloadcms/ui'
import PoweredByComponent from './PoweredByComponent'

export default function PoweredByAfterLogoutComponent() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      {/* Render the original logout button */}
      <Logout />

      {/* Render your PoweredBy directly after it */}
      <PoweredByComponent />
    </div>
  )
}
