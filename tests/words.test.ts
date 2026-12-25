// 给玩家看的字：同一个动作只有一个叫法；加载画面不写游戏名，慢了、坏了都有话说
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const page = read('index.html').replace(/<style>[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '')
const strip = (t: string) => t.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '').replace(/(?<!:)\/\/.*$/gm, '')
const shown = [strip(page), ...readdirSync(new URL('../src/', import.meta.url)).filter((f) => f.endsWith('.ts')).map((f) => strip(read(`src/${f}`)))].join('\n')

/** 动作 → 唯一的叫法，和混用过、不许再出现的说法。加新动作、新按钮，先在这里写一行。 */
const WORDS: [action: string, word: string, never: RegExp][] = [
  ['蓄力后放开手指或空格', '松手', /松开/],
  ['把球打出去，开始这颗球', '发射', /发球|再发一|打出去/],
  ['按左右键或左右半屏，让挡板动', '抬挡板', /按挡板|打挡板|挥挡板|拍挡板/],
  ['球碰到星，星亮起来', '点亮', /打亮|挨个打/],
  ['球进桌子中央的圆', '打进', /投进|送进/],
  ['掉球，余球少一颗', '扣一颗', /少一颗|减一颗/],
  ['球没扣掉，还能打', '救', /保球|补球|送一颗/],
  ['亮着的门灯整排移一格', '挪', /移开|移一格|换一格/],
  ['关掉面板，回到正在打的这一局', '继续', /返回游戏|回到游戏|知道了/],
  ['打开上次没打完的那一局', '接着打', /继续上局|继续上次|读档/],
  ['放弃手上这一局，从头开始', '重新开始', /重开|从头开始/],
  ['一局结束后，再开一局', '再来一局', /再玩一次|再来一次/],
  ['离开游戏，回网站首页', '返回首页', /回到首页|退出游戏/],
  ['加载失败后再试', '重新加载', /刷新页面|重试/],
]
describe('叫法', () => {
  for (const [action, word, never] of WORDS) it(`${action}，只叫「${word}」`, () => { expect(shown).toContain(word); expect(shown.match(never)?.[0]).toBeUndefined() })
  it('按钮上的字不重样：一个叫法只对应一个动作', () => {
    const labels = [...page.matchAll(/<(button|a)\b[^>]*id="([^"]+)"[^>]*>([^<]+)</g)].map((m) => m[3]!.trim()), known = new Set([...WORDS.map((w) => w[1]), '玩法'])
    expect(labels.length).toBeGreaterThan(6); for (const l of labels) expect(known, l).toContain(l)
  })
})

describe('加载画面', () => {
  const load = page.slice(page.indexOf('<div id="load">'), page.indexOf('<div id="fall">'))
  it('不写游戏名，有一行说正在做什么的字', () => { expect(load).not.toContain('坠星'); expect(/<p id="note"[^>]*>([^<]+)</.exec(load)![1]).toMatch(/星/) })
  it('慢了、断网、画不了 3D 都有话说，能重新加载', () => { for (const t of ['网速有点慢，再等一下', '没有加载完，检查网络再试', '这个浏览器画不了 3D，换系统浏览器试试', '重新加载']) expect(shown).toContain(t) })
})
