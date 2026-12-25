import { type Ball, TUNING, World } from './physics'
import { BALL_R, BUMPERS, COLLIDERS, DRAIN_Y, FIELD_W, FLIPPERS, GATES, HOME, LANES, LAUNCH, LINKS, METEOR, SENSORS, SLIDE, STAR_AT, STAR_IDS, TARGETS } from './table'

export type Phase = 'ready' | 'live' | 'home' | 'over'
export type Side = 'left' | 'right'
export type Control = Side | 'plunge'
export const RULES = {
  balls: 3, homeSeconds: 2.6, chargeSeconds: 0.9,
  star: 500, starAgain: 100, bumper: 100, sling: 20, home: 5000, wish: 2000,
  combo: 50, comboSeconds: 1.4, comboMax: 8, // 弹力柱每多连一下加多少；隔多久算断；连到第几下封顶
  gate: 200, aimed: [2000, 3000, 5000], doubleSeconds: 20, // 落过一道门；发射时瞄准的三道门；三道全亮后加倍多久
  giftNights: [1, 3, 5], // 过了这几夜各挑一个祝福。试过每夜都挑，普通水平从第 7 夜变成第 12 夜，太松
  dealAt: 2.6, dealSeconds: 0.3, readSeconds: 1, // 归位后第几秒摆出祝福，几秒摆好，摆好后再过几秒才收按键。等变化动画放完再摆，不挡住它，所以不能早于 homeSeconds；太早收按键，还在连拍的人会误选
  settle: 0.5, // 换球后隔多久才开始蓄力：掉球时还在拍挡板，会把下一颗误发出去。这时按下、一直按着的，到点自动开始
  hastySeconds: 1.5, tapGap: 0.3, holdSeconds: 0.2, // 换球后这么久以内，隔不到 tapGap 又按的算还在连拍，蓄力不满 holdSeconds 就松开的不发球
  chain: 500, // 顺着连线点星，每多连一颗，比上一颗多加多少
}
const DEG = Math.PI / 180
const LAUNCH_MIN = 28.5 // 够绕过顶部，点一下也能进场
const LAUNCH_MAX = 54
const SLICE = 0.004
const LINK_AIM = 4 * DEG // 朝闪的那颗打，辅助瞄准多让几度
const AIM_Y = 4.6 // 球向上越过这条线，说明刚被挡板打出去
/** 难度逐夜上升：第一夜最宽松，第六夜起不再变。 */
export const pace = (night: number) => {
  const k = Math.min(1, (night - 1) / 5)
  return {
    gravity: 1 + 0.38 * k, // 球速
    aim: (8 - 5 * k) * DEG, // 辅助瞄准的角度
    recharge: 3 + 17 * k, // 回弹充能，秒
    save: 10 - 5 * k, // 发射后这么多秒以内掉球，还回来，每颗球一次。第一夜 10 秒，逐夜减到 5 秒
    bonus: night <= 4 ? 1 : 0, // 进入这一夜时补几颗球
  }
}

/** 每一夜的花样。第一夜没有，二到四夜各教一样，第五夜起后四种搭配轮着来。slide 是几颗星会动。 */
const TWISTS = [
  { twin: false, slide: 0, meteor: false }, { twin: true, slide: 0, meteor: false }, { twin: false, slide: 1, meteor: false }, { twin: false, slide: 0, meteor: true },
  { twin: false, slide: 1, meteor: true }, { twin: true, slide: 2, meteor: false }, { twin: false, slide: 2, meteor: true }, { twin: true, slide: 1, meteor: true },
]
export const twist = (night: number) => TWISTS[night <= 8 ? night - 1 : 4 + (night - 1) % 4]!
/** 过几夜挑一个，带到这一局结束。存档里记的是在这里的序号，只能往后加，不能改顺序。 */
export const GIFTS = ['guard', 'lamp', 'meteor', 'steady', 'star', 'double'] as const
export type GiftId = typeof GIFTS[number]
export const GIFT = { guard: 8, meteor: 0.5, steady: 2 * DEG, double: 10 } // 保球多几秒；流星间隔乘几；辅助瞄准多几度；加倍多几秒
export interface Meteor { x: number; y: number; vx: number; vy: number; left: number }

