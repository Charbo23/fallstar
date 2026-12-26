// 安卓真机实测：node scripts/device.mjs [open|load|themes|meteor|soak|touch|buzz|home|close]…
// 手机要连着数据线、解锁亮屏，并在开发者选项里打开 USB 调试。只操作自己新开的那个标签页，用完 close 关掉。
// 走 Chrome 调试通道，不需要「USB 调试（安全设置）」。测的是线上地址，用 SITE= 换。
// 测还没发布的版本：DIST=out/next npm run serve，adb reverse tcp:4180 tcp:4180，再加 SITE=http://localhost:4180。
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

const SITE = process.env.SITE ?? 'https://spark.charbos.com', PORT = 9333, KEEP = `${tmpdir()}/fallstar-device-tab`
const adb = (...a) => execFileSync(process.env.ADB ?? 'adb', a, { encoding: 'utf8' }), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const heat = () => { const s = adb('shell', 'dumpsys battery'); return `电池 ${Number(s.match(/temperature: (\d+)/)[1]) / 10}℃ ${s.match(/level: (\d+)/)[1]}%` }
if (/mWakefulness=(?!Awake)/.test(adb('shell', 'dumpsys power')) || /isKeyguardShowing=true/.test(adb('shell', 'dumpsys window'))) { console.log('手机锁着或黑屏，请先解锁'); process.exit(1) }
adb('forward', `tcp:${PORT}`, 'localabstract:chrome_devtools_remote')
const http = (path, method = 'GET') => fetch(`http://127.0.0.1:${PORT}${path}`, { method }).then((r) => r.text())

