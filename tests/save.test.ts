// 进度保存：存什么、怎么接着打、坏存档怎么办
import { describe, expect, it } from 'vitest'
import { Game, type GiftId, GIFTS, parseRun, RULES, whereAt } from '../src/game'
import { HOME, LAUNCH } from '../src/table'

const playing = () => { const g = new Game(); g.press('plunge'); g.advance(0.3); g.release('plunge'); g.advance(0.1); g.night = 3; g.score = 12_300; g.balls = 2; g.lit = [1, 0, 1, 1, 0, 0, 0, 0].map(Boolean); return g }
const reload = (g: Game) => { const s = parseRun(JSON.stringify(g.snapshot())), h = new Game(); if (s) h.resume(s); return h }

describe('接着打', () => {
  it('夜数、得分、余球、点亮的星都在，球速是那一夜的；球回到发射位，不扣球', () => {
    const g = playing(), h = reload(g)
    expect([h.phase, h.night, h.score, h.balls, h.lit]).toEqual(['ready', 3, 12_300, 2, g.lit]); expect(h.world.ball.y).toBeCloseTo(LAUNCH.y); expect(h.world.balls).toHaveLength(1)
    const fast = new Game(); expect(h.world.tuning.gravity).toBeGreaterThan(fast.world.tuning.gravity)
  })
  it('保球用过就是用过，不能靠重开再得一次', () => {
    const lose = (g: Game) => { g.press('plunge'); g.advance(0.1); g.release('plunge'); Object.assign(g.world.ball, { x: 4.6, y: 0.9, vx: 0, vy: -20 }); g.advance(0.05) }
    const g = playing(); lose(reload(g)); const h = reload(g); lose(h); expect(h.balls).toBe(2) // 第一次还有保球
    const again = reload(h); lose(again); expect(again.balls).toBe(1)
  })
  it('正在归位时退出，算已经进了下一夜', () => {
    const g = playing(); g.lit.fill(true); Object.assign(g.world.ball, { x: HOME.x, y: HOME.y + 0.6, vx: 0, vy: -8 }); g.advance(0.1); expect(g.phase).toBe('home')
    const h = reload(g); expect([h.night, h.count, h.balls, h.score]).toEqual([4, 0, 3, 12_300 + RULES.home * 3])
  })
  it('还没得分、已经结束时没有可存的', () => {
    expect(new Game().snapshot()).toBe(null); const g = playing(); g.phase = 'over'; expect(g.snapshot()).toBe(null)
  })
})

it('首页那句话：有没打完的一局写打到哪，没有就写最高分，没玩过不写；20 个字以内', () => {
  const run = playing().snapshot()!
  expect([whereAt(run, 900), whereAt({ ...run, lit: '00000000' }, 900), whereAt(null, 48_250), whereAt(null, 0)]).toEqual(['第 3 夜，3 颗星', '第 3 夜', '最高分 48,250', ''])
  expect(whereAt(null, 9_999_999_999).length).toBeLessThanOrEqual(20)
})

it('存档坏了、缺东西、版本不对，都当没有，不报错', () => {
  const good = playing().snapshot()!
  expect(parseRun(JSON.stringify(good))).toEqual(good)
  const bad = [null, '', '{', '3', 'null', '[]', ...[{ v: 0 }, { night: 0 }, { night: 1.5 }, { night: '3' }, { score: -1 }, { score: null }, { balls: 0 }, { balls: 9 }, { lit: '101' }, { lit: '1011000x' }, { spare: 1 }].map((x) => JSON.stringify({ ...good, ...x }))]
  for (const t of bad) expect(parseRun(t), String(t)).toBe(null)
})

