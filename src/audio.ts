// 声音：碰撞、星星的钟声，和跟着局面变化的音乐。音色见 bank.ts，这里只管什么时候放、放多响、放在左边还是右边。
import { type Clip, hz, NAMES, PITCHES, RATE, render } from './bank'
import BankWorker from './bank.worker?worker&inline'
import { type GameEvent, type Phase, power } from './game'
import { claim } from './prelude'
import { type Song, SONGS } from './songs'
import { FIELD_W } from './table'

export type SoundMode = 'all' | 'music' | 'effects' | 'off'
export interface Scene { phase: Phase; theme: string; lit: number; speed: number; x: number; charge: number; opening?: boolean }

const LEVEL = 0.54 // 总音量
const MUSIC = 0.66 // 音乐比音效轻，不盖住挡板和碰撞
const AHEAD = 0.25 // 提前排好多少秒的音乐，画面卡一下也不会断

export class Sound {
  mode: SoundMode = 'all'
  private get musical() { return this.mode === 'all' || this.mode === 'music' }
  private get lively() { return this.mode === 'all' || this.mode === 'effects' }
  private ctx?: AudioContext
  private master!: GainNode
  private effects!: GainNode
  private music!: GainNode
  private tone!: BiquadFilterNode
  private bed!: GainNode // 音乐的总音量，打中时往下让一下
  private sway!: GainNode // 长音的起伏
  private pad?: { src: AudioBufferSourceNode; gain: GainNode }
  private roll!: GainNode
  private rollTone!: BiquadFilterNode
  private pull!: GainNode
  private pullTone!: OscillatorNode
  private clips = new Map<string, Clip>()
  private buffers = new Map<string, AudioBuffer>()
  private last: Record<string, number> = {}
  private turn = 0
  private step = 0
  private next = 0
  private quiet = 0 // 音乐让位到什么时候
  private entered = false
  private scene: Scene = { phase: 'ready', theme: 'nacre', lit: 0, speed: 0, x: FIELD_W / 2, charge: 0 }

  /** 声音环境和序曲共用，由外面给。 */
  constructor(private context: () => AudioContext | undefined) {}

  /** 加载时就开始算音色。后台线程用不了时，等空闲了在这里一个个算。 */
  prepare() {
    const slow = () => { const left = NAMES.filter((n) => !this.clips.has(n)); const one = () => { const n = left.shift(); if (!n) return; this.clips.set(n, render(n)); setTimeout(one, 60) }; one() }
    try {
      const w = new BankWorker(); let got = 0
      w.onmessage = (e: MessageEvent<Clip>) => { this.clips.set(e.data.name, e.data); if (++got === NAMES.length) { w.terminate(); performance.mark('fallstar-sound') } }
      w.onerror = () => { w.terminate(); slow() }
    } catch { slow() }
  }
  get awake() { return this.ctx?.state === 'running' }
  get ready() { return this.clips.size === NAMES.length }

