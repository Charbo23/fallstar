import { playGame } from './players'
import { describe, expect, it } from 'vitest'
import { Game, pace, RULES } from '../src/game'
import { BALL_R, BUMPERS, HOME, LAUNCH, STAR_IDS, TARGETS } from '../src/table'

const put = (g: Game, x: number, y: number, vx = 0, vy = 0) => Object.assign(g.world.ball, { x, y, vx, vy, spin: 0 })
const launch = (g: Game) => { g.advance(RULES.settle); g.press('plunge'); g.advance(0.5); g.release('plunge'); g.advance(0.1) }
const hitStar = (g: Game, i: number) => { const t = TARGETS[i]!; put(g, t.x + (i < 3 ? 0.6 : -0.6), (t.y0 + t.y1) / 2, i < 3 ? -20 : 20, 0); g.advance(0.03) }
const drain = (g: Game) => { put(g, 4.6, 1.5, 0, -10); g.advance(0.2) }

describe('发射', () => {
  it('点一下就能把球送进场内，按得越久越快', () => {
    const speeds = [0.02, 0.4, 1.5].map((hold) => {
      const g = new Game(); g.press('plunge'); g.advance(hold); g.release('plunge'); g.advance(0.001)
      expect(g.phase).toBe('live')
      return g.world.ball.vy
    })
    expect(speeds[0]!).toBeLessThan(speeds[1]!); expect(speeds[1]!).toBeLessThan(speeds[2]!)
    const g = new Game(); g.press('plunge'); g.advance(0.02); g.release('plunge'); g.advance(2)
    expect(g.world.ball.x).toBeLessThan(9.2)
  })
  // 真机试玩后定的：蓄力时挡板不动，挡板键也不会触发发射
  it('蓄力只动发射杆，挡板键只动挡板', () => {
    const g = new Game(); g.press('plunge'); g.advance(0.3)
    expect(g.charge).toBeGreaterThan(0); expect(g.world.flippers.some((f) => f.held)).toBe(false)
    const h = new Game(); h.press('right'); h.advance(0.3)
    expect(h.charge).toBe(0); expect(h.world.flippers[1]!.held).toBe(true)
    h.release('right'); h.advance(0.01); expect(h.phase).toBe('ready')
  })
})

describe('误发', () => {
  const lost = () => { const g = new Game(); launch(g); drain(g); expect(g.phase).toBe('ready'); return g }
  /** 每 gap 秒拍一下，每下按 0.06 秒，拍 seconds 秒。 */
  const mash = (g: Game, gap: number, seconds: number) => { for (let t = 0; t < seconds; t += gap) { g.press('plunge'); g.advance(0.06); g.release('plunge'); g.advance(gap - 0.06) } }
  it('掉球后还在连拍，刚换的球一秒多内不会被发出去；过了这阵子，点一下照样能发', () => {
    for (const gap of [0.12, 0.18, 0.25, 0.33]) { const g = lost(); mash(g, gap, RULES.hastySeconds - 0.2 - gap); expect([g.phase, g.charge], `每 ${gap} 秒一下`).toEqual(['ready', 0]); g.advance(0.3); mash(g, gap, gap); expect(g.phase, `每 ${gap} 秒一下`).toBe('live') }
  })
  it('掉球前就按着没松的，一直不算；松开再按才算', () => {
    const g = new Game(); launch(g); g.press('plunge'); drain(g); g.advance(2); expect([g.phase, g.charge]).toEqual(['ready', 0]); g.release('plunge'); expect(g.phase).toBe('ready')
    g.press('plunge'); g.advance(0.3); expect(g.charge).toBeGreaterThan(0.2); g.release('plunge'); expect(g.phase).toBe('live')
  })
  it('球就位以后按下的，按着不用松，到了半秒自己开始蓄力，松手就发', () => {
    for (const at of [0, 0.1, 0.25]) {
      const g = lost(); g.advance(at); expect(g.armed).toBe(false); g.press('plunge'); while (!g.armed) { expect(g.charge).toBe(0); g.advance(0.004) }
      g.advance(RULES.chargeSeconds / 2); expect(g.charge).toBeGreaterThan(0.45); expect(g.charge).toBeLessThan(0.55); g.release('plunge'); expect(g.phase).toBe('live')
    }
  })
  it('正常发球不变慢：到半秒点一下就能发；第一颗球和重新开始都不用等', () => {
    const g = lost(); while (!g.armed) g.advance(0.004); g.press('plunge'); g.advance(0.04); g.release('plunge'); expect(g.phase).toBe('live')
    for (const h of [new Game(), (() => { const h = lost(); h.restart(); return h })()]) { h.press('plunge'); h.advance(0.04); h.release('plunge'); expect(h.phase).toBe('live') }
  })
})