/** 一局打到哪了，存在本机，下次打开能接着打。lit 是八个 0 或 1，gates 是三道门亮没亮，gifts 是挑过的祝福在 GIFTS 里的序号，offer 是摆出来还没挑的两个，double 是加倍还剩几秒，next、chain 是闪的那颗星和连了几颗，aim 是闪的那道门，spare 是这颗球的保球机会还在不在。带问号的几样，旧存档没有，或者当时用不上。 */
export interface Run { v: 1; night: number; score: number; balls: number; lit: string; spare: boolean; gates?: string; gifts?: string; offer?: string; double?: number; next?: number; chain?: number; aim?: number }
/** 读存档。版本不对、缺东西、数不合理，都当没有。 */
export function parseRun(text: string | null): Run | null {
  let r: Partial<Run> | null
  try { r = JSON.parse(text ?? '') as Partial<Run> | null } catch { return null }
  const whole = (n: unknown, low: number, high: number) => Number.isSafeInteger(n) && (n as number) >= low && (n as number) <= high
  const ok = r?.v === 1 && whole(r.night, 1, 9999) && whole(r.score, 1, Number.MAX_SAFE_INTEGER) && whole(r.balls, 1, RULES.balls) && typeof r.lit === 'string' && /^[01]{8}$/.test(r.lit) && typeof r.spare === 'boolean' && (r.gates === undefined || (typeof r.gates === 'string' && /^[01]{3}$/.test(r.gates) && r.gates !== '111'))
    && (r.gifts === undefined || (typeof r.gifts === 'string' && [...r.gifts].every((c, i, all) => /\d/.test(c) && Number(c) < GIFTS.length && all.indexOf(c) === i)))
    && (r.offer === undefined || (typeof r.offer === 'string' && /^\d\d$/.test(r.offer) && r.offer[0] !== r.offer[1] && [...r.offer].every((c) => Number(c) < GIFTS.length && !r!.gifts?.includes(c))))
    && (r.double === undefined || (typeof r.double === 'number' && r.double > 0 && r.double <= RULES.doubleSeconds + GIFT.double))
    && (r.next === undefined || (whole(r.next, 0, STAR_IDS.length - 1) && r.lit[r.next] === '0')) && (r.chain === undefined || whole(r.chain, 1, STAR_IDS.length))
    && (r.aim === undefined || (whole(r.aim, 0, GATES.length - 1) && r.gates?.[r.aim] !== '1'))
  return ok ? r as Run : null
}

/** 一句话说明「玩到哪」，给外面的页面显示进度用。 */
export function whereAt(run: Run | null, best: number) {
  if (!run) return best ? `最高分 ${best.toLocaleString('zh-CN')}` : ''
  const stars = run.lit.replaceAll('0', '').length
  return `第 ${run.night} 夜${stars ? `，${stars} 颗星` : ''}`
}

export type GameEvent = {
  type: 'launch' | 'wall' | 'flip' | 'flipper' | 'shot' | 'bumper' | 'sling' | 'star' | 'star-again' | 'open' | 'home' | 'night' | 'save' | 'kickback' | 'drain' | 'over' | 'twin' | 'drop' | 'meteor' | 'wish' | 'gate' | 'gate-again' | 'aimed' | 'shift' | 'double' | 'gift'
  index?: number; speed?: number; x?: number; y?: number; points?: number
  combo?: number // 弹力柱连着撞到第几下，或顺着连线点到第几颗
}

/** 击球的力度，0 到 1，声音、画面、震动都按它来。 */
export const power = (speed = 0) => Math.max(0, Math.min(1, (speed - 14) / 28))

/** 每颗球各自的情况：lift 正被哪一侧的回弹托着（-1 没有），still 停了多久，其余是和正在挥动的挡板的接触。 */
const fresh = () => ({ lift: -1, still: 0, near: 0, vy: 0, done: false })

