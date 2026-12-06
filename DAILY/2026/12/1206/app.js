// ---------------------------------------------------------------
//  above the cloud sea
//  雲海の上を飛ぶ旅客機。
//  雲は何枚もの平らな層を重ね、手前ほど速く流す（パララックス）。
//  色は数色だけに絞り、色の境目をノイズで揺らして切り絵のような面にする。
//
//  操作
//    マウスの上下 / 上下ドラッグ : 飛行機の高度を変える
//    クリック / タップ / p      : 配色の切り替え
//    space       : 一時停止
//    s           : GIF 保存（5 秒）
//    c           : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
let FLIGHT_SPEED = 1.0;   // 雲の流れる速さ（全体の倍率）
let FADE_SECONDS = 1.4;   // 配色を切り替えるときのフェード時間
let STEER_EASE   = 0.035; // 高度の追従のなめらかさ
// ----------------------------------------------------------------

// ---- 配色 -------------------------------------------------------
// ramp は雲の色（影 → 光）6 段。sunPos は太陽（月）の位置 [x(画面幅比), y]。
const PALETTES = [
  {
    name: '夕凪',
    skyTop: '#33407e', skyMid: '#c4676d', skyBot: '#f5b47c', sun: '#fff2cc',
    ramp: ['#9a7a92', '#c49aa3', '#e2b8ad', '#f4d2bb', '#fde6d1', '#fff8ee'],
    haze: '#f7cdb4', mount: '#5a4766',
    planeDark: '#2a1d2b', planeMid: '#553543', planeRim: '#ffcf9a',
    accent: '#ff4a3a', window: '#ffd9a0',
    sunPos: [0.78, 0.56], night: 0,
  },
  {
    name: '朝凪',
    skyTop: '#7aa4c7', skyMid: '#e6c3c9', skyBot: '#fbe8d0', sun: '#fffaf0',
    ramp: ['#a3abc8', '#c2c5dc', '#dcd9e8', '#eee8f0', '#f9f4f3', '#ffffff'],
    haze: '#f6e6e4', mount: '#77789a',
    planeDark: '#3a435e', planeMid: '#6a7795', planeRim: '#fff3e6',
    accent: '#ff6b6b', window: '#f6f0ff',
    sunPos: [0.12, 0.72], night: 0,
  },
  {
    name: '白昼',
    skyTop: '#2c6cb6', skyMid: '#66a4da', skyBot: '#c0e0f2', sun: '#ffffff',
    ramp: ['#a4b7cb', '#c0cede', '#d9e3ed', '#eaf1f6', '#f6f9fc', '#ffffff'],
    haze: '#e2eef6', mount: '#5f7593',
    planeDark: '#33414f', planeMid: '#8796a6', planeRim: '#ffffff',
    accent: '#ff3b30', window: '#2a3644',
    sunPos: [0.66, 0.90], night: 0,
  },
  {
    name: '紅霞',
    skyTop: '#2a1640', skyMid: '#7a2a5a', skyBot: '#e2535a', sun: '#ffe08a',
    ramp: ['#9a5c78', '#c07c88', '#de9e96', '#f3bfa4', '#ffdcbc', '#fff2e2'],
    haze: '#f0a08e', mount: '#4a2a4a',
    planeDark: '#1a0a1a', planeMid: '#3d1a33', planeRim: '#ffb36b',
    accent: '#ffe08a', window: '#ffcf7a',
    sunPos: [0.55, 0.50], night: 0,
  },
  {
    name: '月夜',
    skyTop: '#090f2c', skyMid: '#18224c', skyBot: '#37407a', sun: '#f3efdc',
    ramp: ['#3e4878', '#58639a', '#7884b8', '#9ba6d0', '#c0c9e8', '#e8edff'],
    haze: '#5a6496', mount: '#1a2044',
    planeDark: '#04071a', planeMid: '#161d3c', planeRim: '#c6d0ff',
    accent: '#ff3b3b', window: '#ffd27a',
    sunPos: [0.80, 0.80], night: 1,
  },
];

let paletteIndex = 0;
let fromPal = null;
let fadeStart = -1e9;
let paused = false;
let clock = 0;
let planeY = 0.6;
let targetY = 0.6;
let planeVel = 0;
let pressAt = null;
let sh;

