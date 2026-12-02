import fs from 'fs'
import path from 'path'

const pages = process.argv[2] || 'pages'
const preloads = []

for (const app of ['3d', 'pl3']) {
  const dir = path.join(pages, app)
  const idx = path.join(dir, 'index.html')
  let html = fs.readFileSync(idx, 'utf8')
  html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, tag => {
    const m = tag.match(/href="([^"]+\.css)"/)
    if (!m) return tag
    const css = fs.readFileSync(path.join(dir, m[1]), 'utf8')
    return `<style>${css}</style>`
  })
  const js = html.match(/<script[^>]*src="([^"]+\.js)"/)
  if (js) preloads.push(`./${app}/${js[1].replace(/^\.\//, '')}`)
  fs.writeFileSync(idx, html)
}

const home = path.join(pages, 'index.html')
let h = fs.readFileSync(home, 'utf8')
h = h.replace('</head>', preloads.map(u => `<link rel="modulepreload" crossorigin href="${u}">`).join('\n') + '\n</head>')
fs.writeFileSync(home, h)
console.log('inlined css + modulepreload:', preloads.join(', '))