export class Game {
  phase: Phase = 'ready'
  score = 0
  night = 1
  balls = RULES.balls
  charge = 0
  saveLeft = 0
  homeTime = 0
  lit: boolean[] = STAR_IDS.map(() => false)
  /** 左右两侧的回弹是否充好了能。 */
  kickbacks = [true, true]
  /** 三道门亮没亮；瞄门发射时闪的是哪道，-1 没有；得分加倍还剩几秒。 */
  gates = GATES.map(() => false)
  aim = -1
  doubleLeft = 0
  /** 挑过的祝福，和归位时摆出来的左右两个（没有可挑的是 null）。 */
  gifts: GiftId[] = []
  offer: [GiftId, GiftId] | null = null
  /** 祝福摆出来几秒了。 */
  dealt = 0
  private beat = 0 // 挑完停一下，看清挑了哪个再进下一夜
  private seated = 0 // 球就位多久了
  private early = false // 球刚就位就按下了，还按着
  private hasty = false // 这次蓄力像是连拍带出来的
  private idle = 9 // 离上次松开发射键多久了
  private shots = 0
  private chain = 0 // 这一夜连上了几颗
  private recharge = [0, 0]
  /** 正在飞过的流星。 */
  meteor: Meteor | null = null
  private meteorIn = 0 // 还有几秒来下一颗流星
  private meteors = 0
  private twinIn = 0 // 还有几秒升起第二颗球，0 表示不等
  private clock = 0
  private lanes = LANES.map(() => ({ swing: 0, vx: 0 })) // 会动的星：摆幅从 0 慢慢到 1，和现在的速度
  private rides = [fresh()]
  private swinging = 0 // 挡板刚挥过，还剩几秒算数
  world = new World(COLLIDERS, FLIPPERS, SENSORS, BALL_R)
  private events: GameEvent[] = []
  private down = new Set<Control>()
  private charging = false
  private canSave = true
  private combo = 0
  private comboLeft = 0
  private waited = 0 // 只剩一颗星后等了多久

  constructor() { this.placeBall(); this.seated = RULES.hastySeconds }

  /** 亮了几颗星。 */
  get count() { return this.lit.filter(Boolean).length }
  /** 八颗都亮，归位处打开。 */
  get open() { return this.lit.every(Boolean) }
  /** 只剩一颗没亮时是第几颗，否则是 -1。 */
  get last() { return this.count === STAR_IDS.length - 1 ? this.lit.indexOf(false) : -1 }
  /** 顺着连线该打的下一颗星，会闪。打中它就算连上；点亮别的，它还在原处等。-1 表示没有。 */
  next = -1
  private has(id: GiftId) { return this.gifts.includes(id) }
  /** 祝福看清楚了，可以按左右挑了。 */
  get pickable() { return !!this.offer && this.dealt >= RULES.dealSeconds + RULES.readSeconds }
  /** 球在发射位，等着发。还有祝福没挑时不算。 */
  get waiting() { return this.phase === 'ready' && !this.offer }
  /** 可以开始蓄力了。 */
  get armed() { return this.waiting && this.seated >= RULES.settle }
  /** 现在得分乘几。 */
  get times() { return this.night * (this.doubleLeft > 0 ? 2 : 1) }
  /** 辅助瞄准的角度。只剩一颗星时放宽，等得越久放得越宽。 */
  private get assistAngle() { return pace(this.night).aim + (this.has('steady') ? GIFT.steady : 0) + (this.last < 0 ? 0 : 3 + Math.min(6, this.waited * 0.25)) * DEG }

  press(c: Control) {
    if (this.down.has(c) || this.phase === 'over') return
    this.down.add(c)
    if (c === 'plunge' && this.waiting && !this.charging) {
      this.hasty = this.seated < RULES.hastySeconds && (!this.armed || this.idle < RULES.tapGap)
      if (this.armed) { this.charging = true; this.charge = 0 } else this.early = true
    }
    if (c !== 'plunge') {
      if (this.pickable) this.choose(c === 'left' ? 0 : 1)
      this.world.hold(c, true)
      this.emit({ type: 'flip', index: c === 'left' ? 0 : 1 })
      this.shift(c === 'left' ? 1 : 2)
    }
  }

