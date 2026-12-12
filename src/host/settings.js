/**
 * settings.json 读写。文件缺失、JSON 损坏或字段非法时回退默认值，绝不抛到调用方。
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { writeFileAtomic } from './image.js'
import { DEFAULT_HOTKEY, normalizeHotkey } from './hotkey.js'

/** 默认设置。 */
export const DEFAULT_SETTINGS = Object.freeze({ hotkey: DEFAULT_HOTKEY })

/**
 * settings.json 路径。
 * @param {string} dataDir
 * @returns {string}
 */
export function settingsPath(dataDir) {
  return path.join(dataDir, 'settings.json')
}

/**
 * 清洗设置对象：非法/缺失字段回退默认值。
 * @param {unknown} raw
 * @param {{hotkey?: string}} [defaults]
 * @returns {{hotkey: string}}
 */
export function sanitizeSettings(raw, defaults = DEFAULT_SETTINGS) {
  const configured = normalizeHotkey(defaults?.hotkey)
  const fallback = configured.ok ? configured.hotkey : DEFAULT_HOTKEY
  const base = { ...DEFAULT_SETTINGS, ...defaults, hotkey: fallback }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return base
  const parsed = normalizeHotkey(raw.hotkey)
  return { ...base, hotkey: parsed.ok ? parsed.hotkey : base.hotkey }
}

/**
 * 读取设置。任何失败都回退默认值。
 * @param {string} dataDir
 * @param {{hotkey?: string}} [defaults] 插件配置提供的初始默认值。
 * @returns {Promise<{hotkey: string}>}
 */
export async function readSettings(dataDir, defaults = DEFAULT_SETTINGS) {
  try {
    const text = await fs.readFile(settingsPath(dataDir), 'utf8')
    return sanitizeSettings(JSON.parse(text), defaults)
  } catch {
    return sanitizeSettings(null, defaults)
  }
}

/**
 * 原子写入设置。
 * @param {string} dataDir
 * @param {{hotkey?: string}} settings
 * @returns {Promise<{hotkey: string}>} 实际写入的规范设置。
 */
export async function writeSettings(dataDir, settings) {
  const clean = sanitizeSettings(settings, DEFAULT_SETTINGS)
  await fs.mkdir(dataDir, { recursive: true })
  await writeFileAtomic(settingsPath(dataDir), `${JSON.stringify(clean, null, 2)}\n`)
  return clean
}
