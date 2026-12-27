# dsh-JieTu 0.2.7 协议契约

本文件是 Host、原生助手、Client 三部分并行实现的唯一契约。任何一方改动字段，必须同步本文件与 `test/`。

## 1. 运行形态

- 平台：Windows（`process.platform === 'win32'`）。其他平台由 Host 报告 `unsupported`，Client 只显示限制说明，不崩溃。
- 截屏：插件自带的 C# WinForms 助手 `quickshot.exe`。它注册全局热键、绘制冻结框选遮罩、把选区写成 PNG 文件。
- 传输：截图只经本机文件系统与 owner-only RPC 传递，不经过第三方上传。
- 插入：Client 轮询 Host 的待插入队列，把截图合成 `File` 后走 DSH 官方的文档级 `paste` 路由，进入当前会话输入框。

## 2. 数据目录

Host 默认使用 `%LOCALAPPDATA%\dsh-screenshot-ask`，可用插件配置 `dataDir` 覆盖：

```
<data>/
  settings.json            { "hotkey": "Alt+Shift+S" }
  runtime/status.json      助手状态（助手写，Host 读）
  runtime/trigger          Host 写入自增 nonce 触发截图（Host 写，助手读）
  runtime/helper.pid       助手启动后写入自身 PID（可选）
  pending/<id>.png|.jpg    截图文件
  pending/<id>.json        { mediaType, width, height, createdAt }
  builder/<buildId>/quickshot.exe
  logs/helper.log          助手 stderr 追加日志
```

`<id>` 形如 `20261208-231700-123-ab12`，字典序即时间序。

## 3. 原生助手 CLI

```
quickshot.exe --pending-dir <dir> --status-file <file> --trigger-file <file>
              --hotkey "<spec>" --parent-pid <pid> --log <file>
quickshot.exe --self-test
```

要求：

1. 单实例互斥（`Local\dsh-screenshot-ask-helper`）。已有实例时新进程退出码 0。
2. 启动后立即写 `status.json` 的 `starting`，热键注册成功后写 `ready`。
3. 热键注册失败（被占用/语法不支持）写 `{"state":"failed","message":"…"}`，进程继续存活并每 3 秒重试一次注册；进程退出码保持 0（由 Host 决定是否重启）。
4. 触发：每 150 ms 读取 `trigger` 文件内容；与上次不同且非空时进入截图流程。热键与触发文件同等对待。
5. 截图流程：
   - 枚举所有显示器，按物理像素合成一张冻结桌面图（`CopyFromScreen`），隐藏自身窗口。
   - 全屏无边框遮罩覆盖虚拟桌面（`SystemInformation.VirtualScreen`，按 DPI 缩放），半透明暗化，显示选区亮框、尺寸读数、提示文案“拖动框选区域，点「确认」或按 Enter 完成，Esc 取消；方向键微调”。选区形成后，在选区右下方（放不下则移到选区内侧底部）绘制两个可点击按钮「确认」「取消」：鼠标按下并抬起都落在同一按钮矩形内才生效，`确认` 走与 Enter 相同的 `TryConfirm()`（小于 8×8 时给出警告而不关闭遮罩），`取消` 走 `CancelCapture()`（等价 Esc）。按钮区 hover 时鼠标变手型。
   - 鼠标拖动（左键）建立选区；`Esc` 取消；`Enter` 确认；`Ctrl+A` 全屏选区；方向键移动 1 px，`Shift+方向键` 缩放 1 px。
   - 确认后只保存选区（≥8×8 px），PNG。
   - 取消或确认后恢复进入截图前的窗口焦点（`SetForegroundWindow`）。
6. 保存：先写 `<id>.png`，再原子写 `<id>.json`，最后写 status `{"state":"captured","file":"<id>.png"}`，随后回到 `ready`。
7. 失败：写 `{"state":"failed","message":"<中文原因>"}`，回到 `ready` 前保留 message 供 Client 提示一次。
8. 看门狗：每 2 秒检查 `--parent-pid` 是否存活；不存在则退出（退出码 0）。助手不得常驻孤儿进程。
9. `--self-test`：解析参数、尝试注册并注销热键、输出一行 JSON 到 stdout 后退出：
`{"ok":true,"version":"0.2.7","hotkey":"Alt+Shift+S","hotkeyFree":false,"platform":"windows","screens":2}`
   热键被运行中的助手占用时 `hotkeyFree` 为 `false`，但自检仍算成功（避免与常驻实例互斥）。
   解析失败或其它异常输出 `{"ok":false,"error":"…"}` 且退出码 1。不得弹窗。
