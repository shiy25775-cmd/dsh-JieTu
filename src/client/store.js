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
