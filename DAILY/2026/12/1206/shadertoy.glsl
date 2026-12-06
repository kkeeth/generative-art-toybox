// ---------------------------------------------------------------
//  above the cloud sea
//
//  An airliner flying over a sea of clouds.
//  Flat, posterized cloud layers scroll at different speeds (parallax);
//  colour edges are wobbled with noise for a paper-cut look.
//  Inspired by the techniques of "up in the cloud sea" by mdb.
//  Mouse: click / drag vertically to set the plane's altitude.
//  The palette cycles every few seconds.
//
//  雲海の上を飛ぶ旅客機。
//  雲は何枚もの平らな層を重ね、手前ほど速く流す（パララックス）。
//  色は数色だけに絞り、色の境目をノイズで揺らして切り絵のような面にする。
//  マウス：クリック / 上下にドラッグで飛行機の高度を変える。配色は時間で巡る。
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
#define FLIGHT_SPEED    1.0   // 雲の流れる速さ（全体の倍率）
#define PALETTE_SECONDS 18.0  // 配色が切り替わる間隔
#define FADE_SECONDS    1.4   // 配色を切り替えるときのフェード時間
// ----------------------------------------------------------------

// p5.js 版では JS から渡していた値。mainImage の最初で決める
#define uRes iResolution.xy
float uTime;
vec3  uPlane;    // x（画面幅比）, y, 機首の傾き
float uPlaneS;   // 飛行機の大きさ
vec3  uR0, uR1, uR2, uR3, uR4, uR5;
vec3  uSkyTop, uSkyMid, uSkyBot, uSun, uHaze, uMount;
vec3  uPlaneDark, uPlaneMid, uPlaneRim, uAccent, uWindow;
vec2  uSunPos;
float uNight;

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

