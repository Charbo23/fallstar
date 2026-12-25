import { Sound, type SoundMode } from './audio'
import { Game, type GameEvent, parseRun, whereAt } from './game'
import { Haptics } from './haptics'
import { drawHelp, drawMore } from './help'
import { Input } from './input'
import { Pacer } from './pacer'
import { claim, prelude } from './prelude'
import { themeId, themeName } from './theme'
import { $, store, UI } from './ui'
import { View, type Quality } from './view'

const params = new URLSearchParams(location.search)
const coarse = matchMedia('(pointer: coarse)').matches
const SCALES = [1, 0.85, 0.72, 0.6, 0.5]
const LEVELS: Record<string, number> = { low: 3, mid: 2, high: 0 } // 手动选的画质固定在哪一档；没选就按实测自动调
const quality: Quality = coarse
  ? { taps: 5, samples: 4, mirror: true, floor: 2048 }
  : { taps: 8, samples: 4, mirror: true, floor: 3072 }

const canvas = $<HTMLCanvasElement>('c')
const game = new Game()
const sound = new Sound(() => prelude.open())
let opening = true // 开始画面：每一局第一次蓄力之前，放序曲
let fixed: number | undefined = params.has('level') ? Number(params.get('level')) : LEVELS[store.get('quality') ?? '']
let running = false, paused = false, level = fixed ?? 0
const active = () => running && !paused && game.phase !== 'over'
const input = new Input([canvas, $('giftL'), $('giftR')], active, () => game.waiting && !ui.guiding, () => sound.unlock())
let view: View
const ui = new UI(() => view)

// ---------- 进度，只存在本机 ----------
const SAVE_AT = new Set<GameEvent['type']>(['gift', 'star', 'wish', 'home', 'night', 'save', 'drain', 'over'])
const keep = () => { const r = game.snapshot(); store.set('run', r ? JSON.stringify(r) : ''); store.set('progress', whereAt(r, ui.best)) }
const left = parseRun(store.get('run')) // 上次没打完的一局
if (left) game.resume(left)
keep() // 旧版玩过的人只有最高分，打开一次就补上首页那句话

// ---------- 加载 ----------
const nap = () => new Promise<void>((ok) => { let done = false; const go = () => { if (!done) { done = true; ok() } }; requestAnimationFrame(go); setTimeout(go, 60) })
const TOTAL = 7
let stage = 0
let lightAt = 0
/** 每完成一步亮一颗星。加载很快时隔 0.1 秒亮一颗，否则动画一闪就没了；加载慢时不额外等。 */
async function progress() {
  stage++; performance.mark(`fallstar-stage-${stage}`); if (stage === 1) loading.say('星星正在一颗颗亮起来')
  const k = Math.min(TOTAL, stage), now = performance.now(), wait = Math.max(0, lightAt - now)
  lightAt = now + wait + 100
  setTimeout(() => {
    document.querySelectorAll('#load svg circle:not(#ninth)').forEach((c, i) => { if (i < k) c.classList.add('lit') })
    document.querySelectorAll('#load svg line').forEach((c, i) => { if (i < k - 1) c.classList.add('lit') })
  }, wait)
  await nap()
}

async function start() {
  sound.prepare()
  try { view = new View(canvas, quality) } catch { fail('这个浏览器画不了 3D，换系统浏览器试试', true); return } // 重新加载也没用，不放按钮
  view.calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  await Promise.race([document.fonts.load('30px fs-title', '角'), new Promise((ok) => setTimeout(ok, 2500))]).catch(() => {}) // 桌面上的字要用它画
  await view.build(progress)
  sound.open()
  if (level >= 3) view.setMirror(false)
  resize()
  view.update(game, 0.001); view.render() // 第一帧在加载层后面画完，避免露出卡顿
  await progress(); loading.say('缺的那颗，正要落下来'); loading.done()
  await new Promise((ok) => setTimeout(ok, Math.max(0, lightAt - performance.now()) + 100))
  $('load').classList.add('done'); skin(game.night)
  const at = view.ballOnScreen(game), fall = $('fall'), from = new DOMMatrix(getComputedStyle(fall).transform)
  const drop = fall.animate([
    { transform: `translate(${from.e}px,${from.f}px) scale(1)`, offset: 0, easing: 'cubic-bezier(.3,-.3,.7,.4)' },
    { transform: `translate(${from.e + (at.x - from.e) * 0.35}px,${from.f - 24}px) scale(1.25)`, offset: 0.35, easing: 'cubic-bezier(.5,0,.9,.6)' },
    { transform: `translate(${at.x}px,${at.y}px) scale(.9)`, offset: 1 },
  ], { duration: view.calm ? 200 : 820, fill: 'forwards' })
  running = true; prelude.loading = false; last = performance.now(); if (!params.has('still')) requestAnimationFrame(frame)
  await Promise.race([drop.finished, new Promise((ok) => setTimeout(ok, 1200))])
  fall.remove(); view.react({ type: 'kickback', x: game.world.ball.x, y: game.world.ball.y })
  ui.reset(game); $('hud').classList.add('on')
  if (left) { ui.saved(game); setPaused(true, 'saved') }
  setTimeout(() => $('load').remove(), 1400)
  performance.mark('fallstar-ready')
}
/** 加载画面那行字，在 index.html 里：慢了、主程序没下来，也由那边说。 */
declare const loading: { say(text: string): void; fail(text: string, once?: boolean): void; done(): void }
function fail(text: string, once = false) { prelude.loading = false; prelude.hush(); loading.fail(text, once) }