// OpenProcessing は GLSL の関数宣言（戻り値なし + 関数名）を見つけると、
// Processing(Java) のスケッチだと判定してしまう。
// そこでシェーダーの中では戻り値なしの型を FN と書いておき、コンパイル直前に戻す。
const glsl = (src) => src.replace(/\bFN\b/g, ['vo', 'id'].join(''));

const VERT = glsl(`
precision highp float;
attribute vec3 aPosition;
FN main() {
  gl_Position = vec4(aPosition.xy * 2.0 - 1.0, 0.0, 1.0);
}
`);

const FRAG = glsl(`
precision highp float;

uniform vec2  uRes;
uniform float uTime;
uniform vec3  uPlane;    // x（画面幅比）, y, 機首の傾き
uniform float uPlaneS;   // 飛行機の大きさ
uniform vec3  uR0, uR1, uR2, uR3, uR4, uR5;
uniform vec3  uSkyTop, uSkyMid, uSkyBot, uSun, uHaze, uMount;
uniform vec3  uPlaneDark, uPlaneMid, uPlaneRim, uAccent, uWindow;
uniform vec2  uSunPos;
uniform float uNight;

#define HORIZON 0.45

float aspect;
float px;

// ---- noise ----------------------------------------------------
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise2(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}

const mat2 ROT2 = mat2(0.80, 0.60, -0.60, 0.80);

float fbm(vec2 p, int oct) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    s += a * noise2(p);
    w += a;
    p = ROT2 * p * 2.03;
    a *= 0.5;
  }
  return s / w;
}

// |2n-1| を重ねると、上が丸く谷が鋭い「積雲の頭」の輪郭になる
float ridge(vec2 p, int oct) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    s += a * abs(noise2(p) * 2.0 - 1.0);
    w += a;
    p = p * 2.07 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s / w;
}

// 色の境目を揺らすためのノイズ（切り絵の縁）
float jitter(vec2 p, float seed) {
  return (noise2(p * 46.0 + seed) - 0.5) * 0.09 + (noise2(p * 12.0 - seed) - 0.5) * 0.08;
}

// 0..1 の値を 6 色のどれかに割り当てる（中間色は作らない）
vec3 ramp(float v) {
  float k = floor(clamp(v, 0.0, 0.9999) * 6.0);
  vec3 c = uR0;
  if (k > 0.5) c = uR1;
  if (k > 1.5) c = uR2;
  if (k > 2.5) c = uR3;
  if (k > 3.5) c = uR4;
  if (k > 4.5) c = uR5;
  return c;
}

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}

// ---- 空 -------------------------------------------------------
// 星ひと層ぶん：セルごとに 1 つ、明るさと大きさの違う点を置く
float starLayer(vec2 p, float scale, float thr, float size, float seed) {
  vec2 g = p * scale;
  vec2 id = floor(g);
  float h = hash12(id + seed);
  if (h < thr) return 0.0;
  float b = (h - thr) / (1.0 - thr);
  vec2 o = vec2(hash12(id + seed + 3.1), hash12(id + seed + 7.7)) * 0.7 + 0.15;
  float d = length(fract(g) - o) / scale;
  float rad = max(size * (0.4 + 0.6 * b) / scale, px * 0.7);
  float tw = 0.65 + 0.35 * sin(uTime * (0.8 + h * 3.0) + h * 80.0);
  return smoothstep(rad + px, rad - px * 0.5, d) * (0.35 + 0.65 * b) * tw;
}

vec3 sky(vec2 p) {
  vec2 sp = vec2(uSunPos.x * aspect, uSunPos.y);

  // 空はなめらかなグラデーション
  float s = clamp((p.y - HORIZON) / (1.0 - HORIZON), 0.0, 1.0);
  s = pow(s, 0.8);
  vec3 c = s < 0.5 ? mix(uSkyBot, uSkyMid, s * 2.0) : mix(uSkyMid, uSkyTop, s * 2.0 - 1.0);

  if (uNight > 0.5) {
    float fade = smoothstep(HORIZON + 0.01, HORIZON + 0.22, p.y);

    // 天の川：斜めの帯に、もやと暗い筋
    vec2 mc = p - vec2(0.5 * aspect, 0.75);
    float across = dot(mc, normalize(vec2(-0.55, 1.0)));
    float band = exp(-pow(across / 0.16, 2.0));
    float dust = fbm(p * 5.0 + 2.0, 5);
    float lane = fbm(p * 9.0 + 8.0, 4);
    float mw = band * (0.55 + (dust - 0.5) * 1.6) - smoothstep(0.55, 0.75, lane) * band * 0.3;
    mw += (noise2(p * 50.0) - 0.5) * 0.06;
    c = mix(c, mix(c, uR5, 0.35), smoothstep(0.25, 0.7, mw) * 0.6 * fade);

    // 星：明るい星 / ふつうの星 / かすかな星。天の川の中は多めに
    float st = starLayer(p, 55.0, 0.965, 0.10, 1.0) * 1.2
             + starLayer(p, 120.0, 0.93 - band * 0.05, 0.09, 2.0)
             + starLayer(p, 240.0, 0.90 - band * 0.12, 0.10, 3.0) * 0.45;
    vec3 sc = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.9, 0.75), hash12(floor(p * 120.0)));
    c = mix(c, sc, clamp(st, 0.0, 1.0) * fade);

    // 流れ星：数秒に一度、斜めにすっと
    float per = 6.5;
    float k = floor(uTime / per);
    float lt = uTime - k * per;
    if (lt < 0.9) {
      vec2 st0 = vec2((0.15 + 0.7 * hash12(vec2(k, 1.0))) * aspect, 0.72 + 0.22 * hash12(vec2(k, 2.0)));
      vec2 dir = normalize(vec2(-0.8 - 0.4 * hash12(vec2(k, 3.0)), -0.45));
      vec2 head = st0 + dir * lt * 0.55;
      vec2 pa = p - head;
      float along = dot(pa, -dir);
      float side = abs(dot(pa, vec2(-dir.y, dir.x)));
      float len = 0.12 * min(lt * 4.0, 1.0);
      float tail = step(0.0, along) * step(along, len) * (1.0 - along / len);
      float life = sin(lt / 0.9 * 3.14159);
      c = mix(c, uSun, smoothstep(px * 1.5, 0.0, side) * tail * life);
    }
  }

  float d = length(p - sp);

  float R = 0.055;
  vec3 disc = uSun;
  if (uNight > 0.5) {
    // 月の模様（海とクレーター）も 2 段で
    vec2 lp = (p - sp) / R;
    float m = fbm(lp * 1.6 + 4.0, 4);
    disc = mix(uSun, uSun * vec3(0.78, 0.8, 0.86), step(0.56, m));
    disc = mix(disc, uSun * vec3(0.7, 0.72, 0.8), step(0.66, m));
  }
  c = mix(c, disc, smoothstep(R + px, R - px, d));
  return c;
}

// ---- 雲の層 ---------------------------------------------------
// 丸いこぶを並べた輪郭：セルごとに大きさの違う円を置き、その上端の最大をとる
float bumps(float x, float cell, float seed) {
  float id = floor(x / cell);
  float h = -1.0;
  for (int i = -2; i <= 2; i++) {
    float c = id + float(i);
    float r1 = hash12(vec2(c, seed));
    float r2 = hash12(vec2(c, seed + 17.0));
    float cx = (c + 0.5 + (r1 - 0.5) * 0.8) * cell;
    float rad = cell * mix(0.55, 1.15, r2);
    float cy = (r1 * r2 - 0.25) * cell * 0.9;
    float dx = x - cx;
    h = max(h, cy + sqrt(max(rad * rad - dx * dx, 0.0)) * 0.75 - rad * 0.75);
  }
  return h;
}

float layerTop(float x, float base, float amp, float freq, float seed, float tower) {
  float drift = uTime * 0.004;
  float cell = 0.55 / freq;
  float k = amp / (cell * 0.9);
  // ベースはゆるやかにうねる「面」
  float swell = (fbm(vec2(x * freq * 0.35, seed + drift * 2.0), 3) - 0.5) * amp * 2.2;
  // 面の表情になる、細かいさざ波
  float ripple = bumps(x + drift * 1.7, cell * 0.32, seed + 5.0) * k * 0.45;
  // 粒（もこもこ）は、ところどころに集まって現れる
  float m = smoothstep(0.45, 0.70, noise2(vec2(x * freq * 0.12, seed + 9.0)));
  float puff = max(bumps(x + drift, cell, seed), 0.0) * k * 1.5 * m;
  return base + swell + ripple + puff;
}

FN cloudLayer(inout vec3 col, vec2 p, float base, float amp, float freq,
                float speed, float fog, float seed, float tower) {
  float x = p.x + uTime * speed;
  float top = layerTop(x, base, amp, freq, seed, tower);
  top += (noise2(vec2(x * 90.0, p.y * 90.0) + seed) - 0.5) * 0.004; // ぎざぎざの縁
  float d = top - p.y;
  if (d < -px) return;
  float a = smoothstep(-px, px, d);

  // 輪郭の傾きから、太陽に向いた面を明るく
  float e = 0.004;
  float tl = layerTop(x - e, base, amp, freq, seed, tower);
  float tr = layerTop(x + e, base, amp, freq, seed, tower);
  vec2 n = normalize(vec2(-(tr - tl) / (2.0 * e), 1.0));
  vec2 L = normalize(vec2(uSunPos.x * aspect, uSunPos.y) - vec2(p.x, top));
  float lit = clamp(dot(n, L) * 0.7 + 0.3, 0.0, 1.0);

  float rim = 1.0 - smoothstep(0.0, 0.015 + amp * 0.3, d);
  // 面の上を横に流れる、うねりの陰影
  float body = fbm(vec2(x * freq * 0.9, p.y * freq * 7.0) + seed * 1.7 + uTime * 0.01, 4);
  float depth = smoothstep(0.0, amp * 1.7 + 0.04, d);

  // 基本は明るく、影は輪郭の下にやわらかく入るだけ
  float edgeHi = 1.0 - smoothstep(0.0, 0.004 + amp * 0.07, d);   // こぶの上端の明るい縁
  float v = 0.62 + 0.32 * rim * lit + 0.12 * edgeHi * lit + (body - 0.5) * 0.6
          - 0.38 * depth * (1.0 - 0.35 * lit);
  v += jitter(vec2(x, p.y), seed) * 0.8;
  vec3 c = mix(ramp(v), uHaze, fog);
  col = mix(col, c, a);
}

// ---- 山 -------------------------------------------------------
// 尖った稜線：|2n-1| を反転して二乗すると鋭い峰になる
float ridged(float x, float seed) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 5; i++) {
    float n = 1.0 - abs(noise2(vec2(x, seed + float(i) * 7.1)) * 2.0 - 1.0);
    s += a * n * n;
    w += a;
    x *= 2.1;
    a *= 0.5;
  }
  return s / w;
}

float mountainEnv(float x, float freq, float seed, float occ) {
  return smoothstep(occ, occ + 0.2, noise2(vec2(x * freq * 0.12, seed)));
}

float mountainTop(float x, float base, float amp, float freq, float seed, float occ) {
  return base + amp * mountainEnv(x, freq, seed, occ) * ridged(x * freq, seed + 1.0);
}

// 雲海から頭を出す山。すそは手前の雲に隠れ、霞に溶ける
FN mountain(inout vec3 col, vec2 p, float base, float amp, float freq,
              float speed, float fog, float seed, float occ) {
  float x = p.x + uTime * speed;
  float env = mountainEnv(x, freq, seed, occ);
  if (env <= 0.0) return;
  float h = base + amp * env * ridged(x * freq, seed + 1.0);
  float d = h - p.y;
  if (d < -px) return;
  // 山が消えかけの場所は、輪郭ごとそっと消す（縦縞を出さない）
  float a = smoothstep(-px, px, d) * smoothstep(0.0, 0.35, env);

  // 太陽に向いた斜面は少し明るく（2 段）
  // 斜面の向きは大きな傾きで見る。明るい面は稜線の近くにだけ、斜めに入る
  float e = 0.012;
  float xs = x + d * 0.6 * sign(uSunPos.x * aspect - p.x);
  float sl = (mountainTop(xs + e, base, amp, freq, seed, occ) - mountainTop(xs - e, base, amp, freq, seed, occ)) / (2.0 * e);
  vec2 n = normalize(vec2(-sl, 1.0));
  vec2 L = normalize(vec2(uSunPos.x * aspect, uSunPos.y) - vec2(p.x, h));
  float lit = step(0.62, dot(n, L) + jitter(vec2(x, p.y), seed) * 0.5)
            * (1.0 - smoothstep(amp * 0.12, amp * 0.4, d));
  vec3 c = mix(uMount, mix(uMount, uSun, 0.22), lit);

  c = mix(c, uHaze, fog);
  // すその霞
  float mist = 1.0 - smoothstep(base, base + amp * 0.5, p.y);
  c = mix(c, uHaze, mist * 0.65);
  col = mix(col, c, a);
}

// ---- 飛行機 ---------------------------------------------------
float sdCap(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

FN edge(vec2 p, vec2 a, vec2 b, inout float d, inout float s) {
  vec2 e = b - a, w = p - a;
  vec2 q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
  d = min(d, dot(q, q));
  bool c1 = p.y >= a.y, c2 = p.y < b.y, c3 = e.x * w.y > e.y * w.x;
  if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
}

float sdQuad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d4) {
  float d = dot(p - a, p - a), s = 1.0;
  edge(p, a, b, d, s);
  edge(p, b, c, d, s);
  edge(p, c, d4, d, s);
  edge(p, d4, a, d, s);
  return s * sqrt(d);
}

// 横から見た旅客機（機首が右）。全長およそ 1
float planeSDF(vec2 q) {
  float d = sdCap(q, vec2(-0.40, 0.0), vec2(0.36, 0.0), 0.050, 0.052);           // 胴体
  d = min(d, sdCap(q, vec2(0.36, 0.0), vec2(0.47, -0.012), 0.052, 0.018));       // 機首
  d = min(d, sdCap(q, vec2(-0.40, 0.0), vec2(-0.57, 0.034), 0.050, 0.010));      // 尾部
  d = min(d, sdQuad(q, vec2(-0.34, 0.04), vec2(-0.52, 0.03), vec2(-0.61, 0.215), vec2(-0.54, 0.215))); // 垂直尾翼
  d = min(d, sdQuad(q, vec2(-0.44, 0.03), vec2(-0.50, 0.018), vec2(-0.62, 0.05), vec2(-0.58, 0.058))); // 水平尾翼
  d = min(d, sdQuad(q, vec2(0.12, -0.02), vec2(-0.02, -0.032), vec2(-0.26, -0.078), vec2(-0.21, -0.078))); // 主翼
  d = min(d, sdCap(q, vec2(-0.03, -0.068), vec2(0.12, -0.062), 0.028, 0.033));   // エンジン
  return d;
}

FN drawPlane(inout vec3 col, vec2 p) {
  vec2 pos = vec2(uPlane.x * aspect, uPlane.y);
  float S = uPlaneS;
  float pitch = uPlane.z;
  vec2 q = rot(-pitch) * ((p - pos) / S);
  float pxl = px / S;
  float d = planeSDF(q);

  // 航空灯：尾翼の赤い明滅、主翼端の白いストロボ
  vec2 tailTip = rot(pitch) * vec2(-0.585, 0.215) * S + pos;
  vec2 wingTip = rot(pitch) * vec2(-0.235, -0.078) * S + pos;
  float beacon = pow(max(sin(uTime * 3.2), 0.0), 8.0);
  float strobe = step(0.93, fract(uTime * 0.8));
  vec3 glow = uAccent * beacon * (0.9 * smoothstep(0.012, 0.0, length(p - tailTip)) + 0.35 * exp(-pow(length(p - tailTip) / 0.025, 2.0)));
  glow += vec3(1.0) * strobe * (smoothstep(0.010, 0.0, length(p - wingTip)) + 0.5 * exp(-pow(length(p - wingTip) / 0.03, 2.0)));

  if (d < pxl * 2.0) {
    float a = smoothstep(pxl, -pxl, d);
    vec2 L = rot(-pitch) * normalize(vec2(uSunPos.x * aspect, uSunPos.y) - pos);
    // 太陽の方へ少しずらした点が機体の外なら、そこは光の当たる縁
    float litEdge = step(0.0, planeSDF(q + L * 0.016));
    vec3 c = q.y < -0.024 ? uPlaneDark : uPlaneMid;
    c = mix(c, uPlaneRim, litEdge);

    // 客室の窓
    if (abs(q.x) < 0.31 && abs(q.y - 0.012) < 0.012) {
      float wx = mod(q.x + 0.31, 0.03) - 0.015;
      float wd = length(vec2(wx, (q.y - 0.012) * 0.9)) - 0.0065;
      c = mix(c, uWindow, smoothstep(pxl, -pxl, wd) * 0.9);
    }
    // 操縦席の窓
    float ck = sdQuad(q, vec2(0.395, 0.016), vec2(0.385, 0.006), vec2(0.43, -0.004), vec2(0.445, 0.004));
    c = mix(c, uPlaneDark, smoothstep(pxl, -pxl, ck));

    col = mix(col, c, a);
  }
  col += glow;
}

// 飛行機雲：エンジンの後ろに伸び、遠いほど太く、ちぎれていく
FN contrail(inout vec3 col, vec2 p) {
  vec2 pos = vec2(uPlane.x * aspect, uPlane.y);
  float S = uPlaneS;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 ex = rot(uPlane.z) * (vec2(-0.05, -0.066 + fk * 0.03) * S) + pos;
    float dist = ex.x - p.x;
    if (dist < 0.0) continue;
    float xa = p.x + uTime * 0.25;  // 空気に置いていかれる
    float yc = ex.y + (noise2(vec2(xa * 3.0, fk * 5.0)) - 0.5) * dist * 0.06 + dist * 0.01;
    float w = 0.004 + dist * 0.022;
    float fade = 1.0 - smoothstep(0.2, 1.6, dist);
    float cov = (1.0 - abs(p.y - yc) / w) * fade;
    cov += (fbm(vec2(xa * 14.0, p.y * 40.0) + fk, 3) - 0.5) * smoothstep(0.0, 0.4, dist) * 1.2;
    float m1 = step(0.12, cov);
    float m2 = step(0.5, cov);
    vec3 cc = mix(mix(uR5, uSkyBot, 0.35), mix(uR5, uSun, 0.6), m2);
    col = mix(col, cc, m1 * (0.95 - fk * 0.35));
  }
}

// 飛行機のまわりを横切るちぎれ雲
// yOff: 飛行機からの高さのずれ / speed: 流れる速さ / seed: 形の種
FN wisps(inout vec3 col, vec2 p, float yOff, float width, float speed, float seed, float amount) {
  float x = p.x + uTime * speed;
  // 横方向にまばらな「群れ」として現れる
  float env = smoothstep(0.45, 0.75, noise2(vec2(x * 0.45, seed)));
  if (env <= 0.0) return;
  float band = exp(-pow((p.y - uPlane.y - yOff) / width, 2.0));
  // 横に引き伸ばした、細い筋状のちぎれ雲
  float dns = fbm(vec2(x * 2.4, p.y * 14.0) + seed * 3.7, 5) * band;
  float th = mix(1.0, 0.5, env) - jitter(vec2(x, p.y), seed + 21.0);
  float m1 = step(th, dns);
  float m2 = step(th + 0.08, dns);
  col = mix(col, mix(uR4, uR5, m2), m1 * amount);
}

FN main() {
  aspect = uRes.x / uRes.y;
  px = 1.0 / uRes.y;
  vec2 p = gl_FragCoord.xy / uRes.y;

  vec3 col = sky(p);

  // 奥から手前へ：地平線の雲海 → … → 手前の大きな雲
  // 地平線に近いほど、こぶは小さく平らに、霞に溶ける
  // 地平線の山並み（わりとよく見える）
  mountain(col, p, 0.432, 0.070, 2.2, 0.005, 0.36, 101.0, 0.32);
  cloudLayer(col, p, 0.452, 0.008, 22.0, 0.006, 0.75, 17.0, 0.0);
  cloudLayer(col, p, 0.446, 0.016, 13.0, 0.009, 0.60, 23.0, 0.0);
  cloudLayer(col, p, 0.432, 0.030, 8.0,  0.015, 0.45, 37.0, 0.0);
  // 中景の峰（ときどき）
  mountain(col, p, 0.400, 0.130, 1.6, 0.020, 0.24, 113.0, 0.48);
  cloudLayer(col, p, 0.405, 0.050, 5.0,  0.026, 0.30, 41.0, 0.0);
  // 近景の峰（まれに）
  mountain(col, p, 0.330, 0.190, 1.1, 0.035, 0.12, 127.0, 0.54);
  cloudLayer(col, p, 0.355, 0.075, 3.2,  0.045, 0.16, 53.0, 0.0);
  cloudLayer(col, p, 0.275, 0.105, 2.2,  0.080, 0.06, 59.0, 0.0);
  cloudLayer(col, p, 0.170, 0.130, 1.6,  0.140, 0.0,  67.0, 0.0);
  // 地平線のあたりにかかる霞
  float hz = smoothstep(HORIZON - 0.12, HORIZON, p.y) * (1.0 - smoothstep(HORIZON, HORIZON + 0.06, p.y));
  col = mix(col, uHaze, hz * 0.45);

  // 飛行機の後ろを流れる雲（機体には被らない）
  wisps(col, p, 0.035, 0.05, 0.45, 2.0, 0.55);
  wisps(col, p, -0.015, 0.04, 0.60, 6.0, 0.7);
  contrail(col, p);
  drawPlane(col, p);
  // 手前を流れる雲は、機体より下の高さだけ
  float below = 1.0 - smoothstep(uPlane.y - uPlaneS * 0.30, uPlane.y - uPlaneS * 0.18, p.y);
  vec3 fgw = col;
  wisps(fgw, p, -uPlaneS * 0.48, 0.035, 1.1, 9.0, 0.95);
  col = mix(col, fgw, below);

  cloudLayer(col, p, 0.060, 0.140, 1.15, 0.240, 0.0,  79.0, 0.0);

  // 紙の質感とビネット
  col *= 0.965 + 0.035 * fbm(gl_FragCoord.xy * 0.35, 2);
  col *= 0.97 + 0.03 * hash12(gl_FragCoord.xy);
  col += (hash12(gl_FragCoord.xy + 7.0) - 0.5) / 255.0; // グラデーションの縞を防ぐ
  vec2 q = gl_FragCoord.xy / uRes;
  col *= 0.82 + 0.18 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.25);

  gl_FragColor = vec4(col, 1.0);
}
`);

