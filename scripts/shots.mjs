// 截图：node scripts/shots.mjs <输出目录> [名称片段…]，名称是「设备-场景」。
import { mkdirSync } from 'node:fs'
import { launch, launchWebkit } from './browser.mjs'
import { serve } from './serve.mjs'

const [out = 'shots', ...only] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
setTimeout(() => { console.error('超过 80 秒，停止'); process.exit(1) }, 80_000).unref()
const { port, close } = await serve()
const safari = process.env.ENGINE === 'webkit'
const browser = await (safari ? launchWebkit() : launch())
const DEVICES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  small: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  wechat: { viewport: { width: 393, height: 759 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true },
  flat: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desk: { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1.5 },
}
// 在页面里摆好局面，再跑一小段
const SCENES = {
  guide: [() => {}, 900],
  ready: [() => { const g = window.fallstar.game; for (const s of ['left', 'right']) { g.press(s); g.release(s) } }, 700],
  play: [() => { const g = window.fallstar.game; g.lit = [1, 0, 1, 1, 0, 0, 1, 0].map(Boolean); Object.assign(g.world.ball, { x: 5.6, y: 9.6, vx: -13, vy: 14 }) }, 260],
  flip: [() => { const g = window.fallstar.game; g.lit.fill(false); Object.assign(g.world.ball, { x: 3.2, y: 4.2, vx: 1, vy: -6 }); g.press('left') }, 200],
  aim: [() => { const g = window.fallstar.game, u = window.fallstar.ui; u.learn('launch'); g.restart(); g.take(); g.aim = 2; g.press('plunge') }, 500],
  gates: [() => { const g = window.fallstar.game; g.releaseAll(); g.gates = [true, false, true]; g.lit = [1, 0, 0, 1, 0, 0, 0, 0].map(Boolean); g.next = 4; Object.assign(g.world.ball, { x: 4.4, y: 18.6, vx: 0.4, vy: 0 }) }, 160],
  double: [() => { const g = window.fallstar.game; g.gates = [false, true, true]; g.score = 123456; Object.assign(g.world.ball, { x: 3.3, y: 17.8, vx: 0, vy: -5 }) }, 900],
  home: [() => { const g = window.fallstar.game; g.releaseAll(); g.lit.fill(true); Object.assign(g.world.ball, { x: 4.6, y: 9.3, vx: 0, vy: -8 }) }, 1000],
  gifts: [() => { const g = window.fallstar.game; g.restart(); g.take(); g.press('plunge'); g.release('plunge'); g.score = 4321; g.lit.fill(true); g.phase = 'live'; Object.assign(g.world.ball, { x: 4.6, y: 9.3, vx: 0, vy: -8 }) }, 4600],
  chosen: [() => { const g = window.fallstar.game; g.press('right'); g.release('right') }, 250],
  meteor: [() => { const { game: g, ui } = window.fallstar; g.restart(); g.take(); g.press('plunge'); g.release('plunge'); g.night = 4; g.score = 4800; g.lit = [1, 0, 1, 1, 0, 0, 1, 0].map(Boolean); g.meteorIn = 0; ui.learned.star = 3; ui.reset(g); document.documentElement.dataset.theme = window.fallstar.view.shownTheme; Object.assign(g.world.ball, { x: 6.5, y: 5, vx: -9, vy: 13 }) }, 1500],
  paused: [() => document.getElementById('pause').click(), 500],
  help: [() => { document.getElementById('resume').click(); document.getElementById('ask').click() }, 500],
  more: [() => { document.getElementById('ask').click(); document.querySelector('[data-to="2"]').click() }, 500],
  over: [() => { document.getElementById('gotit').click(); const g = window.fallstar.game; g.phase = 'live'; g.balls = 1; g.saveLeft = 0; g.kickbacks = [false, false]; Object.assign(g.world.ball, { x: 4.6, y: 1.2, vx: 0, vy: -8 }) }, 1900],
}
await Promise.all(Object.entries(DEVICES).map(async ([dev, opt]) => {
  const names = Object.keys(SCENES).filter((n) => !only.length || only.some((o) => `${dev}-${n}`.includes(o)))
  if (!names.length || (!only.length && !['phone', 'desk'].includes(dev))) return
  const page = await (await browser.newContext(opt)).newPage()
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(dev, m.type(), m.text().slice(0, 600)) })
  page.on('pageerror', (e) => console.log(dev, '页面报错', e.message))
  // 换字体对照：FONTS=标题,正文,数字（字体文件路径）
  if (process.env.FONTS) for (const [i, n] of ['title', 'text', 'num'].entries()) await page.route(`**/${n}.woff2`, (r) => r.fulfill({ path: process.env.FONTS.split(',')[i], contentType: 'font/ttf' }))
  // 不拍引导时，当作左右按压已经学过，画面里不留引导的残影
  if (!names.includes('guide')) await page.addInitScript(() => localStorage.setItem('fallstar:learned', JSON.stringify({ zoneL: 1, zoneR: 1 })))
  await page.goto(`http://127.0.0.1:${port}/${process.env.THEME ? `?theme=${process.env.THEME}` : ''}`)
  await page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 20000 })
  await page.waitForTimeout(1200)
  for (const name of names) {
    // 真的发射一次，让提示和阶段都走正常流程
    if (!['guide', 'ready', 'aim'].includes(name)) await page.evaluate(() => { const g = window.fallstar.game; if (g.phase === 'ready') { g.seated = 9; g.press('plunge'); g.release('plunge') } })
    const [setup, wait] = SCENES[name]
    await page.evaluate(setup); await page.waitForTimeout(wait)
    await page.screenshot({ path: `${out}/${safari ? 'safari-' : ''}${dev}-${name}.png` })
  }
}))
await browser.close(); close()
