// ---------------------------------------------------------------
//  sea of clouds
//  雲の上から見下ろす雲海。GLSL のレイマーチングで雲を「体積」として描く。
//  太陽の光が雲の中を通り抜け、散乱し、弱まっていく様子を一画素ずつ計算する。
//  ときどき雲が切れて、その遥か下に海がのぞく。
//
//  操作
//    ドラッグ : 太陽を動かす（左右 = 方位 / 上下 = 高度）
//    q       : 画質切り替え（重いときは低画質に）
//    s       : GIF 保存（5 秒）
//    c       : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
let SUN_AZIMUTH   = 0.38;  // 太陽の方位（0 = 正面、+ で右）
let SUN_ELEVATION = 0.16;  // 太陽の高度（ラジアン。0.1 前後で朝焼け、0.8 で真昼）
let COVERAGE      = 0.66;  // 雲の量。下げると切れ間（海）が増える
let FLIGHT_SPEED  = 0.9;   // 雲の上を進む速さ
let RES_SCALES    = [0.5, 0.75, 1.0]; // q で巡回する内部解像度
// ----------------------------------------------------------------

let gfx;
let cloudShader;
let resIndex = 0;
let sun = { az: SUN_AZIMUTH, el: SUN_ELEVATION };
let dragFrom = null;

