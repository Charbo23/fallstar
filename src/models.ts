// 桌上的物件全部由代码生成，静态部分合成一个网格，一次绘制。
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FIGURE } from './art'
import { LAMP, LAMP_COUNT } from './shading'
import { BUMPERS, FIELD_W, GATES, HOME, KICKBACKS, LANES, LANE_X, LEDGE, LINKS, RAILS, SLING, STOP, TABLE_H, TARGETS } from './table'
import { slotIndex, type Slot } from './theme'
import type { FlipperSpec } from './physics'

interface Look { slot: Slot; metal?: number; rough?: number; nacre?: number; lamp?: number }
const GOLD: Look = { slot: 'metal', metal: 1, rough: 0.3 }
const LACQUER: Look = { slot: 'body', rough: 0.2 }
const CINNABAR: Look = { slot: 'frame', rough: 0.34 }
const JADE: Look = { slot: 'flipper', rough: 0.28 }

/** 桌面坐标转场景坐标。 */
export const sx = (x: number) => x - 5
export const sz = (y: number) => TABLE_H / 2 - y

function paint(geo: THREE.BufferGeometry, look: Look) {
  const g = geo.index ? geo.toNonIndexed() : geo
  g.deleteAttribute('uv')
  const n = g.getAttribute('position').count
  const slot = new Float32Array(n).fill(slotIndex(look.slot)), mat = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    mat.set([look.metal ?? 0, look.rough ?? 0.4, look.nacre ?? 0, look.lamp === undefined ? 0 : look.lamp + 1], i * 4)
  }
  g.setAttribute('aSlot', new THREE.BufferAttribute(slot, 1))
  g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4))
  return g
}

function extrude(shape: THREE.Shape, height: number, look: Look, bevel = 0.04, y0 = 0, local = false) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: height - bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 20 })
  g.rotateX(-Math.PI / 2)
  g.translate(local ? 0 : -5, y0, local ? 0 : TABLE_H / 2)
  return paint(g, look)
}

/** 两端半径可以不同的胶囊形。 */
function capsule(ax: number, ay: number, bx: number, by: number, ra: number, rb = ra) {
  const a = Math.atan2(by - ay, bx - ax), t = Math.acos((ra - rb) / Math.hypot(bx - ax, by - ay))
  const s = new THREE.Shape()
  s.absarc(ax, ay, ra, a + t, a - t + Math.PI * 2, false)
  s.absarc(bx, by, rb, a - t, a + t, false)
  s.closePath()
  return s
}

function polygon(points: [number, number][]) {
  const s = new THREE.Shape(); s.moveTo(...points[0]!)
  for (const p of points.slice(1)) s.lineTo(...p)
  s.closePath(); return s
}

/** U 形外框，inset 是到内壁的距离。 */
function frame(from: number, to: number) {
  const s = new THREE.Shape()
  s.moveTo(-to, -0.9); s.lineTo(-to, 15); s.absarc(5, 15, 5 + to, Math.PI, 0, true); s.lineTo(10 + to, -0.9)
  s.lineTo(10 + from, -0.9); s.lineTo(10 + from, 15); s.absarc(5, 15, 5 + from, 0, Math.PI, false); s.lineTo(-from, -0.9)
  s.closePath(); return s
}

