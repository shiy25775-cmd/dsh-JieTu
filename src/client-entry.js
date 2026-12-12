const CONNECTION_CHANNEL = '/screenshot-ask';
const DEFAULT_TIMERS = {
  setInterval: (callback, intervalMs) => globalThis.setInterval(callback, intervalMs),
  clearInterval: handle => globalThis.clearInterval(handle),
  setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clearTimeout: handle => globalThis.clearTimeout(handle),
};

/** 槽位注册失败后的重试间隔（毫秒）：首次立即，之后按序号退避，最多 5 次。 */
const SLOT_RETRY_DELAYS = [120, 400, 900, 1800, 3600];

function resolveGlobal() {
  if (typeof globalThis === 'object' && globalThis) return globalThis;
  if (typeof window === 'object' && window) return window;
  return {};
}

/**
 * 读取一个可选配置项。
 *
 * DSH 静态客户端的 `apply(ctx, config)` 收到的是 SyncedConfig 代理：对任意字段名都会返回一个
 * 字段引用对象（带 get/getSnapshot/subscribe），而不是字段值本身，而且这个对象永远为真值。
 * 直接把 `config.x || 默认值` 当成普通对象用会拿到引用对象，从而出现
 * “timers.setInterval is not a function” 这类运行时错误。这里统一解包。
 *
 * @param {unknown} config apply 的第二个参数（可能是 SyncedConfig 代理或普通对象）。
 * @param {string} key 字段名。
 * @returns {unknown} 解包后的值；没有配置时返回 undefined。
 */
function optionValue(config, key) {
  if (!config || typeof config !== 'object') return undefined;
  let value;
  try {
    value = config[key];
  } catch {
    return undefined;
  }
  if (value && typeof value === 'object' && typeof value.get === 'function') {
    try {
      return value.get();
    } catch {
      return undefined;
    }
  }
  return value;
}

function hostMessageOr(error, zh, en) {
  const message = error && typeof error.message === 'string' ? error.message.trim() : '';
  return message || localeText(zh, en);
}

function describeFailure(error) {
  const code = error && typeof error.code === 'string' ? error.code : 'screenshot-ask/request-failed';
  switch (code) {
    case 'screenshot-ask/helper-unavailable':
      return hostMessageOr(
        error,
        '截图助手不可用：请在设置页编译或重启助手后重试。',
        'The screenshot helper is unavailable. Build or restart it in Settings, then try again.',
      );
    case 'screenshot-ask/invalid-hotkey':
      return hostMessageOr(
        error,
        '快捷键格式无效，请使用例如 Alt+Shift+S、Ctrl+Shift+S 或 F9。',
        'Invalid hotkey. Use a combination such as Alt+Shift+S, Ctrl+Shift+S or F9.',
      );
    case 'screenshot-ask/unsupported':
      return hostMessageOr(
        error,
        '当前平台不支持截图提问，仅支持 Windows。',
        'Screenshot ask is not supported on this platform; Windows is required.',
      );
    case 'screenshot-ask/forbidden':
      return hostMessageOr(
        error,
        '当前会话不允许执行截图提问操作。',
        'This conversation is not allowed to run the screenshot action.',
      );
    case 'screenshot-ask/not-found':
      return hostMessageOr(error, '请求的资源不存在。', 'The requested resource does not exist.');
    default:
      return hostMessageOr(
        error,
        '截图提问服务返回错误，请稍后重试。',
        'The screenshot ask service returned an error. Try again later.',
      );
  }
}

function createCaller(ctx) {
  return async function call(endpoint, payload, signal) {
    try {
      const result = await ctx.connection.rpc.call(CONNECTION_CHANNEL, endpoint, payload || {}, signal);
      if (result && result.ok === true) return { ok: true, value: result.value };
      return { ok: false, code: result?.error?.code, message: describeFailure(result?.error) };
    } catch {
      return {
        ok: false,
        code: 'screenshot-ask/connection-unavailable',
        message: localeText(
          'DSH 连接暂时不可用，请稍后重试。',
          'The DSH connection is temporarily unavailable. Try again later.',
        ),
      };
    }
  };
}

/**
 * 当前仍然存活的实例。
 *
 * DSH 停用插件时会调用 apply 返回的 dispose；但某些路径（例如重新启用时模块记录仍然保留）
 * 会再次调用同一个模块的 apply 而不会先 dispose 旧实例。这种情况下若不先释放旧实例，
 * 就会出现「同一个槽位 id 注册两次」或「两个轮询器同时在跑」，而重复注册失败会让新实例
 * 一个槽位都注册不上——界面上表现为图标整个消失，且只能重载窗口才能恢复。
 */
let liveInstance = null;

export const inject = ['connection', 'slots', 'locale'];

