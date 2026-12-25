// 三种自动玩家，用来判断输赢靠操作还是靠运气。
import { Game, type GiftId, RULES, type Side } from '../src/game'
import type { World } from '../src/physics'
import { AIM, STAR_IDS } from '../src/table'

export type Skill = '乱按' | '新手' | '普通' | '高手'
const ERROR = { 乱按: 0, 新手: 0.08, 普通: 0.045, 高手: 0.018 } // 出手时机的误差，秒
const LAPSE = { 乱按: 0, 新手: 0.16, 普通: 0.09, 高手: 0.03 } // 走神：该出手时慢了三分之一秒

/** 会不会用顶部三道门和连星：shift 挪灯，aim 瞄闪着的门；pick 按自己的误差挑最划算的出手时机，chain 再把闪的那颗更值钱算进去。 */
export interface Tricks { shift: boolean; aim: boolean; chain: boolean; pick?: boolean }
const NONE: Tricks = { shift: false, aim: false, chain: false }, ALL: Tricks = { shift: true, aim: true, chain: false }
export const KNOWS: Record<Skill, Tricks> = { 乱按: NONE, 新手: NONE, 普通: ALL, 高手: ALL }
const NOTICE = { 乱按: 0, 新手: 0.4, 普通: 0.7, 高手: 0.95 } // 球进了顶部，有多少次想得起来挪灯

const HOME_HIT = 99
const LATE = 0.85 // 滚到这么靠近尖端，不管打到什么都要出手
export function playGame(skill: Skill, seed: number, maxSeconds = 900, tricks = KNOWS[skill], gift?: GiftId | 'none') {
  let s = seed; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647)
  const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7
  const g = new Game(), dt = 0.008
  const where = { 侧道: 0, 中间: 0 }; let shots = 0, hits = 0, shotAt = -9; let look = -1, doubled = 0, gates = 0, aimed = 0, launches = 0, linked = 0, plain = 0; let time = 0, lastX = 0, stars = 0, firstNight = 0, lost = 0, hopeless = 0, lastReach = -9, still = 0, longestStill = 0
  const hold: Record<Side, number> = { left: 0, right: 0 }, plan: Record<Side, number> = { left: -1, right: -1 }
  const decide = (side: Side) => { plan[side] = rnd() < LAPSE[skill] ? 0.33 : Math.max(0, gauss() * ERROR[skill]) }
  const seen: Record<Side, number> = { left: -9, right: -9 }
  /** 从这个局面马上抬挡板，球先碰到第几颗星；归位处是 HOME_HIT，别的是 -1。 */
  const shoot = (from: World, side: Side, assist = false) => {
    const w = from.clone(); w.hold(side, true); w.events.length = 0
    let y = w.ball.y
    for (let i = 0; i < 700; i++) { w.step(); if (assist && y < 4.6 && w.ball.y >= 4.6) g.assist(w.ball); y = w.ball.y; const hit = w.events.find((e) => e.type !== 'flipper' && (e.id !== 'home' || g.open) && !e.id.startsWith('kick') && !e.id.startsWith('gate')); if (hit) return hit.id === 'home' ? HOME_HIT : STAR_IDS.indexOf(hit.id); w.events.length = 0 }
    return -1
  }
  while (g.phase !== 'over' && time < maxSeconds) {
    if (g.armed) { g.releaseAll(); g.press('plunge')
      const [a, b] = AIM[Math.max(0, g.aim)]!
      g.advance(tricks.aim ? Math.max(0.01, (a + b) / 2 * RULES.chargeSeconds + gauss() * ERROR[skill]) : rnd() * 0.9); g.release('plunge') }
    // 挑祝福：gift 指定只带哪一个（'none' 是都不带），没指定就随便挑
    if (g.pickable) {
      if (gift) { if (gift === 'none' || g.gifts.length) g.offer = null; else { g.offer = [gift, gift]; g.press('left'); hold.left = 0.1 } } else { g.releaseAll(); hold.left = hold.right = 0; const s: Side = rnd() < 0.5 ? 'left' : 'right'; g.press(s); hold[s] = 0.1 }
    }
    // 球在顶部：看它要落进哪道门，把空着的那道挪过去。每 0.18 秒最多按一下
    const top = g.world.ball
    if (!(top.y > 15.2 && top.x < 9.2)) look = -1
    else if (look < 0) look = rnd() < NOTICE[skill] ? 0.18 : 99
    else if (tricks.shift && (look -= dt) <= 0 && g.phase === 'live' && g.gates.some(Boolean)) {
      look = 0.18
      const w = g.world.clone(0); w.events.length = 0; let into = -1
      for (let i = 0; i < 1200 && into < 0 && w.ball.y > 15.2; i++) { w.step(); const e = w.events.find((e) => e.id.startsWith('gate')); if (e) into = Number(e.id.slice(-1)); w.events.length = 0 }
      if (into >= 0 && g.gates[into]) { const side: Side = !g.gates[(into + 1) % 3] ? 'left' : 'right'; if (hold[side] <= 0) { g.press(side); hold[side] = 0.1 } }
    }
    for (const side of ['left', 'right'] as const) {
      const f = g.world.flippers[side === 'left' ? 0 : 1]!, c = Math.cos(f.rest), n = Math.sin(f.rest)
      const near = (b: { x: number; y: number }) => { const along = ((b.x - f.x) * c + (b.y - f.y) * n) / f.len, high = Math.abs(-(b.x - f.x) * n + (b.y - f.y) * c); return { along, reach: along > 0.15 && along < 1.12 && high < 0.75 && b.y > f.y - 1.1 } }
      // 两颗球时，看滚到这块挡板上的那一颗
      const which = Math.max(0, g.world.balls.findIndex((b) => near(b).reach)), b = g.world.balls[which]!, { along, reach } = near(b)
      if (reach) lastReach = time
      if (hold[side] > 0) { hold[side] -= dt; if (hold[side] <= 0) g.release(side); continue }
      const go = () => { g.press(side); hold[side] = 0.16; plan[side] = -1; if (reach) { shots++; shotAt = time } }
      if (skill === '乱按') { if (rnd() < dt * 2.2) go(); continue }
      if (plan[side] >= 0) { plan[side] -= dt; if (plan[side] < 0) go(); continue }
      if (!reach || b.vy > 6) continue
      // 新手不瞄准，只在球滚到挡板中后段时出手
      if (skill === '新手') { if (along > 0.55) decide(side); continue }
      // 预演：现在出手，球先碰到什么
      // 会挑时机的：球一上挡板，把这一趟每个时刻出手的结果都看一遍，按自己的误差算哪一刻最划算
      if (tricks.pick && !g.open && time - seen[side] > 0.4) {
        seen[side] = time
        const w = g.world.clone(which), worth: number[] = []
        for (let t = 0; t < 0.7 && near(w.ball).reach; t += 0.01) { const i = shoot(w, side, true); worth.push(i < 0 || g.lit[i] ? 0 : tricks.chain ? g.worth(i) : RULES.star); for (let k = 0; k < 10; k++) w.step() }
        const sd = ERROR[skill] / 0.01, ev = worth.map((_, i) => worth.reduce((n, v, k) => n + v * Math.exp(-(((k - i) / sd) ** 2) / 2), 0)), top = Math.max(...ev)
        if (top > 0) { plan[side] = Math.max(0.001, ev.indexOf(top) * 0.01 + gauss() * ERROR[skill]); continue }
      }
      const star = shoot(g.world.clone(which), side), good = g.open ? star === HOME_HIT : star >= 0 && !g.lit[star]
      if (good || along > LATE) decide(side)
    }
    g.advance(dt); time += dt; const b = g.world.ball
    still = g.phase === 'live' && Math.hypot(b.vx, b.vy) < 0.4 ? still + dt : 0; longestStill = Math.max(longestStill, still)
    for (const b of g.world.balls) if (!(b.x > 0 && b.x < 10 && b.y > -2 && b.y < 20)) throw new Error(`出界 ${JSON.stringify(b)}`)
    const x = b.x > 9.2 ? lastX : b.x
    for (const e of g.take()) {
      plain += (e.points ?? 0) / g.night
      if (e.type === 'gate' || e.type === 'aimed') gates++; if (e.type === 'aimed') aimed++; if (e.type === 'launch') launches++; if (e.type === 'double') doubled++
      if (e.type === 'star') { stars++; if (e.combo) linked++; if (time - shotAt < 1.2) { hits++; shotAt = -9 } }
      if (e.type === 'night') firstNight ||= time
      if (e.type === 'drain' || e.type === 'save') { lost++; if (time - lastReach > 0.9) { hopeless++; where[lastX < 1.2 || lastX > 8 ? '侧道' : '中间']++ } }
    }
    lastX = x
  }
  return { plain, doubled, gates, aimed, launches, linked, shots, hits, where, time, stars, night: g.night, score: g.score, firstNight, lost, hopeless, longestStill }
}

