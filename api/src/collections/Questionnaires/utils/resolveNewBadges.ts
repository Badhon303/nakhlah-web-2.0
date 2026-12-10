export const resolveNewBadges = ({
  injazStock,
  badgeConfig,
  existingBadges = [],
}: {
  injazStock: number
  badgeConfig: Record<string, { target: number }>
  existingBadges: string[]
}) => {
  const unlockedBadges = Object.entries(badgeConfig)
    .filter(([_, cfg]) => injazStock >= cfg.target)
    .map(([badgeKey]) => badgeKey)

  const newBadges = unlockedBadges.filter((badge) => !existingBadges.includes(badge))

  return {
    newBadges,
    updatedBadges: [...existingBadges, ...newBadges],
  }
}
