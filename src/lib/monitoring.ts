const startedAt = Date.now()
const counters = new Map<string, number>()

function key(method: string, pathname: string): string {
  const route = pathname
    .replace(/\/[0-9a-f]{8,}/gi, '/:id')
    .replace(/\/[^/]+\.(?:json|xml|ics)$/i, '/:file')
  return `${method} ${route}`
}

export function recordRequest(method: string, pathname: string): void {
  const name = key(method, pathname)
  counters.set(name, (counters.get(name) || 0) + 1)
  console.log(JSON.stringify({ event: 'app_request', method, route: name, observed_at: new Date().toISOString() }))
}

export function metricsSnapshot() {
  return {
    process_uptime_seconds: Math.floor((Date.now() - startedAt) / 1000),
    requests_total: [...counters.entries()].map(([route, value]) => ({ route, value })),
  }
}
