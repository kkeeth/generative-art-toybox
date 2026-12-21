// ---------------------------------------------------------------
//  umbrellas in the flow
//  （2134443 の傘を、ベクトル場で描き直したもの）
//
//  画面を分割した区画ごとに、傘がひとつずつある。
//  傘は塗らず、輪郭だけを、粒子の流れで描く。
//  どの点でも「いちばん近い輪郭に沿う向き」と「自分のレーンへ戻る力」、
//  それにわずかなゆらぎを足したものがベクトル場になる。
//  粒子はそれぞれ輪郭から少しずれたレーンを流れ、
//  何本もの細い筋が重なって、傘の線になっていく。
//
//  描き終えたら少し眺める時間をおき、ふっと消えて、
//  新しい分割・新しい傘で描き直す。
//
//  操作
//    クリック : 昼と夜を切り替えて、描き直す
//    c     : 画像保存
// ---------------------------------------------------------------

const cp = [
  "#F5EAEA",
  "#FFB84C",
  "#F16767",
  "#A459D1",
  "#4D455D",
  "#E96479",
  "#F5E9CF",
  "#7DB9B6",
];

// ---- 調整つまみ -------------------------------------------------
const DEPTH = 5;          // 分割の回数（元は 10。傘は最大 2^5 = 32 本）
const CANOPY_DENSITY = 0.2; // 布の輪郭 1px あたりの粒子の数（少なめにして、ところどころ途切れさせる）
const PART_DENSITY = 0.7;   // 先端・柄・持ち手の 1px あたりの粒子の数（はっきり見せる）
const PART_LANE = 0.5;      // 先端・柄・持ち手のレーンの幅（布に対する倍率。細く締まった線に）
const PART_WEIGHT = 1.1;    // 先端・柄・持ち手の線の太さ（布は 0.9）
const LANE = 5;           // 輪郭からどれだけ離れたレーンを流れるか（px、傘の大きさで伸び縮み）
const SPEED = 1.6;        // 流れる速さ（px/フレーム）
const WOBBLE = 0.35;      // ゆらぎの強さ
const ALPHA = 55;         // 1 本の筋の濃さ
const HOLD_SEC = 8;       // 描き終えてから、描き直すまでの時間（秒）
const FADE_FRAMES = 45;   // 消えていくのにかけるフレーム数
// ----------------------------------------------------------------

let isNight = false;
let W;
let umbrellas = [];
let movers = [];
let doneAt = null; // 描き終えた時刻（ms）。描いている間は null
let fade = 0;      // 消えていく途中のフレーム数

function setup() {
  W = floor((windowHeight - 100) / 2) * 2;
  createCanvas(W, W);
  angleMode(DEGREES);
  start();
}

function start() {
  background(isNight ? 50 : 255);
  umbrellas = [];
  movers = [];
  doneAt = null;
  fade = 0;
  dividedRect(20, 20, width - 40, height - 40, DEPTH);
  for (const u of umbrellas) {
    for (const [k, path] of u.paths.entries()) {
      // 布は粒を少なめに。先端・柄・持ち手は短いので、粒を多めにして線をはっきりさせる
      const isPart = k !== 0;
      const n = max(isPart ? 6 : 0, floor(path.lengthPx * (isPart ? PART_DENSITY : CANOPY_DENSITY)));
      for (let i = 0; i < n; i++) movers.push(new Mover(u, path, isPart));
    }
  }
}

// 元の作品と同じ分割。ただし葉の区画では、塗らずに傘の輪郭だけを集める
function dividedRect(x, y, w, h, n) {
  if (n > 0) {
    n--;
    if (w >= h) {
      const rndw = random(0.4, 0.9) * w;
      dividedRect(x, y, rndw, h, n);
      dividedRect(x + rndw, y, w - rndw, h, n);
    } else {
      const rndh = random(0.4, 0.9) * h;
      dividedRect(x, y, w, rndh, n);
      dividedRect(x, y + rndh, w, h - rndh, n);
    }
  } else {
    // 昼は、白に近い 2 色を使わない（区画の背景色がないと、白い背景に溶けて見えなくなる）
    const palette = isNight ? cp : cp.filter((c) => c !== "#F5EAEA" && c !== "#F5E9CF");
    umbrellas.push(makeUmbrella(x + w / 2, y + h / 2, random(palette), w / W, h / W));
  }
}

// 元の drawUmbrella と同じ形・同じ置き方で、輪郭を点列として作る
function makeUmbrella(cx, cy, c, w, h) {
  let rot, sx, sy;
  if (w > h) {
    rot = random([0, 180]);
    sx = w * 3;
    sy = h * 3;
  } else {
    rot = random([90, 270]);
    sx = h * 3;
    sy = w * 3;
  }
  const lift = 40 * h;
  const toWorld = (px, py) => {
    const lx = px * sx;
    const ly = (py + lift) * sy;
    return createVector(cx + lx * cos(rot) - ly * sin(rot), cy + lx * sin(rot) + ly * cos(rot));
  };

  // 傘の布：上の弧と、下のふち（波）をひと続きの輪にする
  const canopy = [];
  for (let i = 180; i < 360; i += 6) canopy.push(toWorld(100 * cos(i), 90 * sin(i)));
  for (let j = 100; j > -100; j -= 40) {
    for (let i = 360; i > 180; i -= 6) canopy.push(toWorld(j - 20 + 20 * cos(i), 20 * sin(i)));
  }
  canopy.push(canopy[0].copy());

  // 柄：布の上に出る先端と、布の下の軸だけ（輪郭だけなので、布の内側は描かない）
  const tip = [];
  for (let t = 0; t <= 1; t += 0.1) tip.push(toWorld(0, lerp(-110, -91, t)));
  const stick = [];
  for (let t = 0; t <= 1; t += 0.05) stick.push(toWorld(0, lerp(0, 50, t)));

  // 持ち手
  const handle = [];
  for (let a = 0; a <= 180; a += 10) handle.push(toWorld(-7.5 + 7.5 * cos(a), 50 + 10 * sin(a)));

  const col = color(isNight ? 255 : c);
  const rgb = [red(col), green(col), blue(col)];
  const scl = sqrt(sx * sy);
  return {
    rgb,
    scl,
    paths: [canopy, tip, stick, handle].map((pts) => resample(pts, 2.5)),
  };
}

