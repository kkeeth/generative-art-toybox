// ---------------------------------------------------------------
//  umbrellas in the flow
//  （2134443 の傘を、ベクトル場で描き直したもの）
//
//  画面を分割した区画ごとに、傘がひとつずつある。
//  傘は塗らず、輪郭だけを、粒子の流れで描く。
//  どの点でも「いちばん近い輪郭に沿う向き」と「輪郭へ戻る力」を
//  足したものがベクトル場になる。
//  粒はみな同じ一本の軌道を走り、軌跡の名残は少しずつ消えていく。
//  消えたところを、次の粒がまた同じ軌道で走り、傘が見え続ける。
//
//  しばらくすると粒がすべて流れ去り、新しい分割・新しい傘で描き直す。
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
const SPACING = 45;       // 布の上で、粒と粒のおおよその間隔（px）
const SPEED = 1.8;        // 流れる速さ（px/フレーム、傘の大きさで伸び縮み）
const TAIL = 100;         // 軌跡の名残が消えるまでのフレーム数
const PULL = 0.35;        // 輪郭へ戻る力
const WOBBLE = 0.08;      // ゆらぎ（小さくして、一本の線に保つ）
const HEAD_ALPHA = 235;   // 粒の頭の濃さ（尾に向かって 0 へ）
const CYCLE_SEC = 24;     // 描き直すまでの時間（秒）
// ----------------------------------------------------------------

let isNight = false;
let W;
let umbrellas = [];
let movers = [];
let startedAt = 0;
let ending = false; // 描き直しの前。新しい粒を出さず、いまの粒が流れ去るのを待つ

function setup() {
  W = floor((windowHeight - 100) / 2) * 2;
  createCanvas(W, W);
  angleMode(DEGREES);
  start();
}

