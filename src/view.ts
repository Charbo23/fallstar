import * as THREE from 'three'
import { BUTTON_R, FIGURE, paintButton, paintFloor } from './art'
import { type Game, type GameEvent, power } from './game'
import { AIMED, BEACON, buildCap, buildFigure, buildFlipper, buildPlunger, buildStatic, DOUBLE, GATE, GLOWS, KICK, sx, sz } from './models'
import { Post } from './post'
import { backdropMaterial } from './backdrop'
import { castShadows } from './shadow'
import { floorMaterial, LAMP, LAMP_COUNT, lampKind, shadowTexture, shared, surfaceMaterial } from './shading'
import { lampColors, loadTheme, palette, PALETTE_GLSL, themeId } from './theme'
import { BALL_R, BUMPERS, FLIPPERS, GATES, HOME, LANES, LAUNCH, METEOR, TABLE_H, TABLE_W, TARGETS } from './table'
import type { Ball } from './physics'

// 发光的小物件：颜色取自主题，形状由亮度决定
const EMIT = PALETTE_GLSL + `vec4 emit(vec3 c, vec3 tint) { return vec4(max(c.r, max(c.g, c.b)) * tint, 0.); }
float glow(float d, float k) { return exp(-d * d * k); }`
const TRAIL = 26, SPARKS = 260

type Glow = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>

/** 跟在球后面的一条光。 */
class Trail {
  readonly mesh: Glow
  private at: { x: number; z: number; t: number }[] = []

  constructor(material: THREE.ShaderMaterial) {
    const g = new THREE.BufferGeometry(), idx: number[] = [], uv = new Float32Array(TRAIL * 4)
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(THREE.DynamicDrawUsage))
    for (let i = 0; i < TRAIL; i++) { uv.set([-1, i / (TRAIL - 1), 1, i / (TRAIL - 1)], i * 4); if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k) } }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx)
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3
  }

  draw(x: number, z: number, t: number, live: boolean) {
    const at = this.at, last = at[0]
    if (last && Math.hypot(last.x - x, last.z - z) > 4) at.length = 0 // 换球时不拉出长线
    if (live) at.unshift({ x, z, t })
    while (at.length > TRAIL || (at.length && t - at.at(-1)!.t > 0.32)) at.pop()
    const n = at.length
    this.mesh.visible = n > 1
    if (n < 2) return
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, a = pos.array as Float32Array
    for (let i = 0; i < TRAIL; i++) {
      const p = at[Math.min(i, n - 1)]!, q = at[Math.min(i + 1, n - 1)]!, o = at[Math.max(0, Math.min(i, n - 1) - 1)]!
      const dx = o.x - q.x, dz = o.z - q.z, l = Math.hypot(dx, dz) || 1, w = l < 1e-4 || i >= n ? 0 : BALL_R * 1.1 * (1 - i / Math.max(1, n))
      const ox = (dz / l) * w, oz = (dx / l) * w, k = i * 6
      a[k] = p.x - ox; a[k + 1] = BALL_R; a[k + 2] = p.z + oz; a[k + 3] = p.x + ox; a[k + 4] = BALL_R; a[k + 5] = p.z - oz
    }
    pos.needsUpdate = true
  }
}

export interface Quality { taps: number; samples: number; mirror: boolean; floor: number }

export class View {
  renderer: THREE.WebGLRenderer
  camera = new THREE.PerspectiveCamera(30, 1, 1, 200)
  private scene = new THREE.Scene()
  private post!: Post
  private mirrorGroup = new THREE.Group()
  private flippers: THREE.Mesh[][] = []
  private caps: THREE.Mesh[][] = []
  private plungers: THREE.Mesh[] = []
  private balls: THREE.Mesh[] = []
  private twins: THREE.Mesh[] = [] // 第二颗球：不发光、不投影，只带一小圈亮
  private twinShow = 0
  private corona!: Glow
  private figure!: Glow
  private backdrop!: Glow
  private floor!: Glow
  private buttons: THREE.Mesh[] = [] // 地面上的两颗星
  private meteor!: Glow
  private flight = { x: 0, y: 0, vx: 0, vy: 0, k: 0 } // 流星现在画在哪、多亮；被打中以后还要留着淡出去
  private trails: Trail[] = []
  private lead?: Ball // 发光的是哪颗球
  private slip = new THREE.Vector2() // 换了发光的球时，光从旧位置滑过去，不跳
  private sparks!: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private spark = Array.from({ length: SPARKS }, () => ({ x: 0, y: -9, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, g: 14 }))
  private sparkNext = 0
  private hits = new Float32Array(LAMP_COUNT) // 瞬时闪光，随时间衰减
  private capDip = [0, 0, 0]
  private camBase = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private sway = 0
  private kick = new THREE.Vector2()
  private probe = new THREE.Vector3()
  private time = 0
  private turning = false
  private shownTheme = themeId(1)
  private size = { w: 1, h: 1, scale: 1 }
  fade = 0
  aiming = true // 闪着的门画不画
  calm = false // 系统要求减少动态效果

