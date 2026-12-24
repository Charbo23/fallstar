// 算音色的几样基本工具，bank.ts 和 prelude.ts 都用。
export const RATE = 44100
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
export const make = (seconds: number) => new Float32Array(Math.ceil(seconds * RATE))
let seed = 7
export const reseed = (n: number) => { seed = n }
export const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1

/** 敲击声：几个各自衰减的共振，列出频率、音量、余音秒数。 */
export function strike(out: Float32Array, modes: readonly (readonly [number, number, number])[], gain = 1, at = 0) {
  const from = Math.floor(at * RATE)
  for (const [f, g, d] of modes) {
    if (f > RATE * 0.45) continue
    const w = 2 * Math.PI * f / RATE, r = Math.exp(-6.9 / (d * RATE)), a = 2 * r * Math.cos(w), b = r * r
    let y1 = 0, y2 = -Math.sin(w) * gain * g / r // 从零开始的正弦，起音不会爆
    const end = Math.min(out.length, from + Math.ceil(d * RATE * 1.8)) // 再往后小到听不见，不用算
    for (let i = from; i < end; i++) { const y = a * y1 - b * y2; out[i]! += y; y2 = y1; y1 = y }
  }
}
/** 拨弦：一小段噪声在弦长里来回跑，每跑一圈暗一点。 */
export function pluck(out: Float32Array, f: number, decay: number, bright: number, gain: number) {
  const len = RATE / f - 0.5, n = Math.floor(len), frac = len - n, line = new Float32Array(n + 1), loss = 10 ** (-3 / (f * decay)), pick = Math.max(1, Math.floor(n * 0.18))
  let s = 0; for (let i = 0; i <= n; i++) { s += (rnd() - s) * bright; line[i] = s }
  for (let i = n; i >= pick; i--) line[i]! -= line[i - pick]! * 0.8
  let k = 0, prev = 0
  for (let i = 0; i < out.length; i++) {
    const a = line[k]!, b = line[(k + 1) % (n + 1)]!, y = a * frac + b * (1 - frac) // a 是 n+1 步前的，b 是 n 步前的
    line[k] = (y * 0.5 + prev * 0.5) * loss; prev = y; out[i]! += y * gain; k = (k + 1) % (n + 1)
  }
}
/** 去掉刺耳的高频：连着两遍低通，cut 以上很快变小。人耳对 2～6 千赫最敏感，这一段多了就扎耳朵。 */
export function soften(out: Float32Array, cut: number) {
  const k = 1 - Math.exp(-2 * Math.PI * cut / RATE); let a = 0, b = 0
  for (let i = 0; i < out.length; i++) { a += (out[i]! - a) * k; b += (a - b) * k; out[i] = b }
}
