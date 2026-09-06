import { metricsSnapshot } from '@/lib/monitoring'

export const dynamic = 'force-dynamic'

export function GET() {
  return Response.json({
    service: 'sons-of-mountains-app',
    timestamp: new Date().toISOString(),
    ...metricsSnapshot(),
  })
}
