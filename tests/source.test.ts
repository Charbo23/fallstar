// 一行写很多句，中间插了行尾注释，后面的代码会被一起注释掉，类型检查和界面都看不出来
import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

/** 行尾注释里像代码的：给什么东西赋值，或者以分号、大括号收尾。 */
const eaten = (line: string) => { const c = /(?<![:'"`\\])\/\/(.*)$/.exec(line)?.[1] ?? ''; return /[\w\])]!?\.\w+ *[-+*/]?= *[^=\s]|\b(const|let) \w+ *=|\w\([^()]*\);|[;{}]\s*$/.test(c) }

it('没有代码被行尾注释吞掉', () => {
  expect(eaten("a = 1 // 说明 fig.uLast!.value = last")).toBe(true); expect(eaten('a = 1 // 普通的说明，k=1')).toBe(false)
  const root = new URL('..', import.meta.url), found = ['src', 'scripts', 'tests'].flatMap((dir) => readdirSync(new URL(dir, root)).filter((f) => /\.(ts|mjs)$/.test(f) && f !== 'source.test.ts').flatMap((f) => readFileSync(new URL(`${dir}/${f}`, root), 'utf8').split('\n').flatMap((l, i) => (eaten(l) ? [`${dir}/${f}:${i + 1}`] : []))))
  expect(found).toEqual([])
})
