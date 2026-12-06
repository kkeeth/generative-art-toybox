// ---------------------------------------------------------------
//  upside-down sea
//  重力が逆さまの世界。雲海は頭上の天井になり、その上に海が逆さに広がる。
//  足もとには底のない空。太陽も月も、星も、下にある。
//  雲は海の側（上）が平らで、もくもくと育つ側が下へ垂れ下がる。
//  ときどき視線が下へ傾き、底なしの空をのぞき込む。
//
//  操作
//    ゲージ     : 時刻を変える（▶ で時間が流れる）
//    クリック   : 空の配色を切り替える
//    t         : 時間の再生 / 停止
//    p         : 配色の切り替え
//    v         : 視線の上下の揺れ（のぞき込み）のオン / オフ
//    q         : 画質切り替え（重いときは低画質に）
//    s         : GIF 保存（5 秒）
//    c         : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
let START_HOUR    = 17.3;   // 起動時の時刻（0〜24）
let DAY_SECONDS   = 120;   // ▶ 再生時、一日が何秒で巡るか
let COVERAGE      = 0.66;  // 雲の量。下げると粒がまばらになり、海が見えやすくなる
let FLIGHT_SPEED  = 0.9;   // 雲の天井の下を進む速さ
let LOOK_SWING    = 0.4;   // 視線が上下に傾く大きさ（ラジアン）
let LOOK_SECONDS  = 100;   // 視線が上下に一往復する秒数
let RES_SCALES    = [0.5, 0.75, 1.0]; // q で巡回する内部解像度
// ----------------------------------------------------------------

// ---- 空の配色 ---------------------------------------------------
// 各テーマは 5 つの場面（夜 / 薄明 / 日の出・日の入り / 昼 / 黄昏）の
// 天頂色 z と地平線色 h を持つ（リニア値）。tint は太陽光の色味。
const THEMES = [
  {
    name: '澄明',
    tint: [1.0, 1.0, 1.0],
    night:    { z: [0.003, 0.007, 0.022], h: [0.012, 0.020, 0.045] },
    twilight: { z: [0.030, 0.060, 0.180], h: [0.450, 0.320, 0.360] },
    golden:   { z: [0.090, 0.190, 0.460], h: [0.980, 0.640, 0.420] },
    day:      { z: [0.110, 0.280, 0.700], h: [0.660, 0.800, 0.960] },
    dusk:     { z: [0.050, 0.060, 0.220], h: [0.800, 0.300, 0.220] },
  },
  {
    name: '茜',
    tint: [1.0, 0.86, 0.72],
    night:    { z: [0.006, 0.005, 0.020], h: [0.030, 0.015, 0.030] },
    twilight: { z: [0.080, 0.050, 0.180], h: [0.850, 0.350, 0.220] },
    golden:   { z: [0.180, 0.140, 0.320], h: [1.000, 0.450, 0.150] },
    day:      { z: [0.140, 0.260, 0.550], h: [0.950, 0.800, 0.620] },
    dusk:     { z: [0.140, 0.040, 0.160], h: [0.950, 0.220, 0.100] },
  },
  {
    name: '薄紅',
    tint: [1.0, 0.9, 0.95],
    night:    { z: [0.012, 0.008, 0.035], h: [0.050, 0.030, 0.070] },
    twilight: { z: [0.120, 0.100, 0.300], h: [0.900, 0.550, 0.650] },
    golden:   { z: [0.250, 0.220, 0.500], h: [1.000, 0.700, 0.650] },
    day:      { z: [0.300, 0.420, 0.800], h: [0.920, 0.820, 0.900] },
    dusk:     { z: [0.220, 0.120, 0.380], h: [0.950, 0.500, 0.600] },
  },
  {
    name: '蒼',
    tint: [0.88, 0.98, 1.0],
    night:    { z: [0.000, 0.012, 0.022], h: [0.010, 0.040, 0.050] },
    twilight: { z: [0.020, 0.080, 0.160], h: [0.300, 0.500, 0.550] },
    golden:   { z: [0.050, 0.180, 0.350], h: [0.850, 0.750, 0.550] },
    day:      { z: [0.040, 0.300, 0.550], h: [0.600, 0.880, 0.920] },
    dusk:     { z: [0.030, 0.080, 0.200], h: [0.550, 0.400, 0.450] },
  },
];

