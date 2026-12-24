// 顶部三道门、瞄门发射、连星
import { describe, expect, it } from 'vitest'
import { Game, type GameEvent, parseRun, RULES } from '../src/game'
import { AIM, GATES, HOME, LANES, LINKS, STAR_IDS, TARGETS } from '../src/table'

const put = (g: Game, x: number, y: number, vx = 0, vy = 0) => Object.assign(g.world.ball, { x, y, vx, vy, spin: 0 })
const live = () => { const g = new Game(); g.press('plunge'); g.advance(0.2); g.release('plunge'); g.advance(0.05); put(g, 4.6, 9); g.advance(0.01); g.aim = -1; g.take(); return g }
const fall = (g: Game, i: number) => { put(g, GATES[i]!.x, 17.6, 0, -6); g.advance(0.12); const e = g.take(); put(g, 4.6, 9); return e }
const hit = (g: Game, i: number) => {
  if (i < 6) { const t = TARGETS[i]!; put(g, t.x + (i < 3 ? 0.6 : -0.6), (t.y0 + t.y1) / 2, i < 3 ? -20 : 20, 0); g.advance(0.03) } else { put(g, LANES[i - 6]!.x, 11.5); g.advance(0.004) }
  const e = g.take().find((e) => e.type === 'star'); put(g, 4.6, 9); return e
}
const tap = (g: Game, side: 'left' | 'right') => { g.press(side); g.advance(0.01); g.release(side) }
const types = (e: GameEvent[]) => e.map((x) => x.type)

describe('三道门', () => {
  it('落过哪道亮哪道；已经亮着的再过一次不加分', () => {
    const g = live(), e = fall(g, 1)
    expect(g.gates).toEqual([false, true, false]); expect(e.find((x) => x.type === 'gate')).toMatchObject({ index: 1, points: RULES.gate })
    const was = g.score; fall(g, 1); expect(g.score).toBe(was); expect(g.gates).toEqual([false, true, false])
  })
  it('按左挡板亮灯往左挪一格，按右挡板往右挪，到头从另一边出来；没有灯时按了不算', () => {
    const g = live(); tap(g, 'left'); expect(types(g.take())).not.toContain('shift')
    fall(g, 1); tap(g, 'left'); expect(g.gates).toEqual([true, false, false]); expect(types(g.take())).toContain('shift')
    tap(g, 'left'); expect(g.gates).toEqual([false, false, true])
    tap(g, 'right'); tap(g, 'right'); expect(g.gates).toEqual([false, true, false])
  })
  it('三道全亮，灯灭掉重新收集，得分加倍 20 秒；再集齐一次重新算 20 秒', () => {
    const g = live(); fall(g, 0); fall(g, 1); const e = fall(g, 2)
    expect(types(e)).toContain('double'); expect(g.gates).toEqual([false, false, false]); expect(g.doubleLeft).toBeCloseTo(RULES.doubleSeconds, 0)
    let was = g.score; hit(g, 1); expect(g.score - was).toBe(RULES.star * 2)
    for (let t = 0; t < 8; t += 0.1) { put(g, 4.6, 9); g.advance(0.1) }
    expect(g.doubleLeft).toBeLessThan(13); for (const i of [0, 1, 2]) fall(g, i); expect(g.doubleLeft).toBeGreaterThan(19)
    for (let t = 0; t < RULES.doubleSeconds + 0.5; t += 0.1) { put(g, 4.6, 9); g.advance(0.1) }
    expect(g.doubleLeft).toBe(0); was = g.score; hit(g, 4); expect(g.score - was).toBe(RULES.star)
  })
  it('亮着的门换球、过夜都留着，重新开始才清掉', () => {
    const g = live(); fall(g, 0); g.saveLeft = 0; put(g, 4.6, 1.5, 0, -10); g.advance(0.2); expect(g.phase).toBe('ready'); expect(g.gates[0]).toBe(true); g.advance(RULES.settle)
    g.press('plunge'); g.advance(0.3); g.release('plunge'); g.lit.fill(true); g.advance(0.05); put(g, HOME.x, HOME.y + 0.8, 0, -8); g.advance(0.15); g.offer = null; g.advance(RULES.homeSeconds + 0.1)
    expect(g.night).toBe(2); expect(g.gates[0]).toBe(true); g.restart(); expect(g.gates).toEqual([false, false, false]); expect(g.doubleLeft).toBe(0)
  })
})

