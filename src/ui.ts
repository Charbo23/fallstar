// 界面：目标、得分、跟着桌面位置走的操作提示、浮起的得分。
import { FIGURE } from './art'
import { type Game, type GameEvent, type GiftId, twist } from './game'
import { AIM, HOME, LINKS } from './table'
import type { View } from './view'

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
export const store = {
  get: (k: string) => { try { return localStorage.getItem(`fallstar:${k}`) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(`fallstar:${k}`, v) } catch { /* 无痕模式不保存 */ } },
}
const num = (n: number) => n.toLocaleString('zh-CN')

/** 贴在桌面某个位置旁边的提示。坐标是桌面坐标，位置会变的写成函数。 */
interface Tip { id: string; x: number; y: number; at?: (g: Game) => { x: number; y: number }; show: (g: Game) => boolean; el?: HTMLElement }

/** 画一个北斗，返回按亮了哪几颗上色的函数。 */
function dipper(id: string) {
  const svg = document.getElementById(id)!, NS = 'http://www.w3.org/2000/svg'
  const at = (p: { x: number; y: number }) => [(p.x - HOME.x) * 28 + 58, (HOME.y - p.y) * 28 + 62] as const
  const make = (tag: string, attrs: Record<string, number | string>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); svg.append(e); return e }
  const links = LINKS.map(([a, b]) => { const [x1, y1] = at(FIGURE[a]!), [x2, y2] = at(FIGURE[b]!); return make('line', { x1, y1, x2, y2 }) })
  const stars = FIGURE.map((p) => { const [cx, cy] = at(p); return make('circle', { cx, cy, r: 4 }) })
  make('circle', { cx: 58, cy: 62, r: 7, class: 'home' })
  return (lit: boolean[]) => {
    stars.forEach((s, i) => s.classList.toggle('lit', lit[i]))
    links.forEach((l, i) => l.classList.toggle('lit', lit[LINKS[i]![0]] && lit[LINKS[i]![1]]))
  }
}

/** 新东西第一次用得上时说的一句话。排队一条条说，不会同时出现两条。 */
const NEWS = {
  chain: '先打闪的星，得分更高', gate: '三道门全亮，得分加倍', shift: '门亮过了，抬挡板把灯挪走',
  twin: '两颗都掉了，才扣一颗球', meteor: '打中流星，点亮一颗星' }

