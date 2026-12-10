'use client'

import React from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { ReportsData } from './getReportsData'
import styles from './ReportsDashboard.module.scss'

const COLORS = {
  primary: '#4be93d',
  secondary: '#3b82f6',
  warning: '#f59e0b',
  danger: '#ef4444',
  muted: '#9ca3af',
}

const formatShortDate = (isoDate: string): string => {
  const d = new Date(isoDate)
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

const formatCurrency = (value: number): string =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value)

const KpiCard: React.FC<{ label: string; value: string | number }> = ({ label, value }) => (
  <div className={styles.kpiCard}>
    <span className={styles.kpiLabel}>{label}</span>
    <span className={styles.kpiValue}>{value}</span>
  </div>
)

const ChartCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className={styles.chartCard}>
    <h3 className={styles.chartCardTitle}>{title}</h3>
    {children}
  </div>
)

export const ReportsDashboard: React.FC<{ data: ReportsData }> = ({ data }) => {
  const { rangeDays, userActivity, payments, subscriptions } = data

  const statusData = [
    { name: 'Active', value: subscriptions.byStatus.active },
    { name: 'Cancelled', value: subscriptions.byStatus.cancelled },
    { name: 'Expired', value: subscriptions.byStatus.expired },
    { name: 'Past Due', value: subscriptions.byStatus.past_due },
  ]

  return (
    <div className={styles.page}>
      {/* User Activity */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>👤 User Activity</h2>
        <p className={styles.sectionSubtitle}>
          Signups, engagement and learner streaks (last {rangeDays} days).
        </p>
        <div className={styles.kpiGrid}>
          <KpiCard label="Total Users" value={userActivity.totalUsers} />
          <KpiCard label="Subscribed Users" value={userActivity.subscribedUsers} />
          <KpiCard label={`New Signups (${rangeDays}d)`} value={userActivity.newUsersInRange} />
          <KpiCard label="Active (Last 7d)" value={userActivity.activeLast7Days} />
          <KpiCard label="Avg Current Streak" value={userActivity.avgCurrentStreak} />
          <KpiCard label="Total Dates in Circulation" value={userActivity.totalDateStock} />
          <KpiCard label="Total Injaz in Circulation" value={userActivity.totalInjazStock} />
        </div>
        <div className={styles.chartGrid}>
          <ChartCard title="Signups per Day">
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={userActivity.signupsPerDay}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tickFormatter={formatShortDate} minTickGap={24} />
                <YAxis allowDecimals={false} />
                <Tooltip labelFormatter={formatShortDate} />
                <Line
                  type="monotone"
                  dataKey="count"
                  name="Signups"
                  stroke={COLORS.primary}
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </section>

      {/* Payments & Transactions */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>💳 Payments &amp; Transactions</h2>
        <p className={styles.sectionSubtitle}>
          One-time Dates purchases and refunds (last {rangeDays} days).
        </p>
        <div className={styles.kpiGrid}>
          <KpiCard label="Total Transactions" value={payments.totalTransactions} />
          <KpiCard label="Purchases" value={payments.purchaseCount} />
          <KpiCard label="Refunds" value={payments.refundCount} />
          <KpiCard
            label={`Net Revenue (${rangeDays}d)`}
            value={formatCurrency(payments.revenueInRange)}
          />
          <KpiCard label="Via PayPal" value={payments.byProvider.paypal} />
          <KpiCard label="Via RevenueCat" value={payments.byProvider.revenuecat} />
        </div>
        <div className={styles.chartGrid}>
          <ChartCard title="Net Revenue per Day">
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={payments.revenuePerDay}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tickFormatter={formatShortDate} minTickGap={24} />
                <YAxis tickFormatter={(v) => formatCurrency(v)} width={80} />
                <Tooltip
                  labelFormatter={formatShortDate}
                  formatter={(v: number) => formatCurrency(v)}
                />
                <Line
                  type="monotone"
                  dataKey="amount"
                  name="Revenue"
                  stroke={COLORS.secondary}
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </section>

      {/* Subscriptions & Refills */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>🔁 Subscriptions &amp; Refills</h2>
        <p className={styles.sectionSubtitle}>
          Current subscription mix, estimated recurring revenue, and Dates top-up popularity
          (refills over last {rangeDays} days).
        </p>
        <div className={styles.kpiGrid}>
          <KpiCard label="Total Subscriptions" value={subscriptions.totalSubscriptions} />
          <KpiCard label="Active" value={subscriptions.byStatus.active} />
          <KpiCard label="Estimated MRR" value={formatCurrency(subscriptions.estimatedMRR)} />
          <KpiCard label="Via PayPal" value={subscriptions.byProvider.paypal} />
          <KpiCard label="Via RevenueCat" value={subscriptions.byProvider.revenuecat} />
        </div>
        <div className={styles.chartGrid}>
          <ChartCard title="Subscriptions by Status">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={statusData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar
                  dataKey="value"
                  name="Subscriptions"
                  fill={COLORS.primary}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Active Subscriptions by Plan">
            {subscriptions.byPlan.length === 0 ? (
              <p className={styles.empty}>No active subscriptions yet.</p>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Plan</th>
                    <th>Active Subs</th>
                    <th>Est. MRR</th>
                  </tr>
                </thead>
                <tbody>
                  {subscriptions.byPlan.map((p) => (
                    <tr key={p.planName}>
                      <td>{p.planName}</td>
                      <td>{p.count}</td>
                      <td>{formatCurrency(p.estimatedMRR)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </ChartCard>

          <ChartCard title={`Dates Refill Packages (${rangeDays}d)`}>
            {subscriptions.refillsByPackage.length === 0 ? (
              <p className={styles.empty}>No refill purchases in this range.</p>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Package</th>
                    <th>Purchases</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {subscriptions.refillsByPackage.map((p) => (
                    <tr key={p.packageName}>
                      <td>{p.packageName}</td>
                      <td>{p.count}</td>
                      <td>{formatCurrency(p.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </ChartCard>
        </div>
      </section>
    </div>
  )
}
