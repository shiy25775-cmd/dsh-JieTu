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
