import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { createHostService } from '../src/host/service.js'

const OWNER = { principal: { kind: 'owner' } }
const STRANGER = { principal: { kind: 'client' } }
const SIGNAL = new AbortController().signal

function makePng(width = 40, height = 30) {
  const buffer = Buffer.alloc(24)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0)
  buffer.writeUInt32BE(13, 8)
  buffer.write('IHDR', 12, 'ascii')
  buffer.writeUInt32BE(width, 16)
  buffer.writeUInt32BE(height, 20)
  return buffer
}

function createFakeSpawn() {
  const calls = []
  const spawn = (exe, args, options) => {
    const child = new EventEmitter()
    child.pid = 4000 + calls.length
    child.killed = false
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    child.kill = () => {
      child.killed = true
      queueMicrotask(() => child.emit('exit', 0, null))
      return true
    }
    calls.push({ exe, args, options, child })
    return child
  }
  return { spawn, calls }
}

async function makeService(options = {}) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-host-test-'))
  await fs.mkdir(path.join(dataDir, 'runtime'), { recursive: true })
  await fs.writeFile(
    path.join(dataDir, 'runtime', 'status.json'),
    JSON.stringify({ state: 'ready', message: 'ok' }),
    'utf8',
  )
  const fake = createFakeSpawn()
  const buildCalls = []
  const build = options.build ?? (async input => {
    buildCalls.push(input)
    return { ok: true, exePath: path.join(dataDir, 'builder', 'test', 'quickshot.exe') }
  })
  const service = createHostService({}, { dataDir }, {
    dataDir,
    spawn: options.spawn ?? fake.spawn,
    build,
    platform: options.platform,
    isPidAlive: options.isPidAlive,
  })
  return { dataDir, service, fake, buildCalls }
}

