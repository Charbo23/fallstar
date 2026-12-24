// 把一局自动玩的声音录成文件，量响度，好拿去试听：node scripts/listen.mjs <输出目录> [声音模块路径]
// 声音模块默认是 src/audio.ts，传旧版的路径可以对比。
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { launch } from './browser.mjs'

const out = resolve(process.argv[2] ?? 'out/sound'), root = fileURLToPath(new URL('..', import.meta.url)), module = resolve(process.argv[3] ?? `${root}src/audio.ts`)
mkdirSync(out, { recursive: true })
setTimeout(() => { console.error('超过 110 秒，停止'); process.exit(1) }, 110_000).unref()
const ENTRY = `
import { Sound } from ${JSON.stringify(module)}
import { Prelude } from ${JSON.stringify(`${root}src/prelude.ts`)}
import { Game } from ${JSON.stringify(`${root}src/game.ts`)}
import { playGame } from ${JSON.stringify(`${root}tests/players.ts`)}
const THEMES = ['nacre', 'kingfisher', 'vermilion', 'bronze']
/** 录下一局每一步的状态和事件。 */
window.record = (skill, seed, limit) => { const log = [], take = Game.prototype.take; let t = 0, n = 0, bag = []
  Game.prototype.take = function () { const e = take.call(this); t += .008; bag.push(...e); if (++n % 2 === 0) { const b = this.world.ball; log.push({ t, e: bag, s: { phase: this.phase, theme: THEMES[(this.night - 1) % 4], lit: this.lit.filter(Boolean).length, speed: Math.hypot(b.vx, b.vy), x: b.x, charge: this.charge } }); bag = [] } return e }
  try { playGame(skill, seed, limit) } finally { Game.prototype.take = take } return log }
/** 用离线的声音环境按时间放一遍，和真的玩是同一套代码。 */
window.perform = async (log, seconds, only) => {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * 44100), 44100); Object.defineProperty(ctx, 'state', { get: () => 'running' }); ctx.suspend2 = ctx.suspend; const real = OfflineAudioContext.prototype
  window.AudioContext = function () { return ctx }
  const s = new Sound(() => new AudioContext()); if (s.prepare) { s.prepare(); while (!s.ready) await new Promise((ok) => setTimeout(ok, 50)) } if (only && s.set) s.set(only === 'prelude' ? 'off' : only); s.unlock()
  if (only === 'prelude') { const p = new Prelude(); p.play(); real.suspend.call(ctx, seconds - 6).then(() => { p.hush(); p.ninth(); real.resume.call(ctx) }) }
  let i = 0; const go = () => { const f = log[i]; for (const e of f.e) s.react(e); if (s.tick) s.tick(f.s); else s.rolling(f.s.phase === 'live' ? f.s.speed : 0); i++; plan() }
  const plan = () => { if (i < log.length && log[i].t < seconds - .05) real.suspend.call(ctx, log[i].t).then(() => { go(); real.resume.call(ctx) }) }
  plan(); const b = await ctx.startRendering(), l = b.getChannelData(0), r = b.getChannelData(1), pcm = new Int16Array(l.length * 2); let top = 0
  for (let k = 0; k < l.length; k++) { top = Math.max(top, Math.abs(l[k]), Math.abs(r[k])); pcm[k * 2] = Math.max(-1, Math.min(1, l[k])) * 32767; pcm[k * 2 + 1] = Math.max(-1, Math.min(1, r[k])) * 32767 }
  let str = ''; const by = new Uint8Array(pcm.buffer); for (let k = 0; k < by.length; k += 32768) str += String.fromCharCode(...by.subarray(k, k + 32768)); return { top, pcm: btoa(str) } }
`
const r = await build({ configFile: false, logLevel: 'error', root, plugins: [{ name: 'entry', resolveId: (id) => id === 'virtual:listen' ? '\0listen.ts' : null, load: (id) => id === '\0listen.ts' ? ENTRY : null }], build: { write: false, minify: false, target: 'es2022', rollupOptions: { input: 'virtual:listen', output: { format: 'es' } }, modulePreload: false } })
const code = (Array.isArray(r) ? r[0] : r).output.find((o) => o.type === 'chunk').code
const b = await launch(), p = await (await b.newContext()).newPage(); p.on('pageerror', (e) => { console.log('报错', e.message); process.exit(1) })
await p.setContent('<title>x</title>'); await p.addScriptTag({ content: code, type: 'module' }); await p.waitForFunction(() => window.perform)

