import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const stageName = `mission-replay-${pkg.version}`
const releaseRoot = path.join(root, 'release')
const stage = path.join(releaseRoot, stageName)

for (const required of ['dist/index.html', 'dist-server/index.js']) {
  if (!existsSync(path.join(root, required))) {
    console.error(`缺少构建产物 ${required}，请先执行 npm run build`)
    process.exit(1)
  }
}

rmSync(stage, { recursive: true, force: true })
mkdirSync(stage, { recursive: true })
for (const entry of ['dist', 'dist-server', 'config', 'deploy', 'docs', 'README.md', 'CHANGELOG.md', 'package.json', 'package-lock.json']) {
  cpSync(path.join(root, entry), path.join(stage, entry), { recursive: true })
}

console.log('[release] collecting production dependency closure from the build node_modules...')
const listing = spawnSync('npm', ['ls', '--omit=dev', '--parseable', '--all'], {
  cwd: root,
  encoding: 'utf8',
  shell: process.platform === 'win32',
})
const prodPaths = (listing.stdout ?? '')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line.includes(`${path.sep}node_modules${path.sep}`))
const topLevel = new Set()
for (const item of prodPaths) {
  const relative = path.relative(path.join(root, 'node_modules'), item)
  if (!relative || relative.startsWith('..')) continue
  const parts = relative.split(path.sep)
  topLevel.add(parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0])
}
if (!topLevel.size) {
  console.error('[release] 无法解析生产依赖列表（npm ls 失败）。请先在项目根目录执行 npm install。')
  process.exit(1)
}
for (const name of [...topLevel].sort()) {
  cpSync(path.join(root, 'node_modules', name), path.join(stage, 'node_modules', name), { recursive: true })
}
console.log(`[release] bundled ${topLevel.size} production package roots`)

function walk(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...walk(full))
    else if (entry.isFile()) files.push(full)
  }
  return files
}

const files = walk(stage).filter((file) => !file.endsWith('SHA256SUMS'))
const lines = files
  .map((file) => {
    const digest = createHash('sha256').update(readFileSync(file)).digest('hex')
    const relative = path.relative(stage, file).split(path.sep).join('/')
    return `${digest}  ${relative}`
  })
  .sort()
writeFileSync(path.join(stage, 'SHA256SUMS'), `${lines.join('\n')}\n`)

const archiveName = `${stageName}-${process.platform}-${process.arch}.tar.gz`
const archivePath = path.join(releaseRoot, archiveName)
rmSync(archivePath, { force: true })
const tar = spawnSync('tar', ['-czf', archiveName, stageName], { cwd: releaseRoot, stdio: 'inherit' })
if (tar.status !== 0) {
  console.error('[release] tar 打包失败；暂存目录仍在：', stage)
  process.exit(tar.status ?? 1)
}
rmSync(stage, { recursive: true, force: true })
const size = (statSync(archivePath).size / 1024 / 1024).toFixed(1)
console.log(`[release] ${archivePath} (${size} MB)`)
