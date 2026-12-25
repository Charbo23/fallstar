// 过一夜，挑一个祝福
import { describe, expect, it } from 'vitest'
import { Game, type GiftId, GIFTS, parseRun, pace, RULES } from '../src/game'
import { HOME } from '../src/table'

const PICK = RULES.dealAt + RULES.dealSeconds + RULES.readSeconds + 0.02 // 归位后这么久才收按键
const put = (g: Game, x: number, y: number, vx = 0, vy = 0) => Object.assign(g.world.ball, { x, y, vx, vy, spin: 0 })
/** 打到归位，停在卡片出来之前。 */
const home = (g = new Game()) => { if (g.phase === 'ready') { g.press('plunge'); g.advance(0.3); g.release('plunge'); g.advance(0.05) } g.lit.fill(true); put(g, HOME.x, HOME.y + 0.8, 0, -8); g.advance(0.15); expect(g.phase).toBe('home'); g.take(); return g }
const tap = (g: Game, s: 'left' | 'right') => { g.press(s); g.advance(0.02); g.release(s) }
const withGift = (id: GiftId, night: number) => { const g = new Game(); g.resume({ v: 1, night, score: 1, balls: 3, lit: '00000000', spare: true, gifts: String(GIFTS.indexOf(id)) }); g.press('plunge'); g.advance(0.3); g.release('plunge'); g.advance(0.05); put(g, 4.6, 6.6); return g }

describe('挑祝福', () => {
  it('归位动画里给两个不同的；按左按右挑一个，挑完停半秒就进下一夜', () => {
    for (const [side, i] of [['left', 0], ['right', 1]] as const) {
      const g = home(); expect(g.offer).toHaveLength(2); expect(g.offer![0]).not.toBe(g.offer![1]); const want = g.offer![i]!
      g.advance(PICK); tap(g, side); expect(g.gifts).toEqual([want]); expect(g.take().find((e) => e.type === 'gift')).toMatchObject({ index: i })
      g.advance(0.5); expect([g.phase, g.night, g.offer]).toEqual(['live', 2, null])
    }
  })
  it('变化动画放完才摆卡片，不挡住它', () => { expect(RULES.dealAt).toBeGreaterThanOrEqual(RULES.homeSeconds); const g = home(); g.advance(RULES.homeSeconds - 0.2); expect(g.offer).not.toBeNull(); expect(g.dealt).toBe(0) })
  it('归位后一直连拍，卡片完整出现、留够看的时间之前都不收；一直按着没松也不算', () => {
    const g = home(); for (let t = 0; t < RULES.dealAt + RULES.dealSeconds + RULES.readSeconds - 0.2; t += 0.1) tap(g, 'left'), g.advance(0.08)
    expect(g.gifts).toEqual([]); const h = home(); h.press('left'); h.advance(5); h.release('left'); expect(h.gifts).toEqual([])
    tap(h, 'left'); expect(h.gifts).toHaveLength(1)
  })
  it('没挑就停在那里等，球不动，不扣东西', () => { const g = home(); g.advance(20); expect([g.phase, g.night, g.balls]).toEqual(['home', 1, 3]); tap(g, 'right'); g.advance(0.5); expect(g.night).toBe(2) })
  it('第 1、3、5 夜过后各挑一个，挑过的不再出现；别的夜直接过', () => {
    const g = new Game(), asked: number[] = []
    for (let n = 1; n < 9; n++) { home(g); expect(g.night).toBe(n); if (g.offer) { asked.push(n); for (const id of g.offer) expect(g.gifts).not.toContain(id); g.advance(PICK); tap(g, 'left') } while (g.night === n) g.advance(0.004) }
    expect(asked).toEqual([1, 3, 5]); expect(new Set(g.gifts).size).toBe(3)
  })
  it('带到这一局结束，重新开始清掉', () => { const g = home(); g.advance(PICK); tap(g, 'left'); g.advance(3); expect(g.gifts).toHaveLength(1); g.restart(); expect(g.gifts).toEqual([]) })
})

