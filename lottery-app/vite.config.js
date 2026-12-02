import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// 自定义插件：提供保存开奖数据的API
function saveDrawsPlugin() {
  return {
    name: 'save-draws',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method === 'POST' && req.url === '/api/save-draws') {
          let body = ''
          req.on('data', chunk => { body += chunk })
          req.on('end', () => {
            try {
              const { draws } = JSON.parse(body)
              if (!draws || draws.length === 0) {
                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ success: true, message: '无新数据' }))
                return
              }
              // 读取当前lotteryData.js
              const filePath = path.join(process.cwd(), 'src', 'data', 'lotteryData.js')
              let content = fs.readFileSync(filePath, 'utf-8')
              // 找到数组结束位置：export const lotteryData = [...]; 的 "];"
              const arrayMatch = content.match(/(export const lotteryData = \[[\s\S]*?\n)(\];)/)
              if (!arrayMatch) {
                res.writeHead(500, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ success: false, message: '文件格式错误' }))
                return
              }
              const arrayContent = arrayMatch[1]
              const arrayEnd = arrayMatch[2]
              const arrayEndPos = arrayMatch.index + arrayContent.length
              // 提取已有期号，去重
              const existingIssues = new Set()
              arrayContent.split('\n').forEach(line => {
                const m = line.match(/issue:\s*'(\d+)'/)
                if (m) existingIssues.add(m[1])
              })
              // 过滤新数据
              const newDraws = draws.filter(d => !existingIssues.has(d.issue))
              if (newDraws.length === 0) {
                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ success: true, message: '数据已是最新' }))
                return
              }
              // 生成新条目文本
              const newEntries = newDraws.map(d => `  { issue: '${d.issue}', d1: ${d.d1}, d2: ${d.d2}, d3: ${d.d3} },`).join('\n')
              // 在数组结束前插入新数据
              const before = content.substring(0, arrayEndPos)
              const after = content.substring(arrayEndPos)
              const updated = before.trimEnd() + '\n' + newEntries + '\n' + after
              fs.writeFileSync(filePath, updated, 'utf-8')
              res.writeHead(200, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ success: true, saved: newDraws.length, issues: newDraws.map(d => d.issue) }))
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ success: false, message: err.message }))
            }
          })
        } else if (req.method === 'POST' && req.url === '/api/save-decomp') {
          let body = ''
          req.on('data', chunk => { body += chunk })
          req.on('end', () => {
            try {
              const { decompTexts, bozhongTexts, lajiTexts, duanZuTexts } = JSON.parse(body)
              const dataDir = path.join(process.cwd(), 'src', 'data')
              if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true })
              // 保存智取分解数据
              if (decompTexts !== undefined) {
                const decompPath = path.join(dataDir, 'decompTexts.json')
                fs.writeFileSync(decompPath, JSON.stringify(decompTexts, null, 2), 'utf-8')
              }
              // 保存博众分解数据
              if (bozhongTexts !== undefined) {
                const bozhongPath = path.join(dataDir, 'bozhongTexts.json')
                fs.writeFileSync(bozhongPath, JSON.stringify(bozhongTexts, null, 2), 'utf-8')
              }
              // 保存垃圾复式数据
              if (lajiTexts !== undefined) {
                const lajiPath = path.join(dataDir, 'lajiTexts.json')
                fs.writeFileSync(lajiPath, JSON.stringify(lajiTexts, null, 2), 'utf-8')
              }
              // 保存断组数据
              if (duanZuTexts !== undefined) {
                const duanZuPath = path.join(dataDir, 'duanZuTexts.json')
                fs.writeFileSync(duanZuPath, JSON.stringify(duanZuTexts, null, 2), 'utf-8')
              }
              res.writeHead(200, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ success: true, message: '分解数据已保存' }))
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ success: false, message: err.message }))
            }
          })
        } else if (req.method === 'GET' && req.url === '/api/load-decomp') {
          try {
            const dataDir = path.join(process.cwd(), 'src', 'data')
            const decompPath = path.join(dataDir, 'decompTexts.json')
            const bozhongPath = path.join(dataDir, 'bozhongTexts.json')
            const lajiPath = path.join(dataDir, 'lajiTexts.json')
            const duanZuPath = path.join(dataDir, 'duanZuTexts.json')
            const decompTexts = fs.existsSync(decompPath) ? JSON.parse(fs.readFileSync(decompPath, 'utf-8')) : {}
            const bozhongTexts = fs.existsSync(bozhongPath) ? JSON.parse(fs.readFileSync(bozhongPath, 'utf-8')) : {}
            const lajiTexts = fs.existsSync(lajiPath) ? JSON.parse(fs.readFileSync(lajiPath, 'utf-8')) : {}
            const duanZuTexts = fs.existsSync(duanZuPath) ? JSON.parse(fs.readFileSync(duanZuPath, 'utf-8')) : {}
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: true, decompTexts, bozhongTexts, lajiTexts, duanZuTexts }))
          } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: false, message: err.message }))
          }
        } else {
          next()
        }
      })
    }
  }
}

export default defineConfig({
  plugins: [react(), saveDrawsPlugin()],
  base: './',
  // 数据带合并视图跨应用引入排列三 App，react 必须单实例否则 hooks 崩溃
  resolve: {
    alias: {
      'react/jsx-dev-runtime': path.resolve(__dirname, 'node_modules/react/jsx-dev-runtime'),
      'react/jsx-runtime': path.resolve(__dirname, 'node_modules/react/jsx-runtime'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
      react: path.resolve(__dirname, 'node_modules/react')
    }
  },
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [path.resolve(__dirname, '..')] },
    proxy: {
      '/api/lottery': {
        target: 'https://data.17500.cn',
        changeOrigin: true,
        rewrite: (path) => {
          const url = new URL(path, 'http://localhost');
          const count = url.searchParams.get('issueCount') || '30';
          const name = url.searchParams.get('name') || '3d';
          // 乐彩网数据文件：3d_desc.txt(福彩3D倒序), pl32_desc.txt(排列三倒序)
          if (name === 'pl3') return `/pl32_desc.txt`;
          return `/3d_desc.txt`;
        },
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/plain, */*',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache'
        }
      }
    }
  },
  build: {
    outDir: 'dist'
  }
})
