import { describe, expect, it } from 'vitest'
import { report, type Skill, type Tricks } from './players'

// 难度约定：别太难，输赢靠操作，不靠运气
describe('自动玩家', () => {
  const r = Object.fromEntries((['乱按', '新手', '普通', '高手'] as Skill[]).map((s) => [s, report(s, 16)])) as Record<Skill, ReturnType<typeof report>>
  console.log(Object.values(r).map((x) => JSON.stringify(x)).join('\n'))
  it('新手多半能过第一夜，一局不会太短也不会没完没了', () => {
    expect(r.新手.过第一夜).toBeGreaterThanOrEqual(75)
    for (const s of ['新手', '普通', '高手'] as const) { expect(r[s].局长秒).toBeGreaterThan(150); expect(r[s].局长秒).toBeLessThan(s === '高手' ? 900 : 600) } // 高手能把每夜 10 秒的护球用满，一局 700 秒左右
  })
  it('打得越准走得越远，认真打至少是乱按的四倍', () => {
    expect(r.普通.点星).toBeGreaterThan(r.乱按.点星 * 4)
    // 比平均：夜数是整数，16 局的中位数太粗，差一夜半夜看不出来
    expect(r.高手.平均夜).toBeGreaterThan(r.普通.平均夜 * 1.15); expect(r.普通.平均夜).toBeGreaterThan(r.新手.平均夜 * 1.15)
  })
  it('碰都碰不到就掉的球，平均两分钟不到一颗；球不会长时间卡住', () => {
    for (const x of Object.values(r)) { expect(x.每分钟碰不到就掉).toBeLessThan(0.5); expect(x.最长静止).toBeLessThan(2.7) }
  })
})

// 顶部三道门要值得学：会挪灯、会瞄门的，分数明显高出一截
it('会挪灯和瞄门的，除掉夜数倍率后每分钟得分至少多一成', () => {
  const none: Tricks = { shift: false, aim: false, chain: false }, score = (t: Tricks) => report('普通', 14, t).每分钟净分
  const off = score(none), on = score({ ...none, shift: true, aim: true }); console.log('不会', off, '会', on)
  expect(on).toBeGreaterThan(off * 1.1)
})
