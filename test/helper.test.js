import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { buildHelper, findCompiler } from '../scripts/build-helper.mjs'

const compiler = findCompiler()
const packageVersion = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf8')).version

function runSelfTest(exePath, extraArgs = []) {
  try {
    const stdout = execFileSync(exePath, ['--self-test', ...extraArgs], {
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
    })
    return { status: 0, stdout }
  } catch (error) {
    return {
      status: typeof error.status === 'number' ? error.status : 1,
      stdout: error.stdout ? String(error.stdout) : '',
    }
  }
}

function lastJsonLine(stdout) {
  const lines = stdout
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
  assert.ok(lines.length > 0, 'self-test 没有输出任何内容')
  return JSON.parse(lines[lines.length - 1])
}

test('findCompiler 返回绝对路径或 null', () => {
  if (compiler === null) {
    assert.equal(compiler, null)
    return
  }
  assert.ok(path.isAbsolute(compiler))
  assert.match(path.basename(compiler), /^csc\.exe$/i)
})

test('buildHelper 对缺失源文件返回中文错误且不抛异常', async () => {
  if (!compiler) return
  const outDir = mkdtempSync(path.join(os.tmpdir(), 'quickshot-missing-'))
  try {
    const result = await buildHelper({
      sourcePath: path.join(outDir, 'missing.cs'),
      outDir,
      logPath: path.join(outDir, 'build.log'),
    })
    assert.equal(result.ok, false)
    assert.match(result.error, /[\u3400-\u9fff]/)
    assert.ok(existsSync(path.join(outDir, 'build.log')))
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
})

test('编译 quickshot.exe 并通过 self-test', { timeout: 180000 }, async t => {
  if (!compiler) {
    t.skip('未找到 .NET Framework csc.exe，跳过编译与 self-test。')
    return
  }
  const outDir = mkdtempSync(path.join(os.tmpdir(), 'quickshot-build-'))
  try {
    const result = await buildHelper({ outDir, logPath: path.join(outDir, 'build.log') })
    assert.equal(result.ok, true, result.error)
    assert.ok(existsSync(result.exePath))
    assert.ok(statSync(result.exePath).size > 20 * 1024, 'quickshot.exe 应大于 20KB')
    assert.ok(result.log.includes('result: ok'))

    // 使用一个不常用的组合，避免本机既有工具已占用默认热键导致误报失败。
    const testHotkey = 'Ctrl+Alt+Shift+F12'
    const selfTest = runSelfTest(result.exePath, ['--hotkey', testHotkey])
    assert.equal(selfTest.status, 0)
    const payload = lastJsonLine(selfTest.stdout)
    assert.equal(payload.ok, true)
    assert.equal(payload.version, packageVersion)
    assert.equal(payload.hotkey, testHotkey)
    assert.equal(payload.platform, 'windows')
    assert.equal(typeof payload.screens, 'number')
    assert.ok(payload.screens >= 1)

    const invalid = runSelfTest(result.exePath, ['--hotkey', 'A'])
    assert.equal(invalid.status, 1)
    const invalidPayload = lastJsonLine(invalid.stdout)
    assert.equal(invalidPayload.ok, false)
    assert.match(invalidPayload.error, /快捷键格式无效/)
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
})