10. 图片限制：最长边 ≤ 2048 px 且文件 ≤ 4 MiB。超限时先缩小并重编码 PNG，仍超限则改存 JPEG（质量 85，扩展名 `.jpg`，sidecar 的 `mediaType` 写 `image/jpeg`）；`json` 的 `width`/`height` 必须是最终文件实际像素；只缩小不放大。
11. 助手的构建必须零外部依赖：目标 `.NET Framework 4.x`，C# 5 语法，用系统自带编译器
    `%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe`（回退 `Framework\v4.0.30319\csc.exe`）编译：
    ```
    csc.exe /nologo /target:winexe /platform:anycpu /optimize+
            /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll
            /out:quickshot.exe src/native/QuickShot.cs
    ```
    不得使用字符串插值、`nameof`、表达式体成员等 C# 6+ 语法。编译日志写入 `logs/build.log`。
12. DPI：启动时优先 `SetProcessDpiAwarenessContext(-4)`（PerMonitorV2），失败回退
    `SetProcessDpiAwareness(2)`，再回退 `SetProcessDPIAware()`；坐标一律使用物理像素。
13. 语言：遮罩文案中文；日志英文或中文均可。

## 4. 热键语法

```
hotkey := [Ctrl+][Alt+][Shift+][Win+]KEY
```

- 修饰键顺序固定 `Ctrl, Alt, Shift, Win`，大小写不敏感，别名 `Control→Ctrl`、`Meta/Win/Windows→Win`。
- `KEY` ∈ `A`–`Z`、`0`–`9`、`F1`–`F24`、`PrintScreen`。
- 字母/数字键必须至少带一个修饰键；`F1`–`F24` 与 `PrintScreen` 可单独使用。
- 归一化示例：`alt+shift+s` → `Alt+Shift+S`，`ctrl+F9` → `Ctrl+F9`。
- 默认热键 `Alt+Shift+S`（本机 `Alt+A` 已被其它截屏工具占用，避免冲突）。
- 非法输入必须给出中文错误：`快捷键格式无效，请使用例如 Alt+Shift+S、Ctrl+Shift+S 或 F9。`

## 5. RPC（channel `/screenshot-ask`）

Client：`ctx.connection.rpc.call('/screenshot-ask', endpoint, payload, signal?)`。
Host：`ctx.connection.rpc.handle('/screenshot-ask', handler)`，每个请求都校验 `peer.principal.kind === 'owner'`，否则返回 `screenshot-ask/forbidden`。

成功返回 `{ ok: true, value }`；失败返回 `{ ok: false, error: { code, message, details: {} } }`。`message` 为可直接展示的中文。

| endpoint | payload | value |
| --- | --- | --- |
| `state` | `{}` | `{ platform, supported, hotkey, dataDir, helper: { state, message?, pid? }, compile: { state: 'idle'\|'building'\|'ready'\|'error', message? }, pendingCount, version }` |
| `capture` | `{}` | `{ started: true }`；助手不可用时返回 `screenshot-ask/helper-unavailable` 并附中文原因 |
| `queue` | `{}` | 队首 `{ id, mediaType, width, height, createdAt, data: <base64> }` 或 `null` |
| `ack` | `{ id }` | `{ removed: true }`；id 不存在也成功（幂等） |
| `dismiss` | `{ id }` | 同 `ack`，语义为丢弃 |
| `restart` | `{}` | 同 `state` 的 value |
| `setHotkey` | `{ hotkey }` | 同 `state` 的 value；语法错误返回 `screenshot-ask/invalid-hotkey` |

约束：

- `queue` 每次只返回一张（最老），单张上限 8 MiB（base64 前），超过则丢弃并记日志。
- Host 自身兜底扫描 `pending/` 的间隔为 1000 ms（`SCAN_INTERVAL_MS`），并与 `queue` 共享 500 ms（`SCAN_SHARE_MS`）内的同一次扫描结果；`ack/dismiss` 后立即刷新。
- Host 在 `apply` 内尽快返回，不自旋等待编译；编译状态通过 `state.compile` 暴露。
- Host dispose 时必须杀掉助手进程、清理定时器。

## 6. Client 行为

