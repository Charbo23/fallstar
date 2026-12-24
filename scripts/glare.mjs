// 量刺眼程度和球看不看得清：最亮处、球周围和四周的反差、单帧亮度跳动、球和它旁边地面的色差（Lab ΔE，10 以上一眼能分开）。
// node scripts/glare.mjs
import { launch } from './browser.mjs'
import { serve } from './serve.mjs'
setTimeout(() => { console.error('超过 60 秒，停止'); process.exit(1) }, 60_000).unref()
const { port } = await serve(), browser = await launch()
await Promise.all((process.argv[2] ?? 'nacre,kingfisher,vermilion,bronze').split(',').map(async (theme) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage()
  await page.goto(`http://127.0.0.1:${port}/?theme=${theme}&level=0&still`)
  await page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length); await page.waitForTimeout(900)
  const r = await page.evaluate(() => {
    const { game: g, view: v } = window.fallstar, c = document.querySelector('canvas'), gl = c.getContext('webgl2'), w = c.width, h = c.height, buf = new Uint8Array(w * h * 4)
    // 自己推进和绘制，画完立刻读，每个主题看到的局面完全一样
    const shot = (dt) => { g.advance(dt); for (const e of g.take()) v.react(e); v.fade = 1; v.update(g, dt); v.render(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf)
      const at = v.ballOnScreen(g), bx = at.x / innerWidth * w, by = h - at.y / innerHeight * h, hist = new Uint32Array(256); let near = 0, nn = 0, far = 0, fn = 0, sum = 0
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, l = 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2], d = Math.hypot(x - bx, y - by) / w; hist[l | 0]++; sum += l; if (d < 0.05) { near += l; nn++ } else if (d > 0.2 && d < 0.4) { far += l; fn++ } }
      // 球面和紧挨着它的一圈地面，各取平均颜色
      const R = Math.hypot(v.toScreen(g.world.ball.x + 0.265, g.world.ball.y, 0.265).x - at.x, 0) / innerWidth * w, disc = [0, 0, 0, 0], ringC = [0, 0, 0, 0]
      for (let y = Math.floor(by - R * 3); y <= by + R * 3; y++) for (let x = Math.floor(bx - R * 3); x <= bx + R * 3; x++) { const d = Math.hypot(x - bx, y - by) / R, t = d < 0.75 ? disc : d > 1.5 && d < 2.6 ? ringC : null; if (!t || x < 0 || y < 0 || x >= w || y >= h) continue; const i = (y * w + x) * 4; t[0] += buf[i]; t[1] += buf[i + 1]; t[2] += buf[i + 2]; t[3]++ }
      const lab = (c) => { const [r, G, B] = c.slice(0, 3).map((k) => { k /= c[3] * 255; return k > 0.04045 ? ((k + 0.055) / 1.055) ** 2.4 : k / 12.92 }), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), X = f((0.4124 * r + 0.3576 * G + 0.1805 * B) / 0.9505), Y = f(0.2126 * r + 0.7152 * G + 0.0722 * B), Z = f((0.0193 * r + 0.1192 * G + 0.9505 * B) / 1.089); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)] }
      const A = lab(disc), C = lab(ringC), dE = Math.hypot(A[0] - C[0], A[1] - C[1], A[2] - C[2]), chroma = Math.hypot(A[1], A[2])
      let n = 0, p = 255; for (; p >= 0; p--) { n += hist[p]; if (n > w * h / 4 * 0.001) break }
      return { p, near: near / nn, far: far / fn, mean: sum / (w * h / 4), dE, dL: A[0] - C[0], chroma } }
    g.phase = 'live'; g.lit = [1, 0, 1, 1, 0, 0, 1, 0].map(Boolean); const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length
    const calm = []; for (const [x, y] of [[4.6, 7], [2, 12.5], [7.2, 10], [3.4, 4.4], [5.4, 16]]) { Object.assign(g.world.ball, { x, y, vx: 6, vy: 4 }); for (let i = 0; i < 20; i++) shot(0.004); calm.push(shot(0.004)) }
    // 第二颗球、流星、亮着的门和加倍的光环同时在场
    const busy = []; g.night = 8; g.twinIn = 0.01; g.meteorIn = 0; g.gates = [true, true, false]; g.doubleLeft = 18; g.aim = 2; g.next = 4; for (let i = 0; i < 90; i++) { g.world.balls.forEach((b, k) => Object.assign(b, { x: 2.6 + k * 3.6, y: 6.6, vx: 0, vy: 2 })); const s = shot(1 / 60); if (i % 10 === 9) busy.push(s.p) }
    if (g.world.balls.length < 2 || !g.meteor) throw new Error('花样没摆出来'); g.world.drop(1); g.meteor = null; g.night = 1; g.doubleLeft = 0; g.gates = [false, false, false]; g.aim = -1
    let jump = 0, prev = null; Object.assign(g.world.ball, { x: 4.6, y: 13.6, vx: 1, vy: -8 }); for (let i = 0; i < 50; i++) { const s = shot(1 / 60); if (prev) jump = Math.max(jump, Math.abs(s.mean - prev.mean)); prev = s }
    // 只剩一颗：光圈和它的箭头都亮着，八颗各看一遍闪到最亮时
    const last = []; for (let k = 0; k < 8; k++) { g.lit = g.lit.map((_, i) => i !== k); let top = 0; for (let i = 0; i < 24; i++) { Object.assign(g.world.ball, { x: 4.6, y: 12, vx: 0, vy: 0 }); top = Math.max(top, shot(0.06).p) } last.push(top) }
    g.lit.fill(true); Object.assign(g.world.ball, { x: 4.6, y: 9.2, vx: 0, vy: -8 }); let home = { p: 0, mean: 0 }; for (let i = 0; i < 130; i++) { const s = shot(1 / 60); if (s.mean > home.mean) home = s }
    return { 最亮处: Math.max(...calm.map((s) => s.p)), 球周围: avg(calm.map((s) => s.near)).toFixed(0), 四周: avg(calm.map((s) => s.far)).toFixed(0), 反差: (avg(calm.map((s) => s.near)) / avg(calm.map((s) => s.far))).toFixed(1), 球与地面色差最小: Math.min(...calm.map((s) => s.dE)).toFixed(0), 平均: avg(calm.map((s) => s.dE)).toFixed(0), 球更亮: avg(calm.map((s) => s.dL)).toFixed(0), 球色浓度: avg(calm.map((s) => s.chroma)).toFixed(0), 双球加流星最亮处: Math.max(...busy), 只剩一颗最亮处: Math.max(...last), 撞击时单帧跳动: jump.toFixed(1), 归位最亮处: home.p, 归位平均: home.mean.toFixed(0) }
  })
  console.log(theme.padEnd(11), JSON.stringify(r).replace(/"/g, ''))
}))
process.exit(0)
