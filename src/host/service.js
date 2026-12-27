/**
 * 截图提问 Host 服务：编译并拉起本机截屏助手、维护待插入队列、分发 owner RPC。
 *
 * 设计约束：
 * - apply/start 不阻塞 DSH 启动，编译在后台进行。
 * - 所有对外错误都映射为安全中文，不产生未处理 rejection。
 * - 构造函数支持注入 spawn/build/now/dataDir/platform，便于单元测试。
 */

import { spawn as nodeSpawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildHelper } from './build.js'
import { DEFAULT_HOTKEY, normalizeHotkey } from './hotkey.js'
import { writeFileAtomic } from './image.js'
import { createPendingStore } from './pending.js'
import { readSettings, writeSettings } from './settings.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN_ROOT = path.resolve(HERE, '..', '..')

// pending 目录的兜底轮询：客户端本身每 800ms 会问一次队列并顺带刷新数量，
// 这里只负责「没有客户端轮询时」保持计数准确，没必要 400ms 扫一次目录。
const SCAN_INTERVAL_MS = 1000
// 与 queue() 复用同一次扫描结果的窗口，避免同一时刻扫两遍 pending。
const SCAN_SHARE_MS = 500
const STATUS_INTERVAL_MS = 250
const STATUS_STALE_MS = 10000
const CAPTURE_STALE_MS = 180000
const RESTART_WINDOW_MS = 60000
const MAX_RESTARTS = 3
const RESTART_DELAY_MS = 800
const STOP_WAIT_MS = 2000
const INSTANCE_EXIT_WINDOW_MS = 5000
const VERSION_FALLBACK = '0.2.7'

class RpcError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'RpcError'
    this.code = code
  }
}

function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } }
}

function safeMessage(error, fallback) {
  if (typeof error?.message === 'string' && error.message.trim() !== '') return error.message
  return fallback
}

/** 判断进程号是否仍然存活；Windows 上 process.kill(pid, 0) 也可用。 */
function defaultIsPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

function parsePid(text) {
  const value = Number(String(text ?? '').trim())
  return Number.isInteger(value) && value > 0 ? value : null
}

/**
 * 解析数据目录。
 * @param {{dataDir?: string}} config
 * @param {{dataDir?: string}} deps
 * @returns {string}
 */
export function resolveDataDir(config = {}, deps = {}) {
  if (typeof deps.dataDir === 'string' && deps.dataDir.trim() !== '') return path.resolve(deps.dataDir)
  if (typeof config?.dataDir === 'string' && config.dataDir.trim() !== '') return path.resolve(config.dataDir)
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  return path.join(localAppData, 'dsh-screenshot-ask')
}

async function readPackageVersion(pluginRoot) {
  try {
    const text = await fs.readFile(path.join(pluginRoot, 'package.json'), 'utf8')
    const parsed = JSON.parse(text)
    if (typeof parsed?.version === 'string' && parsed.version.trim() !== '') return parsed.version.trim()
  } catch {
    // 回退到协议默认版本。
  }
  return VERSION_FALLBACK
}

/**
 * 创建 Host 服务实例。
 * @param {object} ctx Cordis 上下文（当前实现不直接使用，保留给生命周期扩展）。
 * @param {{dataDir?: string, hotkey?: string}} config 插件配置。
 * @param {{
 *   spawn?: typeof nodeSpawn,
 *   build?: (options: object) => Promise<{ok: boolean, exePath?: string, message?: string}>,
 *   now?: () => number,
 *   dataDir?: string,
 *   platform?: string,
 *   pluginRoot?: string,
 * }} deps
 */
export function createHostService(ctx, config = {}, deps = {}) {
  return new HostService(ctx, config ?? {}, deps ?? {})
}

