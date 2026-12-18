import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {build} from 'vite'

// Keep the desktop shortcut and the distributable playable directly from disk.
const {output} = await build({build: {write: false}})
const script = output.find(item => item.type === 'chunk' && item.isEntry)
const css = output.find(item => item.fileName.endsWith('.css'))
const html = output.find(item => item.fileName === 'index.html')
if (!script || !css || !html || output.length !== 3) {
  throw new Error('Expected a single HTML page, stylesheet, and JavaScript entry.')
}
const page = html.source
  .replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>/, () =>
    '<script type="module">' + script.code.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/, () => '<style>' + css.source + '</style>')
if (page.includes(script.fileName) || page.includes(css.fileName)) {
  throw new Error('The offline build still references an external asset.')
}

const packages = ['react', 'react-dom', 'scheduler', 'three', '@fontsource/barlow', '@fontsource/barlow-condensed']
const licenses = await Promise.all(packages.map(name => readFile('node_modules/' + name + '/LICENSE', 'utf8')))
const standalone = page + '\n<!--\n' + licenses.join('\n') + '\n-->\n'
await mkdir('dist', {recursive: true})
await Promise.all(['index.html', 'dist/index.html'].map(path => writeFile(path, standalone)))