const wav = (pcm) => { const h = Buffer.alloc(44); h.write('RIFF'); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]) }
const loud = (file, cut = '') => { const t = execFileSync('sh', ['-c', `ffmpeg -hide_banner -nostats -i "${file}" -af "${cut}ebur128=peak=true" -f null - 2>&1`], { encoding: 'utf8' }).split('Summary:')[1] ?? ''; return { 响度: +(t.match(/I:\s+(-?[\d.]+)/)?.[1] ?? NaN), 起伏: +(t.match(/LRA:\s+(-?[\d.]+)/)?.[1] ?? NaN), 峰值: +(t.match(/Peak:\s+(-?[\d.]+)/)?.[1] ?? NaN) } }
async function save(name, log, seconds, only) {
  const { top, pcm } = await p.evaluate(([l, s, o]) => window.perform(l, s, o), [log, seconds, only]), file = `${out}/${name}.wav`; writeFileSync(file, wav(Buffer.from(pcm, 'base64')))
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-b:a', '192k', `${out}/${name}.mp3`])
  const a = loud(file), c = loud(file, 'highpass=f=400,highpass=f=400,') // 手机喇叭放不出 400 Hz 以下多少声音
  console.log(`${name}：响度 ${a.响度} LUFS，起伏 ${a.起伏}，峰值 ${a.峰值} dB${top > 1 ? '，削顶了' : ''}；手机喇叭能放出来的部分 ${c.响度} LUFS（少 ${(a.响度 - c.响度).toFixed(1)}）`)
}
/** 开头 0.4 秒最响有多少，太响会吓人一跳。 */
const opening = (file) => Math.max(...[...execFileSync('sh', ['-c', `ffmpeg -hide_banner -nostats -t 1 -i "${file}" -af ebur128 -f null - 2>&1`], { encoding: 'utf8' }).matchAll(/M:\s*(-?[\d.]+)/g)].map((x) => Number(x[1])))
const want = process.env.ONLY?.split(','), on = (k) => !want || want.includes(k)
const game = await p.evaluate(() => { for (let s = 1; s < 60; s++) { const l = window.record('高手', s * 7919 + 1, 100), n = l.findIndex((f) => f.e.some((e) => e.type === 'home')), d = l.findIndex((f) => f.e.some((e) => e.type === 'drain')); if (n > 0 && l[n].t > 30 && l[n].t < 50 && d > 0 && d < n) return l } })
if (on('局')) { await save('一局', game, 75); const m = opening(`${out}/一局.wav`); console.log(`开局第一秒最响 ${m} LUFS${m > -26 ? '，太突然' : ''}`) }
// 序曲放一遍，最后发球，补上第九个音；再录一段等发射时的音乐，两边响度要接得上
if (on('序')) { await save('序曲', [], 44, 'prelude'); await save('等发射', Array.from({ length: 30 * 60 }, (_, k) => ({ t: k / 60 + .02, e: [], s: { phase: 'ready', theme: 'nacre', lit: 0, speed: 0, x: 4.6, charge: 0 } })), 30) }
if (on('效')) await save('只有音效', game, 45, 'effects')
// 每首曲子单独听：星星一颗颗亮起来，不放碰撞声
if (on('曲')) for (const [i, theme] of ['nacre', 'kingfisher', 'vermilion', 'bronze'].entries()) await save(`第${i + 1}夜音乐`, Array.from({ length: 45 * 60 }, (_, k) => ({ t: k / 60 + .02, e: [], s: { phase: 'live', theme, lit: Math.min(8, Math.floor(k / 60 / 4.5)), speed: 0, x: 4.6, charge: 0 } })), 45)
// 新花样的声音，配着音乐依次放：第二颗升起、掉一颗还有一颗、流星飞过、打中流星、连撞八下弹力柱
if (on('花')) { const at = { 240: { type: 'twin' }, 420: { type: 'drop' }, 600: { type: 'meteor', x: 1 }, 780: { type: 'wish', index: 3, speed: 30 } }; for (let k = 0; k < 8; k++) at[960 + k * 24] = { type: 'bumper', index: 0, combo: k + 1, speed: 25 }
  await save('新花样', Array.from({ length: 22 * 60 }, (_, k) => ({ t: k / 60 + .02, e: at[k] ? [{ x: 4.6, ...at[k] }] : [], s: { phase: 'live', theme: 'kingfisher', lit: 3, speed: 15, x: 4.6, charge: 0 } })), 22) }