// ---- 配色の補間 -------------------------------------------------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lerpArr = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function paletteValues(pal) {
  return {
    ramp: pal.ramp.map(hex),
    skyTop: hex(pal.skyTop), skyMid: hex(pal.skyMid), skyBot: hex(pal.skyBot),
    sun: hex(pal.sun), haze: hex(pal.haze), mount: hex(pal.mount),
    planeDark: hex(pal.planeDark), planeMid: hex(pal.planeMid), planeRim: hex(pal.planeRim),
    accent: hex(pal.accent), window: hex(pal.window),
    sunPos: pal.sunPos.slice(), night: [pal.night],
  };
}

function currentPalette() {
  const to = paletteValues(PALETTES[paletteIndex]);
  const t = constrain((millis() - fadeStart) / (FADE_SECONDS * 1000), 0, 1);
  if (!fromPal || t >= 1) return to;
  const e = t * t * (3 - 2 * t);
  const out = {};
  for (const k in to) {
    out[k] = k === 'ramp'
      ? to.ramp.map((c, i) => lerpArr(fromPal.ramp[i], c, e))
      : lerpArr(fromPal[k], to[k], e);
  }
  return out;
}

function nextPalette() {
  fromPal = currentPalette();
  fadeStart = millis();
  paletteIndex = (paletteIndex + 1) % PALETTES.length;
}

