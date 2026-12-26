import { createSandboxServer } from './app'
import { MissionService } from './mission-service'

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const port = Number(argument('--port') ?? process.env.PORT ?? 8787)
const host = argument('--host') ?? process.env.HOST ?? '0.0.0.0'

if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`Invalid port: ${port}`)
  process.exit(1)
}

const service = new MissionService()
// Warm the deterministic model cache before the first browser asks for it.
service.warmAll()

const server = createSandboxServer({ missionService: service })
server.listen(port, host, () => {
  const address = server.address()
  const actualPort = typeof address === 'object' && address ? address.port : port
  console.log(`\nSandBox server ready → http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${actualPort}/`)
  console.log(`  API base: /api/v1  ·  bound ${host}:${actualPort}`)
  console.log('  Auth: anonymous intranet principal (replace server/auth.ts provider later)')
  console.log('  Offline/intranet: no external runtime requests\n')
})

function shutdown(): void {
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 1500).unref()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
