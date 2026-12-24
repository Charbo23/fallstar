export interface Material { e: number; falloff: number; mu: number }
interface Hit { id?: string; kick?: number; kickMin?: number }
export type Collider =
  | ({ kind: 'seg'; ax: number; ay: number; bx: number; by: number; r: number; mat: Material; oneWay?: boolean } & Hit)
  | ({ kind: 'arc'; cx: number; cy: number; R: number; a0: number; a1: number; r: number; mat: Material } & Hit)
  | ({ kind: 'circle'; x: number; y: number; R: number; mat: Material } & Hit)
export interface Sensor { id: string; x: number; y: number; R: number }
export interface FlipperSpec { side: 'left' | 'right'; x: number; y: number; len: number; r0: number; r1: number; rest: number; up: number }
export interface Flipper extends FlipperSpec { angle: number; omega: number; held: boolean }
export interface Ball { x: number; y: number; vx: number; vy: number; spin: number }
export interface PhysicsEvent { type: 'hit' | 'sensor' | 'flipper'; id: string; speed: number; x: number; y: number; ball: number }
export const TUNING = { gravity: 16, flipperAccel: 1800, flipperMax: 25, flipperReturn: 900, flipperE: 0.5, maxSpeed: 80 }
export const STEP = 1 / 1000
const REST_SPEED = 1.2 // 低于这个法向速度不再反弹，球才能停稳
const INERTIA = 0.4 // 实心球
const BALL_E = 0.85 // 两颗球相撞

export class World {
  /** 第一颗是主球，它发光；第二颗只在双球的夜里有。 */
  balls: Ball[] = [{ x: 0, y: 0, vx: 0, vy: 0, spin: 0 }]
  flippers: Flipper[]
  events: PhysicsEvent[] = []
  tuning = { ...TUNING }
  private debt = 0
  private seed = 1
  private i = 0 // 正在算第几颗球
  private contact = [this.fresh()] // 每颗球上一步和这一步碰着什么

  sensors: Sensor[]

  constructor(public colliders: Collider[], flippers: FlipperSpec[], sensors: Sensor[], public ballR: number) {
    this.sensors = sensors.map((s) => ({ ...s })) // 有的会移动，每局用自己的一份
    this.flippers = flippers.map((f) => ({ ...f, angle: f.rest, omega: 0, held: false }))
  }

  get ball() { return this.balls[0]! }
  private fresh() { return { was: new Set<string>(), now: new Set<string>() } }
  add(b: Ball) { this.balls.push(b); this.contact.push(this.fresh()) }
  drop(i: number) { this.balls.splice(i, 1); this.contact.splice(i, 1) }

  /** 复制当前局面，用来预演第 i 颗球。 */
  clone(i = 0) {
    const w = new World(this.colliders, this.flippers, this.sensors, this.ballR)
    w.balls = [{ ...this.balls[i]! }]; w.flippers = this.flippers.map((f) => ({ ...f })); w.tuning = { ...this.tuning }; w.seed = this.seed
    return w
  }

  hold(side: 'left' | 'right', held: boolean) {
    for (const f of this.flippers) if (f.side === side) f.held = held
  }

  /** 按固定步长推进。每步最多走 0.08，不到球半径的三分之一，球跨不过任何边界。 */
  advance(seconds: number) {
    this.debt += seconds
    while (this.debt >= STEP - 1e-9) { this.step(); this.debt -= STEP }
  }

  step() {
    for (const f of this.flippers) this.moveFlipper(f)
    for (this.i = 0; this.i < this.balls.length; this.i++) this.move(this.balls[this.i]!)
    if (this.balls.length > 1) this.clash(this.balls[0]!, this.balls[1]!)
  }

  private move(b: Ball) {
    b.vy -= this.tuning.gravity * STEP
    const v = Math.hypot(b.vx, b.vy)
    if (v > this.tuning.maxSpeed) { b.vx *= this.tuning.maxSpeed / v; b.vy *= this.tuning.maxSpeed / v }
    b.x += b.vx * STEP
    b.y += b.vy * STEP
    const k = this.contact[this.i]!
    k.now.clear()
    for (const c of this.colliders) this.collide(b, c)
    for (const f of this.flippers) this.hitFlipper(b, f)
    for (const s of this.sensors) {
      const dx = b.x - s.x, dy = b.y - s.y
      if (dx * dx + dy * dy < s.R * s.R) this.report('sensor', s.id, Math.hypot(b.vx, b.vy))
    }
    // 交换两个集合，离开后再碰才算新的一次
    const t = k.was; k.was = k.now; k.now = t
  }

