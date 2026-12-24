import { expect, it } from 'vitest'
import { hz, NAMES, PAD_SECONDS, RATE, render } from '../src/bank'
import { BASS, pitch, REPLY, STARS } from '../src/prelude'
import { SONGS } from '../src/songs'

const clips = Object.fromEntries(NAMES.map((n) => [n, render(n).ch]))

it('音色都是正常的数，不削顶，结尾收干净，总共不占太多内存', () => {
  let bytes = 0
  for (const [name, ch] of Object.entries(clips)) for (const d of ch) {
    bytes += d.byteLength; let top = 0; for (const v of d) { if (!Number.isFinite(v)) throw new Error(`${name} 有坏数`); top = Math.max(top, Math.abs(v)) }
    expect(top, name).toBeLessThanOrEqual(0.901); expect(top, name).toBeGreaterThan(0.3)
    if (name !== 'pad') expect(Math.abs(d.at(-1)!), name).toBeLessThan(0.001)
  }
  expect(bytes / 1048576).toBeLessThan(16)
})

it('按下就响：打击类音色 2 毫秒内起音', () => {
  for (const n of NAMES.filter((n) => /^(shot|knock|flip|tick|pop|back|thud|drum|tap|wood)/.test(n))) { const d = clips[n]![0]!; let top = 0; for (const v of d) top = Math.max(top, Math.abs(v)); expect(d.findIndex((v) => Math.abs(v) > top * 0.2) / RATE, n).toBeLessThan(0.002) }
})

it('不刺耳：2 千赫以上的能量很少，那一段人耳最敏感', () => {
  for (const [name, [d]] of Object.entries(clips)) {
    const k = 1 - Math.exp(-2 * Math.PI * 2000 / RATE); let a = 0, b = 0, high = 0, all = 0
    for (const v of d!) { a += (v - a) * k; b += (v - a - b) * k; const h = v - a - b; high += h * h; all += v * v }
    expect(high / all, name).toBeLessThan(name === 'string-84' ? 0.6 : 0.25) // 最高那根弦本身就在 1 千赫以上，很少用到
  }
})

it('有音高的音色误差在 8 音分内', () => {
  for (const n of NAMES.filter((n) => /^(string|bell|chime)/.test(n))) {
    const d = clips[n]![0]!, f = hz(Number(n.split('-')[1])), from = Math.floor(RATE * 0.15); let best = -Infinity, at = 0
    for (let l = RATE / f * 0.95; l < RATE / f * 1.05; l += 0.05) { const k = Math.floor(l), r = l - k; let s = 0; for (let i = from; i < from + 8192; i += 2) s += d[i]! * (d[i + k]! * (1 - r) + d[i + k + 1]! * r); if (s > best) { best = s; at = l } }
    expect(Math.abs(1200 * Math.log2(RATE / at / f)), n).toBeLessThan(8)
  }
})

it('铺底长音首尾相接，循环时没有咔哒声', () => {
  for (const d of clips.pad!) { expect(d.length).toBe(PAD_SECONDS * RATE); let step = 0; for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i]! - d[i - 1]!)); expect(Math.abs(d[0]! - d.at(-1)!)).toBeLessThanOrEqual(step * 1.05) }
})

it('每首曲子两句各四小节，节奏一小节 16 格，第一格有重鼓', () => {
  for (const [name, s] of Object.entries(SONGS)) { expect(s.mode, name).toHaveLength(5); expect(s.bass).toHaveLength(4); for (const t of [s.a, s.b]) expect(t, name).toMatch(/^[0-9.]{32}$/); for (const t of [s.riff, s.low]) expect(t, name).toMatch(/^[0-9.]{16}$/); expect(s.kick, name).toMatch(/^X[Xx.]{15}$/) }
})

it('序曲：每次上行都是八个音，第九个空着；用的音四夜都有，接哪一夜都合得上', () => {
  for (const rows of [STARS, REPLY]) { expect(rows).toHaveLength(8); for (const r of rows) expect(r).toMatch(/^[0-9.]{16}$/) }
  expect(BASS).toHaveLength(16)
  for (const r of STARS.filter((r) => /\d/.test(r))) expect(r).toMatch(/^\d{8}\.{8}$/)
  REPLY.forEach((r, i) => { if (/\d/.test(STARS[i]!)) expect(r.slice(0, 11), '弦要等钟停一拍半再进').toBe('.'.repeat(11)) })
  const used = new Set([...[...STARS.join('')].filter((c) => c !== '.').map(Number), ...[...REPLY.join('')].filter((c) => c !== '.').map((c) => Number(c) - 5), ...BASS, ...BASS.map((n) => n + 3)].map((n) => pitch(n) % 12))
  for (const [name, s] of Object.entries(SONGS)) { const own = s.mode.map((m) => (s.root + m) % 12); for (const n of used) expect(own, name).toContain(n) }
})