export function buildStatic() {
  const parts: THREE.BufferGeometry[] = []
  const add = (g: THREE.BufferGeometry) => parts.push(g)
  add(extrude(frame(0, 0.62), 1, CINNABAR, 0.07))
  add(extrude(frame(0.2, 0.25), 1.015, GOLD, 0, 0))
  add(extrude(frame(0.38, 0.42), 1.015, GOLD, 0, 0))
  add(extrude(polygon([[-0.62, -1.4], [10.62, -1.4], [10.62, -0.9], [-0.62, -0.9]]), 0.7, CINNABAR, 0.06))
  // 近端盖板：球从它下面落走
  add(extrude(polygon([[0, -0.95], [9.15, -0.95], [9.15, 0.12], [6.2, 0.12], [5.2, 0.42], [4, 0.42], [3, 0.12], [0, 0.12]]), 0.5, LACQUER, 0.05))
  add(extrude(polygon([[0.2, -0.72], [9, -0.72], [9, -0.68], [0.2, -0.68]]), 0.51, GOLD, 0))
  for (let i = 0; i < 25; i++) { const x = 0.42 + i * 0.35; add(extrude(polygon([[x - 0.14, -0.32], [x, -0.46], [x + 0.14, -0.32], [x, -0.18]]), 0.51, { ...LACQUER, nacre: 0.3 + ((i * 7) % 25) / 38 }, 0)) }
  add(extrude(polygon([[9.25, -0.95], [10, -0.95], [10, 0], [9.25, 0]]), 0.02, LACQUER, 0))

  const mirror = (x: number) => FIELD_W - x
  for (const m of [(x: number) => x, mirror]) {
    const flip = m(0) !== 0
    const poly = (p: (readonly [number, number])[]) => polygon((flip ? [...p].reverse() : p).map(([x, y]) => [m(x), y]))
    const rail = (ax: number, ay: number, bx: number, by: number, r: number, h: number, look: Look) => add(extrude(capsule(m(ax), ay, m(bx), by, r), h, look, 0.025))
    add(extrude(poly([...LEDGE]), 0.82, LACQUER, 0.03))
    for (let i = 0; i < 9; i++) {
      const y = 9.75 + i * 0.36
      add(extrude(poly([[0.12, y], [0.38, y - 0.13], [0.62, y], [0.38, y + 0.13]]), 0.835, { ...LACQUER, nacre: 0.3 + ((i * 5) % 9) / 13 }, 0))
    }
    for (const [a, b] of RAILS) rail(a[0], a[1], b[0], b[1], 0.06, 0.55, GOLD)
    const lamp = LAMP.sling + (flip ? 1 : 0)
    // 弹弓：黑漆台面嵌贝壳，长边的弹带会亮
    add(extrude(poly([[1.83, 6.36], [1.83, 4.95], [3.04, 4.32]]), 0.62, LACQUER, 0.03))
    const cx = 2.2, cy = 5.15
    for (let i = 0; i < 5; i++) {
      const k0 = 0.92 - i * 0.17, k1 = k0 - 0.1
      const at = (x: number, y: number, k: number): [number, number] => [cx + (x - cx) * k, cy + (y - cy) * k]
      add(extrude(poly([at(1.83, 6.36, k0), at(1.83, 4.95, k0), at(1.83, 4.95, k1), at(1.83, 6.36, k1)]), 0.635, { ...LACQUER, nacre: 0.35 + i * 0.12, lamp }, 0))
      add(extrude(poly([at(1.83, 4.95, k0), at(3.04, 4.32, k0), at(3.04, 4.32, k1), at(1.83, 4.95, k1)]), 0.635, { ...LACQUER, nacre: 0.42 + i * 0.12, lamp }, 0))
      add(extrude(poly([at(3.04, 4.32, k0), at(1.83, 6.36, k0), at(1.83, 6.36, k1), at(3.04, 4.32, k1)]), 0.635, { ...LACQUER, nacre: 0.5 + i * 0.1, lamp }, 0))
    }
    const [p, q, r] = SLING
    add(extrude(capsule(m(p[0]), p[1], m(r[0]), r[1], 0.1), 0.46, { slot: 'band', rough: 0.5, lamp }, 0.03, 0.06))
    rail(...p, ...q, 0.1, 0.4, CINNABAR); rail(...q, ...r, 0.1, 0.4, CINNABAR)
    for (const [x, y] of SLING) add(extrude(capsule(m(x), y, m(x) + 0.001, y, 0.13), 0.68, GOLD, 0.03))
  }

  add(extrude(capsule(FIELD_W, -0.6, FIELD_W, 14, 0.05), 0.62, GOLD, 0.02))
  add(extrude(capsule(FIELD_W, 14, 10, 14.7, 0.03), 0.06, GOLD, 0.01, 0.5))
  add(extrude(capsule(STOP.x, STOP.y, STOP.x + 0.001, STOP.y, STOP.R), 0.7, CINNABAR, 0.06))
  add(extrude(capsule(STOP.x, STOP.y, STOP.x + 0.001, STOP.y, STOP.R * 0.62), 0.74, GOLD, 0.03))
  for (const x of LANE_X) add(extrude(capsule(x, 16.6, x, 17.4, 0.1), 0.6, GOLD, 0.03))
  TARGETS.forEach((t, i) => {
    const dir = i < 3 ? 1 : -1
    add(extrude(polygon(dir > 0 ? [[t.x - 0.02, t.y0], [t.x + 0.08, t.y0], [t.x + 0.08, t.y1], [t.x - 0.02, t.y1]] : [[t.x - 0.08, t.y0], [t.x + 0.02, t.y0], [t.x + 0.02, t.y1], [t.x - 0.08, t.y1]]), 0.78, { ...JADE, lamp: LAMP.star + i }, 0.02, 0.02))
  })
  // 弹力柱的柱身
  for (const [i, b] of BUMPERS.entries()) {
    const body = new THREE.CylinderGeometry(b.R * 0.86, b.R, 0.5, 40); body.translate(sx(b.x), 0.25, sz(b.y))
    add(paint(body, { ...LACQUER, lamp: LAMP.bumper + i }))
  }
  return mergeGeometries(parts)
}