export function report(skill: Skill, games: number, tricks?: Tricks, from = 0) {
  const r = Array.from({ length: games }, (_, i) => playGame(skill, (i + from) * 7919 + 1, 900, tricks))
  const mid = (f: (x: (typeof r)[number]) => number) => r.map(f).sort((a, b) => a - b)[games >> 1]!
  const sum = (f: (x: (typeof r)[number]) => number) => r.reduce((n, x) => n + f(x), 0)
  return {
    skill, 局长秒: Math.round(mid((x) => x.time)), 得分: mid((x) => x.score), 点星: mid((x) => x.stars), 每分钟点星: +(sum((x) => x.stars) / sum((x) => x.time) * 60).toFixed(1),
    到第几夜: mid((x) => x.night), 平均夜: +(sum((x) => x.night) / games).toFixed(2), 过第一夜: Math.round(r.filter((x) => x.night > 1).length / games * 100), 每分钟碰不到就掉: +(sum((x) => x.hopeless) / sum((x) => x.time) * 60).toFixed(2), 出手命中率: Math.round(sum((x) => x.hits) / sum((x) => x.shots) * 100), 侧道: sum((x) => x.where.侧道), 中间: sum((x) => x.where.中间), 每分钟过门: +(sum((x) => x.gates) / sum((x) => x.time) * 60).toFixed(1), 每局加倍: +(sum((x) => x.doubled) / games).toFixed(1), 瞄中: Math.round(sum((x) => x.aimed) / sum((x) => x.launches) * 100), 连上: Math.round(sum((x) => x.linked) / sum((x) => x.stars) * 100), 平均分: Math.round(sum((x) => x.score) / games), 每分钟净分: Math.round(sum((x) => x.plain) / sum((x) => x.time) * 60), 最长静止: +Math.max(...r.map((x) => x.longestStill)).toFixed(1),
  }
}
