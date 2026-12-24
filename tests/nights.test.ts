// 每一夜的新玩法：双球、会动的星、流星
import { describe, expect, it } from 'vitest'
import { Game, type GameEvent, RULES, twist } from '../src/game'
import { BALL_R, HOME, LANES, STAR_IDS, TARGETS } from '../src/table'

const put = (g: Game, x: number, y: number, vx = 0, vy = 0, i = 0) => Object.assign(g.world.balls[i]!, { x, y, vx, vy, spin: 0 })
/** 从上一夜归位，真的走进第 n 夜。 */
const enter = (n: number) => {
  const g = new Game(); g.press('plunge'); g.advance(0.3); g.release('plunge'); g.advance(0.05)
  g.night = n - 1; g.lit.fill(true); put(g, HOME.x, HOME.y + 0.8, 0, -8); g.advance(0.15); g.offer = null; g.advance(RULES.homeSeconds + 0.05)
  expect(g.night).toBe(n); g.take(); return g
}
/** 每小段把球放回场内空处，只让时间过去，直到 until 成立。 */
const wait = (g: Game, seconds: number, until: (g: Game) => boolean = () => false, step = 0.02) => {
  const seen: GameEvent[] = []; for (let t = 0; t < seconds && !until(g); t += step) { g.world.balls.forEach((_, i) => put(g, 4.2 + i * 0.8, 6.6, 0, 0, i)); g.advance(step); seen.push(...g.take()) } return seen
}
const drop = (g: Game, i: number) => { put(g, 4.6, 0.9, 0, -20, i); g.advance(0.03) }

it('第一夜没有花样，二到四夜各教一样，之后混着来', () => {
  const kinds = (n: number) => { const t = twist(n); return [t.twin && '双球', t.slide > 0 && '会动', t.meteor && '流星'].filter(Boolean) }
  expect([1, 2, 3, 4].map(kinds)).toEqual([[], ['双球'], ['会动'], ['流星']])
  for (const n of [5, 6, 7, 8, 30]) expect(kinds(n).length).toBeGreaterThan(1)
})

describe('双球', () => {
  it('第二颗从中央升起；掉一颗不扣球，剩下那颗接着打；两颗都掉才扣', () => {
    const g = enter(2); expect(g.world.balls).toHaveLength(1)
    expect(wait(g, 5, (g) => g.world.balls.length > 1).some((e) => e.type === 'twin')).toBe(true)
    for (const gone of [0, 1]) {
      if (g.world.balls.length < 2) wait(g, 5, (g) => g.world.balls.length > 1)
      g.saveLeft = 0; g.balls = 3; put(g, 4.6, 9.8, 0, 0, 1 - gone); drop(g, gone)
      expect([g.phase, g.balls, g.world.balls.length]).toEqual(['live', 3, 1]); expect(g.world.ball.y).toBeGreaterThan(9)
      expect(g.take().map((e) => e.type)).toContain('drop')
      drop(g, 0); expect([g.phase, g.balls]).toEqual(['ready', 2]); g.advance(RULES.settle)
      g.press('plunge'); g.advance(0.3); g.release('plunge'); g.advance(1)
    }
  })
  it('两颗都能点星、能归位；归位后只留一颗', () => {
    const g = enter(2); wait(g, 5, (g) => g.world.balls.length > 1)
    const t = TARGETS[4]!; put(g, 4.6, 6.6); put(g, t.x - 0.6, (t.y0 + t.y1) / 2, 20, 0, 1); g.advance(0.03); expect(g.lit[4]).toBe(true)
    g.lit.fill(true); put(g, 2.4, 9); put(g, HOME.x, HOME.y + 0.6, 0, -8, 1); g.advance(0.1)
    expect([g.phase, g.world.balls.length]).toEqual(['home', 1]); expect(g.world.ball).toMatchObject({ x: HOME.x, y: HOME.y })
  })
  it('两颗球相撞会弹开，不会叠在一起；能量不会变多', () => {
    const g = enter(2); wait(g, 5, (g) => g.world.balls.length > 1)
    put(g, 4, 7, 12, 0); put(g, 5.2, 7.1, -12, 0, 1); let near = 9
    for (let i = 0; i < 60; i++) { g.advance(0.002); const [a, b] = g.world.balls; near = Math.min(near, Math.hypot(a!.x - b!.x, a!.y - b!.y)) }
    const [a, b] = g.world.balls; expect(near).toBeGreaterThan(BALL_R * 2 - 0.06); expect(a!.vx).toBeLessThan(0); expect(b!.vx).toBeGreaterThan(0); expect(a!.vx ** 2 + b!.vx ** 2).toBeLessThan(289)
  })
})