class HostService {
  constructor(ctx, config, deps) {
    this.ctx = ctx
    this.config = config
    this.now = typeof deps.now === 'function' ? deps.now : Date.now
    this.spawnImpl = typeof deps.spawn === 'function' ? deps.spawn : nodeSpawn
    this.buildImpl = typeof deps.build === 'function'
      ? deps.build
      : typeof deps.build?.buildHelper === 'function'
        ? deps.build.buildHelper
        : buildHelper
    this.platform = typeof deps.platform === 'string' ? deps.platform : process.platform
    this.supported = this.platform === 'win32'
    this.dataDir = resolveDataDir(config, deps)
    this.pluginRoot = typeof deps.pluginRoot === 'string' ? deps.pluginRoot : PLUGIN_ROOT
    this.defaultHotkey = DEFAULT_HOTKEY
    const configuredHotkey = normalizeHotkey(config?.hotkey)
    if (configuredHotkey.ok) this.defaultHotkey = configuredHotkey.hotkey

    this.runtimeDir = path.join(this.dataDir, 'runtime')
    this.logsDir = path.join(this.dataDir, 'logs')
    this.statusFile = path.join(this.runtimeDir, 'status.json')
    this.triggerFile = path.join(this.runtimeDir, 'trigger')
    this.helperLog = path.join(this.logsDir, 'helper.log')
    this.pluginLog = path.join(this.logsDir, 'plugin.log')

    this.hotkey = this.defaultHotkey
    this.version = VERSION_FALLBACK
    this.versionPromise = readPackageVersion(this.pluginRoot).then(version => {
      this.version = version
      return version
    })

    this.timers = new Set()
    this.child = null
    this.externalPid = null
    this.stopPromise = null
    this.childStartedAt = 0
    this.isPidAlive = typeof deps.isPidAlive === 'function' ? deps.isPidAlive : defaultIsPidAlive
    this.exePath = null
    this.started = false
    this.disposed = false
    this.triggerSeq = 0
    this.restartTimes = []
    this.restartTimer = null
    this.restartScheduled = false
    this.statusTimer = null
    this.scanTimer = null
    this.lastScanAt = 0
    this.lastStatusMtime = 0
    this.lastStatusText = ''
    this.lastProgressAt = 0

    this.state = {
      platform: this.platform,
      supported: this.supported,
      hotkey: this.hotkey,
      dataDir: this.dataDir,
      helper: { state: this.supported ? 'stopped' : 'unavailable', ...(this.supported ? {} : { message: '当前系统不是 Windows，无法使用原生截屏。' }) },
      compile: { state: 'idle', message: '等待编译截屏助手。' },
      pendingCount: 0,
      version: VERSION_FALLBACK,
    }

    this.pending = createPendingStore({
      dataDir: this.dataDir,
      logger: message => { void this.log(message) },
      now: this.now,
    })

    this.handleRpc = this.handleRpc.bind(this)
  }

  /** 已注册的定时器数量（测试用）。 */
  get timerCount() {
    return this.timers.size
  }

  /**
   * 启动服务：读取设置、后台编译/拉起助手、启动 pending 扫描。
   * 返回的 Promise 只用于测试等待初始化；生产入口不 await。
   * @returns {Promise<void>}
   */
  start() {
    if (this.disposed) return Promise.resolve()
    if (this.started) return this.readyPromise
    this.started = true
    this.startScanTimer()
    this.readyPromise = this.initialize().catch(error => {
      this.log(`初始化失败：${String(error?.stack ?? error)}`)
      this.state.compile = { state: 'error', message: '截图提问服务初始化失败，请查看 logs/plugin.log。' }
      this.setHelper('unavailable', '截图提问服务初始化失败，请查看 logs/plugin.log。')
    })
    return this.readyPromise
  }

  async initialize() {
    await this.ensureDirectories()
    if (this.disposed) return
    await this.refreshPendingCount(true)
    const settings = await readSettings(this.dataDir, { hotkey: this.defaultHotkey })
    this.hotkey = settings.hotkey
    this.state.hotkey = this.hotkey

    if (!this.supported) {
      this.state.compile = { state: 'idle', message: '当前系统不是 Windows，无法使用原生截屏。' }
      this.setHelper('unavailable', '当前系统不是 Windows，无法使用原生截屏。')
      return
    }
    await this.compileAndLaunch()
  }

  async ensureDirectories() {
    await Promise.all([
      fs.mkdir(this.dataDir, { recursive: true }),
      fs.mkdir(this.runtimeDir, { recursive: true }),
      fs.mkdir(path.join(this.dataDir, 'pending'), { recursive: true }),
      fs.mkdir(path.join(this.dataDir, 'builder'), { recursive: true }),
      fs.mkdir(this.logsDir, { recursive: true }),
    ])
  }

  /** 追加 Host 日志；失败静默。 */
  async log(message) {
    try {
      await fs.mkdir(this.logsDir, { recursive: true })
      await fs.appendFile(this.pluginLog, `[${new Date().toISOString()}] ${String(message)}\n`, 'utf8')
    } catch {
      // 日志不是关键路径。
    }
  }

