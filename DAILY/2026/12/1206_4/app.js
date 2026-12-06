// ---------------------------------------------------------------
//  planetrise
//  雲海の地平線から、空の半分を覆う惑星が昇っている。
//  日が沈むと、地球の影が惑星の表面をせり上がっていく。
//  影の縁には、地平線の雲海が落とす影の筋と、夕焼けの赤い帯。
//  太陽が沈んだあとも、まだ光を浴びている惑星が雲海を照らす。
//  惑星が影にすっぽり入ると、地球の大気を抜けた光だけで赤銅色に光る。
//
//  操作
//    ゲージ     : 太陽の高さ（左 = 日暮れ前 / 右 = 夜）
//    ▶ / t     : 日暮れと夜をゆっくり行き来する
//    クリック / p : 惑星の色を切り替える
//    q         : 画質切り替え（重いときは低画質に）
//    s         : GIF 保存（5 秒）
//    c         : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
let START_DUSK    = 0.5;   // 起動時のゲージの位置（0 = 日暮れ前 / 1 = 夜）
let SWEEP_SECONDS = 90;    // ▶ 再生時、一往復する秒数
let COVERAGE      = 0.62;  // 雲の量
let FLIGHT_SPEED  = 0.6;   // 雲の上を進む速さ
let PLANET_SIZE   = 0.40;  // 惑星の見かけの半径（ラジアン）
let PLANETSHINE   = 1.0;   // 惑星が雲海を照らす強さ
let RES_SCALES    = [0.5, 0.75, 1.0]; // q で巡回する内部解像度
// ----------------------------------------------------------------

// 惑星の色（sRGB）。縞の 4 色、大気の縁の色、環の色
const PLANETS = [
  {
    name: '琥珀',
    bands: ['#d9a066', '#a8683a', '#f2ddb6', '#6e3f24'],
    atmos: '#ffc890',
    ring: '#e8d2b0',
  },
  {
    name: '翡翠',
    bands: ['#6fb8b0', '#2f7488', '#cfe8dc', '#1c4258'],
    atmos: '#8fe0ff',
    ring: '#c6e0dc',
  },
  {
    name: '珊瑚',
    bands: ['#f0907c', '#b04c5a', '#fbd8c4', '#6a2a48'],
    atmos: '#ffa0a0',
    ring: '#f2cfc4',
  },
  {
    name: '藍',
    bands: ['#5a72d8', '#2a3a8c', '#c4d0f8', '#151c58'],
    atmos: '#90a8ff',
    ring: '#c8d0ee',
  },
];

// 空の色（リニア値）。太陽の高さで移り変わる
const SKY = {
  night:    { z: [0.003, 0.007, 0.022], h: [0.012, 0.020, 0.045] },
  twilight: { z: [0.030, 0.060, 0.180], h: [0.300, 0.240, 0.330] },
  dusk:     { z: [0.060, 0.090, 0.260], h: [0.700, 0.420, 0.380] },
  golden:   { z: [0.090, 0.190, 0.460], h: [0.900, 0.640, 0.460] },
  day:      { z: [0.110, 0.280, 0.700], h: [0.660, 0.800, 0.960] },
};
const SKY_KEYS = [
  [-1.0, 'night'], [-0.28, 'night'], [-0.12, 'twilight'], [0.0, 'dusk'],
  [0.12, 'golden'], [0.35, 'day'], [1.0, 'day'],
];

// 太陽は右うしろ。惑星はほぼ正面
const SUN_AZ = Math.PI - 0.38;
const PLANET_DIR = [0.1, -0.08, 1.0];
const RE = 14.0;   // 影を落とす地球の半径（作品用の尺度）
const PD = 20.0;   // 惑星までの距離（同じ尺度）

let gfx;
let cloudShader;
let cnv;
let resIndex = 0;
let dusk = START_DUSK;
let planetIndex = 0;
let planetFrom = null;
let planetFade = -1e9;
let playing = false;
let playPhase = 0;
let ui = {};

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
uniform vec3  uSunDir;
uniform vec3  uSunCol;     // 雲海に届く太陽の光（沈むと 0）
uniform vec3  uZenith;
uniform vec3  uHorizon;
uniform float uBelt;       // 地球の影の帯と、その上の薄紅の帯
uniform float uStars;
uniform float uExposure;
uniform float uCoverage;
uniform float uSpeed;
uniform vec3  uPlanetDir;
uniform float uPlanetR;
uniform vec3  uPLDir;      // 惑星の光が雲海に届く向き
uniform vec3  uPLCol;      // 惑星の光の色 × 強さ
uniform vec3  uB0;
uniform vec3  uB1;
uniform vec3  uB2;
uniform vec3  uB3;
uniform vec3  uAtmos;
uniform vec3  uRingCol;