test('owner 校验、未知 endpoint 与 state 字段', async () => {
  const { dataDir, service } = await makeService()
  try {
    await service.start()

    const forbidden = await service.handleRpc('state', {}, SIGNAL, STRANGER)
    assert.equal(forbidden.ok, false)
    assert.equal(forbidden.error.code, 'screenshot-ask/forbidden')

    const unknown = await service.handleRpc('nope', {}, SIGNAL, OWNER)
    assert.equal(unknown.ok, false)
    assert.equal(unknown.error.code, 'screenshot-ask/not-found')

    const result = await service.handleRpc('state', {}, SIGNAL, OWNER)
    assert.equal(result.ok, true)
    const state = result.value
    assert.equal(state.platform, process.platform)
    assert.equal(state.supported, true)
    assert.equal(state.hotkey, 'Alt+Shift+S')
    assert.equal(state.dataDir, dataDir)
    assert.equal(state.compile.state, 'ready')
    assert.equal(state.helper.state, 'ready')
    assert.equal(typeof state.helper.pid, 'number')
    assert.equal(state.pendingCount, 0)
    assert.equal(state.version, '0.2.6')
  } finally {
    await service.dispose()
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('capture 写递增 trigger，queue→ack 流程', async () => {
  const { dataDir, service } = await makeService()
  try {
    await service.start()
    const first = await service.handleRpc('capture', {}, SIGNAL, OWNER)
    assert.deepEqual(first, { ok: true, value: { started: true } })
    const firstNonce = await fs.readFile(path.join(dataDir, 'runtime', 'trigger'), 'utf8')
    const second = await service.handleRpc('capture', {}, SIGNAL, OWNER)
    assert.equal(second.ok, true)
    const secondNonce = await fs.readFile(path.join(dataDir, 'runtime', 'trigger'), 'utf8')
    assert.notEqual(firstNonce, secondNonce)

    const id = '20261208-231700-123-ab12'
    await fs.mkdir(path.join(dataDir, 'pending'), { recursive: true })
    const bytes = makePng(88, 66)
    await fs.writeFile(path.join(dataDir, 'pending', `${id}.png`), bytes)
    await fs.writeFile(path.join(dataDir, 'pending', `${id}.json`), JSON.stringify({
      mediaType: 'image/png',
      width: 88,
      height: 66,
      createdAt: '2026-12-08T15:17:00.000Z',
    }))

    const queued = await service.handleRpc('queue', {}, SIGNAL, OWNER)
    assert.equal(queued.ok, true)
    assert.equal(queued.value.id, id)
    assert.equal(queued.value.width, 88)
    assert.equal(queued.value.height, 66)
    assert.equal(Buffer.from(queued.value.data, 'base64').length, bytes.length)

    const stateAfterQueue = await service.handleRpc('state', {}, SIGNAL, OWNER)
    assert.equal(stateAfterQueue.value.pendingCount, 1, 'queue reports the queue size from the same scan')

    const acked = await service.handleRpc('ack', { id }, SIGNAL, OWNER)
    assert.deepEqual(acked, { ok: true, value: { removed: true } })
    await assert.rejects(fs.access(path.join(dataDir, 'pending', `${id}.png`)))

    const stateAfterAck = await service.handleRpc('state', {}, SIGNAL, OWNER)
    assert.equal(stateAfterAck.value.pendingCount, 0)

    const empty = await service.handleRpc('queue', {}, SIGNAL, OWNER)
    assert.deepEqual(empty, { ok: true, value: null })

    const again = await service.handleRpc('ack', { id }, SIGNAL, OWNER)
    assert.deepEqual(again, { ok: true, value: { removed: true } })
  } finally {
    await service.dispose()
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('setHotkey 校验、持久化并重启助手', async () => {
  const { dataDir, service, fake } = await makeService()
  try {
    await service.start()
    const before = fake.calls.length

    const invalid = await service.handleRpc('setHotkey', { hotkey: 'A' }, SIGNAL, OWNER)
    assert.equal(invalid.ok, false)
    assert.equal(invalid.error.code, 'screenshot-ask/invalid-hotkey')
    assert.match(invalid.error.message, /快捷键格式无效/)

    const result = await service.handleRpc('setHotkey', { hotkey: 'ctrl+alt+shift+s' }, SIGNAL, OWNER)
    assert.equal(result.ok, true)
    assert.equal(result.value.hotkey, 'Ctrl+Alt+Shift+S')
    const settings = JSON.parse(await fs.readFile(path.join(dataDir, 'settings.json'), 'utf8'))
    assert.equal(settings.hotkey, 'Ctrl+Alt+Shift+S')
    assert.equal(fake.calls.length, before + 1)
    const latestArgs = fake.calls.at(-1).args
    assert.equal(latestArgs[latestArgs.indexOf('--hotkey') + 1], 'Ctrl+Alt+Shift+S')
  } finally {
    await service.dispose()
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('restart 重新 spawn 并清空退避计数', async () => {
  const { dataDir, service, fake } = await makeService()
  try {
    await service.start()
    const before = fake.calls.length
    const result = await service.handleRpc('restart', {}, SIGNAL, OWNER)
    assert.equal(result.ok, true)
    assert.equal(fake.calls.length, before + 1)
    assert.equal(fake.calls.at(-1).child.killed, false)
  } finally {
    await service.dispose()
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('退出码 0 的短命进程会复用已有实例，不进入无限重启', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-host-test-reuse-'))
  await fs.mkdir(path.join(dataDir, 'runtime'), { recursive: true })
  await fs.writeFile(path.join(dataDir, 'runtime', 'status.json'), JSON.stringify({ state: 'ready' }), 'utf8')
  const calls = []
  const spawn = () => {
    const child = new EventEmitter()
    child.pid = 7100 + calls.length
    child.killed = false
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    child.kill = () => {
      child.killed = true
      queueMicrotask(() => child.emit('exit', 0, null))
      return true
    }
    calls.push(child)
    if (calls.length === 1) {
      setTimeout(async () => {
        await fs.writeFile(path.join(dataDir, 'runtime', 'helper.pid'), String(process.pid), 'utf8')
        child.emit('exit', 0, null)
      }, 10)
    }
    return child
  }
  const service = createHostService({}, { dataDir }, {
    dataDir,
    spawn,
    build: async () => ({ ok: true, exePath: path.join(dataDir, 'builder', 'test', 'quickshot.exe') }),
    isPidAlive: pid => pid === process.pid,
  })
  try {
    await service.start()
    await new Promise(resolve => setTimeout(resolve, 80))
    const state = await service.handleRpc('state', {}, SIGNAL, OWNER)
    assert.equal(state.ok, true)
    assert.equal(state.value.helper.state, 'ready')
    assert.equal(state.value.helper.pid, process.pid)
    assert.equal(calls.length, 1)
    // 复用路径不应再触发重启定时器造成第二轮 spawn。
    assert.equal(service.timerCount >= 1, true)
  } finally {
    await service.dispose()
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('dispose 清理全部定时器并 kill 进程', async () => {
  const { dataDir, service, fake } = await makeService()
  await service.start()
  assert.ok(service.timerCount > 0)
  await service.dispose()
  assert.equal(service.timerCount, 0)
  assert.equal(fake.calls.every(call => call.child.killed), true)
  await fs.rm(dataDir, { recursive: true, force: true })
})

test('非 win32 报告 unsupported 且不编译、不拉起', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-host-test-linux-'))
  const fake = createFakeSpawn()
  let buildCount = 0
  const service = createHostService({}, { dataDir }, {
    dataDir,
    platform: 'linux',
    spawn: fake.spawn,
    build: async () => {
      buildCount += 1
      return { ok: true, exePath: 'unused' }
    },
  })
  try {
    await service.start()
    const state = await service.handleRpc('state', {}, SIGNAL, OWNER)
    assert.equal(state.ok, true)
    assert.equal(state.value.supported, false)
    assert.equal(state.value.compile.state, 'idle')
    assert.equal(state.value.helper.state, 'unavailable')
    assert.equal(buildCount, 0)
    assert.equal(fake.calls.length, 0)
    const capture = await service.handleRpc('capture', {}, SIGNAL, OWNER)
    assert.equal(capture.ok, false)
    assert.equal(capture.error.code, 'screenshot-ask/helper-unavailable')
  } finally {
    await service.dispose()
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('编译失败时 state.compile=error 且 capture 返回中文原因', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-host-test-build-'))
  const fake = createFakeSpawn()
  const service = createHostService({}, { dataDir }, {
    dataDir,
    spawn: fake.spawn,
    build: async () => ({ ok: false, message: '原生助手源码缺失（src/native/QuickShot.cs），请重新安装插件后重试。' }),
  })
  try {
    await service.start()
    const state = await service.handleRpc('state', {}, SIGNAL, OWNER)
    assert.equal(state.value.compile.state, 'error')
    assert.match(state.value.compile.message, /源码缺失/)
    assert.equal(state.value.helper.state, 'unavailable')
    const capture = await service.handleRpc('capture', {}, SIGNAL, OWNER)
    assert.equal(capture.ok, false)
    assert.equal(capture.error.code, 'screenshot-ask/helper-unavailable')
    assert.match(capture.error.message, /源码缺失/)
    assert.equal(fake.calls.length, 0)
  } finally {
    await service.dispose()
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})
