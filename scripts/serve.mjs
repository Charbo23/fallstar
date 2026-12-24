// 静态服务器，只发 dist/。node scripts/serve.mjs [--lan]：加 --lan 后同一 Wi-Fi 的手机可以打开。
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const folder = (dir) => fileURLToPath(new URL(`../${dir}/`, import.meta.url)) // DIST=目录 换成别的产物，dist/ 留着等发布的那一版时用
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }

export function serve(port = 0, host = '127.0.0.1', dir = process.env.DIST ?? 'dist') {
  const root = folder(dir)
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/fallstar(?=\/)/, '') // 和线上一样，/fallstar/ 也能打开
    const file = join(root, path === '/' ? 'index.html' : path)
    if (!file.startsWith(root)) { res.writeHead(403).end(); return }
    try {
      const body = gzipSync(await readFile(file))
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-encoding': 'gzip', 'cache-control': 'no-cache' }).end(body)
    } catch { res.writeHead(404).end() }
  })
  return new Promise((ok) => server.listen(port, host, () => ok({ port: server.address().port, close: () => server.close() })))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lan = process.argv.includes('--lan')
  const { port } = await serve(4180, lan ? '0.0.0.0' : '127.0.0.1')
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address)
  for (const h of lan ? ips : ['127.0.0.1']) console.log(`http://${h}:${port}/`)
}