describe('会动的星', () => {
  const lane = (g: Game, i: number) => g.world.sensors.find((s) => s.id === `star-${6 + i}`)!
  it('左右来回，不碰墙也不碰另一颗；别的夜停在原位', () => {
    const still = enter(2), g = enter(3); wait(still, 3); expect(lane(still, 0).x).toBeCloseTo(LANES[0]!.x, 5)
    let low = 9, high = 0, jump = 0, was = lane(g, 0).x
    for (let t = 0; t < 14; t += 0.02) { wait(g, 0.01); const x = lane(g, 0).x; jump = Math.max(jump, Math.abs(x - was)); was = x; low = Math.min(low, x); high = Math.max(high, x); expect(lane(g, 1).x - x).toBeGreaterThan(1.1) }
    expect(high - low).toBeGreaterThan(1.8); expect(low).toBeGreaterThan(1.8); expect(jump).toBeLessThan(0.05); expect(lane(g, 1).x).toBeCloseTo(LANES[1]!.x, 5)
  })
  it('打中它现在的位置才算，原来的空位不算', () => {
    const g = enter(3); wait(g, 20, (g) => Math.abs(lane(g, 0).x - LANES[0]!.x) > 0.9)
    const from = LANES[0]!.x, to = lane(g, 0).x; put(g, from + (from - to) * 0.1, 11.5); g.advance(0.004); expect(g.lit[6]).toBe(false)
    put(g, to, 11.5); g.advance(0.004); expect(g.lit[6]).toBe(true)
  })
  it('辅助瞄准按球到达时它会在哪里来帮', () => {
    let hit = 0
    for (let k = 0; k < 12; k++) {
      const g = enter(3); g.lit = STAR_IDS.map((_, i) => i !== 6); wait(g, 1 + k * 0.4); g.lit[0] = false // 不是最后一颗，用平常的角度
      const s = lane(g, 0), a = Math.atan2(s.y - 4.5, s.x - 5) + 0.05; put(g, 5, 4.5, Math.cos(a) * 40, Math.sin(a) * 40); g.advance(0.25); if (g.lit[6]) hit++
    }
    expect(hit).toBeGreaterThanOrEqual(11)
  })
})

describe('流星', () => {
  it('隔一会儿飞过一颗，自己飞走；没有流星的夜不出现', () => {
    const g = enter(4); expect(wait(g, 8, (g) => !!g.meteor).some((e) => e.type === 'meteor')).toBe(true)
    const x0 = g.meteor!.x; wait(g, 1); expect(Math.abs(g.meteor!.x - x0)).toBeGreaterThan(1.5)
    wait(g, 6, (g) => !g.meteor); expect(g.meteor).toBe(null); wait(g, 15, (g) => !!g.meteor); expect(g.meteor!.x < 4.6).toBe(x0 > 4.6) // 下一颗从另一边来
    for (const n of [2, 3]) expect(wait(enter(n), 20).some((e) => e.type === 'meteor')).toBe(false)
  })
  it('打中加分，还帮你点亮一颗星；只剩一颗时点亮它就能归位；全亮后只加分', () => {
    const strike = (lit: number) => { const g = enter(4); wait(g, 8, (g) => !!g.meteor); wait(g, 0.6); g.lit = STAR_IDS.map((_, i) => i < lit); g.score = 0; put(g, g.meteor!.x, g.meteor!.y); g.advance(0.004); return { g, e: g.take() } }
    const a = strike(3); expect(a.g.count).toBe(4); expect(a.g.score).toBe(RULES.wish * 4); expect(a.g.meteor).toBe(null)
    const w = a.e.find((e) => e.type === 'wish')!; expect(a.g.lit[w.index!]).toBe(true)
    const b = strike(7); expect(b.g.open).toBe(true); expect(b.e.map((e) => e.type)).toContain('open')
    const c = strike(8); expect(c.g.score).toBe(RULES.wish * 4); expect(c.e.map((e) => e.type)).not.toContain('open')
  })
  it('换夜和重开时收走', () => {
    const g = enter(4); wait(g, 8, (g) => !!g.meteor); g.restart(); expect(g.meteor).toBe(null)
  })
})