  release(c: Control) {
    if (!this.down.delete(c)) return
    if (c !== 'plunge') this.world.hold(c, false)
    if (c === 'plunge') { this.early = false; this.idle = 0 }
    if (c === 'plunge' && this.charging) {
      this.charging = false
      if (this.phase !== 'ready') return
      if (this.hasty && this.charge * RULES.chargeSeconds < RULES.holdSeconds) { this.charge = 0; return }
      this.world.ball.vy = (LAUNCH_MIN + (LAUNCH_MAX - LAUNCH_MIN) * this.charge) * this.haste
      this.phase = 'live'
      this.saveLeft = this.canSave ? this.saveTime : 0
      this.twinIn = twist(this.night).twin ? 1.6 : 0
      this.emit({ type: 'launch', speed: this.world.ball.vy })
      this.charge = 0
    }
  }

  private get saveTime() { return pace(this.night).save + (this.has('guard') ? GIFT.guard : 0) }
  get doubleTime() { return RULES.doubleSeconds + (this.has('double') ? GIFT.double : 0) }

  /** 归位时从没挑过的里面摆两个。按得分算，同样的局面给的一样。 */
  private lay() {
    if (!RULES.giftNights.includes(this.night)) return null
    const rest = GIFTS.filter((id) => !this.has(id)); if (rest.length < 2) return null
    const seed = Math.floor(this.score / 10) * 31 + this.night * 17, a = rest.splice(seed % rest.length, 1)[0]!
    return [a, rest[Math.floor(seed / 7) % rest.length]!] as [GiftId, GiftId]
  }
  private choose(i: 0 | 1) {
    this.gifts.push(this.offer![i]); this.offer = null; this.beat = 0.45; this.seated = 0
    if (this.phase === 'ready') this.lit = this.dawn(this.night) // 退出后重新挑的，这一夜已经开始了
    this.emit({ type: 'gift', index: i })
  }

  /** 球越往后落得越快，发射也同样加快，同样的力度才落在同一个地方。 */
  private get haste() { return Math.sqrt(pace(this.night).gravity) }

  /** 亮着的门整排挪一格，到头从另一边出来。from 是每道门接右边第几道的灯。 */
  private shift(from: number) {
    if (this.phase !== 'live' || !this.gates.some(Boolean)) return
    this.gates = this.gates.map((_, i) => this.gates[(i + from) % this.gates.length]!)
    this.emit({ type: 'shift', index: from === 1 ? 0 : 1 })
  }

  /** 球进了第 i 道门。发射后第一道就是闪的那道，另外给分；三道全亮，得分加倍一会儿。 */
  private enter(i: number, base: Partial<GameEvent>) {
    const aimed = this.aim === i, had = this.gates[i]!; this.aim = -1
    if (had) { this.emit({ ...base, type: 'gate-again', index: i }); return }
    this.gates[i] = true
    const type = aimed ? 'aimed' as const : 'gate' as const, points = (aimed ? RULES.aimed[i]! : RULES.gate) * this.times
    this.score += points
    this.emit({ ...base, type, points, index: i, x: GATES[i]!.x, y: GATES[i]!.y })
    if (!this.gates.every(Boolean)) return
    this.gates = this.gates.map((_, k) => k === i && this.has('lamp')); this.doubleLeft = this.doubleTime
    this.emit({ type: 'double' })
  }

  /** 每次发射前挑一道没亮的门闪着，轮着来，第一次是最容易的中间那道。 */
  private pickAim() { const dark = [1, 0, 2].filter((i) => !this.gates[i]); this.aim = dark[this.shots++ % dark.length] ?? -1 }

  releaseAll() { for (const c of [...this.down]) this.release(c) }

  /** 切成小段推进，画面卡顿时阶段切换也落在正确的时刻。 */
  advance(seconds: number) {
    for (let left = seconds; left > 1e-9; left -= SLICE) this.slice(Math.min(SLICE, left))
  }

