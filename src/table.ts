// 桌面布局。单位：桌宽 10，1 单位约 51 毫米；x 向右，y 指向桌子远端。
import type { Collider, FlipperSpec, Material, Sensor } from './physics'

export const BALL_R = 0.265
export const FIELD_W = 9.2 // 右侧 9.2～10 是发射道
export const TABLE_W = 10
export const TABLE_H = 20
export const DRAIN_Y = 0.6
export const LAUNCH = { x: 9.6, y: 1 + BALL_R }

export const STEEL: Material = { e: 0.45, falloff: 0.012, mu: 0.05 }
export const RUBBER: Material = { e: 0.75, falloff: 0.02, mu: 0.2 }

const DEG = Math.PI / 180
const mx = (x: number) => FIELD_W - x

const leftFlipper: FlipperSpec = {
  side: 'left', x: 2.64, y: 3.2, len: 1.73, r0: 0.21, r1: 0.13, rest: -28 * DEG, up: 27 * DEG,
}
export const FLIPPERS: FlipperSpec[] = [
  leftFlipper,
  { ...leftFlipper, side: 'right', x: mx(leftFlipper.x), rest: Math.PI - leftFlipper.rest, up: Math.PI - leftFlipper.up },
]

export const BUMPERS = [
  { id: 'bumper-0', x: 2.75, y: 14.6, R: 0.62 },
  { id: 'bumper-1', x: 6.45, y: 14.6, R: 0.62 },
  { id: 'bumper-2', x: 4.6, y: 13.6, R: 0.62 },
]

export const TARGETS = [
  { id: 'star-0', x: 0.75, y0: 9.95, y1: 10.65 },
  { id: 'star-1', x: 0.75, y0: 10.85, y1: 11.55 },
  { id: 'star-2', x: 0.75, y0: 11.75, y1: 12.45 },
  { id: 'star-3', x: mx(0.75), y0: 9.95, y1: 10.65 },
  { id: 'star-4', x: mx(0.75), y0: 10.85, y1: 11.55 },
  { id: 'star-5', x: mx(0.75), y0: 11.75, y1: 12.45 },
]

// 左上角的挡柱：发射的球撞上它，弹向三道门。它的位置和弹性决定多大力度落进哪道门，挪了要重量 AIM
export const STOP = { x: 1.23, y: 17.7, R: 0.35 }
const STOP_MAT: Material = { e: 0.263, falloff: 0, mu: 0.2 }
/** 四根柱子隔出三道门。柱子弹性要低，否则球在柱顶乱弹，力度和落点对不上。 */
export const LANE_X = [2.65, 3.95, 5.25, 6.55]
const POST_MAT: Material = { e: 0.15, falloff: 0.02, mu: 0.2 }
export const GATE_Y = 17
export const GATES: Sensor[] = [0, 1, 2].map((i) => ({ id: `gate-${i}`, x: (LANE_X[i]! + LANE_X[i + 1]!) / 2, y: GATE_Y, R: 0.35 }))
/** 蓄到多少会先落进第几道门，0 到 1。再往上就飞过头了。 */
export const AIM = [[0, 0.28], [0.31, 0.55], [0.6, 0.79]] as const
/** 北斗的连线，两头是第几颗星。 */
export const LINKS: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6], [5, 7]]
// 地面上的两颗星，球滚过就亮，正对挡板最自然的出手方向
export const LANES: Sensor[] = [3.35, 5.85].map((x, i) => ({ id: `star-${6 + i}`, x, y: 11.5, R: 0.5 }))
// 会动的星：从自己的位置向左右各走多远，一个来回几秒
export const SLIDE = { reach: 1.1, seconds: 5 }
// 流星：从一侧上方斜着飞到另一侧下方，R 是离多近算打中
export const METEOR = { x0: 0.9, y0: 12.9, x1: FIELD_W - 0.9, y1: 9.3, seconds: 3.4, R: 0.7 }
// 第九颗星的位置。八颗都亮了才会接住球
export const HOME: Sensor = { id: 'home', x: 4.6, y: 8.6, R: 0.42 }
// 侧道里的回弹器，用过一次要等它充能
export const KICKBACKS: Sensor[] = [
  { id: 'kickback-0', x: 0.33, y: 3, R: 0.4 },
  { id: 'kickback-1', x: mx(0.33), y: 3, R: 0.4 },
]
export const SENSORS = [...LANES, HOME, ...KICKBACKS, ...GATES]
export const STAR_IDS = [...TARGETS.map((t) => t.id), ...LANES.map((s) => s.id)]
/** 打中每颗星时球心该到的位置，靶子要让出球的半径和靶子的厚度。瞄准和标记都用它。 */
export const STAR_AT = [...TARGETS.map((t, i) => ({ x: t.x + (i < 3 ? 1 : -1) * (BALL_R + 0.08), y: (t.y0 + t.y1) / 2 })), ...LANES.map(({ x, y }) => ({ x, y }))]

