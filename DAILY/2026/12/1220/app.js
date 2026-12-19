// ---------------------------------------------------------------
//  first light
//  暗闇の真ん中に、光の点がひとつだけある。
//  そこから粒子がこぼれ出し、渦を巻くベクトル場に捕まって、
//  まわりを回りながら光を溜めていく。
//  白かった光は、時間が経つにつれて 1〜2 色に染まっていく。
//  やがて場の引く力がゆるみ、渦は外へほどけ、光は糸になって散っていく。
//  暗闇に戻ったら、また別の点から生まれる。
//
//  操作
//    クリック / r : 次の誕生（シードを変える）
//    h     : 表示の切り替え
//    s     : GIF 保存（5 秒）
//    c     : 画像保存
// ---------------------------------------------------------------

// ---- 固定 -------------------------------------------------------
const MAX_PARTICLES = 4200; // 同時にいられる粒子の数
const TRAIL_FADE = 16;      // 軌跡が闇に戻る速さ（小さいほど長く残る）
const WHITE = [255, 250, 244];
const HUES = [
  [255, 70, 60],   // 紅
  [255, 150, 30],  // 橙
  [40, 150, 255],  // 空
  [140, 80, 255],  // 菫
  [70, 230, 110],  // 若葉
  [255, 60, 160],  // 桃
];
// ----------------------------------------------------------------

let seed = 12345;
let cycleSec;   // 生まれてからほどけるまでの秒数（シードごとに決まる）
let swirlDir;   // 渦の向き
let hues;       // この誕生で光が染まっていく色（1〜2 色）
let noiseOff;   // サイクルごとに場の模様を変える
let cycle = 0;

let particles = [];
let trail;
let simTime = 0;
let showHud = true;

// 動画（H.264）に変換するとき縦横が偶数でないと失敗するので、偶数に切り捨てる
const even = (v) => floor(v / 2) * 2;

function setup() {
  createCanvas(even(windowWidth), even(windowHeight));
  pixelDensity(1);
  begin();
}

function begin() {
  randomSeed(seed);
  noiseSeed(seed);
  cycleSec = random(20, 26);
  swirlDir = random() < 0.5 ? -1 : 1;
  hues = pickHues();
  noiseOff = random(1000);
  cycle = 0;
  simTime = 0;
  particles = [];
  if (trail) trail.remove();
  trail = createGraphics(width, height);
  trail.pixelDensity(1);
  trail.background(0);
}

// 1 色か 2 色を選ぶ
function pickHues() {
  const a = floor(random(HUES.length));
  if (random() < 0.5) return [HUES[a]];
  const b = (a + 1 + floor(random(HUES.length - 1))) % HUES.length;
  return [HUES[a], HUES[b]];
}

