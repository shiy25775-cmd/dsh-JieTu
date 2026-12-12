/**
 * 截图提问插件 Host 薄入口：构造服务、注册 owner RPC、挂接生命周期。
 * 模型调用与问答由 DSH 对话完成，这里不再持有任何 API key。
 */

import { createHostService } from './src/host/service.js'

const CHANNEL = '/screenshot-ask'

export const inject = ['connection', 'webServer']

/**
 * @param {object} ctx Cordis 上下文。
 * @param {{dataDir?: string, hotkey?: string}} [config] 插件配置。
 */
export function apply(ctx, config) {
  const service = createHostService(ctx, config)

  ctx.effect(
    () => ctx.connection.rpc.handle(CHANNEL, service.handleRpc),
    'screenshot-ask: owner RPC',
  )
  ctx.effect(
    () => () => service.dispose(),
    'screenshot-ask: host service',
  )

  // 编译助手在后台进行，apply 立即返回。
  void service.start().catch(() => {})
}
