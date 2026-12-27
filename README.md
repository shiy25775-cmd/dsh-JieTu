# dsh-JieTu（DSH 截图提问插件）v0.2.7

在 DeepSeek Harness 里按下 `Alt+Shift+S`，原生框选屏幕区域，截图会直接出现在当前会话的输入框里。配上任意支持图片的模型，补一句问题发送即可。

> v0.1 用的是浏览器 `getDisplayMedia` + 插件内一问一答面板；v0.2 改为「系统级热键 + 原生框选 + 插入 DSH 输入框」，回答由 DSH 正常对话完成，插件不再接触模型密钥。v0.2.1 修掉提示气泡重复显示/不消失的问题，并让助手在框选期间持续心跳，避免 10 秒后被误判卡死而重启。v0.2.2 只保留输入框左侧相机按钮（删除侧栏入口），修掉「插件页关闭再启用后图标消失」，并把待插入队列的轮询从「一次轮询扫两遍目录」降到一遍。v0.2.3 去掉点击相机按钮后那条「已开始框选」气泡（只保留失败提示），并修掉气泡被压成竖排单字的问题。v0.2.4 在框选遮罩上加了「确认 / 取消」两个鼠标按钮，拖完直接点，不必再按 Enter。v0.2.5 只把 `engines.dsh` 从 `^0.2.3-alpha.2` 放宽到 `^0.3.0-rc.1`：DSH 升到 0.3.0-rc.1 后旧下界会把这个插件判成不兼容而拒绝激活，界面上的相机按钮就整个消失；插件用到的表面（Host 的 `ctx.connection.rpc.handle`、Client 的 `ctx.connection.rpc.call`、`conversation.input.left` 与 `settings.section` 两个槽位）在 0.3.0-rc.1 里都没有变，升级指南里也没有触及这些表面的条目，所以只改版本声明。v0.2.6 把 `engines.dsh` 改成 `^0.4.0-rc.1`：DSH 升到 0.4.0-rc.1 后旧范围 `^0.3.0-rc.1` 同样被判定不兼容而拒绝激活；插件用的表面（Host 的 `ctx.connection.rpc.handle`、Client 的 `ctx.connection.rpc.call`、`ctx.locale`、`conversation.input.left` 与 `settings.section` 两个槽位、`webServer` 注入）在 0.4.0-rc.1 中都保持不变，升级指南里触及这些表面的条目也没有会导致本插件失效的改动。v0.2.7 收紧投递确认：宿主没有接住粘贴（`handled=false`）时不再按成功 ack 并删图，而是保留待插入队列并提示（不累计 3 次失败）；宿主接住但缩略图未出现时仍 ack 一次并提示「暂时无法确认」，避免重复粘贴。同时补上安装说明、MIT 许可证与 Windows CI。

## 1. 功能边界

**本版做：**

- Windows 全局热键（默认 `Alt+Shift+S`，可在设置页改）
- 冻结桌面 + 原生框选遮罩（拖动/方向键微调；拖完直接点「确认」或按 Enter，点「取消」或按 Esc；Ctrl+A 全屏）
- 多显示器、混合 DPI 的物理像素截图
- 选区落盘为 PNG（超限自动缩到 2048 px / 4 MiB，必要时转 JPEG）
- 截图自动插入**当前会话输入框**（走 DSH 官方附件粘贴通道），不发送
- 输入框左侧相机按钮，点击也能截屏（界面只有这一个入口）
- 设置页：助手状态、热键、立即截图、重启助手、清空待插入、隐私说明
- 待插入数量角标；没有打开的会话时保留队列并提示
- 仅本机传输：截图走本机文件 + owner-only RPC

**本期不做：**

