import { expect, it } from 'vitest'
import { Pacer } from '../src/pacer'

const run = (p: Pacer, seconds: number, ms: (level: number, i: number) => number, cpu = 2) => {
  for (let t = 0, i = 0; t < seconds * 1000; i++) { const d = ms(p.level, i); p.frame(d, cpu); t += d }
}

it('跑满 60 帧或 120 帧时不降画质，偶尔卡一下也不降', () => {
  for (const base of [16.7, 8.3]) { const p = new Pacer(0, 4); run(p, 60, (_, i) => (i % 20 === 0 ? 90 : base)); expect(p.level).toBe(0) }
})
it('显卡吃力时逐档降到能跑满为止', () => {
  const p = new Pacer(0, 4); run(p, 12, (l) => Math.max(16.7, 30 - l * 7)); expect(p.level).toBe(2)
})
it('系统锁 30 帧时降了也没用，恢复原来的清晰度，不再降', () => {
  const p = new Pacer(0, 4); run(p, 60, () => 33.3); expect(p.level).toBe(0)
})
it('瓶颈在脚本时不降清晰度', () => {
  const p = new Pacer(0, 4); run(p, 20, () => 30, 25); expect(p.level).toBe(0)
})
it('短时间发热降档后，稳定下来会试着升回一档；升回去仍吃力就不再试', () => {
  const p = new Pacer(0, 4); let hot = true
  run(p, 4, () => (hot ? (p.level ? 16.7 : 25) : 16.7)); expect(p.level).toBe(1)
  hot = false; run(p, 40, () => 16.7); expect(p.level).toBe(0)
  const q = new Pacer(0, 4); let changes = 0, last = 0
  for (let i = 0; i < 12000; i++) { q.frame(q.level ? 16.7 : 25, 2); if (q.level !== last) { changes++; last = q.level } }
  expect(q.level).toBe(1); expect(changes).toBe(3)
})
