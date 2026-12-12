/**
 * 轮询开销基准：量出「切换工作区时插件到底花了多少 CPU」。
 *
 * 这个脚本不启动 DSH，而是在本机 Node 里复刻插件最热的两条路径：
 *   1. Client 侧 createPoller().tick()：每 800 ms 一次，含一次 querySelector 与一次 RPC；
 *   2. Host 侧 pending.scan()：每 400 ms 一次，含 readdir + 每个文件的 stat。
 *
 * 用法：node scripts/bench-polling.mjs [次数]
 * 输出单位统一为「每次调用的毫秒数」，便于和 16.7 ms 的一帧预算直接比较。
 */

import { readFileSync } from 'node:fs'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

import { createPendingStore } from '../src/host/pending.js'

const packageRoot = fileURLToPath(new URL('../', import.meta.url))
const rounds = Number.parseInt(process.argv[2] ?? '', 10) > 0 ? Number.parseInt(process.argv[2], 10) : 2000

const reactStub = {
  createElement: () => null,
  useState: initial => [initial, () => {}],
  useEffect: () => {},
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
}

function loadStoreModule() {
  const source = readFileSync(path.join(packageRoot, 'src/client/store.js'), 'utf8')
  const document = {
    visibilityState: 'visible',
    querySelector: selector => (selector === '[data-composer-card]' ? { nodeType: 1 } : null),
  }
  const sandbox = {
    React: reactStub,
    findComposer: doc => doc.querySelector('[data-composer-card]'),
    document,
    console,
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(`${source}\n;globalThis.__bench = { createStore, createPoller };`, sandbox, {
    filename: 'store.js',
  })
  return { api: sandbox.__bench, document }
}

function percentile(sorted, ratio) {
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)))
  return sorted[index]
}

function summarize(label, samples, rpcCalls, note) {
  const sorted = [...samples].sort((left, right) => left - right)
  const total = samples.reduce((sum, value) => sum + value, 0)
  const mean = total / samples.length
  console.log(
    [
      label.padEnd(30),
      `mean=${mean.toFixed(4)} ms`,
      `p50=${percentile(sorted, 0.5).toFixed(4)}`,
      `p95=${percentile(sorted, 0.95).toFixed(4)}`,
      `max=${sorted[sorted.length - 1].toFixed(4)}`,
      `rpc=${rpcCalls}`,
      note ? `(${note})` : '',
    ].join('  '),
  )
  return mean
}

/** 量 tick：pendingCount 决定它是否会再发一次 queue RPC。 */
async function benchTicks({ pendingCount, queueItem, label }) {
  const { api, document } = loadStoreModule()
  const store = api.createStore()
  store.applyHostState({ pendingCount, helper: { state: 'ready' }, compile: { state: 'ready' } })
  let rpcCalls = 0
  let now = 0
  const poller = api.createPoller({
    store,
    document,
    timers: { setInterval: () => 1, clearInterval: () => {} },
    now: () => now,
    intervalMs: 800,
    stateIntervalMs: 5000,
    insert: async () => ({ ok: true, verified: true }),
    request: async endpoint => {
      rpcCalls += 1
      if (endpoint === 'state') return { ok: true, value: { pendingCount, helper: { state: 'ready' } } }
      if (endpoint === 'queue') return { ok: true, value: queueItem ?? null }
      return { ok: true, value: {} }
    },
  })
  poller.start()
  for (let index = 0; index < 50; index += 1) {
    now += 800
    await poller.tick()
  }
  rpcCalls = 0
  const samples = []
  for (let index = 0; index < rounds; index += 1) {
    now += 800
    const startedAt = process.hrtime.bigint()
    await poller.tick()
    samples.push(Number(process.hrtime.bigint() - startedAt) / 1e6)
  }
  poller.stop()
  store.dispose()
  const mean = summarize(label, samples, rpcCalls, `每 ${rounds} 次 tick 发 ${rpcCalls} 次 RPC`)
  return { mean, rpcCalls }
}

