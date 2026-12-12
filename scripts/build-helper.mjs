import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = fileURLToPath(new URL('../', import.meta.url))
const COMPILE_TIMEOUT_MS = 120000

/**
 * Locate the .NET Framework C# compiler shipped with Windows.
 * @returns {string|null} absolute csc.exe path, or null when missing.
 */
export function findCompiler() {
  const windir = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows'
  const candidates = [
    path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

function writeBuildLog(logPath, lines) {
  const log = lines.join('\n') + '\n'
  try {
    mkdirSync(path.dirname(logPath), { recursive: true })
    writeFileSync(logPath, log, 'utf8')
  } catch {
    // The returned log is still useful when the log file cannot be written.
  }
  return log
}

function runCompiler(compiler, args) {
  return new Promise(resolve => {
    execFile(
      compiler,
      args,
      { encoding: 'utf8', timeout: COMPILE_TIMEOUT_MS, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        resolve({ error, stdout: stdout || '', stderr: stderr || '' })
      },
    )
  })
}

/**
 * Compile src/native/QuickShot.cs into <outDir>/quickshot.exe.
 * Never throws; returns a JSON-serializable result object.
 */
export async function buildHelper({ sourcePath, outDir, logPath } = {}) {
  const source = path.resolve(sourcePath || path.join(packageRoot, 'src', 'native', 'QuickShot.cs'))
  const outputDir = path.resolve(outDir || path.join(packageRoot, 'dist'))
  const logFile = path.resolve(logPath || path.join(outputDir, 'build.log'))
  const exePath = path.join(outputDir, 'quickshot.exe')
  const lines = []
  const startedAt = new Date()

  lines.push(`[${startedAt.toISOString()}] QuickShot build`)
  lines.push(`source: ${source}`)
  lines.push(`output: ${exePath}`)

  const compiler = findCompiler()
  if (!compiler) {
    const error = '未找到 .NET Framework C# 编译器（csc.exe），请确认本机已安装 .NET Framework 4.x。'
    lines.push(`error: ${error}`)
    const log = writeBuildLog(logFile, lines)
    return { ok: false, error, compiler: null, log }
  }
  lines.push(`compiler: ${compiler}`)

  try {
    mkdirSync(outputDir, { recursive: true })
    mkdirSync(path.dirname(logFile), { recursive: true })
  } catch (error) {
    const message = `无法创建构建目录：${error.message}`
    lines.push(`error: ${message}`)
    const log = writeBuildLog(logFile, lines)
    return { ok: false, error: message, compiler, log }
  }

  if (!existsSync(source)) {
    const error = `源文件不存在：${source}`
    lines.push(`error: ${error}`)
    const log = writeBuildLog(logFile, lines)
    return { ok: false, error, compiler, log }
  }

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
    source,
  ]
  lines.push(`args: ${args.map(value => (/\s/.test(value) ? `"${value}"` : value)).join(' ')}`)

  const started = Date.now()
  const result = await runCompiler(compiler, args)
  const elapsedMs = Date.now() - started
  const exitCode = result.error && typeof result.error.code === 'number' ? result.error.code : result.error ? 1 : 0
  lines.push(`exitCode: ${exitCode}`)
  if (result.stdout.trim()) lines.push(`stdout:\n${result.stdout.trim()}`)
  if (result.stderr.trim()) lines.push(`stderr:\n${result.stderr.trim()}`)

  let error = null
  if (result.error) {
    if (result.error.killed) {
      error = `C# 编译超时（${Math.round(COMPILE_TIMEOUT_MS / 1000)} 秒），请检查源文件或编译器状态。`
    } else if (result.error.code === 'ENOENT') {
      error = `无法启动 C# 编译器：${compiler}`
    } else {
      error = `C# 编译器返回退出码 ${exitCode}，详见构建日志。`
    }
  }

  let size = 0
  if (!error) {
    try {
      size = statSync(exePath).size
    } catch {
      error = `编译结束但未生成 ${exePath}。`
    }
    if (!error && size <= 0) error = `编译生成的可执行文件为空：${exePath}`
  }

  if (error) lines.push(`error: ${error}`)
  lines.push(`result: ${error ? 'failed' : 'ok'} (${size} bytes, ${elapsedMs} ms)`)
  const log = writeBuildLog(logFile, lines)

  if (error) return { ok: false, error, compiler, log }
  return { ok: true, exePath, compiler, log, bytes: size, durationMs: elapsedMs }
}

async function main() {
  const result = await buildHelper({})
  process.stdout.write(`${JSON.stringify(result)}\n`)
  process.exitCode = result.ok ? 0 : 1
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : ''
const modulePath = fileURLToPath(import.meta.url).toLowerCase()
if (invokedPath && invokedPath === modulePath) {
  await main()
}
