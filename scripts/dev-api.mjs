import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tsxCli = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs')
const apiPort = process.env.API_PORT ?? '8787'

const child = spawn(
  process.execPath,
  [tsxCli, 'watch', 'server/index.ts', '--host', '127.0.0.1', '--port', apiPort],
  {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: apiPort,
      AUTH_MODE: process.env.AUTH_MODE ?? 'dev-anonymous',
      DB_DRIVER: process.env.DB_DRIVER ?? 'pglite',
      SEED_BUILTIN: process.env.SEED_BUILTIN ?? 'true',
    },
  },
)

process.on('SIGINT', () => child.kill())
process.on('SIGTERM', () => child.kill())
child.on('exit', (code) => process.exit(code ?? 1))