#define CLOUD_BOT   0.0
#define CLOUD_TOP   4.0
#define OCEAN_Y   -14.0
#define MAX_DIST  170.0
#define EXTINCTION  3.2
#define RE   14.0
#define PD   20.0

vec3 sunDir;   // lightMarch が見る光源の方向（その都度入れ替える）

// ---- noise ----------------------------------------------------
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i + vec3(0,0,0)), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}

float noise2(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1,0)), f.x),
             mix(hash12(i + vec2(0,1)), hash12(i + vec2(1,1)), f.x), f.y);
}

const mat3 ROT = mat3( 0.00,  0.80,  0.60,
                      -0.80,  0.36, -0.48,
                      -0.60, -0.48,  0.64);
const mat2 ROT2 = mat2(0.80, 0.60, -0.60, 0.80);

float fbm3(vec3 p, int oct) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    s += a * noise3(p);
    w += a;
    p = ROT * p * 2.03;
    a *= 0.5;
  }
  return s / w;
}

float fbm2(vec2 p, int oct) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    s += a * noise2(p);
    w += a;
    p = ROT2 * p * 2.07;
    a *= 0.5;
  }
  return s / w;
}

// ---- 雲のかたち -----------------------------------------------
// 雲は「粒（パフ）」の集まりとして作る。
// 大・中・小の楕円体をセルごとにばら撒き、なめらかに結合する。
// どこに粒が集まるかは、大きなスケールの「群れ」の場で決める。

vec4 hash42(vec2 p) {
  vec4 p4 = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}

// 群れの濃さ（0 = 粒がまばら / 1 = 粒が密集して大きな塊になる）
float coverage(vec2 xz, int oct) {
  float c = fbm2(xz * 0.03 + vec2(13.1, 7.7), oct);
  return clamp((c - 0.5) * 2.6 + (uCoverage - 0.5) * 1.6 + 0.5, 0.0, 1.0);
}

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

// 一階層ぶんの粒。戻り値は雲の表面までのおおよその距離
float puffLayer(vec3 p, float cell, float seed, float prob,
                vec2 rxR, vec2 ryR, vec2 cyR, float k) {
  vec2 id = floor(p.xz / cell);
  float d = 1e3;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cid = id + vec2(float(i), float(j));
      vec4 h = hash42(cid + seed);
      // 群れが薄い場所では、粒は消えるのではなく小さくなっていく
      float s = smoothstep(h.w - 0.12, h.w + 0.12, prob);
      if (s <= 0.0) continue;
      vec2 cxz = (cid + 0.2 + 0.6 * h.xy) * cell;
      float h2 = fract(h.z * 7.13 + h.x * 3.1);
      float h3 = fract(h.y * 5.31 + h.w * 2.7);
      float sz = 0.35 + 0.65 * s;
      float rx = mix(rxR.x, rxR.y, h.z) * cell * sz;
      float ry = mix(ryR.x, ryR.y, h2) * sz;
      float cy = mix(cyR.x, cyR.y, h3 * h3);
      vec3 q = p - vec3(cxz.x, cy, cxz.y);
      // 底は平たく、上はふくらむ
      float ryy = q.y > 0.0 ? ry : ry * 0.45;
      q /= vec3(rx, ryy, rx);
      float e = (length(q) - 1.0) * min(rx, ryy);
      d = smin(d, e, k);
    }
  }
  return d;
}

// 粒の集まり全体の距離場。lod = true で小さな粒まで含める
float cloudSDF(vec3 p, float cov, bool lod) {
  float pBig = smoothstep(0.45, 0.9, cov) * 0.85;   // 大きな塊は密な場所にだけ
  float pMid = 0.18 + 0.75 * cov;
  float pSml = 0.32 + 0.6 * cov;                     // 小さな粒はどこにでも少し
  float d = puffLayer(p, 11.0, 1.7, pBig, vec2(0.40, 0.65), vec2(1.6, 2.7), vec2(0.6, 1.0), 2.4);
  d = smin(d, puffLayer(p, 4.6, 7.3, pMid, vec2(0.36, 0.60), vec2(0.9, 1.6), vec2(0.4, 1.3), 1.2), 1.2);
  if (lod) {
    d = smin(d, puffLayer(p, 2.3, 3.9, pSml, vec2(0.30, 0.52), vec2(0.45, 0.85), vec2(0.35, 1.9), 0.5), 0.5);
  }
  return d;
}

#define NOISE_AMP 0.55

