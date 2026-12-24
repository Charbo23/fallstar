// 打成一个双击就能玩的网页文件：node scripts/single.mjs [构建目录，默认 dist] [输出，默认 out/坠星.html]。脚本和字体都写进去，不用服务器
import { readFileSync, writeFileSync } from 'node:fs'
const [dir = 'dist', out = 'out/坠星.html'] = process.argv.slice(2), read = (f) => readFileSync(`${dir}/${f.replace(/^\.\//, '')}`)
let html = read('index.html').toString(), code = ''
html = html.replace(/<link rel="preload"[^>]*>\n?/g, '').replace(/url\((\.\/fonts\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${read(f.split('?')[0]).toString('base64')})`)
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>\n?/, (_, f) => { code = read(f).toString().replaceAll('</script', '<\\/script'); return '' })
if (!code) throw new Error('没找到主程序')
// 单独打开时没有网站首页可回，那两个链接收起来。主程序放在最后，页面都就位了再跑
html = html.replace('</head>', () => '<style>#leave,#exit{display:none!important}.more{grid-template-columns:1fr 1fr!important}</style>\n</head>').replace('</body>', () => `<script type="module">${code}</script>\n</body>`)
writeFileSync(out, html); console.log(out, `${(html.length / 1024).toFixed(0)} KB`)
