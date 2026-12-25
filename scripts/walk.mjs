// 自动试玩并查界面：node scripts/walk.mjs [秒数] [设备…]。查文字重叠、出屏、冲出卡片、折行后只剩一两个字、同时出现两条提示、压到按钮。
// BREAK=1 故意把加倍标记挪到得分上，确认查得出来。
import { launch } from './browser.mjs'
import { serve } from './serve.mjs'

const [secs = '45', ...only] = process.argv.slice(2), { port } = await serve(), browser = await launch()
const DEVICES = { 小屏: [320, 568, 1], 微信: [393, 759, 1], 横屏: [667, 320, 1], 平板: [820, 1180, 1], 电脑: [1440, 810, 0] }
setTimeout(() => { console.error('超时，停止'); process.exit(1) }, (Number(secs) + 45) * 1000).unref()

/** 在页面里跑：一个简单的自动玩家，加每 120 毫秒一次的检查。 */
function walk({ secs, touch }) {
  const { game: g, ui } = window.fallstar, bad = {}, seen = new Set(), t0 = performance.now(), hold = { left: 0, right: 0 }
  const note = (k) => { bad[k] = (bad[k] ?? 0) + 1 }
  const shown = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.6) return false } return true }
  const lines = (e) => { const r = document.createRange(); r.selectNodeContents(e); const tops = []; for (const b of r.getClientRects()) if (b.width > 1) { const l = tops.find((t) => Math.abs(t.top - b.top) < 8); if (l) { l.left = Math.min(l.left, b.left); l.right = Math.max(l.right, b.right); l.bottom = Math.max(l.bottom, b.bottom) } else tops.push({ top: b.top, bottom: b.bottom, left: b.left, right: b.right }) } return tops }
  const check = () => {
    const at = (s) => [...document.querySelectorAll(s)].filter(shown)
    const parts = [...at('#points'), ...at('#meta'), ...at('#goalText'), ...at('#goalCount'), ...at('#double'), ...at('#toast'), ...at('.tip'), ...at('#gifts h2'), ...at('#gifts p'), ...at('#gifts b'), ...at('#gifts span'), ...at('#zones b'), ...at('#pause'), ...at('#ask')].filter((e) => e.textContent.trim() || e.matches('button'))
    const box = parts.map((e) => { if (e.matches('button,.tip')) { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom } } const l = lines(e); return { left: Math.min(...l.map((x) => x.left)), right: Math.max(...l.map((x) => x.right)), top: Math.min(...l.map((x) => x.top)) + 2, bottom: Math.max(...l.map((x) => x.bottom)) - 2 } })
    parts.forEach((e, i) => {
      const b = box[i], name = e.matches('.tip,#toast') ? `「${e.innerText.trim()}」` : e.id ? `#${e.id}` : `「${e.innerText.trim()}」`
      if (e.matches('.tip,#toast,#gifts b')) seen.add(e.innerText.trim())
      if (b.left < 0 || b.top < 0 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5) note(`${name} 出屏`)
      if (e.matches('#toast,.tip,#gifts span')) { const l = lines(e); if (l.length > 1) { const last = l.at(-1), size = parseFloat(getComputedStyle(e).fontSize); if (last.right - last.left < size * 2.5 && !e.querySelector('i')) note(`${name} 最后一行只剩一两个字`) } }
      const card = e.closest('#gifts div'); if (card) { const c = card.getBoundingClientRect(); if (b.left < c.left + 4 || b.right > c.right - 4 || b.bottom > c.bottom - 4) note(`${name} 冲出卡片`) }
      parts.slice(i + 1).forEach((f, j) => { const c = box[i + 1 + j]; if (Math.min(b.right, c.right) - Math.max(b.left, c.left) > 1 && Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top) > 1) note(`${name} 压住 ${f.matches('.tip,#toast') ? `「${f.innerText.trim()}」` : f.id ? `#${f.id}` : `「${f.innerText.trim()}」`}`) })
    })
    if (ui.telling > 4.5 && parts.some((e) => e.matches('.tip') && e.id !== 'tipLaunch')) note('一句话说明和桌上的提示同时出现')
  }
  let night = 1, next = 0, picking = 0
  return new Promise((ok) => { const id = setInterval(() => {
    const now = performance.now()
    if (g.phase === 'over') document.getElementById('retry').click()
    if (g.armed && !ui.guiding && !g.charging) { g.press('plunge'); const w = 0.15 + Math.random() * 0.7; setTimeout(() => g.release('plunge'), w * 900) }
    if (g.offer) { picking ||= now; if (now - picking > 4300) { const s = Math.random() < 0.5 ? 'left' : 'right'; g.press(s); g.release(s); picking = 0 } }
    if (ui.guiding) for (const s of ['left', 'right']) { g.press(s); g.release(s) }
    for (const [i, s] of ['left', 'right'].entries()) {
      if (hold[s] && now > hold[s]) { g.release(s); hold[s] = 0 }
      const f = g.world.flippers[i]; if (!hold[s] && g.phase === 'live' && g.world.balls.some((b) => { const a = ((b.x - f.x) * Math.cos(f.rest) + (b.y - f.y) * Math.sin(f.rest)) / f.len; return a > 0.5 && a < 1.1 && b.y < 4.2 && b.y > 2.2 && b.vy < 5 })) { g.press(s); hold[s] = now + 120 }
    }
    if (now > next) { next = now + 120; check() }
    // 每隔一会儿直接归位，几十秒内把每夜的花样和提示都走到
    if (g.phase === 'live' && g.night === night && now - t0 > secs * 1000 / 6 * night) { night++; g.lit.fill(true); Object.assign(g.world.ball, { x: 4.6, y: 9.2, vx: 0, vy: -8 }) }
    if (now - t0 > secs * 1000) { clearInterval(id); ok({ bad, seen: [...seen], night: g.night }) }
  }, 12) })
}
const all = new Set(); let fail = false
await Promise.all(Object.entries(DEVICES).filter(([k]) => !only.length || only.includes(k)).map(async ([name, [width, height, touch]]) => {
  const page = await (await browser.newContext({ viewport: { width, height }, isMobile: !!touch, hasTouch: !!touch })).newPage(), errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`http://127.0.0.1:${port}/?level=4`); await page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 25000 })
  if (process.env.BREAK) await page.addStyleTag({ content: '#double{top:20px!important;bottom:auto!important;opacity:1!important}#points{position:fixed;left:14px;top:12px}' })
  const r = await page.evaluate(walk, { secs: Number(secs), touch }); r.seen.forEach((s) => all.add(s))
  const list = Object.entries(r.bad).map(([k, n]) => `${k}（${n} 次）`); if (list.length || errors.length) fail = true
  console.log(`${name} ${width}×${height}，走到第 ${r.night} 夜：${list.join('；') || '没有问题'}${errors.length ? ` 报错 ${errors.join('；')}` : ''}`)
}))
console.log('出现过的提示：', [...all].map((s) => s.replace(/\s+/g, ' ')).join(' ｜ '))
await browser.close(); process.exit(fail ? 1 : 0)