// 以下是左半边的形状，右边镜像。碰撞、模型、玩法图都用这几份
export const LEDGE = [[0, 9], [0.75, 9.8], [0.75, 12.6], [0, 13.4]] as const // 侧面凸台，斜面把贴墙下落的球推回场内
export const RAILS = [[[0.68, 6.4], [0.68, 4.46]], [[0.68, 4.4], [2.6, 3.4]]] as const // 出球道与回球道的隔条，尾端和落下的挡板顶面齐平
export const SLING = [[1.9, 6.3], [1.9, 5], [3, 4.4]] as const // 弹弓，第一点到第三点是会弹球的长边

function build(): Collider[] {
  const out: Collider[] = []
  const seg = (ax: number, ay: number, bx: number, by: number, r = 0, mat = STEEL, extra: object = {}) =>
    out.push({ kind: 'seg', ax, ay, bx, by, r, mat, ...extra })

  // 外框：两侧直墙和顶部半圆
  seg(0, -2, 0, 15)
  seg(TABLE_W, -2, TABLE_W, 15)
  out.push({ kind: 'arc', cx: 5, cy: 15, R: 5, a0: 0, a1: Math.PI, r: 0, mat: STEEL })

  // 发射道：隔墙、底座、只许向上通过的门
  seg(FIELD_W, -2, FIELD_W, 14, 0.05)
  seg(FIELD_W, 1, TABLE_W, 1)
  seg(FIELD_W, 14, TABLE_W, 14.7, 0, STEEL, { oneWay: true })

  for (const m of [(x: number) => x, mx]) {
    const side = m(0) === 0 ? 'left' : 'right', [p, q, r] = SLING
    for (let i = LEDGE.length - 1; i > 0; i--) seg(m(LEDGE[i]![0]), LEDGE[i]![1], m(LEDGE[i - 1]![0]), LEDGE[i - 1]![1])
    for (const [a, b] of RAILS) seg(m(a[0]), a[1], m(b[0]), b[1], 0.06)
    seg(m(p[0]), p[1], m(q[0]), q[1], 0.1, RUBBER)
    seg(m(q[0]), q[1], m(r[0]), r[1], 0.1, RUBBER)
    seg(m(p[0]), p[1], m(r[0]), r[1], 0.1, RUBBER, { id: `sling-${side}`, kick: 11, kickMin: 5 })
  }

  out.push({ kind: 'circle', ...STOP, mat: STOP_MAT })
  for (const b of BUMPERS) out.push({ kind: 'circle', x: b.x, y: b.y, R: b.R, mat: RUBBER, id: b.id, kick: 17, kickMin: 1 })
  for (const t of TARGETS) seg(t.x, t.y0, t.x, t.y1, 0.08, RUBBER, { id: t.id })
  for (const x of LANE_X) seg(x, 16.6, x, 17.4, 0.1, POST_MAT)
  return out
}

export const COLLIDERS = build()
