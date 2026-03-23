export function formatObserved(isoString) {
  const date = new Date(isoString)
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(date)
}

export function formatDomain(domain) {
  switch (domain) {
    case 'air':
      return 'Air'
    case 'maritime':
      return 'Maritime'
    case 'restriction':
      return 'Restrictions'
    case 'posture':
      return 'Official Releases'
    case 'strike':
      return 'Strike / Heat'
    default:
      return domain
  }
}

export function formatSeverity(severity) {
  switch (severity) {
    case 'critical':
      return 'Critical'
    case 'elevated':
      return 'Elevated'
    default:
      return 'Routine'
  }
}

export function freshnessTone(freshness) {
  if (freshness === 'fresh') return 'tone-fresh'
  if (freshness === 'aging') return 'tone-aging'
  return 'tone-stale'
}
