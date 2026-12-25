// 端到端：真的按键、触摸、切后台、转屏。ENGINE=webkit 换 Safari 内核，SITE=https://… 改测线上。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { launch, launchWebkit } from './browser.mjs'
import { serve } from './serve.mjs'

setTimeout(() => { console.error('超过 90 秒，停止'); process.exit(1) }, 90_000).unref()
const safari = process.env.ENGINE === 'webkit', { port } = await serve(), browser = await (safari ? launchWebkit() : launch())
const results = []
const open = async (opt, before) => {
  const page = await (await browser.newContext(opt)).newPage(), errors = []; if (before) await page.addInitScript(before)
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' || /GL_|INVALID|shader/i.test(m.text())) errors.push(m.text()) })
  await page.goto(`${process.env.SITE ?? `http://127.0.0.1:${port}`}/${process.env.THEME ? `?theme=${process.env.THEME}` : ''}`)
  await page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 20000 })
  const g = (f) => page.evaluate(`(() => { const g = window.fallstar.game; return ${f} })()`)
  const until = (f, ms = 8000) => page.waitForFunction(`(() => { const g = window.fallstar.game; return ${f} })()`, null, { timeout: ms }).catch(async () => { throw new Error(`等不到 ${f}，当时 ${await page.evaluate(() => JSON.stringify({ phase: window.fallstar.game.phase, charge: window.fallstar.game.charge, panels: [...document.querySelectorAll('.panel.on')].map((e) => e.id), fps: window.fallstar.stats.fps }))}`) })
  return { page, errors, g, until }
}
const test = async (name, fn) => { try { await fn(); results.push(`通过 ${name}`) } catch (e) { results.push(`失败 ${name}：${e.message.split('\n')[0]}`); process.exitCode = 1 } }