// 一日のどの時刻にどの場面の色になるか
const TIMELINE = [
  [0.0, 'night'], [4.6, 'night'], [5.4, 'twilight'], [6.3, 'golden'],
  [8.3, 'day'], [16.2, 'day'], [17.7, 'golden'], [18.4, 'dusk'],
  [19.3, 'twilight'], [20.4, 'night'], [24.0, 'night'],
];

let gfx;
let cloudShader;
let resIndex = 0;
let hour = START_HOUR;
let themeIndex = 0;
let playing = false;
let swinging = true;
let lookPhase = 0;
let lookAmt = 1;
let cnv;
let ui = {};

// OpenProcessing は GLSL の関数宣言（戻り値なし + 関数名）を見つけると、
// Processing(Java) のスケッチだと判定してしまう。
// そこでシェーダーの中では戻り値なしの型を FN と書いておき、コンパイル直前に戻す。
const glsl = (src) => src.replace(/\bFN\b/g, ['vo', 'id'].join(''));

const VERT = glsl(`
precision highp float;
attribute vec3 aPosition;
FN main() {
  // p5 の rect() は 0..1 の四角形を渡してくるので、そのまま画面全体に広げる
  gl_Position = vec4(aPosition.xy * 2.0 - 1.0, 0.0, 1.0);
}
`);