// 三道门、瞄门、连星的声音：依次亮三道门、加倍，挪灯，瞄中三道门，再连着点亮四颗星，最后挑两次祝福
if (on('门')) { const at = { 200: { type: 'gate', index: 0 }, 290: { type: 'shift', index: 1 }, 380: { type: 'gate', index: 1 }, 470: { type: 'gate', index: 2 }, 476: { type: 'double' }, 700: { type: 'aimed', index: 0 }, 820: { type: 'aimed', index: 1 }, 940: { type: 'aimed', index: 2 } }; for (let k = 0; k < 4; k++) at[1080 + k * 70] = { type: 'star', index: k + 2, combo: k + 1, speed: 25 }
  at[1420] = { type: 'gift', index: 0 }; at[1540] = { type: 'gift', index: 1 }
  await save('三道门和连星', Array.from({ length: 28 * 60 }, (_, k) => ({ t: k / 60 + .02, e: at[k] ? [{ x: 4.6, ...at[k] }] : [], s: { phase: 'live', theme: 'nacre', lit: 3, speed: 15, x: 4.6, charge: 0 } })), 28) }
// 每种声音单独有多响：取最响的 0.4 秒。常响的要轻，难得的要响
if (on('单')) for (const [name, e] of [['挡板', { type: 'flip', index: 0 }], ['球碰挡板', { type: 'flipper', speed: 20 }], ['轻打出去', { type: 'shot', speed: 18 }], ['重打出去', { type: 'shot', speed: 40 }], ['轻碰墙', { type: 'wall', speed: 8 }], ['重碰墙', { type: 'wall', speed: 35 }], ['弹力柱', { type: 'bumper', index: 0 }], ['弹弓', { type: 'sling', index: 0 }], ['发射', { type: 'launch', speed: 45 }], ['点亮星', { type: 'star', index: 3 }], ['落过门', { type: 'gate', index: 1 }], ['挪灯', { type: 'shift', index: 0 }], ['瞄中', { type: 'aimed', index: 1 }], ['加倍', { type: 'double' }], ['连星', { type: 'star', index: 3, combo: 4 }], ['点过的星', { type: 'star-again', index: 3 }], ['全亮', { type: 'open' }], ['归位', { type: 'home' }], ['回弹', { type: 'kickback', index: 0 }], ['保球', { type: 'save' }], ['升起第二颗球', { type: 'twin' }], ['掉一颗还有一颗', { type: 'drop' }], ['流星飞过', { type: 'meteor', x: 1 }], ['打中流星', { type: 'wish', index: 3 }], ['丢球', { type: 'drain' }], ['结束', { type: 'over' }]]) {
  const { pcm } = await p.evaluate((e) => window.perform(Array.from({ length: 840 }, (_, k) => ({ t: k / 60 + .02, e: k === 600 ? [{ x: 4.6, ...e }] : [], s: { phase: 'ready', theme: 'nacre', lit: 0, speed: 0, x: 4.6, charge: 0 } })), 14, 'effects'), e), file = `${out}/单.wav`; writeFileSync(file, wav(Buffer.from(pcm, 'base64')))
  const m = (cut) => Math.max(...[...execFileSync('sh', ['-c', `ffmpeg -hide_banner -nostats -i "${file}" -af "${cut}ebur128" -f null - 2>&1`], { encoding: 'utf8' }).matchAll(/M:\s*(-?[\d.]+)/g)].map((x) => Number(x[1])))
  console.log(`${name.padEnd(5, '　')} ${m('')}，手机喇叭 ${m('highpass=f=400,highpass=f=400,')}`) }
await b.close(); process.exit(0)
