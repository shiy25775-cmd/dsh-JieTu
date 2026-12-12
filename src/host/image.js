/**
 * 图片工具：PNG/JPEG 尺寸解析、base64 编解码、目录与原子写。
 * 只依赖 Node 内置模块。
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
])

/**
 * 判断是否为 PNG 数据。
 * @param {Buffer | Uint8Array} buffer
 * @returns {boolean}
 */
export function isPng(input) {
  const buffer = asBuffer(input)
  return buffer !== null
    && buffer.length >= PNG_SIGNATURE.length
    && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
}

function asBuffer(value) {
  if (Buffer.isBuffer(value)) return value
  if (value instanceof Uint8Array) return Buffer.from(value)
  return null
}

/**
 * 判断是否为 JPEG 数据。
 * @param {Buffer | Uint8Array} buffer
 * @returns {boolean}
 */
export function isJpeg(input) {
  const buffer = asBuffer(input)
  return buffer !== null
    && buffer.length >= 3
    && buffer[0] === 0xff
    && buffer[1] === 0xd8
    && buffer[2] === 0xff
}

/**
 * 解析 PNG 头部的宽高。仅要求签名 + IHDR 的 24 字节，便于容错。
 * @param {Buffer} buffer
 * @returns {{width: number, height: number} | null}
 */
export function parsePngSize(input) {
  const buffer = asBuffer(input)
  if (buffer === null || !isPng(buffer) || buffer.length < 24) return null
  const width = buffer.readUInt32BE(16)
  const height = buffer.readUInt32BE(20)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
  return { width, height }
}

/**
 * 解析 JPEG 的 SOF 段宽高。
 * @param {Buffer | Uint8Array} input
 * @returns {{width: number, height: number} | null}
 */
export function parseJpegSize(input) {
  const buffer = asBuffer(input)
  if (buffer === null || !isJpeg(buffer)) return null
  let offset = 2
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      // 跳过非法填充字节，尽量容错。
      offset += 1
      continue
    }
    let marker = buffer[offset + 1]
    while (marker === 0xff && offset + 2 < buffer.length) {
      offset += 1
      marker = buffer[offset + 1]
    }
    offset += 2
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue
    }
    if (offset + 2 > buffer.length) return null
    const length = buffer.readUInt16BE(offset)
    if (length < 2) return null
    const segmentEnd = offset + length
    if (segmentEnd > buffer.length) return null
    if (JPEG_SOF_MARKERS.has(marker)) {
      if (offset + 7 > buffer.length) return null
      const height = buffer.readUInt16BE(offset + 3)
      const width = buffer.readUInt16BE(offset + 5)
      if (width > 0 && height > 0) return { width, height }
      return null
    }
    offset = segmentEnd
  }
  return null
}

/**
 * 从文件头解析图片尺寸与媒体类型。
 * @param {Buffer | Uint8Array} buffer
 * @returns {{width: number, height: number, mediaType: 'image/png' | 'image/jpeg'} | null}
 */
export function parseImageSize(input) {
  const buffer = asBuffer(input)
  if (buffer === null) return null
  const png = parsePngSize(buffer)
  if (png !== null) return { ...png, mediaType: 'image/png' }
  const jpeg = parseJpegSize(buffer)
  if (jpeg !== null) return { ...jpeg, mediaType: 'image/jpeg' }
  return null
}

/**
 * 根据文件扩展名推断媒体类型。
 * @param {string} filePath
 * @returns {'image/png' | 'image/jpeg'}
 */
export function mediaTypeFromPath(filePath) {
  return /\.jpe?g$/i.test(filePath) ? 'image/jpeg' : 'image/png'
}

/**
 * Buffer 转 base64。
 * @param {Buffer | Uint8Array | string} value
 * @returns {string}
 */
export function toBase64(value) {
  if (typeof value === 'string') return Buffer.from(value).toString('base64')
  return Buffer.from(value).toString('base64')
}

/**
 * base64 转 Buffer；非法输入返回 null。
 * @param {unknown} value
 * @returns {Buffer | null}
 */
export function fromBase64(value) {
  if (typeof value !== 'string' || value.length === 0) return null
  const normalized = value.replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized) || normalized.length % 4 === 1) return null
  try {
    return Buffer.from(normalized, 'base64')
  } catch {
    return null
  }
}

/**
 * 递归创建目录。
 * @param {string} dir
 * @returns {Promise<void>}
 */
export async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true })
}

/**
 * 原子写文件：先写同目录临时文件，再 rename 到目标路径。
 * @param {string} filePath
 * @param {string | Buffer | Uint8Array} data
 * @returns {Promise<void>}
 */
export async function writeFileAtomic(filePath, data) {
  const dir = path.dirname(filePath)
  await ensureDir(dir)
  const temporary = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${randomUUID()}.tmp`,
  )
  try {
    await fs.writeFile(temporary, data)
    try {
      await fs.rename(temporary, filePath)
    } catch (error) {
      if (error && (error.code === 'EEXIST' || error.code === 'EPERM' || error.code === 'EACCES')) {
        await fs.rm(filePath, { force: true })
        await fs.rename(temporary, filePath)
      } else {
        throw error
      }
    }
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

/**
 * 读取文件；不存在或读失败时返回 null。
 * @param {string} filePath
 * @returns {Promise<Buffer | null>}
 */
export async function readFileIfExists(filePath) {
  try {
    return await fs.readFile(filePath)
  } catch {
    return null
  }
}
