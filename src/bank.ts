// 音色：木、铜、弦、鼓，全部用算式现算，不用素材。在后台线程里提前算好，混响也算进去，玩的时候只播放。
import { hz, make, pluck, RATE, reseed, rnd, soften, strike } from './tone'
export { hz, RATE }
export type Clip = { name: string; ch: Float32Array<ArrayBuffer>[] }

/** 一阵噪声，只留 low～high 之间，按 decay 衰减；rise 是起音时间。 */
function puff(out: Float32Array, low: number, high: number, decay: number, gain: number, rise = 0.0005, sweep = 1) {
  let l = 0, h = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE, s = sweep ** Math.min(1, t / decay), kl = 1 - Math.exp(-2 * Math.PI * high * s / RATE), kh = 1 - Math.exp(-2 * Math.PI * low * s / RATE)
    l += (rnd() - l) * kl; h += (l - h) * kh
    out[i]! += (l - h) * gain * Math.min(1, t / rise) * Math.exp(-6.9 * Math.max(0, t - rise) / decay)
  }
}
/** 鼓皮：音高从 f0 很快落到 f1。二次、三次谐波留给手机喇叭，低音它放不出来。 */
function skin(out: Float32Array, f0: number, f1: number, drop: number, decay: number, gain: number) {
  let p = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE; p += 2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-t / drop)) / RATE
    out[i]! += (Math.sin(p) + 0.42 * Math.sin(2 * p) * Math.exp(-t / decay * 3) + 0.26 * Math.sin(3 * p) * Math.exp(-t / decay * 5)) * gain * Math.min(1, t / 0.001) * Math.exp(-6.9 * t / decay)
  }
}
/** 房间的余音：左右各一组长短不同的回声，返回立体声。 */
function room(dry: Float32Array, wet: number, tail = 0.8): Float32Array<ArrayBuffer>[] {
  return [0, 23].map((off) => {
    const out = new Float32Array(dry.length), sum = new Float32Array(dry.length)
    for (const d of [1557, 1617, 1491, 1422, 1277, 1356]) {
      const n = d + off, buf = new Float32Array(n), fb = 0.7 + tail * 0.2; let k = 0, lp = 0
      for (let i = 0; i < dry.length; i++) { const y = buf[k]!; lp += (y - lp) * 0.55; buf[k] = dry[i]! + lp * fb; sum[i]! += y / 6; k = (k + 1) % n }
    }
    for (const d of [556, 441, 341]) { const n = d + off, buf = new Float32Array(n); let k = 0; for (let i = 0; i < sum.length; i++) { const b = buf[k]!, x = sum[i]!; buf[k] = x + b * 0.5; sum[i] = b - x * 0.5; k = (k + 1) % n } }
    for (let i = 0; i < out.length; i++) out[i] = dry[i]! + sum[i]! * wet
    return out
  })
}
/** 压实：像把鼓皮绷紧，峰值不变但中段更满，听起来有分量。 */
function drive(out: Float32Array, k: number) {
  let top = 0; for (const v of out) top = Math.max(top, Math.abs(v))
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]! / top * k) / Math.tanh(k)
}
const mix = (a: Float32Array, b: Float32Array) => { for (let i = 0; i < a.length; i++) a[i]! += b[i]! }
/** 统一峰值，开头 rise 秒内渐强，结尾淡出，避免断音。 */
function finish(ch: Float32Array<ArrayBuffer>[], rise = 0, peak = 0.9) {
  for (const c of ch) for (let i = 0; i < rise * RATE; i++) c[i]! *= Math.sin(i / (rise * RATE) * Math.PI / 2) ** 2
  let top = 0; for (const c of ch) for (const v of c) top = Math.max(top, Math.abs(v))
  const fade = Math.min(ch[0]!.length, RATE * 0.06)
  for (const c of ch) for (let i = 0; i < c.length; i++) c[i]! *= peak / top * Math.min(1, (c.length - 1 - i) / fade)
  return ch
}

/** 有音高的音色各算几个高度，中间的靠变速补，最多差半个八度。 */
export const PITCHES: Record<string, number[]> = { string: [48, 60, 72, 84], bell: [58, 69, 80], chime: [84] }