const FRAG = glsl(`
precision highp float;

uniform vec2  uRes;
uniform float uTime;
uniform vec3  uLightDir;   // 雲を照らす光源（昼は太陽、夜は月）
uniform vec3  uLightCol;
uniform vec3  uSunDir;
uniform vec3  uSunDiscCol;
uniform vec3  uMoonDir;
uniform float uMoonVis;
uniform vec3  uZenith;
uniform vec3  uHorizon;
uniform float uWarm;       // 太陽側の地平線の暖かさ
uniform float uStars;      // 星の見え方
uniform float uExposure;
uniform float uCoverage;
uniform float uSpeed;
uniform float uLook;       // 視線の上下（ラジアン、+ で天井を見上げる）

// シェーダーの中では上下を反転した座標で計算している。
// 中の「上（y > 0）」が、見ている人にとっての足もと（底なしの空）、
// 中の「下（y < 0）」が頭上（雲の天井と、その向こうの逆さの海）。
#define CLOUD_BOT   0.0
#define CLOUD_TOP   6.0
#define OCEAN_Y   -14.0
#define MAX_DIST  170.0
#define EXTINCTION  3.2

vec3 sunDir;      // = 光源の方向
vec3 sunCol;      // = 光源の色
vec3 skyZenith;
vec3 skyHorizon;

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
  // まれに深く垂れ下がる大きな雲の房
  d = smin(d, puffLayer(p, 24.0, 5.1, 0.16 + 0.3 * cov, vec2(0.16, 0.26), vec2(3.4, 5.0), vec2(0.4, 0.9), 2.0), 2.0);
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

// 光源方向に向かって雲がどれだけ詰まっているか（光学的厚み）
float lightMarch(vec3 p, float cov) {
  float od = 0.0;
  float stepL = 0.14;
  for (int i = 0; i < 6; i++) {
    p += sunDir * stepL;
    if (p.y > CLOUD_TOP) break;
    float s = cloudSDF(p, cov, false);
    if (s < NOISE_AMP) od += densityFromSDF(p, s, false) * stepL;
    stepL *= 1.55;
  }
  return od;
}

// ---- 空 -------------------------------------------------------
FN setupLight() {
  // 時刻からの色や向きの計算は JS 側で済ませてある
  sunDir = uLightDir;
  sunCol = uLightCol;
  skyZenith = uZenith;
  skyHorizon = uHorizon;
}

vec3 sky(vec3 rd) {
  float h = max(rd.y, 0.0);
  float sd = max(dot(rd, sunDir), 0.0);
  vec3 c = mix(skyHorizon, skyZenith, 1.0 - exp(-h * 6.5));
  // 真下へいくほど空は深くなり、底のない藍色に沈んでいく
  vec3 deep = skyZenith * 0.10 + vec3(0.002, 0.004, 0.014);
  c = mix(c, deep, smoothstep(0.18, 0.95, h));
  // 太陽側の地平線はより明るく暖かく
  float sideK = pow(max(dot(normalize(vec3(rd.x, 0.0, rd.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0), 3.0);
  c = mix(c, c * vec3(1.3, 1.05, 0.85), sideK * (1.0 - h) * uWarm);
  c += sunCol * (0.025 * pow(sd, 4.0) + 0.14 * pow(sd, 40.0) + 0.6 * pow(sd, 600.0));
  return c;
}

// 底なしの空の、はるか下に浮かぶ雲。深いものほど小さく、空の色に溶ける
vec3 abyssClouds(vec3 ro, vec3 rd, vec3 c) {
  if (rd.y <= 0.02) return c;
  float sd = max(dot(rd, sunDir), 0.0);
  for (int k = 2; k >= 0; k--) {
    float fk = float(k);
    float H = 30.0 + fk * fk * 45.0 + fk * 25.0;          // 30 / 100 / 260
    float t = (H - ro.y) / rd.y;
    vec2 q = (ro.xz + rd.xz * t) * 0.05 / (1.0 + fk * 0.9) + vec2(fk * 17.3, uTime * 0.004);
    float n = fbm2(q + fbm2(q * 1.7, 3) * 0.35, 5);
    float m = smoothstep(0.6 - fk * 0.02, 0.74, n);
    if (m <= 0.0) continue;
    float top = smoothstep(0.6, 0.85, fbm2(q * 2.3 + 4.1, 3));   // 光の当たる側
    vec3 cc = sunCol * (0.30 + 0.25 * top + 0.4 * pow(sd, 6.0)) + skyZenith * 0.5 + skyHorizon * 0.15;
    float atten = exp(-t * 0.006);
    c = mix(c, mix(c, cc, atten), m * 0.92 * smoothstep(0.02, 0.2, rd.y));
  }
  return c;
}

vec3 sunDisc(vec3 rd) {
  float sd = dot(rd, uSunDir);
  return uSunDiscCol * smoothstep(0.99955, 0.99975, sd) * 14.0;
}

// 月：うっすら海（暗い模様）のある円盤と、まわりの光の輪
vec3 moon(vec3 rd, vec3 c) {
  if (uMoonVis <= 0.0) return c;
  float md = dot(rd, uMoonDir);
  c += vec3(0.55, 0.65, 0.9) * (0.10 * pow(max(md, 0.0), 900.0) + 0.02 * pow(max(md, 0.0), 40.0)) * uMoonVis;
  float R = 0.024;
  if (md > cos(R * 1.1)) {
    vec3 mr = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec3 mu = cross(uMoonDir, mr);
    vec2 lp = vec2(dot(rd, mr), dot(rd, mu)) / sin(R);
    float r2 = dot(lp, lp);
    float a = 1.0 - smoothstep(0.86, 1.0, sqrt(r2));
    float maria = fbm2(lp * 1.7 + vec2(3.1, 1.3), 4);
    float limb = sqrt(max(1.0 - r2, 0.0));
    vec3 ms = vec3(0.96, 0.94, 0.88) * (0.62 + 0.38 * smoothstep(0.38, 0.62, maria)) * (0.7 + 0.3 * limb);
    c = mix(c, ms * 1.6, a * uMoonVis);
  }
  return c;
}

// 星と、うっすらとした天の川
vec3 stars(vec3 rd) {
  // 底の深いところでは、昼でもうっすら星が見える
  float amt = max(uStars, 0.45 * smoothstep(0.6, 0.97, rd.y));
  if (amt <= 0.0 || rd.y <= 0.0) return vec3(0.0);
  vec3 p = rd * 130.0;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash13(id);
  vec3 col = vec3(0.0);
  if (h > 0.991) {
    vec3 off = (vec3(hash13(id + 1.7), hash13(id + 3.1), hash13(id + 7.3)) - 0.5) * 0.5;
    float dd = length(f - off);
    float b = (h - 0.991) / 0.009;
    float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 4.0) + h * 300.0);
    vec3 tint = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash13(id + 9.9));
    col = tint * exp(-dd * dd * 22.0) * (0.15 + b * b * 1.4) * tw;
  }
  float band = exp(-pow(dot(rd, normalize(vec3(0.55, 0.35, -0.75))) * 3.2, 2.0));
  col += vec3(0.05, 0.06, 0.09) * band * smoothstep(0.35, 0.75, fbm2(rd.xz / (rd.y + 0.3) * 3.0, 4));
  return col * amt * smoothstep(0.0, 0.25, rd.y);
}

// 地平線付近の霞の色（遠くの雲海が溶けていく色）
vec3 hazeColor(vec3 rd) {
  vec3 hd = normalize(vec3(rd.x, 0.015, rd.z));
  vec3 c = sky(hd);
  float sd = max(dot(hd, sunDir), 0.0);
  // 遠景の雲面が受ける光
  c = mix(c, c * 0.85 + sunCol * 0.12, 0.5) + sunCol * 0.10 * pow(sd, 6.0);
  return c;
}

// ---- 海 -------------------------------------------------------
vec3 ocean(vec3 ro, vec3 rd, float t) {
  vec3 p = ro + rd * t;

  // 波の法線。逆さの海だとわかるよう、うねりは大きめに
  vec2 w = p.xz * 0.9;
  float e = 0.05;
  vec2 fl = vec2(uTime * 0.18, uTime * 0.07);
  float h0 = fbm2(w + fl, 4);
  float hx = fbm2(w + vec2(e, 0.0) + fl, 4);
  float hz = fbm2(w + vec2(0.0, e) + fl, 4);
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.16, 1.0, -(hz - h0) / e * 0.16));
  // 白波
  float foam = smoothstep(0.66, 0.78, fbm2(w * 0.55 - fl * 0.6, 4)) * smoothstep(0.55, 0.75, h0);

  // 上の雲が落とす影：太陽方向にさかのぼって雲の層の濃さを見る
  vec3 pc = p + sunDir * ((CLOUD_BOT + 1.2 - p.y) / max(sunDir.y, 0.05));
  float shadow = 1.0 - 0.9 * smoothstep(0.15, 0.65, coverage(pc.xz, 3));
  // 雲の下は空からの光も遮られて暗い
  float skyOcc = 1.0 - 0.75 * smoothstep(0.1, 0.7, coverage(p.xz, 2));

  vec3 r = reflect(rd, n);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
  vec3 water = vec3(0.003, 0.03, 0.075) * (0.3 + 0.7 * shadow) * sunCol * 0.5
             + vec3(0.005, 0.04, 0.10) * skyOcc;
  vec3 refl = sky(r) * skyOcc * 0.7;
  vec3 col = mix(water, refl, fres);
  float spec = pow(max(dot(r, sunDir), 0.0), 180.0);
  col += sunCol * spec * 2.5 * shadow;
  col += sunCol * pow(max(dot(r, sunDir), 0.0), 24.0) * 0.12 * shadow;   // きらめきの広がり
  col += (sunCol * 0.12 * shadow + skyHorizon * 0.12) * foam;

  // 雲の底から海面までの大気
  float depth = (CLOUD_BOT - OCEAN_Y) / max(-rd.y, 0.05);
  vec3 air = mix(skyZenith, skyHorizon, 0.25) * 0.35 * (0.4 + 0.6 * skyOcc);
  col = mix(air, col, exp(-depth * 0.02));
  return col;
}

// ---- 仕上げ ---------------------------------------------------
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

FN main() {
  setupLight();

  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y * 2.0;

  // カメラ：雲の天井の下をゆっくり進む（見ている人の座標で組み立てる）
  float tt = uTime;
  vec3 ro = vec3(sin(tt * 0.05) * 3.0, -9.0 + sin(tt * 0.13) * 0.25, tt * uSpeed);
  float yaw   = sin(tt * 0.031) * 0.06;
  float pitch = uLook + sin(tt * 0.07) * 0.012;
  float roll  = sin(tt * 0.043) * 0.012;
  vec3 fw = normalize(vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)));
  vec3 rt = normalize(cross(vec3(sin(roll), cos(roll), 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(uv.x * rt + uv.y * up + 2.0 * fw);
  // 上下を反転して、中の座標へ
  ro.y = -ro.y;
  rd.y = -rd.y;

  vec3 bg = sky(rd);
  vec3 col = vec3(0.0);
  float T = 1.0;

  if (rd.y < 0.0) {
    float tEnter = (CLOUD_TOP - ro.y) / rd.y;
    float tExit  = min((CLOUD_BOT - ro.y) / rd.y, MAX_DIST);
    vec3 haze = hazeColor(rd);

    // 背景：雲の切れ間から見える海
    float tOcean = (OCEAN_Y - ro.y) / rd.y;
    bg = ocean(ro, rd, tOcean);

    if (tEnter < MAX_DIST) {
      float cosT = dot(rd, sunDir);
      // 前方散乱（銀の縁取り）と後方散乱を混ぜた位相関数
      float ph0 = mix(hg(cosT, 0.65), hg(cosT, -0.2), 0.35);
      float ph1 = mix(hg(cosT, 0.65 * 0.6), hg(cosT, -0.2 * 0.6), 0.35);
      float ph2 = mix(hg(cosT, 0.65 * 0.36), hg(cosT, -0.2 * 0.36), 0.35);

      vec3 ambTop = skyZenith * 0.95 + skyHorizon * 0.08;
      vec3 ambBot = skyZenith * 0.18 + vec3(0.01, 0.02, 0.04);

      // バンディング対策のディザ
      float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 7.3);
      float t = tEnter + (0.035 + tEnter * 0.008) * dither;
      float tFirst = -1.0;

      for (int i = 0; i < 180; i++) {
        if (t > tExit || T < 0.015) break;
        vec3 p = ro + rd * t;
        float dt = 0.035 + t * 0.008;
        bool lod = t < 85.0;  // 遠くの小さな粒は省略
        float cov = coverage(p.xz, 3);
        float sdf = cloudSDF(p, cov, lod);
        // 雲から遠いところは距離場を使って一気に進む
        if (sdf > NOISE_AMP + 0.05) {
          t += max(dt, sdf - NOISE_AMP);
          continue;
        }
        float d = densityFromSDF(p, sdf, lod);

        if (d > 0.002) {
          if (tFirst < 0.0) tFirst = t;
          float y01 = (p.y - CLOUD_BOT) / (CLOUD_TOP - CLOUD_BOT);
          float od = lightMarch(p, cov) * EXTINCTION;

          // 多重散乱の近似：減衰を弱め、位相をなだらかにした成分を足していく
          float ms = exp(-od) * ph0
                   + 0.45 * exp(-od * 0.25)   * ph1
                   + 0.18 * exp(-od * 0.0625) * ph2;
          // powder 効果：雲の縁の内側がほんのり暗くなる
          float powder = 1.0 - exp(-d * EXTINCTION * 2.2);
          vec3 lit = sunCol * ms * 5.5 * mix(0.5, 1.0, powder);
          vec3 amb = mix(ambBot, ambTop, smoothstep(0.0, 1.0, y01)) * (0.55 + 0.45 * powder);

          vec3 S = lit + amb;
          float sigma = d * EXTINCTION;
          float Tr = exp(-sigma * dt);
          col += T * S * (1.0 - Tr);
          T *= Tr;
        } else {
          dt *= 1.3;
        }
        t += dt;
      }

      // 空気遠近：遠くの雲ほど霞に溶ける
      float tf = tFirst < 0.0 ? tEnter : tFirst;
      float fog = exp(-pow(tf / (MAX_DIST * 0.44), 2.0));
      col = mix(haze * (1.0 - T), col, fog);
      bg  = mix(haze, bg, fog);
      // 地平線ぎわの遠い雲は、山並みのように見えないよう霞に溶かす
      float hk = exp(rd.y * 20.0) * 0.9;
      col = mix(col, haze * (1.0 - T), hk);
      bg  = mix(bg, haze, hk);
      // 届かなかった遠方は雲海そのものが霞になる
      if (tExit >= MAX_DIST) {
        float farK = smoothstep(MAX_DIST * 0.55, MAX_DIST, tEnter);
        bg = mix(bg, haze, farK);
      }
    } else {
      bg = haze;
    }
  } else {
    // 太陽も月も星も、はるか下の雲より向こうにある
    bg += stars(rd);
    bg = moon(rd, bg);
    bg += sunDisc(rd);
    bg = abyssClouds(ro, rd, bg);
    // 地平線のすぐ上にもうっすら霞
    bg = mix(bg, hazeColor(rd), exp(-rd.y * 40.0) * 0.6);
  }

  col += T * bg;

  // 太陽のにじみ（画面全体にかかる淡いグロー）
  float sd = max(dot(rd, sunDir), 0.0);
  col += sunCol * 0.025 * pow(sd, 12.0);

  col = aces(col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));

  // ビネット
  vec2 q = gl_FragCoord.xy / uRes;
  col *= 0.75 + 0.25 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.2);
  // ごく弱い粒子感
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) / 255.0;

  gl_FragColor = vec4(col, 1.0);
}
`);