async function attach() {
  const id = existsSync(KEEP) ? readFileSync(KEEP, 'utf8') : ''
  let tab = JSON.parse(await http('/json')).find((t) => t.id === id)
  if (!tab) { // 安卓 Chrome 不能从调试通道新建标签页，用系统的「打开链接」，按网址里的记号认出自己这个
    const mark = `device-${Date.now()}`; adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main', '--ez', 'create_new_tab', 'true', '-d', `${SITE}/#${mark}`)
    for (let i = 0; i < 40 && !tab; i++) { await sleep(250); tab = JSON.parse(await http('/json')).find((t) => t.url.endsWith(mark)) }
    if (!tab) throw new Error('没找到新开的标签页'); writeFileSync(KEEP, tab.id)
  }
  await http(`/json/activate/${tab.id}`)
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/devtools/page/${tab.id}`), wait = new Map(); let n = 0
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id) } }
  const send = (method, params = {}) => new Promise((ok, no) => { const id = ++n; wait.set(id, (m) => m.error ? no(new Error(`${method} ${m.error.message}`)) : ok(m.result)); ws.send(JSON.stringify({ id, method, params })) })
  const run = async (f, ...args) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value }
  const until = async (f, ms = 40000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await run(f).catch(() => false)) return; throw new Error('等超时了') }
  await send('Page.enable'); await send('Network.enable')
  return { id: tab.id, send, run, until, go: async (url, ready) => { await send('Page.navigate', { url }); await sleep(300); await until(ready) } }
}
const READY = () => document.readyState === 'complete' && performance.getEntriesByName('fallstar-ready').length > 0, HOME = () => document.readyState === 'complete' && !!document.querySelector('nav button')
// 自动玩：球落到挡板附近就击球，画面保持真实负载
const autoplay = () => { clearInterval(window.bot); window.bot = setInterval(() => { const g = window.fallstar.game, b = g.world.ball; g.balls = 3
  if (g.pickable) { g.press('left'); g.release('left') } // 过夜挑祝福，不挑会一直停着
  else if (g.armed) { g.press('plunge'); setTimeout(() => g.release('plunge'), 60) }
  else if (b.y < 3.9 && b.vy < 4) { const s = b.x < 4.6 ? 'left' : 'right'; g.press(s); setTimeout(() => g.release(s), 120) } }, 16) }
// 量一段时间的帧间隔
const frames = (ms) => new Promise((ok) => { const a = []; let l = 0; const t0 = performance.now(), f = (n) => { if (l) a.push(n - l); l = n; if (n - t0 < ms) return requestAnimationFrame(f); a.sort((x, y) => x - y); const q = (p) => +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1), s = window.fallstar?.stats, c = document.querySelector('canvas')
  ok({ fps: Math.round(a.length / a.reduce((x, y) => x + y, 0) * 1000), 中位: q(.5), 九五: q(.95), 九九: q(.99), 最长: q(1), 掉帧率: +(a.filter((x) => x > q(.5) * 1.6).length / a.length * 100).toFixed(1), ...(s ? { 脚本: +s.cpu.toFixed(2), 档位: s.level, 画布: `${c.width}×${c.height}` } : {}) }) }; requestAnimationFrame(f) })
const show = (r) => Object.entries(r).map(([k, v]) => `${k} ${v}`).join('，')

const t = await attach(), KEPT = `${KEEP}.json`
// 手机上有人真的在玩：第一次用之前把这个游戏的存档、最高分记下来，close 时还原。在首页上读写，游戏页离开时会自己再存一次
const LOCAL = SITE.includes('localhost') // 本机转发过去的地址，存档和线上分开，也没有网站首页
if (!LOCAL && !existsSync(KEPT)) { await t.go(`${SITE}/`, HOME); writeFileSync(KEPT, await t.run(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('fallstar:'))))) }
const want = process.argv.slice(2), on = (k) => want.includes(k)
if (on('open')) { await t.go(`${SITE}/fallstar/`, READY); console.log(await t.run(() => `${navigator.userAgent.match(/Chrome\/[\d.]+/)[0]}，${innerWidth}×${innerHeight}，像素比 ${devicePixelRatio}，显卡 ${(() => { const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER) })()}`), heat()) }
if (on('load')) for (const [name, clear] of [['第一次（清掉这个网站的缓存）', true], ['第二次', false]]) {
  await t.go('about:blank', () => true); if (clear) await t.send('Network.setCacheDisabled', { cacheDisabled: true })
  const net = () => { const r = [performance.getEntriesByType('navigation')[0], ...performance.getEntriesByType('resource')]; return `走网络 ${r.filter((x) => x.transferSize > 0).length}/${r.length} 个，${Math.round(r.reduce((s, x) => s + x.transferSize, 0) / 1024)} KB` }
  await t.go(`${SITE}/`, HOME); console.log(`${name} 首页：${await t.run(() => `画出内容 ${Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1)} ms，加载完 ${Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd)} ms`)}，${await t.run(net)}`)
  await t.go(`${SITE}/fallstar/`, READY); console.log(`${name} 游戏：${await t.run(() => `画出内容 ${Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1)} ms，能玩 ${Math.round(performance.getEntriesByName('fallstar-ready')[0].startTime)} ms`)}，${await t.run(net)}`)
  await t.send('Network.setCacheDisabled', { cacheDisabled: false })
}
if (on('themes')) { await t.go(`${SITE}/fallstar/`, READY); await t.run(autoplay); await sleep(1500)
  for (const n of [1, 2, 3, 4]) { await t.run((n) => { const g = window.fallstar.game; g.night = n; g.lit.fill(false); window.fallstar.view.react({ type: 'night', index: n }) }, n); await sleep(1500); console.log(`第 ${n} 夜 ${await t.run(() => window.fallstar.view.shownTheme ?? '')}：${show(await t.run(frames, 8000))}`) } console.log(heat()) }
// 第四夜一直有流星飞过，量帧间隔。新旧两版各起一个本机服务、各转发一个端口，换着 SITE= 交替跑
if (on('meteor')) { await t.go(`${SITE}/fallstar/`, READY); await sleep(400); await t.run(() => { if (document.getElementById('saved').classList.contains('on')) document.getElementById('anew').click() }); await sleep(300); await t.run(autoplay); await t.run(() => { setInterval(() => { const g = window.fallstar.game; if (g.phase !== 'live') return; if (g.night !== 4) { g.night = 4; g.setPace() } if (!g.meteor) g.meteorIn = Math.min(g.meteorIn, .5); g.lit = [1, 0, 1, 1, 0, 0, 1, 0].map(Boolean) }, 50) }); await sleep(2500); const r = await t.run(frames, 12000); if (!r.脚本) throw new Error('画面没在动，这次不算'); console.log(`${SITE} 第四夜流星：${show(r)}，${heat()}`) }
if (on('soak')) { await t.go(`${SITE}/fallstar/`, READY); await t.run(autoplay); console.log('开始', heat()); const min = Number(process.env.MIN ?? 10), t0 = Date.now()
  while (Date.now() - t0 < min * 60000) { adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'); const r = await t.run(frames, 50000); console.log(`${((Date.now() - t0) / 60000).toFixed(1)} 分钟：${show(r)}，${heat()}`) } }
if (on('touch')) { await t.go(`${SITE}/fallstar/`, READY); const at = (type, ps) => t.send('Input.dispatchTouchEvent', { type, touchPoints: ps.map(([x, y], id) => ({ x, y, id })) }), [w, h] = await t.run(() => [innerWidth, innerHeight]), held = () => t.run(() => window.fallstar.game.world.flippers.map((f) => f.held))
  const tap = async (x) => { await at('touchStart', [[x, h * .7]]); await sleep(60); await at('touchEnd', []); await sleep(120) }; console.log('引导遮罩', await t.run(() => document.getElementById('zones').classList.contains('on'))); await tap(w * .2); await tap(w * .8); console.log('两边各按一次后遮罩', await t.run(() => document.getElementById('zones').classList.contains('on')))
  await at('touchStart', [[w / 2, h * .8]]); await sleep(500); await at('touchEnd', []); await sleep(200); console.log('蓄力发射后', await t.run(() => window.fallstar.game.phase))
  await at('touchStart', [[w * .2, h * .8], [w * .8, h * .8]]); await sleep(80); console.log('两指同时按', await held()); await at('touchEnd', []); await sleep(80); console.log('都松开', await held())
  await t.run(() => { window.fallstar.stats.latency.length = 0 }); for (let i = 0; i < 30; i++) { await at('touchStart', [[w * .2, h * .8]]); await sleep(40 + i % 7 * 3); await at('touchEnd', []); await sleep(50) }
  console.log('按下到挡板画出', await t.run(() => { const l = window.fallstar.stats.latency.sort((a, b) => a - b); return l.length ? `中位 ${l[l.length >> 1].toFixed(1)} ms，95% ${l[Math.floor(l.length * .95)].toFixed(1)} ms（${l.length} 次，不含屏幕自身延迟）` : '没采到' })) }
// 震动：真的按一遍，再从系统的震动记录里查每一下震了没有。轻重只能靠手感
if (on('buzz')) { await t.go(`${SITE}/fallstar/`, READY); const at = (type, ps) => t.send('Input.dispatchTouchEvent', { type, touchPoints: ps.map(([x, y], id) => ({ x, y, id })) }), [w, h] = await t.run(() => [innerWidth, innerHeight])
  console.log('接口', await t.run(() => 'vibrate' in navigator), '，开关', await t.run(() => [!document.getElementById('buzzRow').hidden, document.getElementById('buzz').checked]))
  await t.run(() => { window.felt = []; const v = navigator.vibrate.bind(navigator); navigator.vibrate = (p) => { const ok = v(p); window.felt.push([Math.round(performance.now()), JSON.stringify(p), ok]); return ok } })
  if (await t.run(() => document.getElementById('saved').classList.contains('on'))) { await t.run(() => document.getElementById('anew').click()); await sleep(300) }
  for (const x of [w * .2, w * .8]) { await at('touchStart', [[x, h * .7]]); await sleep(60); await at('touchEnd', []); await sleep(200) }
  await at('touchStart', [[w / 2, h * .8]]); await sleep(1100); await at('touchEnd', []); await sleep(1500)
  for (const [n, e] of [['点亮星', { type: 'star', index: 3 }], ['弹力柱', { type: 'bumper' }], ['重打', { type: 'shot', speed: 45 }], ['归位', { type: 'home' }], ['掉球', { type: 'drain' }]]) { await t.run((n, e) => { window.felt.push([Math.round(performance.now()), n, '']); window.fallstar.haptics.react(e) }, n, e); await sleep(1400) }
  console.log((await t.run(() => window.felt)).map((r) => r.join(' ')).join('\n')) }
if (on('home')) { await t.go(`${SITE}/`, HOME); await sleep(2000); const w = await t.run(() => innerWidth), y = 300; const go = t.run(frames, 6000)
  for (const d of [-1, 1, -1, 1]) { const x0 = d < 0 ? w * .75 : w * .25; await t.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] }); for (let i = 1; i <= 24; i++) { await t.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + d * i * w * .02, y }] }); await sleep(8) } await t.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(900) }
  console.log(`首页来回滑 4 次：${show(await go)}`) }
// 声音的开销：同一页里交替开关，比帧间隔和脚本耗时。喇叭接到零音量上，手机不出声，但照样在算
if (on('sound')) {
  const { identifier } = await t.send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const c = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...a) { if (to === this.context.destination) { const g = this.context.createGain(); g.gain.value = 0; c.call(g, to); return c.call(this, g) } return c.call(this, to, ...a) } }` })
  await t.go(`${SITE}/fallstar/`, READY); await t.until(() => window.fallstar.sound.ready); console.log('音色算完', await t.run(() => `${Math.round(performance.getEntriesByName('fallstar-sound')[0].startTime)} ms，能玩 ${Math.round(performance.getEntriesByName('fallstar-ready')[0].startTime)} ms`))
  for (const x of [80, 320]) { await t.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: 600 }] }); await sleep(60); await t.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(200) }
  await t.run(autoplay); console.log('建声音环境', await t.run(() => { const a = performance.now(), c = new AudioContext(), b = performance.now(); void c.close(); return `${(b - a).toFixed(1)} ms` })); console.log('声音状态', await t.run(() => window.fallstar.sound.ctx.state))
  for (const m of ['off', 'all', 'off', 'all']) {
    await t.run((m) => { window.fallstar.sound.set(m); window.fallstar.game.lit.fill(true); window.fallstar.game.lit[0] = false }, m); await sleep(1000); const r = await t.run(frames, 5000)
    // 归位那一刻声音最多
    const home = t.run(frames, 2000); await t.run(() => { const g = window.fallstar.game; if (g.phase !== 'live') return; g.lit.fill(true); Object.assign(g.world.ball, { x: 4.6, y: 9.4, vx: 0, vy: -8 }) }); const h = await home
    console.log(`${m === 'all' ? '开' : '关'}：${show(r)}；归位时 最长 ${h.最长}，九九 ${h.九九}，${await t.run(() => window.fallstar.game.phase)}`); await sleep(2500) }
  await t.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }) }
if (on('close')) { if (existsSync(KEPT)) { await t.go(`${LOCAL ? 'https://spark.charbos.com' : SITE}/`, HOME); console.log('存档还原', await t.run((old) => { for (const k of Object.keys(localStorage)) if (k.startsWith('fallstar:')) localStorage.removeItem(k); for (const [k, v] of JSON.parse(old)) localStorage.setItem(k, v); return JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('fallstar:'))) === old }, readFileSync(KEPT, 'utf8'))); rmSync(KEPT) }
  await http(`/json/close/${t.id}`); rmSync(KEEP, { force: true }); adb('forward', '--remove', `tcp:${PORT}`); console.log('标签页已关，调试端口已撤') }
process.exit(0)
