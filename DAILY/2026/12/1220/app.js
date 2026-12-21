// ---------------------------------------------------------------
//  first light
//  暗闇の真ん中に、光の点がひとつだけある。
//  そこから粒子がこぼれ出し、渦を巻くベクトル場に捕まって、
//  まわりを回りながら光を溜めていく。
//  見ている視点は、ゆっくりとそのまわりを回っている。
//  白かった光は、時間が経つにつれて 3 色に染まっていく。
//  やがて場の引く力がゆるみ、光は四方へ散らばって、霧のように消えていく。
//  まわりには小さな星が散らばっていて、視点と一緒にゆっくり流れていく。
//  暗闇に戻ったら、また別の点から生まれる。
//
//  操作
//    クリック / r : 次の誕生（シードを変える）
//    h     : 表示の切り替え
//    s     : GIF 保存（5 秒）
//    c     : 画像保存
// ---------------------------------------------------------------

// ---- 固定 -------------------------------------------------------
const MAX_PARTICLES = 7000; // 同時にいられる粒子の数
const TRAIL_FADE = 10;      // 軌跡が闇に戻る速さ（小さいほど長く残る）
const WHITE = [255, 250, 244];
const HUES = [
  [235, 60, 205],  // 赤紫
  [255, 80, 170],  // 牡丹
  [180, 70, 255],  // 紫
  [130, 90, 255],  // 菫
];
// ところどころにうっすら混ざる差し色
const GLINTS = [
  [70, 225, 200],  // 青緑
  [255, 220, 90],  // 黄
];
// ----------------------------------------------------------------

let seed = 12345;
let cycleSec;   // 生まれてからほどけるまでの秒数（シードごとに決まる）
let axis;       // 渦の軸（3 次元、誕生ごとに傾きが変わる）
let rivers = []; // 球をつくる光の川（それぞれ軸と半径を持ち、同じ川の粒子は束になって流れる）
let hues;       // この誕生で光が染まっていく色（3 色）
let noiseOff;   // サイクルごとに場の模様を変える
let cycle = 0;

let particles = [];
let trail;
let simTime = 0;
let showHud = true;
let stars = [];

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
  cycleSec = random(48, 64);
  axis = randomAxis();
  rivers = makeRivers();
  hues = pickHues();
  noiseOff = random(1000);
  cycle = 0;
  simTime = 0;
  particles = [];
  if (trail) trail.remove();
  trail = createGraphics(width, height);
  trail.pixelDensity(1);
  // 線の端を丸めない。丸いと、毎フレームの短い線のつなぎ目が重なって足し算で明るくなり、
  // 軌跡が点の数珠つなぎ（デジタルっぽい見た目）になる
  trail.strokeCap(SQUARE);
  trail.background(0);
  makeStars();
}

// 宇宙の小さな星たち（遠くの球面に散らばる。シードごとに並びが変わる）
function makeStars() {
  stars = [];
  for (let i = 0; i < 900; i++) {
    const d = p5.Vector.random3D();
    stars.push({
      x: d.x, y: d.y, z: d.z,
      size: 0.5 + pow(random(), 6) * 2.2,
      bright: 70 + pow(random(), 2) * 170,
      tw: random(TWO_PI),
      tws: random(0.4, 1.6),
    });
  }
}

function drawStars() {
  const S = min(width, height);
  const R = S * 6;
  noStroke();
  for (const st of stars) {
    const s = project(st.x * R, st.y * R, st.z * R);
    if (!s.ok || s.x < 0 || s.x > width || s.y < 0 || s.y > height) continue;
    const a = st.bright * (0.75 + 0.25 * sin(simTime * st.tws + st.tw));
    fill(235, 238, 255, a);
    circle(s.x, s.y, st.size);
  }
}

// 渦の軸：画面に対して少し傾いた向き
function randomAxis() {
  const v = createVector(random(-0.6, 0.6), random(-1, -0.4) * (random() < 0.5 ? 1 : -1), random(-0.6, 0.6));
  return v.normalize();
}

// 視点：ゆっくり水平に回り、少し上から見下ろす
function project(x, y, z) {
  const S = min(width, height);
  const yaw = simTime * 0.11;
  const pitch = 0.38;
  const cy = cos(yaw), sy = sin(yaw);
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;
  const cp = cos(pitch), sp = sin(pitch);
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;
  const camD = S * 1.5;
  const ok = camD + z2 > camD * 0.35; // 視点より後ろのものは描かない
  const f = camD / max(camD * 0.2, camD + z2);
  return { x: width / 2 + x1 * f, y: height / 2 + y2 * f, f, ok };
}