// 点列を、ほぼ等間隔（step px）に打ち直す
function resample(pts, step) {
  const out = [pts[0].copy()];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = p5.Vector.dist(a, b);
    const k = max(1, floor(d / step));
    for (let j = 1; j <= k; j++) out.push(p5.Vector.lerp(a, b, j / k));
  }
  out.lengthPx = out.reduce((s, p, i) => (i ? s + p5.Vector.dist(out[i - 1], p) : 0), 0);
  return out;
}

class Mover {
  constructor(u, path, isPart) {
    this.u = u;
    this.path = path;
    this.isPart = isPart;
    this.dir = random() < 0.5 ? 1 : -1; // 輪郭をどちら向きに流れるか
    this.i = floor(random(path.length - 1));
    // 自分のレーン：輪郭からの距離（左右どちらか）。傘が小さいほどレーンも細い
    this.lane = randomGaussian(0, LANE * 0.5) * constrain(u.scl, 0.3, 1.5) * (isPart ? PART_LANE : 1);
    const t = this.tangentAt(this.i);
    const p = path[this.i];
    this.pos = createVector(p.x - t.y * this.lane, p.y + t.x * this.lane);
    this.prev = this.pos.copy();
    this.life = random(50, 160);
    this.age = 0;
    this.speed = SPEED * random(0.7, 1.2);
    this.dead = false;
  }

  tangentAt(i) {
    const a = this.path[max(0, i - 1)];
    const b = this.path[min(this.path.length - 1, i + 1)];
    return p5.Vector.sub(b, a).normalize();
  }

  // 近くだけを探して、いちばん近い輪郭の点を見つける
  nearest() {
    let best = this.i;
    let bd = Infinity;
    for (let k = -6; k <= 6; k++) {
      const j = this.i + k;
      if (j < 0 || j >= this.path.length) continue;
      const d = sq(this.path[j].x - this.pos.x) + sq(this.path[j].y - this.pos.y);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    return best;
  }

  step() {
    this.i = this.nearest();
    if (this.i >= this.path.length - 1 || this.i <= 0) {
      // 閉じた輪（布）なら反対側へつなぐ。先端・柄・持ち手は端で折り返し、短い線を何度もなぞる
      const closed = p5.Vector.dist(this.path[0], this.path[this.path.length - 1]) < 1;
      if (closed) {
        this.i = this.i <= 0 ? this.path.length - 2 : 1;
      } else {
        this.dir = this.i <= 0 ? 1 : -1;
        this.i = constrain(this.i, 1, this.path.length - 2);
      }
    }
    const t = this.tangentAt(this.i);
    const n = createVector(-t.y, t.x);
    const p = this.path[this.i];
    const side = (this.pos.x - p.x) * n.x + (this.pos.y - p.y) * n.y; // 輪郭からの距離（符号つき）
    // 輪郭を見失って離れすぎたら、そこで終わる（関係のない場所に線を引かないように）
    if (p5.Vector.dist(this.pos, p) > LANE * 3 * constrain(this.u.scl, 0.3, 1.5) + 4) {
      this.dead = true;
      return;
    }

    // ベクトル場：輪郭に沿う向き ＋ レーンへ戻る力 ＋ ゆらぎ
    const a = noise(this.pos.x * 0.012, this.pos.y * 0.012, frameCount * 0.004) * 720;
    const v = p5.Vector.mult(t, this.speed * this.dir)
      .add(p5.Vector.mult(n, (this.lane - side) * 0.12))
      .add(createVector(cos(a), sin(a)).mult(WOBBLE));

    this.prev.set(this.pos);
    this.pos.add(v);
    this.age++;
    if (this.age > this.life) this.dead = true;
  }

  draw() {
    // 生まれてすぐと終わりぎわは薄く（筋の端がふっと消える）
    const f = sin((this.age / this.life) * 180);
    const [r, g, b] = this.u.rgb;
    stroke(r, g, b, ALPHA * f);
    strokeWeight(this.isPart ? PART_WEIGHT : 0.9);
    line(this.prev.x, this.prev.y, this.pos.x, this.pos.y);
  }
}

function draw() {
  // 描き終えたあと：しばらく眺めて、ゆっくり消して、描き直す
  if (doneAt !== null) {
    if (millis() - doneAt < HOLD_SEC * 1000) return;
    noStroke();
    fill(isNight ? 50 : 255, 30);
    rect(0, 0, width, height);
    if (++fade >= FADE_FRAMES) start();
    return;
  }

  strokeCap(SQUARE);
  for (const m of movers) {
    if (m.dead) continue;
    m.step();
    if (!m.dead) m.draw();
  }
  movers = movers.filter((m) => !m.dead);
  if (movers.length === 0) doneAt = millis();
}

function keyPressed() {
  if (key === "c") saveCanvas("mySketch", "jpeg");
}

function mousePressed() {
  isNight = !isNight;
  start();
}
