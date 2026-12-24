// 新旧两版交替量：node scripts/versus.mjs <旧版目录> <新版目录>，例如 out/live out/next。旧版放两份，两份之间的差就是误差。
// 量整帧耗时（画完读一个像素，逼显卡真的画完），和手机尺寸降速时多久能玩。
import { launch } from './browser.mjs'
import { serve } from './serve.mjs'

const [old, now] = process.argv.slice(2), builds = { 旧版甲: old, 旧版乙: old, 新版: now }, mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
setTimeout(() => { console.error('超时，停止'); process.exit(1) }, 110_000).unref()
const at = Object.fromEntries(await Promise.all(Object.entries(builds).map(async ([k, dir]) => [k, `http://127.0.0.1:${(await serve(0, '127.0.0.1', dir)).port}/`])))
const ready = (p) => p.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 30000 })
const browser = await launch(['--disable-frame-rate-limit', '--disable-gpu-vsync'])
for (const [name, opt] of [['电脑 2880×1800', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }], ['手机尺寸 780×1688', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  const pages = {}; for (const k of Object.keys(builds)) { pages[k] = await (await browser.newContext(opt)).newPage(); await pages[k].goto(`${at[k]}?level=0&still`); await ready(pages[k]) }
  for (const busy of [false, true]) {
    const got = Object.fromEntries(Object.keys(builds).map((k) => [k, []]))
    for (let round = 0; round < 8; round++) for (const k of Object.keys(builds)) got[k].push(await pages[k].evaluate((busy) => {
      const { game: g, view: v } = window.fallstar, gl = document.querySelector('canvas').getContext('webgl2'), px = new Uint8Array(4), t = []; g.phase = 'live'
      if (busy) { g.night = 8; g.meteorIn = 0; if (g.world.balls.length < 2) g.twinIn = 0.001; if (g.gates) { g.gates = [true, true, false]; g.doubleLeft = 20; g.aim = 2 } } else g.night = 1
      for (let i = 0; i < 45; i++) { const s = performance.now(); g.world.balls.forEach((b, k) => Object.assign(b, { x: 2.6 + k * 3.6 + Math.sin(i / 9), y: 7, vx: 3, vy: 2 })); g.advance(1 / 60); for (const e of g.take()) v.react(e); v.update(g, 1 / 60); v.render(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 9) t.push(performance.now() - s) }
      return t.sort((a, b) => a - b)[t.length >> 1] }, busy))
    console.log(`${name} ${busy ? '花样全开' : '第一夜  '} 整帧毫秒：`, Object.entries(got).map(([k, a]) => `${k} ${mid(a).toFixed(2)}`).join('  '))
  }
  for (const p of Object.values(pages)) await p.context().close()
}
await browser.close()
const net = await launch(), load = Object.fromEntries(Object.keys(builds).map((k) => [k, []]))
for (let i = 0; i < 5; i++) for (const k of Object.keys(builds)) {
  const page = await (await net.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })).newPage(), cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 9e6 / 8 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto(at[k]); await ready(page); load[k].push(await page.evaluate(() => performance.getEntriesByName('fallstar-ready')[0].startTime)); await page.context().close()
}
console.log('手机尺寸，CPU 1/4，9 Mbps，多久能玩（毫秒）：', Object.entries(load).map(([k, a]) => `${k} ${mid(a).toFixed(0)}`).join('  '))
process.exit(0)