// 光の川：全体の軸のまわりに、等しい間隔で傾けた軸を持つ数本の帯。
// 半径を少しずつ変えて、何本もの川が重なり合って球をつくる
function makeRivers() {
  const k = floor(random(7, 10)); // 本数を減らし、1 本あたりの粒子を増やして川を太くする
  const tilt = random(0.55, 0.95);           // 全体の軸からの傾き
  const ref = abs(axis.y) < 0.9 ? createVector(0, 1, 0) : createVector(1, 0, 0);
  const u = p5.Vector.cross(axis, ref).normalize();
  const w = p5.Vector.cross(axis, u).normalize();
  const spin = random(TWO_PI);
  const list = [];
  for (let i = 0; i < k; i++) {
    const a = spin + (TWO_PI * i) / k;
    const side = p5.Vector.add(p5.Vector.mult(u, cos(a)), p5.Vector.mult(w, sin(a)));
    const ax = p5.Vector.add(p5.Vector.mult(axis, cos(tilt)), side.mult(sin(tilt))).normalize();
    const ru = p5.Vector.cross(ax, abs(ax.y) < 0.9 ? createVector(0, 1, 0) : createVector(1, 0, 0)).normalize();
    const rw = p5.Vector.cross(ax, ru).normalize();
    const radius = random(0.45, 1.05);
    list.push({
      axis: ax,
      ru, rw,                           // 川の面の向き
      radius,                           // 川が流れる高さ（球の半径に対する割合）
      // 川の源：粒子はここから流れ込む。源は川の流れと同じ向きにゆっくり進むので、
      // 粒子は輪いっぱいに広がらず、頭と尾を持つひと続きの流れになる
      phase: random(TWO_PI),
      omega: (0.5 / radius) * random(0.8, 1.0),
      flow: random(0.45, 0.75),        // 流れの頭が進む速さ（rad/秒）
      // 蛇行：川の面が、流れに沿ってゆるやかに波打つ
      wamp: random(0.1, 0.24),
      wph: random(TWO_PI),
      // 帯の横幅（球の半径に対する割合）。きしめんのように、横に広く、厚みは薄く
      width: random(0.2, 0.32),
    });
  }
  // 1〜2 本の川だけを、青緑か黄色の川にする（全体ではなく、川ごとはっきり色づく）
  const glintCount = random() < 0.5 ? 1 : 2;
  for (const rv of shuffle(list.slice()).slice(0, glintCount)) rv.glint = random(GLINTS);
  return list;
}

// 光が染まっていく色を選ぶ
function pickHues() {
  // 4 色から 3 色を選ぶ（誕生ごとに組み合わせと並びが変わる）
  return shuffle(HUES.slice()).slice(0, 3);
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
    axis = randomAxis();
    rivers = makeRivers();
    hues = pickHues();
    particles = [];
  }
  const p = phase();
  const S = min(width, height);

  // 軌跡を少しずつ闇へ戻す
  trail.noStroke();
  trail.fill(0, TRAIL_FADE);
  trail.rect(0, 0, width, height);
  // 半透明の黒を重ねるだけだと、濃いグレーの名残りがいつまでも消えない。
  // 毎フレーム少しずつ引き算して、名残りも時間とともに闇へ戻す
  trail.blendMode(DIFFERENCE);
  trail.fill(1);
  trail.rect(0, 0, width, height);
  trail.blendMode(BLEND);

  // 生まれる量：はじめは点だけ、やがて溢れ、ほどけるころには止まる
  const emit = ease(0.04, 0.45, p) * (1 - ease(0.55, 0.72, p));
  const n = floor(emit * 120);
  for (let i = 0; i < n && particles.length < MAX_PARTICLES; i++) particles.push(new Mote(p, S));

  trail.blendMode(ADD);
  for (let i = particles.length - 1; i >= 0; i--) {
    const m = particles[i];
    m.step(dt, p, S);
    m.draw(trail, p, S);
    if (m.dead) particles.splice(i, 1);
  }
  trail.blendMode(BLEND);

  background(0);
  drawStars();
  blendMode(ADD);
  image(trail, 0, 0);
  blendMode(BLEND);
  drawSpark(p, S);
  if (showHud) drawHud();
}

// はじまりの一点。生まれてすぐに強くなり、光が溜まるにつれて溶けていく
function drawSpark(p, S) {
  const birth = ease(0.0, 0.06, p) * (1 - ease(0.12, 0.35, p)); // 粒子が溜まりはじめたら、はじまりの点は早めに溶ける
  if (birth <= 0.001) return;
  const r = S * (0.006 + 0.03 * ease(0.0, 0.3, p));
  const ctx = drawingContext;
  blendMode(ADD);
  const g = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, r * 3.5);
  g.addColorStop(0, `rgba(255,252,246,${min(1, 1.6 * birth)})`);
  g.addColorStop(0.2, `rgba(255,248,238,${min(1, 1.1 * birth)})`);
  g.addColorStop(0.45, `rgba(255,246,236,${0.35 * birth})`);
  g.addColorStop(1, 'rgba(255,245,235,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, r * 3.5, 0, TWO_PI);
  ctx.fill();
  blendMode(BLEND);
}

