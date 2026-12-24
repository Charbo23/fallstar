// 震动。只有安卓的浏览器有这个接口，iPhone 的网页没有（2026-12-24 查过，绕过去的办法从 iOS 26.5 起也失效了）。
import { type GameEvent, power } from './game'

/** 毫秒；数组是「震、停、震……」。后一个数是分量：正在震重的时，轻的不打断它。 */
type Feel = [number | number[], number]
const GAP = 45 // 轻的之间至少隔这么久，连着来会糊成一片
const NOTCHES = 6 // 蓄力从头到满一共几格

function feel(e: GameEvent): Feel | undefined {
  switch (e.type) {
    case 'flip': return [10, 1]
    case 'star-again': return [12, 1]
    case 'launch': case 'shot': return [Math.round(12 + power(e.speed) * 20), 2] // 越快越重
    case 'bumper': return [18, 2]
    case 'sling': return [16, 2]
    case 'kickback': return [30, 2]
    case 'star': return [26, 3]
    case 'gate': return [14, 2]
    case 'aimed': return [[14, 50, 24], 3]
    case 'gift': return [[14, 40, 22], 4]
    case 'double': return [[16, 60, 16, 60, 32], 3]
    case 'twin': return [[14, 60, 14], 3]
    case 'save': return [[14, 90, 24], 3]
    case 'wish': return [[14, 50, 14, 50, 30], 3]
    case 'open': return [[16, 124, 16, 124, 16, 124, 32], 3] // 和四声轻铃同步
    case 'drain': return [[70, 50, 30], 3]
    case 'home': return [[...Array.from({ length: 14 }, () => [10, 45]).flat(), 120], 4] // 琴从低刮到高，最后钟鼓齐鸣
  }
}

export class Haptics {
  on = true
  private until = 0
  private weight = 0
  private last = -1e9
  private notch = 0

  constructor(private send: (p: number | number[]) => void, private now = () => performance.now()) {}

  react(e: GameEvent) { const f = feel(e); if (f) this.play(...f) }
  /** 蓄力像拧棘轮，一格一下，越满越重。 */
  charge(k: number) {
    const n = Math.floor(k * NOTCHES)
    if (n > this.notch) this.play(8 + n * 2, 1)
    this.notch = n
  }
  play(p: number | number[], weight = 2) {
    if (!this.on) return
    const t = this.now()
    if (t < this.until && weight < this.weight) return
    if (weight === 1 && t - this.last < GAP) return
    this.last = t; this.weight = weight; this.until = t + (typeof p === 'number' ? p : p.reduce((a, b) => a + b, 0))
    this.send(p)
  }
  stop() { this.notch = 0; if (this.now() < this.until) { this.until = 0; this.send(0) } }
}
