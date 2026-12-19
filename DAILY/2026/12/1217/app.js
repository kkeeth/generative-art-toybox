// ---------------------------------------------------------------
//  a few lights in the crowd
//  朝の駅の通路を、灰色の人波が流れていく。
//  それを、頭 2〜3 個ぶん上から見下ろしている。
//  人波のところどころ（0.5% ほど）に、光が灯っている。
//  光はその人にとどまり、その人と一緒に歩いていく。
//  深く響いた人には大きな光、クスッとした人には小さな光。色はいろいろ。
//  見える範囲にいるあいだは光り続け、通り過ぎれば見えなくなる。
//  また別の誰かに、光が灯る。
//
//  操作
//    クリック / タップ : その人に光を灯す
//    h     : 表示の切り替え
//    s     : GIF 保存（5 秒）
//    c     : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
let CROWD         = 1600;   // 通路にいる人の数
let LIT_RATIO     = 0.005;  // 光が灯っている人の割合（0.005 = 0.5%）
let EYE_ABOVE     = 0.6;    // 目の高さ。頭の上から何 m 上か（頭 1 個 ≒ 0.23 m）
let WALK_SPEED    = 1.0;    // 歩く速さの倍率
let HALL_WIDTH    = 14;     // 通路の幅（m）
let TOWARD_RATIO  = 0.22;   // こちらへ向かって歩く人の割合（残りは奥へ）
let BIG_LIGHTS    = 3.0;    // 大きくなるほど、大きな光が少なくなる
let LIGHT_SIZE    = 1.0;    // 光の大きさの倍率
let FADE_IN_SEC   = 2.5;    // 光が灯るまでの秒数
// ----------------------------------------------------------------

// 光の色（いろいろな色）
const LIGHT_COLORS = [
  [255, 168, 72],  // 橙
  [255, 112, 150], // 桃
  [96, 210, 255],  // 空
  [180, 255, 120], // 若葉
  [190, 140, 255], // 菫
  [255, 226, 110], // 金
  [255, 96, 80],   // 紅
];

// 灰色の世界
const FLOOR_NEAR = [92, 94, 98];
const FLOOR_FAR  = [140, 142, 146];
const SUITS = [
  [46, 48, 52], [58, 60, 64], [70, 72, 76], [84, 86, 90], [100, 101, 104],
];
const HAIRS = [
  [26, 26, 28], [38, 37, 36], [52, 50, 48], [74, 72, 70],
];

const Z_NEAR = 2.4;   // いちばん手前（m）
const Z_FAR = 42;     // いちばん奥（m）
const HEAD_R = 0.1;   // 頭の半径（m）
const SHOULDER = 0.24; // 頭のてっぺんから肩までの高さ（m）

let people = [];
let focal, horizonY;
let showHud = true;
let litCountShown = 0;

// 動画（H.264）に変換するとき縦横が偶数でないと失敗するので、偶数に切り捨てる
const even = (v) => floor(v / 2) * 2;

function canvasSize() {
  if (windowHeight > windowWidth || windowWidth < 700 || windowHeight < 500) {
    return [even(windowWidth), even(windowHeight)];
  }
  let w = windowWidth - 40;
  let h = windowHeight - 40;
  if (w / h > 16 / 9) w = (h * 16) / 9;
  else h = (w * 9) / 16;
  return [even(w), even(h)];
}

function setup() {
  const [w, h] = canvasSize();
  createCanvas(w, h);
  pixelDensity(min(2, displayDensity()));
  setView();
  for (let i = 0; i < CROWD; i++) people.push(newPerson(true));
  // はじめから 0.5% ほどに光を灯しておく（灯り終えた状態で）
  const n = round(CROWD * LIT_RATIO);
  for (let i = 0; i < n; i++) light(random(people), true);
}

function setView() {
  // 目の高さが低いので、地平線は画面の上のほうに来る
  horizonY = height * 0.16;
  focal = width * 0.9;
}

function newPerson(anywhere) {
  const toward = random() < TOWARD_RATIO;
  let z;
  if (anywhere) z = Z_NEAR + pow(random(), 0.7) * (Z_FAR - Z_NEAR);
  else z = toward ? Z_FAR + random(2) : Z_NEAR - random(0.6);
  return {
    x: random(-0.5, 0.5) * HALL_WIDTH,
    z,
    dir: toward ? -1 : 1,
    speed: random(1.0, 1.6) * (toward ? 0.95 : 1),
    sway: random(-0.08, 0.08),
    phase: random(TWO_PI),
    suit: random(SUITS),
    hair: random(HAIRS),
    shoulderW: random(0.19, 0.25),
    lit: null,
  };
}

function light(p, instant = false) {
  if (!p || p.lit) return;
  p.lit = {
    col: random(LIGHT_COLORS),
    // ほとんどは小さな光、ときどき大きな光
    power: 0.12 + pow(random(), BIG_LIGHTS) * 0.88,
    born: instant ? -1e9 : millis(),
  };
}