// ベクトル場（3 次元）：中心へ引く力＋渦＋ゆらぎ＋外へほどく力
function field(x, y, z, p, S, orbit, ax, rv, lateral) {
  const r = max(1, sqrt(x * x + y * y + z * z));
  const ux = x / r, uy = y / r, uz = z / r;
  // 渦：粒子ごとの軸 × 中心からの向き（軸がばらけるほど、光は円盤ではなく球に近づく）
  let tx = ax.y * uz - ax.z * uy;
  let ty = ax.z * ux - ax.x * uz;
  let tz = ax.x * uy - ax.y * ux;
  // 軸の近くでも回る速さが揃うように、向きだけを使う
  const tl = sqrt(tx * tx + ty * ty + tz * tz);
  if (tl > 0.08) { tx /= tl; ty /= tl; tz /= tl; }

  const core = S * (0.09 + 0.14 * ease(0.05, 0.55, p)); // 光が溜まる半径は育っていく（はじめから少し大きく、最大は同じ 0.23）
  const target = core * orbit;
  const hold = 1 - ease(0.5, 0.75, p);                   // 引く力はやがてゆるむ
  const release = ease(0.55, 0.85, p);                   // 外へほどける力

  const spring = ((target - r) / S) * 9 * hold;
  // 川の帯へ引き寄せる力：自分の軸に垂直な面から離れると、面へ戻される（川の幅を細く保つ）
  // 川の面は流れに沿って波打つ（蛇行）
  const along = atan2(x * rv.rw.x + y * rv.rw.y + z * rv.rw.z, x * rv.ru.x + y * rv.ru.y + z * rv.ru.z);
  const off = (core * rv.wamp * sin(2 * along + rv.wph + simTime * 0.15)) / S;
  const d = (x * ax.x + y * ax.y + z * ax.z) / S;
  // 帯の中の自分の横位置へ強く引き寄せる（帯の縁がくっきりし、横に平たく広がる）
  const band = -(d - off - (lateral * core) / S) * 6 * hold;
  const swirl = (0.35 + 0.65 * sqrt(core / (r + core * 0.25))) * (0.55 + 0.45 * hold);
  // ゆらぎ：3 次元の向きを noise から決める。ほどけるにつれて強くなる
  // 模様の大きさは変えない（大きなうねりのまま、近くの粒子をまとめて流す）
  const ns = 0.004;
  const n1 = noise(x * ns + noiseOff, y * ns, z * ns + simTime * 0.08 + cycle);
  const n2 = noise(x * ns + noiseOff + 50, y * ns + 50, z * ns + simTime * 0.08 + cycle);
  const n3 = noise(x * ns + noiseOff + 100, y * ns + 100, z * ns + simTime * 0.08 + cycle);
  // 溜まっているあいだは平均ゼロのゆらぎ（光のかたまりが中心からずれないように）
  // ほどけるときは、最初の 2D 版と同じ「向きの揃った流れ」に移っていく
  // （noise から角度を決めるので、近くの粒子は同じ向きに押し流され、糸の束になる）
  const th = n1 * TWO_PI * 2.2;
  const ph = n2 * PI * 1.6;
  const gx = lerp((n1 - 0.5) * 2.6, sin(ph) * cos(th), release);
  const gy = lerp((n2 - 0.5) * 2.6, cos(ph), release);
  const gz = lerp((n3 - 0.5) * 2.6, sin(ph) * sin(th), release);
  // 中心のすぐそばではゆらぎを弱める（生まれたての粒子が同じ向きに噴き出さないように）
  const turb = (0.12 + 1.0 * release) * ease(0, core * 0.8, r);
  // ほどける力（最初の 2D 版と同じ強さ）
  // 3D は奥行きのぶん放射状に見えやすいので、外へ押す力は 2D の 6 割にし、そのぶん流れに任せる
  const out = release * (0.25 + 1.4 * (r / S)) * 0.6;

  const k = S * 0.12;
  return {
    x: (ux * (spring + out) + ax.x * band + tx * swirl + gx * turb) * k,
    y: (uy * (spring + out) + ax.y * band + ty * swirl + gy * turb) * k,
    z: (uz * (spring + out) + ax.z * band + tz * swirl + gz * turb) * k,
  };
}