// 動画（H.264）に変換するとき縦横が偶数でないと失敗するので、偶数に切り捨てる
const even = (v) => floor(v / 2) * 2;

function canvasSize() {
  // 雲海は横長が映えるので 16:9 で画面に収める（下にゲージの余白）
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

// ---- 時刻 → 光と空 ---------------------------------------------
const mixArr = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const ease = (t) => t * t * (3 - 2 * t);
const sstep = (a, b, x) => ease(constrain((x - a) / (b - a), 0, 1));
const dirFrom = (az, el) => [cos(el) * sin(az), sin(el), cos(el) * cos(az)];

function skyColors(h, theme) {
  for (let i = 0; i < TIMELINE.length - 1; i++) {
    const [h0, k0] = TIMELINE[i];
    const [h1, k1] = TIMELINE[i + 1];
    if (h >= h0 && h <= h1) {
      const t = ease((h - h0) / (h1 - h0));
      return {
        z: mixArr(theme[k0].z, theme[k1].z, t),
        h: mixArr(theme[k0].h, theme[k1].h, t),
      };
    }
  }
  return { z: theme.night.z, h: theme.night.h };
}

function lightingAt(h) {
  const theme = THEMES[themeIndex];

  // 太陽：6 時に昇り 18 時に沈む。朝は左手前、夕方は右手前に
  const sunEl = 1.2 * sin(((h - 6) / 12) * PI);
  const sunAz = ((h - 12) / 6) * 0.55;
  // 月：18 時に左から昇り 6 時に右へ沈む。画面に収まる低い弧を描く
  const hn = h < 12 ? h + 24 : h;
  const moonEl = 0.32 * sin(((hn - 18) / 12) * PI);
  const moonAz = ((hn - 24) / 6) * 0.6;

  const dayK = sstep(0.02, 0.75, sunEl);
  const nightK = 1 - sstep(-0.3, 0.0, sunEl);

  // 太陽の色：低いほど大気を長く通って赤くなる
  const low = [1.0, 0.55, 0.26];
  const high = [1.0, 0.94, 0.86];
  let sunCol = mixArr(low, high, sstep(0.0, 0.55, sunEl));
  const sunI = sstep(-0.12, 0.04, sunEl) * (3.0 + 0.6 * dayK);
  sunCol = sunCol.map((v, i) => v * theme.tint[i] * sunI);

  const moonI = sstep(-0.02, 0.12, moonEl) * nightK * 0.55;
  const moonCol = [0.62, 0.70, 0.90].map((v) => v * moonI);

  // 明るい方の光で雲を照らす
  const useSun = sunI * 0.25 >= moonI;
  const sky = skyColors(h, theme);

  return {
    lightDir: useSun ? dirFrom(sunAz, sunEl) : dirFrom(moonAz, moonEl),
    lightCol: useSun ? sunCol : moonCol,
    sunDir: dirFrom(sunAz, sunEl),
    sunDiscCol: sunCol.map((v) => v * sstep(-0.03, 0.01, sunEl)),
    moonDir: dirFrom(moonAz, moonEl),
    moonVis: sstep(-0.03, 0.02, moonEl) * (0.25 + 0.75 * nightK),
    zenith: sky.z,
    horizon: sky.h,
    warm: (1 - dayK * 0.6) * (1 - nightK),
    stars: sstep(-0.06, -0.3, sunEl),
    exposure: 0.68 + (2.1 - 0.68) * nightK,
  };
}

function phaseName(h) {
  if (h < 4.5 || h >= 20.5) return '夜';
  if (h < 5.6) return '薄明';
  if (h < 6.6) return '日の出';
  if (h < 10) return '朝';
  if (h < 15) return '昼';
  if (h < 17.4) return '午後';
  if (h < 18.4) return '夕焼け';
  return '黄昏';
}

// ---- UI ------------------------------------------------------
function buildUI() {
  const bar = document.createElement('div');
  bar.className = 'ui';
  bar.innerHTML = `
    <button class="theme" title="空の配色 (p / クリック)"></button>
    <button class="play" title="時間を流す (t)">▶</button>
    <input class="gauge" type="range" min="0" max="24" step="0.01" />
    <span class="clock"></span>
    <span class="phase"></span>
  `;
  document.body.appendChild(bar);
  ui.bar = bar;
  ui.play = bar.querySelector('.play');
  ui.gauge = bar.querySelector('.gauge');
  ui.clock = bar.querySelector('.clock');
  ui.phase = bar.querySelector('.phase');
  ui.theme = bar.querySelector('.theme');

  ui.gauge.value = hour;
  ui.gauge.addEventListener('input', () => (hour = parseFloat(ui.gauge.value)));
  ui.play.addEventListener('click', togglePlay);
  ui.theme.addEventListener('click', nextTheme);
  placeUI();
  ['mousemove', 'pointerdown', 'keydown', 'touchstart'].forEach((e) =>
    window.addEventListener(e, wakeUI)
  );
  wakeUI();
  updateUI();
}

// 操作パネルはキャンバスの中の左下に置く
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
  // しばらく触らないとゲージは消える（作品を邪魔しない）
  if (millis() - lastActive > 3000 && !ui.bar.matches(':hover')) ui.bar.classList.add('idle');
  const hh = floor(hour) % 24;
  const mm = floor((hour % 1) * 60);
  ui.clock.textContent = `${nf(hh, 2)}:${nf(mm, 2)}`;
  ui.phase.textContent = phaseName(hour);
  ui.theme.textContent = THEMES[themeIndex].name;
  ui.play.textContent = playing ? '❚❚' : '▶';
  if (document.activeElement !== ui.gauge) ui.gauge.value = hour;
}

