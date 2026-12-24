// 检查和截图用的浏览器，无头模式。第一次用先跑 npx playwright install chromium webkit
// 想用本机装好的 Chrome，前面加 BROWSER_CHANNEL=chrome
import { chromium, webkit } from 'playwright'

const metal = process.platform === 'darwin' ? ['--use-angle=metal'] : [] // Mac 上走真显卡
export const launch = (args = []) => chromium.launch({ channel: process.env.BROWSER_CHANNEL, headless: true, args: [...metal, '--ignore-gpu-blocklist', ...args] })

/** Safari 内核。和真 iPhone 不完全一样，只能查语法、着色器和布局。 */
export const launchWebkit = () => webkit.launch({ headless: true })
