import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  findComposer,
  insertScreenshot,
  insertViaPaste,
  toFile,
} from '../src/client/insert.js'

class FakeDataTransfer {
  constructor() {
    this._files = []
    this.items = {
      add: file => {
        this._files.push(file)
      },
    }
  }

  get files() {
    return this._files
  }

  get types() {
    return this._files.length > 0 ? ['Files'] : []
  }
}

class FakeClipboardEvent {
  constructor(type, init) {
    this.type = type
    this.bubbles = init?.bubbles === true
    this.cancelable = init?.cancelable === true
    this.clipboardData = init?.clipboardData ?? null
    this.defaultPrevented = false
  }

  preventDefault() {
    this.defaultPrevented = true
  }
}

/** 模拟 DSH 的 document 级 paste 路由：非可编辑来源的 paste 会被接住。 */
function createDocument(options = {}) {
  const document = {
    images: options.images ?? 0,
    events: [],
    body: null,
    querySelectorCount: 0,
    addEventListener() {},
  }
  const composer = {
    images: 0,
    querySelectorAll(selector) {
      if (selector !== 'img') return []
      return Array.from({ length: document.images }, () => ({ tagName: 'IMG' }))
    },
  }
  document.body = {
    dispatchEvent(event) {
      document.events.push(event)
      const hasFiles = event.clipboardData && event.clipboardData.files.length > 0
      if (event.type === 'paste' && hasFiles && options.acceptFiles !== false) {
        event.preventDefault()
        if (options.render !== false) document.images += 1
      }
      return true
    },
  }
  document.querySelector = selector => {
    document.querySelectorCount += 1
    return selector === '[data-composer-card]' && options.composer !== false ? composer : null
  }
  document.composer = composer
  return document
}

function createEnv(extra = {}) {
  return Object.assign({ DataTransfer: FakeDataTransfer, ClipboardEvent: FakeClipboardEvent }, extra)
}

test('toFile builds a PNG File from base64', async () => {
  const file = toFile('AQID', 'image/png', 'abc123')
  assert.equal(file.name, 'screenshot-abc123.png')
  assert.equal(file.type, 'image/png')
  assert.equal(file.size, 3)
  const bytes = new Uint8Array(await file.arrayBuffer())
  assert.deepEqual([...bytes], [1, 2, 3])
})

test('insertViaPaste dispatches one bubbling paste with a Files clipboard on body', () => {
  const document = createDocument()
  const file = toFile('AQID', 'image/png', 'paste-1')
  const result = insertViaPaste(document, file, createEnv())

  assert.equal(result.ok, true)
  assert.equal(result.strategy, 'paste')
  assert.equal(result.handled, true)
  assert.deepEqual(document.events.map(event => event.type), ['paste'])
  const event = document.events[0]
  assert.equal(event.bubbles, true)
  assert.equal(event.cancelable, true)
  assert.deepEqual(event.clipboardData.types, ['Files'])
  assert.equal(event.clipboardData.files.length, 1)
  assert.equal(event.clipboardData.files[0], file)
})

test('insertViaPaste reports handled=false when the host ignores the paste', () => {
  const document = createDocument({ acceptFiles: false })
  const file = toFile('AQID', 'image/png', 'paste-2')
  const result = insertViaPaste(document, file, createEnv())
  assert.equal(result.ok, true)
  assert.equal(result.handled, false)
})

test('insertViaPaste fails with a Chinese reason when ClipboardEvent is unavailable', () => {
  const document = createDocument()
  const file = toFile('AQID', 'image/png', 'no-ce')
  const result = insertViaPaste(document, file, { DataTransfer: FakeDataTransfer })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'unsupported-paste')
  assert.match(result.reason, /ClipboardEvent/)
  assert.match(result.reason, /[一-龥]/)
  assert.equal(document.events.length, 0)
})

test('insertViaPaste fails with a Chinese reason when DataTransfer is unavailable', () => {
  const document = createDocument()
  const file = toFile('AQID', 'image/png', 'no-dt')
  const result = insertViaPaste(document, file, { ClipboardEvent: FakeClipboardEvent })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'unsupported-paste')
  assert.match(result.reason, /DataTransfer/)
  assert.match(result.reason, /[一-龥]/)
  assert.equal(document.events.length, 0)
})

test('insertScreenshot returns no-composer when the composer is missing', async () => {
  const document = createDocument({ composer: false })
  const file = toFile('AQID', 'image/png', 'none')
  const result = await insertScreenshot({ document, file, env: createEnv(), waitMs: 0 })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'no-composer')
  assert.match(result.reason, /输入框/)
  assert.equal(findComposer({ querySelector: () => null }), null)
  assert.equal(document.events.length, 0)
})

test('insertScreenshot reports verified=true when the composer image count grows', async () => {
  const document = createDocument({ images: 1 })
  const file = toFile('AQID', 'image/png', 'verified')
  const result = await insertScreenshot({ document, file, env: createEnv(), waitMs: 0 })
  assert.equal(result.ok, true)
  assert.equal(result.verified, true)
  assert.equal(result.strategy, 'paste')
})

test('insertScreenshot returns ok but unverified when the host accepted the paste but renders later', async () => {
  const document = createDocument({ images: 2, render: false })
  const file = toFile('AQID', 'image/png', 'unverified')
  const result = await insertScreenshot({ document, file, env: createEnv(), waitMs: 0 })
  assert.equal(result.ok, true)
  assert.equal(result.handled, true)
  assert.equal(result.verified, false)
  assert.match(result.reason, /未能确认/)
})

test('insertScreenshot reports paste-not-handled when the host ignores the paste', async () => {
  const document = createDocument({ images: 2, acceptFiles: false })
  const file = toFile('AQID', 'image/png', 'ignored')
  const result = await insertScreenshot({ document, file, env: createEnv(), waitMs: 0 })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'paste-not-handled')
  assert.match(result.reason, /保留/)
})

test('insertScreenshot fails when the page has no body to dispatch on', async () => {
  const file = toFile('AQID', 'image/png', 'no-body')
  const result = await insertScreenshot({
    document: { querySelector: () => ({ querySelectorAll: () => [] }) },
    file,
    env: createEnv(),
    waitMs: 0,
  })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'no-document')
  assert.match(result.reason, /[一-龥]/)
})
