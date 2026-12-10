// src/admin/components/CustomMenuItem.tsx
import React from 'react'
import Link from 'next/link' // Assuming you're using Next.js Link for navigation
import Image from 'next/image'

const DashboardNavLink = () => {
  return (
    <div style={{ minWidth: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Link href="/admin">
          <Image
            src="/assets/Nakhlah_Logo.png" // **Change this to the actual path of your logo**
            alt="nakhlah-logo"
            width={70}
            height={83}
            priority
            style={{ paddingBottom: '20px', width: '70px', height: 'auto' }}
          />
        </Link>
      </div>
      <Link className="nav__link" id="nav-users" href="/admin">
        <span className="nav__link-label">🚀 Dashboard</span>
      </Link>
      <Link className="nav__link" id="nav-reports" href="/admin/reports">
        <span className="nav__link-label">📊 Reports</span>
      </Link>
    </div>
  )
}

export default DashboardNavLink