/** 按逗号分成几段，只在段和段之间换行。 */
export const breaks = (text: string) => text.split(/(?<=，)/).map((t) => `<i>${t}</i>`).join('')
/** 祝福的名字、作用和图标（24 见方的线条）。 */
export const GIFT_TEXT: Record<GiftId, { name: string; text: string; icon: string }> = {
  guard: { name: '护球', text: '救球的时间，多 8 秒', icon: 'M4 12a8 8 0 0 0 16 0M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 2v3' },
  lamp: { name: '留灯', text: '三道门全亮后，还亮一道', icon: 'M9 3h6M8 6h8l2 5l-2 6H8l-2-6ZM10 20h4M12 9v5' },
  meteor: { name: '流星雨', text: '每夜有流星，打中点亮一颗星', icon: 'M3 21L11 13M7 21L13 15M3 17L9 11M16 3l1.4 4.1L21.5 8.5l-4.1 1.4L16 14l-1.4-4.1L10.5 8.5l4.1-1.4Z' },
  steady: { name: '稳手', text: '打偏一点，也能打中', icon: 'M12 2v5M12 17v5M2 12h5M17 12h5M6 12a6 6 0 1 0 12 0a6 6 0 1 0-12 0' },
  star: { name: '先亮一颗', text: '每夜开始，已亮一颗星', icon: 'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6Z' },
  double: { name: '长加倍', text: '加倍的时间，多 10 秒', icon: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 6v6l4 3' },
}

export class UI {
  touch = false
  private shown = -1
  private lit = ''
  private toastTimer = 0
  private on: Record<string, boolean> = {}
  // 学会的操作记下来，下次不再提示
  private learned: Record<string, number> = JSON.parse(store.get('learned') ?? '{}') as Record<string, number>
  private sky = dipper('dipper')
  private sunk = dipper('sunk')
  private kept = dipper('kept')
  private mark = -1 // 力度条上标的是哪道门
  private streak?: HTMLElement // 正在显示的连击
  private news: { kind: keyof typeof NEWS; wait: number }[] = [] // 排着队等说的话，wait 是还要等几秒
  private telling = 0 // 正在说的这句还剩几秒，这时别的提示先收起来
  private said?: keyof typeof NEWS // 正在说的是哪一句
  private held = 0 // 现在这句至少还要留几秒，这时来的别的话先等着
  private later: { text: string; ms: number; left: number } | null = null
  private doubled = false
  private dealt = '' // 祝福的卡片现在是什么样子
  private liveFor = 0
  private readonly tips: Tip[] = [
    { id: 'tipLaunch', x: 10.75, y: 1.5, show: (g) => g.waiting && !this.guiding },
    { id: 'tipLeft', x: 2.5, y: 1.7, show: (g) => !this.touch && g.phase === 'live' && this.knows('left') < 3 },
    { id: 'tipRight', x: 6.7, y: 1.7, show: (g) => !this.touch && g.phase === 'live' && this.knows('right') < 3 },
    { id: 'tipStarL', x: 2.2, y: 9.6, show: (g) => g.phase === 'live' && !g.open && this.liveFor > 1.5 && this.knows('star') < 1 },
    { id: 'tipStarR', x: 7, y: 9.6, show: (g) => g.phase === 'live' && !g.open && this.liveFor > 1.5 && this.knows('star') < 1 },
    { id: 'tipHome', x: HOME.x, y: HOME.y - 1.15, show: (g) => g.phase === 'live' && g.open && this.knows('home') < 1 },
    { id: 'tipLast', x: 0, y: 0, at: (g) => { const s = g.starAt(g.last); return { x: Math.max(2.2, Math.min(7, s.x)), y: s.y - 1.15 } }, show: (g) => g.phase === 'live' && g.last >= 0 && this.liveFor > 1.5 && this.knows('last') < 2 },
  ]

  constructor(private view: () => View) {
    this.device(matchMedia('(pointer: coarse)').matches)
    for (const k of ['zoneL', 'zoneR']) if (this.knows(k)) $(k).classList.add('done')
    $('tipLaunch').classList.toggle('known', this.knows('aimed') > 1) // 瞄中过两次，只留力度条
  }

  /** 触屏第一次玩，发球前先教：左右各半屏都能按。两边都按过就不再出现。 */
  get guiding() { return this.touch && (this.knows('zoneL') < 1 || this.knows('zoneR') < 1) }

  /** 闪着的门要不要画出来。第一次发射只学蓄力，先不闪。 */
  get aiming() { return this.knows('launch') > 0 }

  private knows(k: string) { return this.learned[k] ?? 0 }
  private learn(k: string) { if (this.knows(k) < 3) { this.learned[k] = this.knows(k) + 1; store.set('learned', JSON.stringify(this.learned)) } }

  /** 触屏和键盘的提示不一样，用哪个就显示哪个。 */
  device(touch: boolean) { this.touch = touch; document.documentElement.classList.toggle('touch', touch) }

  update(game: Game, dt: number) {
    if (game.score !== this.shown) { this.shown = game.score; $('points').textContent = num(game.score); $('score').classList.toggle('long', game.score > 99999) }
    const state = `${game.lit.map(Number).join('')}${game.open}`
    if (state !== this.lit) { this.lit = state; this.goal(game) }
    this.telling = Math.max(0, this.telling - dt); this.held = Math.max(0, this.held - dt)
    if (this.later && (this.later.left -= dt) <= 0) this.later = null
    if (this.later && !this.held) { const { text, ms } = this.later; this.later = null; this.toast(text, false, ms) }
    const say = this.news[0]
    if (say && game.phase === 'live' && !this.telling && (say.wait -= dt) <= 0) { this.news.shift(); this.learn(`news-${say.kind}`); this.said = say.kind; this.hold(NEWS[say.kind], 4200, 1.6); this.telling = 9; if (this.news[0]) this.news[0].wait = 1 }
    const doubled = game.doubleLeft > 0
    if (doubled !== this.doubled) { this.doubled = doubled; $('hud').classList.toggle('doubled', doubled) }
    if (doubled) $('left').style.scale = `${(game.doubleLeft / game.doubleTime).toFixed(3)} 1`
    this.liveFor = game.phase === 'live' ? this.liveFor + dt : 0
    this.gifts(game)
    const zones = game.phase === 'ready' && this.guiding
    if (zones !== !!this.on.zones) { this.on.zones = zones; $('zones').classList.toggle('on', zones) }
    const v = this.view()
    for (const t of this.tips) {
      const show = t.show(game) && (this.telling < 4.5 || t.id === 'tipLaunch'), el = t.el ??= $(t.id)
      if (show !== !!this.on[t.id]) { this.on[t.id] = show; el.classList.toggle('on', show) }
      // 手机上的发射提示固定在拇指附近，不跟桌面位置
      if (!show) continue
      if (t.id === 'tipLaunch' && innerWidth / innerHeight < 0.8) el.style.translate = ''
      else { const at = t.at?.(game) ?? t, p = v.toScreen(at.x, at.y); el.style.translate = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px` }
    }
    if (this.on.tipLaunch) {
      $('power').style.scale = `${game.charge.toFixed(3)} 1`
      const aim = this.aiming ? game.aim : -1
      if (aim !== this.mark) { this.mark = aim; $('tipLaunch').classList.toggle('aiming', aim >= 0); if (aim >= 0) { const [a, b] = AIM[aim]!; Object.assign($('mark').style, { left: `${a * 100}%`, width: `${(b - a) * 100}%` }) } }
    }
  }

  /** 归位的变化动画放完，左右各摆出一个祝福；可以按了再亮起边框。没挑就退出的，再打开时先摆出来。 */
  private gifts(game: Game) {
    const want = game.offer && game.dealt > 0 ? (game.pickable ? 'on open' : 'on') : ''
    if (want === this.dealt || (!want && this.dealt === 'picked')) return
    if (want && !this.dealt) game.offer!.forEach((id, i) => { const c = $(i ? 'giftR' : 'giftL'), g = GIFT_TEXT[id]; c.querySelector('path')!.setAttribute('d', g.icon); c.querySelector('b')!.textContent = g.name; c.querySelector('span')!.innerHTML = breaks(g.text); c.classList.remove('picked') })
    const fresh = want && !this.dealt; this.dealt = want; $('gifts').className = want; if (fresh) this.fit()
  }

  /** 手机和微信能把字号调大。祝福的字跟着放大，放不下时收到刚好放下，不从词中间断开。 */
  fit() {
    const box = $('gifts'); box.style.removeProperty('--k'); let k = 1
    for (const c of [$('giftL'), $('giftR')]) { const s = getComputedStyle(c), room = c.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); for (const w of c.querySelectorAll<HTMLElement>('b,i')) k = Math.min(k, room / w.offsetWidth) }
    if (k < 1) box.style.setProperty('--k', (Math.floor(k * 100) / 100).toString())
  }

  private goal(game: Game) {
    const n = game.count
    this.sky(game.lit)
    $('pips').querySelectorAll('i').forEach((p, i) => p.classList.toggle('lit', i < n))
    $('goal').classList.toggle('open', game.open)
    $('goalText').textContent = game.open ? '把球打进中央' : '点亮八颗星'
    $('goalCount').textContent = game.open ? '' : `${n}/8`
  }

  /** 进入新的一夜：先报夜名，有没见过的花样再说一句。 */
  dusk(game: Game, name: string) {
    this.news = this.news.filter((n) => !(n.kind in twist(game.night)))
    const t = twist(game.night), kind = (['twin', 'meteor'] as const).find((k) => t[k] && this.knows(`news-${k}`) < 1)
    this.night(game); this.toast(`${name} 得分×${game.night}`, false, kind ? 1500 : 2600)
    if (kind) this.news.unshift({ kind, wait: 1.7 })
    this.telling = 0
  }

  /** 排一句没说过的话。 */
  private tell(kind: keyof typeof NEWS, wait: number) { if (this.knows(`news-${kind}`) < 1 && !this.news.some((n) => n.kind === kind)) this.news.push({ kind, wait }) }

  night(game: Game) { $('night').querySelector('b')!.textContent = String(game.night) }

  balls(game: Game) {
    $('balls').setAttribute('aria-label', `剩余 ${game.balls} 球`)
    $('balls').querySelectorAll('i').forEach((b, i) => b.classList.toggle('gone', i >= game.balls))
  }

  /** 要让人看完的话：马上显示，seconds 秒内不让别的话顶掉。 */
  private hold(text: string, ms: number, seconds: number) { this.held = 0; this.toast(text, false, ms); this.held = seconds }

  /** 前一句还没看完，就等一下再说；等了两秒还轮不上，已经过时了，不说。 */
  toast(text: string, big = false, ms = 1600) {
    if (this.held && !big) { this.later = { text, ms, left: 2 }; return }
    this.held = 0; this.later = null
    const t = $('toast'); t.textContent = text; t.className = big ? 'on big' : 'on'
    clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => (t.className = big ? 'big' : ''), ms)
  }

  /** 在得分的地方浮起数字。 */
  private float(e: GameEvent, label = '') {
    const p = this.view().toScreen(e.x!, e.y!), d = document.createElement('div')
    d.className = 'float'; d.textContent = `${label}+${num(e.points!)}`; $('hud').append(d)
    d.animate([{ transform: `translate(${p.x}px,${p.y}px) translate(-50%,-60%) scale(.8)`, opacity: 0 }, { transform: `translate(${p.x}px,${p.y - 26}px) translate(-50%,-60%)`, opacity: 1, offset: 0.25 }, { transform: `translate(${p.x}px,${p.y - 58}px) translate(-50%,-60%)`, opacity: 0 }], { duration: 1000, easing: 'ease-out' }).onfinish = () => d.remove()
    return d
  }

  /** 又亮一颗：只放大刚亮的那一颗，整排一起放大会碰到旁边的余球。 */
  private pop(game: Game) {
    $('goalCount').animate([{ scale: '1.5' }, { scale: '1' }], { duration: 420, easing: 'ease-out' })
    $('pips').children[game.count - 1]?.animate([{ scale: '2.1' }, { scale: '1.3' }], { duration: 420, easing: 'ease-out' })
  }

  react(e: GameEvent, game: Game) {
    switch (e.type) {
      case 'flip':
        if (this.touch) { this.learn(e.index ? 'zoneR' : 'zoneL'); $(e.index ? 'zoneR' : 'zoneL').classList.add('done') }
        if (game.phase === 'live') this.learn(e.index ? 'right' : 'left')
        break
      case 'star':
        this.learn('star'); this.float(e, e.combo ? `连${e.combo} ` : '')
        this.pop(game)
        if (game.next >= 0 && this.knows('star') > 1) this.tell('chain', 1.2) // 第一颗星先学「打中这里」
        break
      case 'launch': this.learn('launch'); break
      case 'gate': this.float(e); if (this.knows('star')) this.tell('gate', 0.4); break // 先学会点星，再教门
      case 'gate-again': if (this.knows('news-gate')) this.tell('shift', 0.2); break
      case 'aimed': this.learn('aimed'); $('tipLaunch').classList.toggle('known', this.knows('aimed') > 1); this.float(e, '正中 '); break
      case 'double': this.double(game); break
      case 'bumper': if (e.combo! > 2) { this.streak?.remove(); this.streak = this.float(e, `连击${e.combo} `) } break
      case 'open': this.learn('last'); break
      case 'wish':
        this.learn('meteor'); this.float(e)
        if (e.index !== undefined) this.pop(game)
        break
      case 'home': this.learn('home'); this.float(e); this.toast('九星归位', true, game.offer ? 700 : 2400); break
      case 'gift': $(e.index ? 'giftR' : 'giftL').classList.add('picked'); $('gifts').className = 'chosen'; this.dealt = 'picked'; setTimeout(() => { if (this.dealt === 'picked') { this.dealt = ''; $('gifts').className = '' } }, 600); break
      case 'save': this.toast('球救回来了，重新发射'); break
      case 'drain': this.balls(game); if (game.balls) this.toast(`还剩 ${game.balls} 球`); break
    }
  }

  /** 第一次加倍要说清为什么，留满 3 秒；以后看得分旁边那一条就够了。刚说到一半就被它顶掉的那句，排回去再说一遍。 */
  private double(game: Game) {
    const first = this.knows('double') < 1, cut = this.telling > 7 && this.said !== 'gate' ? this.said : undefined
    this.learn('double'); this.learn('news-gate'); this.news = this.news.filter((n) => n.kind !== 'gate')
    if (!first) return
    this.said = undefined; if (cut) this.news.unshift({ kind: cut, wait: 0.5 })
    this.hold(`三道门全亮，得分加倍 ${game.doubleTime} 秒`, 3400, 3.2)
    this.telling = 7.9 // 大于 4.5 时，贴在桌面上的提示也先收起来
  }

  /** 有没打完的一局：说明打到哪了，让玩家选。 */
  saved(game: Game) {
    this.kept(game.lit); $('keptScore').textContent = num(game.score)
    $('keptAt').textContent = `第 ${game.night} 夜，剩 ${game.balls} 球`
  }

  get best() { return Number(store.get('best') ?? 0) }
  /** 记下最高分，返回之前的最高分。放弃一局重新开始时也算数。 */
  record(score: number) {
    const best = this.best
    if (score > best) store.set('best', String(score))
    return best
  }

  over(game: Game) {
    const best = this.record(game.score), record = game.score > best
    $('final').textContent = num(game.score)
    $('reach').textContent = `打到第 ${game.night} 夜`; this.sunk(game.lit)
    $('best').textContent = record ? (best ? `新纪录，比之前多 ${num(game.score - best)}` : '新纪录') : best ? (game.score === best ? '追平最高分' : `离最高分还差 ${num(best - game.score)}`) : ''
    setTimeout(() => { $('over').classList.add('on'); $('retry').focus({ preventScroll: true }) }, 1100)
  }

  reset(game: Game) { this.night(game); this.balls(game); this.news = []; this.telling = 0; this.held = 0; this.later = null }
}
