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

export function toFile(base64, mediaType, id, scope) {
  const resolved = resolveScope(scope);
  const FileCtor = resolved.File || (typeof File === 'function' ? File : undefined);
  if (typeof FileCtor !== 'function') {
    throw new Error(insertText('当前环境不支持 File，无法插入截图。', 'This environment does not support File, so the screenshot cannot be inserted.'));
  }
  const bytes = createBytes(base64, resolved.atob);
  const type = typeof mediaType === 'string' && mediaType.trim() ? mediaType.trim() : DEFAULT_MEDIA_TYPE;
  return new FileCtor([bytes], `screenshot-${String(id)}.png`, { type });
}

export function findComposer(documentRef) {
  const doc = documentRef || (typeof document !== 'undefined' ? document : undefined);
  if (!doc || typeof doc.querySelector !== 'function') return null;
  try {
    return doc.querySelector(COMPOSER_SELECTOR) || null;
  } catch {
    return null;
  }
}

export function countImages(composer) {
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
export function insertViaPaste(documentRef, file, scope) {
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

export async function insertScreenshot(options) {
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
