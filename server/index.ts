import { buildApp } from './app'
import { runAdminCli } from './admin-cli'
import { describeConfig, loadConfig } from './config'
import { createDb } from './db/client'
import { migrate } from './db/migrations'
import { APP_NAME, APP_VERSION, MODEL_VERSION } from './meta'
import { seedBuiltinMissions } from './missions'

function argument(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name)
  return index >= 0 ? argv[index + 1] : undefined
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)

  if (argv[0] === 'admin' || argv[0] === 'migrate' || argv[0] === 'seed') {
    const code = await runAdminCli(argv)
    process.exitCode = code
    return
  }

  const host = argument(argv, '--host')
  const portText = argument(argv, '--port')
  const port = portText === undefined ? undefined : Number(portText)
  if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65535)) {
    throw new Error(`端口无效: ${portText}`)
  }

  const config = loadConfig(process.env, { host, port })
  const db = await createDb(config.db)

  // Migrations are idempotent; deployments can also run them explicitly before starting the app.
  const applied = await migrate(db)
  if (applied.length) console.log(`[db] applied migrations: ${applied.join(', ')}`)
  if (config.seedBuiltinOnBoot) {
    const { inserted } = await seedBuiltinMissions(db)
    if (inserted) console.log(`[seed] inserted ${inserted} reference mission revision(s)`)
  }

  const app = buildApp({ config, db })
  await app.listen({ host: config.host, port: config.port })
  console.log(`\n${APP_NAME} ${APP_VERSION} (${MODEL_VERSION})`)
  console.log(`  listening  ${config.host}:${config.port}`)
  console.log(`  config     ${describeConfig(config)}`)
  console.log(`  auth       ${config.auth.mode}${config.auth.mode === 'dev-anonymous' ? '  [development only]' : ''}`)
  console.log('  runtime    offline / same-origin only\n')

  let closing = false
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return
    closing = true
    app.log.info({ signal }, 'shutting down')
    try {
      await app.close()
      await db.close()
    } finally {
      process.exit(0)
    }
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}

main().catch((error) => {
  console.error(`[fatal] ${(error as Error).message}`)
  process.exitCode = 1
})
