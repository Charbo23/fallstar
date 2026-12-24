import { expect, it } from 'vitest'
import type { GameEvent } from '../src/game'
import { Haptics } from '../src/haptics'

function rig() { const sent: (number | number[])[] = []; let t = 1000; const h = new Haptics((p) => { sent.push(p) }, () => t); return { h, sent, wait: (ms: number) => { t += ms } } }
const e = (type: GameEvent['type'], speed = 30) => ({ type, speed }) as GameEvent

it('打得越快震得越重；碰墙这种太密的不震', () => {
  const { h, sent, wait } = rig()
  h.react(e('shot', 16)); wait(300); h.react(e('shot', 45)); wait(300); h.react(e('wall', 45))
  expect(sent).toHaveLength(2); expect(sent[1] as number).toBeGreaterThan(sent[0] as number)
})

it('正在震重的时，轻的不打断；重的可以打断轻的；轻的连着来会隔开', () => {
  const { h, sent, wait } = rig()
  h.react(e('home')); wait(100); h.react(e('flip')); h.react(e('bumper')); expect(sent).toHaveLength(1)
  wait(2000); h.react(e('flip')); wait(5); h.react(e('bumper')); expect(sent).toHaveLength(3)
  wait(500); h.react(e('flip')); wait(20); h.react(e('flip')); expect(sent).toHaveLength(4); wait(40); h.react(e('flip')); expect(sent).toHaveLength(5)
})

it('蓄力从头到满震六下，一下比一下重；松开再蓄重新数', () => {
  const { h, sent, wait } = rig(), pull = () => { for (let i = 0; i <= 54; i++) { h.charge(i / 54); wait(16.7) } h.charge(0) }
  pull(); expect(sent).toHaveLength(6); expect(sent).toEqual([...sent].sort((a, b) => Number(a) - Number(b))); pull(); expect(sent).toHaveLength(12)
})

it('关掉就一下都不震；暂停时正在震的马上停', () => {
  const { h, sent } = rig()
  h.on = false; h.react(e('home')); h.charge(1); expect(sent).toHaveLength(0)
  h.on = true; h.react(e('home')); h.stop(); expect(sent.at(-1)).toBe(0); h.stop(); expect(sent).toHaveLength(2)
})
