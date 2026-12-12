import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import {
  MAX_PENDING_BYTES,
  createPendingStore,
  isSafePendingId,
  sortPendingEntries,
} from '../src/host/pending.js'
import { fromBase64 } from '../src/host/image.js'

function makePng(width = 32, height = 16) {
  const buffer = Buffer.alloc(24)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0)
  buffer.writeUInt32BE(13, 8)
  buffer.write('IHDR', 12, 'ascii')
  buffer.writeUInt32BE(width, 16)
  buffer.writeUInt32BE(height, 20)
  return buffer
}

async function makeFixture() {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-pending-test-'))
  const pendingDir = path.join(dataDir, 'pending')
  await fs.mkdir(pendingDir, { recursive: true })
  return { dataDir, pendingDir }
}

async function addShot(pendingDir, id, options = {}) {
  const bytes = options.bytes ?? makePng(options.width ?? 32, options.height ?? 16)
  await fs.writeFile(path.join(pendingDir, `${id}.png`), bytes)
  if (options.meta !== false) {
    await fs.writeFile(path.join(pendingDir, `${id}.json`), JSON.stringify({
      mediaType: 'image/png',
      width: options.width ?? 32,
      height: options.height ?? 16,
      createdAt: options.createdAt ?? '2026-12-08T10:00:00.000Z',
    }))
  }
}

test('按 createdAt 排序，文件名不是唯一依据', async () => {
  const { dataDir, pendingDir } = await makeFixture()
  try {
    await addShot(pendingDir, '20261208-100200-000-bbbb', { createdAt: '2026-12-08T10:02:00.000Z' })
    await addShot(pendingDir, '20261208-100100-000-aaaa', { createdAt: '2026-12-08T10:01:00.000Z' })
    const store = createPendingStore({ dataDir })
    const entries = await store.scan()
    assert.deepEqual(entries.map(entry => entry.id), [
      '20261208-100100-000-aaaa',
      '20261208-100200-000-bbbb',
    ])
    assert.equal(await store.count(), 2)
  } finally {
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('队首读取返回 base64，并发只返回一次，ack 后删除且幂等', async () => {
  const { dataDir, pendingDir } = await makeFixture()
  try {
    const firstBytes = makePng(64, 48)
    await addShot(pendingDir, '20261208-100100-000-aaaa', { bytes: firstBytes, width: 64, height: 48, createdAt: '2026-12-08T10:01:00.000Z' })
    await addShot(pendingDir, '20261208-100200-000-bbbb', { createdAt: '2026-12-08T10:02:00.000Z' })
    const store = createPendingStore({ dataDir })

    const results = await Promise.all([store.head(), store.head()])
    const items = results.filter(Boolean)
    assert.equal(items.length, 1)
    const item = items[0]
    assert.equal(item.id, '20261208-100100-000-aaaa')
    assert.equal(item.width, 64)
    assert.equal(item.height, 48)
    assert.equal(item.mediaType, 'image/png')
    assert.deepEqual(fromBase64(item.data), firstBytes)

    assert.equal(await store.ack(item.id), true)
    assert.equal(await store.ack(item.id), false)
    await assert.rejects(fs.access(path.join(pendingDir, `${item.id}.png`)))
    await assert.rejects(fs.access(path.join(pendingDir, `${item.id}.json`)))

    const second = await store.head()
    assert.equal(second.id, '20261208-100200-000-bbbb')
    assert.equal(await store.dismiss(second.id), true)
    assert.equal(await store.dismiss(second.id), false)
    assert.equal(await store.head(), null)
  } finally {
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('take 一次扫描同时给出队首与总数，被占用时只给总数', async () => {
  const { dataDir, pendingDir } = await makeFixture()
  try {
    await addShot(pendingDir, '20261208-100100-000-dddd', { createdAt: '2026-12-08T10:01:00.000Z' })
    await addShot(pendingDir, '20261208-100200-000-eeee', { createdAt: '2026-12-08T10:02:00.000Z' })
    const store = createPendingStore({ dataDir })

    const first = await store.take()
    assert.equal(first.count, 2)
    assert.equal(first.item.id, '20261208-100100-000-dddd')

    const busy = await store.take()
    assert.equal(busy.item, null, 'the reserved head is not handed out twice')
    assert.equal(busy.count, 2, 'the count still reflects the whole queue')

    assert.equal(await store.ack(first.item.id), true)
    const next = await store.take()
    assert.equal(next.count, 1)
    assert.equal(next.item.id, '20261208-100200-000-eeee')

    assert.equal(await store.ack(next.item.id), true)
    const empty = await store.take()
    assert.equal(empty.item, null)
    assert.equal(empty.count, 0)
  } finally {
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('缺少 json 时从 PNG 文件头解析尺寸', async () => {
  const { dataDir, pendingDir } = await makeFixture()
  try {
    await addShot(pendingDir, '20261208-090000-000-cccc', { width: 123, height: 45, meta: false })
    const store = createPendingStore({ dataDir })
    const item = await store.head()
    assert.equal(item.width, 123)
    assert.equal(item.height, 45)
    assert.equal(item.mediaType, 'image/png')
  } finally {
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('超过 8 MiB 的条目被跳过并删除', async () => {
  const { dataDir, pendingDir } = await makeFixture()
  try {
    const oversized = Buffer.alloc(MAX_PENDING_BYTES + 1)
    makePng(10, 10).copy(oversized, 0)
    await addShot(pendingDir, '20261208-080000-000-big0', {
      bytes: oversized,
      createdAt: '2026-12-08T08:00:00.000Z',
    })
    await addShot(pendingDir, '20261208-090000-000-ok00', {
      createdAt: '2026-12-08T09:00:00.000Z',
    })
    const store = createPendingStore({ dataDir })
    const entries = await store.scan()
    assert.deepEqual(entries.map(entry => entry.id), ['20261208-090000-000-ok00'])
    const item = await store.head()
    assert.equal(item.id, '20261208-090000-000-ok00')
    await assert.rejects(fs.access(path.join(pendingDir, '20261208-080000-000-big0.png')))
    await assert.rejects(fs.access(path.join(pendingDir, '20261208-080000-000-big0.json')))
  } finally {
    await fs.rm(dataDir, { recursive: true, force: true })
  }
})

test('id 安全校验与排序辅助函数', () => {
  assert.equal(isSafePendingId('20261208-231700-123-ab12'), true)
  assert.equal(isSafePendingId('../evil'), false)
  assert.equal(isSafePendingId('a/b'), false)
  assert.equal(isSafePendingId(''), false)
  const sorted = sortPendingEntries([
    { id: 'b', createdAt: '2026-12-08T10:02:00.000Z', createdAtMs: Date.parse('2026-12-08T10:02:00.000Z') },
    { id: 'a', createdAt: '2026-12-08T10:01:00.000Z', createdAtMs: Date.parse('2026-12-08T10:01:00.000Z') },
  ])
  assert.deepEqual(sorted.map(entry => entry.id), ['a', 'b'])
})