// ---------- 界面 ----------
function react(e: GameEvent) {
  view.react(e); sound.react(e); ui.react(e, game)
  if (e.type === 'launch') prelude.ninth()
  haptics.react(e)
  if (e.type === 'home') setTimeout(() => skin(game.phase === 'home' ? game.night + 1 : game.night), 700)
  else if (e.type === 'night') { skin(game.night); ui.dusk(game, themeName(game.night)) }
  else if (e.type === 'over') ui.over(game)
  if (SAVE_AT.has(e.type)) keep()
}
/** 界面文字的颜色跟着桌子换。 */
function skin(n: number) { document.documentElement.dataset.theme = themeId(n) }
/** 只开这一块面板，焦点给主按钮，回车就能继续。 */
function show(panel?: string) {
  for (const id of ['paused', 'saved', 'help']) $(id).classList.toggle('on', id === panel)
  if (panel) $(panel).querySelector<HTMLElement>('.main')!.focus({ preventScroll: true })
}
/** 焦点留在按钮上时，空格和回车会再点一次按钮。 */
const unfocus = () => (document.activeElement as HTMLElement | null)?.blur()
/** 暂停，并打开一块面板。每块面板的第一个按钮都是「继续」这类主按钮。 */
function setPaused(on: boolean, panel: 'paused' | 'saved' | 'help' = 'paused') {
  if (!running || game.phase === 'over' || paused === on) return
  paused = on; input.clear(); game.releaseAll()
  show(on ? panel : undefined)
  if (on) { sound.hush(); haptics.stop(); if (panel !== 'saved') prelude.hush(); keep() }
  else { unfocus(); game.dealt = 0; warm = 0; last = performance.now(); requestAnimationFrame(frame) }
}
function again() {
  $('over').classList.remove('on'); ui.record(game.score); game.restart(); keep(); game.take(); input.clear()
  skin(1); ui.reset(game); unfocus(); opening = true
}
/** 玩法面板：打开就暂停，从暂停面板也能进。 */
let within = false // 说明是从暂停里打开的
function help() {
  within = paused; setPaused(true, 'help')
  if (!paused) return
  if (!$('map').firstChild) drawHelp($('map'))
  drawMore($('more'), game)
  turn('1')
  show('help')
}
/** 玩法说明翻到第几页。 */
function turn(page: string) { $('help').dataset.page = page; for (const b of document.querySelectorAll<HTMLElement>('.tabs button')) b.ariaSelected = String(b.dataset.to === page) }
for (const b of document.querySelectorAll<HTMLElement>('.tabs button')) b.onclick = () => turn(b.dataset.to!)
$('pause').onclick = () => setPaused(true)
$('ask').onclick = $('how').onclick = help
$('gotit').onclick = $('resume').onclick = $('shut').onclick = () => { sound.unlock(); setPaused(false) }
/** 叉和 Esc：退回上一层。从暂停里打开的说明回到暂停，其余回到游戏。 */
function back() { sound.unlock(); if (within && $('help').classList.contains('on')) { within = false; show('paused') } else setPaused(false) }
$('away').onclick = back
$('goOn').onclick = () => { sound.unlock(); setPaused(false); if (game.night > 1) ui.dusk(game, themeName(game.night)) }
$('again').onclick = $('anew').onclick = () => { sound.unlock(); again(); setPaused(false) }
$('retry').onclick = () => { sound.unlock(); again() }

// ---------- 设置，都存在本机 ----------
const box = (id: string) => $<HTMLInputElement>(id)
function setSound(m: SoundMode) {
  sound.set(m); if (!(prelude.allowed = m === 'all' || m === 'music')) prelude.hush()
  box('music').checked = prelude.allowed; box('effects').checked = m === 'all' || m === 'effects'
  if (m !== 'off') loud = m
  store.set('sound', m)
}
let loud: SoundMode = 'all' // 按 M 静音之前开着哪些
const savedSound = store.get('sound') ?? (store.get('muted') === '1' ? 'off' : 'all') // 旧版只记了关没关
setSound((['all', 'music', 'effects', 'off'] as const).find((m) => m === savedSound) ?? 'all')
$('music').onchange = $('effects').onchange = () => { const m = box('music').checked, e = box('effects').checked; sound.unlock(); setSound(m ? (e ? 'all' : 'music') : e ? 'effects' : 'off') }

