/**
 * 热键语法解析、归一化与校验（纯函数）。
 *
 * 语法：hotkey := [Ctrl+][Alt+][Shift+][Win+]KEY
 * - 修饰键顺序固定为 Ctrl、Alt、Shift、Win，大小写不敏感。
 * - 别名：Control -> Ctrl，Meta/Win/Windows -> Win。
 * - KEY ∈ A–Z、0–9、F1–F24、PrintScreen。
 * - 字母/数字键必须至少带一个修饰键；F1–F24 与 PrintScreen 可单独使用。
 */

export const DEFAULT_HOTKEY = 'Alt+Shift+S'

export const HOTKEY_ERROR_MESSAGE = '快捷键格式无效，请使用例如 Alt+Shift+S、Ctrl+Shift+S 或 F9。'

/** 规范化后的修饰键序列。 */
export const MODIFIERS = Object.freeze(['Ctrl', 'Alt', 'Shift', 'Win'])

const MODIFIER_ALIASES = new Map([
  ['ctrl', 'Ctrl'],
  ['control', 'Ctrl'],
  ['alt', 'Alt'],
  ['shift', 'Shift'],
  ['win', 'Win'],
  ['meta', 'Win'],
  ['windows', 'Win'],
])

const KEY_PATTERN = /^(?:[A-Z]|[0-9]|F(?:[1-9]|1[0-9]|2[0-4])|PrintScreen)$/i

function normalizeKey(raw) {
  const key = raw.trim()
  if (!KEY_PATTERN.test(key)) return null
  if (/^[a-z]$/i.test(key)) return key.toUpperCase()
  if (/^[0-9]$/.test(key)) return key
  if (/^f\d{1,2}$/i.test(key)) return `F${Number(key.slice(1))}`
  return 'PrintScreen'
}

/**
 * 解析热键字符串。
 * @param {unknown} input 原始输入。
 * @returns {{ctrl: boolean, alt: boolean, shift: boolean, win: boolean, key: string} | null}
 *   合法时返回修饰键与键名，非法时返回 null。
 */
export function parseHotkey(input) {
  if (typeof input !== 'string') return null
  const text = input.trim()
  if (text === '') return null

  const parts = text.split('+')
  if (parts.some(part => part.trim() === '')) return null
  if (parts.length === 1) {
    const key = normalizeKey(parts[0])
    if (key === null) return null
    if (/^[A-Z0-9]$/.test(key)) return null
    return { ctrl: false, alt: false, shift: false, win: false, key }
  }

  const modifiers = new Set()
  for (let index = 0; index < parts.length - 1; index += 1) {
    const canonical = MODIFIER_ALIASES.get(parts[index].trim().toLowerCase())
    if (canonical === undefined) return null
    if (modifiers.has(canonical)) return null
    // 修饰键必须按 Ctrl、Alt、Shift、Win 的固定顺序出现。
    const previous = index === 0 ? -1 : MODIFIERS.indexOf([...modifiers][index - 1])
    if (MODIFIERS.indexOf(canonical) <= previous) return null
    modifiers.add(canonical)
  }

  const key = normalizeKey(parts[parts.length - 1])
  if (key === null) return null
  return {
    ctrl: modifiers.has('Ctrl'),
    alt: modifiers.has('Alt'),
    shift: modifiers.has('Shift'),
    win: modifiers.has('Win'),
    key,
  }
}

/**
 * 校验并归一化热键。
 * @param {unknown} input 原始输入。
 * @returns {{ok: true, hotkey: string} | {ok: false, message: string}}
 */
export function normalizeHotkey(input) {
  const parsed = parseHotkey(input)
  if (parsed === null) {
    return { ok: false, message: HOTKEY_ERROR_MESSAGE }
  }
  const parts = []
  if (parsed.ctrl) parts.push('Ctrl')
  if (parsed.alt) parts.push('Alt')
  if (parsed.shift) parts.push('Shift')
  if (parsed.win) parts.push('Win')
  parts.push(parsed.key)
  return { ok: true, hotkey: parts.join('+') }
}

/**
 * 判断输入是否为合法热键。
 * @param {unknown} input 原始输入。
 * @returns {boolean}
 */
export function isValidHotkey(input) {
  return normalizeHotkey(input).ok
}