function togglePlay() {
  playing = !playing;
  updateUI();
}

function nextTheme() {
  themeIndex = (themeIndex + 1) % THEMES.length;
  updateUI();
}

// ---- p5 ------------------------------------------------------
function setup() {
  const [w, h] = canvasSize();
  cnv = createCanvas(w, h);
  pixelDensity(1);
  buildBuffer();
  buildUI();

  // キャンバスをクリックすると配色が変わる
  cnv.mouseClicked(nextTheme);
}

function draw() {
  if (playing) {
    hour = (hour + (deltaTime / 1000) * (24 / DAY_SECONDS)) % 24;
  }
  updateUI();

  // 視線：ふだんは少し見上げ、ときどき足もとの底なしの空をのぞき込む
  if (swinging) lookPhase += (deltaTime / 1000) * (TWO_PI / LOOK_SECONDS);
  lookAmt += ((swinging ? 1 : 0) - lookAmt) * min(1, deltaTime / 1500);
  const look = 0.1 + LOOK_SWING * lookAmt * sin(lookPhase);

  const L = lightingAt(hour);
  gfx.shader(cloudShader);
  cloudShader.setUniform('uRes', [gfx.width, gfx.height]);
  cloudShader.setUniform('uTime', millis() / 1000);
  cloudShader.setUniform('uLightDir', L.lightDir);
  cloudShader.setUniform('uLightCol', L.lightCol);
  cloudShader.setUniform('uSunDir', L.sunDir);
  cloudShader.setUniform('uSunDiscCol', L.sunDiscCol);
  cloudShader.setUniform('uMoonDir', L.moonDir);
  cloudShader.setUniform('uMoonVis', L.moonVis);
  cloudShader.setUniform('uZenith', L.zenith);
  cloudShader.setUniform('uHorizon', L.horizon);
  cloudShader.setUniform('uWarm', L.warm);
  cloudShader.setUniform('uStars', L.stars);
  cloudShader.setUniform('uExposure', L.exposure);
  cloudShader.setUniform('uCoverage', COVERAGE);
  cloudShader.setUniform('uSpeed', FLIGHT_SPEED);
  cloudShader.setUniform('uLook', look);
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
  if (key === 'p') nextTheme();
  if (key === 'v') swinging = !swinging;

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