const canBuzz = coarse && 'vibrate' in navigator
const haptics = new Haptics((p) => { navigator.vibrate(p) })
haptics.on = canBuzz && store.get('buzz') !== '0'; $('buzzRow').hidden = !canBuzz
box('buzz').checked = haptics.on
$('buzz').onchange = () => { haptics.on = box('buzz').checked; store.set('buzz', haptics.on ? '1' : '0'); haptics.play(30) } // 打开时震一下，让人知道是什么感觉

addEventListener('keydown', (e) => {
  if (e.repeat) return
  if (e.code === 'Escape' || e.code === 'KeyP') { if (paused) back(); else setPaused(true) }
  if (e.code === 'KeyM') { sound.unlock(); setSound(sound.mode === 'off' ? loud : 'off') }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { setPaused(true); void prelude.ctx?.suspend() } else if (prelude.playing) void prelude.ctx?.resume()
})
addEventListener('blur', () => { input.clear(); game.releaseAll() })
addEventListener('pagehide', () => setPaused(true))
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setPaused(true) })
canvas.addEventListener('webglcontextrestored', () => location.reload())

function resize() {
  if (game.offer) ui.fit()
  const dpr = Math.min(devicePixelRatio || 1, 2)
  view.resize(innerWidth, innerHeight, dpr * SCALES[level]!)
  if (paused) { view.update(game, 0.001); view.render() }
}
let resizing = 0
addEventListener('resize', () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(() => { if (running) resize() }) })

// ---------- 主循环 ----------
let last = 0, warm = 0
let pacer = new Pacer(level, SCALES.length - 1)
const stats = { fps: 0, cpu: 0, level, latency: [] as number[], calls: 0, triangles: 0 }

function frame() {
  if (paused) return
  requestAnimationFrame(frame)
  const now = performance.now(), dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
  // 每个操作在它真正发生的时刻生效
  let at = now - dt * 1000
  const acts = input.queue.splice(0)
  for (const a of acts) {
    const t = Math.min(now, Math.max(at, a.t))
    game.advance((t - at) / 1000); at = t
    game[a.kind](a.control)
    if (a.kind === 'release' && a.control !== 'plunge') sound.release(a.control === 'left' ? 0 : 1)
  }
  game.advance((now - at) / 1000)
  for (const e of game.take()) react(e)
  if (input.touch !== ui.touch) ui.device(input.touch)
  haptics.charge(game.charge)
  if (opening) { if (game.charge > 0 || game.phase !== 'ready') { opening = false; prelude.hush() } else if (sound.awake) prelude.play() }
  const b = game.world.ball
  sound.tick({ phase: game.phase, theme: themeId(game.night), lit: game.count, speed: Math.hypot(b.vx, b.vy), x: b.x, charge: game.charge, opening })
  view.fade = Math.min(1, view.fade + dt * 1.3)
  view.aiming = ui.aiming
  view.update(game, dt); ui.update(game, dt); view.render()
  const end = performance.now()
  for (const a of acts) if (a.kind === 'press') { stats.latency.push(end - a.t); if (stats.latency.length > 200) stats.latency.shift() }
  adapt(now - last, end - now); last = now
}

function adapt(ms: number, cpu: number) {
  if (warm++ < 60 || ms > 250) return // 刚开始或刚切回来的几帧不算
  const changed = pacer.frame(ms, cpu)
  if (changed && fixed === undefined) { level = pacer.level; view.setMirror(level < 3); resize() }
  stats.fps = 1000 / (pacer.median || 16.7); stats.cpu = pacer.script; stats.level = level
  stats.calls = view.renderer.info.render.calls; stats.triangles = view.renderer.info.render.triangles
  if (params.has('debug') && warm % 30 === 0) $('debug').textContent = `${stats.fps.toFixed(0)} fps  脚本 ${stats.cpu.toFixed(1)} ms  档位 ${level}  绘制 ${stats.calls} 次  ${canvas.width}×${canvas.height}`
}
if (params.has('debug')) { const d = document.createElement('div'); d.id = 'debug'; document.body.append(d) }
for (const r of document.querySelectorAll<HTMLInputElement>('[name=quality]')) {
  r.checked = r.value === (store.get('quality') || 'auto')
  r.onchange = () => { store.set('quality', r.value); fixed = LEVELS[r.value]; level = fixed ?? 0; pacer = new Pacer(level, SCALES.length - 1); warm = 0; view.setMirror(level < 3); resize() }
}
// 加载时的序曲。从网站首页点进来的，浏览器多半准许直接出声，等首屏画出来就开始；直接打开网址的，要等玩家点一下
if (document.referrer.startsWith(`${location.origin}/`)) requestAnimationFrame(() => setTimeout(() => { if (prelude.loading) prelude.play() }))
for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, () => {
  if (prelude.loading && prelude.allowed) { prelude.play(); claim(true); void prelude.ctx?.resume() }
})
Object.assign(window, { fallstar: { game, ui, stats, input, sound, prelude, haptics, get view() { return view } } })
start().catch((e: unknown) => { console.error(e); fail('没有加载完，再试一次') })
