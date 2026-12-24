// 加载过程连拍：node scripts/loading.mjs <输出目录>
import { mkdirSync } from 'node:fs'
import { launch } from './browser.mjs'
import { serve } from './serve.mjs'
const out = process.argv[2] ?? 'shots'; mkdirSync(out, { recursive: true })
setTimeout(() => process.exit(1), 40_000).unref()
const { port } = await serve(), browser = await launch()
await Promise.all([['phone', 390, 844], ['desk', 1200, 675]].map(async ([name, width, height]) => {
  const page = await (await browser.newContext({ viewport: { width, height }, })).newPage()
  page.on('pageerror', (e) => console.log(name, '页面报错', e.message))
  await page.goto(`http://127.0.0.1:${port}/`)
  // 截图本身要时间，标上拍下的时刻
  for (let i = 0; i < 9; i++) { const t = await page.evaluate(() => Math.round(performance.now())); await page.screenshot({ path: `${out}/${name}-${String(t).padStart(5, '0')}.png` }) }
  await page.waitForTimeout(1500)
  console.log(name, await page.evaluate(() => performance.getEntriesByType('mark').map((e) => `${e.name.slice(9)} ${Math.round(e.startTime)}`).join('，')))
  await page.context().close()
}))
process.exit(0)