// 距離場から密度へ。表面をノイズでうねらせ、縁を丸いこぶ状に削る
float densityFromSDF(vec3 p, float sdf, bool detail) {
  float y01 = (p.y - CLOUD_BOT) / (CLOUD_TOP - CLOUD_BOT);
  if (y01 < 0.0 || y01 > 1.0) return 0.0;
  vec3 drift = vec3(uTime * 0.02, -uTime * 0.03, 0.0);
  float n = fbm3(p * 0.34 + drift, detail ? 3 : 2);
  float d = -sdf + (n - 0.5) * 2.0 * NOISE_AMP;
  if (d <= 0.0) return 0.0;
  if (detail) {
    float dn = fbm3(p * 0.95 + vec3(0.0, uTime * 0.05, uTime * 0.03), 2);
    float bl = 1.0 - abs(dn * 2.0 - 1.0);
    d -= (1.0 - bl) * 0.38 * (1.0 - smoothstep(0.0, 0.55, d));
    if (d <= 0.0) return 0.0;
  }
  d *= smoothstep(0.0, 0.08, y01);
  return clamp(d * 1.7, 0.0, 1.0);
}

float hg(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159 * pow(1.0 + g2 - 2.0 * g * c, 1.5));
}

// 光源の方向へ進み、雲の層を抜けるまでの光学的厚み
float lightMarch(vec3 p, float cov) {
  float od = 0.0;
  float stepL = 0.14;
  for (int i = 0; i < 6; i++) {
    p += sunDir * stepL;
    if (p.y > CLOUD_TOP || p.y < CLOUD_BOT) break;
    float s = cloudSDF(p, cov, false);
    if (s < NOISE_AMP) od += densityFromSDF(p, s, false) * stepL;
    stepL *= 1.55;
  }
  return od;
}

// ---- 地球の影 -------------------------------------------------
// 太陽と反対側へ伸びる地球の影（円柱）に入っているか。1 = 日なた / 0 = 影。
// 影の縁は、地平線の雲海の起伏で筋状にぎざぎざになる。
// red は、日なたでも縁に近いほど大きく、夕焼けの赤い光を受ける度合い
float earthShadow(vec3 P, out float red) {
  red = 0.0;
  vec3 ax = -uSunDir;
  vec3 q = P - vec3(0.0, -RE, 0.0);
  float al = dot(q, ax);
  if (al < 0.0) return 1.0;
  vec3 pv = q - ax * al;
  float pr = length(pv);
  vec3 u = normalize(cross(ax, vec3(0.0, 1.0, 0.0)));
  vec3 v = cross(ax, u);
  float th = atan(dot(pv, v), dot(pv, u));
  // 雲の頂の高さの揺らぎ（角度ごと）。遠い影ほど筋がぼやける
  float n = noise2(vec2(th * 45.0, 1.3)) * 0.6 + noise2(vec2(th * 150.0, 7.1)) * 0.4;
  float rEff = RE * (1.0 + 0.04 * (n - 0.5)) + 0.12;
  // 雲の頂が落とす影の筋は、縁から日なたの側へ長く伸びる
  float ray = smoothstep(0.5, 0.8, noise2(vec2(th * 90.0, 4.2)));
  float rayK = ray * (1.0 - smoothstep(rEff, rEff + 3.5, pr)) * 0.55;
  red = 1.0 - smoothstep(rEff, rEff + 2.4, pr);
  return smoothstep(rEff - 0.08, rEff + 0.3, pr) * (1.0 - rayK);
}

// ---- 惑星 -----------------------------------------------------
vec3 pAxis() { return normalize(vec3(-0.35, 1.0, 0.25)); }

// 環の濃さ（r は惑星の半径を 1 とした距離）
float ringDensity(float r) {
  if (r < 1.35 || r > 1.95) return 0.0;
  float d = smoothstep(1.35, 1.42, r) * smoothstep(1.95, 1.86, r);
  d *= 0.4 + 0.6 * noise2(vec2(r * 30.0, 0.5));
  d *= 0.75 + 0.25 * noise2(vec2(r * 70.0, 2.5));
  d *= smoothstep(0.012, 0.035, abs(r - 1.66));   // 環の隙間
  return d * 0.6;
}

// 惑星に当たる太陽の光（大気の外なので白い）。影の縁では赤く、影の中では赤銅色
vec3 planetLight(vec3 P) {
  float red;
  float lit = earthShadow(P, red);
  vec3 sunW = vec3(1.0, 0.96, 0.9) * 2.4;
  vec3 dusky = mix(sunW, vec3(1.0, 0.36, 0.16) * 2.0, red * red);
  vec3 copper = vec3(0.42, 0.10, 0.04) * 0.06;
  return mix(copper, dusky, lit);
}

vec3 bandColor(vec3 N) {
  vec3 A = pAxis();
  // 自転：軸のまわりにゆっくり回す
  float a = uTime * 0.012;
  vec3 Nr = N * cos(a) + cross(A, N) * sin(a) + A * dot(A, N) * (1.0 - cos(a));
  float lat = dot(Nr, A);
  float w = (fbm3(Nr * 2.2, 4) - 0.5) * 1.5 + (fbm3(Nr * 7.0 + 3.0, 3) - 0.5) * 0.3;
  float k = lat * 6.5 + w;
  vec3 c = mix(uB0, uB1, smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(k * 2.0)));
  c = mix(c, uB2, smoothstep(0.55, 0.92, 0.5 + 0.5 * sin(k * 3.1 + 1.3)) * 0.8);
  c = mix(c, uB3, smoothstep(0.62, 0.95, 0.5 + 0.5 * sin(k * 1.3 + 2.0)) * 0.7);
  // 大きな渦
  vec3 sp = normalize(vec3(0.55, -0.25, -0.8));
  float sd = length((Nr - sp) * vec3(1.0, 2.2, 1.0));
  c = mix(c, uB2 * 1.05, smoothstep(0.2, 0.1, sd) * 0.8);
  c = mix(c, uB3, smoothstep(0.08, 0.0, abs(sd - 0.16)) * 0.5);
  return c;
}

