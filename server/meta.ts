import pkg from '../package.json'

/** Product identity — single source is package.json. */
export const APP_VERSION: string = pkg.version
export const APP_NAME = '任务推演评估系统'
export const APP_SUBTITLE = 'MISSION REPLAY & EVALUATION'

/** Bump when the numerical model or its serialized output changes. */
export const MODEL_VERSION = 'lm2d-wgs84-3dof-2026.12'
export const API_CONTRACT = '2026.12-v1'

export const BUILD_COMMIT = process.env.BUILD_COMMIT ?? 'dev'
export const BUILD_TIME = process.env.BUILD_TIME ?? new Date().toISOString()

export function appInfo() {
  return {
    name: APP_NAME,
    version: APP_VERSION,
    modelVersion: MODEL_VERSION,
    apiContract: API_CONTRACT,
    commit: BUILD_COMMIT,
    buildTime: BUILD_TIME,
  }
}