export function apply(ctx, options) {
  if (typeof liveInstance === 'function') {
    const previous = liveInstance;
    liveInstance = null;
    try {
      previous();
    } catch {
      // 旧实例释放失败不应阻止新实例接管。
    }
  }

  const config = options || {};
  const globalObject = resolveGlobal();
  const documentRef = optionValue(config, 'document') || globalObject.document;
  const timers = optionValue(config, 'timers') || DEFAULT_TIMERS;
  const store = createStore();
  setLocaleService(ctx.locale);
  const call = createCaller(ctx);

  const insertEnvironment = {
    document: documentRef,
    atob: optionValue(config, 'atob') || globalObject.atob,
    File: optionValue(config, 'File') || globalObject.File,
    DataTransfer: optionValue(config, 'DataTransfer') || globalObject.DataTransfer,
    ClipboardEvent: optionValue(config, 'ClipboardEvent') || globalObject.ClipboardEvent,
  };

  async function insertItem(item) {
    let file;
    try {
      file = toFile(item?.data, item?.mediaType, item?.id, insertEnvironment);
    } catch (error) {
      return {
        ok: false,
        verified: false,
        code: 'bad-screenshot',
        reason: error && error.message ? error.message : localeText('截图数据无效。', 'The screenshot data is invalid.'),
      };
    }
    const composer = findComposer(documentRef);
    if (!composer) {
      return {
        ok: false,
        verified: false,
        code: 'no-composer',
        reason: localeText(
          '当前页面没有找到 DSH 输入框，截图会保留在待插入队列中。',
          'The DSH composer was not found on this page. The screenshot stays in the pending queue.',
        ),
      };
    }
    return insertScreenshot({ composer, file, document: documentRef, env: insertEnvironment });
  }

  const poller = createPoller({
    store,
    request: call,
    insert: insertItem,
    document: documentRef,
    timers,
    intervalMs: optionValue(config, 'intervalMs'),
    stateIntervalMs: optionValue(config, 'stateIntervalMs'),
    now: optionValue(config, 'now'),
  });

  const disposers = [];
  const retryHandles = new Set();
  const registrationFailures = [];
  let disposed = false;

  // 测试里注入的 timers 可能只实现了 setInterval/clearInterval，这里给 setTimeout 兜底。
  const later = (callback, delayMs) => {
    if (typeof timers.setTimeout === 'function') return timers.setTimeout(callback, delayMs);
    return DEFAULT_TIMERS.setTimeout(callback, delayMs);
  };
  const cancelLater = handle => {
    if (typeof timers.clearTimeout === 'function') timers.clearTimeout(handle);
    else DEFAULT_TIMERS.clearTimeout(handle);
  };

  /**
   * 注册一个槽位。
   *
   * `ctx.slots.inject` 在槽位声明还没就绪时会立刻抛错，`ctx.slots.register` 在同一个 id
   * 仍然存在时会抛重复注册。两种情况都退避重试若干次，使「停用插件再启用」无需重载窗口
   * 也能把图标补回来。
   */
  function registerSlot(slotName, entry, Component) {
    let attempt = 0;

    function schedule(error) {
      const delay = SLOT_RETRY_DELAYS[attempt];
      if (delay === undefined || disposed) {
        registrationFailures.push({ slotName, error });
        return;
      }
      attempt += 1;
      const handle = later(() => {
        retryHandles.delete(handle);
        if (disposed) return;
        run();
      }, delay);
      retryHandles.add(handle);
    }

    function run() {
      let injected;
      try {
        injected = ctx.slots.inject(slotName, () => {
          try {
            return ctx.slots.register(entry, Component);
          } catch (error) {
            schedule(error);
            return () => {};
          }
        });
      } catch (error) {
        schedule(error);
        return;
      }
      if (typeof injected === 'function') disposers.push(injected);
    }

    run();
  }

  function InputButton(props) {
    return createElement(ScreenshotAskButton, Object.assign({}, props, { store, call }));
  }

  function SettingsSection(props) {
    return createElement(ScreenshotAskSettings, Object.assign({}, props, { store, call }));
  }

  registerSlot(
    'conversation.input.left',
    {
      name: 'conversation.input.left',
      id: 'screenshot-ask-button',
      order: 15,
      label: '截图提问',
    },
    InputButton,
  );

  registerSlot(
    'settings.section',
    {
      name: 'settings.section',
      id: 'screenshot-ask',
      order: 50,
      label: () => localeText('截图提问', 'Screenshot ask'),
    },
    SettingsSection,
  );

  const cleanupPolling = () => {
    poller.stop();
  };
  // 轮询只是投递通道：即使它启动失败，按钮和设置页也必须照常出现，
  // 否则一个定时器问题会让整个 Client 面激活失败、界面上什么都不剩。
  const startPolling = () => {
    try {
      poller.start();
    } catch {
      store.setNotice(
        'error',
        localeText(
          '截图投递轮询启动失败，快捷键截图可能无法自动插入输入框。',
          'Screenshot delivery polling could not start; hotkey captures may not reach the composer automatically.',
        ),
        'poller',
      );
    }
  };
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => {
      startPolling();
      return cleanupPolling;
    });
  } else {
    startPolling();
  }

  if (registrationFailures.length > 0) {
    store.setNotice(
      'error',
      localeText(
        '截图提问界面注册失败，请重新加载 DSH 会话。',
        'The screenshot ask UI could not register. Reload the DSH session.',
      ),
      'poller',
    );
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (liveInstance === dispose) liveInstance = null;
    for (const handle of retryHandles) {
      try {
        cancelLater(handle);
      } catch {
        // 取消重试失败不影响后续释放。
      }
    }
    retryHandles.clear();
    try {
      cleanupPolling();
    } catch {
      // Releasing the UI registrations matters more than a failed timer clear.
    }
    while (disposers.length > 0) {
      const disposeOne = disposers.pop();
      try {
        disposeOne();
      } catch {
        // Keep releasing the remaining registrations.
      }
    }
    store.dispose();
    // 只在没有新实例接管时清空本地化服务：旧实例的 dispose 晚于新实例 apply 时，
    // 直接清空会让新实例的中英文切换全部退化成中文。
    if (liveInstance === null) setLocaleService(undefined);
  }

  liveInstance = dispose;
  return dispose;
}
