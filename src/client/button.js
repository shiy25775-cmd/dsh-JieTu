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