describe('瞄门发射', () => {
  const shoot = (night: number, charge: number, aim?: number) => {
    const g = new Game(); g.resume({ v: 1, night, score: 1, balls: 3, lit: '00000000', spare: true }); if (aim !== undefined) g.aim = aim
    g.press('plunge'); g.advance(charge * RULES.chargeSeconds); g.release('plunge')
    const seen: GameEvent[] = []; for (let t = 0; t < 4; t += 0.01) { g.advance(0.01); seen.push(...g.take()); if (g.world.ball.x < 9.2 && g.world.ball.y < 14) break; if (seen.some((e) => e.type === 'gate' || e.type === 'aimed')) break }
    return { g, seen, first: seen.find((e) => e.type === 'gate' || e.type === 'aimed')?.index ?? -1 }
  }
  it('力度格子和真实落点对得上：每夜都一样，三道门都至少有一成多的力度能进，越往后越窄', () => {
    for (const night of [1, 2, 3, 4, 5, 6]) AIM.forEach(([a, b], i) => { for (let k = 0; k <= 6; k++) { const c = a + (b - a) * k / 6; expect(shoot(night, c, i).first, `第 ${night} 夜 力度 ${c.toFixed(3)}`).toBe(i) } })
    const wide = AIM.map(([a, b]) => b - a); for (const w of wide) expect(w).toBeGreaterThan(0.12); expect(wide[2]!).toBeLessThan(wide[0]!)
  })
  it('按到底会飞过头，不是捷径', () => { for (const night of [1, 6]) expect(shoot(night, 1.2).first).toBe(-1) })
  it('每次发射前有一道没亮的门在闪；先落进它，加分并点亮；落进别的不扣分，也不再闪', () => {
    const g = new Game(); expect(g.aim).toBeGreaterThanOrEqual(0)
    for (const i of [0, 1, 2]) {
      const [a, b] = AIM[i]!, r = shoot(1, (a + b) / 2, i); expect(r.seen.find((e) => e.type === 'aimed')).toMatchObject({ index: i, points: RULES.aimed[i] }); expect(r.g.gates[i]).toBe(true); expect(r.g.aim).toBe(-1)
      const miss = shoot(1, (a + b) / 2, (i + 1) % 3); expect(types(miss.seen)).not.toContain('aimed'); expect(miss.g.gates[i]).toBe(true); expect(miss.g.aim).toBe(-1)
    }
  })
  it('飞过头、从旁边落下去，就不再闪', () => { const g = new Game(); expect(g.aim).toBeGreaterThanOrEqual(0); g.press('plunge'); g.advance(1); g.release('plunge'); for (let t = 0; t < 4 && !(g.world.ball.x < 9 && g.world.ball.y < 13.9); t += 0.01) g.advance(0.01); expect(g.aim).toBe(-1) })
  it('闪的总是还没亮的那几道', () => {
    for (const gates of ['110', '101', '011', '100']) { const g = new Game(); g.resume({ v: 1, night: 1, score: 1, balls: 3, lit: '00000000', spare: true, gates }); expect(g.gates[g.aim]).toBe(false) }
  })
  it('难进的门给得多', () => { expect(RULES.aimed[0]!).toBeLessThan(RULES.aimed[1]!); expect(RULES.aimed[1]!).toBeLessThan(RULES.aimed[2]!) })
})

describe('连星', () => {
  it('打中闪的那颗，奖励一颗比一颗高；点亮别的不加也不断，闪的那颗接着等', () => {
    const g = live(); expect(g.next).toBe(-1)
    expect(hit(g, 0)).toMatchObject({ combo: 0, points: RULES.star }); expect(g.next).toBe(1)
    expect(hit(g, 1)).toMatchObject({ combo: 1, points: RULES.star + RULES.chain }); expect(g.next).toBe(2)
    expect(hit(g, 5)).toMatchObject({ combo: 0, points: RULES.star }); expect(g.next).toBe(2)
    expect(hit(g, 2)).toMatchObject({ combo: 2, points: RULES.star + RULES.chain * 2 }); expect(g.next).toBe(3)
  })
  it('八颗都能一路连下去：闪的总是还没亮的，全亮后不闪；进下一夜从头来', () => {
    for (let first = 0; first < 8; first++) {
      const g = live(); hit(g, first)
      for (let n = 1; n < 8; n++) { expect(g.lit[g.next]).toBe(false); expect(hit(g, g.next)).toMatchObject({ combo: n }) }
      expect(g.next).toBe(-1); put(g, HOME.x, HOME.y + 0.8, 0, -8); g.advance(0.15); g.offer = null; g.advance(RULES.homeSeconds + 0.05); expect([g.night, g.next]).toEqual([2, -1])
    }
  })
  it('连线和星图一致，每颗星都能连到', () => { for (const i of STAR_IDS.keys()) expect(LINKS.some((l) => l.includes(i))).toBe(true) })
})

describe('存档', () => {
  const old = '{"v":1,"night":3,"score":9000,"balls":2,"lit":"10100000","spare":true}'
  it('旧存档能接着用；新存档带上亮着的门', () => {
    const g = new Game(); g.resume(parseRun(old)!); expect([g.night, g.score, g.gates]).toEqual([3, 9000, [false, false, false]])
    g.gates = [true, false, true]; const r = parseRun(JSON.stringify(g.snapshot()))!; const h = new Game(); h.resume(r); expect(h.gates).toEqual([true, false, true])
  })
  it('门的记录不对就当整份没有', () => { for (const gates of ['111', '01', 3, 'abc']) expect(parseRun(JSON.stringify({ ...JSON.parse(old) as object, gates }))).toBe(null) })
})
