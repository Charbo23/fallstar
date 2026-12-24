// 性能实测：node scripts/bench.mjs [fps|load|input]…。各项依次跑，避免互相抢显卡。
import { launch } from './browser.mjs'
import { serve } from './serve.mjs'

const want = process.argv.slice(2), on = (k) => !want.length || want.includes(k)
setTimeout(() => { console.error('超过 70 秒，停止'); process.exit(1) }, 70_000).unref()
const { port, close } = await serve()
const url = `http://127.0.0.1:${port}/`
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }
const ready = (page) => page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 40000 })
const pct = (a, p) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]
// 自动玩：球落到挡板附近就击球，画面保持真实负载
const autoplay = () => setInterval(() => { const g = window.fallstar.game, b = g.world.ball; g.balls = 3
  if (g.armed) { g.press('plunge'); setTimeout(() => g.release('plunge'), 60) }
  else if (b.y < 3.9 && b.vy < 4) { const s = b.x < 4.6 ? 'left' : 'right'; g.press(s); setTimeout(() => g.release(s), 120) } }, 16)

if (on('fps')) {
  const browser = await launch(['--disable-frame-rate-limit', '--disable-gpu-vsync'])
  for (const [name, opt, cpu] of [['电脑', DESK, 1], ['手机尺寸', PHONE, 1], ['手机尺寸，CPU 降到 1/4', PHONE, 4]]) for (const level of [0, 3]) {
    const page = await (await browser.newContext(opt)).newPage()
    await page.goto(`${url}?level=${level}`); await ready(page)
    if (cpu > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu })
    await page.evaluate(autoplay); await page.waitForTimeout(1200)
    const r = await page.evaluate(() => new Promise((ok) => {
      const gl = document.querySelector('canvas').getContext('webgl2'), t = [], px = new Uint8Array(4); let last = performance.now()
      // 每帧读一个像素，逼显卡真的画完，量到的才是完整耗时
      const tick = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const n = performance.now(); t.push(n - last); last = n; t.length < 260 && n - t0 < 5000 ? requestAnimationFrame(tick) : ok(t.slice(10)) }
      const t0 = last; requestAnimationFrame(tick)
    }))
    if (!r.length) { console.log('没采到帧', name, level, await page.evaluate(() => ({ hidden: document.hidden, fps: window.fallstar.stats.fps, over: window.fallstar.game.phase }))); continue }
    const s = await page.evaluate(() => ({ cpu: window.fallstar.stats.cpu, calls: window.fallstar.stats.calls, tri: window.fallstar.stats.triangles, w: document.querySelector('canvas').width, h: document.querySelector('canvas').height }))
    console.log(`帧率 ${name} 档位${level} ${s.w}×${s.h}：中位 ${pct(r, 0.5).toFixed(1)} ms，99% ${pct(r, 0.99).toFixed(1)} ms，约 ${(1000 / pct(r, 0.5)).toFixed(0)} fps；脚本 ${s.cpu.toFixed(2)} ms；绘制 ${s.calls} 次，${s.tri} 个三角形`)
    await page.context().close()
  }
  await browser.close()
}
const browser = await launch()
if (on('load')) for (const [name, opt, cpu, net] of [['电脑，本机', DESK, 1], ['手机尺寸，CPU 1/4，4G（9 Mbps，60 ms）', PHONE, 4, [9e6 / 8, 60]], ['手机尺寸，CPU 1/6，慢 4G（1.6 Mbps，150 ms）', PHONE, 6, [1.6e6 / 8, 150]]]) {
  const page = await (await browser.newContext(opt)).newPage(), cdp = await page.context().newCDPSession(page)
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  if (net) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, downloadThroughput: net[0], uploadThroughput: net[0], latency: net[1] }) }
  await page.goto(url); await ready(page)
  console.log(`加载 ${name}：`, await page.evaluate(() => {
    const m = performance.getEntriesByType('mark').map((e) => `${e.name.replace('fallstar-', '')} ${Math.round(e.startTime)}`), kb = performance.getEntriesByType('resource').reduce((n, r) => n + r.transferSize, performance.getEntriesByType('navigation')[0].transferSize) / 1024
    return `首屏 ${Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1)} ms；${m.join('，')}；共下载 ${kb.toFixed(0)} KB`
  }))
  await page.context().close()
}
if (on('soak')) {
  const page = await (await browser.newContext(PHONE)).newPage(), errors = []
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const cdp = await page.context().newCDPSession(page), heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576 }
  await page.goto(url); await ready(page); await page.mouse.click(5, 5); await page.evaluate(autoplay); await page.waitForTimeout(3000)
  const h0 = await heap(), info = () => page.evaluate(() => JSON.stringify(window.fallstar.view.renderer.info.memory)), m0 = await info()
  const t = await page.evaluate(() => new Promise((ok) => { const a = []; let l = 0; const f = (n) => { if (l) a.push(n - l); l = n; a.length < 1200 ? requestAnimationFrame(f) : ok(a) }; requestAnimationFrame(f) }))
  console.log(`连续试玩 ${(t.reduce((a, b) => a + b, 0) / 1000).toFixed(0)} 秒：${(t.filter((x) => x > 25).length / t.length * 100).toFixed(1)}% 的帧超过 25 ms，中位 ${pct(t, 0.5).toFixed(1)} ms；内存 ${h0.toFixed(1)} → ${(await heap()).toFixed(1)} MB；显卡资源 ${m0} → ${await info()}；报错 ${errors.length} 条 ${errors[0] ?? ''}；档位 ${await page.evaluate(() => window.fallstar.stats.level)}；得分 ${await page.evaluate(() => window.fallstar.game.score)}`)
  await page.context().close()
}
if (on('input')) for (const [name, opt, cpu] of [['电脑键盘', DESK, 1], ['手机触摸，CPU 1/4', PHONE, 4]]) {
  const page = await (await browser.newContext(opt)).newPage(), cdp = await page.context().newCDPSession(page)
  await page.goto(url); await ready(page); await page.waitForTimeout(800)
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  for (let i = 0; i < 40; i++) {
    if (cpu > 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 60, y: 600 }] }); await page.waitForTimeout(20 + (i * 7) % 17); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
    else await page.keyboard.press('ArrowLeft', { delay: 20 + (i * 7) % 17 })
    await page.waitForTimeout(25)
  }
  const l = await page.evaluate(() => window.fallstar.stats.latency)
  console.log(`延迟 ${name}：按下到挡板画出，中位 ${pct(l, 0.5).toFixed(1)} ms，95% ${pct(l, 0.95).toFixed(1)} ms（${l.length} 次，60 帧刷新，不含屏幕自身延迟）`)
  await page.context().close()
}
await browser.close(); close()
