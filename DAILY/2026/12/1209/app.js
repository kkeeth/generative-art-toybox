// ---------------------------------------------------------------
//  irodori
//  色とりどりの羽をもつ鳥を、平たい色面だけで描く。
//  顔と体の模様は大きな色の帯といくつかの斑点だけにして、
//  にぎやかさは翼と尾羽にまかせる。
//
//  操作
//    クリック / r : 羽の色の並びを変える
//    s           : GIF 保存（5 秒）
//    c           : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
const FLAP_SECONDS = 3.2; // 羽ばたき 1 回の秒数
const FLAP_ANGLE = 0.1;   // 羽ばたきの振れ幅（ラジアン）
// ----------------------------------------------------------------

const BG = '#0a0b12';
const NAVY = '#16205a';

// 色相の輪。隣どうしの色で羽にグラデーションをかける
const SPECTRUM = [
  '#1b2a78', // 紺
  '#1f6fc5', // 青
  '#2aa3b8', // 青緑
  '#2e8b57', // 緑
  '#f5c518', // 黄
  '#f7931e', // 橙
  '#e8361f', // 赤
  '#b0203f', // 紅
  '#6a2c74', // 紫
  '#3a1f63', // 菫
];
const COOL = [0, 1, 2, 3, 8, 9];
const WARM = [4, 5, 6, 7];

let W;
let seed;
let lastK = -1;

function setup() {
  W = floor((min(windowWidth, windowHeight) - 50) / 2) * 2;
  createCanvas(W, W);
  seed = floor(random(1e6));
}

function draw() {
  background(BG);
  randomSeed(seed);
  lastK = -1;

  const phase = (millis() / 1000 / FLAP_SECONDS) * TAU;
  const flap = sin(phase);

  push();
  scale(W / 1000);
  // 1000 x 1000 の座標で描いて、全体を少し縮めて中央に寄せる
  translate(500, 500);
  scale(0.86);
  translate(-560, -500 + sin(phase - 1.2) * 6);

  drawTail(phase);
  drawWing(flap);
  drawBody();
  drawHead();

  pop();
}

// ---- 羽 1 枚 -----------------------------------------------------
// (x, y) から角度 a0 で伸び、先へ行くほど curl だけ向きを変える刃のような羽。
function feather(x, y, a0, len, w, curl, c1, c2) {
  const n = 28;
  const L = [];
  const R = [];
  const C = [];
  let px = x;
  let py = y;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = a0 + curl * t * t;
    if (i > 0) {
      px += (cos(a) * len) / n;
      py += (sin(a) * len) / n;
    }
    const hw = w * 0.5 * (0.18 * (1 - t) + 0.82 * sin(PI * pow(t, 0.62)));
    const nx = -sin(a);
    const ny = cos(a);
    L.push([px + nx * hw, py + ny * hw]);
    R.push([px - nx * hw * 0.55, py - ny * hw * 0.55]);
    C.push([px + nx * hw * 0.2, py + ny * hw * 0.2]);
  }

  noStroke();
  fill(c1);
  const g = drawingContext.createLinearGradient(x, y, C[n][0], C[n][1]);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  drawingContext.fillStyle = g;
  beginShape();
  for (const p of L) vertex(p[0], p[1]);
  for (let i = R.length - 1; i >= 0; i--) vertex(R[i][0], R[i][1]);
  endShape(CLOSE);

  // 羽軸の細い線
  noFill();
  stroke(255, 60);
  strokeWeight(1.3);
  beginShape();
  for (let i = 3; i < n - 4; i++) vertex(C[i][0], C[i][1]);
  endShape();
}

// 隣り合う羽が同じ色にならないように、色相の輪から 2 色を選ぶ
function pickColors(pool = null) {
  const n = SPECTRUM.length;
  let k;
  do {
    k = pool ? random(pool) : floor(random(n));
  } while (k === lastK);
  lastK = k;
  const d = random() < 0.5 ? 1 : -1;
  return [SPECTRUM[k], SPECTRUM[(k + d + n) % n]];
}