async function benchScan({ fileCount, label }) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sa-bench-'))
  const pendingDir = path.join(dir, 'pending')
  await mkdir(pendingDir, { recursive: true })
  for (let index = 0; index < fileCount; index += 1) {
    const id = `bench${String(index).padStart(3, '0')}`
    await writeFile(path.join(pendingDir, `${id}.png`), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    await writeFile(
      path.join(pendingDir, `${id}.json`),
      JSON.stringify({ width: 640, height: 480, mediaType: 'image/png', createdAt: new Date().toISOString() }),
    )
  }
  const store = createPendingStore({ dataDir: dir })
  for (let index = 0; index < 20; index += 1) await store.scan()
  const samples = []
  for (let index = 0; index < rounds; index += 1) {
    const startedAt = process.hrtime.bigint()
    await store.scan()
    samples.push(Number(process.hrtime.bigint() - startedAt) / 1e6)
  }
  await store.dispose()
  await rm(dir, { recursive: true, force: true })
  return summarize(label, samples, 0, `${fileCount} 个文件 / 每次 scan`)
}

/** 量「取队首」这条路径：旧实现 head()+scan() 扫两遍目录，新实现 take() 只扫一遍。 */
async function benchQueuePath({ fileCount }) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sa-queue-'))
  const pendingDir = path.join(dir, 'pending')
  await mkdir(pendingDir, { recursive: true })
  for (let index = 0; index < fileCount; index += 1) {
    const id = `queued${String(index).padStart(3, '0')}`
    await writeFile(path.join(pendingDir, `${id}.png`), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    await writeFile(
      path.join(pendingDir, `${id}.json`),
      JSON.stringify({ width: 640, height: 480, mediaType: 'image/png', createdAt: new Date().toISOString() }),
    )
  }
  const store = createPendingStore({ dataDir: dir })
  for (let index = 0; index < 20; index += 1) await store.scan()
  const roundsHere = Math.max(50, Math.round(rounds / 20))

  const oldSamples = []
  for (let index = 0; index < roundsHere; index += 1) {
    const startedAt = process.hrtime.bigint()
    const item = await store.head()
    await store.scan()
    oldSamples.push(Number(process.hrtime.bigint() - startedAt) / 1e6)
    void item
  }

  // 不 ack：两条路径面对同一份 20 张图的队列，比较的才是「一次轮询扫几遍目录」。
  const newSamples = []
  for (let index = 0; index < roundsHere; index += 1) {
    const startedAt = process.hrtime.bigint()
    const { item } = await store.take()
    newSamples.push(Number(process.hrtime.bigint() - startedAt) / 1e6)
    void item
  }

  await store.dispose()
  await rm(dir, { recursive: true, force: true })
  const oldMean = summarize(`取队首 · 旧 head()+scan()`, oldSamples, 0, `${fileCount} 个文件`)
  const newMean = summarize(`取队首 · 新 take()`, newSamples, 0, `${fileCount} 个文件`)
  console.log(`  节省：${(100 * (1 - newMean / oldMean)).toFixed(1)}%`)
  return { oldMean, newMean }
}

console.log(`rounds=${rounds}  (Node ${process.version}, ${os.platform()} ${os.arch()})\n`)

const idle = await benchTicks({ pendingCount: 0, label: 'Client tick · 空闲(无待插入)' })
const busy = await benchTicks({ pendingCount: 1, queueItem: null, label: 'Client tick · 有排队但取空' })
const emptyScan = await benchScan({ fileCount: 0, label: 'Host scan · 空队列' })
const loadedScan = await benchScan({ fileCount: 20, label: 'Host scan · 20 张截图' })
await benchQueuePath({ fileCount: 20 })

const frameMs = 1000 / 60
console.log('\n换算成「每秒占用」：')
const perSecondClient = (1000 / 800) * idle.mean
const perSecondHost = (1000 / 1000) * emptyScan
const perSecondHostLoaded = (1000 / 1000) * loadedScan
console.log(`  Client 空闲轮询：${perSecondClient.toFixed(5)} ms/s  (一帧预算 ${frameMs.toFixed(2)} ms 的 ${((perSecondClient / frameMs) * 100).toFixed(3)}%)`)
console.log(`  Host  空队列扫描：${perSecondHost.toFixed(5)} ms/s  (一帧预算的 ${((perSecondHost / frameMs) * 100).toFixed(3)}%)`)
console.log(`  有排队时 Client：${((1000 / 800) * busy.mean).toFixed(5)} ms/s`)
console.log(`  20 张截图时 Host：${perSecondHostLoaded.toFixed(5)} ms/s`)
console.log(`\n  Host 侧旧配置（scan 400ms）：空队列 ${((1000 / 400) * emptyScan).toFixed(5)} ms/s，20 张 ${((1000 / 400) * loadedScan).toFixed(5)} ms/s`)
