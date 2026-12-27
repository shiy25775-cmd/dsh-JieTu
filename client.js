function __screenshotAskLoad() {
  window.__ModuleLoader__.load({
  id: '@local/dsh-jetu',
  factory(require) {
    const React = require('react');
    const createElement = React.createElement;
    const css = ".sa-input-wrap {\r\n  position: relative;\r\n  display: inline-flex;\r\n  align-items: center;\r\n  flex: none;\r\n}\r\n\r\n.sa-input-button {\r\n  position: relative;\r\n  display: inline-flex;\r\n  align-items: center;\r\n  justify-content: center;\r\n  width: 28px;\r\n  height: 28px;\r\n  padding: 0;\r\n  border: 1px solid transparent;\r\n  border-radius: 8px;\r\n  background: transparent;\r\n  color: var(--dsw-alias-label-secondary);\r\n  cursor: pointer;\r\n  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;\r\n}\r\n\r\n.sa-input-button:hover:not(:disabled) {\r\n  background: var(--dsw-alias-bg-layer-2);\r\n  color: var(--dsw-alias-label-primary);\r\n  border-color: var(--dsw-alias-border-l2);\r\n}\r\n\r\n.sa-input-button:focus-visible {\r\n  outline: 2px solid var(--dsw-alias-brand-primary);\r\n  outline-offset: 1px;\r\n}\r\n\r\n.sa-input-button:disabled {\r\n  opacity: 0.55;\r\n  cursor: progress;\r\n}\r\n\r\n.sa-input-button svg {\r\n  display: block;\r\n  pointer-events: none;\r\n}\r\n\r\n.sa-badge {\r\n  position: absolute;\r\n  top: -5px;\r\n  right: -5px;\r\n  min-width: 16px;\r\n  height: 16px;\r\n  padding: 0 4px;\r\n  box-sizing: border-box;\r\n  display: inline-flex;\r\n  align-items: center;\r\n  justify-content: center;\r\n  border-radius: 999px;\r\n  background: var(--dsw-alias-brand-primary);\r\n  color: #fff;\r\n  font-size: 10px;\r\n  line-height: 1;\r\n  font-weight: 600;\r\n  font-variant-numeric: tabular-nums;\r\n  pointer-events: none;\r\n}\r\n\r\n.sa-tooltip {\r\n  position: absolute;\r\n  bottom: calc(100% + 6px);\r\n  left: 0;\r\n  z-index: 40;\r\n  /* 气泡挂在 28px 宽的按钮里，绝对定位的收缩宽度会被压成一列一个字，必须显式给宽度。 */\r\n  width: max-content;\r\n  max-width: 240px;\r\n  padding: 5px 8px;\r\n  border: 1px solid var(--dsw-alias-border-l2);\r\n  border-radius: 6px;\r\n  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-base));\r\n  color: var(--dsw-alias-label-primary);\r\n  font-size: 12px;\r\n  line-height: 1.45;\r\n  white-space: normal;\r\n  pointer-events: none;\r\n  box-shadow: 0 4px 14px rgb(0 0 0 / 14%);\r\n}\r\n\r\n.sa-tooltip-error {\r\n  border-color: var(--dsw-alias-state-error-primary);\r\n  color: var(--dsw-alias-state-error-primary);\r\n}\r\n\r\n.sa-sr-only {\r\n  position: absolute;\r\n  width: 1px;\r\n  height: 1px;\r\n  margin: -1px;\r\n  padding: 0;\r\n  overflow: hidden;\r\n  clip: rect(0 0 0 0);\r\n  white-space: nowrap;\r\n  border: 0;\r\n}\r\n\r\n\r\n.sa-settings {\r\n  display: flex;\r\n  flex-direction: column;\r\n  gap: 14px;\r\n  max-width: 720px;\r\n  padding: 4px 0 24px;\r\n  color: var(--dsw-alias-label-primary);\r\n  font-size: 13px;\r\n  line-height: 1.6;\r\n}\r\n\r\n.sa-settings-header {\r\n  display: flex;\r\n  align-items: flex-start;\r\n  justify-content: space-between;\r\n  gap: 16px;\r\n}\r\n\r\n.sa-settings-header h2 {\r\n  margin: 0 0 4px;\r\n  font-size: 20px;\r\n  line-height: 1.3;\r\n  font-weight: 650;\r\n}\r\n\r\n.sa-settings-leader {\r\n  margin: 0;\r\n  max-width: 560px;\r\n  color: var(--dsw-alias-label-secondary);\r\n}\r\n\r\n.sa-settings-banner {\r\n  margin: 0;\r\n  padding: 8px 10px;\r\n  border: 1px solid var(--dsw-alias-border-l2);\r\n  border-radius: 8px;\r\n  background: var(--dsw-alias-bg-layer-1);\r\n  color: var(--dsw-alias-label-primary);\r\n}\r\n\r\n.sa-settings-banner-error {\r\n  border-color: var(--dsw-alias-state-error-primary);\r\n  color: var(--dsw-alias-state-error-primary);\r\n}\r\n\r\n.sa-settings-card {\r\n  padding: 12px 14px;\r\n  border: 1px solid var(--dsw-alias-border-l1);\r\n  border-radius: 10px;\r\n  background: var(--dsw-alias-bg-layer-1);\r\n}\r\n\r\n.sa-settings-card h3 {\r\n  margin: 0 0 8px;\r\n  font-size: 14px;\r\n  font-weight: 600;\r\n}\r\n\r\n.sa-settings-note,\r\n.sa-settings-hint {\r\n  margin: 0 0 10px;\r\n  color: var(--dsw-alias-label-secondary);\r\n  font-size: 12px;\r\n}\r\n\r\n.sa-settings-hint {\r\n  margin: 10px 0 0;\r\n}\r\n\r\n.sa-status-row {\r\n  display: flex;\r\n  align-items: flex-start;\r\n  gap: 16px;\r\n  padding: 5px 0;\r\n  border-top: 1px solid var(--dsw-alias-border-l1);\r\n}\r\n\r\n.sa-status-row:first-of-type {\r\n  border-top: 0;\r\n}\r\n\r\n.sa-status-label {\r\n  flex: 0 0 96px;\r\n  color: var(--dsw-alias-label-secondary);\r\n}\r\n\r\n.sa-status-value {\r\n  min-width: 0;\r\n  display: flex;\r\n  flex-direction: column;\r\n  gap: 2px;\r\n  word-break: break-word;\r\n}\r\n\r\n.sa-status-state {\r\n  font-weight: 500;\r\n}\r\n\r\n.sa-status-ok {\r\n  color: var(--dsw-alias-state-success-primary);\r\n}\r\n\r\n.sa-status-error {\r\n  color: var(--dsw-alias-state-error-primary);\r\n}\r\n\r\n.sa-status-detail {\r\n  color: var(--dsw-alias-label-secondary);\r\n  font-size: 12px;\r\n}\r\n\r\n.sa-hotkey-form {\r\n  display: flex;\r\n  align-items: center;\r\n  gap: 8px;\r\n  flex-wrap: wrap;\r\n}\r\n\r\n.sa-hotkey-label {\r\n  flex: 0 0 auto;\r\n  color: var(--dsw-alias-label-secondary);\r\n}\r\n\r\n.sa-hotkey-input {\r\n  width: 160px;\r\n  height: 28px;\r\n  padding: 0 8px;\r\n  border: 1px solid var(--dsw-alias-border-l2);\r\n  border-radius: 7px;\r\n  background: var(--dsw-alias-bg-base);\r\n  color: var(--dsw-alias-label-primary);\r\n  font: inherit;\r\n  font-variant-numeric: tabular-nums;\r\n}\r\n\r\n.sa-hotkey-input:focus-visible {\r\n  outline: 2px solid var(--dsw-alias-brand-primary);\r\n  outline-offset: 0;\r\n}\r\n\r\n.sa-form-error {\r\n  margin: 8px 0 0;\r\n  color: var(--dsw-alias-state-error-primary);\r\n  font-size: 12px;\r\n}\r\n\r\n.sa-form-message {\r\n  margin: 8px 0 0;\r\n  color: var(--dsw-alias-state-success-primary);\r\n  font-size: 12px;\r\n}\r\n\r\n.sa-actions {\r\n  display: flex;\r\n  flex-wrap: wrap;\r\n  gap: 8px;\r\n}\r\n\r\n.sa-button {\r\n  height: 28px;\r\n  padding: 0 12px;\r\n  border: 1px solid var(--dsw-alias-border-l2);\r\n  border-radius: 7px;\r\n  background: var(--dsw-alias-bg-base);\r\n  color: var(--dsw-alias-label-primary);\r\n  font: inherit;\r\n  font-size: 13px;\r\n  cursor: pointer;\r\n  transition: background 120ms ease, border-color 120ms ease, opacity 120ms ease;\r\n}\r\n\r\n.sa-button:hover:not(:disabled) {\r\n  background: var(--dsw-alias-bg-layer-2);\r\n}\r\n\r\n.sa-button:focus-visible {\r\n  outline: 2px solid var(--dsw-alias-brand-primary);\r\n  outline-offset: 1px;\r\n}\r\n\r\n.sa-button:disabled {\r\n  opacity: 0.55;\r\n  cursor: not-allowed;\r\n}\r\n\r\n.sa-button-primary {\r\n  background: var(--dsw-alias-brand-primary);\r\n  border-color: var(--dsw-alias-brand-primary);\r\n  color: #fff;\r\n}\r\n\r\n.sa-button-primary:hover:not(:disabled) {\r\n  filter: brightness(1.08);\r\n}\r\n\r\n.sa-button-quiet {\r\n  background: transparent;\r\n}\r\n\r\n.sa-privacy-list {\r\n  margin: 0;\r\n  padding-left: 18px;\r\n  color: var(--dsw-alias-label-secondary);\r\n}\r\n\r\n.sa-privacy-list li {\r\n  margin: 4px 0;\r\n}\r\n";
    // 只创建一个 style 元素：每次渲染都新建会把 7 KB CSS 重新插入一棵刚挂载的子树，
    // 而切换工作区正好会重挂载输入框，重复插入带来的样式重算会被感知成卡顿。
    const styleElement = createElement('style', { 'data-dsh-jetu': 'true' }, css);
    const styles = {
      insert() {
        return styleElement;
      },
    };

// ---- src/client/store.js ----
const POLL_INTERVAL_MS = 800;
const STATE_REFRESH_MS = 5000;

/** 与 src/host/hotkey.js 的 DEFAULT_HOTKEY 保持一致：Host 状态到达前先用它显示。 */
const CLIENT_DEFAULT_HOTKEY = 'Alt+Shift+S';

const EMPTY_LOCALE_SNAPSHOT = Object.freeze({ active: 'zh', locales: [], revision: 0 });

let localeService;

function setLocaleService(service) {
  localeService = typeof service?.resolveText === 'function' ? service : undefined;
}

function localeText(zh, en) {
  const service = localeService;
  if (service && typeof service.resolveText === 'function') {
    try {
      return service.resolveText({ zh, en });
    } catch {
      return zh;
    }
  }
  return zh;
}

function subscribeToLocale(listener) {
  return localeService?.subscribe?.(listener) ?? (() => {});
}

function getLocaleSnapshot() {
  return localeService?.getSnapshot?.() ?? EMPTY_LOCALE_SNAPSHOT;
}

function useLocaleSnapshot() {
  return React.useSyncExternalStore(subscribeToLocale, getLocaleSnapshot, getLocaleSnapshot);
}

function normalizeHostState(value) {
  const source = value && typeof value === 'object' ? value : {};
  const helper = source.helper && typeof source.helper === 'object' ? source.helper : {};
  const compile = source.compile && typeof source.compile === 'object' ? source.compile : {};
  return {
    platform: typeof source.platform === 'string' ? source.platform : '',
    supported: source.supported !== false,
    hotkey: typeof source.hotkey === 'string' && source.hotkey.trim() ? source.hotkey.trim() : CLIENT_DEFAULT_HOTKEY,
    dataDir: typeof source.dataDir === 'string' ? source.dataDir : '',
    version: typeof source.version === 'string' ? source.version : '',
    pendingCount: Number.isFinite(source.pendingCount) ? Math.max(0, Math.floor(source.pendingCount)) : 0,
    helper: {
      state: typeof helper.state === 'string' && helper.state ? helper.state : 'stopped',
      message: typeof helper.message === 'string' ? helper.message : '',
    },
    compile: {
      state: typeof compile.state === 'string' && compile.state ? compile.state : 'idle',
      message: typeof compile.message === 'string' ? compile.message : '',
    },
  };
}

function createStore() {
  let state = Object.assign(
    {
      notice: null,
      busyAction: '',
    },
    normalizeHostState(null),
  );
  const listeners = new Set();
  const failures = new Map();
  const awaitingAck = new Set();
  const poller = {
    active: false,
    lastStateAt: 0,
    lastQueueError: '',
    lastPollError: '',
    startedAt: 0,
  };
  let noticeSequence = 0;
  let disposed = false;

  function emit() {
    if (disposed) return;
    for (const listener of listeners) {
      try {
        listener(state);
      } catch {
        // A broken subscriber must not stop the remaining ones.
      }
    }
  }

  function patch(next) {
    if (disposed) return;
    state = Object.assign({}, state, next);
    emit();
  }

  function snapshot() {
    return state;
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function applyHostState(value) {
    if (disposed) return;
    state = Object.assign({}, state, normalizeHostState(value));
    emit();
  }

  function adjustPendingCount(delta) {
    const next = Math.max(0, (state.pendingCount || 0) + delta);
    if (next !== state.pendingCount) patch({ pendingCount: next });
  }

  /**
   * owner 标记提示的来源：'composer'（用户点了相机按钮）| 'poller'（后台轮询/投递）。
   * 输入框相机按钮是唯一的界面入口，两处来源都在它旁边显示。
   */
  function setNotice(kind, textValue, owner) {
    if (!textValue) return;
    noticeSequence += 1;
    patch({
      notice: {
        kind: kind === 'error' ? 'error' : 'info',
        text: String(textValue),
        seq: noticeSequence,
        owner: typeof owner === 'string' && owner ? owner : 'poller',
      },
    });
  }

  function clearNotice() {
    if (state.notice) patch({ notice: null });
  }

  /** 轮询恢复正常后自动收掉它自己留下的错误提示，避免过期的红色气泡长期挂在界面上。 */
  function clearNoticeFrom(owner) {
    if (state.notice && state.notice.owner === owner) patch({ notice: null });
  }

  function setBusyAction(action) {
    if (state.busyAction !== action) patch({ busyAction: action || '' });
  }

  function markFailure(id) {
    const attempts = (failures.get(id) || 0) + 1;
    failures.set(id, attempts);
    return attempts;
  }

  function failureCount(id) {
    return failures.get(id) || 0;
  }

  function clearFailure(id) {
    failures.delete(id);
  }

  function markAwaitingAck(id) {
    awaitingAck.add(id);
  }

  function isAwaitingAck(id) {
    return awaitingAck.has(id);
  }

  function clearAwaitingAck(id) {
    awaitingAck.delete(id);
  }

  function dispose() {
    disposed = true;
    listeners.clear();
    failures.clear();
    awaitingAck.clear();
    poller.active = false;
  }

  return {
    poller,
    snapshot,
    subscribe,
    applyHostState,
    adjustPendingCount,
    setNotice,
    clearNotice,
    clearNoticeFrom,
    setBusyAction,
    markFailure,
    failureCount,
    clearFailure,
    markAwaitingAck,
    isAwaitingAck,
    clearAwaitingAck,
    dispose,
  };
}

function useStoreSnapshot(store) {
  return React.useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}

function createPoller(deps) {
  const store = deps.store;
  const request = deps.request;
  const insert = deps.insert;
  const documentRef = deps.document;
  const timers = deps.timers;
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const intervalMs = Number.isFinite(deps.intervalMs) ? deps.intervalMs : POLL_INTERVAL_MS;
  const stateIntervalMs = Number.isFinite(deps.stateIntervalMs) ? deps.stateIntervalMs : STATE_REFRESH_MS;
  let timer = null;
  let stopped = true;
  let inFlight = false;

  function composerAvailable() {
    if (!documentRef || documentRef.visibilityState === 'hidden') return false;
    return findComposer(documentRef) !== null;
  }

  async function refreshState() {
    store.poller.lastStateAt = now();
    const result = await request('state', {});
    if (result.ok) {
      store.applyHostState(result.value);
      return true;
    }
    return { ok: false, message: result.message };
  }

  async function announceQueueError(result) {
    if (!result?.message || store.poller.lastQueueError === result.message) return;
    store.poller.lastQueueError = result.message;
    store.setNotice('error', result.message, 'poller');
  }

  async function finishAck(id) {
    const result = await request('ack', { id });
    if (result.ok) {
      store.clearAwaitingAck(id);
      store.adjustPendingCount(-1);
      store.clearFailure(id);
    } else {
      store.setNotice('error', result.message, 'poller');
    }
  }

  async function discardAfterFailures(id, reason) {
    const dismissed = await request('dismiss', { id });
    store.clearFailure(id);
    if (dismissed.ok) store.adjustPendingCount(-1);
    const detail = typeof reason === 'string' && reason.trim() ? ` ${reason.trim()}` : '';
    store.setNotice(
      'error',
      localeText(
        `连续 3 次无法插入截图，已丢弃该截图。${detail}`,
        `The screenshot could not be inserted after 3 attempts and was discarded.${detail}`,
      ),
      'poller',
    );
  }

  async function handleItem(item) {
    if (!item || typeof item.id !== 'string' || !item.id) return;
    if (store.isAwaitingAck(item.id)) {
      await finishAck(item.id);
      return;
    }

    const result = await insert(item);
    if (stopped) return;

    if (result?.code === 'paste-not-handled') {
      // 宿主没接住粘贴：不 ack、不丢弃原图，留在队列里等下一次；提示去重，避免每轮都重设。
      const text = localeText(
        `输入框没有接收截图（可能是 DSH 版本变化），截图已保留在待插入队列。${result?.reason || ''}`,
        `The composer did not accept the screenshot (the DSH version may have changed). It stays in the pending queue. ${result?.reason || ''}`,
      );
      const current = store.snapshot().notice;
      if (!current || current.owner !== 'poller' || current.text !== text) {
        store.setNotice('error', text, 'poller');
      }
      return;
    }

    if (!result || result.ok !== true) {
      if (result?.code === 'no-composer') return;
      const attempts = store.markFailure(item.id);
      if (attempts >= 3) {
        await discardAfterFailures(item.id, result?.reason);
        return;
      }
      store.setNotice(
        'error',
        localeText(
          `截图插入失败（第 ${attempts}/3 次）：${result?.reason || '未知原因'}`,
          `Screenshot insertion failed (attempt ${attempts} of 3): ${result?.reason || 'unknown reason'}`,
        ),
        'poller',
      );
      return;
    }

    store.markAwaitingAck(item.id);
    store.clearFailure(item.id);
    await finishAck(item.id);
    store.clearNoticeFrom('poller');
    if (result.verified === false) {
      store.setNotice(
        'info',
        localeText(
          '截图已提交给输入框，但暂时无法确认是否显示。',
          'The screenshot was submitted to the composer, but its display could not be verified.',
        ),
        'poller',
      );
    }
  }

  async function tick() {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      const time = now();
      if (time - store.poller.lastStateAt >= stateIntervalMs) {
        const refreshed = await refreshState();
        if (stopped) return;
        if (refreshed !== true && refreshed?.message) {
          if (store.poller.lastQueueError !== refreshed.message) {
            store.poller.lastQueueError = refreshed.message;
            store.setNotice('error', refreshed.message, 'poller');
          }
        } else if (refreshed === true) {
          if (store.poller.lastQueueError) store.clearNoticeFrom('poller');
          store.poller.lastQueueError = '';
        }
      }

      if (!composerAvailable()) return;

      const result = await request('queue', {});
      if (stopped) return;
      if (!result.ok) {
        await announceQueueError(result);
        return;
      }
      store.poller.lastQueueError = '';
      store.poller.lastPollError = '';
      if (!result.value) {
        store.clearNoticeFrom('poller');
        return;
      }
      await handleItem(result.value);
    } catch {
      if (!stopped) {
        const failureText = localeText(
          '截图提问轮询出错，请刷新页面后重试。',
          'Screenshot polling failed. Refresh the page and try again.',
        );
        if (store.poller.lastPollError !== failureText) {
          store.poller.lastPollError = failureText;
          store.setNotice('error', failureText, 'poller');
        }
      }
    } finally {
      inFlight = false;
    }
  }

  function start() {
    if (!stopped) return;
    stopped = false;
    store.poller.active = true;
    store.poller.startedAt = now();
    store.poller.lastStateAt = 0;
    timer = timers.setInterval(() => {
      void tick();
    }, intervalMs);
    void tick();
  }

  function stop() {
    stopped = true;
    store.poller.active = false;
    if (timer !== null) {
      timers.clearInterval(timer);
      timer = null;
    }
  }

  return {
    start,
    stop,
    tick,
    refreshState,
    isRunning: () => !stopped,
  };
}

// ---- src/client/insert.js ----
const DEFAULT_MEDIA_TYPE = 'image/png';
const DEFAULT_WAIT_MS = 300;

/** DSH 输入框卡片标记，仅用于判断“页面上是否已有输入框”。 */
const COMPOSER_SELECTOR = '[data-composer-card]';

function insertText(zh, en) {
  return typeof localeText === 'function' ? localeText(zh, en) : zh;
}

function resolveScope(scope) {
  return scope && typeof scope === 'object' ? scope : globalThis;
}

function failure(code, reason, extra) {
  return Object.assign({ ok: false, verified: false, code, reason }, extra || {});
}

function createBytes(base64, atobFn) {
  if (typeof base64 !== 'string' || base64.length === 0) {
    throw new Error(insertText('截图数据为空，无法插入。', 'The screenshot data is empty and cannot be inserted.'));
  }
  const decoder = atobFn || (typeof atob === 'function' ? atob : undefined);
  if (typeof decoder !== 'function') {
    throw new Error(insertText('当前环境不支持 base64 解码，无法插入截图。', 'This environment cannot decode base64, so the screenshot cannot be inserted.'));
  }
  const binary = decoder(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function toFile(base64, mediaType, id, scope) {
  const resolved = resolveScope(scope);
  const FileCtor = resolved.File || (typeof File === 'function' ? File : undefined);
  if (typeof FileCtor !== 'function') {
    throw new Error(insertText('当前环境不支持 File，无法插入截图。', 'This environment does not support File, so the screenshot cannot be inserted.'));
  }
  const bytes = createBytes(base64, resolved.atob);
  const type = typeof mediaType === 'string' && mediaType.trim() ? mediaType.trim() : DEFAULT_MEDIA_TYPE;
  return new FileCtor([bytes], `screenshot-${String(id)}.png`, { type });
}

function findComposer(documentRef) {
  const doc = documentRef || (typeof document !== 'undefined' ? document : undefined);
  if (!doc || typeof doc.querySelector !== 'function') return null;
  try {
    return doc.querySelector(COMPOSER_SELECTOR) || null;
  } catch {
    return null;
  }
}

function countImages(composer) {
  if (!composer || typeof composer.querySelectorAll !== 'function') return 0;
  try {
    const images = composer.querySelectorAll('img');
    return images && Number.isFinite(images.length) ? images.length : 0;
  } catch {
    return 0;
  }
}

function createDataTransfer(scope, file) {
  const DataTransferCtor = scope.DataTransfer;
  if (typeof DataTransferCtor !== 'function') {
    return {
      ok: false,
      reason: insertText('当前浏览器不支持 DataTransfer，无法自动插入截图。', 'This browser does not support DataTransfer, so the screenshot cannot be inserted automatically.'),
    };
  }
  let transfer;
  try {
    transfer = new DataTransferCtor();
    transfer.items.add(file);
  } catch {
    return {
      ok: false,
      reason: insertText('当前浏览器无法构造文件数据，请手动粘贴截图。', 'This browser could not build file data. Paste the screenshot manually instead.'),
    };
  }
  return { ok: true, transfer };
}

function createPasteEvent(scope, dataTransfer) {
  const ClipboardEventCtor = scope.ClipboardEvent;
  if (typeof ClipboardEventCtor !== 'function') {
    return {
      ok: false,
      reason: insertText('当前浏览器不支持 ClipboardEvent，无法把截图送进输入框。', 'This browser does not support ClipboardEvent, so the screenshot cannot reach the composer.'),
    };
  }
  let event;
  try {
    event = new ClipboardEventCtor('paste', { bubbles: true, cancelable: true, clipboardData: dataTransfer });
  } catch {
    return {
      ok: false,
      reason: insertText('当前浏览器无法构造粘贴事件，请手动粘贴截图。', 'This browser could not build a paste event. Paste the screenshot manually instead.'),
    };
  }
  if (!event.clipboardData) {
    try {
      Object.defineProperty(event, 'clipboardData', { value: dataTransfer, configurable: true });
    } catch {
      // 某些实现把 clipboardData 设为只读；随后由派发结果决定成败。
    }
  }
  if (!event.clipboardData) {
    return {
      ok: false,
      reason: insertText('当前浏览器没有给粘贴事件附带文件数据，请手动粘贴截图。', 'This browser did not attach file data to the paste event. Paste the screenshot manually instead.'),
    };
  }
  return { ok: true, event };
}

/**
 * 向 document.body 派发一次带文件的 paste 事件。
 *
 * DSH 的输入框附件入口（`createComposerFileIntake`）在 document 上监听 paste：
 * 只要事件不是从可编辑控件里发出的，就会把 clipboardData 里的文件交给最近聚焦、
 * 且当前可接收附件的输入框。因此这里不需要（也不应该）向输入框卡片派发 drop，
 * 那是 DSH 没有实现的路径。
 */
function insertViaPaste(documentRef, file, scope) {
  const doc = documentRef || (typeof document !== 'undefined' ? document : undefined);
  if (!doc || !doc.body) {
    return failure('no-document', insertText('当前页面无法接收截图，请手动粘贴截图。', 'This page cannot receive the screenshot. Paste it manually instead.'));
  }
  const resolved = resolveScope(scope);
  const transfer = createDataTransfer(resolved, file);
  if (!transfer.ok) return failure('unsupported-paste', transfer.reason);
  const paste = createPasteEvent(resolved, transfer.transfer);
  if (!paste.ok) return failure('unsupported-paste', paste.reason);

  const target = doc.body;
  if (typeof target.dispatchEvent !== 'function') {
    return failure('dispatch-failed', insertText('当前页面无法派发粘贴事件，请手动粘贴截图。', 'This page cannot dispatch a paste event. Paste the screenshot manually instead.'));
  }
  try {
    target.dispatchEvent(paste.event);
  } catch {
    return failure('dispatch-failed', insertText('把截图送进输入框时出错，请手动粘贴截图。', 'Sending the screenshot to the composer failed. Paste it manually instead.'));
  }
  return { ok: true, verified: false, strategy: 'paste', handled: paste.event.defaultPrevented === true };
}

function defaultSleep(ms) {
  return new Promise(resolve => {
    const timer = setTimeout(resolve, Math.max(0, ms));
    if (timer && typeof timer.unref === 'function') timer.unref();
  });
}

async function insertScreenshot(options) {
  const settings = options || {};
  const scope = resolveScope(settings.env);
  const documentRef = settings.document || scope.document;
  const composer = settings.composer || findComposer(documentRef);
  if (!composer) {
    return failure(
      'no-composer',
      insertText(
        '当前页面没有找到 DSH 输入框，截图会保留在待插入队列中。',
        'The DSH composer was not found on this page. The screenshot stays in the pending queue.',
      ),
    );
  }
  if (!settings.file) {
    return failure('no-file', insertText('没有可插入的截图文件。', 'There is no screenshot file to insert.'));
  }

  const waitMs = Number.isFinite(settings.waitMs) ? Math.max(0, settings.waitMs) : DEFAULT_WAIT_MS;
  const sleep = typeof settings.sleep === 'function' ? settings.sleep : defaultSleep;
  const before = countImages(composer);

  const attempt = insertViaPaste(documentRef, settings.file, scope);
  if (!attempt.ok) return attempt;
  if (attempt.handled !== true) {
    // 宿主根本没有接住这次粘贴：不能当成“可能已插入”，必须让调用方保留原图。
    return failure(
      'paste-not-handled',
      insertText(
        'DSH 输入框没有接收这次粘贴（可能是 DSH 版本变化），截图保留在待插入队列中。',
        'The DSH composer did not accept the paste (the DSH version may have changed). The screenshot stays in the pending queue.',
      ),
    );
  }

  let verified = false;
  try {
    await sleep(waitMs);
    verified = countImages(composer) > before;
  } catch {
    verified = false;
  }

  return {
    ok: true,
    verified,
    strategy: attempt.strategy,
    handled: attempt.handled,
    reason: verified
      ? undefined
      : insertText(
          '未能确认截图是否已进入输入框，本次不重复插入。',
          'Could not confirm the screenshot reached the composer; it will not be inserted twice.',
        ),
  };
}

// ---- src/client/button.js ----
function CameraGlyph() {
  return createElement(
    'svg',
    {
      width: 24,
      height: 24,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.8,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
      focusable: 'false',
    },
    createElement('path', {
      key: 'body',
      d: 'M4 8.5h3.1L8.7 6h6.6l1.6 2.5H20v10H4z',
    }),
    createElement('circle', { key: 'lens', cx: 12, cy: 13.2, r: 3.2 }),
  );
}

/** 输入框卡片是否存在：轮询类提示只在输入框旁边显示，避免在没有输入框的页面上弹出无主气泡。 */
function composerMounted() {
  try {
    const scope = typeof globalThis === 'object' && globalThis ? globalThis : window;
    return Boolean(scope.document) && scope.document.querySelector('[data-composer-card]') !== null;
  } catch {
    return false;
  }
}

function timeoutHost() {
  const scope = typeof globalThis === 'object' && globalThis ? globalThis : window;
  return { set: (fn, ms) => scope.setTimeout(fn, ms), clear: handle => scope.clearTimeout(handle) };
}

/** 提示自动消失：错误 9 秒、信息 4 秒，避免过期气泡长期盖住界面。 */
function useNoticeAutoClear(store, notice) {
  const seq = notice?.seq ?? 0;
  const kind = notice?.kind ?? '';
  React.useEffect(() => {
    if (!seq) return undefined;
    const host = timeoutHost();
    const delay = kind === 'error' ? 9000 : 4000;
    const timer = host.set(() => {
      const current = store.snapshot().notice;
      if (current && current.seq === seq) store.clearNotice();
    }, delay);
    return () => host.clear(timer);
  }, [seq, kind, store]);
}

function ScreenshotAskButton(props) {
  useLocaleSnapshot();
  const store = props.store;
  const call = props.call;
  const state = useStoreSnapshot(store);
  const [busy, setBusy] = React.useState(false);

  const hotkey = typeof state.hotkey === 'string' && state.hotkey.trim() ? state.hotkey.trim() : CLIENT_DEFAULT_HOTKEY;
  const title = localeText(`截图提问 (${hotkey})`, `Screenshot question (${hotkey})`);
  const pending = Number.isFinite(state.pendingCount) ? Math.max(0, state.pendingCount) : 0;
  const badgeText = pending > 99 ? '99+' : String(pending);
  const busyNow = busy || state.busyAction === 'capture';
  const notice = state.notice;
  const owner = notice?.owner;
  const showNotice = Boolean(notice) && (owner === 'composer' || (owner === 'poller' && composerMounted()));
  useNoticeAutoClear(store, showNotice ? notice : null);

  async function onPress() {
    if (busyNow) return;
    setBusy(true);
    store.clearNotice();
    const result = await call('capture', {});
    setBusy(false);
    // 成功时不再弹提示：框选遮罩自己就是反馈，多一条气泡只会挡住输入框。
    if (!result || !result.ok) {
      store.setNotice(
        'error',
        (result && result.message) || localeText('截图请求失败，请在设置页检查助手状态。', 'The screenshot request failed. Check the helper status in Settings.'),
        'composer',
      );
    }
  }

  const activeNotice = showNotice ? notice : null;
  return createElement(
    'span',
    { className: 'sa-input-wrap' },
    styles.insert(),
    createElement(
      'button',
      {
        className: 'sa-input-button',
        type: 'button',
        title,
        'aria-label': title,
        'aria-busy': busyNow,
        disabled: busyNow,
        onClick: onPress,
      },
      createElement(CameraGlyph),
      pending > 0
        ? createElement(
            'span',
            {
              className: 'sa-badge',
              'aria-live': 'polite',
              'aria-atomic': 'true',
              title: localeText(`${pending} 张截图待插入`, `${pending} screenshot(s) waiting to be inserted`),
            },
            createElement('span', { 'aria-hidden': 'true' }, badgeText),
            createElement(
              'span',
              { className: 'sa-sr-only' },
              localeText(`${pending} 张截图待插入`, `${pending} screenshot(s) waiting to be inserted`),
            ),
          )
        : null,
    ),
    activeNotice
      ? createElement(
          'span',
          {
            className: `sa-tooltip${activeNotice.kind === 'error' ? ' sa-tooltip-error' : ''}`,
            role: activeNotice.kind === 'error' ? 'alert' : 'status',
            'aria-live': activeNotice.kind === 'error' ? 'assertive' : 'polite',
          },
          activeNotice.text,
        )
      : null,
  );
}

// ---- src/client/settings.js ----
function helperStateLabel(value) {
  switch (value) {
    case 'ready':
      return localeText('就绪', 'Ready');
    case 'starting':
    case 'compiling':
    case 'building':
      return localeText('编译中', 'Compiling');
    case 'capturing':
    case 'selecting':
      return localeText('框选中', 'Selecting');
    case 'failed':
    case 'error':
      return localeText('需要修复', 'Needs repair');
    default:
      return localeText('未启动', 'Not started');
  }
}

function compileStateLabel(value) {
  switch (value) {
    case 'building':
      return localeText('编译中', 'Compiling');
    case 'ready':
      return localeText('就绪', 'Ready');
    case 'error':
      return localeText('编译失败', 'Build failed');
    default:
      return localeText('空闲', 'Idle');
  }
}

function StatusRow(props) {
  return createElement(
    'div',
    { className: 'sa-status-row' },
    createElement('span', { className: 'sa-status-label' }, props.label),
    createElement(
      'span',
      { className: 'sa-status-value' },
      createElement('span', { className: `sa-status-state${props.tone ? ` sa-status-${props.tone}` : ''}` }, props.value),
      props.detail ? createElement('span', { className: 'sa-status-detail' }, props.detail) : null,
    ),
  );
}

function ScreenshotAskSettings(props) {
  useLocaleSnapshot();
  const store = props.store;
  const call = props.call;
  const state = useStoreSnapshot(store);
  const [hotkeyDraft, setHotkeyDraft] = React.useState(state.hotkey || CLIENT_DEFAULT_HOTKEY);
  const [edited, setEdited] = React.useState(false);
  const [busy, setBusy] = React.useState('');
  const [formError, setFormError] = React.useState('');
  const [message, setMessage] = React.useState('');

  React.useEffect(() => {
    if (!edited) setHotkeyDraft(state.hotkey || CLIENT_DEFAULT_HOTKEY);
  }, [state.hotkey, edited]);

  const preamble = typeof state.notice?.text === 'string' && state.notice.text ? state.notice : null;
  const helperMessage = state.helper?.message || '';
  const compileMessage = state.compile?.message || '';
  const helperTone = ['failed', 'error'].includes(state.helper?.state) ? 'error' : state.helper?.state === 'ready' ? 'ok' : undefined;
  const compileTone = state.compile?.state === 'error' ? 'error' : state.compile?.state === 'ready' ? 'ok' : undefined;
  const pending = Number.isFinite(state.pendingCount) ? state.pendingCount : 0;
  const isBusy = Boolean(busy);

  async function reloadState(quiet) {
    const result = await call('state', {});
    if (result.ok) {
      store.applyHostState(result.value);
      return result;
    }
    if (!quiet) setFormError(result.message);
    return result;
  }

  async function startCapture() {
    if (isBusy) return;
    setBusy('capture');
    setMessage('');
    setFormError('');
    const result = await call('capture', {});
    setBusy('');
    if (result.ok) {
      setMessage(localeText('已开始框选，请拖动选择区域。', 'Selection started. Drag to choose an area.'));
    } else {
      setFormError(result.message);
    }
  }

  async function restartHelper() {
    if (isBusy) return;
    setBusy('restart');
    setMessage('');
    setFormError('');
    const result = await call('restart', {});
    setBusy('');
    if (result.ok) {
      store.applyHostState(result.value);
      setMessage(localeText('已请求重启截图助手，状态会自动刷新。', 'The screenshot helper restart was requested. The status will refresh automatically.'));
    } else {
      setFormError(result.message);
    }
  }

  async function refreshNow() {
    if (isBusy) return;
    setBusy('refresh');
    setMessage('');
    setFormError('');
    const result = await reloadState(true);
    setBusy('');
    if (result.ok) {
      setMessage(localeText('已刷新状态。', 'Status refreshed.'));
    } else {
      setFormError(result.message);
    }
  }

  async function clearPending() {
    if (isBusy) return;
    setBusy('clear');
    setMessage('');
    setFormError('');
    let removed = 0;
    let failure = null;
    for (let index = 0; index < 100; index += 1) {
      const queue = await call('queue', {});
      if (!queue.ok) {
        failure = queue.message;
        break;
      }
      if (!queue.value || typeof queue.value.id !== 'string') break;
      const dismissed = await call('dismiss', { id: queue.value.id });
      if (!dismissed.ok) {
        failure = dismissed.message;
        break;
      }
      removed += 1;
    }
    await reloadState(true);
    setBusy('');
    if (failure) {
      setFormError(failure);
      return;
    }
    setMessage(localeText(`已清空 ${removed} 张待插入截图。`, `Cleared ${removed} queued screenshot(s).`));
  }

  async function saveHotkey(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (isBusy) return;
    setBusy('hotkey');
    setMessage('');
    setFormError('');
    const result = await call('setHotkey', { hotkey: hotkeyDraft.trim() });
    setBusy('');
    if (result.ok) {
      store.applyHostState(result.value);
      setEdited(false);
      setMessage(localeText('快捷键已保存。', 'The hotkey was saved.'));
    } else {
      setFormError(result.message);
    }
  }

  return createElement(
    'section',
    { className: 'sa-settings', 'aria-labelledby': 'sa-settings-title' },
    styles.insert(),
    createElement(
      'header',
      { className: 'sa-settings-header' },
      createElement(
        'div',
        null,
        createElement('h2', { id: 'sa-settings-title' }, localeText('截图提问', 'Screenshot ask')),
        createElement(
          'p',
          { className: 'sa-settings-leader' },
          localeText(
            '按全局热键或相机按钮框选屏幕区域，截图会自动进入当前会话输入框。',
            'Press the global hotkey or the camera button, select a screen area, and the screenshot enters the current composer automatically.',
          ),
        ),
      ),
      typeof props.close === 'function'
        ? createElement(
            'button',
            { type: 'button', className: 'sa-button sa-button-quiet', onClick: () => props.close() },
            localeText('返回', 'Back'),
          )
        : null,
    ),

    preamble
      ? createElement(
          'p',
          {
            className: `sa-settings-banner${preamble.kind === 'error' ? ' sa-settings-banner-error' : ''}`,
            role: preamble.kind === 'error' ? 'alert' : 'status',
          },
          preamble.text,
        )
      : null,

    createElement(
      'div',
      { className: 'sa-settings-card' },
      createElement('h3', null, localeText('状态', 'Status')),
      createElement(StatusRow, {
        label: localeText('助手状态', 'Helper'),
        value: helperStateLabel(state.helper?.state),
        detail: helperMessage || undefined,
        tone: helperTone,
      }),
      createElement(StatusRow, {
        label: localeText('编译状态', 'Build'),
        value: compileStateLabel(state.compile?.state),
        detail: compileMessage || undefined,
        tone: compileTone,
      }),
      createElement(StatusRow, {
        label: localeText('当前热键', 'Current hotkey'),
        value: state.hotkey || CLIENT_DEFAULT_HOTKEY,
      }),
      createElement(StatusRow, {
        label: localeText('待插入截图', 'Pending screenshots'),
        value: localeText(`${pending} 张`, String(pending)),
      }),
      createElement(StatusRow, {
        label: localeText('数据目录', 'Data folder'),
        value: state.dataDir || localeText('未提供', 'Not reported'),
      }),
      createElement(StatusRow, {
        label: localeText('版本', 'Version'),
        value: state.version || localeText('未知', 'Unknown'),
        detail: state.platform ? localeText(`平台：${state.platform}`, `Platform: ${state.platform}`) : undefined,
      }),
    ),

    createElement(
      'div',
      { className: 'sa-settings-card' },
      createElement('h3', null, localeText('快捷键', 'Hotkey')),
      createElement(
        'p',
        { className: 'sa-settings-note' },
        localeText(
          '格式示例：Alt+Shift+S、Ctrl+Shift+S、F9。字母键和数字键必须带修饰键。',
          'Examples: Alt+Shift+S, Ctrl+Shift+S, F9. Letter and number keys need at least one modifier key.',
        ),
      ),
      createElement(
        'form',
        { className: 'sa-hotkey-form', onSubmit: saveHotkey },
        createElement(
          'label',
          { className: 'sa-hotkey-label', htmlFor: 'sa-hotkey-input' },
          localeText('全局热键', 'Global hotkey'),
        ),
        createElement('input', {
          id: 'sa-hotkey-input',
          className: 'sa-hotkey-input',
          type: 'text',
          value: hotkeyDraft,
          autoComplete: 'off',
          spellCheck: 'false',
          onChange: event => {
            setEdited(true);
            setHotkeyDraft(event.target.value);
          },
        }),
        createElement(
          'button',
          { type: 'submit', className: 'sa-button sa-button-primary', disabled: isBusy },
          busy === 'hotkey' ? localeText('保存中…', 'Saving…') : localeText('保存热键', 'Save hotkey'),
        ),
      ),
      formError
        ? createElement('p', { className: 'sa-form-error', role: 'alert' }, formError)
        : null,
      message ? createElement('p', { className: 'sa-form-message', role: 'status' }, message) : null,
    ),

    createElement(
      'div',
      { className: 'sa-settings-card' },
      createElement('h3', null, localeText('操作', 'Actions')),
      createElement(
        'div',
        { className: 'sa-actions' },
        createElement(
          'button',
          { type: 'button', className: 'sa-button sa-button-primary', disabled: isBusy, onClick: startCapture },
          busy === 'capture' ? localeText('截图中…', 'Starting…') : localeText('立即截图', 'Capture now'),
        ),
        createElement(
          'button',
          { type: 'button', className: 'sa-button', disabled: isBusy, onClick: restartHelper },
          busy === 'restart' ? localeText('重启中…', 'Restarting…') : localeText('重启助手', 'Restart helper'),
        ),
        createElement(
          'button',
          { type: 'button', className: 'sa-button', disabled: isBusy || pending === 0, onClick: clearPending },
          busy === 'clear'
            ? localeText('清理中…', 'Clearing…')
            : localeText(`清空待插入（${pending}）`, `Clear pending (${pending})`),
        ),
        createElement(
          'button',
          { type: 'button', className: 'sa-button sa-button-quiet', disabled: isBusy, onClick: refreshNow },
          localeText('刷新状态', 'Refresh status'),
        ),
      ),
      createElement(
        'p',
        { className: 'sa-settings-hint' },
        localeText(
          '插入失败时截图会保留在队列中，下次轮询会重试；连续失败 3 次后自动丢弃并在按钮下方提示。',
          'If insertion fails, the screenshot stays in the queue for the next poll; after 3 failed attempts it is discarded with a notice under the camera button.',
        ),
      ),
    ),

    createElement(
      'div',
      { className: 'sa-settings-card' },
      createElement('h3', null, localeText('隐私与限制', 'Privacy and limitations')),
      createElement(
        'ul',
        { className: 'sa-privacy-list' },
        createElement('li', null, localeText('仅支持 Windows；macOS 与 Linux 不提供原生截屏。', 'Windows only. macOS and Linux do not have native screen capture.')),
        createElement(
          'li',
          null,
          localeText(
            '助手是插件自带的本机可执行文件，首次使用需要在本机编译（.NET Framework 4.x 自带编译器）；编译失败时页面会给出指引。',
            'The helper is a local executable bundled with this plugin. It must be compiled on this machine on first use (.NET Framework 4.x); the page reports build failures with guidance.',
          ),
        ),
        createElement(
          'li',
          null,
          localeText(
            '热键是系统级全局热键，可能与其他软件冲突；冲突时助手状态显示“需要修复”。',
            'The hotkey is system-wide and may conflict with other software; on a conflict the helper status shows “Needs repair”.',
          ),
        ),
        createElement(
          'li',
          null,
          localeText(
            '截图插入依赖 DSH 页面内部合成器 DOM 与官方附件拖放通道，属于不稳定接口，DSH 升级后需要重新复核。',
            'Insertion depends on the DSH composer DOM and the official attachment drag-and-drop path. Those are unstable interfaces and must be rechecked after DSH upgrades.',
          ),
        ),
        createElement(
          'li',
          null,
          localeText(
            '截图只写入本机临时目录，插入队列处理完成后删除；在会话里发送后会成为本机会话附件。',
            'Screenshots are written only to a local temporary folder and removed once the insertion queue handles them; after sending they become local session attachments.',
          ),
        ),
      ),
    ),
  );
}

// ---- src/client-entry.js ----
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

const inject = ['connection', 'slots', 'locale'];

function apply(ctx, options) {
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

    return { inject, apply };
  },
  });
}

try {
  __screenshotAskLoad();
} catch (error) {
  // 停用后再启用时，DSH 可能重放同一个 bundle 脚本。若旧 factory 仍被保留，
  // register() 会抛 "duplicate factory registration"；此时旧 factory 依然可用，
  // 重放本身是幂等的。放任它抛错会让整段脚本中断、槽位一个都注册不上，
  // 界面上就是「图标消失」——所以只吞掉这一种错误。
  const message = error && error.message ? String(error.message) : '';
  if (message.indexOf('duplicate factory registration') === -1) throw error;
}