- macOS / Linux 原生截屏（非 Windows 只显示限制说明）
- 插件内直接调用多模态模型 / 一问一答面板（v0.1 已移除，交给 DSH 对话）
- 多轮截图上下文、历史记录、OCR、标注/涂鸦、贴图编辑
- 截长图、滚动截图、录屏、GIF
- 截图自动发送、自动选模型
- 云端同步、分享链接
- 自绘热键 UI 之外的自定义快捷键体系
- 系统托盘图标与开机自启

## 2. 交互流程与界面

```
┌─ 任意窗口 ───────────────────────────────┐
│  Alt+Shift+S（全局热键）                 │
└───────────────┬──────────────────────────┘
                ▼
┌─ 原生遮罩（冻结桌面） ───────────────────┐
│  十字光标，拖动框选                      │
│  ┌───────────────┐                       │
│  │ 640 × 360     │  ← 尺寸读数           │
│  └───────────────┘                       │
│         [ 确认 ]  [ 取消 ]               │
│  拖动框选，点「确认」或 Enter 完成       │
└───────────────┬──────────────────────────┘
   点确认/Enter  │   点取消/Esc
                ▼
┌─ DSH 会话 ───────────────────────────────┐
│  [📷]  你：<截图已插入，输入问题…>   发送 │
│          ┌────────┐                      │
│          │ 缩略图 │  ← DSH 官方附件栏    │
│          └────────┘                      │
└──────────────────────────────────────────┘
```

- **唤起**：全局热键（任何窗口焦点下都有效），或点输入框左侧相机按钮。没有打开会话时按钮不可见，此时截图会留在待插入队列里，打开任意会话后自动插入。
- **框选**：遮罩显示冻结画面，选区外暗化；拖动建立选区，方向键 1 px 微调，`Shift+方向键` 缩放，`Ctrl+A` 全屏；拖完在选区下方点「确认」（或 `Enter`）完成、点「取消」（或 `Esc`）放弃。
- **插入**：确认后 1 秒内出现在输入框附件栏，光标不动、内容不发送；用户自己补问题、自己点发送。
- **无会话**：界面上没有入口，热键截图仍留在待插入队列；打开任意会话后按钮出现并显示待插入数量（最多 `99+`），自动插入；设置页可清空。
- **失败状态**：热键被占用、助手未就绪、编译失败、插入超时，均在设置页与按钮提示里给出中文原因与修复动作，不崩溃。
- **提示**：点相机按钮成功唤起框选后**不弹任何气泡**（遮罩自己就是反馈）；只有失败才在按钮上方显示原因。所有提示都显示在输入框相机按钮旁边（界面只有这一个入口）；提示在 4 秒（信息）/ 9 秒（错误）后自动消失，连接恢复也会立即清除过期错误。
- **加载状态**：首次使用需要编译助手（约 2–5 秒），设置页显示「正在准备截屏助手…」，期间点截屏会提示稍候。

## 3. 安装与首次使用

前置条件：

- Windows 10/11，DSH Desktop `^0.4.0-rc.1`（v0.2.6 起声明；v0.2.7 只在 0.4.0-rc.1 上实测过，其它版本遇到问题请先重载插件再反馈）
- 系统自带 .NET Framework 4.x（Windows 自带，无需安装 SDK；插件用 `%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe` 在本机编译助手）

安装（面向首次使用）：

1. 把本仓库（或 Release 里的插件 ZIP）解压到任意目录，路径不要带空格。
2. 在 DSH 里用插件管理器安装这个目录（`plugin_manager` 的 `install_bundle` 选择该目录的绝对路径），然后重启 DSH 或重载插件。
3. 打开任意会话，输入框左侧应出现相机按钮；按 `Alt+Shift+S` 可验证热键。
4. 如果按钮没出现：先到设置页把「截图提问」**关掉再启用**；仍不出现才按 Ctrl+R 重载 DSH 窗口，并查看 `logs/plugin.log`。

从源码重新构建（可选）：

```powershell
node scripts/build-client.mjs     # 生成 client.js
node scripts/build-helper.mjs     # 可选：预编译助手，验证工具链
```

