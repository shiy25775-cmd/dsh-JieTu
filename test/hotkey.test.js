import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEFAULT_HOTKEY,
  HOTKEY_ERROR_MESSAGE,
  isValidHotkey,
  normalizeHotkey,
  parseHotkey,
} from '../src/host/hotkey.js'

test('默认热键为 Alt+Shift+S', () => {
  assert.equal(DEFAULT_HOTKEY, 'Alt+Shift+S')
})

test('合法热键归一化', () => {
  assert.deepEqual(normalizeHotkey('alt+shift+x'), { ok: true, hotkey: 'Alt+Shift+X' })
  assert.deepEqual(normalizeHotkey('ctrl+shift+s'), { ok: true, hotkey: 'Ctrl+Shift+S' })
  assert.deepEqual(normalizeHotkey('CTRL+ALT+SHIFT+WIN+X'), { ok: true, hotkey: 'Ctrl+Alt+Shift+Win+X' })
  assert.deepEqual(normalizeHotkey('Alt+Shift+S'), { ok: true, hotkey: 'Alt+Shift+S' })
  assert.deepEqual(normalizeHotkey('alt + shift + s'), { ok: true, hotkey: 'Alt+Shift+S' })
  assert.deepEqual(normalizeHotkey('Ctrl+0'), { ok: true, hotkey: 'Ctrl+0' })
  assert.deepEqual(normalizeHotkey('Win+PrintScreen'), { ok: true, hotkey: 'Win+PrintScreen' })
})

test('别名：Control→Ctrl，Meta/Win/Windows→Win', () => {
  assert.deepEqual(normalizeHotkey('Control+S'), { ok: true, hotkey: 'Ctrl+S' })
  assert.deepEqual(normalizeHotkey('Meta+S'), { ok: true, hotkey: 'Win+S' })
  assert.deepEqual(normalizeHotkey('windows+s'), { ok: true, hotkey: 'Win+S' })
  assert.deepEqual(normalizeHotkey('control+alt+shift+windows+s'), { ok: true, hotkey: 'Ctrl+Alt+Shift+Win+S' })
})

test('功能键可单独使用', () => {
  for (const key of ['F1', 'F9', 'F12', 'F24', 'PrintScreen', 'printscreen']) {
    const result = normalizeHotkey(key)
    assert.equal(result.ok, true, key)
  }
  assert.equal(normalizeHotkey('f9').hotkey, 'F9')
})

test('字母/数字无修饰键被拒绝', () => {
  for (const key of ['A', 'z', '0', '9']) {
    const result = normalizeHotkey(key)
    assert.equal(result.ok, false)
    assert.equal(result.message, HOTKEY_ERROR_MESSAGE)
  }
})

test('非法格式返回中文错误', () => {
  const invalid = [
    '', '   ', null, undefined, 42, {}, [],
    'Alt', 'Alt+', '+A', 'Ctrl++A', 'Ctrl+A+B',
    'Alt+AB', 'Alt+F25', 'Alt+F0', 'Alt+Esc', 'Ctrl+Ctrl+A', 'Shift+Ctrl+A',
    'Ctrl+Alt+Shift+Win+', 'Alt+A+B',
  ]
  for (const value of invalid) {
    assert.deepEqual(normalizeHotkey(value), { ok: false, message: HOTKEY_ERROR_MESSAGE }, String(value))
  }
})

test('parseHotkey 返回结构化结果', () => {
  assert.deepEqual(parseHotkey('ctrl+alt+shift+win+a'), {
    ctrl: true,
    alt: true,
    shift: true,
    win: true,
    key: 'A',
  })
  assert.equal(parseHotkey('A'), null)
  assert.deepEqual(parseHotkey('F9'), { ctrl: false, alt: false, shift: false, win: false, key: 'F9' })
})

test('isValidHotkey 与 normalizeHotkey 一致', () => {
  assert.equal(isValidHotkey('Alt+Shift+S'), true)
  assert.equal(isValidHotkey('S'), false)
})
