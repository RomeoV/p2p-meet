// Builds icons.svg, a sprite of Lucide icons (ISC) used as <svg class="icon"><use href="icons.svg#mic"/></svg>.
// Stroke styling lives in style.css (.icon), so the sprite holds only geometry.
import {readFileSync, writeFileSync} from 'node:fs'

const names = ['mic', 'mic-off', 'video', 'video-off', 'link', 'copy', 'ellipsis', 'phone-off', 'pencil',
  'eye', 'eye-off', 'info', 'send-horizontal', 'x', 'code', 'message-square', 'message-square-off']
const dir = new URL('../node_modules/lucide-static/', import.meta.url)
const {version} = JSON.parse(readFileSync(new URL('package.json', dir), 'utf8'))
const symbol = name => {
  const svg = readFileSync(new URL(`icons/${name}.svg`, dir), 'utf8')
  const body = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>')).trim().replace(/\s*\n\s*/g, '')
  return `<symbol id="${name}" viewBox="0 0 24 24">${body}</symbol>`
}
writeFileSync('icons.svg', `<!-- Lucide v${version}, ISC license, https://lucide.dev -->
<svg xmlns="http://www.w3.org/2000/svg">
${names.map(symbol).join('\n')}
</svg>
`)
