import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/** Add Apple as a supported user provider in databases created before Apple sign-in. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TYPE "enum_users_provider" ADD VALUE IF NOT EXISTS 'apple'`)
}

/** PostgreSQL enum values cannot be safely removed once user rows may reference them. */
export async function down(_args: MigrateDownArgs): Promise<void> {
  // Intentionally irreversible. Removing 'apple' would fail or corrupt existing Apple accounts.
}