  private slice(seconds: number) {
    this.idle += seconds
    if (this.early && this.armed) { this.early = false; this.charging = true; this.charge = 0 }
    if (this.charging) this.charge = Math.min(1, this.charge + seconds / RULES.chargeSeconds)
    if (this.phase === 'home') {
      this.homeTime = Math.min(RULES.homeSeconds, this.homeTime + seconds) // 没挑祝福就停在最后一刻等
      Object.assign(this.world.ball, { x: HOME.x, y: HOME.y, vx: 0, vy: 0, spin: 0 })
      if (this.homeTime >= RULES.homeSeconds && !this.offer && (this.beat -= seconds) <= 0) this.nextNight()
    }
    if (this.phase === 'ready') this.seated += seconds
    if (this.offer && (this.phase === 'ready' || this.homeTime >= RULES.dealAt)) this.dealt += seconds
    this.slide(seconds)
    this.fly(seconds)
    const y0 = this.world.balls.map((b) => b.y)
    this.world.advance(seconds)
    this.watchStrike(seconds)
    this.world.balls.forEach((b, i) => {
      const r = this.rides[i]!
      // 回弹把球托到隔条上方，再轻轻推进回球道，让它滚到同侧挡板上
      if (r.lift >= 0 && b.y > 6.8) { Object.assign(b, { vx: r.lift ? -2 : 2, vy: 2, spin: 0 }); r.lift = -1 }
      if (this.phase === 'live' && y0[i]! < AIM_Y && b.y >= AIM_Y) this.assist(b)
    })
    if (this.phase === 'home') Object.assign(this.world.ball, { x: HOME.x, y: HOME.y, vx: 0, vy: 0 })
    for (const e of this.world.events) this.tally(e)
    this.world.events.length = 0
    if (this.aim >= 0 && this.phase === 'live' && this.world.ball.x < FIELD_W && this.world.ball.y < 14) this.aim = -1 // 从旁边落下去了，门不再闪
    if (this.phase === 'live') { this.wishOn(); this.raise(seconds); this.watchBalls(seconds) }
  }

  /** 会动的星左右来回。摆幅慢慢加大、慢慢收回，换夜时不会跳。 */
  private slide(seconds: number) {
    this.clock += seconds
    const wave = Math.sin(this.clock / SLIDE.seconds * Math.PI * 2)
    this.lanes.forEach((l, i) => {
      const want = twist(this.night).slide > i ? 1 : 0, s = this.world.sensors[i]!, was = s.x
      l.swing += (want - l.swing) * (1 - Math.exp(-seconds * 1.5))
      if (!want && l.swing < 1e-3) l.swing = 0
      s.x = LANES[i]!.x + SLIDE.reach * l.swing * wave
      l.vx = (s.x - was) / seconds
    })
  }

  /** 流星隔一会儿来一颗，左右轮着来。 */
  private fly(seconds: number) {
    const m = this.meteor
    if (m) {
      m.x += m.vx * seconds; m.y += m.vy * seconds
      if ((m.left -= seconds) <= 0) { this.meteor = null; this.meteorIn = 6 * this.sparse }
    } else if ((twist(this.night).meteor || this.has('meteor')) && this.phase === 'live' && (this.meteorIn -= seconds) <= 0) {
      const { x0, y0, x1, y1, seconds: left } = METEOR, back = this.meteors++ % 2 === 1
      this.meteor = { x: back ? x1 : x0, y: y0, vx: (x1 - x0) / left * (back ? -1 : 1), vy: (y1 - y0) / left, left }
      this.emit({ type: 'meteor', x: this.meteor.x, y: this.meteor.y })
    }
  }

  private get sparse() { return this.has('meteor') ? GIFT.meteor : 1 }

  /** 打中流星：加分，再帮忙点亮一颗星。 */
  private wishOn() {
    const m = this.meteor
    if (!m || !this.world.balls.some((b) => Math.hypot(b.x - m.x, b.y - m.y) < METEOR.R)) return
    this.meteor = null; this.meteorIn = 9 * this.sparse
    const dark = this.lit.flatMap((ok, i) => (ok ? [] : [i])), star = dark[this.meteors * 5 % dark.length]
    const points = RULES.wish * this.times
    this.score += points
    if (star !== undefined) this.light(star)
    this.emit({ type: 'wish', x: m.x, y: m.y, points, index: star })
    if (star !== undefined && this.open) this.emit({ type: 'open' })
  }

  /** 双球的夜里，第二颗球从中央升起。中央有球、或正等着归位时先不出来。 */
  private raise(seconds: number) {
    if (!this.twinIn || (this.twinIn -= seconds) > 0) return
    const b = this.world.ball
    if (this.open || b.x > FIELD_W || Math.hypot(b.x - HOME.x, b.y - HOME.y) < 1.2) { this.twinIn = 0.1; return }
    this.twinIn = 0
    this.world.add({ x: HOME.x, y: HOME.y, vx: b.x > HOME.x ? -2.2 : 2.2, vy: 22, spin: 0 }); this.rides.push(fresh())
    this.emit({ type: 'twin', x: HOME.x, y: HOME.y })
  }