// ---- p5 ------------------------------------------------------
// 動画（H.264）に変換するとき縦横が偶数でないと失敗するので、偶数に切り捨てる
const even = (v) => floor(v / 2) * 2;

function canvasSize() {
  // スマホなどの縦長画面は全面に、横長の画面は 16:9 で収める
  if (windowHeight > windowWidth || windowWidth < 700 || windowHeight < 500) {
    return [even(windowWidth), even(windowHeight)];
  }
  let w = windowWidth - 40;
  let h = windowHeight - 40;
  if (w / h > 16 / 9) w = (h * 16) / 9;
  else h = (w * 9) / 16;
  return [even(w), even(h)];
}

// 画面の縦横比に合わせて、飛行機の位置と大きさを決める
function planeLayout() {
  const aspect = width / height;
  const k = constrain((aspect - 0.6) / (1.5 - 0.6), 0, 1);
  return { x: lerp(0.56, 0.4, k), s: min(0.36, 0.68 * aspect) };
}

function setup() {
  const [w, h] = canvasSize();
  createCanvas(w, h, WEBGL);
  pixelDensity(min(2, displayDensity())); // 高精細なスマホで重くなりすぎないように
  noStroke();
  showHint();
  sh = createShader(VERT, FRAG);
}

function draw() {
  if (!paused) clock += (deltaTime / 1000) * FLIGHT_SPEED;

  // 高度：マウスに少し遅れてついていき、上昇・下降で機首が傾く
  const prev = planeY;
  planeY += (targetY - planeY) * STEER_EASE;
  planeVel = lerp(planeVel, (planeY - prev) * 60, 0.1);
  const bob = sin(clock * 0.6) * 0.006;
  const pitch = constrain(planeVel * 1.6, -0.18, 0.18) + sin(clock * 0.45) * 0.02;

  const P = currentPalette();
  shader(sh);
  sh.setUniform('uRes', [width * pixelDensity(), height * pixelDensity()]);
  sh.setUniform('uTime', clock);
  const PL = planeLayout();
  sh.setUniform('uPlane', [PL.x, planeY + bob, pitch]);
  sh.setUniform('uPlaneS', PL.s);
  P.ramp.forEach((c, i) => sh.setUniform(`uR${i}`, c));
  sh.setUniform('uSkyTop', P.skyTop);
  sh.setUniform('uSkyMid', P.skyMid);
  sh.setUniform('uSkyBot', P.skyBot);
  sh.setUniform('uSun', P.sun);
  sh.setUniform('uHaze', P.haze);
  sh.setUniform('uMount', P.mount);
  sh.setUniform('uPlaneDark', P.planeDark);
  sh.setUniform('uPlaneMid', P.planeMid);
  sh.setUniform('uPlaneRim', P.planeRim);
  sh.setUniform('uAccent', P.accent);
  sh.setUniform('uWindow', P.window);
  sh.setUniform('uSunPos', P.sunPos);
  sh.setUniform('uNight', P.night[0]);
  rect(0, 0, width, height);
}