describe('每个祝福真的有用', () => {
  it('护球：发射后救球的时间，每一夜都多 8 秒', () => { for (const n of [2, 6, 9]) expect(withGift('guard', n).saveLeft, `第 ${n} 夜`).toBeCloseTo(pace(n).save + 8, 0) })
  it('留灯：三道全亮后，刚进的那道不灭', () => { const g = withGift('lamp', 2); g.gates = [true, true, false]; put(g, 5.9, 17.6, 0, -6); g.advance(0.12); expect(g.doubleLeft).toBeGreaterThan(0); expect(g.gates).toEqual([false, false, true]) })
  it('流星雨：没有流星的夜也有，有流星的夜更勤', () => {
    const count = (g: Game) => { let n = 0; for (let t = 0; t < 60; t += 0.02) { put(g, 4.2, 6.6); if (g.world.balls[1]) g.world.balls[1].y = 6.6; g.advance(0.02); n += g.take().filter((e) => e.type === 'meteor').length } return n }
    const plain = new Game(); plain.resume({ v: 1, night: 4, score: 1, balls: 3, lit: '00000000', spare: true }); plain.press('plunge'); plain.advance(0.3); plain.release('plunge')
    expect(count(withGift('meteor', 3))).toBeGreaterThan(4); expect(count(withGift('meteor', 4))).toBeGreaterThan(count(plain))
  })
  it('先亮一颗：每夜开始就亮着一颗', () => { const g = home(withGift('star', 2)); while (g.night < 3) g.advance(0.004); expect(g.count).toBe(1) })
  it('长加倍：三道全亮后加倍更久', () => { const g = withGift('double', 2); g.gates = [true, true, false]; put(g, 5.9, 17.6, 0, -6); g.advance(0.12); expect(g.doubleLeft).toBeGreaterThan(RULES.doubleSeconds + 5) })
  it('稳手：偏得更多也能帮到', () => {
    // 从左挡板上方朝各个角度打，数有多少个角度会被带向那颗星
    const helped = (id: GiftId) => { let n = 0; for (let k = 0; k < 60; k++) { const g = withGift(id, 6), a = (45 + k * 0.5) * Math.PI / 180; g.lit = [1, 1, 1, 1, 0, 1, 1, 0].map(Boolean); g.next = -1; put(g, 4, 4.5, Math.cos(a) * 45, Math.sin(a) * 45); g.assist(g.world.ball); if (Math.abs(Math.atan2(g.world.ball.vy, g.world.ball.vx) - a) > 1e-6) n++ } return n }
    expect(helped('steady')).toBeGreaterThan(helped('guard') + 5)
  })
})

describe('存档', () => {
  it('还没挑就退出，再打开重新二选一；挑完才能发射', () => {
    const g = home(), h = new Game(); h.resume(parseRun(JSON.stringify(g.snapshot()))!); expect([h.gifts, h.night, h.phase]).toEqual([[], 2, 'ready']); expect(h.offer).toEqual(g.offer)
    h.press('plunge'); h.advance(0.3); expect(h.charge).toBe(0); h.release('plunge'); tap(h, 'right'); expect(h.gifts).toEqual([]) // 卡片刚摆出来，也要等一会儿才收
    h.advance(2); tap(h, 'right'); expect(h.gifts).toEqual([g.offer![1]]); h.advance(RULES.settle); h.press('plunge'); h.advance(0.3); h.release('plunge'); expect(h.phase).toBe('live')
  })
  it('记录不对就当没有存档', () => { const base = { v: 1, night: 3, score: 9000, balls: 2, lit: '10100000', spare: true }; expect(parseRun(JSON.stringify(base))).not.toBe(null); for (const gifts of ['9', '00', 5, 'x']) expect(parseRun(JSON.stringify({ ...base, gifts }))).toBe(null) })
})