describe('点星', () => {
  it('第一次撞亮给 500，重复撞给 100', () => {
    const g = new Game(); launch(g)
    hitStar(g, 1); expect(g.lit[1]).toBe(true); expect(g.score).toBe(RULES.star)
    hitStar(g, 1); expect(g.score).toBe(RULES.star + RULES.starAgain)
  })
  it('没点齐时球从归位处滚过不停；点齐后接住球，进入下一夜且分数翻倍', () => {
    const g = new Game(); launch(g)
    put(g, HOME.x, HOME.y + 0.8, 0, -8); g.advance(0.15)
    expect(g.phase).toBe('live')
    g.lit = STAR_IDS.map(() => true); g.score = 0
    put(g, HOME.x, HOME.y + 0.8, 0, -8); g.advance(0.15)
    expect(g.phase).toBe('home'); expect(g.score).toBe(RULES.home)
    g.offer = null; g.advance(RULES.homeSeconds + 0.05)
    expect(g.phase).toBe('live'); expect(g.night).toBe(2); expect(g.lit.some(Boolean)).toBe(false)
    const before = g.score; hitStar(g, 0); expect(g.score - before).toBe(RULES.star * 2)
  })
})

describe('连击', () => {
  const bump = (g: Game) => { const b = BUMPERS[2]!; put(g, b.x, b.y - b.R - BALL_R - 0.1, 0, 12); g.advance(0.02); put(g, 4.6, 10.4); return g.take().find((e) => e.type === 'bumper') }
  it('连着撞弹力柱，一下比一下多 50，到 8 下封顶；断开后从头算', () => {
    const g = new Game(); launch(g); g.take()
    const hits = Array.from({ length: 10 }, () => { const e = bump(g)!; g.advance(0.2); put(g, 4.6, 10.4); return [e.combo, e.points] })
    expect(hits).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 8, 8].map((n) => [n, 100 + (n - 1) * 50]))
    for (let t = 0; t < RULES.comboSeconds; t += 0.1) { put(g, 4.6, 10.4); g.advance(0.1) }
    g.take(); expect(bump(g)!.combo).toBe(1)
  })
})

describe('掉球', () => {
  it('刚发射就掉不扣球，之后掉一颗少一颗，三颗用完结束，可以重开', () => {
    const g = new Game(); launch(g)
    drain(g); expect(g.balls).toBe(3); expect(g.phase).toBe('ready'); expect(g.world.ball.x).toBeCloseTo(LAUNCH.x, 1)
    for (const left of [2, 1, 0]) {
      launch(g)
      for (let t = 0; t < pace(1).save + 1; t++) { put(g, 4.6, 9); g.advance(1 / 4); put(g, 4.6, 9); g.advance(3 / 4) }
      drain(g); expect(g.balls).toBe(left)
    }
    expect(g.phase).toBe('over')
    g.press('plunge'); g.advance(0.3); g.release('plunge'); expect(g.phase).toBe('over')
    g.restart(); expect([g.phase, g.balls, g.score, g.night]).toEqual(['ready', 3, 0, 1])
  })
  it('救球的时间第一夜 10 秒，逐夜变短，第六夜起都是 5 秒', () => {
    const after = (night: number) => { const g = new Game(); g.night = night; launch(g); return g.saveLeft }
    expect(after(1)).toBeCloseTo(10, 0) // 发射后已经过了 0.1 秒
    for (let n = 2; n <= 6; n++) expect(after(n), `第 ${n} 夜`).toBeLessThan(after(n - 1))
    for (const n of [6, 7, 20, 200]) expect(after(n), `第 ${n} 夜`).toBeCloseTo(5, 0)
  })
  it('过夜以后接着打，按新一夜的时间算', () => {
    const g = new Game(); g.night = 5; launch(g); g.lit.fill(true); put(g, 4.6, 9.3, 0, -8)
    for (let t = 0; t < 20 && g.night === 5; t += 0.01) { g.advance(0.01); if (g.pickable) { g.press('left'); g.release('left') } }
    expect(g.night).toBe(6); expect(g.saveLeft).toBeLessThanOrEqual(5 + (g.gifts.includes('guard') ? 8 : 0)); expect(g.saveLeft).toBeGreaterThan(4)
  })
  it('保球只有一次', () => {
    const g = new Game(); launch(g); drain(g); launch(g); drain(g)
    expect(g.balls).toBe(2)
  })
})

it('回弹把球稳稳送到同侧挡板上，不会又掉回侧道', () => {
  for (const x of [0.27, 0.3, 0.33, 0.36, 0.4]) for (const vy of [-6, -14, -24]) for (const side of [0, 1] as const) {
    const g = new Game(); launch(g); g.saveLeft = 0
    put(g, side ? 9.2 - x : x, 4.6, 0, vy)
    let arrived = false
    for (let t = 0; t < 4 && !arrived && g.phase === 'live'; t += 0.01) { g.advance(0.01); const b = g.world.ball, d = side ? 9.2 - b.x : b.x; arrived = d > 2.3 && d < 4.1 && b.y < 4.2 && Math.hypot(b.vx, b.vy) < 12 }
    expect(arrived, `x=${x} vy=${vy} 侧=${side}`).toBe(true)
  }
})