// 惑星と環。rgb = 色、a = 覆う割合
vec4 planet(vec3 rd) {
  vec3 C = uPlanetDir * PD;
  float R = PD * sin(uPlanetR);
  vec3 A = pAxis();
  float b = dot(rd, C);
  float d2 = dot(C, C) - b * b;
  float dp = sqrt(max(d2, 0.0));
  float aa = PD * 0.0018;

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float tP = 1e9;

  // 本体
  float cover = smoothstep(R + aa, R - aa, dp);
  if (cover > 0.0) {
    tP = b - sqrt(max(R * R - d2, 0.0));
    vec3 P = rd * tP;
    vec3 N = normalize(P - C);
    float ndl = dot(N, uSunDir);
    float diff = smoothstep(-0.06, 0.7, ndl);
    float mu = max(dot(N, -rd), 0.0);
    // 環の影
    float dl = dot(uSunDir, A);
    float ringSh = 1.0;
    if (abs(dl) > 1e-3) {
      float tt = dot(C - P, A) / dl;
      if (tt > 0.0) ringSh = 1.0 - 0.75 * ringDensity(length(P + uSunDir * tt - C) / R);
    }
    vec3 L = planetLight(P);
    vec3 alb = bandColor(N);
    vec3 c = alb * L * diff * ringSh * (0.55 + 0.45 * pow(mu, 0.5));
    // 大気の縁の光
    float rim = pow(1.0 - mu, 3.0);
    c += uAtmos * rim * (0.08 + 0.5 * diff) * dot(L, vec3(0.3));
    col = c;
    alpha = cover;
  }

  // 大気のにじみ（輪郭の外）
  float halo = exp(-max(dp - R, 0.0) / (R * 0.025)) * (1.0 - cover);
  vec3 Ph = C + normalize(rd * b - C) * R;
  col += uAtmos * halo * 0.25 * smoothstep(-0.2, 0.6, dot(normalize(Ph - C), uSunDir)) * dot(planetLight(Ph), vec3(0.3));
  alpha = max(alpha, halo * 0.15);

  // 環
  float rdA = dot(rd, A);
  if (abs(rdA) > 1e-4) {
    float tR = dot(C, A) / rdA;
    if (tR > 0.0) {
      vec3 X = rd * tR;
      float r = length(X - C) / R;
      float dens = ringDensity(r);
      if (dens > 0.0) {
        // 惑星の影
        vec3 oc = X - C;
        float bb = dot(oc, uSunDir);
        float cc = dot(oc, oc) - R * R;
        float sh = (bb < 0.0 && bb * bb - cc > 0.0) ? 0.0 : 1.0;
        vec3 rc = uRingCol * planetLight(X) * sh * (0.35 + 0.4 * abs(dot(uSunDir, A)));
        // 惑星の手前にある環だけが惑星を隠す
        float front = (tR < tP) ? 1.0 : (1.0 - cover);
        col = mix(col, rc, dens * front);
        alpha = max(alpha, dens * front);
      }
    }
  }
  return vec4(col, alpha);
}

// ---- 空 -------------------------------------------------------
vec3 skyBase(vec3 rd) {
  float h = max(rd.y, 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-h * 6.5));
  vec2 hz = normalize(rd.xz + 1e-5);
  // 太陽の側（右うしろ）の地平線は暖かく
  float sideK = pow(max(dot(hz, normalize(uSunDir.xz)), 0.0), 2.0);
  c = mix(c, c * vec3(1.3, 1.0, 0.8), sideK * (1.0 - h) * 0.6);
  // 太陽と反対の空：地平線から地球の影の青い帯がせり上がり、その上に薄紅の帯
  float anti = smoothstep(-0.3, 1.0, dot(hz, normalize(-uSunDir.xz)));
  float edge = clamp(-uSunDir.y * 0.9, 0.0, 0.5) + 0.015;
  c = mix(c, c * vec3(0.45, 0.55, 0.85), uBelt * anti * smoothstep(edge + 0.02, edge - 0.02, rd.y));
  c += vec3(0.55, 0.24, 0.30) * uBelt * anti * exp(-pow((rd.y - edge - 0.07) / 0.09, 2.0)) * 0.32;
  return c;
}