  /** 两颗球相撞：一样重，沿连线方向交换速度。 */
  private clash(a: Ball, b: Ball) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), gap = this.ballR * 2 - d
    if (gap <= 0 || d === 0) return
    const nx = dx / d, ny = dy / d, v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
    a.x -= nx * gap / 2; a.y -= ny * gap / 2; b.x += nx * gap / 2; b.y += ny * gap / 2
    if (v <= 0) return
    const j = v * (1 + BALL_E) / 2
    a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny
    if (v > REST_SPEED) this.events.push({ type: 'hit', id: 'wall', speed: v, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ball: 0 })
  }

  private random() { return (this.seed = (this.seed * 48271) % 2147483647) / 2147483647 }

  private report(type: PhysicsEvent['type'], id: string, speed: number) {
    const b = this.balls[this.i]!, k = this.contact[this.i]!
    if (!k.was.has(id) && !k.now.has(id)) this.events.push({ type, id, speed, x: b.x, y: b.y, ball: this.i })
    k.now.add(id)
  }

  private moveFlipper(f: Flipper) {
    const dir = Math.sign(f.up - f.rest)
    const goal = f.held ? f.up : f.rest
    const way = f.held ? dir : -dir
    if (f.angle === goal) { f.omega = 0; return }
    const t = this.tuning
    const limit = f.held ? t.flipperMax : t.flipperMax * 0.7
    f.omega += way * (f.held ? t.flipperAccel : t.flipperReturn) * STEP
    if (f.omega * way > limit) f.omega = way * limit
    f.angle += f.omega * STEP
    if ((f.angle - goal) * way >= 0) f.angle = goal // omega 留到下一步清零，这一步仍能推球
  }

  private collide(b: Ball, c: Collider) {
    let px: number, py: number, r: number
    if (c.kind === 'seg') {
      const ex = c.bx - c.ax, ey = c.by - c.ay
      const t = Math.max(0, Math.min(1, ((b.x - c.ax) * ex + (b.y - c.ay) * ey) / (ex * ex + ey * ey)))
      px = c.ax + ex * t; py = c.ay + ey * t; r = c.r
    } else if (c.kind === 'arc') {
      const a = Math.atan2(b.y - c.cy, b.x - c.cx)
      const k = Math.max(c.a0, Math.min(c.a1, a < -Math.PI / 2 ? a + Math.PI * 2 : a))
      px = c.cx + Math.cos(k) * c.R; py = c.cy + Math.sin(k) * c.R; r = c.r
    } else { px = c.x; py = c.y; r = c.R }
    const dx = b.x - px, dy = b.y - py, reach = r + this.ballR
    const d2 = dx * dx + dy * dy
    if (d2 >= reach * reach || d2 === 0) return
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d
    if (c.kind === 'seg' && c.oneWay && (ny < 0 || b.vx * nx + b.vy * ny >= 0)) return
    const impact = this.resolve(b, nx, ny, reach - d, 0, 0, c.mat.e, c.mat.falloff, c.mat.mu)
    if (c.kick && impact > (c.kickMin ?? 0)) {
      // 力道和方向略有变化，避免球在两个弹射件之间无限循环
      const kick = c.kick * (0.88 + 0.24 * this.random()), turn = (this.random() - 0.5) * 0.24
      const kx = nx - ny * turn, ky = ny + nx * turn
      const add = kick - (b.vx * nx + b.vy * ny)
      if (add > 0) { b.vx += add * kx; b.vy += add * ky }
    }
    if (impact > REST_SPEED || c.id) this.report('hit', c.id ?? 'wall', impact)
  }

  private hitFlipper(b: Ball, f: Flipper) {
    const ux = Math.cos(f.angle), uy = Math.sin(f.angle)
    const dx = b.x - f.x, dy = b.y - f.y
    const u = dx * ux + dy * uy, v = -dx * uy + dy * ux
    const top = v >= 0 ? 1 : -1
    // 两端半径不同，侧面法线略朝尖端倾斜
    const k = (f.r0 - f.r1) / f.len, q = Math.sqrt(1 - k * k)
    const along = u - (Math.abs(v) * k) / q
    let nu: number, nv: number, dist: number
    if (along > 0 && along < f.len) {
      nu = k; nv = q * top; dist = u * k + Math.abs(v) * q - f.r0
    } else {
      const end = along <= 0 ? 0 : f.len, r = along <= 0 ? f.r0 : f.r1
      const h = Math.hypot(u - end, v) || 1e-9
      nu = (u - end) / h; nv = v / h; dist = h - r
    }
    if (dist >= this.ballR) return
    const nx = nu * ux - nv * uy, ny = nu * uy + nv * ux
    const cx = dx - nx * this.ballR, cy = dy - ny * this.ballR
    const impact = this.resolve(b, nx, ny, this.ballR - dist, -f.omega * cy, f.omega * cx, this.tuning.flipperE, 0.015, 0.25)
    if (impact > REST_SPEED) this.report('flipper', f.side, impact)
  }

  /** 推出重叠并交换冲量，返回撞击前的法向速度。sx、sy 是接触点表面的速度。 */
  private resolve(b: Ball, nx: number, ny: number, depth: number, sx: number, sy: number, e: number, falloff: number, mu: number) {
    const r = this.ballR
    b.x += nx * depth; b.y += ny * depth
    const rx = b.vx + b.spin * r * ny - sx, ry = b.vy - b.spin * r * nx - sy
    const vn = rx * nx + ry * ny
    if (vn >= 0) return 0
    const bounce = -vn < REST_SPEED ? 0 : e / (1 + falloff * -vn)
    const jn = -(1 + bounce) * vn
    const tx = -ny, ty = nx
    const vt = rx * tx + ry * ty
    const grip = mu * jn
    const jt = Math.max(-grip, Math.min(grip, -vt / (1 + 1 / INERTIA)))
    b.vx += jn * nx + jt * tx
    b.vy += jn * ny + jt * ty
    b.spin -= jt / (INERTIA * r)
    return -vn
  }
}
