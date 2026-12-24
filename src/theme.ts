// 主题：同一张桌子的颜色和灯光，每过一夜换一套。颜色都是线性值。
import * as THREE from 'three'

type RGB = [number, number, number]
interface Theme {
  name: string
  key: RGB; sky: RGB; floorAmbient: number // 球光、环境光
  floor: RGB; line: RGB
  shell?: [RGB, RGB] // 镶嵌片随角度在两色之间变，不写就是贝壳虹彩
  frame: number; body: number; metal: number; flipper: number; stripe: number
  ball: RGB; star: RGB; trail: RGB
  lamps: [number, number, number, number] // 星、弹力柱、弹弓、归位处亮起的颜色
  back: { top: RGB; bottom: RGB; halo: RGB; line: RGB; line2: RGB; wave: [RGB, RGB] }
}

const THEMES: Record<string, Theme> = {
  nacre: {
    name: '螺钿夜光',
    key: [1, 0.76, 0.56], sky: [0.32, 0.42, 0.62], floorAmbient: 0.5,
    floor: [0.05, 0.032, 0.03], line: [1, 0.68, 0.3],
    frame: 0x9c1c12, body: 0x0c0d12, metal: 0xffb65c, flipper: 0xcfe0d2, stripe: 0xc02a18,
    ball: [0.74, 0.34, 1], star: [1, 0.8, 0.5], trail: [0.72, 0.38, 1], lamps: [0xffc27a, 0xff7a42, 0xffa050, 0xffb870],
    back: { top: [0.0035, 0.014, 0.0175], bottom: [0.013, 0.0045, 0.004], halo: [0.012, 0.03, 0.032], line: [1, 0.62, 0.26], line2: [0.25, 0.72, 0.68], wave: [[0.002, 0.0075, 0.009], [0.004, 0.02, 0.0225]] },
  },
  // 原来是亮蓝配银，太刺眼，换成金边深色
  kingfisher: {
    name: '点翠鎏金',
    key: [0.5, 0.48, 0.43], sky: [0.28, 0.38, 0.58], floorAmbient: 0.85,
    floor: [0.0058, 0.0155, 0.038], line: [0.8, 0.62, 0.36], shell: [[0.02, 0.2, 0.4], [0.08, 0.44, 0.5]],
    frame: 0x0a1829, body: 0x060a14, metal: 0xbd9d69, flipper: 0xd8d2c2, stripe: 0x1b5a80,
    ball: [0.1, 0.74, 0.72], star: [0.95, 0.8, 0.56], trail: [0.1, 0.56, 0.6], lamps: [0xe0c08c, 0x3f8cb4, 0x4a94b8, 0xe0c08c],
    back: { top: [0.0014, 0.0044, 0.0125], bottom: [0.0032, 0.003, 0.0065], halo: [0.0045, 0.011, 0.027], line: [0.72, 0.55, 0.3], line2: [0.08, 0.32, 0.45], wave: [[0.001, 0.0033, 0.009], [0.0026, 0.0092, 0.0235]] },
  },
  vermilion: {
    name: '朱漆描金',
    key: [1, 0.68, 0.34], sky: [0.5, 0.36, 0.34], floorAmbient: 0.5,
    floor: [0.105, 0.012, 0.009], line: [1, 0.66, 0.26], shell: [[0.85, 0.42, 0.1], [1, 0.76, 0.36]],
    frame: 0x15100f, body: 0x140807, metal: 0xffb455, flipper: 0xf4e6c8, stripe: 0x1d1412,
    ball: [1, 0.66, 0.06], star: [1, 0.76, 0.4], trail: [1, 0.6, 0.1], lamps: [0xffc872, 0xff9a3a, 0xffa848, 0xffc060],
    back: { top: [0.021, 0.0045, 0.004], bottom: [0.006, 0.0025, 0.002], halo: [0.05, 0.011, 0.008], line: [1, 0.6, 0.22], line2: [0.75, 0.26, 0.1], wave: [[0.008, 0.002, 0.0015], [0.028, 0.005, 0.004]] },
  },
  bronze: {
    name: '错金青铜',
    key: [0.92, 0.94, 0.66], sky: [0.34, 0.46, 0.44], floorAmbient: 0.5,
    floor: [0.02, 0.062, 0.05], line: [1, 0.74, 0.36], shell: [[0.72, 0.5, 0.2], [0.7, 0.8, 0.82]],
    frame: 0x4c3a1d, body: 0x0d1a16, metal: 0xe0b064, flipper: 0xe4ead9, stripe: 0x2f7a63,
    ball: [1, 0.24, 0.1], star: [1, 0.86, 0.52], trail: [1, 0.36, 0.14], lamps: [0xffd894, 0x9fdc9a, 0xe6c878, 0xffd894],
    back: { top: [0.004, 0.0145, 0.0115], bottom: [0.009, 0.0065, 0.003], halo: [0.014, 0.034, 0.026], line: [1, 0.72, 0.34], line2: [0.3, 0.62, 0.5], wave: [[0.003, 0.0085, 0.0065], [0.008, 0.026, 0.019]] },
  },
}
const ORDER = Object.keys(THEMES)
const first = typeof document === 'undefined' ? 0 : Math.max(0, ORDER.indexOf(document.documentElement.dataset.theme ?? ''))
/** 第几夜用哪个主题，四夜一轮。 */
export const themeId = (night: number) => ORDER[(first + night - 1) % ORDER.length]!
export const themeName = (night: number) => THEMES[themeId(night)]!.name