const VERT = `
precision highp float;
attribute vec3 aPosition;
void main() {
  // p5 の rect() は 0..1 の四角形を渡してくるので、そのまま画面全体に広げる
  gl_Position = vec4(aPosition.xy * 2.0 - 1.0, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;

uniform vec2  uRes;
uniform float uTime;
uniform vec2  uSun;      // x = 方位, y = 高度
uniform float uCoverage;
uniform float uSpeed;

#define CLOUD_BOT   0.0
#define CLOUD_TOP   4.0
#define OCEAN_Y   -14.0
#define MAX_DIST  170.0
#define EXTINCTION  3.2

vec3 sunDir;
vec3 sunCol;
vec3 skyZenith;
vec3 skyHorizon;
float dayK;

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
// 大きなスケールで「どこに雲があるか」を決める（0 = 切れ間 / 1 = 厚い雲）
float coverage(vec2 xz, int oct) {
  float c = fbm2(xz * 0.055 + vec2(13.1, 7.7), oct);
  return smoothstep(1.0 - uCoverage - 0.12, 1.0 - uCoverage + 0.10, c);
}

// 体積密度。雲頂の高さを coverage と 3D ノイズでうねらせ、
// 細かいノイズで縁を削って「もこもこ」させる
float density(vec3 p, float cov, bool detail) {
  float y01 = (p.y - CLOUD_BOT) / (CLOUD_TOP - CLOUD_BOT);
  if (y01 < 0.0 || y01 > 1.0) return 0.0;

  vec3 drift = vec3(uTime * 0.012, -uTime * 0.018, 0.0);

  // 雲の大きさのばらつき：場所ごとに「大きな塊」か「小さなちぎれ雲」かを決める
  float sz = fbm2(p.xz * 0.016 + vec2(-4.2, 9.1), 2);
  float big = smoothstep(0.36, 0.64, sz);

  // 大きな塊（低い周波数）と小さな雲（高い周波数）
  float nL = fbm3(p * vec3(0.07, 0.10, 0.07) + drift * 0.6, 2);
  float nS = fbm3(p * vec3(0.30, 0.40, 0.30) + drift * 1.4, detail ? 3 : 2);
  float n  = mix(nS, nL * 0.72 + nS * 0.28, big);

  // 雲頂の高さ（0..1）。小さな雲の場所は起伏を強めて、ひとつずつ離れさせる
  float topH = -0.22 + 1.12 * cov;
  float d = topH - y01 + (n - 0.5) * mix(1.45, 1.05, big);

  // 底はふんわり
  d *= smoothstep(0.0, 0.22, y01);
  if (d <= 0.0) return 0.0;

  if (detail) {
    // 縁だけを細かく削る（内部は保つ）
    float dn = fbm3(p * 0.85 + vec3(0.0, uTime * 0.04, uTime * 0.02), 3);
    // 1-|2n-1| で丸いこぶ状に（カリフラワーのような雲頂）
    float bl = 1.0 - abs(dn * 2.0 - 1.0);
    d -= (1.0 - bl) * 0.22 * (1.0 - smoothstep(0.0, 0.3, d));
    if (d <= 0.0) return 0.0;
  }
  return clamp(d * 5.5, 0.0, 1.0);
}

float hg(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159 * pow(1.0 + g2 - 2.0 * g * c, 1.5));
}

// 太陽方向に向かって雲がどれだけ詰まっているか（光学的厚み）
float lightMarch(vec3 p) {
  float od = 0.0;
  float stepL = 0.12;
  for (int i = 0; i < 6; i++) {
    p += sunDir * stepL;
    if (p.y > CLOUD_TOP) break;
    od += density(p, coverage(p.xz, 3), false) * stepL;
    stepL *= 1.55;
  }
  return od;
}

// ---- 空 -------------------------------------------------------
void setupLight() {
  float el = uSun.y;
  float az = uSun.x;
  sunDir = normalize(vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az)));
  dayK = smoothstep(0.02, 0.75, el);

  // 太陽が低いほど、大気を長く通って赤くなる
  vec3 low  = vec3(1.00, 0.55, 0.26);
  vec3 high = vec3(1.00, 0.94, 0.86);
  sunCol = mix(low, high, smoothstep(0.0, 0.55, el)) * mix(3.0, 3.6, dayK);
  sunCol *= smoothstep(-0.08, 0.06, el) * 0.9 + 0.1;

  skyZenith  = mix(vec3(0.09, 0.19, 0.46), vec3(0.11, 0.28, 0.70), dayK);
  skyHorizon = mix(vec3(0.98, 0.64, 0.42), vec3(0.66, 0.80, 0.96), dayK);
}

vec3 sky(vec3 rd) {
  float h = max(rd.y, 0.0);
  float sd = max(dot(rd, sunDir), 0.0);
  vec3 c = mix(skyHorizon, skyZenith, 1.0 - exp(-h * 6.5));
  // 太陽側の地平線はより明るく暖かく
  float sideK = pow(max(dot(normalize(vec3(rd.x, 0.0, rd.z)), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0), 3.0);
  c = mix(c, c * vec3(1.25, 1.05, 0.9), sideK * (1.0 - h) * (1.0 - dayK * 0.6));
  c += sunCol * (0.025 * pow(sd, 4.0) + 0.14 * pow(sd, 40.0) + 0.6 * pow(sd, 600.0));
  return c;
}

// 高いところに薄くかかる巻雲
vec3 cirrus(vec3 rd, vec3 c) {
  if (rd.y <= 0.0) return c;
  vec2 uv = rd.xz / (rd.y + 0.08) * 1.6 + vec2(uTime * 0.01, uTime * 0.004);
  vec2 st = vec2(uv.x * 0.35, uv.y * 1.6);           // 横に引き伸ばして筋状に
  float n = fbm2(st + fbm2(uv * 0.7, 3) * 1.5, 5);
  float m = smoothstep(0.55, 0.8, n) * smoothstep(0.0, 0.12, rd.y);
  float sd = max(dot(rd, sunDir), 0.0);
  vec3 cc = skyHorizon * 0.9 + sunCol * (0.15 + 0.5 * pow(sd, 8.0));
  return mix(c, cc, m * 0.25);
}

vec3 sunDisc(vec3 rd) {
  float sd = dot(rd, sunDir);
  return sunCol * smoothstep(0.99955, 0.99975, sd) * 14.0;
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

  // 波の法線（遠くからなので細かい起伏だけ）
  vec2 w = p.xz * 1.6;
  float e = 0.05;
  float h0 = fbm2(w + uTime * 0.25, 3);
  float hx = fbm2(w + vec2(e, 0.0) + uTime * 0.25, 3);
  float hz = fbm2(w + vec2(0.0, e) + uTime * 0.25, 3);
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.06, 1.0, -(hz - h0) / e * 0.06));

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

void main() {
  setupLight();

  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y * 2.0;

  // カメラ：雲海の上をゆっくり進み、わずかに揺れる
  float tt = uTime;
  vec3 ro = vec3(sin(tt * 0.05) * 3.0, 7.2 + sin(tt * 0.13) * 0.25, tt * uSpeed);
  float yaw   = sin(tt * 0.031) * 0.06;
  float pitch = -0.11 + sin(tt * 0.07) * 0.012;
  float roll  = sin(tt * 0.043) * 0.012;
  vec3 fw = normalize(vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)));
  vec3 rt = normalize(cross(vec3(sin(roll), cos(roll), 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(uv.x * rt + uv.y * up + 2.0 * fw);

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
        float cov = coverage(p.xz, 4);
        float d = density(p, cov, true);

        if (d > 0.002) {
          if (tFirst < 0.0) tFirst = t;
          float y01 = (p.y - CLOUD_BOT) / (CLOUD_TOP - CLOUD_BOT);
          float od = lightMarch(p) * EXTINCTION;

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
          dt *= 1.6; // 空っぽの空間は大股で
        }
        t += dt;
      }

      // 空気遠近：遠くの雲ほど霞に溶ける
      float tf = tFirst < 0.0 ? tEnter : tFirst;
      float fog = exp(-pow(tf / (MAX_DIST * 0.5), 2.0));
      col = mix(haze * (1.0 - T), col, fog);
      bg  = mix(haze, bg, fog);
      // 届かなかった遠方は雲海そのものが霞になる
      if (tExit >= MAX_DIST) {
        float farK = smoothstep(MAX_DIST * 0.55, MAX_DIST, tEnter);
        bg = mix(bg, haze, farK);
      }
    } else {
      bg = haze;
    }
  } else {
    bg = cirrus(rd, bg);
    bg += sunDisc(rd);
    // 地平線のすぐ上にもうっすら霞
    bg = mix(bg, hazeColor(rd), exp(-rd.y * 40.0) * 0.6);
  }

  col += T * bg;

  // 太陽のにじみ（画面全体にかかる淡いグロー）
  float sd = max(dot(rd, sunDir), 0.0);
  col += sunCol * 0.025 * pow(sd, 12.0);

  col = aces(col * 0.68);
  col = pow(col, vec3(1.0 / 2.2));

  // ビネット
  vec2 q = gl_FragCoord.xy / uRes;
  col *= 0.75 + 0.25 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.2);
  // ごく弱い粒子感
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) / 255.0;

  gl_FragColor = vec4(col, 1.0);
}
`;