重载规则：

- **停用再启用插件不会丢图标**：v0.2.2 起，关闭再打开「截图提问」即可，不需要重载窗口。Client 侧那半会随启用重新注入，槽位注册失败也会自动退避重试。
- **Client 侧改代码后**（`client.js`、`src/client/*`）：按「关闭再启用」通常就能加载到新 bundle（DSH 按文件 revision 换 URL）；若界面没有变化，再按 Ctrl+R 重载窗口。
- **Host 侧改动**（`index.js`、`src/host/*`）：关闭再启用插件即可，不用重启 DSH。

首次截图：

1. 打开任意会话（输入框出现即可）。
2. 按 `Alt+Shift+S`，等 2–5 秒等助手编译完成（设置页可看进度）。
3. 拖动框选 → 点「确认」（或按 `Enter`），截图出现在输入框。不想截就点「取消」或按 `Esc`。
4. 补问题，选一个支持图片的模型，发送。

改热键：设置 → 截图提问 → 热键输入框（例如 `Ctrl+Shift+S`、`F9`）→ 保存。热键被占用时保存会提示，换一个即可。

## 4. 技术方案

### 4.1 模块

| 模块 | 位置 | 职责 |
| --- | --- | --- |
| Host 入口 | `index.js` | 导出 `inject` / `apply(ctx, config)`，挂载服务 |
| Host 服务 | `src/host/service.js` | 编译/拉起助手、状态机、待插入队列、RPC 分发、dispose |
| 助手编译 | `src/host/build.js` | 定位系统 `csc.exe`，编译 `src/native/QuickShot.cs` 到数据目录 |
| 热键语法 | `src/host/hotkey.js` | 解析/归一化/校验（Host 与测试共用） |
| 图片 | `src/host/image.js` | PNG/JPEG 尺寸解析、base64、原子写 |
| 队列 | `src/host/pending.js` | `pending/` 扫描、排序、读取队首、ack/dismiss |
| 设置 | `src/host/settings.js` | `settings.json` 读写与容错 |
| 原生助手 | `src/native/QuickShot.cs` | 全局热键、冻结框选、PNG 落盘、父进程看门狗 |
| 客户端入口 | `src/client-entry.js` | 注册槽位、启动轮询、locale 订阅 |
| 输入框按钮 | `src/client/button.js` | 相机按钮 + 角标 + 提示 |
| 设置页 | `src/client/settings.js` | 状态/热键/操作/隐私说明 |
| 插入适配 | `src/client/insert.js` | 合成 screenshot File → 官方附件粘贴通道 |
| 构建 | `scripts/build-client.mjs` / `scripts/build-helper.mjs` | 零依赖客户端打包 / 原生助手编译 |

### 4.2 关键接口

客户端只通过一个 owner-only RPC 通道与 Host 通信：

```
ctx.connection.rpc.call('/screenshot-ask', endpoint, payload, signal?)
```

| endpoint | 作用 |
| --- | --- |
| `state` | 助手/编译/热键/队列状态 |
| `capture` | 触发一次框选（写 trigger 文件） |
| `queue` | 取队首截图（base64） |
| `ack` / `dismiss` | 删除已插入 / 丢弃 |
| `restart` | 重启助手 |
| `setHotkey` | 校验并持久化热键 |

成功返回 `{ ok: true, value }`，失败返回 `{ ok: false, error: { code, message } }`；每个请求都校验 `peer.principal.kind === 'owner'`。

Host ↔ 助手用文件协议（`docs/protocol.md` 第 2、3 节）：`runtime/trigger` 触发、`runtime/status.json` 报状态、`pending/<id>.png|.jpg` + `.json` 交付截图。助手由 Host 用 `--parent-pid` 托管，DSH 退出即退出。

### 4.3 截图与图片传输

