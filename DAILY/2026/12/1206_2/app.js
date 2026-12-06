// ---------------------------------------------------------------
//  terminator
//  雲海の上に、昼と夜の境界線が横たわっている。
//  昼の側では太陽が空にあり、境界に近づくほど低く、赤くなる。
//  夜の側では太陽が雲海の「下」にある。雲は下から照らされて光り、
//  切れ間からは光の柱が夜空へ立ちのぼる。
//
//  操作
//    ゲージ     : 境界線を動かす（左 = 昼が広い / 右 = 夜が広い）
//    ▶ / t     : 境界線がゆっくり行き来する
//    クリック / p : 雲の下の太陽の色を切り替える
//    q         : 画質切り替え（重いときは低画質に）
//    s         : GIF 保存（5 秒）
//    c         : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
let START_BORDER  = 0.5;   // 起動時の境界の位置（0 = 昼が広い / 1 = 夜が広い）
let SWEEP_SECONDS = 70;    // ▶ 再生時、境界が一往復する秒数
let COVERAGE      = 0.6;   // 雲の量。下げると切れ間（光の柱）が増える
let FLIGHT_SPEED  = 0.9;   // 雲の上を進む速さ
let UNDER_POWER   = 2.6;   // 雲の下の太陽の強さ
let RES_SCALES    = [0.5, 0.75, 1.0]; // q で巡回する内部解像度
// ----------------------------------------------------------------

// 雲の下の太陽の色（リニア値）
const UNDER_SUNS = [
  { name: '金', col: [1.0, 0.62, 0.24] },
  { name: '紅', col: [1.0, 0.28, 0.16] },
  { name: '蒼', col: [0.25, 0.75, 1.0] },
  { name: '菫', col: [0.72, 0.38, 1.0] },
];

let gfx;
let cloudShader;
let cnv;
let resIndex = 0;
let border = START_BORDER;
let underIndex = 0;
let underFrom = null;
let underFade = -1e9;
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
uniform float uBorder;     // 境界線の向き（ラジアン）
uniform vec3  uUnderCol;   // 雲の下の太陽の色 × 強さ
uniform float uCoverage;
uniform float uSpeed;

#define CLOUD_BOT   0.0
#define CLOUD_TOP   4.0
#define OCEAN_Y   -14.0
#define MAX_DIST  170.0
#define EXTINCTION  3.2

vec3 sunDir;      // lightMarch が見る光源の方向（その都度入れ替える）
vec3 underSrc;    // 雲の下の太陽の方向（下向き）
vec2 pivot;       // 境界線が通る点
vec2 bNormal;     // 境界線の法線（夜の側を向く）
vec2 bDir;        // 境界線の向き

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

// ---- 昼と夜 ---------------------------------------------------
// 地面（雲海）の上の点が、どれだけ昼の側か（1 = 昼 / 0 = 夜）
float dayAt(vec2 xz) {
  float s = dot(xz - pivot, bNormal);
  return smoothstep(6.0, -6.0, s);
}

// 太陽の高さ用のゆるやかな昼の度合い：境界から離れるほど太陽が高い
float sunK(vec2 xz) {
  float s = dot(xz - pivot, bNormal);
  return smoothstep(2.0, -45.0, s);
}

// 空の方向が、どれだけ昼の側か。境界線は地平線の消失点からまっすぐ空へ伸びる
float daySky(vec3 rd) {
  vec2 h = normalize(rd.xz + 1e-5);
  float s = dot(h, bNormal);
  float w = 0.05 + max(rd.y, 0.0) * 0.9;   // 地平線ではくっきり、上空ほどぼんやり
  return smoothstep(w, -w, s);
}

// 境界のあたり（夕焼けの帯）
float twilight(float dk) {
  return 1.0 - abs(dk * 2.0 - 1.0);
}

// 昼の側の太陽：境界に近いほど低く、赤い
vec3 daySunDir(float dk) {
  float el = mix(0.02, 0.42, smoothstep(0.0, 1.0, dk));
  float az = atan(bDir.x, bDir.y) - 0.65;
  return normalize(vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az)));
}
vec3 daySunCol(float dk) {
  return mix(vec3(1.0, 0.42, 0.18) * 2.6, vec3(1.0, 0.94, 0.86) * 3.3, smoothstep(0.2, 0.95, dk));
}