vec3 stars(vec3 rd) {
  if (uStars <= 0.0 || rd.y <= 0.0) return vec3(0.0);
  vec3 p = rd * 130.0;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash13(id);
  vec3 col = vec3(0.0);
  if (h > 0.990) {
    vec3 off = (vec3(hash13(id + 1.7), hash13(id + 3.1), hash13(id + 7.3)) - 0.5) * 0.5;
    float dd = length(f - off);
    float b = (h - 0.990) / 0.010;
    float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 4.0) + h * 300.0);
    vec3 tint = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash13(id + 9.9));
    col = tint * exp(-dd * dd * 22.0) * (0.15 + b * b * 1.4) * tw;
  }
  return col * uStars * smoothstep(0.0, 0.2, rd.y);
}

// 地平線付近の霞（遠くの雲海が溶けていく色）
vec3 hazeColor(vec3 rd) {
  vec3 hd = normalize(vec3(rd.x, 0.015, rd.z));
  vec3 c = skyBase(hd);
  c = mix(c, c * 0.85 + uSunCol * 0.12, 0.5);
  // 惑星の光を受けた遠くの雲海
  c += uPLCol * 0.06 * (0.4 + 0.6 * pow(max(dot(hd, normalize(vec3(uPLDir.x, 0.0, uPLDir.z))), 0.0), 4.0));
  return c;
}

// ---- 海 -------------------------------------------------------
vec3 ocean(vec3 ro, vec3 rd, float t) {
  vec3 p = ro + rd * t;
  vec2 w = p.xz * 1.6;
  float e = 0.05;
  float h0 = fbm2(w + uTime * 0.25, 3);
  float hx = fbm2(w + vec2(e, 0.0) + uTime * 0.25, 3);
  float hz = fbm2(w + vec2(0.0, e) + uTime * 0.25, 3);
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.06, 1.0, -(hz - h0) / e * 0.06));
  float skyOcc = 1.0 - 0.75 * smoothstep(0.1, 0.7, coverage(p.xz, 2));
  vec3 r = reflect(rd, n);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
  vec3 water = vec3(0.003, 0.03, 0.075) * (uSunCol + uPLCol) * 0.3 + vec3(0.005, 0.04, 0.10) * skyOcc * dot(uZenith, vec3(1.5));
  vec3 col = mix(water, skyBase(r) * skyOcc * 0.7, fres);
  col += (uSunCol * pow(max(dot(r, uSunDir), 0.0), 180.0) + uPLCol * pow(max(dot(r, uPLDir), 0.0), 30.0) * 0.3) * 2.0;
  float depth = (CLOUD_BOT - OCEAN_Y) / max(-rd.y, 0.05);
  vec3 air = mix(uZenith, uHorizon, 0.25) * 0.35 * (0.4 + 0.6 * skyOcc);
  return mix(air, col, exp(-depth * 0.02));
}

// ---- 仕上げ ---------------------------------------------------
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