  constructor(canvas: HTMLCanvasElement, private quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.renderer.setClearColor(0x05060a, 1)
    this.renderer.info.autoReset = false
  }

  async build(progress: () => Promise<void>) {
    const { taps, samples, floor } = this.quality
    const map = await paintFloor(floor, progress)
    const solid = surfaceMaterial(taps, false), under = surfaceMaterial(Math.min(taps, 3), true)
    this.mirrorGroup.scale.y = -1
    this.scene.add(this.mirrorGroup)
    const both = (geo: THREE.BufferGeometry) => [solid, under].map((mat, i) => {
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = i ? -2 : 1
      ;(i ? this.mirrorGroup : this.scene).add(m)
      return m
    })
    both(buildStatic())
    this.flippers = FLIPPERS.map((f) => { const m = both(buildFlipper(f)); for (const o of m) o.position.set(sx(f.x), 0, sz(f.y)); return m })
    this.caps = BUMPERS.map((b, i) => { const m = both(buildCap(i, b.R)); for (const o of m) o.position.set(sx(b.x), 0, sz(b.y)); return m })
    this.plungers = both(buildPlunger())
    for (const p of this.plungers) p.position.set(sx(LAUNCH.x), 0, sz(LAUNCH.y - BALL_R))
    await progress()

    const plane = new THREE.PlaneGeometry(TABLE_W, TABLE_H); plane.rotateX(-Math.PI / 2)
    this.floor = new THREE.Mesh(plane, floorMaterial(map, taps)); this.floor.renderOrder = 0
    this.scene.add(this.floor)
    const top = floorMaterial(paintButton(), taps), round = new THREE.CircleGeometry(BUTTON_R, 48); round.rotateX(-Math.PI / 2)
    top.uniforms.uReflect!.value = 0
    this.buttons = LANES.map((l) => { const m = new THREE.Mesh(round, top); m.position.set(sx(l.x), 0.006, sz(l.y)); m.renderOrder = 0.25; this.scene.add(m); return m })

    const add = (vertex: string, fragment: string, uniforms: Record<string, THREE.IUniform> = {}) => new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: 'precision highp float; uniform float uTime;' + EMIT + fragment,
      uniforms: { ...palette, uTime: shared.uTime, ...uniforms }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    const uvVert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }'

    const ball = new THREE.ShaderMaterial({
      uniforms: { ...palette, uTime: shared.uTime, uPower: shared.uBallPower },
      vertexShader: 'varying vec3 vN, vO, vV; void main() { vO = position; vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      // 夜明珠：看得清是一颗圆球，亮度压在刺眼以下
      fragmentShader: `precision highp float; varying vec3 vN, vO, vV; uniform float uTime, uPower; ${PALETTE_GLSL}
        void main() { T = uTurnK; vec3 N = normalize(vN), V = normalize(vV); float f = max(dot(N, V), 0.);
          vec3 p = normalize(vO) * 4.; float n = .5 + .5 * sin(p.x * 1.7 + sin(p.y * 2.1 + uTime * .3) * 1.4 + sin(p.z * 1.9));
          vec3 sheen = .5 + .5 * cos(6.283 * (f * 1.1 + n * .35 + vec3(.02, .3, .55)));
          // 球色特意和当夜的地面错开；正中一小点提亮，看得出是圆的
          vec3 tint = mix(PAL(uBallC), vec3(1., .97, .92), .34 * smoothstep(.8, 1., f));
          vec3 c = tint * mix(vec3(1.), sheen * 1.2, .14 * (1. - f)) * (.42 + 1.05 * f) * (.4 + .6 * uPower);
          gl_FragColor = vec4(c, 1.); }`,
    })
    const sphere = new THREE.SphereGeometry(BALL_R, 32, 20)
    const pair = () => [0, 1].map((i) => { const m = new THREE.Mesh(sphere, ball); m.renderOrder = i ? -1 : 1; (i ? this.mirrorGroup : this.scene).add(m); return m })
    this.balls = pair(); this.twins = pair()

