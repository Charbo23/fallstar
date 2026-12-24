// 以球为圆心，算出每个角度上最近的遮挡距离。形状就是物理用的那一份，影子和碰撞永远对得上。
import type { Collider, Flipper } from './physics'
import { SHADOW_SIZE, shadowData } from './shading'
import { COLLIDERS, FIELD_W } from './table'

const TAU = Math.PI * 2
const isWall = (c: Collider) => c.kind === 'arc' || (c.kind === 'seg' && (c.oneWay || (c.ax === c.bx && (c.ax === 0 || c.ax === 10)) || (c.ax === FIELD_W && c.ay === 1)))
const OCCLUDERS = COLLIDERS.filter((c) => !isWall(c))

function circle(bx: number, by: number, x: number, y: number, r: number) {
  const dx = x - bx, dy = y - by, d = Math.hypot(dx, dy)
  if (d <= r + 0.01) return
  const mid = Math.atan2(-dy, dx), half = Math.asin(r / d)
  const i0 = Math.ceil(((mid - half) / TAU) * SHADOW_SIZE - 0.5), i1 = Math.floor(((mid + half) / TAU) * SHADOW_SIZE - 0.5)
  for (let i = i0; i <= i1; i++) {
    const a = ((i + 0.5) / SHADOW_SIZE) * TAU - mid, s = d * Math.sin(a)
    const t = d * Math.cos(a) - Math.sqrt(Math.max(0, r * r - s * s)), k = (i + SHADOW_SIZE * 2) % SHADOW_SIZE
    if (t < shadowData[k]!) shadowData[k] = t
  }
}

function line(bx: number, by: number, ax: number, ay: number, ex: number, ey: number) {
  // 场景的 z 与桌面的 y 方向相反，角度按场景算
  const px = ax - bx, py = -(ay - by), qx = ex - bx, qy = -(ey - by)
  let a0 = Math.atan2(py, px), span = Math.atan2(qy, qx) - a0
  if (span > Math.PI) span -= TAU
  if (span < -Math.PI) span += TAU
  if (span < 0) { a0 += span; span = -span }
  const dx = qx - px, dy = qy - py, cross = px * dy - py * dx
  const i0 = Math.ceil((a0 / TAU) * SHADOW_SIZE - 0.5), i1 = Math.floor(((a0 + span) / TAU) * SHADOW_SIZE - 0.5)
  for (let i = i0; i <= i1; i++) {
    const a = ((i + 0.5) / SHADOW_SIZE) * TAU, den = Math.cos(a) * dy - Math.sin(a) * dx
    if (Math.abs(den) < 1e-6) continue
    const t = cross / den, k = (i + SHADOW_SIZE * 2) % SHADOW_SIZE
    if (t > 0 && t < shadowData[k]!) shadowData[k] = t
  }
}

export function castShadows(bx: number, by: number, flippers: Flipper[]) {
  shadowData.fill(1e3)
  for (const c of OCCLUDERS) {
    if (c.kind === 'circle') circle(bx, by, c.x, c.y, c.R)
    else if (c.kind === 'seg') {
      line(bx, by, c.ax, c.ay, c.bx, c.by)
      if (c.r) { circle(bx, by, c.ax, c.ay, c.r); circle(bx, by, c.bx, c.by, c.r) }
    }
  }
  for (const f of flippers) {
    const ex = f.x + Math.cos(f.angle) * f.len, ey = f.y + Math.sin(f.angle) * f.len
    circle(bx, by, f.x, f.y, f.r0); circle(bx, by, ex, ey, f.r1); line(bx, by, f.x, f.y, ex, ey)
  }
}
