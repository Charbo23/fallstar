// 序曲：加载时和开始画面的音乐。北斗九星缺一：八个音一路往上走，该响的第九个音每次都空着，等玩家把球发出去才补上。
// 用算式合成，不另外下载。一遍的音符一次排给音频线程，编译画面卡住时也不断。
import { hz, make, pluck, RATE, soften, strike } from './tone'

/**
 * 数字是宫调里的第几个音，5 个音一个八度，点是休止；一行两小节，一格半拍。
 * 四夜的曲子用的也是这五个音（见 songs.ts），接哪一夜都合得上。
 */
export const STARS = ['02354578........', '................', '02345787........', '................', '45787579........', '................', '02354578........', '................'] // 钟
export const REPLY = ['...........8.7.5', '4.5.7.5.4.......', '...........7.5.4', '3.4.5.4.3.......', '...........7.6.5', '4.6.7.6.3.......', '...........8.7.5', '6.7.6.4.5.......'] // 弦来应答，比钟低一个八度
export const BASS = [-5, -5, -6, -6, -5, -5, -6, -7, -6, -6, -4, -7, -5, -5, -7, -5] // 每小节一个，第三拍再拨一下它上面的五度
const NINTH = 10, CELL = 60 / 102 / 2, LEAD = 0.15, LEVEL = 0.4, ROOT = 60, MODE = [0, 2, 4, 7, 9]
export const pitch = (n: number) => ROOT + 12 * Math.floor(n / 5) + MODE[((n % 5) + 5) % 5]!

/** iPhone 开了静音时，声明成媒体播放才有声音。会打断玩家正在听的音乐，所以声音全关时不声明，中途关掉就收回。 */
export function claim(on: boolean) {
  const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession, type = on ? 'playback' : 'auto'
  if (s && s.type !== type) s.type = type
}

interface Playing { out: GainNode; notes: Set<AudioBufferSourceNode>; from: number }

export class Prelude {
  allowed = true // 玩家选了不放音乐就不响
  loading = true
  ctx?: AudioContext
  private bell!: AudioBuffer
  private string?: AudioBuffer
  private now?: Playing
  private owed = false // 响过了，第九个音还没补

  /** 整个游戏共用一个声音环境。 */
  open() {
    if (this.ctx) return this.ctx
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    return Ctx && (this.ctx = new Ctx({ latencyHint: 'interactive' }))
  }
  get playing() { return !!this.now }
  play() {
    if (this.now || !this.allowed || document.hidden) return
    const c = this.open(); if (!c) return
    if (c.state !== 'running') void c.resume()
    this.begin(c)
  }
  /** 淡出。还没响起来的直接撤掉，不漏出半个音。 */
  hush() {
    const p = this.now, c = this.ctx; if (!p || !c) return
    this.now = undefined; const t = c.currentTime
    for (const n of p.notes) n.onended = null
    if (t < p.from) { p.out.disconnect(); return }
    this.owed = true; p.out.gain.cancelScheduledValues(t); p.out.gain.setTargetAtTime(0, t, 0.16)
    for (const n of p.notes) n.stop(t + 1)
    setTimeout(() => p.out.disconnect(), 1200)
  }
  /** 球发出去了：补上一直空着的第九个音。 */
  ninth() {
    const c = this.ctx; if (!this.owed || !c) return
    this.owed = false; if (!this.allowed) return
    const out = c.createGain(); out.gain.value = LEVEL; out.connect(c.destination)
    this.hit(c, out, this.bell, 72, NINTH, c.currentTime, 0.4); this.hit(c, out, this.bell, 72, NINTH - 5, c.currentTime, 0.2)
  }

  private begin(c: AudioContext) {
    if (!this.string) {
      const clip = (d: Float32Array<ArrayBuffer>) => {
        let top = 0; for (const v of d) top = Math.max(top, Math.abs(v))
        for (let i = 0; i < d.length; i++) d[i]! *= Math.min(1, i / 200, (d.length - 1 - i) / 2600) / top
        const b = c.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); return b
      }
      const f = hz(72), bell = make(2.6), string = make(2.2)
      strike(bell, [[f, 1, 2.4], [f * 1.0022, 0.45, 2.1], [f * 2.003, 0.4, 1.2], [f * 2.996, 0.2, 0.7]]); soften(bell, 1900); this.bell = clip(bell)
      pluck(string, hz(60), 2.4, 0.2, 1); soften(string, 1100); this.string = clip(string)
    }
    const out = c.createGain(), echo = c.createDelay(1), back = c.createGain(), dark = c.createBiquadFilter(), t = c.currentTime, from = t + LEAD
    out.gain.setValueAtTime(LEVEL * 0.45, t); out.gain.linearRampToValueAtTime(LEVEL, from + 3) // 轻轻进来
    echo.delayTime.value = CELL * 1.5; back.gain.value = 0.34; dark.type = 'lowpass'; dark.frequency.value = 1600
    out.connect(c.destination); out.connect(echo).connect(dark).connect(back).connect(echo); back.connect(c.destination)
    this.now = { out, notes: new Set(), from }; this.pass(c, this.now, from)
  }
  /** 弹一个音：n 是第几个音，base 是音色本来的高度，靠变速弹成别的高度。 */
  private hit(c: AudioContext, to: AudioNode, buffer: AudioBuffer, base: number, n: number, at: number, gain: number, pan = 0) {
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = buffer; s.playbackRate.value = 2 ** ((pitch(n) - base) / 12); g.gain.value = gain; s.connect(g)
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(to) } else g.connect(to)
    s.start(at); return s
  }
  /** 排好一遍，约 38 秒；放到最后两小节时排下一遍。 */
  private pass(c: AudioContext, p: Playing, at: number) {
    const add = (buffer: AudioBuffer, base: number, n: number, cell: number, gain: number, pan = 0, then?: () => void) => {
      const s = this.hit(c, p.out, buffer, base, n, at + cell * CELL, gain, pan); p.notes.add(s); s.onended = () => { p.notes.delete(s); then?.() }
    }
    const each = (rows: string[], f: (n: number, i: number) => void) => [...rows.join('')].forEach((ch, i) => { if (ch !== '.') f(Number(ch), i) })
    each(STARS, (n, i) => add(this.bell, 72, n, i, i % 2 ? 0.26 : 0.32, (i % 16) * 0.12 - 0.42)) // 星从左到右一颗颗亮起来
    each(REPLY, (n, i) => add(this.string!, 60, n - 5, i, 0.34, -0.2))
    BASS.forEach((n, bar) => {
      add(this.string!, 60, n, bar * 8, 0.36, 0, bar === 13 ? () => this.pass(c, p, at + BASS.length * 8 * CELL) : undefined)
      add(this.string!, 60, n + 3, bar * 8 + 4, 0.16)
    })
  }
}
export const prelude = new Prelude()