/** 弹力柱的贝壳顶盖，撞到时会压下再弹起。 */
export function buildCap(index: number, R: number) {
  const parts: THREE.BufferGeometry[] = [], n = 16, lamp = LAMP.bumper + index
  for (let i = 0; i < n; i++) {
    const g = new THREE.CylinderGeometry(R * 0.42, R * 1.02, 0.13, 3, 1, true, (i / n) * Math.PI * 2 + 0.015, (Math.PI * 2) / n - 0.03)
    g.translate(0, 0.6, 0); parts.push(paint(g, { ...LACQUER, nacre: 0.3 + ((i * 7) % n) / 23, lamp }))
  }
  const rim = new THREE.TorusGeometry(R * 1.02, 0.045, 8, 48); rim.rotateX(Math.PI / 2); rim.translate(0, 0.53, 0); parts.push(paint(rim, GOLD))
  const under = new THREE.CylinderGeometry(R * 0.4, R, 0.12, 40); under.translate(0, 0.585, 0); parts.push(paint(under, LACQUER))
  const knob = new THREE.SphereGeometry(R * 0.42, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2); knob.scale(1, 0.55, 1); knob.translate(0, 0.655, 0)
  parts.push(paint(knob, { ...GOLD, rough: 0.22 }))
  return mergeGeometries(parts)
}

export function buildFlipper(f: FlipperSpec) {
  const pivot = new THREE.CylinderGeometry(0.12, 0.12, 0.62, 24); pivot.translate(0, 0.31, 0)
  return mergeGeometries([
    extrude(capsule(0, 0, f.len, 0, f.r0, f.r1), 0.5, JADE, 0.05, 0.05, true),
    extrude(capsule(0.28, 0, f.len - 0.06, 0, 0.085, 0.045), 0.515, { ...CINNABAR, slot: 'stripe' }, 0, 0.05, true),
    paint(pivot, GOLD),
  ])
}

export function buildPlunger() {
  const rod = new THREE.CylinderGeometry(0.09, 0.09, 1.6, 16); rod.rotateX(Math.PI / 2); rod.translate(0, 0.27, 0.95)
  const head = new THREE.CylinderGeometry(0.24, 0.24, 0.14, 24); head.rotateX(Math.PI / 2); head.translate(0, 0.27, 0.07)
  return mergeGeometries([paint(rod, GOLD), paint(head, CINNABAR)])
}

/** 图案亮度表里，灯后面依次是两个回弹口、最后一颗星的标记、三道门亮没亮、哪道在闪、得分加倍还剩多少。 */
export const KICK = LAMP_COUNT, BEACON = LAMP_COUNT + 2, GATE = LAMP_COUNT + 3, AIMED = LAMP_COUNT + 6, DOUBLE = LAMP_COUNT + 9, GLOWS = LAMP_COUNT + 10
/** 桌面上的北斗连线与星点，亮度跟随对应的灯。 */
export function buildFigure() {
  const pos: number[] = [], uv: number[] = [], ids: number[] = []
  const quad = (cx: number, cy: number, ux: number, uy: number, vx: number, vy: number, kind: number, a: number, b: number) => {
    const corner = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const
    for (const [i, j] of corner) { pos.push(sx(cx + ux * i + vx * j), 0.012, sz(cy + uy * i + vy * j)); uv.push(i, j); ids.push(kind, a, b) }
  }
  for (const [a, b] of LINKS) {
    const p = FIGURE[a]!, q = FIGURE[b]!, dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy)
    quad((p.x + q.x) / 2, (p.y + q.y) / 2, dx / 2, dy / 2, (-dy / l) * 0.09, (dx / l) * 0.09, 0, a, b)
  }
  FIGURE.forEach((p, i) => { const r = i === 7 ? 0.24 : 0.36; quad(p.x, p.y, r, 0, 0, r, 1, i, i) })
  quad(HOME.x, HOME.y, 1.1, 0, 0, 1.1, 2, LAMP.home, LAMP.home)
  quad(5, TABLE_H / 2, 0.85, 0, 0, 0.85, 2, BEACON, BEACON) // 只剩一颗星时标在它那里，位置由画面每帧给
  // 还没点亮的星，桌面上有箭头指向要撞的地方
  TARGETS.forEach((t, i) => { const d = i < 3 ? 1 : -1; quad(t.x + d * 0.62, (t.y0 + t.y1) / 2, 0, 0.27, -d * 0.4, 0, 4, i, i) })
  LANES.forEach((l, i) => quad(l.x, l.y - 1, 0.27, 0, 0, 0.5, 4, 6 + i, 6 + i))
  KICKBACKS.forEach((k, i) => quad(k.x, 3.1, 0.3, 0, 0, 0.75, 3, KICK + i, KICK + i))
  GATES.forEach((p, i) => quad(p.x, p.y, 0.62, 0, 0, 0.62, 5, GATE + i, AIMED + i))
  GATES.forEach((p, i) => quad(p.x, p.y + 1.05, 0.34, 0, 0, 0.42, 7, GATE + i, AIMED + i))
  quad(HOME.x, HOME.y, 3.8, 0, 0, 3.8, 6, DOUBLE, DOUBLE)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aId', new THREE.Float32BufferAttribute(ids, 3))
  return g
}