FN main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y * 2.0;

  // カメラ：雲海の上をゆっくり進む。正面に惑星
  float tt = uTime;
  vec3 ro = vec3(sin(tt * 0.05) * 3.0, 7.2 + sin(tt * 0.13) * 0.25, tt * uSpeed);
  float yaw   = sin(tt * 0.031) * 0.04;
  float pitch = 0.02 + sin(tt * 0.07) * 0.01;
  float roll  = sin(tt * 0.043) * 0.01;
  vec3 fw = normalize(vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)));
  vec3 rt = normalize(cross(vec3(sin(roll), cos(roll), 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(uv.x * rt + uv.y * up + 2.0 * fw);

  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 7.3);

  vec3 bg = skyBase(rd);
  vec3 col = vec3(0.0);
  float T = 1.0;

  if (rd.y < 0.0) {
    float tEnter = (CLOUD_TOP - ro.y) / rd.y;
    float tExit  = min((CLOUD_BOT - ro.y) / rd.y, MAX_DIST);
    vec3 haze = hazeColor(rd);
    bg = ocean(ro, rd, (OCEAN_Y - ro.y) / rd.y);

    if (tEnter < MAX_DIST) {
      vec3 ambTop = uZenith * 0.95 + uHorizon * 0.08;
      vec3 ambBot = uZenith * 0.18 + vec3(0.004, 0.008, 0.016);
      bool useSun = dot(uSunCol, vec3(1.0)) > 0.01;
      bool usePl  = dot(uPLCol, vec3(1.0)) > 0.01;
      float cS = dot(rd, uSunDir);
      float cP = dot(rd, uPLDir);

      float t = tEnter + (0.035 + tEnter * 0.008) * dither;
      float tFirst = -1.0;

      for (int i = 0; i < 180; i++) {
        if (t > tExit || T < 0.015) break;
        vec3 p = ro + rd * t;
        float dt = 0.035 + t * 0.008;
        bool lod = t < 85.0;
        float cov = coverage(p.xz, 3);
        float sdf = cloudSDF(p, cov, lod);
        if (sdf > NOISE_AMP + 0.05) {
          t += max(dt, sdf - NOISE_AMP);
          continue;
        }
        float d = densityFromSDF(p, sdf, lod);

        if (d > 0.002) {
          if (tFirst < 0.0) tFirst = t;
          float y01 = (p.y - CLOUD_BOT) / (CLOUD_TOP - CLOUD_BOT);
          float powder = 1.0 - exp(-d * EXTINCTION * 2.2);
          vec3 S = mix(ambBot, ambTop, smoothstep(0.0, 1.0, y01)) * (0.55 + 0.45 * powder);

          // 太陽（右うしろ）
          if (useSun) {
            sunDir = uSunDir;
            float od = lightMarch(p, cov) * EXTINCTION;
            float ms = exp(-od) * mix(hg(cS, 0.65), hg(cS, -0.2), 0.35)
                     + 0.45 * exp(-od * 0.25)   * mix(hg(cS, 0.39), hg(cS, -0.12), 0.35)
                     + 0.18 * exp(-od * 0.0625) * mix(hg(cS, 0.23), hg(cS, -0.07), 0.35);
            S += uSunCol * ms * 5.5 * mix(0.5, 1.0, powder);
          }
          // 惑星（正面）：雲の縁が銀色に光る
          if (usePl) {
            sunDir = uPLDir;
            float od = lightMarch(p, cov) * EXTINCTION;
            float ms = exp(-od) * mix(hg(cP, 0.7), hg(cP, -0.15), 0.3)
                     + 0.45 * exp(-od * 0.25)   * mix(hg(cP, 0.42), hg(cP, -0.09), 0.3)
                     + 0.18 * exp(-od * 0.0625) * mix(hg(cP, 0.25), hg(cP, -0.05), 0.3);
            S += uPLCol * ms * 5.5 * mix(0.5, 1.0, powder);
          }

          float sigma = d * EXTINCTION;
          float Tr = exp(-sigma * dt);
          col += T * S * (1.0 - Tr);
          T *= Tr;
        } else {
          dt *= 1.3;
        }
        t += dt;
      }

      float tf = tFirst < 0.0 ? tEnter : tFirst;
      float fog = exp(-pow(tf / (MAX_DIST * 0.5), 2.0));
      col = mix(haze * (1.0 - T), col, fog);
      bg  = mix(haze, bg, fog);
      if (tExit >= MAX_DIST) {
        bg = mix(bg, haze, smoothstep(MAX_DIST * 0.55, MAX_DIST, tEnter));
      }
    } else {
      bg = haze;
    }
  } else {
    vec4 pl = planet(rd);
    // 惑星は大気の向こうにあるので、空の明るさが重なって見える（影の部分も真っ黒にはならない）
    bg = bg * (1.0 - 0.55 * pl.a) + stars(rd) * (1.0 - pl.a) + pl.rgb * pl.a;
    // 惑星の下半分は雲海の霞に沈む
    bg = mix(bg, hazeColor(rd), exp(-rd.y * 30.0) * 0.75);
  }

  col += T * bg;

  col = aces(col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));

  vec2 q = gl_FragCoord.xy / uRes;
  col *= 0.75 + 0.25 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.2);
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) / 255.0;

  gl_FragColor = vec4(col, 1.0);
}
`);

// 動画（H.264）に変換するとき縦横が偶数でないと失敗するので、偶数に切り捨てる
const even = (v) => floor(v / 2) * 2;

function canvasSize() {
  // 縦長・小さい画面は全面に、横長の画面は 16:9 で収める
  if (windowHeight > windowWidth || windowWidth < 700 || windowHeight < 500) {
    return [even(windowWidth), even(windowHeight)];
  }
  let w = windowWidth - 40;
  let h = windowHeight - 40;
  if (w / h > 16 / 9) w = (h * 16) / 9;
  else h = (w * 9) / 16;
  return [even(w), even(h)];
}

function buildBuffer() {
  if (gfx) gfx.remove();
  const s = RES_SCALES[resIndex];
  gfx = createGraphics(max(2, floor(width * s)), max(2, floor(height * s)), WEBGL);
  gfx.pixelDensity(1);
  gfx.noStroke();
  cloudShader = gfx.createShader(VERT, FRAG);
}

// ---- 小さなベクトル計算 ------------------------------------------
const mixArr = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const ease = (t) => t * t * (3 - 2 * t);
const sstep = (a, b, x) => ease(constrain((x - a) / (b - a), 0, 1));
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vnorm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return a.map((v) => v / l);
};
const hexLin = (hex) =>
  [1, 3, 5].map((i) => Math.pow(parseInt(hex.substr(i, 2), 16) / 255, 2.2));

// ゲージ 0..1 → 太陽の高さ（ラジアン）
const sunElevation = (g) => lerp(0.3, -0.45, g);

function skyAt(e) {
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    const [e0, k0] = SKY_KEYS[i];
    const [e1, k1] = SKY_KEYS[i + 1];
    if (e >= e0 && e <= e1) {
      const t = ease((e - e0) / (e1 - e0));
      return { z: mixArr(SKY[k0].z, SKY[k1].z, t), h: mixArr(SKY[k0].h, SKY[k1].h, t) };
    }
  }
  return SKY.night;
}

// 惑星の色（切り替え時はフェード）
function planetColors() {
  const to = PLANETS[planetIndex];
  const target = {
    bands: to.bands.map(hexLin),
    atmos: hexLin(to.atmos),
    ring: hexLin(to.ring),
  };
  if (!planetFrom) return target;
  const e = ease(constrain((millis() - planetFade) / 1200, 0, 1));
  return {
    bands: target.bands.map((c, i) => mixArr(planetFrom.bands[i], c, e)),
    atmos: mixArr(planetFrom.atmos, target.atmos, e),
    ring: mixArr(planetFrom.ring, target.ring, e),
  };
}

// シェーダーと同じ地球の影（筋なし）
function earthLit(P, sun) {
  const ax = sun.map((v) => -v);
  const q = [P[0], P[1] + RE, P[2]];
  const al = vdot(q, ax);
  if (al < 0) return 1;
  const pv = q.map((v, i) => v - ax[i] * al);
  return sstep(RE - 0.1, RE + 0.4, Math.hypot(pv[0], pv[1], pv[2]));
}

// 惑星が雲海を照らす光：見えている面のうち、光を受けている部分を数える
function planetShine(sun, albedo) {
  const pdir = vnorm(PLANET_DIR);
  const C = pdir.map((v) => v * PD);
  const R = PD * Math.sin(PLANET_SIZE);
  const right = vnorm([pdir[2], 0, -pdir[0]]);
  const up = vnorm([-pdir[0] * pdir[1], 1 - pdir[1] * pdir[1], -pdir[2] * pdir[1]]);
  let sum = 0;
  let n = 0;
  const cen = [0, 0, 0];
  for (let j = -4; j <= 4; j++) {
    for (let i = -4; i <= 4; i++) {
      const x = i / 4.5;
      const y = j / 4.5;
      const r2 = x * x + y * y;
      if (r2 > 1) continue;
      n++;
      const z = -Math.sqrt(1 - r2);
      const N = [0, 1, 2].map((k) => x * right[k] + y * up[k] + z * pdir[k]);
      const P = [0, 1, 2].map((k) => C[k] + N[k] * R);
      if (P[1] < 0) continue; // 地平線の下は見えない
      const w = max(vdot(N, sun), 0) * earthLit(P, sun);
      sum += w;
      for (let k = 0; k < 3; k++) cen[k] += P[k] * w;
    }
  }
  const frac = sum / n;
  const dir = sum > 0 ? vnorm(cen) : [0, 0.2, 1];
  // 雲海に向かって少し上から射すように
  const ld = vnorm([dir[0], max(dir[1], 0.08), dir[2]]);
  const col = albedo.map((v) => v * frac * 1.8 * PLANETSHINE);
  return { dir: ld, col };
}

function lightingAt(g) {
  const e = sunElevation(g);
  const sun = [Math.sin(SUN_AZ) * Math.cos(e), Math.sin(e), Math.cos(SUN_AZ) * Math.cos(e)];

  // 雲海に届く太陽：低いほど赤く、地平線の下に沈むと届かない
  const low = [1.0, 0.5, 0.24];
  const high = [1.0, 0.94, 0.86];
  const sunI = sstep(-0.035, 0.05, e) * 3.0;
  const sunCol = mixArr(low, high, sstep(0.0, 0.3, e)).map((v) => v * sunI);

  const pc = planetColors();
  const albedo = [0, 1, 2].map((k) => (pc.bands[0][k] + pc.bands[1][k] + pc.bands[2][k] + pc.bands[3][k]) / 4);
  const shine = planetShine(sun, albedo);
  const sky = skyAt(e);
  const nightK = sstep(-0.05, -0.3, e);

  return {
    sun,
    sunCol,
    zenith: sky.z,
    horizon: sky.h,
    belt: sstep(0.12, 0.0, e) * (1 - sstep(-0.12, -0.3, e)),
    stars: sstep(-0.08, -0.3, e),
    exposure: 0.7 + (1.7 - 0.7) * nightK,
    plDir: shine.dir,
    plCol: shine.col,
    pc,
  };
}

function nextPlanet() {
  planetFrom = planetColors();
  planetFade = millis();
  planetIndex = (planetIndex + 1) % PLANETS.length;
  updateUI();
}

// ---- UI（キャンバスの中の左下）----------------------------------
function buildUI() {
  const bar = document.createElement('div');
  bar.className = 'ui';
  bar.innerHTML = `
    <button class="theme" title="惑星の色 (p / クリック)"></button>
    <button class="play" title="日暮れと夜を行き来する (t)">▶</button>
    <span class="end">夕</span>
    <input class="gauge" type="range" min="0" max="1" step="0.001" />
    <span class="end">夜</span>
  `;
  document.body.appendChild(bar);
  ui.bar = bar;
  ui.theme = bar.querySelector('.theme');
  ui.play = bar.querySelector('.play');
  ui.gauge = bar.querySelector('.gauge');

  ui.gauge.value = dusk;
  ui.gauge.addEventListener('input', () => {
    dusk = parseFloat(ui.gauge.value);
    playing = false;
    updateUI();
  });
  ui.play.addEventListener('click', togglePlay);
  ui.theme.addEventListener('click', nextPlanet);
  ['mousemove', 'pointerdown', 'keydown', 'touchstart'].forEach((e) =>
    window.addEventListener(e, wakeUI)
  );
  placeUI();
  wakeUI();
  updateUI();
}

function placeUI() {
  const r = cnv.elt.getBoundingClientRect();
  ui.bar.style.left = `${r.left + 16}px`;
  ui.bar.style.top = `${r.bottom - 16}px`;
  ui.bar.style.maxWidth = `${r.width - 32}px`;
}

let lastActive = 0;
function wakeUI() {
  lastActive = millis();
  ui.bar.classList.remove('idle');
}

function updateUI() {
  // しばらく触らないと操作パネルは消える
  if (millis() - lastActive > 3000 && !ui.bar.matches(':hover')) ui.bar.classList.add('idle');
  ui.theme.textContent = PLANETS[planetIndex].name;
  ui.play.textContent = playing ? '❚❚' : '▶';
  if (document.activeElement !== ui.gauge) ui.gauge.value = dusk;
}

function togglePlay() {
  playing = !playing;
  // 今の位置から往復を始める
  playPhase = Math.asin(constrain(dusk * 2 - 1, -1, 1));
  updateUI();
}

// ---- p5 ------------------------------------------------------
function setup() {
  const [w, h] = canvasSize();
  cnv = createCanvas(w, h);
  pixelDensity(1);
  buildBuffer();
  buildUI();
  cnv.mouseClicked(nextPlanet);
}

function draw() {
  if (playing) {
    playPhase += (deltaTime / 1000) * (TWO_PI / SWEEP_SECONDS);
    dusk = 0.5 + 0.5 * sin(playPhase);
  }
  updateUI();

  const L = lightingAt(dusk);
  gfx.shader(cloudShader);
  cloudShader.setUniform('uRes', [gfx.width, gfx.height]);
  cloudShader.setUniform('uTime', millis() / 1000);
  cloudShader.setUniform('uSunDir', L.sun);
  cloudShader.setUniform('uSunCol', L.sunCol);
  cloudShader.setUniform('uZenith', L.zenith);
  cloudShader.setUniform('uHorizon', L.horizon);
  cloudShader.setUniform('uBelt', L.belt);
  cloudShader.setUniform('uStars', L.stars);
  cloudShader.setUniform('uExposure', L.exposure);
  cloudShader.setUniform('uCoverage', COVERAGE);
  cloudShader.setUniform('uSpeed', FLIGHT_SPEED);
  cloudShader.setUniform('uPlanetDir', vnorm(PLANET_DIR));
  cloudShader.setUniform('uPlanetR', PLANET_SIZE);
  cloudShader.setUniform('uPLDir', L.plDir);
  cloudShader.setUniform('uPLCol', L.plCol);
  cloudShader.setUniform('uB0', L.pc.bands[0]);
  cloudShader.setUniform('uB1', L.pc.bands[1]);
  cloudShader.setUniform('uB2', L.pc.bands[2]);
  cloudShader.setUniform('uB3', L.pc.bands[3]);
  cloudShader.setUniform('uAtmos', L.pc.atmos);
  cloudShader.setUniform('uRingCol', L.pc.ring);
  gfx.rect(0, 0, gfx.width, gfx.height);

  drawingContext.imageSmoothingEnabled = true;
  drawingContext.imageSmoothingQuality = 'high';
  image(gfx, 0, 0, width, height);
}

function windowResized() {
  const [w, h] = canvasSize();
  resizeCanvas(w, h);
  buildBuffer();
  placeUI();
}

function keyPressed() {
  if (key === 't') togglePlay();
  if (key === 'p') nextPlanet();

  if (key === 'q') {
    resIndex = (resIndex + 1) % RES_SCALES.length;
    buildBuffer();
  }

  if (key === 's') {
    saveGif(`mySketch-${round(new Date().getTime() / 100000)}`, 5);
  }

  if (key === 'c') {
    saveCanvas(`mySketch-${round(new Date().getTime() / 100000)}`, 'jpeg');
  }
}
