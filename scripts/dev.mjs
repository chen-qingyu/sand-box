import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const node = process.execPath
const tsxCli = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs')
const viteCli = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const apiPort = process.env.API_PORT ?? '8787'
const webPort = process.env.WEB_PORT ?? '5173'
const children = []
let shuttingDown = false

function start(script, args, env = {}) {
  const child = spawn(node, [script, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })
  children.push(child)
  child.on('exit', (code) => {
    if (!shuttingDown) {
      shutdown(code ?? 1)
    }
  })
  return child
}

function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  for (const child of children) {
    if (!child.killed) child.kill()
  }
  process.exitCode = code
  setTimeout(() => process.exit(code), 500).unref()
}

async function waitForApi(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // API is still warming up; retry briefly.
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error(`API did not become ready at ${url}`)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

start(tsxCli, ['server/index.ts', '--host', '127.0.0.1', '--port', apiPort], {
  HOST: '127.0.0.1',
  PORT: apiPort,
  AUTH_MODE: 'dev-anonymous',
  DB_DRIVER: 'pglite',
  SEED_BUILTIN: 'true',
})
await waitForApi(`http://127.0.0.1:${apiPort}/api/v1/health/ready`)
start(viteCli, ['--host', '127.0.0.1', '--port', webPort, '--strictPort'], {
  VITE_API_TARGET: `http://127.0.0.1:${apiPort}`,
})
