/**
 * pending 队列：扫描 <dataDir>/pending 下的 png/jpg 与配对 json，
 * 按时间排序读取队首，并按 id 删除（ack/dismiss 幂等）。
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { parseImageSize, mediaTypeFromPath, toBase64 } from './image.js'

/** 单张截图上限：8 MiB（base64 前）。 */
export const MAX_PENDING_BYTES = 8 * 1024 * 1024

/** 队首读取后保留的占位时间，防止并发/轮询重复返回同一 id。 */
export const RESERVATION_TTL_MS = 30000

const IMAGE_FILE_PATTERN = /^(.+)\.(png|jpe?g)$/i
const SAFE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * 判断 id 是否可安全用于拼接文件名。
 * @param {unknown} id
 * @returns {boolean}
 */
export function isSafePendingId(id) {
  return typeof id === 'string'
    && id.length > 0
    && id.length <= 200
    && SAFE_ID_PATTERN.test(id)
    && !id.includes('..')
}

/**
 * 按创建时间升序排序；时间相同按 id 字典序。
 * @param {Array<{id: string, createdAt: string, createdAtMs?: number}>} entries
 * @returns {Array<object>}
 */
export function sortPendingEntries(entries) {
  return [...entries].sort((left, right) => {
    const leftTime = Number.isFinite(left.createdAtMs) ? left.createdAtMs : Date.parse(left.createdAt)
    const rightTime = Number.isFinite(right.createdAtMs) ? right.createdAtMs : Date.parse(right.createdAt)
    const safeLeft = Number.isFinite(leftTime) ? leftTime : 0
    const safeRight = Number.isFinite(rightTime) ? rightTime : 0
    if (safeLeft !== safeRight) return safeLeft - safeRight
    return left.id.localeCompare(right.id)
  })
}

function metadataTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

/**
 * 解析配对 json 元数据。
 * @param {Buffer | null} buffer
 * @param {{fallbackMediaType: string, fallbackWidth: number, fallbackHeight: number, fallbackCreatedAt: string}} fallback
 * @returns {{mediaType: string, width: number, height: number, createdAt: string, createdAtMs: number | null}}
 */
export function parsePendingMetadata(buffer, fallback = {}) {
  let raw = null
  if (buffer !== null) {
    try {
      raw = JSON.parse(buffer.toString('utf8'))
    } catch {
      raw = null
    }
  }
  const record = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const width = Number(record.width)
  const height = Number(record.height)
  const createdAtMs = metadataTimestamp(record.createdAt)
  const fallbackMediaType = fallback.fallbackMediaType ?? fallback.mediaType ?? 'image/png'
  const fallbackWidth = fallback.fallbackWidth ?? fallback.width ?? 0
  const fallbackHeight = fallback.fallbackHeight ?? fallback.height ?? 0
  const fallbackCreatedAt = fallback.fallbackCreatedAt ?? fallback.createdAt ?? new Date(0).toISOString()
  const mediaType = typeof record.mediaType === 'string' && record.mediaType.startsWith('image/')
    ? record.mediaType
    : fallbackMediaType
  return {
    mediaType,
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : fallbackWidth,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : fallbackHeight,
    createdAt: createdAtMs === null ? fallbackCreatedAt : new Date(createdAtMs).toISOString(),
    createdAtMs,
  }
}