function canvasSize() {
  // 雲海は横長が映えるので 16:9 で画面に収める
  let w = windowWidth - 40;
  let h = windowHeight - 40;
  if (w / h > 16 / 9) w = (h * 16) / 9;
  else h = (w * 9) / 16;
  return [floor(w), floor(h)];
}

function buildBuffer() {
  if (gfx) gfx.remove();
  const s = RES_SCALES[resIndex];
  gfx = createGraphics(max(2, floor(width * s)), max(2, floor(height * s)), WEBGL);
  gfx.pixelDensity(1);
  gfx.noStroke();
  cloudShader = gfx.createShader(VERT, FRAG);
}

function setup() {
  const [w, h] = canvasSize();
  createCanvas(w, h);
  pixelDensity(1);
  buildBuffer();
}

function draw() {
  gfx.shader(cloudShader);
  cloudShader.setUniform('uRes', [gfx.width, gfx.height]);
  cloudShader.setUniform('uTime', millis() / 1000);
  cloudShader.setUniform('uSun', [sun.az, sun.el]);
  cloudShader.setUniform('uCoverage', COVERAGE);
  cloudShader.setUniform('uSpeed', FLIGHT_SPEED);
  gfx.rect(0, 0, gfx.width, gfx.height);

  drawingContext.imageSmoothingEnabled = true;
  drawingContext.imageSmoothingQuality = 'high';
  image(gfx, 0, 0, width, height);
}

function mousePressed() {
  dragFrom = { x: mouseX, y: mouseY, az: sun.az, el: sun.el };
}

function mouseDragged() {
  if (!dragFrom) return;
  sun.az = dragFrom.az + ((mouseX - dragFrom.x) / width) * 2.0;
  sun.el = constrain(dragFrom.el - ((mouseY - dragFrom.y) / height) * 1.2, -0.05, 1.3);
}

function mouseReleased() {
  dragFrom = null;
}

function windowResized() {
  const [w, h] = canvasSize();
  resizeCanvas(w, h);
  buildBuffer();
}

function keyPressed() {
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