  /** 第 i 颗星现在在哪里，会动的星跟着走。 */
  starAt(i: number) { const { x, y } = STAR_AT[i]!; return { x: this.world.sensors[i - TARGETS.length]?.x ?? x, y } }

  /** 现在点亮这颗星值多少分，不算倍数。 */
  worth(star: number) { return RULES.star + (this.next === star ? RULES.chain * (this.chain + 1) : 0) }

  private light(star: number) {
    this.lit[star] = true; this.kickbacks = [true, true]
    if (this.next >= 0 && this.next !== star) return
    // 下一颗：先找和它连着的，都亮了就找剩下的第一颗
    const dark = (i: number) => !this.lit[i], linked = LINKS.flatMap(([a, b]) => (a === star ? [b] : b === star ? [a] : [])).filter(dark)
    this.next = linked[0] ?? STAR_IDS.findIndex((_, i) => dark(i))
  }

  /**
   * 击球反馈。球滚在挡板上被打出去时，接触那一刻的速度很小，要等它加速完，按飞出去的速度算力度。
   * 只看正在挥动的挡板，球自己落在挡板上弹起来不算。
   */
  private watchStrike(seconds: number) {
    this.swinging = this.world.flippers.some((f) => f.omega !== 0) ? 0.02 : this.swinging - seconds
    this.world.balls.forEach((b, i) => {
      const r = this.rides[i]!
      r.near = this.world.events.some((e) => e.type === 'flipper' && e.ball === i) && this.swinging > 0 ? 0.05 : r.near - seconds
      if (r.near <= 0) r.done = false
      else if (!r.done && b.vy > 14 && b.vy <= r.vy) { r.done = true; this.emit({ type: 'shot', speed: Math.hypot(b.vx, b.vy), x: b.x, y: b.y }) }
      r.vy = b.vy
    })
  }

  restart() {
    this.releaseAll()
    this.score = 0; this.night = 1; this.balls = RULES.balls
    this.meteor = null
    this.setPace()
    this.lit.fill(false); this.gates = GATES.map(() => false); this.doubleLeft = 0; this.shots = 0; this.gifts = []; this.offer = null; this.next = -1; this.chain = 0; this.dealt = 0
    this.newBall(); this.seated = RULES.hastySeconds
  }

  /** 现在的进度。正在归位就算已经进了下一夜；没得分或已经结束，没有可存的。 */
  snapshot(): Run | null {
    if (this.phase === 'over' || !this.score) return null
    const home = this.phase === 'home', night = this.night + (home ? 1 : 0), bits = (a: boolean[]) => a.map(Number).join(''), ids = (a: GiftId[]) => a.map((id) => GIFTS.indexOf(id)).join('')
    return {
      v: 1, night, score: this.score, balls: home ? this.ballsAt(night) : this.balls, lit: bits(home ? this.dawn(night) : this.lit), spare: home || this.canSave, gates: bits(this.gates), gifts: ids(this.gifts),
      ...(this.offer && { offer: ids(this.offer) }), ...(this.doubleLeft >= 0.01 && { double: Math.round(this.doubleLeft * 100) / 100 }),
      ...(!home && this.next >= 0 && { next: this.next }), ...(!home && this.chain > 0 && { chain: this.chain }), ...(this.phase === 'ready' && this.aim >= 0 && { aim: this.aim }),
    }
  }

  /** 接着打：从手上这颗球重新发射，不扣球。 */
  resume(r: Run) {
    this.restart()
    this.score = r.score; this.night = r.night; this.balls = r.balls; this.canSave = r.spare
    this.lit = [...r.lit].map((c) => c === '1'); this.gates = [...r.gates ?? '000'].map((c) => c === '1'); this.shots = 0; this.pickAim()
    this.gifts = [...r.gifts ?? ''].map((c) => GIFTS[Number(c)]!)
    this.offer = r.offer ? [GIFTS[Number(r.offer[0])]!, GIFTS[Number(r.offer[1])]!] : null
    this.doubleLeft = r.double ?? 0; this.next = r.next ?? -1; this.chain = r.chain ?? 0; this.aim = r.aim ?? this.aim
    this.setPace()
  }