async function readHeader(filePath, size) {
  const handle = await fs.open(filePath, 'r')
  try {
    const length = Math.min(Math.max(size, 24), 65536)
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, length, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}

/**
 * 创建 pending 队列存储。
 * @param {{
 *   dataDir: string,
 *   logger?: (message: string) => void,
 *   now?: () => number,
 *   maxBytes?: number,
 *   reservationTtlMs?: number,
 * }} options
 */
export function createPendingStore(options) {
  const {
    dataDir,
    logger = () => {},
    now = Date.now,
    maxBytes = MAX_PENDING_BYTES,
    reservationTtlMs = RESERVATION_TTL_MS,
  } = options
  const pendingDir = path.join(dataDir, 'pending')
  const reserved = new Map()
  let lock = Promise.resolve()
  let disposed = false

  function withLock(task) {
    const run = lock.then(task, task)
    lock = run.then(() => undefined, () => undefined)
    return run
  }

  function pruneReservations() {
    const current = now()
    for (const [id, timestamp] of reserved) {
      if (current - timestamp > reservationTtlMs) reserved.delete(id)
    }
  }

  async function removeEntryFiles(id) {
    const extensions = ['.png', '.jpg', '.jpeg', '.json']
    let removed = false
    await Promise.all(extensions.map(async extension => {
      try {
        await fs.unlink(path.join(pendingDir, `${id}${extension}`))
        removed = true
      } catch (error) {
        if (error?.code !== 'ENOENT') {
          logger(`[pending] 删除 ${id}${extension} 失败：${String(error?.message ?? error)}`)
        }
      }
    }))
    return removed
  }

  async function scanInternal() {
    let dirents
    try {
      dirents = await fs.readdir(pendingDir, { withFileTypes: true })
    } catch (error) {
      if (error?.code === 'ENOENT') return []
      throw error
    }

    const groups = new Map()
    for (const dirent of dirents) {
      if (!dirent.isFile()) continue
      const match = IMAGE_FILE_PATTERN.exec(dirent.name)
      if (match === null) continue
      const id = match[1]
      const extension = match[2].toLowerCase()
      let group = groups.get(id)
      if (group === undefined) {
        group = { id, images: {}, metaPath: path.join(pendingDir, `${id}.json`) }
        groups.set(id, group)
      }
      group.images[extension === 'jpeg' ? 'jpg' : extension] = path.join(pendingDir, dirent.name)
    }

    const entries = []
    for (const group of groups.values()) {
      const imagePath = group.images.png ?? group.images.jpg
      if (imagePath === undefined) continue
      let stat
      try {
        stat = await fs.stat(imagePath)
      } catch {
        continue
      }
      if (stat.size > maxBytes) {
        logger(`[pending] 丢弃超过 8 MiB 的截图：${group.id}（${stat.size} 字节）`)
        await removeEntryFiles(group.id)
        reserved.delete(group.id)
        continue
      }

      let metaBuffer = null
      try {
        metaBuffer = await fs.readFile(group.metaPath)
      } catch {
        metaBuffer = null
      }

      let size = null
      if (metaBuffer !== null) {
        try {
          const parsed = JSON.parse(metaBuffer.toString('utf8'))
          const width = Number(parsed?.width)
          const height = Number(parsed?.height)
          if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
            size = { width: Math.round(width), height: Math.round(height) }
          }
        } catch {
          size = null
        }
      }
      if (size === null) {
        try {
          const header = await readHeader(imagePath, stat.size)
          const parsed = parseImageSize(header)
          if (parsed !== null) size = { width: parsed.width, height: parsed.height }
        } catch {
          size = null
        }
      }

      const fallbackCreatedAt = new Date(stat.birthtimeMs || stat.mtimeMs || now()).toISOString()
      const metadata = parsePendingMetadata(metaBuffer, {
        fallbackMediaType: mediaTypeFromPath(imagePath),
        fallbackWidth: size?.width ?? 0,
        fallbackHeight: size?.height ?? 0,
        fallbackCreatedAt,
      })

      entries.push({
        id: group.id,
        filePath: imagePath,
        metaPath: group.metaPath,
        size: stat.size,
        mediaType: metadata.mediaType,
        width: metadata.width,
        height: metadata.height,
        createdAt: metadata.createdAt,
        createdAtMs: metadata.createdAtMs ?? (stat.birthtimeMs || stat.mtimeMs || 0),
      })
    }

    const sorted = sortPendingEntries(entries)
    const liveIds = new Set(sorted.map(entry => entry.id))
    for (const id of reserved.keys()) {
      if (!liveIds.has(id)) reserved.delete(id)
    }
    return sorted
  }

  async function readEntry(entry) {
    const buffer = await fs.readFile(entry.filePath)
    if (buffer.length > maxBytes) {
      logger(`[pending] 丢弃超过 8 MiB 的截图：${entry.id}（${buffer.length} 字节）`)
      await removeEntryFiles(entry.id)
      reserved.delete(entry.id)
      return null
    }
    return {
      id: entry.id,
      mediaType: entry.mediaType,
      width: entry.width,
      height: entry.height,
      createdAt: entry.createdAt,
      data: toBase64(buffer),
    }
  }

  return {
    pendingDir,

    /** 扫描并按时间排序（只读元数据，不含 base64）。 */
    scan() {
      return withLock(scanInternal)
    },

    /** 当前队列数量。 */
    async count() {
      return withLock(async () => (await scanInternal()).length)
    },

    /**
     * 读取队首，并顺带返回本次扫描到的队列总数。
     *
     * Client 每 800ms 问一次队列，若「取队首」和「刷新数量」各扫描一次目录，
     * 一次轮询就是两次 readdir + N 次 stat；切换工作区时这些磁盘调用会和
     * 宿主自己的 IO 抢同一段时间。合并成一次扫描后，每次轮询只碰一次目录。
     */
    take() {
      return withLock(async () => {
        pruneReservations()
        const entries = await scanInternal()
        const count = entries.length
        for (const entry of entries) {
          // 队首正在被上一次 queue 使用/等待 ack 时保持顺序，不跳到下一张。
          if (reserved.has(entry.id)) return { item: null, count }
          try {
            const item = await readEntry(entry)
            if (item === null) continue
            reserved.set(entry.id, now())
            return { item, count }
          } catch (error) {
            logger(`[pending] 读取队首失败：${String(error?.message ?? error)}`)
            continue
          }
        }
        return { item: null, count }
      })
    },

    /** 读取队首；并发调用时只有一个能得到同一张图。 */
    async head() {
      return (await this.take()).item
    },

    /** 确认已插入，删除 png/jpg/json；幂等。 */
    ack(id) {
      return withLock(async () => {
        reserved.delete(id)
        if (!isSafePendingId(id)) {
          logger(`[pending] 忽略非法 id：${String(id)}`)
          return false
        }
        return removeEntryFiles(id)
      })
    },

    /** 丢弃，删除 png/jpg/json；幂等。 */
    dismiss(id) {
      return withLock(async () => {
        reserved.delete(id)
        if (!isSafePendingId(id)) {
          logger(`[pending] 忽略非法 id：${String(id)}`)
          return false
        }
        return removeEntryFiles(id)
      })
    },

    /** 清理内部状态（没有定时器）。 */
    dispose() {
      disposed = true
      reserved.clear()
      return Promise.resolve()
    },

    get disposed() {
      return disposed
    },
  }
}