const RECIPES: Record<string, () => Float32Array<ArrayBuffer>[]> = {}
const add = (name: string, f: () => Float32Array<ArrayBuffer>[]) => { RECIPES[name] = f }

// 先算最早用到的
for (const v of [0, 1, 2]) {
  const k = 1 + (v - 1) * 0.045
  // 击打声都分几层：几毫秒的脆响给力度，低的鼓身给分量，中频的鼓身让手机喇叭也有劲。末尾的数是峰值，几种声音靠它分主次
  // 把球打出去：闷重一击，后面跟着球飞走的风声
  add(`shot-${v}`, () => {
    const o = make(0.75), wind = make(0.75)
    skin(o, 420 * k, 96 * k, 0.022, 0.24, 1); skin(o, 900 * k, 380 * k, 0.016, 0.12, 0.7); puff(o, 500, 3200, 0.014, 2.2); strike(o, [[640 * k, 0.5, 0.06]]); drive(o, 3.4)
    puff(wind, 420, 1900 * k, 0.55, 1.1, 0.05, 0.3); mix(o, wind); soften(o, 4600); return finish(room(o, 0.2), 0, 0.64)
  })
  // 挡板抬起
  add(`flip-${v}`, () => { const o = make(0.18); skin(o, 300 * k, 120, 0.012, 0.1, 0.9); strike(o, [[520 * k, 0.6, 0.05], [1240 * k, 0.4, 0.025]]); puff(o, 600, 2800, 0.008, 1.3); drive(o, 2.4); soften(o, 4600); return finish([o], 0, 0.66) })
  // 球碰墙，重的时候再叠一声 knock
  add(`tick-${v}`, () => { const o = make(0.18); skin(o, 760 * k, 420 * k, 0.01, 0.08, 0.8); strike(o, [[1290 * k, 0.6, 0.04]]); puff(o, 700, 2800, 0.005, 0.9); soften(o, 4200); return finish([o], 0, 0.6) })
  add(`knock-${v}`, () => { const o = make(0.3); skin(o, 420 * k, 130 * k, 0.018, 0.16, 1); skin(o, 820 * k, 420 * k, 0.012, 0.09, 0.6); puff(o, 500, 2800, 0.012, 1.6); drive(o, 2.8); soften(o, 4400); return finish([o], 0, 0.68) })
  // 弹力柱：猛地弹开，也带一点风
  add(`pop-${v}`, () => {
    const o = make(0.45), wind = make(0.45)
    skin(o, 620 * k, 140 * k, 0.026, 0.26, 1); skin(o, 1100 * k, 460 * k, 0.02, 0.12, 0.6); puff(o, 500, 3000, 0.012, 1.8); drive(o, 3)
    puff(wind, 400, 1700, 0.26, 0.7, 0.02, 0.4); mix(o, wind); soften(o, 4600); return finish([o], 0, 0.62)
  })
}
add('back', () => { const o = make(0.1); strike(o, [[310, 0.8, 0.05], [742, 0.4, 0.03]]); puff(o, 500, 2600, 0.01, 0.5); return finish([o]) })
// 球轻轻落在挡板上
add('thud', () => { const o = make(0.16); skin(o, 380, 240, 0.02, 0.11, 0.8); strike(o, [[860, 0.6, 0.06], [1340, 0.25, 0.03]]); puff(o, 400, 1800, 0.018, 0.6); return finish([o]) })
add('launch', () => { const o = make(0.9); skin(o, 230, 120, 0.05, 0.3, 0.7); puff(o, 160, 520, 0.8, 1.3, 0.12, 2); soften(o, 1800); return finish(room(o, 0.35), 0.02) })
add('kick', () => { const o = make(0.6); puff(o, 200, 700, 0.42, 0.8, 0.04, 2.4); skin(o, 170, 400, 0.08, 0.32, 0.8); soften(o, 2200); return finish(room(o, 0.3), 0.006) })
for (const m of PITCHES.string!) add(`string-${m}`, () => {
  const o = make(m > 80 ? 1.5 : 2.4), f = hz(m); pluck(o, f, m > 80 ? 1.2 : 2.6, Math.min(0.5, 0.1 + f / 2600), 1); pluck(o, f * 1.0016, 1.8, 0.12, 0.35)
  soften(o, 700 + f * 1.4) // 像手指肉拨的软弦，不像钢丝
  strike(o, [[196, 0.05, 0.16], [412, 0.035, 0.1]]) // 琴箱
  return finish(room(o, 0.5), 0.005)
})
for (const m of PITCHES.bell!) add(`bell-${m}`, () => {
  const o = make(3.2), f = hz(m) // 每个音配一个差一点点的，叠起来会微微起伏，像真的铜钟
  strike(o, [[f, 1, 3], [f * 1.0022, 0.45, 2.6], [f * 2.003, 0.46, 1.7], [f * 2.996, 0.26, 1.1], [f * 4.21, 0.07, 0.4]])
  soften(o, 1400 + f); return finish(room(o, 0.6, 1), 0.006)
})
add('chime-84', () => { const o = make(1.4), f = hz(84); strike(o, [[f, 1, 1], [f * 1.003, 0.4, 0.8], [f * 2.76, 0.06, 0.2]]); return finish(room(o, 0.7), 0.006) })
add('drum', () => { const o = make(1.3); skin(o, 210, 92, 0.03, 0.8, 1); skin(o, 420, 236, 0.02, 0.25, 0.3); puff(o, 200, 900, 0.03, 0.4); soften(o, 1500); return finish(room(o, 0.45), 0.003) })
add('tap', () => { const o = make(0.35); skin(o, 430, 290, 0.012, 0.16, 0.9); puff(o, 500, 1800, 0.014, 0.3); soften(o, 2200); return finish(room(o, 0.25)) })
// 打底的软鼓：短、圆，留一点二次谐波让手机喇叭也听得到
add('boom', () => { const o = make(0.34); skin(o, 190, 74, 0.028, 0.26, 1); skin(o, 380, 196, 0.02, 0.1, 0.5); soften(o, 1300); return finish([o], 0.0015) })
// 沙锤：很轻的气声，只给一点颗粒感
add('brush', () => { const o = make(0.12); puff(o, 700, 2200, 0.05, 1, 0.008); soften(o, 2600); return finish([o]) })
add('wood', () => { const o = make(0.3); strike(o, [[618, 1, 0.09], [985, 0.4, 0.05]]); soften(o, 2200); return finish(room(o, 0.25)) })
// 坠落：一声钟往下滑
add('fall', () => { const o = make(1.7); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / RATE; p += 2 * Math.PI * (200 + 520 * Math.exp(-t * 2.4)) / RATE; o[i] = (Math.sin(p) + 0.3 * Math.sin(2.003 * p) + 0.12 * Math.sin(3 * p)) * Math.min(1, t / 0.02) * Math.exp(-3.4 * t) } return finish(room(o, 0.7, 1)) })
// 铺底的长音，8 秒一圈。每个频率在一圈里都是整数个周期，接头听不出来
export const PAD_SECONDS = 8
add('pad', () => [0, 1].map((ch) => {
  const o = make(PAD_SECONDS), n = o.length
  for (const [m, g] of [[48, 0.5], [55, 0.55], [60, 0.6], [67, 0.34], [72, 0.2]] as const) for (const h of [1, 2, 3]) for (const side of [-1, 1]) {
    const cycles = Math.round(hz(m) * h * PAD_SECONDS) + side * (1 + ch), w = 2 * Math.PI * cycles / n, slow = 2 * Math.PI * (1 + (m + h + ch) % 3) / n, ph = rnd() * 3, amp = g / h ** 1.7
    const c = 2 * Math.cos(w), k = 2 * Math.cos(slow); let y1 = Math.sin(ph - w), y2 = Math.sin(ph - 2 * w), s1 = Math.sin(ph - slow), s2 = Math.sin(ph - 2 * slow)
    for (let i = 0; i < n; i++) { const y = c * y1 - y2, s = k * s1 - s2; o[i]! += y * amp * (0.62 + 0.38 * s); y2 = y1; y1 = y; s2 = s1; s1 = s }
  }
  let top = 0; for (const v of o) top = Math.max(top, Math.abs(v)); for (let i = 0; i < n; i++) o[i]! *= 0.8 / top
  return o
}))

export const NAMES = Object.keys(RECIPES)
export const render = (name: string): Clip => { reseed(7 + NAMES.indexOf(name) * 101); return { name, ch: RECIPES[name]!() } }