// ---- 空 -------------------------------------------------------
vec3 stars(vec3 rd) {
  if (rd.y <= 0.0) return vec3(0.0);
  vec3 p = rd * 130.0;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash13(id);
  vec3 col = vec3(0.0);
  if (h > 0.989) {
    vec3 off = (vec3(hash13(id + 1.7), hash13(id + 3.1), hash13(id + 7.3)) - 0.5) * 0.5;
    float dd = length(f - off);
    float b = (h - 0.989) / 0.011;
    float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 4.0) + h * 300.0);
    vec3 tint = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash13(id + 9.9));
    col = tint * exp(-dd * dd * 22.0) * (0.15 + b * b * 1.6) * tw;
  }
  float band = exp(-pow(dot(rd, normalize(vec3(-0.55, 0.45, -0.7))) * 3.0, 2.0));
  col += vec3(0.04, 0.05, 0.08) * band * smoothstep(0.35, 0.75, fbm2(rd.xz / (rd.y + 0.3) * 3.0, 4));
  return col * smoothstep(0.0, 0.2, rd.y);
}

vec3 sky(vec3 rd) {
  float dk = daySky(rd);
  float tw = twilight(dk);
  float h = max(rd.y, 0.0);

  vec3 zen = mix(vec3(0.004, 0.006, 0.02), vec3(0.11, 0.28, 0.70), dk);
  vec3 hor = mix(vec3(0.02, 0.025, 0.06), vec3(0.66, 0.80, 0.96), dk);
  // 境界の帯は夕焼け
  zen = mix(zen, vec3(0.10, 0.07, 0.20), tw * 0.6);
  hor = mix(hor, vec3(1.0, 0.45, 0.25), tw * 0.9);
  // 夜の側の地平線は、雲の下の太陽で下からほのかに染まる
  hor += uUnderCol * 0.05 * (1.0 - dk);

  vec3 c = mix(hor, zen, 1.0 - exp(-h * mix(9.0, 5.0, dk)));
  c += stars(rd) * (1.0 - dk);

  // 昼の太陽
  vec3 sd = daySunDir(1.0);
  float s = max(dot(rd, sd), 0.0);
  c += daySunCol(1.0) * dk * (0.025 * pow(s, 4.0) + 0.14 * pow(s, 40.0) + 0.6 * pow(s, 600.0));
  c += daySunCol(1.0) * dk * smoothstep(0.99955, 0.99975, s) * 14.0;
  return c;
}

vec3 hazeColor(vec3 rd) {
  vec3 hd = normalize(vec3(rd.x, 0.015, rd.z));
  float dk = daySky(hd);
  vec3 c = sky(hd);
  // 昼は光を受けた遠くの雲海、夜は下から光る遠くの雲海
  c = mix(c, c * 0.85 + daySunCol(dk) * 0.12, 0.5 * dk);
  c += uUnderCol * 0.035 * (1.0 - dk);
  return c;
}

// ---- 雲の下 ---------------------------------------------------
// 昼の側は海、夜の側は雲の下で輝く太陽そのもの
vec3 below(vec3 ro, vec3 rd, float t) {
  vec3 p = ro + rd * t;
  float dk = dayAt(p.xz);

  // 海（昼）
  vec2 w = p.xz * 1.6;
  float e = 0.05;
  float h0 = fbm2(w + uTime * 0.25, 3);
  float hx = fbm2(w + vec2(e, 0.0) + uTime * 0.25, 3);
  float hz = fbm2(w + vec2(0.0, e) + uTime * 0.25, 3);
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.06, 1.0, -(hz - h0) / e * 0.06));
  float sk = sunK(p.xz);
  vec3 sd = daySunDir(sk);
  vec3 r = reflect(rd, n);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
  vec3 water = vec3(0.003, 0.03, 0.075) * daySunCol(sk) * 0.4 + vec3(0.005, 0.04, 0.10) * 0.5;
  vec3 sea = mix(water, sky(r) * 0.4, fres) + daySunCol(sk) * pow(max(dot(r, sd), 0.0), 180.0) * 2.0;
  float depth = (CLOUD_BOT - OCEAN_Y) / max(-rd.y, 0.05);
  sea = mix(vec3(0.05, 0.09, 0.16), sea, exp(-depth * 0.02));

  // 雲の下の太陽（夜）：のぞき込む向きが太陽に近いほどまぶしい
  float g = max(dot(rd, underSrc), 0.0);
  vec3 glow = uUnderCol * (0.28 + 0.9 * pow(g, 3.0) + 5.0 * pow(g, 40.0));

  return mix(glow, sea, dk);
}