- 原生助手按物理像素合成虚拟桌面位图，选区裁剪后写 PNG（超过 2048 px 或 4 MiB 自动收缩/转 JPEG）。
- 文件只落在 `%LOCALAPPDATA%\dsh-screenshot-ask\pending\`，Host 通过 RPC 以 base64 交给客户端；**不经过任何第三方上传**。
- 客户端把 base64 还原成 `File`，向 `document` 派发官方识别的 `paste` 事件（`ClipboardEvent` + `DataTransfer`），由 DSH 的文档级粘贴路由交给当前输入框；DSH 负责后续缩略图、上传/持久化与删除。
- 插入结果分三种：宿主接住且缩略图出现 → 成功并 `ack`；宿主接住但缩略图暂未出现 → 已投递，`ack` 一次并提示「暂时无法确认」，不重复粘贴；宿主没有接住（`handled=false`，可能是 DSH 版本变化）→ 返回 `paste-not-handled`，不 `ack`、不丢弃原图，留在队列里重试并提示「截图已保留在待插入队列」。
- 插入成功后 Host 立即删除本地临时文件。

### 4.4 与宿主通信

- 槽位：`conversation.input.left`（相机按钮）、`settings.section`（设置页）。侧栏入口已在 v0.2.2 删除，`sidebar.footer.action` 不再注册。
- 插入适配层依赖 DSH 页面 DOM：`[data-composer-card]` 与 DSH 官方 `document` 级 `paste` 路由（`dsh-client-ui-conversation` 的 `file-intake`）。两者都是**不稳定内部接口**，DSH 升级后需复核；派发失败或无可用输入框时保留队列并在按钮上显示角标，不静默丢图。
- 全部界面文案走 `ctx.locale.resolveText({ zh, en })`，样式只用 `--dsw-alias-*` token。

### 4.5 轮询开销（v0.2.2 实测）

`node scripts/bench-polling.mjs 800` 在本机复刻插件最热的两条路径（Node 24 / win32），单位是「每次调用的毫秒数」：

| 路径 | 每次耗时 | 频率 | 折算每秒 |
| --- | --- | --- | --- |
| Client `tick()`（含一次 `querySelector` + RPC） | 0.0022 ms | 800 ms | 0.0027 ms/s（一帧预算的 0.016%） |
| Host `pending.scan()` 空队列 | 0.256 ms | 1000 ms（旧 400 ms） | 0.256 ms/s（旧 0.64） |
| Host `pending.scan()` 20 张待插入 | 12.27 ms | 1000 ms（旧 400 ms） | 12.27 ms/s（旧 30.69） |
| `queue` 旧实现（`head()` + `scan()` 扫两遍） | 24.15 ms | 每次轮询 | — |
| `queue` 新实现（`take()` 扫一遍） | 11.94 ms | 每次轮询 | 省 50.5% |

结论：空闲时插件的定时器开销约为每帧预算的 0.02%，远低于可感知阈值；真正吃 CPU 的是「队列里积压很多截图时每次轮询扫目录」。v0.2.2 把 `queue` 从两次扫描降为一次、把兜底扫描从 400 ms 放宽到 1000 ms，并与 `queue` 共享 500 ms 内的同一次扫描结果。

### 4.6 停用/启用与图标（v0.2.2）

DSH 的静态 Client 模块由 Host 图同步驱动：停用会移除 Loader entry 并等待异步副作用，启用时以新的 revision URL 重新注入脚本，不需要重载页面。v0.2.2 在此基础上加了三道防线：

1. 重新注入时若旧 factory 仍在，`__ModuleLoader__.load` 会抛 `duplicate factory registration`；只吞掉这一种错误，脚本不再因此整体中断。
2. `apply` 内部按槽位独立注册，`inject` 或 `register` 抛错时按 120/400/900/1800/3600 ms 退避重试，不会让一个槽位拖垮另一个。
3. 同一模块被重复 `apply` 时先释放上一个实例（避免重复注册与双轮询），`dispose` 幂等。

## 5. 目录结构

```
dsh-JieTu/
  package.json            插件清单（dsh.bundle.patch / dsh.client / files）
  cordis.patch.yml        插件条目
  index.js                Host 入口
  client.js               构建产物（lazy-CJS bundle）
  icon.svg                图标
  LICENSE                 MIT 许可证
  locale/{zh,en}.json     插件元数据
  docs/protocol.md        Host/助手/客户端契约
  .github/workflows/ci.yml Windows 构建与测试 CI
  src/
    host/                 Host 服务、编译、热键、队列、设置
    native/QuickShot.cs   原生截屏助手
    client/               按钮、设置页、插入适配、样式、状态
    client-entry.js       客户端组装入口
  scripts/
    build-client.mjs      零依赖客户端打包
    build-helper.mjs      零依赖原生助手编译
    bench-polling.mjs     轮询开销基准（Client tick / Host 目录扫描）
  test/                   host / hotkey / image / pending / client / insert / helper
