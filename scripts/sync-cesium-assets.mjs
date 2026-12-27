/**
 * Copy the runtime assets CesiumJS loads by URL (Workers, Assets, ThirdParty,
 * Widgets) from node_modules into public/cesium so the app is fully
 * self-hosted. The JS itself is bundled by Vite; nothing is fetched from a CDN.
 * Runs automatically before dev / build via npm pre-scripts.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'node_modules', 'cesium', 'Build', 'Cesium')
const target = path.join(root, 'public', 'cesium')
const dirs = ['Assets', 'ThirdParty', 'Workers', 'Widgets']

if (!existsSync(source)) {
  throw new Error('cesium is not installed. Run npm install first.')
}

mkdirSync(target, { recursive: true })
for (const dir of dirs) {
  rmSync(path.join(target, dir), { recursive: true, force: true })
  cpSync(path.join(source, dir), path.join(target, dir), { recursive: true })
}
console.log(`[cesium] runtime assets synced to public/cesium (${dirs.join(', ')})`)