    this.corona = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), add(uvVert, `varying vec2 vUv; uniform float uPower;
      void main() { T = uTurnK; vec2 p = vUv * 2. - 1.; float d = length(p), a = atan(p.y, p.x);
        float ray = .8 + .2 * sin(a * 5. + uTime * .5);
        vec3 c = PAL(uKey) * (glow(d, 26.) * .05 + glow(d, 6.) * .03 * ray);
        gl_FragColor = vec4(c * uPower * smoothstep(1., .5, d), 0.); }`, { uPower: shared.uBallPower }))
    this.corona.renderOrder = 5; this.corona.material.depthTest = false; this.scene.add(this.corona)

    this.figure = new THREE.Mesh(buildFigure(), new THREE.ShaderMaterial({
      uniforms: { ...palette, uTime: shared.uTime, uOn: { value: new Float32Array(GLOWS) }, uGuide: { value: 1 }, uLast: { value: -1 }, uNext: { value: -1 }, uSlide: { value: new THREE.Vector2() }, uBeacon: { value: new THREE.Vector2() } },
      vertexShader: `attribute vec3 aId; uniform float uOn[${GLOWS}], uGuide, uLast, uNext; uniform vec2 uBeacon, uSlide; varying vec2 vUv; varying vec3 vOn; varying float vGuide, vNext;
        void main() { vUv = uv; vNext = step(abs(aId.y - uNext), .5) + step(abs(aId.z - uNext), .5); if (aId.x > .5) vNext = min(vNext, 1.); vGuide = abs(aId.y - uLast) < .5 ? 1.2 : abs(aId.y - uNext) < .5 ? 1.7 : uGuide; vOn = vec3(aId.x, uOn[int(aId.y + .5)], uOn[int(aId.z + .5)]);
          vec3 p = position; if (abs(aId.y - ${BEACON}.) < .5) p.xz += uBeacon;
          if (abs(aId.x - 4.) < .5 && aId.y > 5.5) p.x += aId.y > 6.5 ? uSlide.y : uSlide.x; // 会动的星，箭头跟着走
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: `precision highp float; uniform float uTime; varying vec2 vUv; varying vec3 vOn; varying float vGuide, vNext; ${EMIT}
        void main() { T = uTurnK; vec3 c; float d = length(vUv);
          if (vOn.x < .5) { float w = abs(vUv.y), both = min(vOn.y, vOn.z); c = vec3(1., .72, .38) * (glow(w, 40.) * (.07 + both * .6) + glow(w, 5.) * both * .12);
            // 从亮着的星连向该打的那颗，几点光一直往它那边走
            float lit = max(vOn.y, vOn.z), to = vOn.y > vOn.z ? vUv.x : -vUv.x; c += vec3(1., .74, .42) * step(.5, vNext) * step(both, .5) * step(.5, lit) * glow(w, 18.) * smoothstep(.55, 1., sin((to * 2.2 - uTime * .9) * 6.283) * .5 + .5) * .34; }
          else if (vOn.x < 1.5) { float a = atan(vUv.y, vUv.x), s = pow(abs(cos(a * 2.)), 8.) * glow(d, 5.); c = vec3(1., .8, .5) * (smoothstep(.34, .28, d) * (.12 + vOn.y * .95) + s * vOn.y * .5 + smoothstep(.05, 0., abs(d - .5)) * .16 + glow(d, 6.) * vOn.y * .18 + vNext * (1. - min(vOn.y, 1.)) * (.5 + .5 * sin(uTime * 4.5)) * (glow(d, 9.) * .4 + smoothstep(.07, 0., abs(d - .5)) * .4)); }
          else if (vOn.x > 6.5) { float y = vUv.y * 1.3 - abs(vUv.x) * .62, k = fract(y + uTime * 1.4); // 闪着的门上方，箭头往下落
            c = vec3(1., .8, .5) * vOn.z * smoothstep(.85, .7, abs(vUv.x)) * smoothstep(1., .7, abs(vUv.y)) * smoothstep(.35, .55, k) * smoothstep(1., .88, k) * .8; }
          else if (vOn.x > 5.5) { d *= 3.8; float a = atan(vUv.x, vUv.y) / 6.283185; a += step(a, 0.); // 星盘外圈，从正上方顺时针走完就是加倍结束
            float band = smoothstep(3.1, 3.7, d) * smoothstep(3.8, 3.7, d), edge = glow((d - 3.7) * 17., 1.);
            c = vec3(1., .74, .4) * step(1. - vOn.y, a) * step(.001, vOn.y) * (band * .05 + edge * .36); }
          else if (vOn.x > 4.5) { d *= 1.48; float k = .5 + .5 * sin(uTime * 5.), y = vUv.y * 1.4 + abs(vUv.x) * .8, f = fract(-y * .7 + uTime * -1.); // 门：亮了是一盏灯，闪着的有箭头往下走
            c = vec3(1., .76, .42) * (vOn.y * (glow(d, 3.2) * .3 + smoothstep(.1, 0., abs(d - 1.)) * .26 + smoothstep(.34, .24, d) * .34)
              + vOn.z * ((.25 + .75 * k) * smoothstep(.1, 0., abs(d - 1.)) * .55 + glow(d, 2.) * k * .22)); }
          else if (vOn.x > 3.5) { float y = vUv.y * 1.5 + abs(vUv.x) * .5, k = fract(y * .9 - uTime * .7);
            c = vec3(vGuide * (1. - clamp(vOn.y, 0., 1.)) * smoothstep(.8, .66, abs(vUv.x)) * smoothstep(.98, .6, abs(vUv.y)) * smoothstep(.45, .7, k) * smoothstep(1., .92, k) * .5); }
          else if (vOn.x > 2.5) { float y = vUv.y * 1.5 - abs(vUv.x) * -.35 + .2, k = fract(y * 1.5 - uTime * .9);
            c = vec3(1., .5, .24) * vOn.y * smoothstep(.62, .5, abs(vUv.x)) * smoothstep(.95, .7, abs(vUv.y)) * smoothstep(.5, .75, k) * smoothstep(1., .9, k) * .28; }
          else { float p = fract(uTime * .8); c = vec3(1., .66, .34) * vOn.y * (smoothstep(.08, 0., abs(d - (1. - p))) * p * .7 + glow(d, 7.) * .35); }
          gl_FragColor = emit(c * smoothstep(1., .9, max(abs(vUv.x), abs(vUv.y)) * step(.5, vOn.x)), PAL(uStar)); }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }))
    this.figure.material.side = THREE.DoubleSide // 指向左右两侧的箭头绕向相反
    this.figure.renderOrder = 0.5; this.scene.add(this.figure)

    this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), backdropMaterial())
    this.backdrop.frustumCulled = false; this.backdrop.renderOrder = 2 // 放在桌子之后画，被桌子挡住的像素不用算
    this.scene.add(this.backdrop)

    const streak = add(uvVert, 'varying vec2 vUv; void main() { T = uTurnK; float k = 1. - vUv.y; gl_FragColor = vec4(PAL(uTrail) * glow(vUv.x, 3.5) * k * k * .28, 0.); }')
    streak.side = THREE.DoubleSide
    this.trails = [new Trail(streak), new Trail(streak)]
    for (const t of this.trails) this.scene.add(t.mesh)

    // 流星：实心的头，从中间往外渐淡；尾巴从头里长出来，越往后越细。两样都转向镜头，从低处看也不会压扁
    const sky = new THREE.PlaneGeometry(4.2, 1.4), show = { value: 0 }
    this.meteor = new THREE.Mesh(sky, add(`varying vec2 vUv; void main() { vUv = uv;
        vec3 o = (modelMatrix * vec4(position.x, 0., 0., 1.)).xyz, along = modelMatrix[0].xyz;
        o += normalize(cross(along, cameraPosition - o)) * position.y * length(along); gl_Position = projectionMatrix * viewMatrix * vec4(o, 1.); }`, `varying vec2 vUv; uniform float uShow;
      void main() { T = uTurnK; float x = (vUv.x - .82) * 4.2, y = (vUv.y - .5) * 1.4, back = clamp(-x / 3.2, 0., 1.), w = mix(.11, .012, sqrt(back));
        float tail = (1. - smoothstep(-.08, .06, x)) * pow(1. - back, 2.2) * exp(-y * y / (w * w));
        gl_FragColor = vec4(PAL(uStar) * vec3(1., .86, .62) * tail * .5 * uShow, 0.); }`, { uShow: show }))
    const head = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), add(`varying vec2 vUv; void main() { vUv = uv;
        gl_Position = projectionMatrix * (viewMatrix * vec4(modelMatrix[3].xyz, 1.) + vec4(position.xy * length(modelMatrix[0].xyz), 0., 0.)); }`, `varying vec2 vUv; uniform float uShow;
      void main() { T = uTurnK; float d = length((vUv - .5) * 1.5);
        gl_FragColor = vec4(PAL(uStar) * ((1. - smoothstep(.05, .155, d)) * 1.1 + exp(-d * d * 24.) * .3 * vec3(1., .8, .52)) * (1. - smoothstep(.5, .75, d)) * uShow, 0.); }`, { uShow: show }))
    this.meteor.material.side = THREE.DoubleSide; head.position.x = 4.2 * 0.32; head.renderOrder = 4; head.frustumCulled = this.meteor.frustumCulled = false; this.meteor.add(head)
    this.meteor.renderOrder = 4; this.scene.add(this.meteor)

    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3).setUsage(THREE.DynamicDrawUsage))
    sg.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(SPARKS), 1).setUsage(THREE.DynamicDrawUsage))
    this.sparks = new THREE.Points(sg, add('attribute float aLife; varying float vL; uniform float uPx; void main() { vL = aLife; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = uPx * (1.5 + 4. * aLife) * step(.001, aLife); }',
      'varying float vL; void main() { T = uTurnK; float d = length(gl_PointCoord * 2. - 1.); gl_FragColor = vec4(PAL(uStar) * glow(d, 4.) * vL * .7, 0.); }', { uPx: { value: 1 } }))
    this.sparks.frustumCulled = false; this.sparks.renderOrder = 4; this.scene.add(this.sparks)

    const lampAt = [...TARGETS.map((t, i) => [t.x + (i < 3 ? 0.35 : -0.35), (t.y0 + t.y1) / 2]), ...LANES.map((l) => [l.x, l.y]), ...BUMPERS.map((b) => [b.x, b.y]), [2.6, 5.6], [6.6, 5.6], [HOME.x, HOME.y]]
    lampAt.forEach(([x, y], i) => {
      shared.uLamp.value[i]!.set(sx(x!), sz(y!), 0, i >= LAMP.bumper && i < LAMP.sling ? 0.7 : 1.1)
    })
    this.post = new Post(this.renderer, samples)
    this.setMirror(this.quality.mirror)
    await progress()
    await this.renderer.compileAsync(this.scene, this.camera)
    await progress()
  }

  setMirror(on: boolean) { this.mirrorGroup.visible = on; this.floor.material.uniforms.uReflect!.value = on ? 1 : 0 }

  resize(w: number, h: number, scale: number) {
    this.size = { w, h, scale }
    this.renderer.setPixelRatio(scale); this.renderer.setSize(w, h, false)
    this.post.resize(Math.round(w * scale), Math.round(h * scale))
    this.backdrop.material.uniforms.uRes!.value.set(w * scale, h * scale)
    this.sparks.material.uniforms.uPx!.value = scale * 1.4
    this.frame(w, h)
  }

  /** 手机竖屏俯视、撑满宽度；电脑横屏压低视角、撑满高度。 */
  private frame(w: number, h: number) {
    const c = this.camera, portrait = w / h < 0.8
    const tilt = (portrait ? 24 : 38) * Math.PI / 180
    c.aspect = w / h; c.fov = portrait ? 32 : 28; c.updateProjectionMatrix()
    // 上方留给分数，下方留给拇指
    const top = portrait ? 1 - Math.max(0.17, 150 / h) : 0.95, bottom = portrait ? -1 + Math.max(0.16, 130 / h) : -0.96
    const side = portrait ? 0.985 : 0.98
    const corners = [[-5.62, 0, -10.6], [5.62, 0, -10.6], [-5.62, 1, 4], [5.62, 1, 4], [-5.62, 0.6, 11.4], [5.62, 0.6, 11.4], [0, 1, -10.62]].map((p) => new THREE.Vector3(...(p as [number, number, number])))
    let dist = 45, z = 0
    const v = new THREE.Vector3()
    for (let i = 0; i < 24; i++) {
      c.position.set(0, Math.cos(tilt) * dist, z + Math.sin(tilt) * dist); c.lookAt(0, 0, z); c.updateMatrixWorld()
      let x1 = 0, y0 = 9, y1 = -9
      for (const p of corners) { v.copy(p).project(c); x1 = Math.max(x1, Math.abs(v.x)); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y) }
      dist *= Math.max(x1 / side, (y1 - y0) / (top - bottom)) ** 0.8
      z -= ((y1 + y0) / 2 - (top + bottom) / 2) * dist * 0.25
    }
    this.camBase.copy(c.position); this.camLook.set(0, 0, z)
  }

  /** 桌面坐标在屏幕上的位置。 */
  toScreen(x: number, y: number, h = 0.3) {
    const v = this.probe.set(sx(x), h, sz(y)).project(this.camera)
    return { x: (v.x + 1) / 2 * this.size.w, y: (1 - v.y) / 2 * this.size.h }
  }
  ballOnScreen(game: Game) { return this.toScreen(game.world.ball.x, game.world.ball.y, BALL_R) }

  /** 撞亮一颗星时，一串光点从撞击处飞到它在星图上的位置。 */
  private comet(x: number, y: number, to: { x: number; y: number }) {
    for (let i = 0; i < 22; i++) {
      const p = this.spark[this.sparkNext]!; this.sparkNext = (this.sparkNext + 1) % SPARKS
      const t = 0.45 + i * 0.016, j = () => (Math.random() - 0.5) * 0.18
      Object.assign(p, { x: sx(x) + j(), y: 0.35, z: sz(y) + j(), vx: (sx(to.x) - sx(x)) / t, vy: 0, vz: (sz(to.y) - sz(y)) / t, max: t, life: t, g: 0 })
    }
  }

  private burst(x: number, y: number, n: number, speed: number) {
    for (let i = 0; i < n; i++) {
      const p = this.spark[this.sparkNext]!; this.sparkNext = (this.sparkNext + 1) % SPARKS
      const a = Math.random() * 6.283, s = speed * (0.3 + Math.random())
      Object.assign(p, { x: sx(x), y: 0.4, z: sz(y), vx: Math.cos(a) * s, vy: (0.4 + Math.random()) * s * 0.8, vz: Math.sin(a) * s, max: 0.35 + Math.random() * 0.5, g: 14 }); p.life = p.max
    }
  }

  react(e: GameEvent) {
    const x = e.x ?? 0, y = e.y ?? 0, i = e.index ?? 0
    const shake = (k: number) => { if (!this.calm) this.kick.set((Math.random() - 0.5) * k, k) }
    if (e.type === 'bumper') { this.hits[LAMP.bumper + i] = 0.55; this.capDip[i] = 1; this.burst(x, y, 12, 5); shake(0.1) }
    else if (e.type === 'sling') { this.hits[LAMP.sling + i] = 0.5; this.burst(x, y, 6, 4); shake(0.06) }
    else if (e.type === 'star') { this.hits[LAMP.star + i] = 0.9; this.burst(x, y, 16, 5); this.comet(x, y, FIGURE[i]!); shake(0.1) }
    else if (e.type === 'star-again') { this.hits[LAMP.star + i] = 1; this.burst(x, y, 6, 3) }
    else if (e.type === 'kickback') { this.burst(x, y, 26, 7); shake(0.14) }
    else if (e.type === 'home') { this.burst(HOME.x, HOME.y, 70, 8); shake(0.2) }
    else if (e.type === 'night') { this.burst(HOME.x, HOME.y, 40, 9); shake(0.16) }
    else if (e.type === 'shot') { const p = power(e.speed); this.burst(x, y, 3 + Math.round(p * 4), 2 + p * 1.6); if (p > 0.45) shake(p * 0.06) } // 克制一点：几点火星，打得重才轻轻一沉
    else if (e.type === 'twin') { this.burst(x, y, 18, 6); shake(0.08) }
    else if (e.type === 'wish') { this.burst(x, y, 26, 6); shake(0.1); if (e.index !== undefined) { this.hits[LAMP.star + i] = 1; this.comet(x, y, FIGURE[i]!) } }
    else if (e.type === 'gate') this.burst(x, y, 6, 3)
    else if (e.type === 'aimed') { this.burst(x, y, 22, 5); shake(0.1) }
    else if (e.type === 'gift') this.burst(HOME.x + (i ? 1.6 : -1.6), HOME.y, 24, 6)
    else if (e.type === 'double') { for (const p of GATES) this.burst(p.x, p.y, 9, 4); shake(0.08) }
    else if (e.type === 'wall' && (e.speed ?? 0) > 22) this.burst(x, y, 4, 2.5)
  }

  update(game: Game, dt: number) {
    this.time += dt; const t = this.time, b = game.world.ball
    const bx = sx(b.x), bz = sz(b.y), lerp = (a: number, c: number, k: number) => a + (c - a) * (1 - Math.exp(-dt * k))
    if (this.lead && this.lead !== b) { this.slip.set(shared.uBall.value.x - bx, shared.uBall.value.z - bz); this.twinShow = 0 }
    this.lead = b; this.slip.multiplyScalar(Math.exp(-dt * 9)); if (this.slip.lengthSq() < 1e-4) this.slip.set(0, 0)
    const lx = bx + this.slip.x, lz = bz + this.slip.y // 光在哪里，平时就是球的位置
    shared.uTime.value = t
    const alive = b.y > 0.9 || b.x > 9.2
    shared.uBallPower.value = lerp(shared.uBallPower.value, game.phase === 'over' ? 0 : !alive ? 0.1 : game.phase === 'home' ? 1.05 : 1 + game.charge * 0.2, 8)
    shared.uBall.value.set(lx, 0.7, lz)
    castShadows(b.x + this.slip.x, b.y - this.slip.y, game.world.flippers); shadowTexture.needsUpdate = true

    const count = game.count, homing = game.phase === 'home'
    shared.uWake.value = lerp(shared.uWake.value, homing ? 1.1 : 0.16 + (count / 8) * 0.64, homing ? 2.5 : 1.6)
    const wave = shared.uWave.value; wave.x = sx(HOME.x); wave.y = sz(HOME.y)
    wave.z = homing ? game.homeTime * 6.5 : wave.z; wave.w = lerp(wave.w, homing ? 0.5 : 0, homing ? 12 : 2)
    this.turnTheme(game, homing)
    const fig = this.figure.material.uniforms, on = fig.uOn!.value as Float32Array, last = game.phase === 'live' ? game.last : -1, next = game.phase === 'live' && last < 0 ? game.next : -1
    for (let i = 0; i < LAMP_COUNT; i++) {
      this.hits[i] = this.hits[i]! * Math.exp(-dt * (i < 8 ? 3 : 7))
      const base = i < 8 ? (game.lit[i] ? 0.34 : i === last ? 0.1 + 0.1 * Math.sin(t * 5) : i === game.next && game.phase === 'live' ? 0.12 + 0.1 * Math.sin(t * 4.5) : 0) : i === LAMP.home ? (game.open ? 0.7 + 0.25 * Math.sin(t * 4) : homing ? 0.9 : 0) : 0.13
      shared.uLamp.value[i]!.z = base + this.hits[i]!
      on[i] = lerp(on[i]!, homing ? 1.4 : i < 8 ? (game.lit[i] ? 1 : 0) + this.hits[i]! * 0.5 : i === LAMP.home && game.open ? 1 : 0, 9)
    }
    fig.uGuide!.value = next >= 0 ? 0.4 : game.night === 1 && count < 3 ? 1 : 0.45 // 有一颗在闪时，别的箭头压暗，一眼看得出该打哪
    fig.uLast!.value = last
    fig.uNext!.value = next
    game.gates.forEach((ok, i) => { on[GATE + i] = lerp(on[GATE + i]!, ok ? 1 : 0, 12); on[AIMED + i] = lerp(on[AIMED + i]!, this.aiming && game.aim === i ? 1 : 0, 12) })
    on[DOUBLE] = game.doubleLeft / game.doubleTime
    const mark = last >= 0 ? last : next // 光圈标在最后一颗，或闪着的那颗上
    on[BEACON] = lerp(on[BEACON]!, mark < 0 ? 0 : last >= 0 ? 0.85 : 0.65, mark < 0 ? 12 : 4)
    if (mark >= 0) { const s = game.starAt(mark); fig.uBeacon!.value.set(sx(s.x), sz(s.y)) }
    this.buttons.forEach((m, i) => { m.position.x = shared.uLamp.value[LAMP.star + TARGETS.length + i]!.x = sx(game.world.sensors[i]!.x) })
    fig.uSlide!.value.set(game.world.sensors[0]!.x - LANES[0]!.x, game.world.sensors[1]!.x - LANES[1]!.x)
    game.kickbacks.forEach((ok, i) => { on[KICK + i] = lerp(on[KICK + i]!, ok ? 1 : 0, 6) })
    this.flippers.forEach((ms, i) => { for (const m of ms) m.rotation.y = game.world.flippers[i]!.angle })
    this.caps.forEach((ms, i) => { this.capDip[i] = lerp(this.capDip[i]!, 0, 14); for (const m of ms) { m.position.y = -0.13 * this.capDip[i]!; m.scale.setScalar(1 + 0.07 * this.capDip[i]!) } })
    for (const p of this.plungers) p.position.z = sz(LAUNCH.y - BALL_R) + game.charge * 0.75
    const lift = homing ? Math.sin(Math.min(1, game.homeTime / 1.2) * Math.PI * 0.5) * 1.1 : 0
    for (const m of this.balls) {
      m.position.set(bx, BALL_R + lift, bz + (game.phase === 'ready' ? game.charge * 0.75 : 0))
      m.rotation.x += (b.vy * -dt) / BALL_R; m.rotation.z -= (b.vx * dt) / BALL_R; m.visible = game.phase !== 'over'
    }
    this.showExtras(game, dt, t)
    this.corona.position.copy(this.balls[0]!.position); this.corona.quaternion.copy(this.camera.quaternion)
    this.corona.scale.setScalar(homing ? 1 + 0.8 * Math.sin((game.homeTime / 2.6) * Math.PI) : 1)

    const v = this.probe.set(lx, 0, lz).project(this.camera)
    this.backdrop.material.uniforms.uGlow!.value.set(v.x * this.camera.aspect, v.y)
    this.trails[0]!.draw(bx, bz, t, game.phase === 'live')
    this.drawSparks(dt)
    this.kick.multiplyScalar(Math.exp(-dt * 11))
    this.sway = lerp(this.sway, this.calm ? 0 : bx * 0.05, 2)
    const c = this.camera, push = homing && !this.calm ? Math.sin((game.homeTime / 2.6) * Math.PI) * 0.035 : 0
    c.position.copy(this.camBase).lerp(this.camLook, push)
    c.position.x += this.sway + this.kick.x * Math.cos(t * 70); c.position.z += this.kick.y * Math.sin(t * 60)
    c.lookAt(this.camLook.x + this.sway * 0.6, 0, this.camLook.z)
  }

  /** 归位时准备好下一夜的颜色，光环扫完再正式换过去。 */
  private turnTheme(game: Game, homing: boolean) {
    const k = homing ? Math.min(1, game.homeTime / 1.2) : 0
    if (homing && !this.turning) { loadTheme(1, game.night + 1); this.turning = true }
    if (!homing) { this.turning = false; const id = themeId(game.night); if (id !== this.shownTheme) { loadTheme(0, game.night); this.shownTheme = id } }
    palette.uTurn.value = homing ? 1 : 0; palette.uTurnK.value = k * k * (3 - 2 * k)
    shared.uLampColor.value.forEach((c, i) => { if (i >= LAMP_COUNT) return; const j = lampKind(i); c.copy(lampColors[0][j]!); if (homing) c.lerp(lampColors[1][j]!, palette.uTurnK.value) })
  }

  /** 双球夜的第二颗球，和流星。都不投影子，各借一盏小灯照亮周围；没有它们时那盏灯不算。 */
  private showExtras(game: Game, dt: number, t: number) {
    const b = game.world.balls[1], m = game.meteor, lamps = shared.uLamp.value
    this.twinShow += ((b ? 1 : 0) - this.twinShow) * (1 - Math.exp(-dt * 12))
    const show = this.twinShow > 0.02
    for (const o of this.twins) {
      o.visible = show; o.scale.setScalar(Math.max(0.01, this.twinShow))
      if (b) { o.position.set(sx(b.x), BALL_R, sz(b.y)); o.rotation.x += (b.vy * -dt) / BALL_R; o.rotation.z -= (b.vx * dt) / BALL_R }
    }
    const at = this.twins[0]!.position
    this.trails[1]!.draw(at.x, at.z, t, !!b)
    lamps[LAMP.twin]!.set(at.x, at.z, show ? this.twinShow * 0.55 : 0, 0.9)

    // 流星：慢慢亮起，快飞完时慢慢暗下去；被打中时留在原处三分之一秒淡掉，不会一帧里突然没了
    const f = this.flight
    if (m) Object.assign(f, { x: m.x, y: m.y, vx: m.vx, vy: m.vy, k: Math.min(1, (METEOR.seconds - m.left) / 0.6, m.left / 0.6) })
    else f.k = Math.max(0, f.k - dt / 0.35)
    const k = f.k * f.k * (3 - 2 * f.k)
    this.meteor.visible = k > 0
    if (k > 0) {
      this.meteor.position.set(sx(f.x), 0.55, sz(f.y)); this.meteor.rotation.y = Math.atan2(f.vy, f.vx)
      this.meteor.translateX(-4.2 * 0.32) // 头对准流星的位置
      if (m && !this.calm && Math.random() < dt * 8) this.burst(m.x, m.y, 1, 0.8)
    }
    this.meteor.material.uniforms.uShow!.value = k
    lamps[LAMP.meteor]!.set(sx(f.x), sz(f.y), k * 0.12, 0.9)
    const turn = palette.uTurnK.value, tint = (i: number, u: { value: THREE.Vector3[] }) => { const [p, q] = u.value; shared.uLampColor.value[i]!.setRGB(p!.x + (q!.x - p!.x) * turn, p!.y + (q!.y - p!.y) * turn, p!.z + (q!.z - p!.z) * turn) }
    tint(LAMP.twin, palette.uTrail); tint(LAMP.meteor, palette.uStar)
    shared.uExtra.value = show || k > 0
  }

  private drawSparks(dt: number) {
    this.sparks.visible = this.spark.some((p) => p.life > 0)
    if (!this.sparks.visible) return
    const g = this.sparks.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute, life = g.getAttribute('aLife') as THREE.BufferAttribute
    this.spark.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
        if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.4; p.vx *= 0.7; p.vz *= 0.7 }
      }
      pos.setXYZ(i, p.x, p.y, p.z); life.setX(i, Math.max(0, p.life / p.max))
    })
    pos.needsUpdate = life.needsUpdate = true
  }

  render() {
    this.renderer.info.reset()
    this.post.render(this.scene, this.camera, this.time, this.fade)
  }
}
