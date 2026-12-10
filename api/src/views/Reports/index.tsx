import React from 'react'
import type { AdminViewServerProps } from 'payload'
import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import { getReportsData } from './getReportsData'
import { ReportsDashboard } from './ReportsDashboard'

/**
 * Custom top-level admin view rendering aggregate reports (user activity,
 * payments/transactions, subscriptions/refills). Registered at
 * `admin.components.views.reports` in `payload.config.ts`, served under
 * `/admin/reports`. Admin-only — non-admins are redirected to the dashboard.
 */
export const ReportsView: React.FC<AdminViewServerProps> = async ({
  initPageResult,
  params,
  searchParams,
}) => {
  const { req, visibleEntities, permissions, locale } = initPageResult

  if (req.user?.role !== 'admin') {
    redirect('/admin')
  }

  const data = await getReportsData(req.payload)

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <h1>📊 Reports</h1>
        <ReportsDashboard data={data} />
      </Gutter>
    </DefaultTemplate>
  )
}
