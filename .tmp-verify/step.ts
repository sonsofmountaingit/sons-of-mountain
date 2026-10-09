import 'dotenv/config'
async function main() {
  console.log('booting')
  const { getPayload } = await import('payload')
  const config = (await import('../src/payload/payload.config')).default
  const payload = await getPayload({ config })
  console.log('booted, querying trips')
  const trips = await payload.find({ collection: 'trips', limit: 1, depth: 0, overrideAccess: true })
  console.log('trips:', trips.docs.length)
  process.exit(0)
}
main().catch((e) => { console.error(e); process.exit(1) })
