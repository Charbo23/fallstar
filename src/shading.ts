// 所有表面共用的光照。球是唯一投影的灯，影子查一张一维角度图；其余是不投影的小灯。
import * as THREE from 'three'
import { palette, PALETTE_GLSL, SLOT_COUNT } from './theme'

export const LAMP_COUNT = 14 // 0-7 星，8-10 弹力柱，11-12 弹弓，13 归位处
export const LAMP = { star: 0, bumper: 8, sling: 11, home: 13, twin: 14, meteor: 15 }
const LAMP_MAX = LAMP_COUNT + 2 // 后两盏是第二颗球和流星，用得上时才算
/** 第 i 盏灯属于哪一类，和主题里 lamps 的顺序一致。 */
export const lampKind = (i: number) => (i < LAMP.bumper ? 0 : i < LAMP.sling ? 1 : i < LAMP.home ? 2 : 3)
export const SHADOW_SIZE = 1024

export const shadowData = new Float32Array(SHADOW_SIZE).fill(1e3)
export const shadowTexture = new THREE.DataTexture(shadowData, SHADOW_SIZE, 1, THREE.RedFormat, THREE.FloatType)
shadowTexture.wrapS = THREE.RepeatWrapping
shadowTexture.magFilter = shadowTexture.minFilter = THREE.NearestFilter

export const shared = {
  uBall: { value: new THREE.Vector3(0, 0.7, 0) },
  uBallPower: { value: 1 },
  uShadow: { value: shadowTexture },
  uLamp: { value: Array.from({ length: LAMP_MAX }, () => new THREE.Vector4()) }, // x, z, 亮度, 衰减
  uLampColor: { value: Array.from({ length: LAMP_MAX }, () => new THREE.Color()) },
  uExtra: { value: false }, // 后两盏这一帧算不算
  uTime: { value: 0 },
  ...palette,
  uWake: { value: 0 }, // 点亮的星越多，漆面越醒
  uWave: { value: new THREE.Vector4(-0.4, 1.4, 0, 0) }, // 归位光环：x, z, 半径, 强度
}

export const LIGHTING = /* glsl */ `
precision highp float;
precision highp sampler2D;
#define TAU 6.2831853
uniform vec3 uBall; uniform float uBallPower; uniform sampler2D uShadow;
uniform vec4 uLamp[${LAMP_MAX}]; uniform vec3 uLampColor[${LAMP_MAX}]; uniform bool uExtra;
uniform float uTime, uWake; uniform vec4 uWave;
${PALETTE_GLSL}
vec3 WARM, MOON;
// 归位光环扫过的地方换成下一夜的颜色
void turn(vec3 P) { T = uTurn * smoothstep(uWave.z + .2, uWave.z - 1.2, length(P.xz - uWave.xy)); WARM = PAL(uKey); MOON = PAL(uSky); }

float shadowAt(vec2 p, float bias) {
  vec2 d = p - uBall.xz; float dist = length(d); float a = atan(d.y, d.x) / TAU;
  float near = min(texture2D(uShadow, vec2(a, .5)).r, min(texture2D(uShadow, vec2(a + .005, .5)).r, texture2D(uShadow, vec2(a - .005, .5)).r));
  float spread = .0012 + .02 * clamp((dist - near) / max(near, .3), 0., 1.);
  float lit = 0.;
  for (int i = 0; i < SHADOW_TAPS; i++) {
    float o = (float(i) + .5) / float(SHADOW_TAPS) * 2. - 1.;
    lit += clamp((texture2D(uShadow, vec2(a + o * spread, .5)).r + bias - dist) * 8. + .5, 0., 1.);
  }
  return lit / float(SHADOW_TAPS);
}

// 贝壳的虹彩：颜色随光线和视线的夹角变化，每片朝向不同
vec3 pearl(float t) {
  vec3 c = .5 + .5 * cos(TAU * (vec3(.95, 1., 1.06) * t + vec3(.02, .36, .62)));
  vec3 shell = mix(vec3(.66, .76, .8), c * vec3(.9, 1.05, 1.12), .58);
  vec3 tint = mix(PAL(uShellA), PAL(uShellB), .5 + .5 * cos(TAU * t * 1.15));
  return mix(shell, tint, PAL(uShell));
}

float ggx(float nh, float rough) { float a = rough * rough, a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.1416 * d * d + 1e-5); }

vec3 shade(vec3 P, vec3 N, vec3 V, vec3 base, float metal, float rough, float nacre, float ao, float bias) {
  vec3 L = uBall - P; float d = length(L); L /= d;
  float fall = uBallPower * min(4.6 / (1. + d * d * .24), 1.4); // 近处封顶、远处放宽，光柔而匀
  float up = smoothstep(.6, 1., N.y);
  float nl = max(dot(N, L), 0.); nl = mix(nl, sqrt(nl), up); // 贴地光源在桌面上照得远一些
  float lit = shadowAt(P.xz, bias) * fall;
  vec3 H = normalize(L + V);
  vec3 F0 = mix(vec3(.045), base, metal);
  float spec = min(ggx(max(dot(N, H), 0.), rough), 10.) * .25;
  vec3 col = lit * WARM * (base * (1. - metal) * nl * DIFFUSE + F0 * (spec * nl + nl * .35 * metal));
  vec3 body = base * mix(1., .3, metal);
  // 远处的月光，让没被球照到的地方仍看得清形状
  vec3 M = normalize(vec3(-.35, .8, -.55));
  float moonSpec = ggx(max(dot(N, normalize(M + V)), 0.), max(rough, .25)) * .12;
  col += MOON * ao * (body * MOONLIGHT * (.2 + .5 * max(dot(N, M), 0.)) + F0 * moonSpec);
  // 环境反射：天顶一条冷光、地平线一圈暗，再加球那一侧的暖光
  vec3 R = reflect(-V, N);
  float strip = smoothstep(.35, .6, R.y) * smoothstep(.98, .7, R.y) + .5 * smoothstep(.86, .9, R.y);
  vec3 env = MOON * (strip * .9 + .08) + WARM * lit * .1 * (.4 + .6 * max(dot(R, L), 0.));
  col += F0 * env * ao * (1. - rough) * mix(.8, 1.5, metal);
  float glow = uWake * .08;
  #define LAMPS(from, to) for (int i = from; i < to; i++) { vec2 q = P.xz - uLamp[i].xy; float k = uLamp[i].z / (1. + dot(q, q) * uLamp[i].w); col += body * uLampColor[i] * k * ao * 1.5; glow += k * .22; }
  LAMPS(0, ${LAMP_COUNT})
  if (uExtra) { LAMPS(${LAMP_COUNT}, ${LAMP_MAX}) } // 循环次数写死，编译器才能展开；写成变量整帧会慢一两成
  float ring = length(P.xz - uWave.xy) - uWave.z;
  float wave = uWave.w * (exp(-ring * ring * 1.6) + .3 * step(ring, 0.));
  if (nacre > .06) {
    float a = nacre * 71.; vec3 T = normalize(N + vec3(sin(a), 0., cos(a)) * .34);
    float nh = max(dot(T, H), 0.);
    float hue = nacre * .42 + nh * 1.5 + dot(V, T) * .8;
    float flash = .1 + 3. * pow(nh, 12.);
    vec3 shell = pearl(hue);
    col = mix(col, shell * (lit * (.12 + flash * .4) * mix(vec3(1.), WARM, .3) + MOON * ao * .055 + glow), smoothstep(.06, .16, nacre));
    col += shell * wave * .9;
  }
  col += base * metal * (wave * 1.6 + glow * .5) + body * wave * .12;
  return col;
}
`

