// ---------------------------------------------------------------
//  umbrellas in the flow
//  （2134443 の傘を、ベクトル場で描き直したもの）
//
//  画面を分割した区画ごとに、傘がひとつずつある。
//  傘は塗らず、輪郭だけを描く。
//  傘ひとつにつき、粒はひとつだけ。
//  粒は、先端も柄も持ち手も含めたひと続きの一周の道を、一筆でたどる。
//  （頂上で先端へ出て戻り、まん中の波の頂で柄を下りて持ち手を回り、また上る）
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

  // 輪郭を、ひと続きの一周の道にする（局所座標で組み立てる）
  //   上の弧の左端 → 頂上で先端へ出て戻る → 上の弧の右端
  //   → 下のふちの波を右から → まん中の波の頂で柄を下り、持ち手を回って戻り、柄を上る
  //   → 残りの波 → 上の弧の左端（始めの点）へ
  const arc = (cx, cy, rx, ry, a0, a1) => {
    const pts = [];
    const n = max(1, round(abs(a1 - a0) / 6));
    for (let k = 0; k <= n; k++) {
      const a = lerp(a0, a1, k / n);
      pts.push([cx + rx * cos(a), cy + ry * sin(a)]);
    }
    return pts;
  };
  const line2 = (x0, y0, x1, y1) => [[x0, y0], [x1, y1]];
  const pieces = [
    [arc(0, 0, 100, 90, 180, 270), false], // 上の弧（左半分）
    [line2(0, -90, 0, -112), true], //          先端へ
    [line2(0, -112, 0, -90), true], //          先端から戻る
    [arc(0, 0, 100, 90, 270, 360), false], // 上の弧（右半分）
    [arc(80, 0, 20, 20, 360, 180), false], // 下のふちの波
    [arc(40, 0, 20, 20, 360, 180), false],
    [arc(0, 0, 20, 20, 360, 270), false], //  まん中の波の頂まで
    [line2(0, -20, 0, 50), true], //            柄を下りる（布の下のふちから見えている部分）
    [arc(-7.5, 50, 7.5, 10, 0, 180), true], //  持ち手を回る
    [arc(-7.5, 50, 7.5, 10, 180, 0), true], //  持ち手を戻る
    [line2(0, 50, 0, -20), true], //            柄を上る
    [arc(0, 0, 20, 20, 270, 180), false], //  まん中の波の残り
    [arc(-40, 0, 20, 20, 360, 180), false],
    [arc(-80, 0, 20, 20, 360, 180), false], // 上の弧の左端に戻る
  ];
  let route = [];
  for (const [pts, part] of pieces) {
    const r = resample(pts.map(([x, y]) => toWorld(x, y)), STEP, false);
    for (const q of r) q.part = part;
    route = route.concat(route.length ? r.slice(1) : r);
  }
  // 流れる向きは傘ごとに決める
  if (random() < 0.5) route.reverse();

  const col = color(c);
  const scl = sqrt(sx * sy);
  return {
    rgb: [red(col), green(col), blue(col)],
    scl,
    weight: constrain(1.3 + 0.4 * scl, 1.3, 2),
    route, // 最後の点は始めの点と同じ場所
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
    // 一周の道は、どこから描き始めてもよい
    const route = u.route;
    const k = floor(random(route.length - 1));
    this.strokes = [route.slice(k, -1).concat(route.slice(0, k + 1))];
    const total = (this.strokes[0].length - 1) * STEP;
    this.speed = total / DRAW_SEC; // px/秒。どの傘も同じ時間で描き終える
    this.si = 0;      // いまの筆（一周の道ひとつだけ）
    this.dist = 0;    // いまの筆で進んだ道のり（px）
    this.trail = [];  // 通った跡 { x, y, t: 通った時刻 ms, lift: ここで筆を上げ直したか, part }
    this.done = false;
    this.fadeFrom = null; // 次の回に移った時刻（ms）
    this.put(0, true);
  }

  put(j, lift) {
    const q = this.strokes[this.si][j];
    this.trail.push({ x: q.x, y: q.y, t: millis(), lift, part: q.part });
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
        this.head = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), t: millis(), lift: false, part: a.part };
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