  /** 进入第 night 夜时有几颗球。 */
  private ballsAt(night: number) { return Math.min(RULES.balls, this.balls + pace(night).bonus) }

  take() { const e = this.events; this.events = []; return e }

  /** 现在值得打的地方和它们的速度：没亮的星、流星；全亮后只剩归位处。 */
  private get aims() {
    if (this.open) return [{ x: HOME.x, y: HOME.y, vx: 0, vy: 0, extra: 0 }]
    const stars = STAR_AT.flatMap((_, i) => (this.lit[i] ? [] : [{ ...this.starAt(i), vx: this.lanes[i - TARGETS.length]?.vx ?? 0, vy: 0, extra: i === this.next ? LINK_AIM : 0 }]))
    return this.meteor ? [...stars, { ...this.meteor, extra: 0 }] : stars
  }

  /** 辅助瞄准：出球方向离值得打的地方只差几度时，把方向补正过去。会动的按球飞到时它在哪里算。 */
  /** 只有自动玩家预演时会从外面用。 */
  assist(b: Ball) {
    const v = Math.hypot(b.vx, b.vy), G = this.world.tuning.gravity
    if (b.vy < 16 || b.x < 1.5 || b.x > 7.7) return
    const now = Math.atan2(b.vy, b.vx)
    let best = this.assistAngle, turn = 0
    for (const t of this.aims) {
      const wait = Math.hypot(t.x - b.x, t.y - b.y) / v
      const dx = t.x + t.vx * wait - b.x, dy = t.y + t.vy * wait - b.y, root = v ** 4 - G * (G * dx * dx + 2 * dy * v * v)
      if (root < 0) continue
      const s = v * v - Math.sqrt(root), angle = Math.atan2(s / G, dx) // 直达的那条弹道
      const c = Math.cos(angle), n = Math.sin(angle)
      // 中途有弹力柱挡着就不往那边引
      if (BUMPERS.some((p) => { const k = (p.x - b.x) * c + (p.y - b.y) * n; return k > 0 && k < Math.hypot(dx, dy) && Math.abs(-(p.x - b.x) * n + (p.y - b.y) * c) < p.R + BALL_R })) continue
      const d = angle - now
      const off = Math.abs(d) - t.extra; if (off < best) { best = off; turn = d } // 闪的那颗多让几度，朝它那片打就能中
    }
    const a = now + turn
    b.vx = Math.cos(a) * v; b.vy = Math.sin(a) * v
  }

  private setPace() { this.world.tuning.gravity = TUNING.gravity * pace(this.night).gravity }

  private emit(e: GameEvent) { this.events.push(e) }

  private tally(e: World['events'][number]) {
    if (this.phase !== 'live') return
    const base = { speed: e.speed, x: e.x, y: e.y }
    const add = (type: GameEvent['type'], points: number, index?: number, combo?: number) => {
      points *= this.times
      this.score += points
      this.emit({ ...base, type, points, index, combo })
    }
    const star = STAR_IDS.indexOf(e.id)
    if (star >= 0) {
      if (this.lit[star]) return add('star-again', RULES.starAgain, star)
      const linked = this.next === star; if (linked) this.chain++
      this.light(star)
      add('star', RULES.star + (linked ? RULES.chain * this.chain : 0), star, linked ? this.chain : 0)
      if (this.open) this.emit({ type: 'open' })
    } else if (e.id === 'home') {
      if (!this.open) return
      this.phase = 'home'; this.homeTime = 0; this.meteor = null; this.offer = this.lay(); this.dealt = 0; this.beat = 0
      if (this.world.balls.length > 1) this.lose(1 - e.ball) // 归位的这颗留下，另一颗收走
      add('home', RULES.home)
    } else if (e.id.startsWith('gate')) { if (this.world.balls[e.ball]!.vy < 0) this.enter(Number(e.id.slice(-1)), base) } // 落下来才算，从下面顶上去的不算
    else if (e.id.startsWith('kickback')) {
      const side = Number(e.id.slice(-1)), b = this.world.balls[e.ball]!
      if (!this.kickbacks[side] || b.vy > 0) return
      this.kickbacks[side] = false
      this.recharge[side] = pace(this.night).recharge
      Object.assign(b, { vx: 0, vy: 15, spin: 0 })
      this.rides[e.ball]!.lift = side
      this.emit({ ...base, type: 'kickback', index: side })
    } else if (e.id.startsWith('bumper')) {
      this.combo = this.comboLeft > 0 ? Math.min(RULES.comboMax, this.combo + 1) : 1
      this.comboLeft = RULES.comboSeconds
      add('bumper', RULES.bumper + RULES.combo * (this.combo - 1), Number(e.id.slice(-1)), this.combo)
    } else if (e.id.startsWith('sling')) {
      if (e.speed > 5) add('sling', RULES.sling, e.id === 'sling-left' ? 0 : 1)
    } else this.emit({ ...base, type: e.type === 'flipper' ? 'flipper' : 'wall' })
  }