export function surfaceMaterial(taps: number, mirror: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared },
    defines: { SHADOW_TAPS: taps, DIFFUSE: '.8', MOONLIGHT: '1.', ...(mirror ? { MIRROR: 1 } : {}) },
    vertexShader: /* glsl */ `
      attribute float aSlot; attribute vec4 aMat; // 金属度、粗糙度、贝壳片编号、对应的灯
      varying vec3 vP, vN; varying vec4 vMat; flat varying float vSlot;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.);
        vN = normalize(mat3(modelMatrix) * normal); vP = w.xyz;
        #ifdef MIRROR
        vP.y = -vP.y; vN.y = -vN.y;
        #endif
        vSlot = aSlot; vMat = aMat;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: LIGHTING + /* glsl */ `
      varying vec3 vP, vN; varying vec4 vMat; flat varying float vSlot;
      void main() {
        turn(vP); int slot = int(vSlot + .5);
        vec3 vColor = mix(uSlot[slot], uSlot[slot + ${SLOT_COUNT}], T);
        vec3 cam = cameraPosition;
        #ifdef MIRROR
        cam.y = -cam.y; if (vP.y < 0.) discard;
        #endif
        vec3 N = normalize(vN), V = normalize(cam - vP);
        float nacre = N.y > .6 ? vMat.z : 0.;
        float ao = mix(.35, 1., smoothstep(0., .7, vP.y));
        vec3 col = shade(vP, N, V, vColor, vMat.x, vMat.y, nacre, ao, .45);
        int id = int(vMat.w + .5) - 1;
        if (id >= 0) col += uLampColor[id] * uLamp[id].z * (nacre > .06 ? pearl(nacre * .42 + .5) * .9 : vec3(.26));
        float rim = pow(1. - max(dot(N, V), 0.), 4.);
        col += MOON * rim * .09 * ao;
        gl_FragColor = vec4(col, 1.);
      }`,
  })
}

export function floorMaterial(map: THREE.Texture, taps: number) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uMap: { value: map }, uReflect: { value: 1 } },
    defines: { SHADOW_TAPS: taps, DIFFUSE: '1.9', MOONLIGHT: 'PAL(uAmbient)' },
    // 漆面是镜子：倒影先画在桌面下方，桌面按反射率透出来
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, transparent: true,
    vertexShader: /* glsl */ `
      varying vec3 vP; varying vec2 vUv;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: LIGHTING + /* glsl */ `
      varying vec3 vP; varying vec2 vUv; uniform sampler2D uMap; uniform float uReflect;
      void main() {
        if (vP.z < -5. && length(vP.xz + vec2(0., 5.)) > 5.03) discard; // 拱顶以外不画
        turn(vP);
        vec3 t = texture2D(uMap, vUv).rgb; // 金线、贝壳、环境遮蔽
        vec3 V = normalize(cameraPosition - vP);
        float gold = smoothstep(.25, .7, t.r);
        vec3 N = normalize(vec3(sin(vP.x * 2.1 + sin(vP.z * 1.3)) * .006, 1., cos(vP.z * 1.7) * .006));
        vec3 base = mix(PAL(uFloor), PAL(uLine), gold);
        vec3 col = shade(vP, N, V, base, gold, mix(.2, .34, gold), t.g * (1. - gold), t.b, .02);
        float f = .1 + .9 * pow(1. - max(V.y, 0.), 5.);
        gl_FragColor = vec4(col, f * 1.6 * uReflect * (1. - .5 * max(gold, step(.1, t.g))));
      }`,
  })
}
