// ---------------------------------------------------------------
//  umbrellas in the flow
//  （2134443 の傘を、ベクトル場で描き直したもの）
//
//  画面を分割した区画ごとに、傘がひとつずつある。
//  傘は塗らず、輪郭だけを描く。
//  傘ひとつにつき、粒はひとつだけ。
//  粒は布のふちをひと回りし、先端、柄から持ち手へと、輪郭を一筆でたどる。
//  通った跡は少しずつ消えていく。
//  大きな傘の粒は速く、小さな傘の粒はゆっくり走り、どの傘も同時に描き終わる。
//  描き終えたら、すぐに新しい分割・新しい傘で次を描き始める。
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
const DRAW_SEC = 3;       // ひとつの傘を描き終えるまでの時間（秒）。どの傘も同じ
const TAIL_SEC = 2.6;     // 通った跡が消えるまでの時間（秒）
const AFTER_FADE = 4;     // 次を描き始めたあと、前の跡が消える速さ（倍）
const HEAD_ALPHA = 235;   // 粒の頭の濃さ（跡の古い方へ 0 に）
// ----------------------------------------------------------------

const STEP = 2.5; // 輪郭の点の間隔（px）
let isNight = false;
let W;
let umbrellas = [];
let pens = [];   // いま描いている粒（傘ひとつにひとつ）
let ghosts = []; // ひとつ前の回の粒。跡が消えるまで残す

function setup() {
  W = floor((windowHeight - 100) / 2) * 2;
  createCanvas(W, W);
  angleMode(DEGREES);
  start();
}

function start() {
  umbrellas = [];
  dividedRect(20, 20, width - 40, height - 40, DEPTH);
  pens = umbrellas.map((u) => new Pen(u));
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
    weight: constrain(1.3 + 0.4 * scl, 1.3, 2),
    paths: [resample(canopy, STEP, true), resample(tip, STEP, false), resample(grip, STEP, false)],
  };
}

// 点列を、道のりに沿ってきっちり等間隔（step px）に打ち直す
function resample(pts, step, closed) {
  const out = [pts[0].copy()];
  let carry = 0; // 前の区間から持ち越した道のり
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = p5.Vector.dist(a, b);
    let t = step - carry;
    while (t <= d) {
      out.push(p5.Vector.lerp(a, b, t / d));
      t += step;
    }
    carry = d - (t - step);
  }
  const end = pts[pts.length - 1];
  if (p5.Vector.dist(out[out.length - 1], end) > 0.01) out.push(end.copy());
  out.lengthPx = (out.length - 1) * step;
  out.closed = closed; // 布は輪、先端と持ち手は端のある道
  if (closed) out[out.length - 1] = out[0].copy();
  return out;
}

// 傘ひとつを一筆でたどる粒
class Pen {
  constructor(u) {
    this.u = u;
    const [canopy, tip, grip] = u.paths;
    // 布の輪は、どこから描き始めてもよい
    const k = floor(random(canopy.length - 1));
    const ring = canopy.slice(k, -1).concat(canopy.slice(0, k + 1));
    // とても小さな傘で、道が粒ひとつぶんより短いときは描かない（点のまま残ってしまうので）
    this.strokes = [ring, tip, grip].filter((pts) => pts.length >= 3);
    const total = this.strokes.reduce((s, pts) => s + (pts.length - 1) * STEP, 0);
    this.speed = total / DRAW_SEC; // px/秒。どの傘も同じ時間で描き終える
    this.si = 0;      // いまの筆（0 = 布、1 = 先端、2 = 柄と持ち手）
    this.dist = 0;    // いまの筆で進んだ道のり（px）
    this.trail = [];  // 通った跡 { x, y, t: 通った時刻 ms, lift: ここで筆を上げ直したか, part }
    this.done = false;
    this.fadeFrom = null; // 次の回に移った時刻（ms）
    this.put(0, true);
  }

  put(j, lift) {
    const q = this.strokes[this.si][j];
    this.trail.push({ x: q.x, y: q.y, t: millis(), lift, part: this.si > 0 });
  }

  update() {
    if (!this.done) {
      // 道のりを進め、そのあいだに通った輪郭の点をすべて跡に残す（尖りも削らずに描ける）
      let pts = this.strokes[this.si];
      const before = floor(this.dist / STEP);
      this.dist += (this.speed * min(deltaTime, 100)) / 1000; // 時間で進める（フレームの速さに左右されない）
      let after = floor(this.dist / STEP);
      for (let j = before + 1; j <= min(after, pts.length - 1); j++) this.put(j, false);
      if (after >= pts.length - 1) {
        // この筆は終わり。次の筆へ（そこまでは線を引かない）
        this.si++;
        this.dist = 0;
        if (this.si < this.strokes.length) this.put(0, true);
        else this.done = true;
      } else {
        // 頭は点と点のあいだにもいる
        const a = pts[after];
        const b = pts[after + 1];
        const t = this.dist / STEP - after;
        this.head = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), t: millis(), lift: false, part: this.si > 0 };
      }
    }
    if (this.done) this.head = null;
    // 古い跡から消す
    while (this.trail.length && this.age(this.trail[0]) > 1) this.trail.shift();
  }

  // 跡の古さ（0 = いま通った、1 = 消える）
  age(p) {
    let a = millis() - p.t;
    if (this.fadeFrom !== null) a += (millis() - this.fadeFrom) * (AFTER_FADE - 1);
    return a / (TAIL_SEC * 1000);
  }

  draw() {
    const pts = this.head ? this.trail.concat([this.head]) : this.trail;
    if (pts.length < 2) return;
    const [r, g, b] = this.u.rgb;
    const BANDS = 7;
    // 古さで 7 段に分け、段ごとに一本の線として引く。新しい跡ほど濃い
    let shape = null;
    let band = -1;
    const flush = () => {
      if (shape && shape.length >= 2) {
        stroke(r, g, b, HEAD_ALPHA * pow((BANDS - band) / BANDS, 1.1));
        strokeWeight(this.u.weight * (shape.part ? 1.25 : 1));
        beginShape();
        for (const q of shape) vertex(q.x, q.y);
        endShape();
      }
    };
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j];
      const bnd = min(BANDS - 1, floor(this.age(p) * BANDS));
      if (p.lift || bnd !== band || p.part !== (shape && shape.part)) {
        flush();
        // 段の変わり目は、前の点からつないで隙間を作らない（筆を上げたところはつながない）
        shape = !p.lift && j > 0 ? [pts[j - 1], p] : [p];
        shape.part = p.part;
        band = bnd;
      } else {
        shape.push(p);
      }
    }
    flush();
  }
}

function draw() {
  background(isNight ? 50 : 255);
  noFill();
  strokeCap(SQUARE); // 区切りの継ぎ目で、端どうしが重なって点に見えないように
  strokeJoin(ROUND);

  for (const g of ghosts) {
    g.update();
    g.draw();
  }
  ghosts = ghosts.filter((g) => g.trail.length > 0);
  for (const p of pens) {
    p.update();
    p.draw();
  }

  // すべての傘を描き終えたら、すぐに次の回へ。前の回の跡は速めに消していく
  if (pens.every((p) => p.done)) {
    for (const p of pens) p.fadeFrom = millis();
    ghosts = ghosts.concat(pens);
    start();
  }
}

function keyPressed() {
  if (key === "c") saveCanvas("mySketch", "jpeg");
}

function mousePressed() {
  isNight = !isNight;
  ghosts = [];
  start();
}