// なめらかな 0→1
const ease = (a, b, x) => {
  const t = constrain((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function phase() {
  return (simTime % cycleSec) / cycleSec;
}

function draw() {
  const dt = min(deltaTime, 50) / 1000;
  const before = floor(simTime / cycleSec);
  simTime += dt;
  if (floor(simTime / cycleSec) !== before) {
    // 闇に戻ったら、場の模様と渦の向きを変えて、もう一度生まれる
    cycle++;
    noiseOff = random(1000);
    swirlDir = random() < 0.5 ? -1 : 1;
    hues = pickHues();
    particles = [];
  }
  const p = phase();
  const S = min(width, height);

  // 軌跡を少しずつ闇へ戻す
  trail.noStroke();
  trail.fill(0, TRAIL_FADE);
  trail.rect(0, 0, width, height);

  // 生まれる量：はじめは点だけ、やがて溢れ、ほどけるころには止まる
  const emit = ease(0.04, 0.45, p) * (1 - ease(0.62, 0.8, p));
  const n = floor(emit * 70);
  for (let i = 0; i < n && particles.length < MAX_PARTICLES; i++) particles.push(new Mote(p, S));

  trail.blendMode(ADD);
  for (let i = particles.length - 1; i >= 0; i--) {
    const m = particles[i];
    m.step(dt, p, S);
    m.draw(trail, p, S);
    if (m.dead) particles.splice(i, 1);
  }
  trail.blendMode(BLEND);

  image(trail, 0, 0);
  drawSpark(p, S);
  if (showHud) drawHud();
}

// はじまりの一点。生まれてすぐに強くなり、光が溜まるにつれて溶けていく
function drawSpark(p, S) {
  const birth = ease(0.0, 0.06, p) * (1 - ease(0.5, 0.82, p));
  if (birth <= 0.001) return;
  const r = S * (0.006 + 0.03 * ease(0.0, 0.3, p));
  const ctx = drawingContext;
  blendMode(ADD);
  const g = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, r * 6);
  g.addColorStop(0, `rgba(255,252,246,${min(1, 1.6 * birth)})`);
  g.addColorStop(0.2, `rgba(255,248,238,${min(1, 1.1 * birth)})`);
  g.addColorStop(0.45, `rgba(255,246,236,${0.35 * birth})`);
  g.addColorStop(1, 'rgba(255,245,235,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, r * 6, 0, TWO_PI);
  ctx.fill();
  blendMode(BLEND);
}

// ベクトル場：中心へ引く力＋渦＋ゆらぎ＋外へほどく力
function field(x, y, p, S, orbit) {
  const dx = x - width / 2;
  const dy = y - height / 2;
  const r = max(1, sqrt(dx * dx + dy * dy));
  const ux = dx / r;
  const uy = dy / r;
  const tx = -uy * swirlDir;
  const ty = ux * swirlDir;

  const core = S * (0.02 + 0.15 * ease(0.05, 0.55, p)); // 光が溜まる半径は育っていく
  const target = core * orbit;
  const hold = 1 - ease(0.55, 0.85, p);                  // 引く力はやがてゆるむ
  const release = ease(0.6, 0.95, p);                    // 外へほどける力

  // 自分の軌道半径へ戻ろうとするばね
  const spring = ((target - r) / S) * 9 * hold;
  // 内側ほど速く回る渦
  const swirl = (0.35 + 0.65 * sqrt(core / (r + core * 0.25))) * (0.55 + 0.45 * hold);
  // ゆらぎ：ほどけるにつれて強くなる
  const a = noise(x * 0.004 + noiseOff, y * 0.004, simTime * 0.08 + cycle) * TWO_PI * 2.2;
  const turb = 0.12 + 0.75 * release;
  const out = release * (0.25 + 1.4 * (r / S));

  return {
    x: (ux * (spring + out) + tx * swirl + cos(a) * turb) * S * 0.12,
    y: (uy * (spring + out) + ty * swirl + sin(a) * turb) * S * 0.12,
  };
}

class Mote {
  constructor(p, S) {
    const a = random(TWO_PI);
    const r0 = abs(randomGaussian(0, S * 0.004));
    this.x = width / 2 + cos(a) * r0;
    this.y = height / 2 + sin(a) * r0;
    this.px = this.x;
    this.py = this.y;
    // それぞれが自分の軌道を持つ（内側に多く、ときどき外側）
    this.orbit = pow(random(), 0.9) * 1.25 + 0.01;
    this.speed = random(0.6, 1.25);
    this.age = 0;
    // 2 色のときは、生まれた向きで半分ずつ受け持つ（渦の中で 2 色が編まれる）
    this.hue = hues[hues.length === 2 && sin(a * 2 + noiseOff) > 0 ? 1 : 0];
    this.tintDelay = random(0, 0.12); // 染まり始めを少しずつずらす
    this.bright = random(0.5, 1);
    this.dead = false;
  }

  step(dt, p, S) {
    const v = field(this.x, this.y, p, S, this.orbit);
    this.px = this.x;
    this.py = this.y;
    this.x += v.x * dt * this.speed;
    this.y += v.y * dt * this.speed;
    this.age += dt;
    const r = dist(this.x, this.y, width / 2, height / 2);
    if (r > S * 0.75 || (p > 0.97 && random() < 0.2)) this.dead = true;
  }

  draw(g, p, S) {
    const r = dist(this.x, this.y, width / 2, height / 2);
    const born = constrain(this.age / 0.6, 0, 1);
    const far = 1 - ease(S * 0.25, S * 0.7, r);
    const end = 1 - ease(0.85, 0.99, p);
    const a = 32 * this.bright * born * far * end;
    if (a < 0.5) return;
    // 時間が経つほど、白から 1〜2 色へ染まっていく
    const t = ease(0.2 + this.tintDelay, 0.6 + this.tintDelay, p);
    const cr = lerp(WHITE[0], this.hue[0], t);
    const cg = lerp(WHITE[1], this.hue[1], t);
    const cb = lerp(WHITE[2], this.hue[2], t);
    g.stroke(cr, cg, cb, a);
    g.strokeWeight(1 + 0.4 * t);
    g.line(this.px, this.py, this.x, this.y);
  }
}

function drawHud() {
  noStroke();
  fill(255, 90);
  textSize(11);
  textAlign(RIGHT, BOTTOM);
  text(`seed ${seed}　クリックで次の誕生`, width - 14, height - 14);
}

function nextBirth() {
  seed = Math.floor(Math.random() * 999999) + 1;
  begin();
}

function mousePressed() {
  if (mouseX < 0 || mouseX > width || mouseY < 0 || mouseY > height) return;
  nextBirth();
}

function keyPressed() {
  if (key === 'r') nextBirth();
  if (key === 'h') showHud = !showHud;
  if (key === 's') saveGif(`mySketch-${round(new Date().getTime() / 100000)}`, 5);
  if (key === 'c') saveCanvas(`mySketch-${round(new Date().getTime() / 100000)}`, 'jpg');
}

function windowResized() {
  resizeCanvas(even(windowWidth), even(windowHeight));
  begin();
}