function mouseMoved() {
  if (mouseX < 0 || mouseX > width || mouseY < 0 || mouseY > height) return;
  targetY = map(mouseY, 0, height, 0.82, 0.5, true);
}

function mousePressed() {
  pressAt = { x: mouseX, y: mouseY };
}

function mouseDragged() {
  mouseMoved();
}

function mouseReleased() {
  if (!pressAt) return;
  const inside = mouseX >= 0 && mouseX <= width && mouseY >= 0 && mouseY <= height;
  if (inside && dist(mouseX, mouseY, pressAt.x, pressAt.y) < 5) nextPalette();
  pressAt = null;
}

// ---- タッチ操作（スマホ）---------------------------------------
let touchFrom = null;

function touchStarted() {
  if (!touches.length) return;
  touchFrom = { x: touches[0].x, y: touches[0].y, moved: false };
  return false;
}

function touchMoved() {
  if (!touches.length || !touchFrom) return false;
  const t = touches[0];
  if (dist(t.x, t.y, touchFrom.x, touchFrom.y) > 8) touchFrom.moved = true;
  targetY = map(t.y, 0, height, 0.82, 0.5, true);
  return false;
}

function touchEnded() {
  if (touchFrom && !touchFrom.moved) nextPalette();
  touchFrom = null;
  return false;
}

// 最初の数秒だけ操作のヒントを出す
function showHint() {
  const touch = matchMedia('(pointer: coarse)').matches;
  const el = document.createElement('div');
  el.className = 'hint';
  el.textContent = touch ? 'タップで配色 ・ 上下ドラッグで高度' : 'クリックで配色 ・ マウスの上下で高度';
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('gone'), 4000);
}

function windowResized() {
  const [w, h] = canvasSize();
  resizeCanvas(w, h);
}

function keyPressed() {
  if (key === 'p') nextPalette();
  if (key === ' ') paused = !paused;

  if (key === 's') {
    saveGif(`mySketch-${round(new Date().getTime() / 100000)}`, 5);
  }

  if (key === 'c') {
    saveCanvas(`mySketch-${round(new Date().getTime() / 100000)}`, 'jpeg');
  }
}