// 夜の空気に立ちのぼる光の柱：
// 空気中の点から雲の下の太陽の方へたどり、雲に遮られていなければ光っている
vec3 lightShafts(vec3 ro, vec3 rd, float tEnd, float dither) {
  vec3 acc = vec3(0.0);
  float t = 0.4 + dither * 0.8;
  for (int i = 0; i < 44; i++) {
    if (t > tEnd) break;
    vec3 q = ro + rd * t;
    float dt = 0.3 + t * 0.045;
    float nk = 1.0 - dayAt(q.xz);
    if (nk > 0.01 && q.y > CLOUD_TOP - 0.5) {
      vec3 pc = q + underSrc * ((1.2 - q.y) / underSrc.y);
      float sdf = cloudSDF(pc, coverage(pc.xz, 2), false);
      float lit = smoothstep(0.0, 1.4, sdf);
      float fall = exp(-max(q.y - CLOUD_TOP, 0.0) * 0.32);   // 高くなるほど薄れる
      acc += uUnderCol * lit * nk * fall * dt * 0.05;
    }
    t += dt;
  }
  return acc;
}

// ---- 仕上げ ---------------------------------------------------
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

FN main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y * 2.0;

  // カメラ：雲海の上をゆっくり進む
  float tt = uTime;
  vec3 ro = vec3(sin(tt * 0.05) * 3.0, 7.2 + sin(tt * 0.13) * 0.25, tt * uSpeed);
  float yaw   = sin(tt * 0.031) * 0.05;
  float pitch = -0.08 + sin(tt * 0.07) * 0.01;
  vec3 fw = normalize(vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)));
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(uv.x * rt + uv.y * up + 2.0 * fw);

  // 境界線：カメラの少し先を通り、uBorder の向きに地平線まで伸びる
  pivot = vec2(ro.x, ro.z + 35.0);
  bDir = vec2(sin(uBorder), cos(uBorder));
  bNormal = vec2(bDir.y, -bDir.x);
  underSrc = normalize(vec3(0.25, -1.0, 0.35));

  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 7.3);

  vec3 bg = sky(rd);
  vec3 col = vec3(0.0);
  float T = 1.0;
  float tAir = 60.0;   // 光の柱を探す距離

  if (rd.y < 0.0) {
    float tEnter = (CLOUD_TOP - ro.y) / rd.y;
    float tExit  = min((CLOUD_BOT - ro.y) / rd.y, MAX_DIST);
    tAir = min(tEnter, 60.0);
    vec3 haze = hazeColor(rd);
    bg = below(ro, rd, (OCEAN_Y - ro.y) / rd.y);

    if (tEnter < MAX_DIST) {
      vec3 ambDay   = vec3(0.11, 0.28, 0.70) * 0.95 + vec3(0.66, 0.80, 0.96) * 0.08;
      vec3 ambNight = vec3(0.01, 0.015, 0.035);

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
          float dk = dayAt(p.xz);
          vec3 S = vec3(0.0);

          // 昼：上からの太陽
          if (dk > 0.01) {
            float sk = sunK(p.xz);
            sunDir = daySunDir(sk);
            float od = lightMarch(p, cov) * EXTINCTION;
            float c0 = dot(rd, sunDir);
            float ms = exp(-od) * mix(hg(c0, 0.65), hg(c0, -0.2), 0.35)
                     + 0.45 * exp(-od * 0.25)   * mix(hg(c0, 0.39), hg(c0, -0.12), 0.35)
                     + 0.18 * exp(-od * 0.0625) * mix(hg(c0, 0.23), hg(c0, -0.07), 0.35);
            vec3 amb = mix(ambDay * 0.2, ambDay, y01) * (0.55 + 0.45 * powder);
            S += dk * (daySunCol(sk) * ms * 5.5 * mix(0.5, 1.0, powder) + amb * mix(0.55, 1.0, sk));
          }
          // 夜：雲の下の太陽。雲は内側から、下ほど強く光る
          if (dk < 0.99) {
            sunDir = underSrc;
            float od = lightMarch(p, cov) * EXTINCTION;
            float ms = exp(-od) * 0.45
                     + 0.10 * exp(-od * 0.3)
                     + 0.02 * exp(-od * 0.08);
            float rim = (1.0 - powder) * (1.0 - y01) * 0.8;          // 縁の薄いところほど透けて光る
            S += (1.0 - dk) * (uUnderCol * ms * (2.6 + rim * 4.0) + ambNight * (0.4 + 0.6 * y01));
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

      // 空気遠近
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
    bg = mix(bg, hazeColor(rd), exp(-rd.y * 40.0) * 0.6);
  }

  col += T * bg;
  col += lightShafts(ro, rd, tAir, dither);

  col = aces(col * 0.7);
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

// ゲージ 0..1 → 境界線の向き。右へ動かすほど夜の側が広がる
const borderAngle = (b) => lerp(0.75, -0.75, b);

// 雲の下の太陽の色（切り替え時はフェード）
function underColor() {
  const to = UNDER_SUNS[underIndex].col;
  const t = constrain((millis() - underFade) / 1200, 0, 1);
  const e = t * t * (3 - 2 * t);
  const c = underFrom ? underFrom.map((v, i) => v + (to[i] - v) * e) : to;
  return c.map((v) => v * UNDER_POWER);
}

function nextUnder() {
  const cur = underColor().map((v) => v / UNDER_POWER);
  underFrom = cur;
  underFade = millis();
  underIndex = (underIndex + 1) % UNDER_SUNS.length;
  updateUI();
}

// ---- UI（キャンバスの中の左下）----------------------------------
function buildUI() {
  const bar = document.createElement('div');
  bar.className = 'ui';
  bar.innerHTML = `
    <button class="theme" title="雲の下の太陽の色 (p / クリック)"></button>
    <button class="play" title="境界を動かす (t)">▶</button>
    <span class="end">昼</span>
    <input class="gauge" type="range" min="0" max="1" step="0.001" />
    <span class="end">夜</span>
  `;
  document.body.appendChild(bar);
  ui.bar = bar;
  ui.theme = bar.querySelector('.theme');
  ui.play = bar.querySelector('.play');
  ui.gauge = bar.querySelector('.gauge');

  ui.gauge.value = border;
  ui.gauge.addEventListener('input', () => {
    border = parseFloat(ui.gauge.value);
    playing = false;
    updateUI();
  });
  ui.play.addEventListener('click', togglePlay);
  ui.theme.addEventListener('click', nextUnder);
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
  ui.theme.textContent = UNDER_SUNS[underIndex].name;
  ui.play.textContent = playing ? '❚❚' : '▶';
  if (document.activeElement !== ui.gauge) ui.gauge.value = border;
}

function togglePlay() {
  playing = !playing;
  // 今の位置から往復を始める
  playPhase = Math.asin(constrain(border * 2 - 1, -1, 1));
  updateUI();
}

// ---- p5 ------------------------------------------------------
function setup() {
  const [w, h] = canvasSize();
  cnv = createCanvas(w, h);
  pixelDensity(1);
  buildBuffer();
  buildUI();
  cnv.mouseClicked(nextUnder);
}

function draw() {
  if (playing) {
    playPhase += (deltaTime / 1000) * (TWO_PI / SWEEP_SECONDS);
    border = 0.5 + 0.5 * sin(playPhase);
  }
  updateUI();

  gfx.shader(cloudShader);
  cloudShader.setUniform('uRes', [gfx.width, gfx.height]);
  cloudShader.setUniform('uTime', millis() / 1000);
  cloudShader.setUniform('uBorder', borderAngle(border));
  cloudShader.setUniform('uUnderCol', underColor());
  cloudShader.setUniform('uCoverage', COVERAGE);
  cloudShader.setUniform('uSpeed', FLIGHT_SPEED);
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
  if (key === 'p') nextUnder();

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