// ---- 尾羽 --------------------------------------------------------
function drawTail(phase) {
  const sway = sin(phase - 2) * 0.04;

  // 左下へ巻く 2 本
  const curls = [
    [430, 680, 100, 300, 1.7],
    [445, 690, 110, 250, 1.4],
  ];
  for (const [x, y, deg, len, curl] of curls) {
    const [c1, c2] = pickColors(WARM);
    feather(x, y, radians(deg) + sway, len, 26, curl, c1, c2);
  }

  const N = 13;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const a = radians(lerp(10, 85, u)) + random(-0.03, 0.03) + sway * (0.5 + u);
    const len = (lerp(470, 250, u) + 40 * sin(PI * u)) * random(0.92, 1.05);
    const w = lerp(46, 32, u);
    const curl = lerp(0.12, 0.3, u);
    const [c1, c2] = pickColors();
    feather(455 + u * 10, 640 + u * 20, a, len, w, curl, c1, c2);
  }
}

// ---- 翼 ----------------------------------------------------------
function drawWing(flap) {
  const sx = 420;
  const sy = 470;

  push();
  translate(sx, sy);
  rotate(flap * FLAP_ANGLE);
  translate(-sx, -sy);

  // 風切羽：右下から左上へ重ねていく（左上の短い羽が手前）
  const N = 13;
  for (let i = N - 1; i >= 0; i--) {
    const u = 1 - i / (N - 1);
    const rx = lerp(420, 500, u);
    const ry = lerp(470, 430, u);
    const a = radians(lerp(-112, -14, u)) + random(-0.03, 0.03);
    const len = (lerp(300, 440, u) + 250 * sin(PI * pow(u, 0.9))) * random(0.93, 1.05) * (1 - flap * 0.04);
    const w = 60 + 14 * sin(PI * u);
    const curl = lerp(0.45, 0.12, u);
    const [c1, c2] = pickColors();
    feather(rx, ry, a, len, w, curl, c1, c2);
  }

  // 下段の寒色の扇
  const M = 9;
  for (let i = 0; i < M; i++) {
    const u = i / (M - 1);
    const a = radians(lerp(-12, 40, u)) + flap * FLAP_ANGLE * -0.4;
    const len = (230 + 100 * sin(PI * u)) * random(0.92, 1.06);
    const [c1, c2] = pickColors(COOL);
    feather(lerp(430, 470, u), lerp(490, 540, u), a, len, 34, 0.1, c1, c2);
  }

  // 付け根の暖色の短い羽
  const K = 9;
  for (let i = 0; i < K; i++) {
    const u = i / (K - 1);
    const a = radians(lerp(-80, 20, u)) + random(-0.05, 0.05);
    const len = lerp(120, 170, sin(PI * u)) * random(0.9, 1.1);
    const [c1, c2] = pickColors(WARM);
    feather(lerp(430, 480, u), lerp(470, 480, u), a, len, 30, 0.25, c1, c2);
  }

  pop();
}

// ---- 胴体 --------------------------------------------------------
function bodyPath() {
  const p = new Path2D();
  p.moveTo(215, 420);
  p.bezierCurveTo(190, 470, 215, 560, 260, 600);
  p.bezierCurveTo(300, 650, 370, 690, 420, 680);
  p.bezierCurveTo(470, 670, 500, 610, 480, 560);
  p.bezierCurveTo(470, 500, 440, 450, 390, 430);
  p.bezierCurveTo(340, 410, 320, 360, 290, 345);
  p.bezierCurveTo(250, 330, 200, 380, 215, 420);
  p.closePath();
  return p;
}

function band(cx, cy, deg, len, thick, col) {
  push();
  translate(cx, cy);
  rotate(radians(deg));
  noStroke();
  fill(col);
  rectMode(CENTER);
  rect(0, 0, len, thick, thick / 2);
  pop();
}