const desktop = async () => {
  const { page, errors, g, until } = await open({ viewport: { width: 1280, height: 720 } })
  const tip = (id) => page.locator(`#${id}`).evaluate((e) => e.classList.contains('on'))
  await test('电脑：开局写明目标，提示用键盘按键', async () => {
    assert.match(await page.locator('#goal').innerText(), /点亮八颗星\s*0\/8/)
    assert.equal(await tip('tipLaunch'), true); assert.match(await page.locator('#tipLaunch').innerText(), /空格/)
  })
  await test('电脑：空格蓄力发射，球进场', async () => {
    await page.keyboard.down('Space'); await until('g.charge > 0.2')
    await page.keyboard.up('Space'); await until('g.phase === "live"'); await until('g.world.ball.x < 9')
  })
  await test('电脑：左右键各管一块挡板，松开落下', async () => {
    for (const [key, i] of [['ArrowLeft', 0], ['ArrowRight', 1], ['KeyZ', 0], ['Slash', 1]]) {
      await page.keyboard.down(key); await until(`g.world.flippers[${i}].angle === g.world.flippers[${i}].up`)
      assert.equal(await g(`g.world.flippers[${1 - i}].held`), false)
      await page.keyboard.up(key); await until(`g.world.flippers[${i}].angle === g.world.flippers[${i}].rest`)
    }
  })
  await test('电脑：挡板各用过 3 次后提示消失，刷新后不再出现', async () => {
    const live = async () => { if (await g('g.phase') === 'ready') { await until('g.armed'); await page.keyboard.press('Space', { delay: 40 }); await until('g.phase === "live"') } }
    for (let i = 0; i < 3; i++) for (const k of ['ArrowLeft', 'ArrowRight']) { await live(); await page.keyboard.press(k, { delay: 40 }) }
    await page.waitForTimeout(100); assert.deepEqual([await tip('tipLeft'), await tip('tipRight')], [false, false])
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fallstar:learned'))); assert.equal(saved.left, 3); assert.equal(saved.right, 3)
  })
  await test('电脑：撞亮一颗星，目标计数加一', async () => {
    const live = await g('g.phase'); if (live === 'ready') { await until('g.armed'); await page.keyboard.press('Space', { delay: 40 }); await until('g.phase === "live"') }
    await g('(g.lit.fill(false), Object.assign(g.world.ball, { x: 1.4, y: 11.2, vx: -20, vy: 0 }), 0)'); await until('g.lit[1]')
    await page.waitForFunction(() => { const n = window.fallstar.game.lit.filter(Boolean).length; return n > 0 && document.getElementById('goalCount').textContent === `${n}/8` }, null, { timeout: 3000 }); assert.equal(await tip('tipStarL'), false)
    await g('(g.lit.fill(true), 0)'); await page.waitForTimeout(60); assert.match(await page.locator('#goalText').innerText(), /把球打进中央/); await g('(g.lit.fill(false), 0)')
  })
  await test('电脑：Esc 暂停时球不动，回车继续', async () => {
    await page.keyboard.press('Escape'); await page.waitForTimeout(150)
    const a = await g('g.world.ball.x + g.world.ball.y'); await page.waitForTimeout(250); assert.equal(await g('g.world.ball.x + g.world.ball.y'), a)
    assert.equal(await page.locator('#paused').evaluate((e) => e.classList.contains('on')), true)
    await page.keyboard.press('Enter'); await page.waitForTimeout(200)
    assert.equal(await page.locator('#paused').evaluate((e) => e.classList.contains('on')), false)
  })
  await test('电脑：点问号看玩法，球停住；从暂停里也能进；Esc 关掉', async () => {
    const on = (id) => page.locator(`#${id}`).evaluate((e) => e.classList.contains('on')), at = () => g('g.world.ball.x + g.world.ball.y')
    await g('(g.phase === "ready" && (g.seated = 9, g.press("plunge"), g.release("plunge")), Object.assign(g.world.ball, { x: 4.6, y: 12, vx: 0, vy: 0 }), 0)') // 球要在场上动着，才看得出停没停
    await page.locator('#ask').click(); await page.waitForTimeout(100)
    assert.deepEqual([await on('help'), await on('paused')], [true, false])
    const a = await at(); await page.waitForTimeout(250); assert.equal(await at(), a)
    assert.equal(await page.locator('#map .star').count(), 6); assert.match(await page.locator('#help').innerText(), /中央[\s\S]*回弹口[\s\S]*扣一颗/)
    await page.keyboard.press('Escape'); await page.waitForTimeout(100); assert.deepEqual([await on('help'), await on('paused')], [false, false])
    await page.keyboard.press('Escape'); await page.locator('#how').click(); assert.deepEqual([await on('help'), await on('paused')], [true, false])
    for (const leave of [() => page.keyboard.press('Escape'), () => page.locator('#away').click()]) { await leave(); assert.deepEqual([await on('help'), await on('paused')], [false, true], '从暂停里打开的，退回暂停'); await page.locator('#how').click() }
    await page.keyboard.press('Enter'); await page.waitForTimeout(150); assert.equal(await on('help'), false); assert.notEqual(await at(), a)
    await page.locator('#ask').click(); await page.locator('#away').click(); assert.deepEqual([await on('help'), await on('paused')], [false, false])
  })
  await test('电脑：说明第二页讲怎么多得分，每样都有图；再打开回到第一页', async () => {
    await page.locator('#ask').click(); await page.locator('[data-to="2"]').click()
    assert.equal(await page.locator('#map').isVisible(), false); assert.equal(await page.locator('#more figure svg').count(), await page.locator('#more figcaption').count())
    assert.match(await page.locator('#more').innerText(), /三道门[\s\S]*挪灯[\s\S]*瞄门[\s\S]*连星[\s\S]*祝福/)
    for (const [width, height] of [[320, 568], [393, 759], [667, 320], [844, 390], [820, 1180], [1280, 720]]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(100)
      for (const to of [1, 2]) { await page.locator(`[data-to="${to}"]`).click(); const r = await page.locator('#help').evaluate((e) => [...e.querySelectorAll('h2,figure,li,.tabs button,#gotit,#away,#map p')].filter((x) => x.getClientRects().length).map((x) => { const b = x.getBoundingClientRect(); return [b.top, b.bottom, b.left, b.right, x.textContent] })); assert.deepEqual(r.filter(([t, b, l, x]) => t < 0 || b > height || l < 0 || x > width).map((x) => x[4]), [], `${width}×${height} 第 ${to} 页出屏`); assert.deepEqual(await page.locator('#help').evaluate((e) => { const a = e.querySelector('#away').getBoundingClientRect(); return [...e.querySelectorAll('figure,.tabs button,#gotit,#map p')].filter((x) => x.getClientRects().length).filter((x) => { const b = x.getBoundingClientRect(); return b.right > a.left && b.left < a.right && b.top < a.bottom && b.bottom > a.top }).map((x) => x.textContent) }), [], `${width}×${height} 第 ${to} 页被叉压住`) }
    }
    await page.setViewportSize({ width: 1280, height: 720 }); await page.locator('#gotit').click(); await page.locator('#ask').click(); assert.equal(await page.locator('#map').isVisible(), true); await page.locator('#gotit').click()
  })
  await test('电脑：三道门全亮，出现加倍和倒计时；第一次发射只教蓄力，之后标出该松手的那一格', async () => {
    await page.evaluate(() => { const { game: g } = window.fallstar; if (g.phase === 'ready') { g.seated = 9; g.press('plunge'); g.release('plunge') } g.world.advance(.01); g.phase = 'live'; g.aim = -1; g.gates = [true, true, false]; Object.assign(g.world.ball, { x: 5.9, y: 17.7, vx: 0, vy: -4 }); 
      // 从这句话出现到换掉，在页面里量；中间一直有别的话来
      const t = document.getElementById('toast'); window.told = new Promise((ok) => { let from = 0; const id = setInterval(() => { const on = t.className === 'on' && t.textContent.startsWith('三道门全亮，得分加倍 20 秒'); if (on) { from ||= performance.now(); Object.assign(g.world.ball, { x: 4.6, y: 6.8, vx: 0, vy: 0 }); window.fallstar.ui.toast('别的话') } else if (from) { clearInterval(id); ok(performance.now() - from) } }, 30) }) })
    await until('g.doubleLeft > 0'); await page.waitForTimeout(400); assert.equal(await page.locator('#double').evaluate((e) => getComputedStyle(e).opacity), '1')
    // 第一次说满 3 秒，中间来的别的话要等着；第二次不再说，看得分旁边那一条
    const told = await page.evaluate(() => window.told); assert.ok(told >= 2600, `只说了 ${Math.round(told)} 毫秒`)
    await page.evaluate(() => { const { ui, game: g } = window.fallstar; ui.toast('空'); ui.held = 0; ui.toast('空'); ui.react({ type: 'double' }, g) }); assert.equal(await page.locator('#toast').innerText(), '空')
    const says = (re) => page.waitForFunction((t) => new RegExp(t).test(document.getElementById('tipLaunch').innerText), re.source, { timeout: 5000 }) // 忙时一帧要很久，等字真的换了
    await page.evaluate(() => { const { game: g, ui } = window.fallstar; g.restart(); g.aim = 2; ui.learned.launch = 0 }); await says(/按住蓄力/); assert.equal(await page.locator('#mark').isVisible(), false)
    await page.evaluate(() => { window.fallstar.ui.learned.launch = 1 }); await says(/亮格/)
    const [bar, mark] = await Promise.all(['#bar', '#mark'].map((s) => page.locator(s).boundingBox())); assert.ok(Math.abs((mark.x - bar.x) / bar.width - .6) < .02)
  })
  let first = ''
  await test('电脑：点齐八星后归位，进入第 2 夜并换主题', async () => {
    first = await page.evaluate(() => window.fallstar.view.shownTheme)
    if (await g('g.phase') === 'ready') { await until('g.armed'); await page.keyboard.press('Space', { delay: 40 }); await until('g.phase === "live"') }
    await g('(g.lit.fill(true), Object.assign(g.world.ball, { x: 4.6, y: 9.4, vx: 0, vy: -8 }), 0)')
    await until('g.phase === "home"')
    // 归位的变化动画放完，摆出两个祝福；按右键挑右边那个，停一下就过夜
    const want = await g('g.offer[1]'); await page.waitForSelector('#gifts.open', { timeout: 12000 }); assert.equal(await page.locator('#gifts b').count(), 2); assert.equal(await page.locator('#goal').evaluate((e) => getComputedStyle(e).opacity < .1), true)
    await page.keyboard.press('ArrowRight', { delay: 40 }); await until('g.gifts.length === 1'); assert.equal(await g('g.gifts[0]'), want); await until('g.night === 2'); await page.waitForTimeout(100)
    assert.equal((await page.locator('#night').innerText()).replace(/\s/g, ''), '第2夜')
    // 桌子和界面都换成第二夜的主题
    const names = await page.evaluate(() => [window.fallstar.view.shownTheme, document.documentElement.dataset.theme])
    assert.equal(names[0], names[1]); assert.notEqual(names[0], first)
  })
  await test('电脑：结束后记下最高分，回车重开', async () => {
    await g('(g.phase = "live", g.lit.fill(false), g.balls = 1, g.saveLeft = 0, Object.assign(g.world.ball, { x: 4.6, y: 1, vx: 0, vy: -9 }), 0)')
    await until('g.phase === "over"'); await page.waitForTimeout(1300)
    const best = Number(await page.evaluate(() => localStorage.getItem('fallstar:best'))); assert.ok(best > 0)
    assert.match(await page.locator('#over').innerText(), /打到第 2 夜\s+新纪录/)
    await page.keyboard.press('Enter'); await until('g.phase === "ready" && g.score === 0 && g.balls === 3')
    await page.waitForTimeout(80); assert.equal(await page.evaluate(() => window.fallstar.view.shownTheme), first)
  })
  await test('电脑：没破纪录时写还差多少；暂停和结束都能返回首页', async () => {
    const best = Number(await page.evaluate(() => localStorage.getItem('fallstar:best')))
    await g('(g.phase = "live", g.score = 100, g.balls = 1, g.saveLeft = 0, Object.assign(g.world.ball, { x: 4.6, y: 1, vx: 0, vy: -9 }), 0)'); await page.waitForSelector('#over.on')
    assert.equal(await page.locator('#best').innerText(), `离最高分还差 ${(best - 100).toLocaleString('zh-CN')}`); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await until('g.phase === "ready"')
    for (const id of ['leave', 'exit']) assert.equal(await page.locator(`#${id}`).evaluate((a) => new URL('../', document.baseURI).href === a.href), true)
  })
  await test('电脑：祝福卡片能用鼠标点，边框亮了才收；卡片上不写按哪个键；瞄中两次后力度条不再配字', async () => {
    await page.evaluate(() => { const { game: g, ui } = window.fallstar; g.gifts = []; g.offer = ['star', 'lamp']; g.dealt = 0; ui.learned.aimed = 0 }); const card = page.locator('#giftR')
    // 卡片一出来就点，这时不该收。在页面里当场点，免得忙时点晚了
    assert.equal(await page.evaluate(() => new Promise((ok) => { const box = document.getElementById('gifts'), id = setInterval(() => { if (box.className !== 'on') return; clearInterval(id); const c = document.getElementById('giftR'), b = c.getBoundingClientRect(), at = { bubbles: true, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 1, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }; c.dispatchEvent(new PointerEvent('pointerdown', at)); c.dispatchEvent(new PointerEvent('pointerup', at)); ok(window.fallstar.game.gifts.length) }, 10) })), 0, '边框还没亮就收了')
    await page.waitForSelector('#gifts.open', { timeout: 12000 }); const r = await card.boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2; assert.deepEqual([await card.evaluate((e) => getComputedStyle(e).cursor), (await page.locator('#gifts').innerText()).match(/按|←|→/)], ['pointer', null])
    await page.mouse.click(x, y); await until('g.gifts[0] === "lamp" && g.gifts.length === 1'); await until('g.armed'); await page.waitForFunction(() => document.getElementById('gifts').className === '')
    const words = () => page.locator('#tipLaunch').innerText(); assert.match(await words(), /亮格/); await page.evaluate(() => { const { game: g, ui } = window.fallstar; for (let i = 0; i < 2; i++) ui.react({ type: 'aimed', x: 4.6, y: 16, points: 1 }, g) }); assert.equal((await words()).trim(), ''); assert.equal(await page.locator('#mark').isVisible(), true)
    await page.evaluate(() => document.querySelectorAll('.float').forEach((e) => e.remove()))
  })
  await test('电脑：只剩一颗星时标出它的位置，撞弹力柱连到第三下才显示连击', async () => {
    await until('g.armed'); await page.keyboard.down('Space'); await until('g.charge > 0.3'); await page.keyboard.up('Space'); await until('g.phase === "live"')
    await page.evaluate(() => { const { game: g, ui, view: v } = window.fallstar; window.keep = setInterval(() => Object.assign(g.world.ball, { x: 4.6, y: 9.8, vx: 0, vy: 0 }), 5); g.lit = g.lit.map((_, i) => i !== 4); for (const n of [2, 3, 4]) ui.react({ type: 'bumper', combo: n, points: 50 + n * 50, x: 4.6, y: 13 }, g); window.floats = [...document.querySelectorAll('.float')].map((e) => e.textContent) })
    assert.deepEqual(await page.evaluate(() => window.floats), ['连击4 +250']); await page.waitForFunction(() => document.getElementById('tipLast').classList.contains('on'), null, { timeout: 5000 })
    assert.equal(await page.evaluate(() => window.fallstar.view.figure.material.uniforms.uLast.value), 4, '最后一颗星的箭头要变亮')
    await page.evaluate(() => { clearInterval(window.keep); window.fallstar.game.lit.fill(false) }); await page.waitForFunction(() => !document.getElementById('tipLast').classList.contains('on'))
  })
  await test('电脑：双球夜先报夜名再说新花样，第二颗升起；掉一颗不扣球', async () => {
    await page.evaluate(() => { const { game: g, ui } = window.fallstar; window.hold = setInterval(() => g.world.balls.forEach((b, i) => Object.assign(b, { x: 3 + i * 3, y: 6.8, vx: 0, vy: 0 })), 5); g.night = 2; g.balls = 3; g.twinIn = .1; ui.learned['news-twin'] = 0; ui.reset(g); ui.dusk(g, '点翠鎏金') })
    assert.match(await page.locator('#toast').innerText(), /点翠鎏金 得分×2/); await until('g.world.balls.length === 2')
    await page.waitForFunction(() => /两颗都掉了，才扣一颗球/.test(document.getElementById('toast').textContent), null, { timeout: 8000 })
    await page.evaluate(() => { clearInterval(window.hold); const g = window.fallstar.game; Object.assign(g.world.balls[0], { x: 4.6, y: 9.8, vx: 0, vy: 5 }); Object.assign(g.world.balls[1], { x: 4.6, y: .9, vx: 0, vy: -20 }) })
    await until('g.world.balls.length === 1'); assert.deepEqual([await g('g.balls'), await g('g.phase')], [3, 'live'])
  })
  await test('电脑：流星飞过，打中点亮一颗星；会动的星带着画面一起动', async () => {
    await page.evaluate(() => { const g = window.fallstar.game; window.hold = setInterval(() => { if (g.phase === 'ready') { g.seated = 9; g.press('plunge'); g.release('plunge') } Object.assign(g.world.ball, { x: 4.6, y: 6.8, vx: 0, vy: 0 }) }, 5); g.night = 5; g.lit.fill(false); g.meteorIn = 0 })
    await until('g.meteor && g.meteor.x > 2.5 && g.meteor.x < 7'); await page.waitForFunction(() => window.fallstar.view.meteor.visible)
    await page.evaluate(() => { clearInterval(window.hold); const g = window.fallstar.game; Object.assign(g.world.ball, { x: g.meteor.x, y: g.meteor.y, vx: 0, vy: 0 }) }); await until('g.count === 1 && !g.meteor')
    const off = () => page.evaluate(() => { const { game: g, view: v } = window.fallstar; return [v.buttons[0].position.x + 5 - 3.35, Math.abs(v.buttons[0].position.x + 5 - g.world.sensors[0].x)] })
    await page.waitForFunction(() => Math.abs(window.fallstar.view.buttons[0].position.x + 5 - 3.35) > .5, null, { timeout: 9000 }); assert.ok((await off())[1] < .1)
  })
  await test('电脑：没有报错', () => assert.deepEqual(errors, []))
}
const phone = async () => {
  const { page, errors, g, until } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  // Safari 内核没有多点触摸接口，两种内核都用指针事件，走的是同一套监听
  const touch = (type, id, x, y) => page.evaluate(([type, id, x, y]) => document.getElementById('c').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 })), [type, id, x, y])
  await test('手机：第一次玩先标出左右两大片，按过一边消失一边，真的抬挡板、不发球', async () => {
    const zone = (id) => page.locator(`#${id}`).evaluate((e) => { const r = e.getBoundingClientRect(); return [!e.classList.contains('done'), r.width / innerWidth, r.height / innerHeight] }), on = () => page.locator('#zones').evaluate((e) => e.classList.contains('on')), tip = () => page.locator('#tipLaunch').evaluate((e) => e.classList.contains('on'))
    assert.deepEqual([await on(), await tip()], [true, false])
    for (const id of ['zoneL', 'zoneR']) { const [show, w, h] = await zone(id); assert.ok(show && w > .4 && h > .9, `${id} 要盖住半屏：${w} ${h}`) }
    // 按在屏幕偏上的地方也算数
    await touch('pointerdown', 1, 40, 200); await until('g.world.flippers[0].held'); await touch('pointerup', 1, 40, 200); await until('!g.world.flippers[0].held')
    assert.deepEqual([await on(), (await zone('zoneL'))[0], (await zone('zoneR'))[0], await g('g.phase'), await g('g.charge')], [true, false, true, 'ready', 0])
    await page.touchscreen.tap(350, 420); await page.waitForFunction(() => !document.getElementById('zones').classList.contains('on')); await page.waitForTimeout(100); assert.deepEqual([await tip(), await g('g.phase')], [true, 'ready'])
    const again = await page.context().newPage(); await again.goto(page.url()); await again.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 20000 }); await again.waitForTimeout(200)
    assert.equal(await again.locator('#zones').evaluate((e) => e.classList.contains('on')), false, '第二次打开不该再出现'); await again.close(); await page.bringToFront()
    await page.waitForTimeout(100); if (await page.locator('#paused').evaluate((e) => e.classList.contains('on'))) await page.locator('#resume').click()
  })
  await test('手机：按住蓄力时挡板不动，松开发射；真实点按也能发射', async () => {
    assert.match(await page.locator('#tipLaunch').innerText(), /按住屏幕/)
    await touch('pointerdown', 1, 60, 700); await until('g.charge > 0.15')
    assert.equal(await g('g.world.flippers.some((f) => f.held || f.angle !== f.rest)'), false, '蓄力时挡板不能动')
    await touch('pointerup', 1, 60, 700); await until('g.phase === "live"')
    await g('(Object.assign(g.world.ball, { x: 9.6, y: 1.265, vx: 0, vy: 0 }), 0)'); await until('g.phase === "ready"')
    await page.touchscreen.tap(300, 700); await page.waitForTimeout(100); assert.equal(await g('g.phase'), 'ready', '刚换球时的点按不该发球')
    // 球刚就位就按住，挡板不抬，到点自己开始蓄力，不用松开重按
    await touch('pointerdown', 1, 60, 700); await until('g.charge > 0.3'); assert.equal(await g('g.world.flippers.some((f) => f.held)'), false); await touch('pointerup', 1, 60, 700); await until('g.phase === "live"')
  })
  await test('手机：两只手同时按，两块挡板都抬起，分别松开', async () => {
    await touch('pointerdown', 1, 60, 700); await touch('pointerdown', 2, 330, 700); await until('g.world.flippers.every((f) => f.held)')
    await touch('pointerup', 1, 60, 700); await until('!g.world.flippers[0].held && g.world.flippers[1].held'); await touch('pointerup', 2, 330, 700); await until('!g.world.flippers[1].held')
  })
  await test('手机：同侧两指，松开一指挡板不落', async () => {
    await touch('pointerdown', 1, 60, 700); await touch('pointerdown', 2, 90, 600); await touch('pointerup', 1, 60, 700)
    await page.waitForFunction(() => window.fallstar.input.queue.length === 0) // 等这几个操作真的被处理完
    assert.equal(await g('g.world.flippers[0].held'), true); await touch('pointerup', 2, 90, 600); await until('!g.world.flippers[0].held')
  })
  await test('手机：按住往上滑只是抬挡板，球不受影响', async () => {
    if (await g('g.phase') === 'ready') { await until('g.armed'); await touch('pointerdown', 1, 300, 700); await until('g.charge > 0.3'); await touch('pointerup', 1, 300, 700); await until('g.phase === "live"') } // 按住再松：刚掉球就快速一点，会被当成连拍不发球
    await g('(Object.assign(g.world.ball, { x: 4.6, y: 9.7, vx: 0, vy: 0 }), 0)')
    await touch('pointerdown', 1, 60, 700); await touch('pointermove', 1, 100, 610); await page.waitForFunction(() => window.fallstar.input.queue.length === 0)
    assert.ok(Math.abs(await g('g.world.ball.vx')) < 1); assert.equal(await g('g.world.flippers[0].held'), true); await touch('pointerup', 1, 100, 610)
  })
  await test('手机：声音开了、音色算好了；音乐和音效各有开关，关了还记得', async () => {
    await page.waitForFunction(() => window.fallstar.sound.ready); assert.equal(await page.evaluate(() => window.fallstar.sound.ctx?.state), 'running')
    await page.locator('#pause').tap(); const seen = []; for (const id of ['music', 'effects', 'music', 'effects']) { await page.locator(`label:has(#${id})`).tap(); seen.push(await page.evaluate(() => localStorage.getItem('fallstar:sound'))) }
    assert.deepEqual(seen, ['effects', 'off', 'music', 'all']); await page.locator('#resume').tap()
  })
  await test('手机：过夜时点左半屏挑左边的祝福；没挑就一直等', async () => {
    if (await g('g.phase') === 'ready') { await until('g.armed'); await touch('pointerdown', 1, 300, 700); await until('g.charge > 0.3'); await touch('pointerup', 1, 300, 700); await until('g.phase === "live"') } // 按住再松：刚掉球就快速一点，会被当成连拍不发球
    await g('(g.releaseAll(), g.lit.fill(true), Object.assign(g.world.ball, { x: 4.6, y: 9.3, vx: 0, vy: -8 }), 0)'); await until('g.phase === "home"'); await page.waitForFunction(() => window.fallstar.game.pickable, null, { timeout: 15000 }); await page.waitForTimeout(600)
    assert.deepEqual([await g('g.phase'), await g('g.night')], ['home', 1]); const want = await g('g.offer[0]'); await page.touchscreen.tap(80, 420); await until('g.night === 2'); assert.deepEqual(await g('g.gifts'), [want])
  })
  await test('手机：转成横屏后画布铺满', async () => {
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForFunction(() => { const c = document.getElementById('c'); return Math.abs(c.width / c.height - 844 / 390) < .02 }, null, { timeout: 5000 }).catch(() => {})
    const s = await page.evaluate(() => { const c = document.getElementById('c'); return [c.clientWidth, c.clientHeight, c.width / c.height] })
    assert.deepEqual(s.slice(0, 2), [844, 390]); assert.ok(Math.abs(s[2] - 844 / 390) < .02, `画布比例 ${s[2]}`) // 忙时会自动降清晰度，取整后比例差一点点
  })
  await test('手机：切到后台自动暂停', async () => {
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
    assert.equal(await page.locator('#paused').evaluate((e) => e.classList.contains('on')), true)
  })
  await test('手机：按钮够大，页面不能滚动', async () => {
    await page.locator('#how').click()
    for (const id of ['pause', 'ask', 'gotit', 'away', 'how', 'resume', 'again', 'shut', 'leave']) { const b = await page.locator(`#${id}`).boundingBox(); assert.ok(b.width >= 44 && b.height >= 44, `${id} ${b.width}×${b.height}`) }
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true)
  })
  await test('手机：没有报错', () => assert.deepEqual(errors, []))
}
// 进度保存：真的刷新页面
const saved = async () => {
  const { page, errors, g, until } = await open({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true })
  const on = (id) => page.locator(`#${id}`).evaluate((e) => e.classList.contains('on')), back = async () => { await page.reload(); await page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 20000 }); await page.waitForTimeout(500) }
  const mid = () => g('(g.seated = 9, g.press("plunge"), g.release("plunge"), g.night = 3, g.score = 1234567, g.balls = 2, g.lit = [1,0,1,1,0,0,0,0].map(Boolean), document.getElementById("pause").click(), 0)') // 摆好立刻暂停，免得球接着打改了局面
  await test('进度：没得分时刷新，直接开始，不打扰', async () => { await back(); assert.equal(await on('saved'), false) })
  await test('进度：打到一半刷新，停在选择上，写明打到哪；小屏竖横都放得下', async () => {
    await mid(); assert.equal(await page.evaluate(() => localStorage.getItem('fallstar:progress')), '第 3 夜，3 颗星'); await back(); assert.equal(await on('saved'), true); assert.equal(await g('g.phase'), 'ready')
    assert.match(await page.locator('#saved').innerText(), /上次没打完\s+1,234,567\s+第 3 夜，剩 2 球\s+接着打\s+重新开始/)
    for (const [width, height] of [[667, 320], [393, 759], [320, 568]]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(200)
      const r = await page.locator('#saved').evaluate((e) => [...e.querySelectorAll('h2,svg,.num,p,button')].map((x) => { const b = x.getBoundingClientRect(); return [b.top, b.bottom, b.left, b.right] })); assert.ok(r.every(([t, b, l, x]) => t >= 0 && b <= height && l >= 0 && x <= width), `${width}×${height} 放不下 ${r}`)
    }
  })
  await test('进度：接着打，夜数、星、余球和桌子颜色都对得上', async () => {
    await page.locator('#goOn').click(); await page.waitForTimeout(300); await page.locator('#pause').click(); assert.deepEqual(await g('[g.night, g.score, g.balls, g.count]'), [3, 1234567, 2, 3])
    const t = await page.evaluate(() => [window.fallstar.view.shownTheme, document.documentElement.dataset.theme, document.querySelectorAll('#balls i.gone').length, document.querySelector('#night b').textContent]); assert.equal(t[0], t[1]); assert.deepEqual(t.slice(2), [1, '3'])
  })
  await test('进度：重新开始就清掉，放弃的那局也计入最高分；坏存档当没有', async () => {
    await page.locator('#again').click(); assert.deepEqual(await page.evaluate(() => [localStorage.getItem('fallstar:run'), localStorage.getItem('fallstar:best')]), ['', '1234567'])
    assert.equal(await page.evaluate(() => localStorage.getItem('fallstar:progress')), '最高分 1,234,567')
    await back(); assert.equal(await on('saved'), false)
    await page.evaluate(() => localStorage.setItem('fallstar:run', '{"v":1,"night":"坏"}')); await back(); assert.equal(await on('saved'), false); assert.equal(await g('g.night'), 1)
  })
  await test('进度：祝福还没挑、加倍还没完就退出，再打开先挑祝福再发球，加倍还剩那么久', async () => {
    await g('(g.releaseAll(), g.restart(), g.press("plunge"), g.release("plunge"), g.score = 5000, g.doubleLeft = 12, g.lit.fill(true), Object.assign(g.world.ball, { x: 4.6, y: 9.3, vx: 0, vy: -8 }), 0)')
    if (await on('paused')) await page.locator('#resume').click(); await until('g.phase === "home"'); await page.locator('#pause').click(); const offer = await g('g.offer'), left = await g('g.doubleLeft')
    for (let i = 0; i < 2; i++) { // 重新打开后又关掉，还是没挑
      await back(); assert.match(await page.locator('#saved').innerText(), /第 2 夜，剩 3 球\s/); await page.waitForFunction(() => getComputedStyle(document.getElementById('gifts')).opacity === '0', null, { timeout: 2000 }); assert.deepEqual([await g('g.offer'), await g('g.gifts.length')], [offer, 0]); assert.ok(Math.abs(await g('g.doubleLeft') - left) < .02)
    }
    await page.evaluate(() => Object.assign(window.fallstar.ui.learned, { zoneL: 1, zoneR: 1 })) // 能打到过夜的人，左右两边都按过了
    await page.locator('#goOn').click(); await page.waitForSelector('#gifts.open', { timeout: 12000 }); assert.equal(await page.locator('#tipLaunch').evaluate((e) => e.classList.contains('on')), false)
    await page.touchscreen.tap(280, 300); await until('g.gifts.length === 1'); assert.equal(await g('g.gifts[0]'), offer[1]); await until('g.armed'); await page.waitForFunction(() => document.getElementById('gifts').className === '')
    await page.touchscreen.tap(280, 300); await until('g.phase === "live"')
  })
  await test('进度：没有报错', () => assert.deepEqual(errors, []))
}
/** 所有祝福和局内提示的字，逐条摆出来量。手机和微信能把字号调大，所以放大六成也不能冲出卡片。 */
const SCREENS = [[320, 568], [360, 640], [393, 759], [430, 932], [568, 320], [844, 390], [768, 1024], [820, 1180], [1280, 720], [1440, 810]]
/** 提示直接从源码里取，以后加了新的不会漏查；里面的变量换成最长的值。 */
const tips = () => {
  const lines = readFileSync(new URL('../src/ui.ts', import.meta.url), 'utf8').split('\n'), from = lines.findIndex((l) => l.startsWith('const NEWS')), to = lines.findIndex((l, i) => i > from && l.includes('}'))
  const text = [...lines.slice(from, to + 1), ...lines.filter((l) => /\b(toast|hold)\(/.test(l) && !l.trim().startsWith('//'))].join('\n')
  return [...text.matchAll(/'([^'\n]*[\u4e00-\u9fff][^'\n]*)'|`([^`\n]*[\u4e00-\u9fff][^`\n]*|\$\{name\}[^`\n]*)`/g)].map((m) => m[1] ?? m[2]).map((t) => t.replace('${name}', '螺钿夜光').replace('${game.night}', '15').replace('${game.balls}', '3').replace('${game.doubleTime}', '30'))
}
const texts = async () => {
  const { page, errors, until } = await open({ viewport: { width: 393, height: 759 }, isMobile: true, hasTouch: true }, () => localStorage.setItem('fallstar:learned', '{"zoneL":1,"zoneR":1}'))
  await page.evaluate(() => { const { game: g } = window.fallstar; g.phase = 'live'; g.lit.fill(true); Object.assign(g.world.ball, { x: 4.6, y: 9.3, vx: 0, vy: -8 }) }); await until('g.pickable'); await page.locator('#pause').click()
  const bad = { cards: [], tips: [] }, all = tips()
  for (const [width, height] of SCREENS) {
    await page.setViewportSize({ width, height })
    const got = await page.evaluate((all) => {
      const { ui, game: g } = window.fallstar, cards = [], tips = [], here = `${innerWidth}×${innerHeight}`, parts = [...document.querySelectorAll('#gifts :is(b,span)')], toast = document.getElementById('toast')
      const lines = (e) => { const r = document.createRange(), out = []; r.selectNodeContents(e); for (const b of r.getClientRects()) if (b.width > 1) { const l = out.find((o) => Math.abs(o.top - b.top) < 8); if (l) { l.left = Math.min(l.left, b.left); l.right = Math.max(l.right, b.right) } else out.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom }) } return out }
      const scale = (e, big) => { document.getElementById('gifts').style.removeProperty('--k'); e.style.fontSize = ''; if (big > 1) e.style.fontSize = `calc(${parseFloat(getComputedStyle(e).fontSize) * big}px * var(--k, 1))` }
      for (const big of [1, 1.3, 1.6]) {
        parts.forEach((e) => scale(e, big))
        for (const pair of [['guard', 'lamp'], ['meteor', 'steady'], ['star', 'double']]) {
          g.offer = pair; ui.dealt = ''; ui.gifts(g)
          for (const e of parts) {
            const c = e.parentElement.getBoundingClientRect(), l = lines(e), size = parseFloat(getComputedStyle(e).fontSize), nodes = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), zoom = c.width / e.parentElement.offsetWidth
            const why = c.left < 0 || c.right > innerWidth || c.bottom > innerHeight || l.some((b) => b.left < c.left || b.right > c.right || b.bottom > c.bottom - 4) ? '冲出' : l.some((b) => b.left < c.left + 7.5 || b.right > c.right - 7.5) ? '贴边' : l.length > 1 && l.at(-1).right - l.at(-1).left < size * 2.5 * zoom ? '末行只剩一两个字' : (() => { while (nodes.nextNode()) if (lines(nodes.currentNode).length > 1) return true })() ? '从词中间断开' : ''
            if (why) cards.push(`${here} 字号×${big}「${e.parentElement.querySelector('b').textContent}」${e.textContent} ${why}`)
          }
        }
      }
      parts.forEach((e) => scale(e, 1))
      { // 漆盘不压住按钮和还看得见的信息
        const p = document.getElementById('gifts').getBoundingClientRect(); if (p.left < 0 || p.right > innerWidth || p.top < 0 || p.bottom > innerHeight) cards.push(`${here} 漆盘出屏`)
        for (const id of ['pause', 'ask', 'points', 'meta']) { const e = document.getElementById(id), b = e.getBoundingClientRect(), box = e.closest('#score') ?? e, hidden = innerHeight <= 460 && box.matches('#score,#meta'); if (!hidden && Math.min(p.right, b.right) - Math.max(p.left, b.left) > 1 && Math.min(p.bottom, b.bottom) - Math.max(p.top, b.top) > 1) cards.push(`${here} 漆盘压住 #${id}`) }
      }
      const near = ['points', 'meta', 'ask', 'pause'].map((id) => document.getElementById(id).getBoundingClientRect())
      for (const text of all) {
        ui.held = 0; ui.toast(text, text === '九星归位'); const l = lines(toast), size = parseFloat(getComputedStyle(toast).fontSize), last = l.at(-1)
        const why = l.some((b) => b.left < 4 || b.right > innerWidth - 4 || b.top < 0 || b.bottom > innerHeight) ? '出屏' : l.some((b) => near.some((n) => Math.min(b.right, n.right) - Math.max(b.left, n.left) > 1 && Math.min(b.bottom, n.bottom) - Math.max(b.top, n.top) > 2)) ? '压住别的' : l.length > 2 ? `折成 ${l.length} 行` : l.length > 1 && last.right - last.left < size * 2.5 ? '最后一行只剩一两个字' : ''
        if (why) tips.push(`${here}「${text}」${why}`)
      }
      return { cards, tips }
    }, all)
    bad.cards.push(...got.cards); bad.tips.push(...got.tips)
  }
  await test('文字：六种祝福在各种屏幕上不冲出、不贴边、不断坏，字号放大六成也一样', () => assert.equal(bad.cards.length, 0, `${bad.cards.length} 处：${bad.cards.join('；')}`))
  await test(`文字：${all.length} 句局内提示在各种屏幕上都不出屏、不压住别的、最多两行`, () => { assert.ok(all.length > 9, `只取到 ${all.length} 句`); assert.equal(bad.tips.length, 0, `${bad.tips.length} 处：${bad.tips.join('；')}`) })
  await test('文字：玩法说明第一页的每一句都不出屏，只在逗号、顿号后换行，字号放大六成也一样；正常字号一屏放得下', async () => {
    await page.reload(); await page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 60000 }); if (await page.locator('#saved.on').count()) await page.locator('#goOn').click(); await page.locator('#ask').click(); await page.waitForSelector('#help.on'); const wrong = []
    for (const [width, height] of SCREENS) {
      await page.setViewportSize({ width, height })
      wrong.push(...await page.evaluate(() => {
        const ul = document.querySelector('#rules ul'), out = [], here = `${innerWidth}×${innerHeight}`, seen = (e) => e.getClientRects().length, main = document.getElementById('gotit')
        ul.style.fontSize = ''; if (main.getBoundingClientRect().bottom > innerHeight) out.push(`${here} 一屏放不下`)
        const base = parseFloat(getComputedStyle(ul).fontSize)
        for (const big of [1, 1.3, 1.6]) { ul.style.fontSize = `${base * big}px`
          for (const li of ul.children) { if (!seen(li) || li.className === 'k') continue; const t = li.firstChild; let from = 0
            for (const part of li.textContent.split(/(?<=[，、])/)) { const r = document.createRange(); r.setStart(t, from); r.setEnd(t, from += part.length); const b = [...r.getClientRects()].filter((x) => x.width > 1)
              if (new Set(b.map((x) => Math.round(x.top))).size > 1) out.push(`${here} 字号×${big}「${part}」断开`); if (b.some((x) => x.left < 4 || x.right > innerWidth - 4)) out.push(`${here} 字号×${big}「${part}」出屏`) } } }
        ul.style.fontSize = ''; return out
      }))
    }
    assert.equal(wrong.length, 0, `${wrong.length} 处：${wrong.join('；')}`)
  })
  await test('文字：没有报错', () => assert.deepEqual(errors, []))
}
/** iPhone 静音时要声明成媒体播放才有声音。这个接口只有 Safari 有，用假的代替，查的是什么时候设、什么时候收回。 */
const silent = async () => {
  const { page, errors } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, () => Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } }))
  const type = () => page.evaluate(() => navigator.audioSession.type), ready = () => page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length)
  await test('手机静音：点了屏幕才声明要出声，只放音效也算，全关就收回', async () => {
    assert.equal(await type(), 'auto', '还没点就设了'); await page.touchscreen.tap(90, 600); assert.equal(await type(), 'playback')
    await page.locator('#pause').tap(); const seen = []; for (const id of ['music', 'effects', 'music']) { await page.locator(`label:has(#${id})`).tap(); seen.push(await type()) }
    assert.deepEqual(seen, ['playback', 'auto', 'playback'])
  })
  await test('手机静音：上次关了声音，再打开点屏幕也不声明', async () => {
    await page.evaluate(() => localStorage.setItem('fallstar:sound', 'off')); await page.reload(); await ready()
    await page.touchscreen.tap(90, 600); await page.waitForTimeout(100); assert.equal(await type(), 'auto'); assert.deepEqual(errors, [])
  })
}
/** 序曲：记下每次出声和建声音环境的时刻，再看它该响时响、该停时停。 */
const music = async () => {
  const watch = () => { window.heard = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.heard.push(performance.now()); return s.apply(this, a) } }
  const { page, errors, until } = await open({ viewport: { width: 1280, height: 720 } }, watch)
  const playing = () => page.evaluate(() => window.fallstar.prelude.playing), ready = () => page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 20000 }), on = (v) => page.waitForFunction((v) => window.fallstar.prelude.playing === v, v, { timeout: 3000 })
  // 从首页点进来，加载完之前排了几个音
  const enter = async () => {
    await page.route('**/from-home', (r) => r.fulfill({ contentType: 'text/html', body: `<a href="${process.env.HOME_LINK ?? '/'}">玩</a>` })); await page.goto(new URL('/from-home', page.url()).href); await page.locator('a').click(); await ready()
    return page.evaluate(() => { const t = performance.getEntriesByName('fallstar-ready')[0].startTime; return window.heard.filter((x) => x < t).length })
  }
  await test('序曲：直接打开网址时，加载中不多做事，浏览器准许出声才响', async () => {
    await page.waitForTimeout(200); assert.equal(await playing(), await page.evaluate(() => window.fallstar.prelude.ctx.state === 'running'))
    assert.ok(await page.evaluate(() => { const t = performance.getEntriesByType('mark').filter((m) => m.name.startsWith('fallstar-stage-')).at(-1).startTime; return window.heard.filter((x) => x < t).length }) <= 1)
  })
  await test('序曲：从首页点进来，加载时就排好一整遍，进了开始画面还在放', async () => {
    assert.ok(await enter() > 60); assert.equal(await playing(), true); if (!safari) assert.equal(await page.evaluate(() => window.fallstar.prelude.ctx.state), 'running')
  })
  await test('序曲：暂停就停，继续接着放；蓄力时淡出，发出去补上第九个音', async () => {
    await page.mouse.move(5, 5); await page.keyboard.press('Escape'); assert.equal(await playing(), false); await page.keyboard.press('Enter'); await on(true); await page.waitForTimeout(400)
    await page.keyboard.down('Space'); await on(false); assert.equal(await page.evaluate(() => window.fallstar.prelude.owed), true)
    await page.keyboard.up('Space'); await until('g.phase === "live"'); await page.waitForFunction(() => !window.fallstar.prelude.owed); assert.equal(await playing(), false)
  })
  await test('序曲：重新开始再放；关掉音乐马上停，下次从首页进来也不放', async () => {
    await page.keyboard.press('Escape'); await page.locator('#again').click(); await on(true)
    await page.keyboard.press('KeyM'); assert.equal(await playing(), false); assert.ok(await enter() <= 1); assert.equal(await playing(), false); assert.deepEqual(errors, [])
  })
}
/** 设置：震动用假接口记下来；Safari 内核没有这个接口，那一行就不该出现。 */
const options = async () => {
  const { page, errors, g, until } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, () => { window.felt = []; if (navigator.vibrate) Navigator.prototype.vibrate = (p) => { window.felt.push(p); return true }; localStorage.setItem('fallstar:learned', '{"zoneL":1,"zoneR":1}') })
  const felt = () => page.evaluate(() => window.felt.splice(0)), row = (id) => page.locator(`label:has(#${id})`), checked = (id) => page.locator(`#${id}`).isChecked()
  const back = async () => { await page.reload(); await page.waitForFunction(() => performance.getEntriesByName('fallstar-ready').length, null, { timeout: 20000 }); if (!await page.locator('#saved.on').count()) await page.locator('#pause').tap(); else { await page.locator('#goOn').tap(); await page.locator('#pause').tap() } }
  await test('设置：每种屏幕都放得下，文字不重叠，每一行都够高、点得到', async () => {
    await page.locator('#pause').tap()
    for (const [width, height] of [[390, 844], [393, 759], [320, 568], [667, 320], [844, 390], [845, 283], [820, 1180], [1280, 720]]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(150)
      const bad = await page.locator('.plaque').evaluate((p) => {
        const out = [], b = (e) => e.getBoundingClientRect(), all = [...p.querySelectorAll('h2,#shut,.opts span,.opts i,.pick b,.more>*,#resume')].filter((e) => e.offsetParent || e.getClientRects().length), f = b(p)
        if (f.top < 0 || f.left < 0 || f.right > innerWidth || f.bottom > innerHeight) out.push('面板出屏')
        for (const e of p.querySelectorAll('.opts>:not([hidden]),.pick label,.more>*,#shut,#resume')) { const r = b(e), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (r.height < 43.5) out.push(`${e.textContent} 只有 ${r.height} 高`); if (!e.contains(hit)) out.push(`${e.textContent || e.id} 点不到`) }
        const text = (e) => { const g = document.createRange(); g.selectNodeContents(e); return e.matches('i,#shut') ? b(e) : g.getBoundingClientRect() }
        all.forEach((x, i) => { const r = text(x); if (r.height > 60 * (p.currentCSSZoom ?? 1)) out.push(`${x.textContent} 折行`); for (const y of all.slice(i + 1)) { const s = text(y); if (Math.min(r.right, s.right) - Math.max(r.left, s.left) > 1 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 1) out.push(`${x.textContent || x.tagName} 压住 ${y.textContent || y.tagName}`) } })
        return out
      }); assert.deepEqual(bad, [], `${width}×${height}：${bad.join('；')}`)
    }
    await page.setViewportSize({ width: 390, height: 844 })
  })
  if (safari) await test('设置：没有震动接口就不显示震动', async () => assert.equal(await page.locator('#buzzRow').isVisible(), false))
  else await test('设置：震动默认开，蓄力和发射都震；关掉就不震，刷新还记得，再打开会震一下', async () => {
    assert.equal(await checked('buzz'), true); await page.locator('#shut').tap(); await felt()
    const shoot = async () => { await page.keyboard.down('Space'); await until('g.charge > 0.7'); await page.keyboard.up('Space'); await until('g.phase === "live"'); await page.waitForTimeout(100) }
    await shoot(); assert.ok((await felt()).length >= 4)
    await page.locator('#pause').tap(); await row('buzz').tap(); await back(); assert.equal(await checked('buzz'), false); await felt()
    await page.locator('#resume').tap(); await until('g.phase === "ready"'); await shoot(); assert.deepEqual(await felt(), [])
    await page.locator('#pause').tap(); await row('buzz').tap(); assert.deepEqual(await felt(), [30])
  })
  await test('设置：画质马上生效，刷新还记得；叉和 Esc 一样是继续；系统要求减少动态效果时镜头不晃', async () => {
    const now = () => page.evaluate(() => [document.getElementById('c').width, document.querySelector('[name=quality]:checked').value]), pick = (v) => page.locator(`.pick label:has([value=${v}])`).tap()
    await pick('high'); const [full] = await now(); await pick('low'); const a = await now(); assert.ok(a[0] < full * .7); assert.equal(a[1], 'low')
    await back(); assert.deepEqual(await now(), a); await pick('auto'); assert.equal((await now())[0], full)
    await page.locator('#shut').tap(); assert.equal(await page.locator('#paused.on').count(), 0)
    const calm = () => page.evaluate(() => window.fallstar.view.calm); assert.equal(await calm(), false); await page.emulateMedia({ reducedMotion: 'reduce' }); await back(); assert.equal(await calm(), true); assert.deepEqual(errors, [])
  })
}
// ONLY=options,music 只跑这几组
const GROUPS = { desktop, phone, saved, texts, silent, music, options }, want = process.env.ONLY?.split(',')
await Promise.all(Object.entries(GROUPS).filter(([k]) => !want || want.includes(k)).map(([, f]) => f()))
console.log(`${safari ? 'Safari 内核' : 'Chromium'}\n${results.join('\n')}`)
process.exit(process.exitCode ?? 0)
