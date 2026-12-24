// 桌面图案：红通道金线，绿通道贝壳片（数值是每片的编号），蓝通道环境遮蔽。
import * as THREE from 'three'
import { BUMPERS, COLLIDERS, GATES, HOME, LANES, TABLE_H, TABLE_W } from './table'

const FONT = 'fs-title,"PingFang SC",sans-serif'
// 赤经、赤纬（度）。依次为北斗七星与辅星（开阳旁的 Alcor）
const SKY: [number, number][] = [
  [165.93, 61.75], [165.46, 56.38], [178.46, 53.69], [183.86, 57.03], [193.51, 55.96], [200.98, 54.93], [206.89, 49.31], [201.31, 54.99],
]
const S = 0.19
/** 八颗星在桌面上的位置，归位处是第九颗。 */
export const FIGURE = SKY.map(([ra, dec], i) => ({
  x: HOME.x - (ra - 191) * 0.56 * S + (i === 7 ? -0.34 : 0),
  y: HOME.y + (dec - 52) * S + (i === 7 ? 0.24 : 0), // 辅星离开阳太近，挪开一点才看得见
}))

// 二十八宿与距度（合计 365 度）
const XIU: [string, number][] = [
  ['角', 12], ['亢', 9], ['氐', 15], ['房', 5], ['心', 5], ['尾', 18], ['箕', 11], ['斗', 26], ['牛', 8], ['女', 12], ['虚', 10], ['危', 17], ['室', 16], ['壁', 9],
  ['奎', 16], ['娄', 12], ['胃', 14], ['昴', 11], ['毕', 16], ['觜', 2], ['参', 9], ['井', 33], ['鬼', 4], ['柳', 15], ['星', 7], ['张', 18], ['翼', 18], ['轸', 17],
]