describe('任何时候关掉再打开，局面都一样', () => {
  const put = (g: Game, x: number, y: number, vx = 0, vy = 0) => Object.assign(g.world.ball, { x, y, vx, vy, spin: 0 })
  const start = (night = 1, gifts: GiftId[] = []) => { const g = new Game(); g.resume({ v: 1, night, score: 5000, balls: 2, lit: '10010000', spare: true, gates: '010', gifts: gifts.map((id) => GIFTS.indexOf(id)).join('') }); return g }
  const live = (g: Game) => { g.press('plunge'); g.advance(0.3); g.release('plunge'); g.advance(0.05); put(g, 4.6, 7); return g }
  const home = (g: Game) => { live(g); g.lit.fill(true); put(g, HOME.x, HOME.y + 0.8, 0, -8); g.advance(0.15); expect(g.phase).toBe('home'); return g }
  const double = (g: Game) => { g.gates = [true, true, false]; put(g, 5.9, 17.6, 0, -6); g.advance(0.12); expect(g.doubleLeft).toBeGreaterThan(19); put(g, 4.6, 7); g.advance(0.2); put(g, 4.6, 7); return g }
  /** 玩家看得见的东西。发射前闪的是哪道门只有等发射时才有意义。 */
  const seen = (g: Game) => ({ 夜: g.night, 分: g.score, 球: g.balls, 星: g.lit, 门: g.gates, 祝福: g.gifts, 可挑: g.offer, 加倍: Math.round(g.doubleLeft), 闪的星: g.next, 连了几颗: g.worth(g.next), ...(g.phase === 'ready' ? { 闪的门: g.aim } : {}) })
  const pick = (g: Game, i: 0 | 1) => { g.advance(RULES.dealAt + RULES.dealSeconds + RULES.readSeconds + 0.1); const s = i ? 'right' : 'left'; g.press(s); g.advance(0.02); g.release(s); return g }
  const MOMENTS: [string, () => Game][] = [
    ['等发射', () => start()], ['换了闪的门以后等发射', () => { const g = live(start()); g.saveLeft = 0; put(g, 4.6, 0.9, 0, -20); g.advance(0.05); expect(g.phase).toBe('ready'); return g }],
    ['蓄力中', () => { const g = start(); g.press('plunge'); g.advance(0.3); return g }], ['球在场上', () => live(start())],
    ['连了两颗星', () => { const g = live(start()); g.lit.fill(false); g.next = -1; for (const [x, vx] of [[1.35, -20], [1.35, -20]] as const) { const i = g.next < 0 ? 0 : g.next; put(g, x, [10.3, 11.2, 12.1][i]!, vx, 0); g.advance(0.03) } expect(g.worth(g.next)).toBe(RULES.star + RULES.chain * 2); put(g, 4.6, 7); return g }],
    ['加倍中', () => double(live(start()))], ['加倍中等发射', () => { const g = double(live(start())); g.saveLeft = 0; put(g, 4.6, 0.9, 0, -20); g.advance(0.05); expect(g.phase).toBe('ready'); return g }],
    ['带着长加倍，加倍中', () => double(live(start(3, ['double'])))], ['第 6 夜，三个祝福都有', () => live(start(6, ['star', 'lamp', 'guard']))],
  ]
  for (const [name, make] of MOMENTS) it(name, () => { const g = make(), h = reload(g); expect(seen(h)).toEqual({ ...seen(g), ...(h.phase === 'ready' && g.phase !== 'ready' ? { 闪的门: h.aim } : {}) }); expect(seen(reload(h))).toEqual(seen(h)) })
  // 归位时退出，和正常走进下一夜要一样
  for (const [name, night, gifts] of [['第 2 夜，不用挑', 2, []], ['带着先亮一颗', 2, ['star']], ['带着先亮一颗，还要再挑', 3, ['star']], ['第 1 夜，要挑', 1, []]] as [string, number, GiftId[]][]) for (const i of [0, 1] as const) it(`归位时退出：${name}，挑${i ? '右' : '左'}边`, () => {
    const g = home(start(night, gifts)), h = reload(g); expect(h.offer).toEqual(g.offer); expect(h.gifts).toEqual(gifts)
    if (h.offer) { expect(reload(h).offer).toEqual(g.offer); pick(h, i); expect(h.phase).toBe('ready') } // 重新打开后再关一次，还是没挑
    if (g.offer) pick(g, i); while (g.phase === 'home') g.advance(0.004)
    const { 闪的门: _, ...now } = seen(h); expect(now).toEqual(seen(g))
  })
  it('挑完祝福、归位动画还没放完就退出，祝福在', () => { const g = home(start()); g.advance(RULES.homeSeconds - 0.02); const want = g.offer![1]; g.advance(RULES.dealSeconds + RULES.readSeconds + 0.2); g.press('right'); expect(g.gifts).toEqual([want]); expect(reload(g).gifts).toEqual([want]); expect(reload(g).offer).toBe(null) })
  it('新加的几样记录坏了，当整份没有', () => { const good = start().snapshot()!; for (const x of [{ double: -1 }, { double: 99 }, { double: '9' }, { offer: '0' }, { offer: '00' }, { offer: '09' }, { offer: '12', gifts: '1' }, { next: 8 }, { next: 0 }, { chain: 9 }, { chain: -1 }, { aim: 3 }, { aim: 1 }]) expect(parseRun(JSON.stringify({ ...good, ...x })), JSON.stringify(x)).toBe(null) })
})