class Mote {
  constructor(p, S) {
    // どれか 1 本の川に属し、その川の源の向きへ生まれる
    this.river = random(rivers);
    const rv = this.river;
    const phi = rv.phase + rv.omega * simTime + randomGaussian(0, 0.16);
    const d = p5.Vector.add(p5.Vector.mult(rv.ru, cos(phi)), p5.Vector.mult(rv.rw, sin(phi)))
      .add(p5.Vector.mult(rv.axis, random(-0.06, 0.06)))
      .normalize();
    const r0 = abs(randomGaussian(0, S * 0.004));
    this.x = d.x * r0;
    this.y = d.y * r0;
    this.z = d.z * r0;
    const s = project(this.x, this.y, this.z);
    this.px = s.x;
    this.py = s.y;
    // 川の高さのまわりに、わずかな幅を持たせる
    // 厚み（半径の方向）は薄く
    this.orbit = this.river.radius * random(0.97, 1.03);
    // 帯の中での横位置（川の面から、軸の方向へどれだけずれて流れるか）
    this.lateral = random(-1, 1) * this.river.width;
    this.speed = random(0.6, 1.25);
    this.age = 0;
    // 2 色のときは、生まれた向きで半分ずつ受け持つ（渦の中で 2 色が編まれる）
    // 3 色を、生まれた向きで 3 つに分けて受け持つ（同じ川の粒子は、ほぼ同じ色になる）
    this.hue = hues[floor(((atan2(d.z, d.x) + PI) / TWO_PI) * hues.length) % hues.length];
    // 川の軸はほとんど揺らさない（帯がよれず、平たいまま流れる）
    this.axis = p5.Vector.add(this.river.axis, p5.Vector.random3D().mult(0.02)).normalize();
    // 1.5 割ほどは白に近いまま残す（すべてが赤紫に染まって暗くならないように）
    this.tintMax = random() < 0.15 ? 0.25 : 0.85;
        // 色の川に属する粒子は、その色にしっかり染まる
    if (this.river.glint) {
      this.hue = this.river.glint;
      this.tintMax = random(0.8, 0.95);
    }
    this.tintDelay = random(0, 0.12);
    this.bright = random(0.5, 1);
    this.dead = false;
  }

  step(dt, p, S) {
    const v = field(this.x, this.y, this.z, p, S, this.orbit, this.axis, this.river, this.lateral);
    // 粒子ごとにばらばらの方角へは散らさない。場の流れにだけ乗る
    this.x += v.x * dt * this.speed;
    this.y += v.y * dt * this.speed;
    this.z += v.z * dt * this.speed;
    this.age += dt;
    const r = sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
    if (r > S * 1.15 || (p > 0.985 && random() < 0.2)) this.dead = true;
  }

  draw(g, p, S) {
    const s = project(this.x, this.y, this.z);
    const r = sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
    const born = pow(constrain(this.age / 1.4, 0, 1), 2); // 生まれたては暗く、中心から離れながら灯る
    const far = 1 - ease(S * 0.25, S * 1.05, r); // 遠くへ行くほど霧のように薄れる
    const end = 1 - ease(0.85, 0.99, p);
    const depth = constrain(pow(s.f, 1.2), 0.55, 1.25); // 手前ほど少し明るく、奥ほど少し暗く
    // 中心のそばは控えめに（はじめに真ん中が白く飛ばないように）
    const core = S * (0.09 + 0.14 * ease(0.05, 0.55, p));
    const centerDim = 0.6 + 0.4 * ease(0, core * 0.9, r);
    // 色に染まるほど暗く見えるので、そのぶん明るさを足して釣り合わせる
    const t = this.tintMax * ease(0.2 + this.tintDelay, 0.6 + this.tintDelay, p);
    // 川の流れ：川ごとに「流れの頭」が進み、頭とその後ろに伸びる尾だけが明るく光る。
    // 輪の残りは暗く沈むので、円盤ではなく、頭と尾を持つ川に見える（ほどけるときは全体が光る）
    const rv = this.river;
    const along = atan2(this.x * rv.rw.x + this.y * rv.rw.y + this.z * rv.rw.z,
                        this.x * rv.ru.x + this.y * rv.ru.y + this.z * rv.ru.z);
    let diff = (along - (rv.phase + rv.flow * simTime)) % TWO_PI;
    if (diff > PI) diff -= TWO_PI;
    if (diff < -PI) diff += TWO_PI;
    const reach = diff < 0 ? 1.5 : 0.35; // 頭の前は短く、後ろの尾は長く
    const current = exp(-sq(diff / reach));
    const riverLight = lerp(0.3 + 0.7 * current, 1, ease(0.55, 0.8, p));
    const a = 60 * this.bright * born * far * end * depth * centerDim * (1 + 1.1 * t) * riverLight;
    if (a >= 0.5) {
      g.stroke(lerp(WHITE[0], this.hue[0], t), lerp(WHITE[1], this.hue[1], t), lerp(WHITE[2], this.hue[2], t), a);
      g.strokeWeight((1.3 + 0.4 * t) * constrain(s.f, 0.6, 1.6));
      g.line(this.px, this.py, s.x, s.y);
    }
    this.px = s.x;
    this.py = s.y;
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