// 每个颜色存两份：[0] 是现在的，[1] 是下一夜的。归位光环扫过的地方从 0 换到 1
const VECS = ['uKey', 'uSky', 'uFloor', 'uLine', 'uShellA', 'uShellB', 'uBallC', 'uStar', 'uTrail', 'uTop', 'uBottom', 'uHalo', 'uLineA', 'uLineB', 'uWaveA', 'uWaveB'] as const
const SLOTS = ['metal', 'body', 'frame', 'flipper', 'stripe', 'band'] as const
export type Slot = (typeof SLOTS)[number]
export const slotIndex = (s: Slot) => SLOTS.indexOf(s)
const pair = () => ({ value: [new THREE.Vector3(), new THREE.Vector3()] })
export const palette = {
  ...(Object.fromEntries(VECS.map((k) => [k, pair()])) as Record<(typeof VECS)[number], ReturnType<typeof pair>>),
  uAmbient: { value: [0, 0] }, uShell: { value: [0, 0] },
  uSlot: { value: Array.from({ length: SLOTS.length * 2 }, () => new THREE.Color()) },
  uTurn: { value: 0 }, // 正在换主题时为 1
  uTurnK: { value: 0 }, // 不分位置的整体进度，给球和星用
}
export const lampColors: [THREE.Color[], THREE.Color[]] = [[], []]

export function loadTheme(side: 0 | 1, night: number) {
  const t = THEMES[themeId(night)]!, set = (k: (typeof VECS)[number], c: RGB) => palette[k].value[side]!.set(...c)
  set('uKey', t.key); set('uSky', t.sky); set('uFloor', t.floor); set('uLine', t.line)
  set('uShellA', t.shell?.[0] ?? [0, 0, 0]); set('uShellB', t.shell?.[1] ?? [0, 0, 0])
  set('uBallC', t.ball); set('uStar', t.star); set('uTrail', t.trail)
  set('uTop', t.back.top); set('uBottom', t.back.bottom); set('uHalo', t.back.halo); set('uLineA', t.back.line); set('uLineB', t.back.line2)
  set('uWaveA', t.back.wave[0]); set('uWaveB', t.back.wave[1])
  palette.uAmbient.value[side] = t.floorAmbient; palette.uShell.value[side] = t.shell ? 1 : 0
  SLOTS.forEach((k, i) => palette.uSlot.value[side * SLOTS.length + i]!.set(k === 'band' ? 0xd8b48a : t[k]))
  lampColors[side] = t.lamps.map((c) => new THREE.Color(c))
}
loadTheme(0, 1); loadTheme(1, 2)

export const PALETTE_GLSL = `uniform vec3 ${VECS.map((k) => `${k}[2]`).join(', ')}; uniform float uAmbient[2], uShell[2], uTurn, uTurnK; uniform vec3 uSlot[${SLOTS.length * 2}];
float T = 0.;
#define PAL(u) mix(u[0], u[1], T)
`
export const SLOT_COUNT = SLOTS.length
