// 玩法图：直接用桌面布局数据画，桌子改了图自动跟着变。
import { FIGURE } from './art'
import type { Game } from './game'
import { breaks, GIFT_TEXT } from './ui'
import { AIM, BUMPERS, FIELD_W, FLIPPERS, GATE_Y, GATES, HOME, KICKBACKS, LANES, LANE_X, LAUNCH, LINKS, RAILS, SLING, TABLE_H, TABLE_W, TARGETS } from './table'

// 桌子左右各留一块放标注；y 朝上，画的时候翻过来
const SIDE = 5.6, W = TABLE_W + SIDE * 2, TOP = TABLE_H + 0.4, H = TOP - 0.4
const f = (n: number) => +n.toFixed(2)
const Y = (y: number) => f(TOP - y)

interface Note { x: number; y: number; side: 'left' | 'right'; name: string; text: string }
const star = TARGETS[1]!, flip = FLIPPERS[1]!, back = KICKBACKS[0]!
const NOTES: Note[] = [
  { x: star.x, y: (star.y0 + star.y1) / 2, side: 'left', name: '八颗星', text: '挨个点亮' },
  { x: HOME.x + HOME.R, y: HOME.y, side: 'right', name: '中央', text: '最后打进这里' },
  { x: back.x, y: back.y + 0.6, side: 'left', name: '回弹口', text: '亮着就能救球' },
  { x: flip.x + Math.cos(flip.rest) * 0.9, y: flip.y + Math.sin(flip.rest) * 0.9, side: 'right', name: '挡板', text: '把球打回去' },
]

export function drawHelp(el: HTMLElement) {
  const line = (x1: number, y1: number, x2: number, y2: number, c: string) => `<line class="${c}" x1="${f(x1)}" y1="${Y(y1)}" x2="${f(x2)}" y2="${Y(y2)}"/>`
  const ring = (p: { x: number; y: number }, r: number, c: string) => `<circle class="${c}" cx="${f(p.x)}" cy="${Y(p.y)}" r="${r}"/>`
  const svg = [
    `<path class="edge" d="M0 ${Y(0.6)}V${Y(15)}A5 5 0 0 1 ${TABLE_W} ${Y(15)}V${Y(0.6)}"/>`,
    line(FIELD_W, 0.6, FIELD_W, 14, 'wall'),
    ...BUMPERS.map((b) => ring(b, b.R, 'wall')),
    ...[(x: number) => x, (x: number) => FIELD_W - x].flatMap((m) => [`<path class="wall" d="M${SLING.map(([x, y]) => `${f(m(x))} ${Y(y)}`).join('L')}Z"/>`, ...RAILS.map(([a, b]) => line(m(a[0]), a[1], m(b[0]), b[1], 'wall'))]),
    ...TARGETS.map((t) => line(t.x, t.y0, t.x, t.y1, 'star')),
    ...LANES.map((s) => ring(s, 0.42, 'spot')),
    ...LANE_X.map((x) => line(x, 16.6, x, 17.4, 'wall')),
    ring(HOME, 0.7, 'home'), ring(HOME, 0.26, 'spot'),
    ...KICKBACKS.map((k) => `<path class="back" d="M${f(k.x - 0.24)} ${Y(k.y + 0.1)}l.24 -.3l.24 .3M${f(k.x - 0.24)} ${Y(k.y + 0.6)}l.24 -.3l.24 .3"/>`),
    ...FLIPPERS.map((p) => line(p.x, p.y, p.x + Math.cos(p.rest) * p.len, p.y + Math.sin(p.rest) * p.len, 'flip')),
    ring({ x: LAUNCH.x, y: LAUNCH.y }, 0.27, 'spot'),
    ...NOTES.map((n) => line(n.x, n.y, n.side === 'left' ? -0.7 : TABLE_W + 0.7, n.y, 'lead')),
  ].join('')
  const notes = NOTES.map((n) => `<p class="${n.side}" style="top:${f((TOP - n.y) / H * 100)}%"><b>${n.name}</b>${n.text}</p>`).join('')
  el.innerHTML = `<svg viewBox="${-SIDE} 0 ${W} ${H}" aria-hidden="true">${svg}</svg>${notes}`
}

