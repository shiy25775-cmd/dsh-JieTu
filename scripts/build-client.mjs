import { readFile, writeFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const packageRoot = fileURLToPath(new URL('../', import.meta.url))
const clientPath = path.join(packageRoot, 'client.js')
const sources = [
  'src/client/store.js',
  'src/client/insert.js',
  'src/client/button.js',
  'src/client/settings.js',
  'src/client-entry.js',
]

async function readClientSource(relativePath) {
  const source = await readFile(path.join(packageRoot, relativePath), 'utf8')
  if (/^\s*import\s/m.test(source)) {
    throw new Error(`Unexpected import in ${relativePath}. The client bundle is assembled from plain sources only.`)
  }
  const stripped = source.replace(/^export\s+/gm, '')
  if (/^\s*export\s/m.test(stripped)) {
    throw new Error(`Unexpected export left in ${relativePath}. Update the local bundler before building.`)
  }
  return stripped.trim()
}

const css = await readFile(path.join(packageRoot, 'src/client/styles.css'), 'utf8')
const parts = []
for (const source of sources) {
  parts.push(`// ---- ${source} ----\n${await readClientSource(source)}`)
}

const client = `function __screenshotAskLoad() {
  window.__ModuleLoader__.load({
  id: '@local/dsh-jetu',
  factory(require) {
    const React = require('react');
    const createElement = React.createElement;
    const css = ${JSON.stringify(css)};
    // 只创建一个 style 元素：每次渲染都新建会把 7 KB CSS 重新插入一棵刚挂载的子树，
    // 而切换工作区正好会重挂载输入框，重复插入带来的样式重算会被感知成卡顿。
    const styleElement = createElement('style', { 'data-dsh-jetu': 'true' }, css);
    const styles = {
      insert() {
        return styleElement;
      },
    };

${parts.join('\n\n')}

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
`

await writeFile(clientPath, client, 'utf8')
const { size } = await stat(clientPath)
console.log(`Built ${path.relative(packageRoot, clientPath)} (${size} bytes) from ${sources.join(', ')} and src/client/styles.css.`)