  /** 第 night 夜一开始亮着哪些星。 */
  private dawn(night: number) { return STAR_IDS.map((_, i) => this.has('star') && i === night * 3 % STAR_IDS.length) }

  private nextNight() {
    this.night++
    this.setPace()
    this.balls = this.ballsAt(this.night)
    this.lit = this.dawn(this.night); this.next = -1; this.chain = 0
    this.phase = 'live'
    this.saveLeft = this.saveTime
    this.kickbacks = [true, true]
    this.twinIn = twist(this.night).twin ? 1.4 : 0; this.meteorIn = 3.5
    Object.assign(this.world.ball, { vx: this.night % 2 ? 1.6 : -1.6, vy: 24 })
    this.emit({ type: 'night', index: this.night })
  }

  private watchBalls(seconds: number) {
    this.saveLeft = Math.max(0, this.saveLeft - seconds)
    this.comboLeft -= seconds; this.doubleLeft = Math.max(0, this.doubleLeft - seconds)
    this.waited = this.last < 0 ? 0 : this.waited + seconds
    this.kickbacks.forEach((ok, i) => { if (!ok && (this.recharge[i]! -= seconds) <= 0) this.kickbacks[i] = true })
    for (let i = this.world.balls.length - 1; i >= 0 && this.phase === 'live'; i--) this.watchBall(i, seconds)
  }

  private watchBall(i: number, seconds: number) {
    const b = this.world.balls[i]!, r = this.rides[i]!, alone = this.world.balls.length === 1
    const slow = Math.hypot(b.vx, b.vy) < 0.4
    // 发射力气不够，落回底座
    if (slow && b.x > FIELD_W && b.y < LAUNCH.y + 0.1) { if (alone) { this.phase = 'ready'; this.placeBall() } else b.vy = LAUNCH_MIN * this.haste; return }
    const cradled = b.y < 5 && this.world.flippers.some((f) => f.held)
    r.still = slow && !cradled ? r.still + seconds : 0
    if (r.still > 2.5) { b.vx = b.x < FIELD_W / 2 ? 5 : -5; b.vy = 9; r.still = 0 }
    if (b.y > DRAIN_Y) return
    if (!alone) { this.lose(i); this.emit({ type: 'drop', x: b.x, y: b.y }); return } // 还有一颗在打，不扣球
    if (this.saveLeft > 0) {
      this.canSave = false
      this.phase = 'ready'; this.placeBall()
      this.emit({ type: 'save' })
      return
    }
    this.balls--
    this.emit({ type: 'drain', index: this.balls })
    if (this.balls > 0) this.newBall()
    else { this.releaseAll(); this.phase = 'over'; this.emit({ type: 'over' }) }
  }

  private lose(i: number) { this.world.drop(i); this.rides.splice(i, 1) }

  private newBall() {
    this.phase = 'ready'; this.canSave = true; this.kickbacks = [true, true]
    this.placeBall()
  }

  private placeBall() {
    if (this.world.balls.length > 1) this.lose(1)
    this.rides = [fresh()]; this.twinIn = 0; this.saveLeft = 0; this.charging = false; this.charge = 0; this.seated = 0; this.early = false; this.comboLeft = 0
    Object.assign(this.world.ball, { x: LAUNCH.x, y: LAUNCH.y, vx: 0, vy: 0, spin: 0 }); this.pickAim()
  }
}
