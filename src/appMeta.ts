import pkg from '../package.json'

/** Product identity — single source is package.json. */
export const APP_NAME = '任务推演评估系统'
export const APP_SUBTITLE = 'MISSION REPLAY & EVALUATION'
export const APP_VERSION: string = pkg.version
export const APP_VERSION_LABEL = `${APP_VERSION} · 开发预览`