function drawBody() {
  const ctx = drawingContext;
  const path = bodyPath();

  const g = ctx.createLinearGradient(260, 380, 430, 680);
  g.addColorStop(0, '#2a3f9a');
  g.addColorStop(1, NAVY);
  ctx.fillStyle = g;
  ctx.fill(path);

  ctx.save();
  ctx.clip(path);

  // 胸の斜めの帯
  const dirX = cos(radians(-28 + 90));
  const dirY = sin(radians(-28 + 90));
  const stripes = [
    [0, 30, '#f5c518'],
    [30, 16, '#f7931e'],
    [56, 26, '#e8361f'],
    [92, 12, '#1f6fc5'],
  ];
  for (const [d, th, col] of stripes) {
    band(250 + dirX * d, 470 + dirY * d, -28, 420, th, col);
  }

  // お腹の大きな橙
  const r = ctx.createRadialGradient(440, 600, 10, 430, 590, 120);
  r.addColorStop(0, '#fbd34a');
  r.addColorStop(1, '#f7931e');
  noStroke();
  fill('#f7931e');
  ctx.fillStyle = r;
  ellipse(430, 600, 190, 170);

  // 小さな緑の斑点
  fill('#2e8b57');
  circle(372, 556, 58);

  ctx.restore();
}

// ---- 頭 ----------------------------------------------------------
function drawHead() {
  const ctx = drawingContext;

  // くちばし
  const beak = new Path2D();
  beak.moveTo(210, 340);
  beak.bezierCurveTo(170, 345, 138, 395, 148, 450);
  beak.bezierCurveTo(160, 418, 180, 400, 214, 392);
  beak.closePath();
  const bg = ctx.createLinearGradient(210, 340, 148, 450);
  bg.addColorStop(0, '#1f6fc5');
  bg.addColorStop(1, NAVY);
  ctx.fillStyle = bg;
  ctx.fill(beak);
  noFill();
  stroke(255, 70);
  strokeWeight(1.6);
  bezier(200, 350, 175, 360, 156, 395, 153, 430);

  // 頭
  push();
  translate(252, 362);
  rotate(-0.15);
  noStroke();
  fill('#3a2470');
  const hg = ctx.createLinearGradient(-60, -50, 50, 50);
  hg.addColorStop(0, '#3a2470');
  hg.addColorStop(1, NAVY);
  ctx.fillStyle = hg;
  ellipse(0, 0, 128, 108);
  pop();

  // 冠羽
  feather(222, 326, radians(-28), 175, 34, 0.95, '#1f6fc5', '#2aa3b8');
  feather(238, 320, radians(-20), 145, 26, 0.85, '#1b2a78', '#1f6fc5');

  // 目の上の金の帯と赤い線
  noFill();
  strokeCap(ROUND);
  stroke('#f5c518');
  strokeWeight(12);
  bezier(205, 340, 235, 318, 280, 318, 318, 332);
  stroke('#e8361f');
  strokeWeight(5);
  bezier(210, 352, 240, 336, 275, 336, 305, 346);

  // 頬の青緑
  stroke('#2aa3b8');
  strokeWeight(6);
  bezier(222, 390, 248, 398, 280, 396, 302, 384);

  // 目
  noStroke();
  fill('#f7931e');
  circle(232, 360, 30);
  fill('#120a1e');
  circle(232, 360, 14);
  fill(255);
  circle(228, 356, 4.5);
}

function mousePressed() {
  seed = floor(random(1e6));
}

function keyPressed() {
  if (key === 'r') seed = floor(random(1e6));

  if (key === 's') {
    saveGif(`mySketch-${round(new Date().getTime() / 100000)}`, 5);
  }

  if (key === 'c') {
    saveCanvas(`mySketch-${round(new Date().getTime() / 100000)}`, 'jpeg');
  }
}