  setTimer(callback, intervalMs, repeat = true) {
    const timer = repeat
      ? setInterval(callback, intervalMs)
      : setTimeout(callback, intervalMs)
    timer.unref?.()
    this.timers.add(timer)
    return timer
  }

  clearTimer(timer) {
    if (timer === null || timer === undefined) return
    clearTimeout(timer)
    this.timers.delete(timer)
  }

  startScanTimer() {
    if (this.scanTimer !== null) return
    const tick = () => {
      this.refreshPendingCount().catch(error => {
        this.log(`扫描 pending 失败：${String(error?.message ?? error)}`)
      })
    }
    this.scanTimer = this.setTimer(tick, SCAN_INTERVAL_MS, true)
    tick()
  }

  async refreshPendingCount(force = false) {
    const now = this.now()
    // 与 queue() 共享一次扫描结果：轮询刚扫过目录时，定时器不必再扫一遍。
    if (!force && now - this.lastScanAt < SCAN_SHARE_MS) return
    this.lastScanAt = now
    try {
      const entries = await this.pending.scan()
      if (!this.disposed) this.state.pendingCount = entries.length
    } catch (error) {
      this.log(`刷新 pending 数量失败：${String(error?.message ?? error)}`)
    }
  }

  setHelper(state, message, pid) {
    const helper = { state }
    if (typeof message === 'string' && message.trim() !== '') helper.message = message
    if (Number.isInteger(pid) && pid > 0) helper.pid = pid
    this.state.helper = helper
  }

  async compileAndLaunch() {
    if (this.disposed || !this.supported) return
    this.state.compile = { state: 'building', message: '正在编译截屏助手，首次使用需要几秒钟…' }
    this.log('开始编译截屏助手')
    let result
    try {
      result = await this.buildImpl({
        pluginRoot: this.pluginRoot,
        dataDir: this.dataDir,
        logger: message => { void this.log(message) },
      })
    } catch (error) {
      result = { ok: false, message: `截屏助手编译失败：${safeMessage(error, '未知错误')}` }
    }
    if (this.disposed) return
    if (!result || result.ok !== true || typeof result.exePath !== 'string') {
      const candidate = typeof result?.message === 'string' && result.message.trim() !== ''
        ? result.message
        : typeof result?.error === 'string' && result.error.trim() !== ''
          ? result.error
          : ''
      const message = candidate !== '' ? candidate : '截屏助手编译失败，请查看 logs/build.log。'
      this.state.compile = { state: 'error', message }
      this.setHelper('unavailable', message)
      this.log(message)
      return
    }
    this.exePath = result.exePath
    this.state.compile = { state: 'ready', message: '截屏助手已就绪。' }
    await this.launchHelper()
  }

