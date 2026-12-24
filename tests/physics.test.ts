import { describe, expect, it } from 'vitest'
import { STEP, World } from '../src/physics'
import { BALL_R, COLLIDERS, DRAIN_Y, FLIPPERS, LAUNCH, RUBBER, SENSORS, STAR_IDS } from '../src/table'

const world = (colliders = COLLIDERS) => new World(colliders, FLIPPERS, SENSORS, BALL_R)
const put = (w: World, x: number, y: number, vx = 0, vy = 0) => Object.assign(w.ball, { x, y, vx, vy, spin: 0 })
const speed = (w: World) => Math.hypot(w.ball.vx, w.ball.vy)
const run = (w: World, seconds: number, each?: () => boolean | void) => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) { w.step(); if (each?.()) return true }
  return false
}

describe('挡板', () => {
  it('45 毫秒内抬到顶，松开后回到原位', () => {
    const w = world(); put(w, 5, 18)
    const f = w.flippers[0]!
    w.hold('left', true); run(w, 0.045)
    expect(f.angle).toBeCloseTo(f.up, 5)
    w.hold('left', false); run(w, 0.12)
    expect(f.angle).toBeCloseTo(f.rest, 5)
  })

  // 球顺着落下的挡板滚，滚到不同位置时击球
  const shoot = (side: 'left' | 'right', along: number, roll = 4) => {
    const w = world(); const f = w.flippers[side === 'left' ? 0 : 1]!
    const nx = -Math.sin(f.rest) * (side === 'left' ? 1 : -1), ny = Math.abs(Math.cos(f.rest))
    const gap = f.r0 + (f.r1 - f.r0) * along + BALL_R + 0.002
    put(w, f.x + Math.cos(f.rest) * f.len * along + nx * gap, f.y + Math.sin(f.rest) * f.len * along + ny * gap)
    w.ball.vx = Math.cos(f.rest) * roll; w.ball.vy = Math.sin(f.rest) * roll
    w.hold(side, true)
    let left = false
    run(w, 0.3, () => (left = w.ball.y > 5.2))
    return { left, angle: Math.atan2(w.ball.vy, w.ball.vx) * 180 / Math.PI, w }
  }

  // 尖端的球更早离开挡板，所以打向对侧；靠近根部的球打向正上方
  it('击球点越靠近尖端，左挡板出球越偏右，可瞄准范围不小于 25 度', () => {
    const shots = [0.3, 0.45, 0.6, 0.75, 0.9, 1].map((a) => shoot('left', a))
    expect(shots.every((s) => s.left)).toBe(true)
    const angles = shots.map((s) => s.angle)
    for (let i = 1; i < angles.length; i++) expect(angles[i]!).toBeLessThan(angles[i - 1]!)
    expect(angles[0]! - angles.at(-1)!).toBeGreaterThan(25)
  })

  it('每颗星和归位处都能直接瞄准，不靠反弹碰运气', () => {
    const reached = new Set<string>()
    for (const side of ['left', 'right'] as const) for (let roll = 1; roll <= 9; roll += 1) for (let along = 0.25; along <= 1.05; along += 0.01) {
      const { w, left } = shoot(side, along, roll)
      if (!left) continue
      w.events.length = 0
      run(w, 1.2, () => w.events.some((e) => e.type === 'hit'))
      for (const e of w.events) reached.add(e.id)
    }
    expect([...STAR_IDS, 'home'].filter((id) => !reached.has(id))).toEqual([])
  })

  it('左右两边对称', () => {
    const l = shoot('left', 0.7).angle, r = shoot('right', 0.7).angle
    expect(l + r).toBeCloseTo(180, 0)
  })

  it('一击能打到桌子顶部', () => {
    const { w } = shoot('left', 0.8)
    expect(run(w, 2, () => w.ball.y > 16)).toBe(true)
  })

  it('抬住挡板能把滚下来的球停住', () => {
    const w = world(); put(w, 1.4, 5.5, 0, -3)
    w.hold('left', true)
    run(w, 4)
    expect(speed(w)).toBeLessThan(0.2)
    expect(w.ball.y).toBeGreaterThan(3)
  })
})

