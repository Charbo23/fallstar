// 高动态画面 → 逐级缩小再放大的泛光 → 色调映射、暗角、颗粒。
import * as THREE from 'three'

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'
const pass = (frag: string, uniforms: Record<string, THREE.IUniform>, blend = false) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader: 'precision highp float; varying vec2 vUv;' + frag, uniforms, depthTest: false, depthWrite: false,
  ...(blend ? { blending: THREE.AdditiveBlending, transparent: true } : {}),
})

export class Post {
  private main: THREE.WebGLRenderTarget
  private mips: THREE.WebGLRenderTarget[] = []
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private scene = new THREE.Scene()
  private cam = new THREE.Camera()
  private down = pass(`uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst;
    vec3 s(vec2 o) { vec3 c = texture2D(uTex, vUv + o * uPx).rgb; if (uFirst > .5) { float l = max(c.r, max(c.g, c.b)); c = min(c, vec3(24.)) * smoothstep(1., 2.8, l); } return c; }
    void main() { gl_FragColor = vec4((s(vec2(0.)) * 4. + s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.))) / 8., 1.); }`,
    { uTex: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } })
  private up = pass(`uniform sampler2D uTex; uniform vec2 uPx; uniform float uGain;
    vec3 s(float x, float y) { return texture2D(uTex, vUv + vec2(x, y) * uPx).rgb; }
    void main() { gl_FragColor = vec4((s(-1., 0.) + s(1., 0.) + s(0., 1.) + s(0., -1.) + 2. * (s(-.5, .5) + s(.5, .5) + s(.5, -.5) + s(-.5, -.5))) / 12. * uGain, 1.); }`,
    { uTex: { value: null }, uPx: { value: new THREE.Vector2() }, uGain: { value: 0.85 } }, true)
  private final = pass(`uniform sampler2D uTex, uBloom; uniform float uTime, uFade; uniform vec2 uAspect;
    vec3 aces(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 c = texture2D(uTex, vUv).rgb + texture2D(uBloom, vUv).rgb * .1;
      vec2 q = (vUv - .5) * uAspect; c *= 1. - .45 * smoothstep(.25, 1.1, length(q));
      // 按最亮的通道压缩，亮处仍是金色而不是冲成白色；再整体封顶，最亮约为屏幕的八成
      c *= 1.36 * uFade; float m = max(max(c.r, max(c.g, c.b)), 1e-4);
      c = mix(c / m * aces(vec3(m)).x, aces(c), .16) * .7;
      c = pow(c, vec3(1. / 2.2));
      c += (hash(gl_FragCoord.xy + fract(uTime) * 91.) - .5) / 90.;
      gl_FragColor = vec4(c, 1.);
    }`, { uTex: { value: null }, uBloom: { value: null }, uTime: { value: 0 }, uFade: { value: 0 }, uAspect: { value: new THREE.Vector2(1, 1) } })

  constructor(private renderer: THREE.WebGLRenderer, samples: number) {
    const gl = renderer.getContext()
    const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    const type = half ? THREE.HalfFloatType : THREE.UnsignedByteType
    this.main = new THREE.WebGLRenderTarget(4, 4, { type, samples, depthBuffer: true })
    for (let i = 0; i < 5; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false }))
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }

  resize(w: number, h: number) {
    this.main.setSize(w, h)
    // 泛光第一级固定在较低分辨率，高分屏上不多花钱
    let k = Math.max(2, Math.round(Math.max(w, h) / 640))
    for (const m of this.mips) { m.setSize(Math.max(2, Math.round(w / k)), Math.max(2, Math.round(h / k))); k *= 2 }
    this.final.uniforms.uAspect!.value.set(w > h ? 1.15 : 0.9, w > h ? 1 : 1.15)
  }

  private draw(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat
    this.renderer.setRenderTarget(target)
    this.renderer.render(this.scene, this.cam)
  }

  render(scene: THREE.Scene, camera: THREE.Camera, time: number, fade: number) {
    const r = this.renderer
    r.autoClear = true; r.setRenderTarget(this.main); r.render(scene, camera)
    r.autoClear = false
    let src = this.main
    for (const [i, m] of this.mips.entries()) {
      const u = this.down.uniforms
      u.uTex!.value = src.texture; u.uPx!.value.set(0.5 / m.width, 0.5 / m.height); u.uFirst!.value = i ? 0 : 1
      this.draw(this.down, m); src = m
    }
    for (let i = this.mips.length - 1; i > 0; i--) {
      const from = this.mips[i]!, u = this.up.uniforms
      u.uTex!.value = from.texture; u.uPx!.value.set(1 / from.width, 1 / from.height)
      this.draw(this.up, this.mips[i - 1]!)
    }
    const u = this.final.uniforms
    u.uTex!.value = this.main.texture; u.uBloom!.value = this.mips[0]!.texture
    u.uTime!.value = time; u.uFade!.value = fade;
    this.draw(this.final, null)
  }
}