export async function paintFloor(height: number, pause: () => Promise<void>) {
  const u = height / TABLE_H
  const canvas = document.createElement('canvas')
  canvas.width = TABLE_W * u; canvas.height = height
  const g = canvas.getContext('2d')!
  let seed = 7
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
  const X = (x: number) => x * u, Y = (y: number) => (TABLE_H - y) * u
  const shell = (id = 0.25 + rnd() * 0.75) => `rgb(0,${Math.round(id * 255)},0)`
  const GOLD = 'rgb(255,0,0)'
  const arc = (x: number, y: number, r: number, a = 0, b = Math.PI * 2) => { g.beginPath(); g.arc(X(x), Y(y), r * u, a, b) }

  g.fillStyle = '#000'; g.fillRect(0, 0, canvas.width, canvas.height)
  g.globalCompositeOperation = 'lighter'

  // 星河：斜穿桌面的贝壳碎屑，近中线更密
  for (let i = 0; i < 2600; i++) {
    const t = rnd() * 24 - 2, off = (rnd() + rnd() + rnd() - 1.5) * (i % 3 ? 2 : 7)
    const x = t * 0.42 + off * 0.92 + 0.4, y = t * 0.9 - off * 0.4
    if (Math.hypot(x - HOME.x, y - HOME.y) < 3.9 && i % 4) continue
    const r = (0.012 + rnd() ** 6 * 0.055) * u
    g.fillStyle = shell(); g.save(); g.translate(X(x), Y(y)); g.rotate(rnd() * 6)
    g.fillRect(-r, -r * 0.7, r * 2, r * 1.4); g.restore()
  }
  await pause()

  // 海水纹：桌子近端，一片片贝壳叠成浪
  const wave = 0.62
  for (let row = 9; row >= 0; row--) for (let col = -1; col < 10; col++) {
    const cx = (col + (row % 2) / 2) * wave * 2, cy = row * wave * 0.5 - 1.3
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = '#000'; arc(cx, cy, wave, Math.PI, 0); g.fill()
    for (let k = 0; k < 4; k++) {
      g.strokeStyle = k === 0 ? GOLD : shell(0.35 + ((row * 3 + col * 5 + k * 2) % 9) / 14)
      g.lineWidth = (k === 0 ? 0.022 : 0.085) * u
      arc(cx, cy, wave - 0.03 - k * 0.145, Math.PI, 0); g.stroke()
    }
  }
  g.globalCompositeOperation = 'lighter'

  // 星图圆盘
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = '#000'; arc(HOME.x, HOME.y, 3.78); g.fill()
  g.globalCompositeOperation = 'lighter'
  for (const [r, w] of [[3.78, 0.045], [3.7, 0.014], [3.24, 0.03], [2.35, 0.012], [1.35, 0.012]] as const) {
    g.strokeStyle = GOLD; g.lineWidth = w * u; arc(HOME.x, HOME.y, r); g.stroke()
  }
  const total = XIU.reduce((n, [, d]) => n + d, 0)
  // 仰望北天时二十八宿逆时针排列；角宿放在斗柄所指的左侧（《史记·天官书》：杓携龙角，魁枕参首）
  let deg = 100
  const ang = (d: number) => (-d / total) * Math.PI * 2
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${0.34 * u}px ${FONT}`
  for (const [name, span] of XIU) {
    const a = ang(deg), mid = ang(deg + span / 2)
    g.strokeStyle = 'rgb(150,0,0)'; g.lineWidth = 0.012 * u
    g.beginPath(); g.moveTo(X(HOME.x + Math.sin(a) * 1.35), Y(HOME.y + Math.cos(a) * 1.35)); g.lineTo(X(HOME.x + Math.sin(a) * 3.7), Y(HOME.y + Math.cos(a) * 3.7)); g.stroke()
    if (span > 3) {
      g.save(); g.translate(X(HOME.x + Math.sin(mid) * 3.47), Y(HOME.y + Math.cos(mid) * 3.47)); g.rotate(mid)
      g.fillStyle = GOLD; g.fillText(name, 0, 0); g.restore()
    }
    deg += span
  }
  for (let i = 0; i < 365; i++) {
    const a = (i / 365) * Math.PI * 2, r = i % 5 ? 3.19 : 3.13
    g.strokeStyle = GOLD; g.lineWidth = 0.01 * u
    g.beginPath(); g.moveTo(X(HOME.x + Math.sin(a) * 3.24), Y(HOME.y + Math.cos(a) * 3.24)); g.lineTo(X(HOME.x + Math.sin(a) * r), Y(HOME.y + Math.cos(a) * r)); g.stroke()
  }
  for (let i = 0; i < 260; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 3.1
    g.fillStyle = shell(); arc(HOME.x + Math.cos(a) * r, HOME.y + Math.sin(a) * r, 0.014 + rnd() ** 4 * 0.035); g.fill()
  }
  await pause()

  // 弹力柱四周的花瓣
  for (const b of BUMPERS) for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    g.save(); g.translate(X(b.x), Y(b.y)); g.rotate(a); g.fillStyle = shell(0.3 + ((i * 7) % 24) / 36)
    g.beginPath(); g.ellipse(0, -1.0 * u, 0.075 * u, 0.2 * u, 0, 0, 6.283); g.fill(); g.restore()
  }
  // 地面星的座子。星是单独一片，盖在上面；它走开时露出这一圈细线
  for (const l of LANES) {
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; arc(l.x, l.y, 0.6); g.fill(); g.globalCompositeOperation = 'lighter'
    g.strokeStyle = 'rgb(130,0,0)'; g.lineWidth = 0.02 * u; arc(l.x, l.y, 0.47); g.stroke()
  }
  // 顶部同心弧，发射的球沿它滑过
  for (let k = 0; k < 3; k++) {
    g.strokeStyle = GOLD; g.lineWidth = (k === 1 ? 0.05 : 0.014) * u
    arc(5, 15, 4.25 - k * 0.09, Math.PI, 0); g.stroke()
  }
  for (let i = 0; i < 46; i++) {
    const a = Math.PI * (i / 46)
    g.save(); g.translate(X(5 + Math.cos(a) * 4.6), Y(15 + Math.sin(a) * 4.6)); g.rotate(-a)
    g.fillStyle = shell(0.3 + ((i * 5) % 13) / 19); g.beginPath()
    g.moveTo(0.14 * u, 0); g.lineTo(0, 0.1 * u); g.lineTo(-0.14 * u, 0); g.lineTo(0, -0.1 * u); g.fill(); g.restore()
  }
  // 发射道刻度
  for (let i = 0; i < 24; i++) {
    g.fillStyle = shell(0.3 + i / 36); g.beginPath()
    const y = 2.4 + i * 0.5; g.moveTo(X(9.42), Y(y)); g.lineTo(X(9.6), Y(y + 0.17)); g.lineTo(X(9.78), Y(y)); g.lineTo(X(9.6), Y(y + 0.06)); g.fill()
  }
  // 三道门的灯座，亮和闪由 models.ts 的图案盖在上面
  for (const l of GATES) {
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; arc(l.x, l.y, 0.44); g.fill(); g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 8; i++) { g.save(); g.translate(X(l.x), Y(l.y)); g.rotate((i / 8) * 6.283); g.fillStyle = shell(0.3 + ((i * 3) % 8) / 12); g.beginPath(); g.ellipse(0, -0.24 * u, 0.055 * u, 0.12 * u, 0, 0, 6.283); g.fill(); g.restore() }
    g.strokeStyle = GOLD; g.lineWidth = 0.025 * u; arc(l.x, l.y, 0.42); g.stroke()
  }
  // 归位处的座子
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = '#000'; arc(HOME.x, HOME.y, 0.62); g.fill()
  for (let i = 0; i < 16; i++) {
    g.fillStyle = shell(0.3 + ((i * 7) % 16) / 24); g.beginPath()
    const a = (i / 16) * 6.283
    g.arc(X(HOME.x), Y(HOME.y), 0.56 * u, a + 0.03, a + 0.36); g.arc(X(HOME.x), Y(HOME.y), 0.4 * u, a + 0.36, a + 0.03, true); g.fill()
  }
  g.strokeStyle = GOLD; g.lineWidth = 0.035 * u; arc(HOME.x, HOME.y, 0.62); g.stroke(); arc(HOME.x, HOME.y, 0.36); g.stroke()
  await pause()

  // 蓝通道：物体脚下的遮蔽，缩小画再放大就是模糊
  const small = document.createElement('canvas'); const q = 256 / TABLE_W
  small.width = 256; small.height = 512
  const s = small.getContext('2d')!
  s.fillStyle = '#00f'; s.fillRect(0, 0, 256, 512)
  // 一圈圈由宽到窄叠上去，圈数要够密，否则亮底上看得出分层
  for (let i = 0; i < 18; i++) {
    const w = 0.95 * (1 - i / 18) ** 1.5 + 0.04, alpha = 0.03 + 0.05 * (i / 18)
    s.strokeStyle = s.fillStyle = `rgba(0,0,0,${alpha})`; s.lineCap = 'round'
    for (const c of COLLIDERS) {
      if (c.kind === 'seg' && c.oneWay) continue
      s.beginPath()
      if (c.kind === 'seg') { s.lineWidth = (c.r + w) * 2 * q; s.moveTo(c.ax * q, (TABLE_H - c.ay) * q); s.lineTo(c.bx * q, (TABLE_H - c.by) * q); s.stroke() }
      else if (c.kind === 'arc') { s.lineWidth = w * 2 * q; s.arc(c.cx * q, (TABLE_H - c.cy) * q, c.R * q, Math.PI, 0); s.stroke() }
      else { s.arc(c.x * q, (TABLE_H - c.y) * q, (c.R + w) * q, 0, 6.283); s.fill() }
    }
  }
  g.globalCompositeOperation = 'lighter'; g.imageSmoothingQuality = 'high'
  g.drawImage(small, 0, 0, canvas.width, canvas.height)

  const map = new THREE.CanvasTexture(canvas)
  map.anisotropy = 8; map.colorSpace = THREE.NoColorSpace
  return map
}

/** 地面星：滚过就亮的贝壳圆钮，颜色通道和桌面图案一样。 */
export const BUTTON_R = 0.52
export function paintButton(size = 192) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, u = size / (BUTTON_R * 2), m = size / 2
  c.width = c.height = size
  g.fillStyle = '#00f'; g.fillRect(0, 0, size, size); g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.283; g.fillStyle = `rgb(0,${Math.round((0.3 + ((i * 5) % 12) / 18) * 255)},0)`
    g.beginPath(); g.moveTo(m, m); g.arc(m, m, 0.42 * u, a + 0.05, a + 0.47); g.fill()
  }
  g.strokeStyle = 'rgb(255,0,0)'; g.lineWidth = 0.04 * u; g.beginPath(); g.arc(m, m, 0.5 * u, 0, 6.283); g.stroke()
  const map = new THREE.CanvasTexture(c); map.anisotropy = 8; map.colorSpace = THREE.NoColorSpace
  return map
}