describe('碰撞', () => {
  it('以最高速度朝任意方向打，球都不会穿出桌面', () => {
    for (let i = 0; i < 180; i++) {
      const w = world(); const a = (i / 180) * Math.PI * 2
      put(w, 4.6, 8.5, Math.cos(a) * 80, Math.sin(a) * 80)
      w.hold(i % 2 ? 'left' : 'right', true)
      run(w, 1.5, () => {
        const { x, y } = w.ball
        if (y < DRAIN_Y) return true
        expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(10); expect(y).toBeLessThan(20)
        if (y > 15) expect(Math.hypot(x - 5, y - 15)).toBeLessThan(5)
      })
    }
  })

  it('球高速撞向正在抬起的挡板也不会穿过去', () => {
    for (let delay = 0; delay < 50; delay += 2) {
      const w = world(); put(w, 3.7, 6, 0, -78)
      run(w, delay / 1000); w.hold('left', true)
      const f = w.flippers[0]!
      run(w, 0.05, () => {
        const c = Math.cos(f.angle), s = Math.sin(f.angle), dx = w.ball.x - f.x, dy = w.ball.y - f.y
        const along = dx * c + dy * s
        if (along > 0 && along < f.len) expect(-dx * s + dy * c).toBeGreaterThan(0)
      })
    }
  })

  it('没有主动弹力时，球的能量不会增加', () => {
    const passive = COLLIDERS.map((c) => ({ ...c, kick: undefined }))
    const w = world(passive); put(w, 4.6, 9, 25, 30)
    const energy = () => 0.5 * speed(w) ** 2 + 0.2 * (w.ball.spin * BALL_R) ** 2 + w.tuning.gravity * w.ball.y
    let last = energy()
    run(w, 3, () => {
      if (w.ball.y < DRAIN_Y) return true
      const e = energy()
      expect(e).toBeLessThan(last + 0.2); last = e
    })
    expect(last).toBeLessThan(0.5 * (25 ** 2 + 30 ** 2) + w.tuning.gravity * 9)
  })

  it('弹力柱把慢球弹开并报告一次碰撞', () => {
    const w = new World([{ kind: 'circle', x: 5, y: 5, R: 0.6, mat: RUBBER, id: 'b', kick: 25, kickMin: 1 }], [], [], BALL_R)
    put(w, 5, 7, 0, -5); run(w, 0.4)
    expect(w.ball.vy).toBeGreaterThan(15)
    expect(w.events.filter((e) => e.id === 'b')).toHaveLength(1)
  })

  it('经过感应区只报告一次', () => {
    const w = new World([], [], [{ id: 's', x: 5, y: 5, R: 0.4 }], BALL_R)
    put(w, 5, 7, 0, -5); run(w, 1)
    expect(w.events.filter((e) => e.id === 's')).toHaveLength(1)
  })
})

describe('发射道', () => {
  it('能向上穿过单向门，之后落不回发射道', () => {
    const w = world(); put(w, LAUNCH.x, LAUNCH.y, 0, 34)
    expect(run(w, 3, () => w.ball.y > 15.2)).toBe(true)
    let back = false
    run(w, 8, () => { back ||= w.ball.x > 9.25 && w.ball.y < 13.8; return w.ball.y < DRAIN_Y })
    expect(back).toBe(false)
  })
  it('力气不够时落回底座，可以重发', () => {
    const w = world(); put(w, LAUNCH.x, LAUNCH.y, 0, 14); run(w, 5)
    expect(w.ball.x).toBeGreaterThan(9.2)
    expect(w.ball.y).toBeCloseTo(LAUNCH.y, 1)
    expect(speed(w)).toBeLessThan(0.2)
  })
})

it('画面帧率不同，物理结果相同', () => {
  const play = (frame: number) => {
    const w = world(); put(w, 4, 10, 6, 12)
    for (let t = 0; t < 1.2 - 1e-9; t += frame) w.advance(frame)
    return w.ball
  }
  const a = play(1 / 120), b = play(1 / 30)
  expect(a.x).toBeCloseTo(b.x, 6); expect(a.y).toBeCloseTo(b.y, 6)
  expect(a.x).not.toBeCloseTo(4, 1)
})