void cloudLayer(inout vec3 col, vec2 p, float base, float amp, float freq,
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
void mountain(inout vec3 col, vec2 p, float base, float amp, float freq,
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

void edge(vec2 p, vec2 a, vec2 b, inout float d, inout float s) {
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

void drawPlane(inout vec3 col, vec2 p) {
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
void contrail(inout vec3 col, vec2 p) {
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
void wisps(inout vec3 col, vec2 p, float yOff, float width, float speed, float seed, float amount) {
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

// 配色。ramp は雲の色（影 → 光）6 段、sunPos は太陽（月）の位置 [x(画面幅比), y]
struct Pal {
  vec3 r[6];
  vec3 skyTop, skyMid, skyBot, sun, haze, mount;
  vec3 planeDark, planeMid, planeRim, accent, window;
  vec2 sunPos;
  float night;
};

Pal palette(int i) {
  Pal P;
  if (i == 0) {   // 夕凪
    P.r[0] = vec3(0.604, 0.478, 0.573);
    P.r[1] = vec3(0.769, 0.604, 0.639);
    P.r[2] = vec3(0.886, 0.722, 0.678);
    P.r[3] = vec3(0.957, 0.824, 0.733);
    P.r[4] = vec3(0.992, 0.902, 0.820);
    P.r[5] = vec3(1.000, 0.973, 0.933);
    P.skyTop = vec3(0.200, 0.251, 0.494);
    P.skyMid = vec3(0.769, 0.404, 0.427);
    P.skyBot = vec3(0.961, 0.706, 0.486);
    P.sun = vec3(1.000, 0.949, 0.800);
    P.haze = vec3(0.969, 0.804, 0.706);
    P.mount = vec3(0.353, 0.278, 0.400);
    P.planeDark = vec3(0.165, 0.114, 0.169);
    P.planeMid = vec3(0.333, 0.208, 0.263);
    P.planeRim = vec3(1.000, 0.812, 0.604);
    P.accent = vec3(1.000, 0.290, 0.227);
    P.window = vec3(1.000, 0.851, 0.627);
    P.sunPos = vec2(0.78, 0.56);
    P.night = 0.0;
  } else if (i == 1) {   // 朝凪
    P.r[0] = vec3(0.639, 0.671, 0.784);
    P.r[1] = vec3(0.761, 0.773, 0.863);
    P.r[2] = vec3(0.863, 0.851, 0.910);
    P.r[3] = vec3(0.933, 0.910, 0.941);
    P.r[4] = vec3(0.976, 0.957, 0.953);
    P.r[5] = vec3(1.000, 1.000, 1.000);
    P.skyTop = vec3(0.478, 0.643, 0.780);
    P.skyMid = vec3(0.902, 0.765, 0.788);
    P.skyBot = vec3(0.984, 0.910, 0.816);
    P.sun = vec3(1.000, 0.980, 0.941);
    P.haze = vec3(0.965, 0.902, 0.894);
    P.mount = vec3(0.467, 0.471, 0.604);
    P.planeDark = vec3(0.227, 0.263, 0.369);
    P.planeMid = vec3(0.416, 0.467, 0.584);
    P.planeRim = vec3(1.000, 0.953, 0.902);
    P.accent = vec3(1.000, 0.420, 0.420);
    P.window = vec3(0.965, 0.941, 1.000);
    P.sunPos = vec2(0.12, 0.72);
    P.night = 0.0;
  } else if (i == 2) {   // 白昼
    P.r[0] = vec3(0.643, 0.718, 0.796);
    P.r[1] = vec3(0.753, 0.808, 0.871);
    P.r[2] = vec3(0.851, 0.890, 0.929);
    P.r[3] = vec3(0.918, 0.945, 0.965);
    P.r[4] = vec3(0.965, 0.976, 0.988);
    P.r[5] = vec3(1.000, 1.000, 1.000);
    P.skyTop = vec3(0.173, 0.424, 0.714);
    P.skyMid = vec3(0.400, 0.643, 0.855);
    P.skyBot = vec3(0.753, 0.878, 0.949);
    P.sun = vec3(1.000, 1.000, 1.000);
    P.haze = vec3(0.886, 0.933, 0.965);
    P.mount = vec3(0.373, 0.459, 0.576);
    P.planeDark = vec3(0.200, 0.255, 0.310);
    P.planeMid = vec3(0.529, 0.588, 0.651);
    P.planeRim = vec3(1.000, 1.000, 1.000);
    P.accent = vec3(1.000, 0.231, 0.188);
    P.window = vec3(0.165, 0.212, 0.267);
    P.sunPos = vec2(0.66, 0.90);
    P.night = 0.0;
  } else if (i == 3) {   // 紅霞
    P.r[0] = vec3(0.604, 0.361, 0.471);
    P.r[1] = vec3(0.753, 0.486, 0.533);
    P.r[2] = vec3(0.871, 0.620, 0.588);
    P.r[3] = vec3(0.953, 0.749, 0.643);
    P.r[4] = vec3(1.000, 0.863, 0.737);
    P.r[5] = vec3(1.000, 0.949, 0.886);
    P.skyTop = vec3(0.165, 0.086, 0.251);
    P.skyMid = vec3(0.478, 0.165, 0.353);
    P.skyBot = vec3(0.886, 0.325, 0.353);
    P.sun = vec3(1.000, 0.878, 0.541);
    P.haze = vec3(0.941, 0.627, 0.557);
    P.mount = vec3(0.290, 0.165, 0.290);
    P.planeDark = vec3(0.102, 0.039, 0.102);
    P.planeMid = vec3(0.239, 0.102, 0.200);
    P.planeRim = vec3(1.000, 0.702, 0.420);
    P.accent = vec3(1.000, 0.878, 0.541);
    P.window = vec3(1.000, 0.812, 0.478);
    P.sunPos = vec2(0.55, 0.50);
    P.night = 0.0;
  } else {   // 月夜
    P.r[0] = vec3(0.243, 0.282, 0.471);
    P.r[1] = vec3(0.345, 0.388, 0.604);
    P.r[2] = vec3(0.471, 0.518, 0.722);
    P.r[3] = vec3(0.608, 0.651, 0.816);
    P.r[4] = vec3(0.753, 0.788, 0.910);
    P.r[5] = vec3(0.910, 0.929, 1.000);
    P.skyTop = vec3(0.035, 0.059, 0.173);
    P.skyMid = vec3(0.094, 0.133, 0.298);
    P.skyBot = vec3(0.216, 0.251, 0.478);
    P.sun = vec3(0.953, 0.937, 0.863);
    P.haze = vec3(0.353, 0.392, 0.588);
    P.mount = vec3(0.102, 0.125, 0.267);
    P.planeDark = vec3(0.016, 0.027, 0.102);
    P.planeMid = vec3(0.086, 0.114, 0.235);
    P.planeRim = vec3(0.776, 0.816, 1.000);
    P.accent = vec3(1.000, 0.231, 0.231);
    P.window = vec3(1.000, 0.824, 0.478);
    P.sunPos = vec2(0.80, 0.80);
    P.night = 1.0;
  }
  return P;
}

// 配色は時間で巡る（切り替わりの最後にフェード）
void setPalette(float t) {
  float k = t / PALETTE_SECONDS;
  int i0 = int(mod(floor(k), 5.0));
  int i1 = int(mod(floor(k) + 1.0, 5.0));
  float e = smoothstep(1.0 - FADE_SECONDS / PALETTE_SECONDS, 1.0, fract(k));
  Pal A = palette(i0);
  Pal B = palette(i1);
  uR0 = mix(A.r[0], B.r[0], e);
  uR1 = mix(A.r[1], B.r[1], e);
  uR2 = mix(A.r[2], B.r[2], e);
  uR3 = mix(A.r[3], B.r[3], e);
  uR4 = mix(A.r[4], B.r[4], e);
  uR5 = mix(A.r[5], B.r[5], e);
  uSkyTop = mix(A.skyTop, B.skyTop, e);
  uSkyMid = mix(A.skyMid, B.skyMid, e);
  uSkyBot = mix(A.skyBot, B.skyBot, e);
  uSun = mix(A.sun, B.sun, e);
  uHaze = mix(A.haze, B.haze, e);
  uMount = mix(A.mount, B.mount, e);
  uPlaneDark = mix(A.planeDark, B.planeDark, e);
  uPlaneMid = mix(A.planeMid, B.planeMid, e);
  uPlaneRim = mix(A.planeRim, B.planeRim, e);
  uAccent = mix(A.accent, B.accent, e);
  uWindow = mix(A.window, B.window, e);
  uSunPos = mix(A.sunPos, B.sunPos, e);
  uNight = mix(A.night, B.night, e);
}

// 飛行機：画面の縦横比に合わせて位置と大きさを決め、高度はマウス（なければゆっくり上下）
void setPlane(float clock) {
  float asp = iResolution.x / iResolution.y;
  float k = clamp((asp - 0.6) / (1.5 - 0.6), 0.0, 1.0);
  float x = mix(0.56, 0.4, k);
  uPlaneS = min(0.36, 0.68 * asp);

  float y, vel;
  if (iMouse.x > 0.0) {
    // クリック / ドラッグした高さ（画面の上ほど高く）
    y = mix(0.5, 0.82, clamp(iMouse.y / iResolution.y, 0.0, 1.0));
    vel = 0.0;
  } else {
    // ゆっくり高度を変える。上昇・下降の速さから機首の傾きを決める
    y   = 0.64 + 0.07 * sin(clock * 0.11) + 0.03 * sin(clock * 0.27 + 1.3);
    vel = 0.07 * 0.11 * cos(clock * 0.11) + 0.03 * 0.27 * cos(clock * 0.27 + 1.3);
  }
  float bob = sin(clock * 0.6) * 0.006;
  float pitch = clamp(vel * 1.6 * 6.0, -0.18, 0.18) + sin(clock * 0.45) * 0.02;
  uPlane = vec3(x, y + bob, pitch);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  uTime = iTime * FLIGHT_SPEED;
  setPalette(iTime);
  setPlane(uTime);

  aspect = uRes.x / uRes.y;
  px = 1.0 / uRes.y;
  vec2 p = fragCoord / uRes.y;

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
  col *= 0.965 + 0.035 * fbm(fragCoord * 0.35, 2);
  col *= 0.97 + 0.03 * hash12(fragCoord);
  col += (hash12(fragCoord + 7.0) - 0.5) / 255.0; // グラデーションの縞を防ぐ
  vec2 q = fragCoord / uRes;
  col *= 0.82 + 0.18 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.25);

  fragColor = vec4(col, 1.0);
}
