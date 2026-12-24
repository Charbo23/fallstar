// 拍说明文档用的图：全部是 dist/ 这一版的实际画面，摆好局面再截。
// 用法：node docs/build/shots.mjs [名称片段…]，存成 docs/images/<名称>.jpg
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { launch } from '../../scripts/browser.mjs'
import { serve } from '../../scripts/serve.mjs'

const out = new URL('../images/', import.meta.url).pathname, only = process.argv.slice(2)
mkdirSync(out, { recursive: true })
setTimeout(() => { console.error('超过 4 分钟，停止'); process.exit(1) }, 240_000).unref()
const { port } = await serve(), browser = await launch()
const KNOWN = Object.fromEntries(['zoneL', 'zoneR', 'left', 'right', 'star', 'launch', 'home', 'double', 'news-chain', 'news-gate', 'news-shift', 'news-twin', 'news-meteor'].map((k) => [k, 3]))
/** 页面里用：开一局，球已经发出去，跳到第 night 夜。 */
const tools = () => { window.deal = (night, score, lit) => { const { game: g, ui, view } = window.fallstar; g.restart(); g.take(); g.seated = 9; g.press('plunge'); g.release('plunge'); g.world.advance(0.01); g.night = night; g.setPace(); g.score = score; g.lit = [...lit].map((c) => c === '1'); g.aim = -1; g.twinIn = 0; g.meteorIn = 99; ui.reset(g); view.update(g, 0.001); document.documentElement.dataset.theme = view.shownTheme; return g } }
const put = 'Object.assign(g.world.ball, '
// 名称: [学过的提示, 摆局面, 等到什么时候, 要不要重新打开]。时候写成游戏里的条件（t 是摆好后过了几秒），到了就定住再截，电脑快慢都拍到同一刻；写数字是等几毫秒
const PHONE = {
  guide: [{}, '', 900],
  launch: [{ zoneL: 1, zoneR: 1 }, 'const g = window.fallstar.game; g.press("plunge")', 'g.charge >= .7'],
  star: [KNOWN, `const g = deal(1, 3200, '10010000'); g.next = 4; ${put}{ x: 6.6, y: 9.2, vx: 14, vy: 12 })`, 'g.count > 2 && (window.at ??= t) < t - .1'],
  home: [KNOWN, `const g = deal(1, 9800, '11111111'); ${put}{ x: 4.6, y: 9.3, vx: 0, vy: -8 })`, 'g.homeTime > 1.1'],
  twin: [KNOWN, `const g = deal(2, 14600, '01100100'); ${put}{ x: 6.9, y: 6.2, vx: 2, vy: 11 }); g.twinIn = .05`, 'g.world.balls.length > 1 && t > .6'],
  slide: [KNOWN, `const g = deal(3, 31800, '10110000'); ${put}{ x: 6, y: 5, vx: -5, vy: 17 })`, 't > 1.35'],
  meteor: [KNOWN, `const g = deal(4, 58400, '10110010'); g.meteorIn = 0; ${put}{ x: 6.5, y: 4.6, vx: -8, vy: 14 })`, 't > 1.5'],
  last: [{ ...KNOWN, last: 0 }, `const g = deal(1, 8700, '11110111'); setInterval(() => ${put}{ x: 4.6, y: 12.2, vx: 0, vy: 0 }), 4)`, 't > 2.2'],
  gates: [KNOWN, `const g = deal(1, 4300, '10000010'); g.gates = [true, false, true]; ${put}{ x: 4.4, y: 18.7, vx: .4, vy: 0 })`, 't > .1'],
  double: [{ ...KNOWN, double: 0 }, `const g = deal(1, 12600, '10010010'); g.gates = [false, true, true]; ${put}{ x: 3.3, y: 17.8, vx: 0, vy: -5 })`, 'g.doubleLeft > 0 && g.doubleLeft < 19.3'],
  aim: [KNOWN, 'const g = window.fallstar.game; g.aim = 2; g.press("plunge")', 'g.charge >= .66'],
  chain: [KNOWN, `const g = deal(1, 6400, '11100000'); g.next = 3; g.chain = 2; ${put}{ x: 6.5, y: 10.2, vx: 20, vy: 5 })`, 'g.lit[3] && (window.at ??= t) < t - .12'],
  gifts: [KNOWN, `const g = deal(1, 4321, '11111111'); ${put}{ x: 4.6, y: 9.3, vx: 0, vy: -8 })`, 'g.dealt > 1.8'],
  help1: [KNOWN, 'document.getElementById("ask").click()', 600],
  help2: [KNOWN, 'document.getElementById("ask").click(); document.querySelector(\'[data-to="2"]\').click()', 600],
  paused: [KNOWN, `const g = deal(1, 6400, '11000000'); setTimeout(() => document.getElementById("pause").click(), 300)`, 1100],
  saved: [KNOWN, `const g = deal(3, 26400, '10110000'); g.balls = 2; document.getElementById("pause").click()`, 200, true],
}
const DESK = {
  'desk-play': [{ ...KNOWN, left: 0, right: 0 }, `const g = deal(1, 5200, '10110010'); g.next = 4; ${put}{ x: 5.6, y: 9.6, vx: -13, vy: 14 })`, 't > .26'],
  'desk-gifts': [KNOWN, `const g = deal(3, 38200, '11111111'); ${put}{ x: 4.6, y: 9.3, vx: 0, vy: -8 })`, 'g.dealt > 1.8'],
}
const jobs = [[PHONE, { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], [DESK, { viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1.5 }]]
  .flatMap(([list, opt]) => Object.entries(list).filter(([n]) => !only.length || only.some((o) => n.includes(o))).map(([n, s]) => ({ n, s, opt })))
const work = async () => { for (let j; (j = jobs.shift());) {
  const { n, s: [learned, set, wait, again], opt } = j, ctx = await browser.newContext(opt), page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(n, '页面报错', e.message))
  await page.addInitScript((l) => { if (!localStorage.getItem('fallstar:learned')) localStorage.setItem('fallstar:learned', JSON.stringify(l)) }, learned); await page.addInitScript(tools)
  const ready = async () => { await page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 25000 }); await page.waitForTimeout(700) }
  await page.goto(`http://127.0.0.1:${port}/?level=0`); await ready()
  await page.evaluate(`(() => { ${set} })()`)
  if (typeof wait === 'number') await page.waitForTimeout(wait)
  else await page.evaluate(`new Promise((ok) => { const { game: g, ui, view } = window.fallstar, t0 = g.clock, look = () => { const t = g.clock - t0; if (!(${wait})) return requestAnimationFrame(look); g.advance = ui.update = view.update = () => {}; document.getAnimations().forEach((a) => a.pause()); requestAnimationFrame(ok) }; look() })`)
  if (again) { await page.reload(); await ready() }
  const raw = `${out}${n}.png`; await page.screenshot({ path: raw, timeout: 90_000 }); await ctx.close()
  execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '70', '--resampleWidth', opt.isMobile ? '460' : '1200', raw, '--out', `${out}${n}.jpg`], { stdio: 'ignore' }); rmSync(raw)
} }
await Promise.all([work(), work()])
await browser.close(); process.exit(0)
