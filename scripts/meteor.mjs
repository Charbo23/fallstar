// 量流星刺不刺眼：同一局面有流星和没流星各走一遍，四夜都量。node scripts/meteor.mjs [截图目录]，前面加 DIST= 换构建目录。
// 亮度按 0～255；亮斑是流星带来的、亮过 150 的地方，折合成几颗球的面积；跳动、出现、消失是流星周围一帧内的流星自己的平均亮度变化。
import { mkdirSync, writeFileSync } from 'node:fs'
import { launch } from './browser.mjs'
import { serve } from './serve.mjs'
setTimeout(() => { console.error('超过 100 秒，停止'); process.exit(1) }, 100_000).unref()
const out = process.argv[2], { port } = await serve(), browser = await launch()
if (out) mkdirSync(out, { recursive: true })
await Promise.all([1, 2, 3, 4].map(async (night) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage()
  await page.goto(`http://127.0.0.1:${port}/?level=0&still`); await page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 40000 }); await page.waitForTimeout(600)
  const r = await page.evaluate((night) => {
    const { game: g, view: v } = window.fallstar, c = document.querySelector('canvas'), gl = c.getContext('webgl2'), w = c.width, h = c.height, DT = 1 / 60
    let seed = 1; Math.random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
    let base = null
    const step = () => { Object.assign(g.world.ball, { x: 7.4, y: 5.2, vx: 0, vy: 0 }); g.advance(DT); for (const e of g.take()) v.react(e); v.fade = 1; v.update(g, DT); const read = () => { v.render(); const b = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b }
      // 同一帧先藏掉流星和它的灯画一遍，再照常画一遍，相减就是流星自己带来的光
      let lamp; v.scene.traverse((o) => { lamp ??= o.material?.uniforms?.uLamp?.value[15] }); const z = lamp.z, on = v.meteor.visible; if (on) { v.meteor.visible = false; lamp.z = 0; base = read(); v.meteor.visible = true; lamp.z = z } const b = read(); if (!on) base = b; return b }
    const luma = (b, i) => 0.2126 * b[i] + 0.7152 * b[i + 1] + 0.0722 * b[i + 2], peak = (b, i) => Math.max(b[i], b[i + 1], b[i + 2])
    g.restart(); g.take(); g.phase = 'live'; g.night = night; g.setPace(); g.aim = -1; g.lit = [1, 0, 1, 1, 0, 0, 1, 0].map(Boolean); g.next = 4; g.gifts = []; g.meteorIn = 99
    for (let i = 0; i < 40; i++) step()
    const still = step(), R = Math.hypot(v.toScreen(5, 5, .27).x - v.toScreen(5.27, 5, .27).x, 0) / innerWidth * w, ball = Math.PI * R * R
    // 流星周围一圈（半径 1.6 个单位）的平均亮度
    const near = (b, x, y) => { const p = v.toScreen(x, y, .55), px = p.x / innerWidth * w, py = h - p.y / innerHeight * h, q = R * 6; let s = 0, n = 0; for (let Y = Math.max(0, py - q | 0); Y < Math.min(h, py + q); Y += 2) for (let X = Math.max(0, px - q | 0); X < Math.min(w, px + q); X += 2) { s += luma(b, (Y * w + X) * 4) - luma(base, (Y * w + X) * 4); n++ } return s / n }
    const pct = (b, f, k) => { const H = new Uint32Array(256); for (let i = 0; i < b.length; i += 4) H[f(b, i) | 0]++; let n = 0, p = 255; for (; p > 0 && (n += H[p]) < w * h * k; p--); return p }
    const calm = pct(still, luma, .001), run = (hitAt) => { const got = { 最亮: 0, 头部: 0, 亮斑: 0, 微亮: 0, 跳动: 0, 出现: 0, 消失: 0 }, shots = {}; g.lit = [1, 0, 1, 1, 0, 0, 1, 0].map(Boolean); g.meteorIn = 0; g.gifts = ['meteor']; let last = null, was = null, at = null, f = 0, gone = 0
      while (f++ < 260 && gone < 24) { const b = step(), m = g.meteor; if (m) { at = { x: m.x, y: m.y }; g.gifts = []; g.meteorIn = 99 } else if (at) gone++; if (!at) { continue }
        let big = 0, some = 0; for (let i = 0; i < b.length; i += 4) { const l = luma(b, i), d = l - luma(base, i); if (d > 20 && l > 150) big++; if (d > 20) some++ }
        const top = pct(b, luma, .001), P = v.toScreen(at.x, at.y, .55), px = P.x / innerWidth * w | 0, py = h - P.y / innerHeight * h | 0; let head = 0; for (let Y = py - 12; Y < py + 12; Y++) for (let X = px - 12; X < px + 12; X++) head = Math.max(head, peak(b, (Y * w + X) * 4) || 0)
        got.最亮 = Math.max(got.最亮, top); if (m) got.头部 = Math.max(got.头部, head); got.亮斑 = Math.max(got.亮斑, big / ball); got.微亮 = Math.max(got.微亮, some / ball)
        // 同一处前后两帧比，去掉流星自己移动带来的变化：两帧都在各自的流星位置取一圈
        const n = near(b, at.x, at.y); if (last !== null) { const j = Math.abs(n - last); if (gone) got.消失 = Math.max(got.消失, j); else if (f < 14) got.出现 = Math.max(got.出现, j); else got.跳动 = Math.max(got.跳动, j) } last = n
        if (m && !shots.mid && g.meteor.left < 1.9) shots.mid = c.toDataURL()
        if (hitAt && m && m.left < hitAt) { g.meteor = null; hitAt = 0 } } // 和被打中时一样从对局里去掉，不加球和火星，只看流星自己怎么消失
      return [got, shots] }
    const [pass, shots] = run(0), [hit] = run(1.7); return { night, theme: v.shownTheme, calm, pass, shots, hit: hit.消失 }
  }, night)
  const f = (o) => Object.entries(o).map(([k, x]) => `${k} ${x.toFixed(k === '亮斑' || k === '微亮' || k === '跳动' || k === '出现' || k === '消失' ? 1 : 0)}`).join('  ')
  console.log(`${r.theme.padEnd(11)} 平时最亮 ${r.calm}  |  流星划过：${f(r.pass)}  |  被打中时一帧变化 ${r.hit.toFixed(1)}`)
  if (out && r.shots.mid) writeFileSync(`${out}/meteor-${r.theme}.png`, Buffer.from(r.shots.mid.split(',')[1], 'base64'))
}))
process.exit(0)