```

## 6. 验收标准

一次完整链路（Windows + DSH Desktop）：

1. 打开会话，按 `Alt+Shift+S` → 出现原生冻结框选遮罩。
2. 拖选 100×100 以上区域 → 点选区下方的「确认」（或按 `Enter`）→ 2 秒内输入框出现该截图缩略图，输入框原有的文字保留。
3. 补问题发送 → 图片模型能读到截图内容并回答（模型需支持图片输入）。
4. 相机按钮点击与热键行为一致；无会话时按钮不显示，截图留在队列里，打开会话后自动插入。
5. 设置页「关闭插件」再「启用」→ 输入框左侧相机按钮立即回来，不需要按 Ctrl+R。
6. 侧栏（宽侧栏与 56 px 窄轨）没有任何「截图提问」入口。
7. 热键被其它软件占用时：设置页显示「热键被占用」，保存新热键后恢复。
8. 插入失败（例如没有 composer）：不崩溃，队列保留，重试 3 次后提示；宿主没有接住粘贴时保留队列并提示「截图已保留在待插入队列」，不计入 3 次失败。
9. 页面隐藏/切换会话时轮询暂停或跳过，不产生重复插入。
10. 退出 DSH 后 `quickshot.exe` 随之退出（任务管理器无残留）。

自动化验证：`node --test`（host/hotkey/image/pending/client/insert/helper，共 53 项）、`node --check`、客户端构建、助手编译与 `--self-test`。`--self-test` 输出 `{"ok":true,...,"hotkeyFree":false}` 表示助手已占用该热键（正常）；真实鼠标框选与真实模型回答需要人工确认（CI 无桌面会话）。CI 在 Windows 上运行 `node scripts/build-client.mjs`、`git diff --exit-code -- client.js`、`node --check` 全部文件、`node --test` 与 `node scripts/build-helper.mjs`。

> 首次安装或更新后如果按钮没出现，先到设置页把「截图提问」**关掉再启用**；仍不出现才需要重载 DSH 窗口（Ctrl+R）。

## 7. 已知限制与隐私

- **仅 Windows**；原生框选依赖 WinForms/.NET Framework 4.x。
- 首次使用需本机编译助手（系统自带编译器，2–5 秒）；编译器缺失时设置页给出安装指引。
- 热键是系统级全局热键，可能与其它软件冲突。
- 插入依赖 DSH 内部 DOM（`[data-composer-card]` 与官方 `paste` 路由），属于不稳定接口。
- 截图在 Host 侧以 base64 经本机回环传输；临时文件插入后删除。但**发送消息后**，图片会作为 DSH 会话附件保存在本机（由 DSH 管理，插件不额外保留）。
- 插件不读取、不保存模型 API 密钥；模型调用完全由 DSH 负责。

## 8. 许可证

MIT，见 [LICENSE](LICENSE)。

