import * as migration_20261209_120000_add_apple_to_users_provider_enum from './20261209_120000_add_apple_to_users_provider_enum'

export const migrations = [
  {
    name: '20261209_120000_add_apple_to_users_provider_enum',
    up: migration_20261209_120000_add_apple_to_users_provider_enum.up,
    down: migration_20261209_120000_add_apple_to_users_provider_enum.down,
  },
]