  async launchHelper() {
    if (this.disposed || !this.supported) return
    if (!this.exePath) return
    // 先等旧进程真正退出，再拉起新进程，避免单实例 Mutex 竞态。
    if (this.stopPromise !== null) await this.stopPromise.catch(() => {})
    await this.stopHelper({ wait: true })
    if (this.disposed) return

    const existingPid = await this.readHelperPid()
    if (existingPid !== null && this.isPidAlive(existingPid)) {
      await this.adoptExternalHelper(existingPid)
      return
    }
    this.externalPid = null

    this.setHelper('starting', '截屏助手正在启动…')
    const args = [
      '--pending-dir', path.join(this.dataDir, 'pending'),
      '--status-file', this.statusFile,
      '--trigger-file', this.triggerFile,
      '--hotkey', this.hotkey,
      '--parent-pid', String(process.pid),
      '--log', this.helperLog,
    ]

    let child
    try {
      child = this.spawnImpl(this.exePath, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      const message = `无法启动截屏助手：${safeMessage(error, '未知错误')}`
      this.log(message)
      this.setHelper('failed', message)
      this.requestRestart('启动失败')
      return
    }

    this.child = child
    this.childStartedAt = this.now()
    this.lastProgressAt = this.now()
    this.lastStatusMtime = 0
    this.lastStatusText = ''
    this.setHelper('starting', '截屏助手正在启动…', child?.pid)

    const appendOutput = chunk => {
      const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
      fs.mkdir(this.logsDir, { recursive: true })
        .then(() => fs.appendFile(this.helperLog, text, 'utf8'))
        .catch(() => {})
    }
    child?.stdout?.on?.('data', appendOutput)
    child?.stderr?.on?.('data', appendOutput)
    child?.on?.('error', error => {
      this.log(`截屏助手进程错误：${safeMessage(error, '未知错误')}`)
      if (this.child === child) {
        this.setHelper('failed', `截屏助手进程错误：${safeMessage(error, '未知错误')}`)
        this.requestRestart('启动失败')
      }
    })
    const onTermination = (code, signal) => {
      void this.handleHelperTermination(child, code, signal)
    }
    child?.once?.('exit', onTermination)
    child?.once?.('close', onTermination)

    this.startStatusTimer()
    await this.pollStatus()
  }

  async handleHelperTermination(child, code, signal) {
    if (this.child !== child) return
    this.child = null
    this.externalPid = null
    this.stopStatusTimer()
    if (this.disposed) return
    const lifetime = this.childStartedAt > 0 ? this.now() - this.childStartedAt : 0
    this.childStartedAt = 0
    const detail = signal ? `信号 ${signal}` : `退出码 ${code ?? '未知'}`
    this.log(`截屏助手已退出（${detail}，存活 ${lifetime}ms）`)

    // 退出码 0 且短命，通常是另一个 QuickShot 实例已持有单实例 Mutex。
    // 如果 helper.pid 指向的进程仍存活，直接复用该实例，而不是进入重启循环。
    if ((code === 0 || code === '0') && lifetime < INSTANCE_EXIT_WINDOW_MS) {
      const existingPid = await this.readHelperPid()
      if (existingPid !== null && this.isPidAlive(existingPid)) {
        this.log(`检测到已有截屏助手实例（pid ${existingPid}），复用该实例。`)
        await this.adoptExternalHelper(existingPid)
        return
      }
    }

    this.setHelper('failed', `截屏助手已退出（${detail}），正在尝试重启。`)
    this.requestRestart('意外退出')
  }

  async adoptExternalHelper(pid) {
    if (this.disposed) return
    this.child = null
    this.externalPid = pid
    this.childStartedAt = 0
    this.lastStatusMtime = 0
    this.lastStatusText = ''
    this.lastProgressAt = this.now()
    this.setHelper('starting', '检测到已有截屏助手实例，正在复用…', pid)
    this.startStatusTimer()
    await this.pollStatus()
  }

  async readHelperPid() {
    try {
      const text = await fs.readFile(path.join(this.runtimeDir, 'helper.pid'), 'utf8')
      return parsePid(text)
    } catch {
      return null
    }
  }

  startStatusTimer() {
    if (this.statusTimer !== null) return
    this.statusTimer = this.setTimer(() => {
      this.pollStatus().catch(error => {
        this.log(`读取助手状态失败：${String(error?.message ?? error)}`)
      })
    }, STATUS_INTERVAL_MS, true)
  }

  stopStatusTimer() {
    if (this.statusTimer === null) return
    this.clearTimer(this.statusTimer)
    this.statusTimer = null
  }

  async pollStatus() {
    if (this.disposed) return
    if (this.child === null && this.externalPid === null) return
    if (this.child === null && this.externalPid !== null && !this.isPidAlive(this.externalPid)) {
      const deadPid = this.externalPid
      this.externalPid = null
      this.stopStatusTimer()
      this.log(`复用的截屏助手进程已退出（pid ${deadPid}）。`)
      this.setHelper('failed', '截屏助手进程已退出，正在尝试重启。')
      this.requestRestart('意外退出')
      return
    }
    const currentPid = this.child?.pid ?? this.externalPid
    if (currentPid === undefined || currentPid === null) return
    let stat
    let text
    try {
      stat = await fs.stat(this.statusFile)
      text = await fs.readFile(this.statusFile, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        this.log(`读取 status.json 失败：${String(error?.message ?? error)}`)
      }
      if (this.now() - this.lastProgressAt > STATUS_STALE_MS) {
        this.requestRestart('状态文件长时间未更新')
      }
      return
    }

    const changed = stat.mtimeMs !== this.lastStatusMtime || text !== this.lastStatusText
    if (changed) {
      this.lastStatusMtime = stat.mtimeMs
      this.lastStatusText = text
      this.lastProgressAt = this.now()
    }

    let status = null
    try {
      status = JSON.parse(text)
    } catch {
      status = null
    }
    if (status !== null && typeof status === 'object') {
      const name = typeof status.state === 'string' ? status.state : ''
      if (name === 'ready') {
        this.setHelper('ready', undefined, currentPid)
      } else if (name === 'starting') {
        this.setHelper('starting', '截屏助手正在启动…', currentPid)
      } else if (name === 'capturing') {
        this.setHelper('capturing', '正在截图…', currentPid)
      } else if (name === 'captured') {
        this.setHelper('ready', '截图已保存，等待插入输入框。', currentPid)
      } else if (name === 'failed') {
        const message = typeof status.message === 'string' && status.message.trim() !== ''
          ? status.message
          : '截屏助手启动失败。'
        this.setHelper('failed', message, currentPid)
        // 截图过程失败是瞬时错误，助手会自行回到 ready，不应触发进程重启。
        if (!message.includes('截图失败')) this.requestRestart('启动失败')
        return
      }
    }

    const capturingState = this.state.helper.state === 'capturing'
    const staleLimit = capturingState ? CAPTURE_STALE_MS : STATUS_STALE_MS
    if ((this.state.helper.state === 'starting' || capturingState)
      && this.now() - this.lastProgressAt > staleLimit) {
      this.requestRestart('状态文件长时间未更新')
    }
  }

  requestRestart(reason) {
    if (this.disposed || this.restartScheduled) return
    const current = this.now()
    this.restartTimes = this.restartTimes.filter(timestamp => current - timestamp < RESTART_WINDOW_MS)
    if (this.restartTimes.length >= MAX_RESTARTS) {
      this.log(`60 秒内重启次数达到上限，停止自动重启（${reason}）`)
      this.setHelper('failed', '截屏助手多次启动失败，已停止自动重启。请查看 logs/helper.log 后点击“重启助手”。')
      void this.stopHelper({ wait: true })
      return
    }
    this.restartTimes.push(current)
    this.restartScheduled = true
    this.setHelper('restarting', `截屏助手${reason}，正在重启…`)
    const stopped = this.stopHelper({ wait: true })
    this.restartTimer = this.setTimer(() => {
      this.timers.delete(this.restartTimer)
      this.restartTimer = null
      this.restartScheduled = false
      stopped.then(() => this.launchHelper()).catch(error => {
        this.log(`重启截屏助手失败：${String(error?.message ?? error)}`)
      })
    }, RESTART_DELAY_MS, false)
  }

  async stopHelper(options = {}) {
    const wait = options.wait !== false
    this.stopStatusTimer()
    const child = this.child
    this.child = null
    if (child === null || child === undefined) {
      if (wait && this.stopPromise !== null) await this.stopPromise.catch(() => {})
      return
    }
    let resolved = false
    let exited = null
    if (typeof child.once === 'function') {
      let resolveExit = null
      let timer = null
      exited = new Promise(resolve => { resolveExit = resolve })
      const finish = () => {
        if (resolved) return
        resolved = true
        if (timer !== null) this.clearTimer(timer)
        resolveExit()
        if (this.stopPromise === exited) this.stopPromise = null
      }
      child.once('exit', finish)
      child.once('close', finish)
      timer = this.setTimer(finish, STOP_WAIT_MS, false)
      this.stopPromise = exited
    } else {
      this.stopPromise = Promise.resolve()
    }
    try {
      child.kill?.()
    } catch (error) {
      this.log(`结束截屏助手进程失败：${String(error?.message ?? error)}`)
    }
    if (wait && exited !== null) await exited
  }

  async capture() {
    if (!this.supported) {
      throw new RpcError('screenshot-ask/helper-unavailable', this.state.helper.message || '当前系统不是 Windows，无法使用原生截屏。')
    }
    if (this.state.compile.state === 'building') {
      throw new RpcError('screenshot-ask/helper-unavailable', '截屏助手正在编译，请稍候再试。')
    }
    if (this.state.compile.state === 'error') {
      throw new RpcError('screenshot-ask/helper-unavailable', this.state.compile.message || '截屏助手编译失败，暂时无法截图。')
    }
    if ((this.child === null && this.externalPid === null) || this.state.helper.state !== 'ready') {
      throw new RpcError('screenshot-ask/helper-unavailable', this.state.helper.message || '截屏助手尚未就绪，请稍候再试。')
    }
    const nonce = `${this.now()}-${++this.triggerSeq}`
    try {
      await writeFileAtomic(this.triggerFile, nonce)
    } catch (error) {
      this.log(`写入 trigger 失败：${String(error?.message ?? error)}`)
      throw new RpcError('screenshot-ask/helper-unavailable', '无法写入截图触发文件，请检查数据目录权限。')
    }
    return { started: true }
  }

  async queue() {
    const { item, count } = await this.pending.take()
    this.lastScanAt = this.now()
    if (!this.disposed) this.state.pendingCount = count
    return item
  }

  async ack(id) {
    await this.pending.ack(id)
    await this.refreshPendingCount(true)
    return { removed: true }
  }

  async dismiss(id) {
    await this.pending.dismiss(id)
    await this.refreshPendingCount(true)
    return { removed: true }
  }

  async restartHelper() {
    this.restartTimes = []
    this.restartScheduled = false
    if (this.restartTimer !== null) {
      this.clearTimer(this.restartTimer)
      this.restartTimer = null
    }
    await this.stopHelper({ wait: true })
    if (!this.supported || this.disposed) return
    if (this.exePath !== null && this.state.compile.state === 'ready') {
      await this.launchHelper()
    } else if (this.state.compile.state !== 'building') {
      this.compileAndLaunch().catch(error => {
        this.log(`重新编译截屏助手失败：${String(error?.message ?? error)}`)
      })
    }
  }

  async setHotkey(value) {
    const parsed = normalizeHotkey(value)
    if (!parsed.ok) throw new RpcError('screenshot-ask/invalid-hotkey', parsed.message)
    const previous = await readSettings(this.dataDir, { hotkey: this.defaultHotkey })
    try {
      await writeSettings(this.dataDir, { ...previous, hotkey: parsed.hotkey })
    } catch (error) {
      this.log(`保存 settings.json 失败：${String(error?.message ?? error)}`)
      throw new RpcError('screenshot-ask/settings-write-failed', '保存快捷键设置失败，请检查数据目录权限。')
    }
    this.hotkey = parsed.hotkey
    this.state.hotkey = parsed.hotkey
    await this.restartHelper()
    return this.getState()
  }

  async getState() {
    await this.versionPromise.catch(() => VERSION_FALLBACK)
    return {
      platform: this.platform,
      supported: this.supported,
      hotkey: this.hotkey,
      dataDir: this.dataDir,
      helper: { ...this.state.helper },
      compile: { ...this.state.compile },
      pendingCount: this.state.pendingCount,
      version: this.version,
    }
  }

  async handleRpc(endpoint, payload, signal, peer) {
    if (peer?.principal?.kind !== 'owner') {
      return failure('screenshot-ask/forbidden', '截图提问只允许当前 DSH 所有者调用。')
    }
    if (signal?.aborted) {
      return failure('screenshot-ask/aborted', '截图提问请求已取消。')
    }
    try {
      const body = payload !== null && typeof payload === 'object' ? payload : {}
      switch (endpoint) {
        case 'state':
          return { ok: true, value: await this.getState() }
        case 'capture':
          return { ok: true, value: await this.capture() }
        case 'queue':
          return { ok: true, value: await this.queue() }
        case 'ack':
        case 'dismiss': {
          if (typeof body.id !== 'string' || body.id.trim() === '') {
            throw new RpcError('screenshot-ask/bad-request', '缺少截图编号。')
          }
          const id = body.id.trim()
          const value = endpoint === 'ack' ? await this.ack(id) : await this.dismiss(id)
          return { ok: true, value }
        }
        case 'restart':
          await this.restartHelper()
          return { ok: true, value: await this.getState() }
        case 'setHotkey':
          return { ok: true, value: await this.setHotkey(body.hotkey) }
        default:
          return failure('screenshot-ask/not-found', '请求的截图提问操作不存在。')
      }
    } catch (error) {
      if (error instanceof RpcError) return failure(error.code, error.message)
      this.log(`RPC ${endpoint} 失败：${String(error?.stack ?? error)}`)
      return failure('screenshot-ask/internal', '截图提问操作失败，请稍后重试或查看 logs/plugin.log。')
    }
  }

  /** 释放全部定时器、结束助手进程。 */
  async dispose() {
    if (this.disposed) return
    this.disposed = true
    if (this.scanTimer !== null) {
      this.clearTimer(this.scanTimer)
      this.scanTimer = null
    }
    this.stopStatusTimer()
    if (this.restartTimer !== null) {
      this.clearTimer(this.restartTimer)
      this.restartTimer = null
    }
    for (const timer of [...this.timers]) this.clearTimer(timer)
    await this.stopHelper({ wait: true })
    await this.pending.dispose()
  }
}
