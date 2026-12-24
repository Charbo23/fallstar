// 按界面和桌面用到的字裁剪字体，输出到 public/fonts/。改了文案要重跑：
//   node scripts/fonts.mjs <字体包目录>
// 字体包目录是装了这三个包的 node_modules/@expo-google-fonts：noto-serif-sc、noto-sans-sc、cinzel
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import subset from 'subset-font'

const from = process.argv[2]
if (!from) throw new Error('缺少字体包目录')
const root = new URL('../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '').replace(/(?<!:)\/\/.*$/gm, '')
const html = strip(read('index.html')), files = Object.fromEntries(readdirSync(new URL('src/', root)).map((f) => [f, strip(read(`src/${f}`))]))
const pick = (t) => [...new Set(t.match(/[\u3000-\u9fff\uff00-\uffef←→↑×·]/g))].join('')
const han = pick(html + Object.values(files).join(''))
// 标题字体只用在：大标题、面板标题、二十八宿、九星归位这类大字
const titles = pick(html.match(/<h[12].*?<\/h[12]>/g).join('') + files['art.ts'] + files['ui.ts'].match(/toast\('[^']*', true/g).join(''))
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')
mkdirSync(new URL('public/fonts/', root), { recursive: true })
for (const [name, file, text] of [
  ['title', 'noto-serif-sc/700Bold/NotoSerifSC_700Bold.ttf', titles + '0123456789×'],
  ['text', 'noto-sans-sc/500Medium/NotoSansSC_500Medium.ttf', han + ascii],
  ['num', 'cinzel/600SemiBold/Cinzel_600SemiBold.ttf', '0123456789,+/×'],
]) {
  if (!existsSync(`${from}/${file}`)) { console.log(name, '没有这个字体包，保持原样'); continue }
  const out = await subset(readFileSync(`${from}/${file}`), text, { targetFormat: 'woff2' })
  writeFileSync(new URL(`public/fonts/${name}.woff2`, root), out)
  console.log(name, `${[...text].length} 字，${(out.length / 1024).toFixed(1)} KB`)
}