1. 入口：只有两处槽位——`conversation.input.left` 注册相机按钮（`id: screenshot-ask-button`, `order: 15`），点击 → `capture`，按钮 `title`/`aria-label` 为“截图提问 (Alt+Shift+S)”；以及设置页。v0.2.2 起不再注册 `sidebar.footer.action`，侧栏没有任何本插件入口；没有打开会话时按钮不存在，截图留在队列里等待。
2. 设置页：`settings.section`（`id: screenshot-ask`, `label: 截图提问`）显示助手状态、热键输入框与保存、立即截图、重启助手、清理待插入队列、隐私与限制说明。
3. 轮询：每 800 ms 调 `queue`（页面隐藏或没有输入框时跳过）；`queue` 在 Host 侧只扫一遍 `pending/`（`pending.take()` 同时返回队首与总数），取到图片→插入当前输入框→成功后 `ack`。Host 自身的兜底扫描为 1000 ms，并与 `queue` 共享 500 ms 内的同一次扫描结果。
4. 插入（`src/client/insert.js`，纯函数 + 适配层）：
   - 定位 `[data-composer-card]`；无则返回 `no-composer`，保留队列并在按钮上显示数量角标（最多 99+）。
   - 构造 `File([bytes], 'screenshot-<id>.png', { type })`，用 `new DataTransfer()` 添加。
   - 派发一个 `paste` 事件到 `document.body`：`new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() })`，`clipboardData.items` 里放 `File`。
   - DSH 的文档级路由（`createComposerFileIntake`）只接受“不在可编辑控件内”的粘贴源，因此从 `body` 派发即可命中；接住时它会 `preventDefault()`，据此判定 `handled`。
   - 若浏览器缺少 `ClipboardEvent`/`DataTransfer` 构造函数，返回 `unsupported-paste` 并保留队列。
   - 插入后 300 ms 内检查 composer 内 `img` 数量是否增加：增加 → `ok: true, handled: true, verified: true`；宿主接住（`preventDefault()`）但暂时没看到缩略图 → `ok: true, handled: true, verified: false`，按已投递 `ack` 一次并提示「暂时无法确认」，不重复插入；宿主没有接住（`handled !== true`，可能是 DSH 版本变化）→ `ok: false, code: 'paste-not-handled'`，**不 ack、不丢弃原图、不计入 3 次失败**，留在队列里下轮重试并在按钮旁提示「截图已保留在待插入队列」。
   - 其余插入失败返回中文原因，不 ack，下轮重试最多 3 次后转 `dismiss` 并提示。
5. 无助手/非 Windows：按钮可用但点击给出明确中文提示（助手不可用、如何修复），不抛未捕获异常。
6. 提示（owner）：`store.setNotice(kind, text, owner)` 的 `owner` 取 `'composer' | 'poller'`（历史值 `'sidebar'` 已不再渲染任何东西）。界面只有输入框相机按钮一个入口，`'composer'` 与 `'poller'` 都在它旁边显示；没有输入框时轮询类提示不显示，避免无主气泡。**成功唤起框选不设提示**（v0.2.3 起）：遮罩本身就是反馈，气泡会挡住输入框；只有失败才写 `'composer'` 提示。提示自动消失（信息 4 s、错误 9 s），轮询/刷新成功后 `clearNoticeFrom('poller')` 立即清除过期错误。气泡宽度为 `max-content` 且上限 240 px，避免挂在 28 px 按钮里被压成竖排单字。
7. 生命周期（v0.2.2 起）：`apply` 按槽位独立注册，`proxy.inject` 或 `register` 抛错时按 120/400/900/1800/3600 ms 退避重试，超出次数只记录，不冒泡出 `apply`；同一模块被重复 `apply` 时先释放上一个实例；`dispose` 幂等，并只在自己仍是当前实例时清空 locale 服务。重新注入时若 `__ModuleLoader__.load` 因旧 factory 仍在而抛 `duplicate factory registration`，构建产物只吞这一种错误，其余照常抛出。
8. 文案全部走 `ctx.locale.resolveText({ en, zh })`；样式用 `--dsw-alias-*` token，不覆盖全局。

## 7. 已知限制（必须在 README 与设置页展示）

- 仅 Windows；macOS/Linux 不提供原生截屏。
- 助手是插件自带的本机可执行文件，首次使用需要编译（.NET Framework 4.x 自带编译器）；编译失败时给出安装指引。
- 热键是系统级全局热键，与其它软件可能冲突；冲突时设置页显示“热键被占用”。
- 插入依赖 DSH 页面内部 DOM（composer 卡片与官方 `paste` 路由），属于不稳定接口，DSH 升级后需复核。
- 截图只落本机临时目录，插入后立即删除；DSH 会话里发送后会成为本机会话附件。
