import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import {
  fromBase64,
  isJpeg,
  isPng,
  mediaTypeFromPath,
  parseImageSize,
  parseJpegSize,
  parsePngSize,
  toBase64,
  writeFileAtomic,
} from '../src/host/image.js'

function makePng(width, height) {
  const buffer = Buffer.alloc(24)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0)
  buffer.writeUInt32BE(13, 8)
  buffer.write('IHDR', 12, 'ascii')
  buffer.writeUInt32BE(width, 16)
  buffer.writeUInt32BE(height, 20)
  return buffer
}

function makeJpeg(width, height) {
  const app0 = Buffer.from([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ])
  const sof = Buffer.alloc(19)
  sof.writeUInt16BE(0xffc0, 0)
  sof.writeUInt16BE(0x0011, 2)
  sof[4] = 0x08
  sof.writeUInt16BE(height, 5)
  sof.writeUInt16BE(width, 7)
  sof[9] = 0x03
  sof.set([0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01], 10)
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.from([0xff, 0xd9])])
}

test('解析最小 PNG 头部宽高', () => {
  const png = makePng(640, 480)
  assert.equal(isPng(png), true)
  assert.deepEqual(parsePngSize(png), { width: 640, height: 480 })
  assert.deepEqual(parseImageSize(png), { width: 640, height: 480, mediaType: 'image/png' })
})

test('解析 JPEG SOF 段宽高', () => {
  const jpeg = makeJpeg(1280, 720)
  assert.equal(isJpeg(jpeg), true)
  assert.deepEqual(parseJpegSize(jpeg), { width: 1280, height: 720 })
  assert.deepEqual(parseImageSize(jpeg), { width: 1280, height: 720, mediaType: 'image/jpeg' })
})

test('非法数据返回 null', () => {
  const cases = [
    Buffer.alloc(0),
    Buffer.from('not an image'),
    makePng(0, 100),
    makePng(100, 0),
    makePng(100, 100).subarray(0, 20),
    Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]),
  ]
  for (const value of cases) {
    assert.equal(parseImageSize(value), null)
  }
  assert.equal(parsePngSize(Buffer.from('nope')), null)
  assert.equal(parseJpegSize(Buffer.from('nope')), null)
})

test('base64 往返', () => {
  const png = makePng(32, 16)
  const encoded = toBase64(png)
  assert.equal(typeof encoded, 'string')
  const decoded = fromBase64(encoded)
  assert.notEqual(decoded, null)
  assert.deepEqual(decoded, png)
  assert.equal(fromBase64(''), null)
  assert.equal(fromBase64(null), null)
  assert.equal(fromBase64('not-base64!'), null)
  assert.equal(fromBase64('a'), null)
})

test('扩展名推断媒体类型', () => {
  assert.equal(mediaTypeFromPath('a.png'), 'image/png')
  assert.equal(mediaTypeFromPath('a.JPG'), 'image/jpeg')
  assert.equal(mediaTypeFromPath('a.jpeg'), 'image/jpeg')
})

test('原子写文件并覆盖旧内容', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-image-test-'))
  try {
    const file = path.join(dir, 'nested', 'out.bin')
    await writeFileAtomic(file, Buffer.from('hello'))
    assert.equal(await fs.readFile(file, 'utf8'), 'hello')
    await writeFileAtomic(file, Buffer.from('world'))
    assert.equal(await fs.readFile(file, 'utf8'), 'world')
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})