/** 第二页：怎么多得分。每样一张小图一句话，图也从桌面数据画。 */
export function drawMore(el: HTMLElement, game: Game) {
  const Y0 = 19.4, y = (v: number) => f(Y0 - v), box = `0.9 0 7.4 4.6`
  const line = (x1: number, y1: number, x2: number, y2: number, c: string) => `<line class="${c}" x1="${f(x1)}" y1="${y(y1)}" x2="${f(x2)}" y2="${y(y2)}"/>`
  const dot = (x: number, v: number, r: number, c: string) => `<circle class="${c}" cx="${f(x)}" cy="${y(v)}" r="${r}"/>`
  /** 顶部三道门：lit 是亮着的，hot 是闪着的。 */
  const gates = (lit: number[], hot = -1) => [...LANE_X.map((x) => line(x, 16.6, x, 17.4, 'post')), ...GATES.map((g, i) => dot(g.x, GATE_Y, 0.36, i === hot ? 'hot' : 'off') + (lit.includes(i) ? dot(g.x, GATE_Y, 0.24, 'on') : ''))].join('')
  const arrow = (x1: number, x2: number, v: number) => line(x1, v, x2, v, 'arrow') + `<path class="arrow" d="M${f(x2 - 0.25)} ${y(v + 0.22)}L${f(x2)} ${y(v)}L${f(x2 - 0.25)} ${y(v - 0.22)}"/>`
  const g1 = GATES[1]!, g2 = GATES[2]!, [a, b] = AIM[2]
  const xs = FIGURE.map((p) => p.x), ys = FIGURE.map((p) => p.y), low = Math.min(...xs), high = Math.max(...xs), mid = { x: (low + high) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }, k = 6.2 / (high - low)
  const star = (i: number) => { const p = FIGURE[i]!; return { x: 4.6 + (p.x - mid.x) * k, y: 17.1 + (p.y - mid.y) * k } }
  const cards: [string, string, string][] = [
    ['三道门', '三道全亮，得分加倍', gates([0, 1, 2]) + `<text x="4.6" y="${y(18.1)}">×2</text>`],
    ['挪灯', '抬挡板，灯挪到下一道门', gates([0, 2]) + dot(g1.x, 18.7, 0.24, 'ball') + line(g1.x, 18.3, g1.x, 17.5, 'way') + arrow(g1.x + 0.1, g2.x - 0.05, 16.05)],
    ['瞄门', '蓄到亮格就松手', gates([], 2) + `<path class="way" d="M8.1 ${y(15.4)}V${y(16.6)}A3.3 3 0 0 0 5.9 ${y(18.9)}"/>` + dot(8.1, 15.4, 0.24, 'ball') + `<rect class="off" x="1.6" y="${y(15.85)}" width="5.4" height=".5" rx=".2"/><rect class="zone" x="${f(1.6 + a * 5.4)}" y="${y(15.85)}" width="${f((b - a) * 5.4)}" height=".5" rx=".12"/>`],
    ['连星', '先打闪的，越连越多分', LINKS.map(([p, q]) => line(star(p).x, star(p).y, star(q).x, star(q).y, p === 3 && q === 4 ? 'way' : 'off')).join('') + FIGURE.map((_, i) => dot(star(i).x, star(i).y, i === 4 ? 0.36 : 0.2, i === 4 ? 'hot' : i < 4 ? 'on' : 'off')).join('')],
  ]
  el.innerHTML = cards.map(([name, text, svg]) => `<figure><svg viewBox="${box}" aria-hidden="true">${svg}</svg><figcaption><b>${name}</b>${breaks(text)}</figcaption></figure>`).join('')
  // 祝福：每次打开都重写，带上这一局已经挑了哪些
  const two = [3.0, 6.2].map((x, i) => `<rect class="${i ? 'hot' : 'off'}" x="${x - 1.2}" y=".8" width="2.4" height="3" rx=".3"/>` + `<path class="arrow" d="M${x + (i ? -0.4 : 0.4)} 1.8l${i ? '' : '-'}.5 .5l${i ? '-' : ''}.5 .5"/>`).join('')
  const mine = game.gifts.map((id) => GIFT_TEXT[id].name).join('、')
  el.innerHTML += `<figure class="wide"><svg viewBox="${box}" aria-hidden="true">${two}</svg><figcaption><b>祝福</b><span>第 1、3、5 夜过后，</span><span>各挑一个</span>${mine ? `<em>这局有：${mine}</em>` : ''}</figcaption></figure>`
}
