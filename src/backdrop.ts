// 桌子背后：绕北极转动的金线星轨，和托着桌子的描金海浪。
import * as THREE from 'three'
import { shared } from './shading'
import { palette, PALETTE_GLSL } from './theme'

export const backdropMaterial = () => new THREE.ShaderMaterial({
  uniforms: { ...palette, uWave: shared.uWave, uTime: shared.uTime, uWake: shared.uWake, uPower: shared.uBallPower, uRes: { value: new THREE.Vector2(1, 1) }, uGlow: { value: new THREE.Vector2() } },
  transparent: true, blending: THREE.NoBlending, depthWrite: false, // 归入透明队列，才会排在桌子后面画
  vertexShader: 'void main() { gl_Position = vec4(position.xy, .99999, 1.); }',
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform float uTime, uWake, uPower; uniform vec2 uRes, uGlow; uniform vec4 uWave;
    ${PALETTE_GLSL}
    float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    void main() {
      float px = 2. / uRes.y;
      vec2 p = (gl_FragCoord.xy / uRes * 2. - 1.) * vec2(uRes.x / uRes.y, 1.);
      T = uTurn * smoothstep(uWave.z * .15 + .3, uWave.z * .15 - .2, length(p));
      vec2 g = p - uGlow; float near = exp(-dot(g, g) * 1.6) * uPower;
      vec3 gold = PAL(uLineA), sea = PAL(uLineB);
      // 底色：上方黛青，下方透出一点漆红
      vec3 c = mix(PAL(uBottom), PAL(uTop), smoothstep(-1., .35, p.y));
      c += PAL(uHalo) * exp(-dot(p - vec2(0., .5), p - vec2(0., .5)) * .9);
      c += PAL(uKey) * near * .012;

      // 海浪：层层相叠的弧，越靠两侧越高
      float size = uRes.x > uRes.y ? .17 : .1;
      bool wet = false;
      vec2 u = vec2(p.x, p.y + 1.02) / size;
      if (p.y < -.3) for (int j = 0; j < 4; j++) {
        float row = ceil((u.y - 1.06) / .5) + float(j);
        float bob = sin(uTime * .5 + row * 1.7) * .05;
        float shift = mod(row, 2.) + sin(uTime * .16 + row) * .12;
        float col = floor((u.x - shift) / 2. + .5);
        vec2 o = vec2(col * 2. + shift, row * .5 + bob);
        float D = length(u - o), top = (o.y + 1.) * size;
        float here = (uRes.x > uRes.y ? .2 + .34 * smoothstep(.6, 1.9, abs(o.x * size)) : .19) + .05 * sin(col * 2.3);
        if (D > 1. || u.y < o.y - .06 || top > here || row < -2.) continue;
        float t = 1. - D, e = px / size;
        float l = 0.;
        for (int i = 0; i < 4; i++) { float q = (t - (.03 + float(i) * .19)) / e; l += exp(-q * q * (i == 0 ? .35 : 1.1)) * (i == 0 ? 1. : .42); }
        float shade = .35 + .65 * smoothstep(0., .5, D);
        c = mix(PAL(uWaveA), PAL(uWaveB), shade * smoothstep(0., here, top));
        c += mix(gold, sea, .25 + .3 * sin(col + row)) * l * (.085 + uWake * .14 + near * .12);
        wet = true; break;
      }
      // 星轨：被海浪盖住的地方不算
      vec2 d = p - vec2(0., .52); float r = length(d), a = atan(d.y, d.x) / 6.2831853;
      if (!wet) for (int k = 0; k < 2; k++) {
        float n = k == 0 ? 17. : 41., R = r * n, id = floor(R) + float(k) * 77.;
        float w = (fract(R) - .5) / (n * px), q = h1(id + 3.);
        float line = exp(-w * w * (k == 0 ? .7 : 1.6));
        float s = fract((a + uTime * .0016) * (1. + floor(h1(id) * 3.)) + q);
        float len = .25 + .5 * h1(id + 9.);
        float arc = smoothstep(0., len, s) * smoothstep(len + .004, len, s); // 头亮尾淡
        float amp = (k == 0 ? .2 : .1) * (.25 + pow(h1(id + 21.), 2.)) * (.5 + uWake * 1.6);
        c += mix(gold, sea, step(.62, h1(id + 5.))) * line * arc * arc * amp * smoothstep(.2, .7, r);
      }

      gl_FragColor = vec4(max(c, 0.), 1.);
    }`,
})