it('侧道回弹用过后要充能，充好才能再救', () => {
  const g = new Game(); launch(g)
  for (const [x, i] of [[0.33, 0], [8.87, 1]] as const) {
    put(g, x, 4, 0, -10); g.advance(0.1); expect(g.world.ball.vy).toBeGreaterThan(5); expect(g.kickbacks[i]).toBe(false)
    put(g, x, 4, 0, -10); g.advance(0.05); expect(g.world.ball.vy).toBeLessThan(0)
  }
  put(g, 4.6, 9); for (let t = 0; t < pace(1).recharge + 0.2; t += 0.1) { put(g, 4.6, 9); g.advance(0.1) }
  expect(g.kickbacks).toEqual([true, true])
})

describe('不靠运气', () => {
  // 从左挡板上方出手，方向相对正中目标偏几度
  const shot = (off: number, lit: number[] = [], wait = 0) => {
    const g = new Game(); launch(g); g.lit = STAR_IDS.map((_, i) => lit.includes(i))
    for (let t = 0; t < wait; t += 0.1) { put(g, 4.6, 7); g.advance(0.1) }
    const from = { x: 4, y: 4.4 }, t = TARGETS[4]!, speed = 45, dx = t.x - BALL_R - 0.08 - from.x, dy = (t.y0 + t.y1) / 2 - from.y
    const G = g.world.tuning.gravity, a = Math.atan((speed ** 2 - Math.sqrt(speed ** 4 - G * (G * dx * dx + 2 * dy * speed ** 2))) / (G * dx)) + off * Math.PI / 180
    put(g, from.x, from.y, Math.cos(a) * speed, Math.sin(a) * speed)
    let hit = -1
    for (let i = 0; i < 100 && hit < 0; i++) { g.advance(0.004); hit = g.take().find((e) => e.type === 'star' || e.type === 'star-again')?.index ?? -1 }
    return hit
  }
  it('差几度时帮一把，打中没亮的星；偏得多就不帮', () => {
    expect([shot(0), shot(3.5, [3, 5]), shot(-3.5, [3, 5])]).toEqual([4, 4, 4])
    expect(shot(16, [3, 5])).not.toBe(4)
  })
  it('只剩一颗星时多帮一点，等得越久帮得越多，但有上限', () => {
    // 先在场内空等几秒，再偏着打一球
    const last = (off: number, wait: number) => shot(off, [0, 1, 2, 3, 5, 6, 7], wait)
    expect([shot(10), last(10, 0), last(15, 0), last(15, 40), last(19, 40)].map((i) => i === 4)).toEqual([false, true, false, true, false])
  })
  it('点亮一颗星，回弹恢复；过一夜补一颗球，最多 3 颗', () => {
    const g = new Game(); launch(g); g.kickbacks = [false, false]; hitStar(g, 1); expect(g.kickbacks).toEqual([true, true])
    for (const [had, want] of [[1, 2], [3, 3]] as const) {
      g.night = 1
      g.balls = had; g.phase = 'live'; g.lit = STAR_IDS.map(() => true)
      put(g, HOME.x, HOME.y + 0.8, 0, -8); g.advance(0.15); g.offer = null; g.advance(RULES.homeSeconds + 0.05); expect(g.balls).toBe(want)
    }
  })
  it('越往后越快，但不会无限加快', () => {
    const g = new Game(), first = g.world.tuning.gravity
    const at = (n: number) => { g.restart(); g.night = n - 1; g.phase = 'live'; g.lit = STAR_IDS.map(() => true); put(g, HOME.x, HOME.y + 0.8, 0, -8); g.advance(0.15); g.offer = null; g.advance(RULES.homeSeconds + 0.05); return g.world.tuning.gravity }
    expect(at(2)).toBeGreaterThan(first); expect(at(40)).toBeLessThan(first * 1.4)
    g.restart(); expect(g.world.tuning.gravity).toBe(first)
  })
})

it('每次把球打出去都有一次击球反馈，力度按飞出去的速度算；没打中不会有', () => {
  const take = Game.prototype.take; let t = 0, touch = -9, shot = -9, away = 0, silent = 0, shots = 0, wasLow = false; const speeds: number[] = []
  Game.prototype.take = function () {
    const e = take.call(this), b = this.world.ball; t += 0.008
    for (const x of e) { if (x.type === 'flipper') touch = t; if ((x.type as string) === 'shot') { shot = t; shots++; speeds.push(x.speed!) } }
    const up = b.x < 9.2 && b.y > 4.6 && b.vy > 14 && t - touch < 0.2 // 刚被挡板打上来，发射道里的不算
    if (up && wasLow) { away++; if (t - shot > 0.25) silent++ }
    wasLow = b.y <= 4.6; return e
  }
  try { for (let s = 1; s < 5; s++) playGame('高手', s * 7919 + 1, 60) } finally { Game.prototype.take = take }
  expect(away).toBeGreaterThan(20); expect(silent).toBe(0); expect(shots).toBeLessThan(away * 1.6); expect(Math.min(...speeds)).toBeGreaterThan(12)
})
