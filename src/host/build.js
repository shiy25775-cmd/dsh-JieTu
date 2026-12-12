/**
 * 定位系统自带的 .NET Framework 编译器，并把原生截屏助手编译到
 * <dataDir>/builder/<buildId>/quickshot.exe。
 *
 * 所有失败都转换成 {ok:false, message:<中文>}，不向调用方抛异常。
 */

import { spawn as nodeSpawn } from 'node:child_process'
import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const CSC_RELATIVE = ['Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe']
const CSC_RELATIVE_X86 = ['Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe']
const BUILD_TIMEOUT_MS = 60000
const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * 查找 csc.exe。
 * @param {{env?: NodeJS.ProcessEnv}} [options]
 * @returns {string | null} 编译器绝对路径，找不到时为 null。
 */
export function findCsc(options = {}) {
  const env = options.env ?? process.env
  const windir = env.WINDIR || env.SystemRoot || 'C:\\Windows'
  for (const relative of [CSC_RELATIVE, CSC_RELATIVE_X86]) {
    const candidate = path.join(windir, ...relative)
    try {
      if (fsSync.statSync(candidate).isFile()) return candidate
    } catch {
      // 继续尝试下一个候选路径。
    }
  }
  return null
}

/** scripts/build-helper.mjs 风格的别名。 */
export const findCompiler = findCsc

/**
 * 根据源码内容计算稳定的构建 ID。
 * @param {Buffer} source
 * @returns {string}
 */
export function computeBuildId(source) {
  return createHash('sha256').update(source).digest('hex').slice(0, 16)
}

function tail(text, limit = 2000) {
  const normalized = String(text ?? '').trim()
  return normalized.length <= limit ? normalized : normalized.slice(-limit)
}

async function appendBuildLog(logPath, lines) {
  try {
    await fs.mkdir(path.dirname(logPath), { recursive: true })
    await fs.appendFile(logPath, `${lines.join('\n')}\n`, 'utf8')
  } catch {
    // 日志失败不影响编译结果。
  }
}

/**
 * 编译助手。
 * @param {{
 *   pluginRoot: string,
 *   dataDir: string,
 *   logger?: (message: string) => void,
 *   spawnImpl?: typeof nodeSpawn,
 *   compiler?: string | null,
 *   timeoutMs?: number,
 * }} options
 * @returns {Promise<{ok: true, exePath: string, buildId: string} | {ok: false, message: string}>}
 */
export async function buildHelper(options = {}) {
  const {
    pluginRoot = PACKAGE_ROOT,
    dataDir = path.join(PACKAGE_ROOT, 'dist'),
    logger = () => {},
    spawnImpl = nodeSpawn,
    timeoutMs = BUILD_TIMEOUT_MS,
  } = options
  const sourcePath = typeof options.sourcePath === 'string' && options.sourcePath.trim() !== ''
    ? path.resolve(options.sourcePath)
    : path.join(pluginRoot, 'src', 'native', 'QuickShot.cs')
  const logPath = typeof options.logPath === 'string' && options.logPath.trim() !== ''
    ? path.resolve(options.logPath)
    : path.join(dataDir, 'logs', 'build.log')

  try {
    let source
    try {
      source = await fs.readFile(sourcePath)
    } catch {
      const message = '原生助手源码缺失（src/native/QuickShot.cs），请重新安装插件后重试。'
      await appendBuildLog(logPath, [`[${new Date().toISOString()}] ${message}`])
      return { ok: false, message, error: message }
    }

    const buildId = computeBuildId(source)
    const outputDir = typeof options.outDir === 'string' && options.outDir.trim() !== ''
      ? path.resolve(options.outDir)
      : path.join(dataDir, 'builder', buildId)
    const exePath = path.join(outputDir, 'quickshot.exe')
    try {
      const stat = await fs.stat(exePath)
      if (stat.isFile() && stat.size > 0) {
        logger(`复用已编译的截屏助手：${exePath}`)
        return { ok: true, exePath, buildId }
      }
    } catch {
      // 缓存不存在，继续编译。
    }

    const compiler = options.compiler === undefined ? findCsc() : options.compiler
    if (!compiler) {
      const message = '未找到系统自带的 .NET Framework 编译器 csc.exe（v4.0.30319），无法编译截屏助手。'
      await appendBuildLog(logPath, [`[${new Date().toISOString()}] ${message}`])
      return { ok: false, message, error: message }
    }

    await fs.mkdir(outputDir, { recursive: true })
    const args = [
      '/nologo',
      '/target:winexe',
      '/platform:anycpu',
      '/optimize+',
      '/codepage:65001',
      '/r:System.dll',
      '/r:System.Core.dll',
      '/r:System.Drawing.dll',
      '/r:System.Windows.Forms.dll',
      `/out:${exePath}`,
      sourcePath,
    ]
    const startedAt = new Date().toISOString()
    await appendBuildLog(logPath, [`[${startedAt}] ${JSON.stringify(compiler)} ${args.map(arg => JSON.stringify(arg)).join(' ')}`])

    const result = await new Promise(resolve => {
      let stdout = ''
      let stderr = ''
      let settled = false
      let child
      let timer = null
      const finish = value => {
        if (settled) return
        settled = true
        if (timer !== null) clearTimeout(timer)
        resolve(value)
      }
      try {
        child = spawnImpl(compiler, args, {
          windowsHide: true,
          cwd: pluginRoot,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      } catch (error) {
        finish({ ok: false, code: -1, stdout: '', stderr: String(error?.message ?? error) })
        return
      }
      child.stdout?.on?.('data', chunk => { stdout += chunk.toString('utf8') })
      child.stderr?.on?.('data', chunk => { stderr += chunk.toString('utf8') })
      child.on?.('error', error => {
        finish({ ok: false, code: -1, stdout, stderr: `${stderr}\n${String(error?.message ?? error)}` })
      })
      child.on?.('exit', code => {
        finish({ ok: code === 0, code: code ?? -1, stdout, stderr })
      })
      child.on?.('close', code => {
        finish({ ok: code === 0, code: code ?? -1, stdout, stderr })
      })
      timer = setTimeout(() => {
        try {
          child?.kill?.()
        } catch {
          // 忽略 kill 失败。
        }
        finish({ ok: false, code: -1, stdout, stderr: `${stderr}\n编译超时（${timeoutMs} 毫秒）。` })
      }, timeoutMs)
      timer.unref?.()
    })

    await appendBuildLog(logPath, [
      `[${new Date().toISOString()}] exit=${result.code}`,
      result.stdout ? `stdout:\n${tail(result.stdout)}` : '',
      result.stderr ? `stderr:\n${tail(result.stderr)}` : '',
    ].filter(Boolean))

    if (result.ok) {
      try {
        const stat = await fs.stat(exePath)
        if (stat.isFile() && stat.size > 0) {
          logger(`截屏助手编译完成：${exePath}`)
          return { ok: true, exePath, buildId }
        }
      } catch {
        // 继续走失败分支。
      }
    }

    const detail = tail(result.stderr) || tail(result.stdout) || `csc.exe 退出码 ${result.code}`
    const message = `截屏助手编译失败：${detail}。请确认系统已安装 .NET Framework 4.x。`
    return { ok: false, message, error: message }
  } catch (error) {
    const message = `截屏助手编译失败：${String(error?.message ?? error)}。请查看 logs/build.log。`
    await appendBuildLog(logPath, [`[${new Date().toISOString()}] ${message}`])
    return { ok: false, message, error: message }
  }
}
