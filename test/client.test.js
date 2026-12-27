import assert from 'node:assert'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const packageRoot = fileURLToPath(new URL('../', import.meta.url))
const HOST_STATE = {
  platform: 'win32',
  supported: true,
  hotkey: 'Alt+Shift+S',
  dataDir: 'C:\\Users\\tester\\AppData\\Local\\Temp\\dsh-screenshot-ask',
  version: '0.1.0',
  pendingCount: 0,
  helper: { state: 'ready', message: '' },
  compile: { state: 'ready', message: '' },
}

function createReactStub() {
  const createElement = (type, props, ...children) => ({ type, props: props || {}, children })
  return {
    createElement,
    Fragment: 'Fragment',
    useState: initial => [initial, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: factory => factory(),
    useCallback: callback => callback,
    useRef: () => ({ current: null }),
    useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
  }
}

async function loadClient() {
  const source = await readFile(path.join(packageRoot, 'client.js'), 'utf8')
  let descriptor
  const window = {
    __ModuleLoader__: {
      load(next) {
        descriptor = next
      },
    },
  }
  vm.runInNewContext(source, { window, console, setTimeout, clearTimeout })

  assert.ok(descriptor, 'client.js should call window.__ModuleLoader__.load')
  assert.equal(descriptor.id, '@local/dsh-jetu')
  const react = createReactStub()
  const module = descriptor.factory(name => {
    if (name === 'react') return react
    throw new Error(`unexpected require(${name})`)
  })
  assert.equal(typeof module.apply, 'function')
  return module
}

function createContext(module, options = {}) {
  const registrations = []
  const injectCalls = []
  const rpcCalls = []
  const timers = {
    sequence: 0,
    intervals: new Map(),
    cleared: [],
    setInterval(callback, intervalMs) {
      const id = (this.sequence += 1)
      this.intervals.set(id, intervalMs)
      return id
    },
    clearInterval(id) {
      this.cleared.push(id)
      this.intervals.delete(id)
    },
  }
  const lang = options.lang === 'en' ? 'en' : 'zh'
  const locale = {
    resolveText(text) {
      return lang === 'en' ? text.en : text.zh
    },
    subscribe: () => () => {},
    getSnapshot: () => ({ active: lang, locales: [], revision: 0 }),
  }
  const ctx = {
    connection: {
      rpc: {
        async call(channel, endpoint, payload) {
          rpcCalls.push({ channel, endpoint, payload })
          if (options.rpcCall) return options.rpcCall(channel, endpoint, payload)
          if (endpoint === 'state') return { ok: true, value: HOST_STATE }
          return { ok: true, value: {} }
        },
      },
    },
    slots: {
      inject(name, installer) {
        injectCalls.push(name)
        const dispose = installer()
        return typeof dispose === 'function' ? dispose : () => {}
      },
      register(entry, component) {
        const record = { entry, component }
        registrations.push(record)
        return () => {
          const index = registrations.indexOf(record)
          if (index >= 0) registrations.splice(index, 1)
        }
      },
    },
    locale,
    effect(callback) {
      return callback()
    },
  }
  const disposal = module.apply(ctx, Object.assign({ timers }, options.applyConfig || {}));
  return { registrations, injectCalls, rpcCalls, timers, dismissal: disposal };
}

function render(node) {
  if (Array.isArray(node)) return node.map(render)
  if (!node || typeof node !== 'object') return node
  if (typeof node.type === 'function') {
    const props = Object.assign({}, node.props)
    if (node.children.length > 0) props.children = node.children.length === 1 ? node.children[0] : node.children
    return render(node.type(props))
  }
  return { type: node.type, props: node.props, children: node.children.map(render) }
}

function findAll(node, predicate) {
  const found = []
  const visit = current => {
    if (Array.isArray(current)) {
      for (const item of current) visit(item)
      return
    }
    if (!current || typeof current !== 'object') return
    if (predicate(current)) found.push(current)
    for (const child of current.children || []) visit(child)
  }
  visit(node)
  return found
}

function textOf(node) {
  if (typeof node === 'string') return node
  if (!node || typeof node !== 'object') return ''
  return (node.children || []).map(textOf).join('')
}

test('apply registers only the composer button and settings section, and dispose clears everything', async () => {
  const module = await loadClient()
  assert.deepEqual([...module.inject], ['connection', 'slots', 'locale'])

  const env = createContext(module)
  const button = env.registrations.find(record => record.entry.id === 'screenshot-ask-button')
  const settings = env.registrations.find(record => record.entry.id === 'screenshot-ask')

  assert.ok(button, 'button slot should be registered')
  assert.equal(button.entry.name, 'conversation.input.left')
  assert.equal(button.entry.order, 15)
  assert.equal(button.entry.label, '截图提问')

  assert.ok(settings, 'settings slot should be registered')
  assert.equal(settings.entry.name, 'settings.section')
  assert.equal(settings.entry.order, 50)
  assert.equal(typeof settings.entry.label, 'function')
  assert.equal(settings.entry.label(), '截图提问')

  assert.equal(env.registrations.length, 2, 'the sidebar entry must be gone')
  assert.deepEqual(env.injectCalls, ['conversation.input.left', 'settings.section'])
  assert.equal(env.injectCalls.includes('sidebar.footer.action'), false)
  assert.equal(env.timers.intervals.size, 1)

  const dispose = env.dismissal
  assert.equal(typeof dispose, 'function')
  dispose()
  assert.equal(env.timers.intervals.size, 0)
  assert.deepEqual(env.timers.cleared, [1])
  assert.equal(env.registrations.length, 0)
})

test('applying twice disposes the previous instance instead of stacking registrations', async () => {
  const module = await loadClient()
  const first = createContext(module)
  const second = createContext(module)
  // 同一个模块记录被重新 apply（DSH 重新启用插件时的最短路径）：旧实例必须已释放。
  assert.equal(first.registrations.length, 0, 'the first instance must be disposed by the second apply')
  assert.equal(second.registrations.length, 2)
  assert.equal(second.timers.intervals.size, 1, 'only one poller may stay alive')
  second.dismissal()
})

test('a replayed bundle survives the duplicate factory registration error', async () => {
  const source = await readFile(path.join(packageRoot, 'client.js'), 'utf8')
  let loads = 0
  const window = {
    __ModuleLoader__: {
      load(descriptor) {
        loads += 1
        throw new Error(`client-modules: duplicate factory registration for "${descriptor.id}" (bundle executed twice without invalidate?)`)
      },
    },
  }
  // 重新启用时 DSH 会重放脚本；此时旧 factory 可能还在。重放本身幂等，
  // 脚本不能因此中断——中断的直接表现就是界面上的图标消失。
  assert.doesNotThrow(() => vm.runInNewContext(source, { window, console, setTimeout, clearTimeout }))
  assert.equal(loads, 1)

  const otherWindow = {
    __ModuleLoader__: {
      load() {
        throw new Error('client-modules: something else broke')
      },
    },
  }
  assert.throws(() => vm.runInNewContext(source, { window: otherWindow, console, setTimeout, clearTimeout }), /something else broke/)
})

test('a slot whose declaration is not ready yet is retried instead of breaking apply', async () => {
  const module = await loadClient()
  const registrations = []
  const queued = []
  let settingsAttempts = 0
  const timers = {
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout(callback, delayMs) {
      queued.push({ callback, delayMs })
      return queued.length
    },
    clearTimeout: () => {},
  }
  const ctx = {
    connection: {
      rpc: {
        async call(channel, endpoint) {
          if (endpoint === 'state') return { ok: true, value: HOST_STATE }
          return { ok: true, value: {} }
        },
      },
    },
    slots: {
      inject(name, installer) {
        if (name === 'settings.section' && settingsAttempts++ === 0) {
          throw new Error('slots.inject: "settings.section" is not declared yet')
        }
        installer()
        return () => {}
      },
      register(entry) {
        registrations.push(entry)
        return () => {}
      },
    },
    locale: { resolveText: text => text.zh, subscribe: () => () => {}, getSnapshot: () => ({ active: 'zh', locales: [], revision: 0 }) },
    effect(callback) {
      return callback()
    },
  }

  const dispose = module.apply(ctx, { timers })
  assert.equal(typeof dispose, 'function', 'apply must not throw when a slot is missing')
  assert.deepEqual(registrations.map(entry => entry.id), ['screenshot-ask-button'])
  assert.equal(queued.length, 1, 'the failed slot registration is scheduled for a retry')

  queued.shift().callback()
  assert.deepEqual(registrations.map(entry => entry.id), ['screenshot-ask-button', 'screenshot-ask'])
  dispose()
})

test('the settings label follows the active locale', async () => {
  const module = await loadClient()
  const env = createContext(module, { lang: 'en' })
  const settings = env.registrations.find(record => record.entry.id === 'screenshot-ask')
  assert.equal(settings.entry.label(), 'Screenshot ask')
  env.dismissal()
})

test('apply tolerates the DSH SyncedConfig proxy as its config argument', async () => {
  const module = await loadClient()
  const registrations = []
  const timers = {
    started: [],
    setInterval(callback, intervalMs) {
      const id = this.started.length + 1
      this.started.push(intervalMs)
      return id
    },
    clearInterval() {},
  }
  // Mirrors dsh-client-modules SyncedConfigActivation: every field name yields a ref object
  // with get/getSnapshot/subscribe, even when the Host never configured that field.
  const values = { timers }
  const refFor = field => ({
    get: () => values[field],
    getSnapshot: () => values[field],
    subscribe: () => () => {},
  })
  const syncedConfig = new Proxy({}, {
    get: (_target, property) => typeof property === 'string' ? refFor(property) : undefined,
    has: () => true,
  })

  const ctx = {
    connection: {
      rpc: {
        async call(channel, endpoint) {
          if (endpoint === 'state') return { ok: true, value: HOST_STATE }
          return { ok: true, value: {} }
        },
      },
    },
    slots: {
      inject(name, installer) {
        installer()
        return () => {}
      },
      register(entry, component) {
        registrations.push({ entry, component })
        return () => {}
      },
    },
    locale: { resolveText: text => text.zh, subscribe: () => () => {}, getSnapshot: () => ({ active: 'zh', locales: [], revision: 0 }) },
    effect(callback) {
      return callback()
    },
  }

  const dispose = module.apply(ctx, syncedConfig)
  assert.equal(typeof dispose, 'function')
  assert.equal(registrations.length, 2, 'both remaining slots should still register')
  assert.deepEqual(timers.started, [800], 'polling must use the unwrapped timer implementation')
  dispose()
})

test('the camera button calls capture and exposes title, aria-label and hotkey', async () => {
  const module = await loadClient()
  const env = createContext(module)
  const button = env.registrations.find(record => record.entry.id === 'screenshot-ask-button')

  const tree = render(button.component({}))
  const buttons = findAll(tree, node => node.type === 'button')
  assert.equal(buttons.length, 1)
  const target = buttons[0]
  assert.equal(target.props['aria-label'], '截图提问 (Alt+Shift+S)')
  assert.equal(target.props.title, '截图提问 (Alt+Shift+S)')
  assert.equal(target.props.type, 'button')

  await target.props.onClick()
  const captureCalls = env.rpcCalls.filter(call => call.endpoint === 'capture')
  assert.equal(captureCalls.length, 1)
  assert.equal(captureCalls[0].channel, '/screenshot-ask')
  assert.equal(captureCalls[0].endpoint, 'capture')
  assert.equal(Object.keys(captureCalls[0].payload).length, 0)

  // 成功时不弹提示：框选遮罩本身就是反馈，气泡会挡住输入框。
  const buttonText = () => textOf(render(button.component({})))
  assert.equal(buttonText().includes('已开始框选'), false)
  env.dismissal()
})

test('a failed capture still reports the reason next to the button', async () => {
  const module = await loadClient()
  const env = createContext(module, {
    rpcCall(channel, endpoint) {
      if (endpoint === 'state') return { ok: true, value: HOST_STATE }
      return { ok: false, error: { code: 'screenshot-ask/helper-unavailable', message: '助手未就绪' } }
    },
  })
  const button = env.registrations.find(record => record.entry.id === 'screenshot-ask-button')

  const target = findAll(render(button.component({})), node => node.type === 'button')[0]
  await target.props.onClick()

  const buttonText = () => textOf(render(button.component({})))
  assert.ok(buttonText().includes('助手'), 'the failure reason should be visible')
  env.dismissal()
})

test('the composer button is the only surface, so notices only render there', async () => {
  const module = await loadClient()
  const env = createContext(module)
  const buttonReg = env.registrations.find(record => record.entry.id === 'screenshot-ask-button')

  const buttonElement = buttonReg.component({})
  const store = buttonElement.props.store
  assert.ok(store, 'the wrapper should hand the store to the component')

  const buttonText = () => textOf(render(buttonReg.component({})))

  store.setNotice('info', '只在输入框显示', 'composer')
  assert.ok(buttonText().includes('只在输入框显示'))

  // 轮询类提示在没有输入框时不该冒出来；测试环境没有 document，因此这里是不可见的。
  store.setNotice('error', '轮询失败', 'poller')
  assert.equal(buttonText().includes('轮询失败'), false)

  // 侧栏入口已删除，历史 owner 值不应再渲染任何东西。
  store.setNotice('info', '侧栏残留', 'sidebar')
  assert.equal(buttonText().includes('侧栏残留'), false)

  store.clearNoticeFrom('composer')
  assert.equal(buttonText().includes('只在输入框显示'), false)
  env.dismissal()
})

test('the settings page renders status, actions, privacy notes and a close button', async () => {
  const module = await loadClient()
  let closed = false
  const env = createContext(module)
  const settings = env.registrations.find(record => record.entry.id === 'screenshot-ask')

  const tree = render(settings.component({ id: 'screenshot-ask', close: () => (closed = true) }))
  const headings = findAll(tree, node => node.type === 'h2')
  assert.equal(textOf(headings[0]), '截图提问')
  const actionTexts = findAll(tree, node => node.type === 'button').map(node => textOf(node))
  assert.ok(actionTexts.includes('立即截图'))
  assert.ok(actionTexts.includes('重启助手'))
  assert.ok(actionTexts.includes('刷新状态'))
  const closeButton = findAll(tree, node => node.type === 'button' && textOf(node) === '返回')[0]
  assert.ok(closeButton, 'settings page should have a back button')
  closeButton.props.onClick()
  assert.equal(closed, true)
  const notes = findAll(tree, node => node.type === 'li')
  assert.ok(notes.length >= 5, 'privacy section should list the protocol limits')

  const setHotkeyCalls = env.rpcCalls.filter(call => call.endpoint === 'setHotkey')
  assert.equal(setHotkeyCalls.length, 0)
  env.dismissal()
})

class FakeDataTransfer {
  constructor() {
    this.files = []
    this.items = { add: file => this.files.push(file) }
  }
}

class FakeClipboardEvent {
  constructor(type, init) {
    this.type = type
    this.clipboardData = init.clipboardData
    this.defaultPrevented = false
  }

  preventDefault() {
    this.defaultPrevented = true
  }
}

function createTestDocument(options = {}) {
  const state = { images: options.images ?? 0 }
  const composer = {
    querySelectorAll: selector => (selector === 'img' ? Array.from({ length: state.images }, () => ({})) : []),
  }
  return {
    visibilityState: 'visible',
    composer,
    body: {
      dispatchEvent(event) {
        if (event.type !== 'paste') return true
        const hasFiles = event.clipboardData && event.clipboardData.files.length > 0
        if (hasFiles && options.acceptFiles !== false) {
          event.preventDefault()
          if (options.render !== false) state.images += 1
        }
        return true
      },
    },
    querySelector: selector =>
      selector === '[data-composer-card]' && options.composer !== false ? composer : null,
  }
}

const QUEUE_ITEM = {
  id: 'shot-1',
  mediaType: 'image/png',
  width: 10,
  height: 10,
  createdAt: '2026-01-01T00:00:00.000Z',
  data: 'AQID',
}

async function waitFor(predicate, timeoutMs = 3000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return true
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  return false
}

function createPollerConfig(document) {
  return {
    document,
    atob,
    File,
    DataTransfer: FakeDataTransfer,
    ClipboardEvent: FakeClipboardEvent,
  }
}

test('a paste the host ignores keeps the screenshot pending instead of acknowledging it', async () => {
  const module = await loadClient()
  const document = createTestDocument({ acceptFiles: false })
  let queued = false
  const env = createContext(module, {
    applyConfig: createPollerConfig(document),
    rpcCall(channel, endpoint) {
      if (endpoint === 'state') return { ok: true, value: HOST_STATE }
      if (endpoint === 'queue') {
        if (queued) return { ok: true, value: null }
        queued = true
        return { ok: true, value: QUEUE_ITEM }
      }
      return { ok: true, value: {} }
    },
  })

  assert.equal(await waitFor(() => env.rpcCalls.some(call => call.endpoint === 'queue')), true)
  // insertScreenshot 会等待 waitMs(300ms) 之后才返回；确认这段时间过去后也没有 ack/dismiss。
  await new Promise(resolve => setTimeout(resolve, 450))
  assert.equal(env.rpcCalls.some(call => call.endpoint === 'ack'), false)
  assert.equal(env.rpcCalls.some(call => call.endpoint === 'dismiss'), false)
  env.dismissal()
})

test('a paste the host accepts but has not rendered yet is acknowledged once with an unverified notice', async () => {
  const module = await loadClient()
  const document = createTestDocument({ render: false })
  let queued = false
  const env = createContext(module, {
    applyConfig: createPollerConfig(document),
    rpcCall(channel, endpoint) {
      if (endpoint === 'state') return { ok: true, value: HOST_STATE }
      if (endpoint === 'queue') {
        if (queued) return { ok: true, value: null }
        queued = true
        return { ok: true, value: QUEUE_ITEM }
      }
      return { ok: true, value: {} }
    },
  })

  assert.equal(await waitFor(() => env.rpcCalls.some(call => call.endpoint === 'ack')), true)
  const acks = env.rpcCalls.filter(call => call.endpoint === 'ack')
  assert.equal(acks.length, 1)
  assert.equal(acks[0].payload.id, 'shot-1')
  assert.equal(env.rpcCalls.some(call => call.endpoint === 'dismiss'), false)
  env.dismissal()
})

