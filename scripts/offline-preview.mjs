import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const child = spawn(process.execPath, [path.join(root, 'dist-server', 'index.js'), '--host', '127.0.0.1', '--port', '4173'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    AUTH_MODE: 'dev-anonymous',
    DB_DRIVER: 'pglite',
    SEED_BUILTIN: 'true',
  },
})
process.on('SIGINT', () => child.kill())
process.on('SIGTERM', () => child.kill())
child.on('exit', (code) => process.exit(code ?? 1))