  /** 浏览器要求在用户操作里启动声音。 */
  unlock() { this.open(); claim(this.mode !== 'off'); if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume() }
  /** 建好声音环境，先不出声。第一次建可能要几百毫秒，放在加载时做，玩家按第一下才不会顿。 */
  open() {
    if (this.ctx) return
    const c = this.ctx = this.context(); if (!c) return
    const gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g }
    // 只在很多声音叠在一起时压一下，平时不动
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -9; limit.knee.value = 6; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.12; limit.connect(c.destination)
    this.master = gain(this.mode === 'off' ? 0 : LEVEL, limit)
    // 一开始轻轻进来，几秒后才到正常音量，不吓人
    this.effects = gain(this.lively ? 0.3 : 0, this.master); this.music = gain(this.musical ? 1 : 0, this.bed = gain(MUSIC, this.master))
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 900; this.tone.Q.value = 0.4; this.tone.connect(this.music); this.sway = gain(1, this.tone)
    // 滚动声
    const hiss = c.createBuffer(1, RATE, RATE), d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const src = c.createBufferSource(); src.buffer = hiss; src.loop = true
    this.rollTone = c.createBiquadFilter(); this.rollTone.type = 'bandpass'; this.rollTone.Q.value = 0.8
    this.roll = gain(0, this.effects); src.connect(this.rollTone).connect(this.roll); src.start()
    // 蓄力时弦越绷越紧
    this.pull = gain(0, this.effects); this.pullTone = c.createOscillator(); this.pullTone.type = 'triangle'; this.pullTone.connect(this.pull); this.pullTone.start()
  }

  set(mode: SoundMode) {
    this.mode = mode; if (!this.ctx) return
    claim(mode !== 'off')
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(mode === 'off' ? 0 : LEVEL, t, 0.02)
    this.quiet = 0; this.music.gain.cancelScheduledValues(t); this.music.gain.setTargetAtTime(this.musical ? 1 : 0, t, 0.1)
    this.effects.gain.cancelScheduledValues(t); this.effects.gain.setTargetAtTime(this.lively ? 1 : 0, t, 0.05)
  }
  /** 音效和音乐从小声慢慢到正常。第一次出声时用。 */
  private enter() {
    this.entered = true; const t = this.ctx!.currentTime
    if (this.lively) this.effects.gain.setTargetAtTime(1, t + 0.5, 2.6)
    if (this.musical) { this.music.gain.cancelScheduledValues(t); this.music.gain.setValueAtTime(0, t); this.music.gain.linearRampToValueAtTime(1, t + 6); this.quiet = t + 4 }
  }

  private buffer(name: string) {
    const had = this.buffers.get(name); if (had) return had
    const clip = this.clips.get(name); if (!clip) return
    const b = this.ctx!.createBuffer(clip.ch.length, clip.ch[0]!.length, RATE); clip.ch.forEach((d, i) => b.copyToChannel(d, i)); this.buffers.set(name, b)
    return b
  }
  private play(name: string, gain: number, { delay = 0, rate = 1, x = FIELD_W / 2, to = this.effects as AudioNode, hold = 0 } = {}) {
    const c = this.ctx!, buffer = this.buffer(name); if (!buffer || gain < 0.004) return
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = buffer; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g)
    // 声音跟着球在桌子上的左右位置走
    const side = Math.max(-0.6, Math.min(0.6, (x / FIELD_W - 0.5) * 1.3))
    if (Math.abs(side) > 0.05 && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = side; g.connect(p).connect(to) } else g.connect(to)
    const at = c.currentTime + delay; s.start(at)
    if (hold) { g.gain.setValueAtTime(gain, at); g.gain.setTargetAtTime(0, at + hold, 0.06); s.stop(at + hold + 0.4) } // 按住 hold 秒就收，短促有弹性，也省计算
  }
  /** 弹奏一个音：找最接近的高度，再变速补上差的部分。 */
  private note(kind: 'string' | 'bell' | 'chime', midi: number, gain: number, o: Parameters<Sound['play']>[2] = {}) {
    const near = PITCHES[kind]!.reduce((a, b) => Math.abs(b - midi) < Math.abs(a - midi) ? b : a)
    this.play(`${kind}-${near}`, gain, { ...o, rate: hz(midi) / hz(near) })
  }
  private get song() { return SONGS[this.scene.theme] ?? SONGS.nacre! }
  /** 调式里的第 n 个音。星星、弹力柱都从这里取音，所以怎么打都和音乐合得上。 */
  private degree(n: number) { const s = this.song; return s.root + 12 * Math.floor(n / 5) + s.mode[((n % 5) + 5) % 5]! }
  /** 三种录法轮着用，再加一点音高变化，连着响也不像复读。 */
  private vary(name: string, gain: number, x?: number) { this.turn++; this.play(`${name}-${this.turn % 3}`, gain, { rate: 0.97 + Math.random() * 0.06, x }) }
  /** 重要的声音响起时，音乐让一让。 */
  private duck(to: number, seconds: number) {
    const t = this.ctx!.currentTime; if (!this.musical || t + seconds < this.quiet) return
    this.quiet = t + seconds; const g = this.music.gain; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.03); g.setTargetAtTime(1, t + seconds, 0.5)
  }

  /** 打中的一瞬间音乐往下一沉，击打声就显得更有力，不用靠调大声。 */
  private punch(k: number) { const g = this.bed.gain, t = this.ctx!.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(MUSIC * (1 - 0.55 * k), t, 0.006); g.setTargetAtTime(MUSIC, t + 0.08, 0.1) }

  react(e: GameEvent) {
    const c = this.ctx
    if (!c || c.state !== 'running' || !this.lively) return
    const now = c.currentTime, v = Math.min(1, (e.speed ?? 20) / 45), i = e.index ?? 0, x = e.x
    const gap = (k: string, s: number) => { if (now - (this.last[k] ?? -9) < s) return false; this.last[k] = now; return true }
    switch (e.type) {
      case 'flip': this.vary('flip', 0.68, i ? FIELD_W * 0.72 : FIELD_W * 0.28); break
      case 'wall': if (v > 0.06 && gap('wall', 0.035)) { this.vary('tick', 0.08 + v * 0.42, x); if (v > 0.32) this.vary('knock', v * 0.62, x) } break
      case 'flipper': if (v > 0.1 && gap('flipper', 0.05)) this.play('thud', 0.12 + v * 0.5, { x }); break
      case 'shot': {
        // 飞得越快越重、越沉
        const p = power(e.speed); this.punch(0.4 + p * 0.6)
        this.turn++; this.play(`shot-${this.turn % 3}`, 0.62 + p * 0.4, { x, rate: 1.1 - p * 0.14 + Math.random() * 0.03 }); break
      }
      case 'bumper': {
        // 连着撞，音越爬越高
        this.punch(0.5); this.vary('pop', 0.62 + v * 0.2, x); this.note('string', this.degree(2 + (e.combo ?? 1)), 0.24, { x, hold: 0.35 }); break
      }
      case 'sling': this.note('string', this.degree(i ? 3 : 2) - 12, 0.26, { x, hold: 0.3 }); this.vary('knock', 0.6, x); break
      case 'star': this.duck(0.45, 0.7); this.vary('knock', 0.28 + v * 0.22, x); this.note('bell', this.degree(i), 0.3, { x, delay: 0.018 }); this.note('chime', this.degree(i) + 12, 0.07, { x, delay: 0.09 })
        // 连上了：每多一颗，跟着的铃就多爬一级
        if (e.combo) for (let k = 0; k <= Math.min(4, e.combo); k++) this.note('chime', this.degree(5 + k), 0.09, { x, delay: 0.12 + k * 0.07 }); break
      case 'star-again': this.note('bell', this.degree(i), 0.2, { x }); break
      // 三道门是三个往上的音，挪灯时轻轻一碰
      case 'gate': this.note('chime', this.degree(5 + i), 0.13, { x }); this.play('tap', 0.16, { x }); break
      case 'gate-again': this.play('tap', 0.12, { x }); break
      case 'shift': this.play('wood', 0.05, { x: i ? FIELD_W * 0.62 : FIELD_W * 0.38 }); break
      case 'aimed': this.duck(0.5, 0.7); this.note('bell', this.degree(3 + i), 0.24, { x }); this.note('bell', this.degree(5 + i), 0.26, { x, delay: 0.1 }); this.note('chime', this.degree(8 + i), 0.1, { x, delay: 0.2 }); break
      case 'gift': [0, 3, 5].forEach((n, k) => this.note('bell', this.degree(n), 0.24, { delay: k * 0.08, x: i ? FIELD_W * 0.75 : FIELD_W * 0.25 })); this.note('chime', this.degree(10), 0.12, { delay: 0.26 }); break
      case 'double': this.duck(0.35, 1); this.play('drum', 0.4, { delay: 0.05 }); [0, 2, 4, 5].forEach((n, k) => this.note('bell', this.degree(n), 0.2, { delay: 0.05 + k * 0.09 })); this.note('chime', this.degree(10), 0.1, { delay: 0.45 }); break
      case 'open': this.duck(0.3, 1.3); [5, 7, 8, 10].forEach((n, k) => this.note('chime', this.degree(n), 0.15, { delay: 0.28 + k * 0.14 })); this.play('drum', 0.4, { delay: 0.28 }); break
      case 'home': {
        // 一把琴从低刮到高，最后钟鼓齐鸣
        this.duck(0, 2.4)
        for (let k = 0; k < 14; k++) this.note('string', this.degree(k - 2), 0.11 + k * 0.007, { delay: k * 0.055, x: FIELD_W * (0.2 + k * 0.045) })
        this.play('drum', 0.6, { delay: 0.8 }); for (const [n, g] of [[-5, 0.36], [0, 0.38], [3, 0.22], [5, 0.16]] as const) this.note('bell', this.degree(n), g, { delay: 0.8 });
        [5, 7, 8, 10].forEach((n, k) => this.note('chime', this.degree(n), 0.1, { delay: 1.1 + k * 0.16 })); break
      }
      case 'night': this.next = 0; this.play('drum', 0.4); this.play('kick', 0.3); break
      case 'kickback': this.play('kick', 0.36, { x }); this.note('string', this.degree(5), 0.22, { x, delay: 0.04 }); break
      case 'launch': this.play('launch', 0.16 + v * 0.14, { x: FIELD_W * 0.9 }); break
      case 'save': this.note('bell', this.degree(3), 0.22); this.note('bell', this.degree(5), 0.26, { delay: 0.11 }); break
      case 'twin': this.play('launch', 0.2, { x }); this.note('bell', this.degree(5), 0.2, { delay: 0.05 }); this.note('bell', this.degree(7), 0.2, { delay: 0.17 }); break
      case 'drop': this.note('bell', this.degree(0), 0.16, { x }); break
      // 流星从哪边来，一串轻铃就从哪边响到另一边
      case 'meteor': [10, 9, 8, 7, 5].forEach((n, k) => this.note('chime', this.degree(n), 0.055, { delay: k * 0.13, x: x! < FIELD_W / 2 ? 1 + k * 1.8 : FIELD_W - 1 - k * 1.8 })); break
      case 'wish': this.duck(0.4, 0.9); this.vary('knock', 0.4, x); this.note('bell', this.degree(5), 0.28, { x, delay: 0.018 }); [5, 7, 8, 10].forEach((n, k) => this.note('chime', this.degree(n), 0.1, { delay: 0.1 + k * 0.08 })); break
      case 'drain': this.duck(0.15, 1.1); this.play('fall', 0.3); break
      case 'over': [5, 4, 3, 1, 0].forEach((n, k) => this.note('string', this.degree(n), 0.28, { delay: 0.7 + k * 0.32 })); this.note('bell', this.degree(0) - 12, 0.34, { delay: 0.7 + 5 * 0.32 }); this.note('bell', this.degree(0), 0.2, { delay: 0.7 + 5 * 0.32 }); break
    }
  }
  /** 松开挡板的一声轻响。 */
  release(side: number) { if (this.ctx?.state === 'running' && this.lively) this.play('back', 0.16, { x: FIELD_W * (side ? 0.72 : 0.28) }) }

  /** 每帧一次：滚动声、蓄力声，和往后排一小段音乐。 */
  tick(s: Scene) {
    this.scene = s; const c = this.ctx
    if (!c || c.state !== 'running') return
    if (!this.entered) this.enter()
    const t = c.currentTime, v = s.phase === 'live' ? Math.min(1, s.speed / 45) : 0
    this.roll.gain.setTargetAtTime(v ** 1.3 * 0.07, t, 0.05); this.rollTone.frequency.setTargetAtTime(240 + v * 620, t, 0.05)
    this.pull.gain.setTargetAtTime(s.charge > 0 ? 0.015 + s.charge * 0.035 : 0, t, s.charge > 0 ? 0.03 : 0.012)
    if (s.charge > 0) this.pullTone.frequency.setTargetAtTime(hz(this.degree(0) - 12) * 2 ** (s.charge * 1.6), t, 0.03)
    // 每帧备好一个音色，第一次用到时就不会卡
    if (this.buffers.size < this.clips.size) for (const n of this.clips.keys()) if (!this.buffers.has(n)) { this.buffer(n); break }
    this.perform(t, s)
  }
  /** 暂停：正在持续的声音都停住。 */
  hush() {
    const t = this.ctx?.currentTime; if (t === undefined) return
    for (const g of [this.roll, this.pull]) g.gain.setTargetAtTime(0, t, 0.03)
    this.pad?.gain.gain.setTargetAtTime(0, t, 0.15); this.next = 0
  }

  private perform(t: number, s: Scene) {
    if (!this.musical || s.opening) { this.pad?.gain.gain.setTargetAtTime(0, t, 0.2); this.next = 0; return }
    const song = this.song
    if (!this.pad && this.buffer('pad')) { const src = this.ctx!.createBufferSource(), gain = this.ctx!.createGain(); src.buffer = this.buffer('pad')!; src.loop = true; gain.gain.value = 0; src.connect(gain).connect(this.sway); src.start(); this.pad = { src, gain } }
    // 星点得越多越亮；丢球和结束时闷下去
    this.tone.frequency.setTargetAtTime(s.phase === 'over' ? 500 : s.phase === 'ready' ? 1300 : 1900 + s.lit * 750, t, s.phase === 'live' ? 0.8 : 0.15)
    if (this.pad) { this.pad.gain.gain.setTargetAtTime(s.phase === 'over' ? 0.06 : 0.14 + s.lit * 0.004, t, 0.8); this.pad.src.playbackRate.setTargetAtTime(2 ** ((song.root - 60) / 12), t, 0.3) }
    if (s.phase === 'home' || s.phase === 'over') { this.next = 0; return }
    const cell = 15 / song.bpm * (s.lit === 8 ? 0.95 : 1) // 一小格是四分之一拍，八颗全亮后略快
    if (this.next < t) { if (this.next < t - 1) this.step = 0; this.next = t + 0.06 }
    for (; this.next < t + AHEAD; this.next += cell, this.step++) this.bar(this.step, this.next - t + (this.step % 2 ? cell * song.swing : 0), song, s)
  }
  /** 一小格音乐。球一动就有鼓点，点亮的星越多，低音越跳、节奏越密。 */
  private bar(step: number, delay: number, song: Song, s: Scene) {
    const to = this.tone, at = step % 16, bars = Math.floor(step / 16), part = Math.floor(bars / 4) % 4, soft = 0.88 + Math.random() * 0.24, live = s.phase === 'live', lit = s.lit
    const root = song.bass[bars % 4]!
    // 旋律：第一句、第一句的变化、第二句，第四段让给节奏
    const ch = at % 2 ? '.' : (part === 2 ? song.b : part === 3 ? '' : song.a)[(step >> 1) % 32]
    if (ch && ch !== '.') this.note('string', this.degree(Number(ch)), (at % 8 ? 0.17 : 0.22) * soft, { delay, x: FIELD_W * 0.36, to, hold: 0.8 })
    if (!live) { if (at === 0 || at === 6) this.note('string', this.degree(root - 5), 0.16 * soft, { delay, to }); return }
    const low = song.low[at]!
    if (low !== '.' && (lit >= 1 || at < 8)) this.note('string', this.degree(root - 5 + Number(low)), (at ? 0.2 : 0.27) * soft, { delay, to, hold: 0.22 })
    const k = song.kick[at]!
    if (k === 'X' || (k === 'x' && lit >= 2)) { this.play('boom', (k === 'X' ? 0.42 : 0.24) * soft, { delay, to: this.music }); this.pulse(delay, k === 'X' ? 0.55 : 0.75) }
    if (at === 4 || at === 12) this.play('tap', (lit >= 3 ? 0.2 : 0.1) * soft, { delay, x: FIELD_W * 0.42, to, hold: 0.2 })
    if (at % 4 === 2 || (lit >= 4 && at % 2 === 1)) this.play('brush', (at % 4 === 2 ? 0.17 : 0.07) * soft, { delay, x: FIELD_W * 0.64, to })
    if (lit >= 4 && (at === 3 || at === 10)) this.play('wood', 0.07 * soft, { delay, x: FIELD_W * 0.72, to })
    // 应和的短句：第四段是主角，平时垫在后面
    const r = song.riff[at]!
    if (r !== '.' && (part === 3 || lit >= 5)) this.note(part === 3 ? 'string' : 'chime', this.degree(Number(r)), (part === 3 ? 0.15 : 0.045) * soft, { delay, x: FIELD_W * 0.62, to, hold: 0.3 })
    if (lit === 8 && at === 14) this.play('boom', 0.3 * soft, { delay, to: this.music }) // 只差最后一下，往前催一步
  }
  /** 长音随鼓点往下沉一下再回来，听起来有起伏。 */
  private pulse(delay: number, to: number) { const g = this.sway.gain, t = this.ctx!.currentTime + delay; g.setTargetAtTime(to, t, 0.012); g.setTargetAtTime(1, t + 0.07, 0.11) }
}