function start() {
  umbrellas = [];
  movers = [];
  ending = false;
  startedAt = millis();
  dividedRect(20, 20, width - 40, height - 40, DEPTH);
  for (const u of umbrellas) {
    const [canopy, tip, grip] = u.paths;
    // 布：輪の上に、間隔をあけて粒を置く
    const n = max(3, round(canopy.lengthPx / SPACING));
    for (let i = 0; i < n; i++) movers.push(new Mover(u, canopy, false, random(TAIL * 2)));
    // 先端と持ち手：短い道を、粒が順に何度も走る
    for (let i = 0; i < 2; i++) movers.push(new Mover(u, tip, true, random(TAIL * 1.5)));
    for (let i = 0; i < 3; i++) movers.push(new Mover(u, grip, true, i * TAIL * 0.6 + random(20)));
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
    // 背景に溶ける色・白っぽい色は使わない（昼も夜も白に近い 2 色を外し、夜は暗い 1 色も外す）
    const palette = cp.filter(
      (c) => c !== "#F5EAEA" && c !== "#F5E9CF" && !(isNight && c === "#4D455D")
    );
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

  // 傘の布：上の弧と、下のふち（波）をひと続きの輪にする。流れる向きは傘ごとに決める
  let canopy = [];
  for (let i = 180; i < 360; i += 6) canopy.push(toWorld(100 * cos(i), 90 * sin(i)));
  for (let j = 100; j > -100; j -= 40) {
    for (let i = 360; i > 180; i -= 6) canopy.push(toWorld(j - 20 + 20 * cos(i), 20 * sin(i)));
  }
  canopy.push(canopy[0].copy());
  if (random() < 0.5) canopy.reverse();

  // 先端：布の上から外へ向かって
  const tip = [];
  for (let t = 0; t <= 1.001; t += 0.1) tip.push(toWorld(0, lerp(-91, -112, t)));

  // 柄から持ち手まで：布の下から、ひと続きの道にする（輪郭だけなので、布の内側は描かない）
  const grip = [];
  for (let t = 0; t <= 1.001; t += 0.05) grip.push(toWorld(0, lerp(0, 50, t)));
  for (let a = 10; a <= 180; a += 10) grip.push(toWorld(-7.5 + 7.5 * cos(a), 50 + 10 * sin(a)));

  const col = color(c);
  const scl = sqrt(sx * sy);
  return {
    rgb: [red(col), green(col), blue(col)],
    scl,
    speed: SPEED * constrain(sqrt(scl), 0.55, 1.25),
    weight: constrain(1.3 + 0.4 * scl, 1.3, 2),
    paths: [canopy, tip, grip].map((pts) => resample(pts, 2.5)),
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
  out.closed = p5.Vector.dist(out[0], out[out.length - 1]) < 1;
  return out;
}

class Mover {
  constructor(u, path, isPart, wait) {
    this.u = u;
    this.path = path;
    this.isPart = isPart;
    this.wait = floor(wait); // 走り出すまでの待ち（粒どうしの間をあける）
    this.spawn();
  }

  // 道の上に置き直す。輪（布）はどこからでも、先端・持ち手は道の始まりから
  spawn() {
    this.i = this.path.closed ? floor(random(this.path.length - 1)) : 0;
    this.pos = this.path[this.i].copy();
    this.trail = [this.pos.copy()];
    this.life = this.path.closed ? random(220, 520) : Infinity;
    this.age = 0;
    this.running = true; // false になると、頭は止まり、名残だけが消えていく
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
    for (let k = -4; k <= 6; k++) {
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

  // ベクトル場：いちばん近い輪郭に沿う向き ＋ 輪郭へ戻る力 ＋ ごく小さなゆらぎ
  flow() {
    this.i = this.nearest();
    const last = this.path.length - 1;
    if (this.i >= last) {
      if (!this.path.closed) return false; // 道の終わりに着いた
      this.i = 1;
      this.pos.set(this.path[0]);
    }
    const t = this.tangentAt(this.i);
    const n = createVector(-t.y, t.x);
    const p = this.path[this.i];
    // 波の尖りなどで輪郭から外れかけたら、輪郭の上へ戻す（関係のない場所へ線を引かないように）
    if (p5.Vector.dist(this.pos, p) > 3) this.pos.set(p);
    const side = (this.pos.x - p.x) * n.x + (this.pos.y - p.y) * n.y;
    const a = noise(this.pos.x * 0.01, this.pos.y * 0.01, frameCount * 0.005) * 720;
    this.pos
      .add(p5.Vector.mult(t, this.u.speed))
      .add(p5.Vector.mult(n, -side * PULL))
      .add(cos(a) * WOBBLE, sin(a) * WOBBLE);
    return true;
  }

  update() {
    if (this.wait > 0) {
      this.wait--;
      return;
    }
    if (this.running) {
      this.running = this.flow() && ++this.age < this.life && !ending;
      if (this.running) this.trail.push(this.pos.copy());
    }
    // 名残は、TAIL フレームぶんだけ残る。止まったあとは尾から消えていく
    if (this.trail.length > TAIL || !this.running) this.trail.shift();
    if (!this.running && this.trail.length === 0) {
      if (ending) {
        this.done = true;
      } else {
        this.spawn();
        this.wait = floor(random(10, 40));
      }
    }
  }

  draw() {
    const n = this.trail.length;
    if (n < 2) return;
    const [r, g, b] = this.u.rgb;
    // 走り出しは名残も短い。尾から頭へ、だんだん濃くなる一本の線
    const k = min(1, n / TAIL);
    const CH = 7;
    strokeWeight(this.u.weight * (this.isPart ? 1.25 : 1));
    for (let c = 0; c < CH; c++) {
      const s = floor((c * (n - 1)) / CH);
      const e = floor(((c + 1) * (n - 1)) / CH);
      if (e <= s) continue;
      stroke(r, g, b, HEAD_ALPHA * pow((c + 1) / CH, 1.1) * (0.4 + 0.6 * k));
      beginShape();
      for (let j = s; j <= e; j++) vertex(this.trail[j].x, this.trail[j].y);
      endShape();
    }
  }
}

function draw() {
  background(isNight ? 50 : 255);
  noFill();
  strokeCap(SQUARE); // 区切りの継ぎ目で、端どうしが重なって点に見えないように
  strokeJoin(ROUND);

  if (!ending && millis() - startedAt > CYCLE_SEC * 1000) ending = true;

  for (const m of movers) {
    m.update();
    m.draw();
  }
  if (ending) {
    movers = movers.filter((m) => !m.done);
    if (movers.every((m) => m.wait > 0 || m.trail.length === 0)) start();
  }
}

function keyPressed() {
  if (key === "c") saveCanvas("mySketch", "jpeg");
}

function mousePressed() {
  isNight = !isNight;
  start();
}