function draw() {
  const dt = min(deltaTime, 50) / 1000;

  drawFloor();

  // 歩く
  let litNow = 0;
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    p.z += p.dir * p.speed * WALK_SPEED * dt;
    p.x += p.sway * dt;
    p.phase += p.speed * WALK_SPEED * dt * 5.5;
    if (abs(p.x) > HALL_WIDTH / 2) p.sway *= -1; // 通路の壁で向きを変える
    const out = p.z > Z_FAR + 2 || p.z < Z_NEAR - 0.9;
    if (out) people[i] = newPerson(false); // 見える範囲から出たら、光ごと見えなくなる
    if (people[i].lit) litNow++;
  }
  litCountShown = litNow;

  // 0.5% を保つように、ときどき誰かに光が灯る
  const target = CROWD * LIT_RATIO;
  if (litNow < target && random() < (target - litNow) * 0.02) {
    light(random(people.filter((p) => !p.lit && p.z > 4)));
  }

  // 奥から手前へ描く
  people.sort((a, b) => b.z - a.z);
  for (const p of people) drawPerson(p);

  // 光は人の上に重ねる（足し算で）
  blendMode(ADD);
  for (const p of people) if (p.lit) drawLight(p);
  blendMode(BLEND);

  if (showHud) drawHud();
}

function project(x, z, below) {
  // below: 目の高さからどれだけ下か（m）
  return {
    sx: width / 2 + (focal * x) / z,
    sy: horizonY + (focal * below) / z,
    s: focal / z,
  };
}

function drawFloor() {
  // 奥ほど霞んで明るい灰色、手前ほど暗い灰色
  const ctx = drawingContext;
  const g = ctx.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, `rgb(${FLOOR_FAR.join(',')})`);
  g.addColorStop(0.35, `rgb(${lerpArr(FLOOR_FAR, FLOOR_NEAR, 0.45).join(',')})`);
  g.addColorStop(1, `rgb(${FLOOR_NEAR.join(',')})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
}

function lerpArr(a, b, t) {
  return [0, 1, 2].map((i) => round(a[i] + (b[i] - a[i]) * t));
}

function fogged(c, z) {
  const t = constrain((z - Z_NEAR) / (Z_FAR - Z_NEAR), 0, 1);
  return lerpArr(c, FLOOR_FAR, pow(t, 0.8) * 0.85);
}

function drawPerson(p) {
  if (p.z < Z_NEAR * 0.7) return;
  const bob = sin(p.phase) * 0.012;
  const head = project(p.x, p.z, EYE_ABOVE + HEAD_R + bob);
  const sh = project(p.x, p.z, EYE_ABOVE + SHOULDER + bob);
  const s = head.s;
  if (head.sy > height + s * 0.6) return;

  // 灯っている人は、服にも少しだけ色が移る
  let suit = fogged(p.suit, p.z);
  let hair = fogged(p.hair, p.z);
  if (p.lit) {
    const k = litAmount(p) * 0.35 * p.lit.power;
    suit = lerpArr(suit, p.lit.col, k);
    hair = lerpArr(hair, p.lit.col, k * 0.6);
  }

  noStroke();
  // 肩と背中（上から見ると、頭の下に横長の楕円）
  fill(suit);
  ellipse(sh.sx, sh.sy, p.shoulderW * 2 * s, 0.2 * s);
  rect(sh.sx - p.shoulderW * s, sh.sy, p.shoulderW * 2 * s, 0.5 * s, 0.08 * s);
  // 頭
  fill(hair);
  ellipse(head.sx, head.sy, HEAD_R * 2 * s, HEAD_R * 2.1 * s);
}

function litAmount(p) {
  if (!p.lit) return 0;
  const t = (millis() - p.lit.born) / 1000 / FADE_IN_SEC;
  return constrain(t, 0, 1);
}

function drawLight(p) {
  const a = litAmount(p);
  if (a <= 0) return;
  const head = project(p.x, p.z, EYE_ABOVE + SHOULDER * 0.6);
  const [r, g, b] = p.lit.col;
  const pw = p.lit.power;
  const rad = min((0.25 + pw * 1.6) * LIGHT_SIZE * head.s, height * 0.3);
  // かすかに呼吸する
  const breath = 0.9 + 0.1 * sin(millis() * 0.0016 + p.phase);
  const alpha = a * breath * (0.45 + 0.55 * pw);

  const ctx = drawingContext;
  const grad = ctx.createRadialGradient(head.sx, head.sy, 0, head.sx, head.sy, rad);
  grad.addColorStop(0, `rgba(${r},${g},${b},${0.95 * alpha})`);
  grad.addColorStop(0.12, `rgba(${r},${g},${b},${0.6 * alpha})`);
  grad.addColorStop(0.4, `rgba(${r},${g},${b},${0.18 * alpha})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(head.sx, head.sy, rad, 0, TWO_PI);
  ctx.fill();
}

function drawHud() {
  noStroke();
  fill(255, 160);
  textFont('Hiragino Sans, Noto Sans JP, system-ui, sans-serif');
  textSize(12);
  textAlign(LEFT, BOTTOM);
  text(`光っている人 ${litCountShown} / ${CROWD}　クリックで灯す　h で非表示`, 14, height - 12);
}

function mousePressed() {
  // いちばん手前で、カーソルに近い人に灯す
  let best = null;
  let bestD = Infinity;
  for (const p of people) {
    if (p.lit || p.z < Z_NEAR) continue;
    const head = project(p.x, p.z, EYE_ABOVE + HEAD_R);
    const d = dist(mouseX, mouseY, head.sx, head.sy) / max(head.s * 0.3, 6);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best && bestD < 3) {
    light(best);
    best.lit.born = millis() - FADE_IN_SEC * 400; // 自分で灯した光は少し早く灯る
  }
}

function keyPressed() {
  if (key === 'h') showHud = !showHud;
  if (key === 's') saveGif(`mySketch-${round(new Date().getTime() / 100000)}`, 5);
  if (key === 'c') saveCanvas(`mySketch-${round(new Date().getTime() / 100000)}`, 'jpg');
}

function windowResized() {
  const [w, h] = canvasSize();
  resizeCanvas(w, h);
  setView();
}
