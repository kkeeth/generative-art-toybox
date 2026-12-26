// ---------------------------------------------------------------
//  one line whale
//
//  はじめから終わりまで、一度も途切れない一本の線で、
//  夕日と海と、三頭の鯨の情景を描く。
//
//  線は左の端から波としてやってきて、水の上へ跳ねる鯨になり、
//  海へ落ちて夕日を描き、大きくうねる波を折り返しながら下りていく。
//  水の中でもう二頭を描いて、右の端へ抜けていく。
//  鯨は、種類も、向きも、体のしなりも、表情も、一頭ずつ違う。
//
//  筆は一度も紙から離れない。動いているあいだは、必ず線を引いている。
//  目と尾をつなぐ線も、鯨と鯨をつなぐ線も、隠さずそのまま見せる。
//
//  操作
//    クリック : 新しい情景を描き直す
//    c     : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
const DRAW_SEC = 24;      // 描き上げるまでの時間（秒）
const HOLD_SEC = 5;       // 描き上がってから消え始めるまで
const FADE_SEC = 2;       // 消えていくのにかける時間
const LINE_W = 2.2;       // 線の太さ（画面幅 1000px のとき）
const SUN_ARCS = 7;       // 太陽の弧の数（奇数）
const SEA_ROWS = 3;       // 水平線の下の、波の段の数（奇数）
const WAVE = 0.034;       // 波の高さ（画面の高さに対する割合）
const WAVE_LEN = 0.125;   // 波の長さ（画面の幅に対する割合）
const WHALE_SLOW = 0.85;  // 鯨を描くときの筆の速さ（波を 1 として）
// ----------------------------------------------------------------

const PAPER = "#fafafa";
const SEA_INK = "#3f8496";
const SUN_INK = "#e2583e";
const WHALE_INKS = ["#A459D1", "#E96479", "#7B3F8C", "#C2457A"];

// ---- 鯨の形 -------------------------------------------------------
// 局所座標（鼻先が左、体長およそ 1）。区間の中はなめらかで、区間の継ぎ目は角になる。
//   under : あご → のど → 胸びれ → お腹 → 尾びれ → 尾びれの上の先
//   over  : 尾びれの上の先 → 背中 → 頭 → 鼻先
//   mouth : 鼻先 → 口の端
//   side  : 目 → 体の中を通って、尾びれの切れ込みへ（つなぎの線）
const HUMPBACK = {
  under: [
    [[-0.52, 0.03], [-0.505, 0.045]],
    // のどの溝：奥まで行って折り返す
    [[-0.505, 0.045], [-0.42, 0.057], [-0.3, 0.064], [-0.262, 0.069], [-0.262, 0.083], [-0.3, 0.086], [-0.4, 0.076], [-0.485, 0.062]],
    [[-0.485, 0.062], [-0.45, 0.08], [-0.35, 0.105], [-0.24, 0.118]],
    [[-0.24, 0.118], [-0.16, 0.17], [-0.06, 0.235], [0.01, 0.27]], // 長い胸びれ
    [[0.01, 0.27], [-0.07, 0.205], [-0.16, 0.135]],
    [[-0.16, 0.135], [0.0, 0.118], [0.15, 0.092], [0.3, 0.052], [0.43, 0.02]],
    [[0.43, 0.02], [0.5, 0.04], [0.585, 0.085]],
    [[0.585, 0.085], [0.545, 0.03], [0.51, 0.0]],
    [[0.51, 0.0], [0.545, -0.05], [0.575, -0.112]],
  ],
  over: [
    [[0.575, -0.112], [0.5, -0.05], [0.43, -0.02], [0.36, -0.036], [0.285, -0.056]],
    [[0.285, -0.056], [0.26, -0.088], [0.232, -0.112]], // 小さな背びれ
    [[0.232, -0.112], [0.215, -0.088], [0.17, -0.077]],
    [[0.17, -0.077], [0.05, -0.096], [-0.1, -0.106], [-0.28, -0.096], [-0.4, -0.077], [-0.5, -0.046], [-0.55, 0.0]],
  ],
  mouth: [[-0.55, 0.0], [-0.47, 0.02], [-0.38, 0.034], [-0.3, 0.036], [-0.255, 0.028]],
  eye: [-0.29, -0.022],
  side: [[-0.14, 0.002], [0.02, 0.03], [0.18, 0.004], [0.32, 0.012], [0.42, 0.0], [0.51, 0.0]],
};
const SPERM = {
  under: [
    [[-0.47, 0.055], [-0.4, 0.075], [-0.3, 0.095], [-0.2, 0.12], [-0.13, 0.13]],
    [[-0.13, 0.13], [-0.1, 0.17], [-0.065, 0.2]], // 小さな胸びれ
    [[-0.065, 0.2], [-0.08, 0.165], [-0.085, 0.135]],
    [[-0.085, 0.135], [0.05, 0.13], [0.2, 0.095], [0.33, 0.05], [0.42, 0.025]],
    [[0.42, 0.025], [0.5, 0.06], [0.6, 0.115]],
    [[0.6, 0.115], [0.56, 0.05], [0.52, 0.0]],
    [[0.52, 0.0], [0.56, -0.06], [0.6, -0.125]],
  ],
  over: [
    [[0.6, -0.125], [0.5, -0.055], [0.42, -0.03], [0.37, -0.04]],
    [[0.37, -0.04], [0.35, -0.05], [0.33, -0.045], [0.31, -0.057], [0.29, -0.052], [0.27, -0.066], [0.25, -0.062]], // 背中のでこぼこ
    [[0.25, -0.062], [0.21, -0.08], [0.17, -0.11], [0.12, -0.118], [0.0, -0.12], [-0.15, -0.135], [-0.3, -0.142],
      [-0.46, -0.138], [-0.53, -0.125], [-0.565, -0.09], [-0.575, -0.03], [-0.555, 0.02], [-0.52, 0.035]],
  ],
  mouth: [[-0.52, 0.035], [-0.42, 0.048], [-0.3, 0.06], [-0.2, 0.062]],
  eye: [-0.225, 0.008],
  side: [[-0.08, 0.0], [0.06, 0.03], [0.2, 0.0], [0.32, 0.01], [0.42, -0.002], [0.52, 0.0]],
};

// 表情：口の端の上がり下がり（マイナスで笑う）と、目の描き方
const FACES = [
  { name: "にっこり", mouth: -0.046, eye: "happy" },
  { name: "ごきげん", mouth: -0.036, eye: "round" },
  { name: "ねむい", mouth: 0.0, eye: "sleep" },
  { name: "びっくり", mouth: 0.012, eye: "wide" },
  { name: "すまし顔", mouth: 0.004, eye: "half" },
];

const ASPECT = 1.62;
let W, H;
let ink;         // 描いた線がたまっていく紙
let route = [];  // 一本の線 { x, y, col: 色, v: 筆の速さ }。となり合う点は、すべて線で結ぶ
let times = [];  // それぞれの点に着く時刻（秒）
let drawn = 0;   // どこまで描いたか（点の番号）
let clock = 0;   // 描き始めてからの時間（秒）

function setup() {
  W = floor(min(windowWidth - 24, (windowHeight - 24) * ASPECT) / 2) * 2;
  H = floor(W / ASPECT / 2) * 2;
  createCanvas(W, H);
  ink = createGraphics(W, H);
  start();
}

function start() {
  route = [];
  ink.clear();
  drawn = 0;
  clock = 0;
  compose();
  densify();
  // 筆の速さから、それぞれの点に着く時刻を決める
  times = [0];
  for (let i = 1; i < route.length; i++) {
    times.push(times[i - 1] + dist(route[i].x, route[i].y, route[i - 1].x, route[i - 1].y) / route[i].v);
  }
  const k = DRAW_SEC / times[times.length - 1];
  times = times.map((t) => t * k);
}

// ---- 線をつないでいく道具 -----------------------------------------
function put(x, y, col, v = 1) {
  route.push({ x, y, col, v });
}

// 点の間隔を細かくそろえる（筆の先と線の端が、いつもぴったり重なるように）
function densify() {
  const out = [route[0]];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const n = max(1, ceil(dist(a.x, a.y, b.x, b.y) / 1.5));
    for (let k = 1; k < n; k++) out.push({ x: lerp(a.x, b.x, k / n), y: lerp(a.y, b.y, k / n), col: b.col, v: b.v });
    out.push(b);
  }
  route = out;
}

// いまの筆の先から (x, y) へ、向き a0 で出て a1 で着くように、色も少しずつ移しながら渡る
function linkTo(x, y, a0, a1, h0, h1, col) {
  const p = route[route.length - 1];
  const x1 = p.x + cos(a0) * h0;
  const y1 = p.y + sin(a0) * h0;
  const x2 = x - cos(a1) * h1;
  const y2 = y - sin(a1) * h1;
  for (let i = 1; i <= 70; i++) {
    const t = i / 70;
    put(bezierPoint(p.x, x1, x2, x, t), bezierPoint(p.y, y1, y2, y, t), lerpColor(p.col, col, t));
  }
}

// ---- 情景 ---------------------------------------------------------
function compose() {
  const sea = color(SEA_INK);
  const inks = shuffle(WHALE_INKS).map((c) => color(c));
  const faces = shuffle(FACES);
  const kinds = shuffle([HUMPBACK, SPERM, random([HUMPBACK, SPERM])]);
  const ways = shuffle(random([[1, 1, -1], [1, -1, -1]])); // 右向き 1、左向き -1。三頭が同じ向きにはならない
  const tilt = shuffle([1, -1]); // 水の中の二頭は、片方が上へ、片方が下へ

  const hy = H * 0.365; // 水平線
  const R = W * 0.085;
  const sx = W * random(0.7, 0.8);
  const swell = makeSwell();

  // 跳ねる鯨：頭を上に
  const leap = makeWhale(kinds[0], faces[0], W * random(0.25, 0.28), H * 0.185, W * 0.33, ways[0], -random(0.35, 0.55), random(0.1, 0.35), inks[0], [ways[0] > 0 ? 0.11 : 0.12, 0.035, 0.47, 0.42]);
  // 水の中の二頭
  const big = makeWhale(kinds[1], faces[1], W * 0.29, H * random(0.76, 0.78), W * 0.4, ways[1], tilt[0] * random(0.1, 0.24), random(-0.25, 0.25), inks[1], [ways[1] > 0 ? 0.075 : 0.105, 0.6, 0.55, 0.965]);
  const small = makeWhale(kinds[2], faces[2], W * random(0.76, 0.79), H * random(0.77, 0.8), W * 0.27, ways[2], tilt[1] * random(0.2, 0.5), random(-0.3, 0.3), inks[2], [0.6, 0.6, 0.955, 0.965]);

  // 波が来て、鯨が跳ねる
  waves(-14, W * 0.045, hy, 0.5, 0, swell, sea, [1, 0]);
  linkTo(leap.enter.x, leap.enter.y, 0, leap.enter.a, W * 0.05, W * 0.05, leap.col);
  drawWhale(leap);
  // 海へ落ちて、夕日へ
  const land = max(W * 0.5, leap.exit.x + W * 0.05);
  linkTo(land, hy, leap.exit.a, 0.1, W * 0.05, W * 0.06, sea);
  waves(land, sx - R, hy, 0.5, 0, swell, sea, [0, 0]);
  sun(sx, hy, R);
  waves(sx + R, W * 0.955, hy, 0.5, 0, swell, sea, [0, 0]);

  // うねる波を、右へ左へ折り返しながら下りてくる
  let y = hy;
  for (let j = 1; j <= SEA_ROWS; j++) {
    const gap = H * lerp(0.056, 0.066, (j - 1) / max(1, SEA_ROWS - 1));
    y += gap;
    const left = W * (j % 2 ? 0.055 : 0.045);
    const right = W * (j % 2 ? 0.955 : 0.94);
    const toLeft = j % 2 === 1;
    const from = toLeft ? right : left;
    const to = toLeft ? left : right;
    const a = toLeft ? 0 : PI;
    linkTo(route[route.length - 1].x, y, a, a + PI, gap * 0.65, gap * 0.65, sea);
    waves(route[route.length - 1].x, to, y, lerp(0.8, 1.15, j / SEA_ROWS), j, swell, sea, [0, 0]);
  }

  // 水の中へ
  linkTo(big.enter.x, big.enter.y, PI, big.enter.a, W * 0.05, W * (big.way > 0 ? 0.045 : 0.085), big.col);
  drawWhale(big);
  linkTo(small.enter.x, small.enter.y, big.exit.a, small.enter.a, W * 0.06, W * 0.06, small.col);
  drawWhale(small);
  // 右の端へ抜けていく
  linkTo(W + 14, H * random(0.72, 0.86), small.exit.a, 0, W * 0.04, W * 0.03, sea);
}

// 波のうねり。場所によって、低い波と高い波がある（隣の段とは、ゆっくりずれていく）
function makeSwell() {
  const z = random(1000);
  const ph = random(TWO_PI);
  return {
    phase: (x, j) => (x / (W * WAVE_LEN)) * TWO_PI + ph + j * 0.32,
    height: (x, j) => {
      // 長さの違う二つのうねりを重ねて、低い波と高い波をつくる
      const u = (x / W) * TWO_PI;
      const a = 0.5 + 0.32 * sin(u * 1.7 + z + j * 0.35) + 0.32 * sin(u * 2.9 + z * 1.7 + j * 0.35);
      return lerp(0.25, 1.75, ease(-0.05, 1.05, a));
    },
  };
}

// 波：高い波ほど、頂が尖る。ends は両端で波をしずめるか（0 = しずめる、1 = そのまま）
function waves(x0, x1, y, amp, j, swell, col, ends) {
  const n = max(2, floor(abs(x1 - x0) / min(3, W / 350)));
  const k = TWO_PI / (W * WAVE_LEN);
  for (let i = 1; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    const calm = max(ends[0], ease(0, W * 0.05, abs(x - x0))) * max(ends[1], ease(0, W * 0.05, abs(x1 - x)));
    const h = swell.height(x, j) * calm;
    const th = swell.phase(x, j);
    const lean = min(0.95, 0.2 + 0.5 * h) * calm;
    put(x - (lean * sin(th)) / k, y - H * WAVE * amp * h * cos(th), col);
  }
}

// 夕日：弧を内側へ折り返しながら描く
function sun(sx, hy, R) {
  const col = color(SUN_INK);
  const from = route[route.length - 1].col;
  let side = -1;
  for (let i = 0; i < SUN_ARCS; i++) {
    const r = R * (1 - i / (SUN_ARCS + 0.4));
    const n = max(24, floor((PI * r) / 3));
    for (let q = 0; q <= n; q++) {
      const a = PI * (q / n);
      const c = i === 0 ? lerpColor(from, col, constrain((q / n) * 6, 0, 1)) : col;
      put(sx + side * r * cos(a), hy - r * sin(a), c);
    }
    side = -side;
  }
  const x = route[route.length - 1].x;
  for (let q = 1; q <= 20; q++) {
    const t = q / 20;
    put(lerp(x, sx + R, t), hy, lerpColor(col, from, ease(0.6, 1, t)));
  }
}

// ---- 鯨 -----------------------------------------------------------
// way: 1 = 右向き、-1 = 左向き。tilt: 頭が下がる角度（マイナスで頭が上がる）。bend: 体のしなり
// box: この中に収まるように、はみ出したぶんだけ位置をずらす [左, 上, 右, 下]（画面に対する割合）
function makeWhale(kind, face, cx, cy, len, way, tilt, bend, col, box) {
  const at = ([x, y]) => {
    const lx = -x * way; // 元の形は左向き
    const ly = y + bend * (x * x - 0.12);
    const a = tilt * way;
    return { x: cx + (lx * cos(a) - ly * sin(a)) * len, y: cy + (lx * sin(a) + ly * cos(a)) * len };
  };
  const trace = (segs) => {
    const out = [];
    for (const seg of segs) out.push(...spline(seg).map(at));
    return out;
  };
  const under = trace(kind.under);
  const over = trace(kind.over);
  const facePath = trace(faceSegments(kind, face));
  const all = [...under, ...over];
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const dx = max(0, box[0] * W - min(xs)) + min(0, box[2] * W - max(xs));
  const dy = max(0, box[1] * H - min(ys)) + min(0, box[3] * H - max(ys));
  for (const p of [...all, ...facePath]) {
    p.x += dx;
    p.y += dy;
  }
  // あごから入り、ぐるりと一周して、口、目、体の中を通って、尾の切れ込みへ抜ける。
  // 右向きの鯨は、この道をそっくり逆にたどる（尾から入って、あごへ抜ける）
  const path = [...under, ...over, ...facePath];
  if (way > 0) path.reverse();
  const head = tilt * way;
  return {
    path, way, col,
    enter: { ...path[0], a: way > 0 ? head : head - 0.55 },
    exit: { ...path[path.length - 1], a: way > 0 ? head + 0.35 : head },
  };
}

// 口から目へ、目から尾へ。目は表情ごとに形が違う
function faceSegments(kind, face) {
  const m = kind.mouth;
  const x0 = m[0][0];
  const x1 = m[m.length - 1][0];
  const mouth = m.map(([x, y]) => {
    const t = (x - x0) / (x1 - x0);
    return [x, y + face.mouth * t * t * t];
  });
  const ex = kind.eye[0];
  const ey = kind.eye[1] - 0.006 + min(0, face.mouth) * 0.6; // 笑うと目も上がる
  const corner = mouth[mouth.length - 1];
  const eye = [];
  if (face.eye === "happy" || face.eye === "sleep") {
    // 閉じた目：にっこりは山なり、ねむい目は谷なり
    const up = face.eye === "happy" ? -1 : 1;
    for (let i = 0; i <= 12; i++) {
      const a = PI * (1 - i / 12);
      eye.push([ex + 0.027 * cos(a), ey + up * 0.021 * sin(a)]);
    }
  } else {
    // 丸い目：下から入って、くるりと一周。びっくり目は、中にもうひとつ丸
    const r = face.eye === "wide" ? 0.028 : 0.018;
    const turns = face.eye === "wide" ? 2.6 : face.eye === "half" ? 1.25 : 1.6;
    const n = round(turns * 20);
    for (let i = 0; i <= n; i++) {
      const a = HALF_PI + (TWO_PI * i) / 20;
      const rr = face.eye === "wide" ? r * lerp(1, 0.32, ease(0.9, 1.5, i / 20)) : r;
      eye.push([ex + rr * cos(a), ey + rr * sin(a)]);
    }
    // 半分とじたまぶた：目をまっすぐ横切って抜ける
    if (face.eye === "half") eye.push([ex + r * 1.5, ey - r * 0.1]);
  }
  const s0 = eye[0];
  const s1 = eye[eye.length - 1];
  // 口の端から、頬をふくらませるように回りこんで目へ（口からひと続きの曲線）
  const cheek = [[max(corner[0], s0[0]) + 0.02, lerp(corner[1], s0[1], 0.3)]];
  if (s0[0] < ex - 0.01) cheek.push([ex + 0.004, lerp(corner[1], ey + 0.021, 0.62)]);
  else cheek.push([s0[0] + 0.012, lerp(corner[1], s0[1], 0.85)]);
  return [[...mouth, ...cheek, s0], eye, [s1, ...kind.side]];
}

function drawWhale(w) {
  for (const p of w.path) put(p.x, p.y, w.col, WHALE_SLOW);
}

// Catmull-Rom で、制御点のあいだをなめらかにつなぐ
function spline(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[min(pts.length - 1, i + 2)];
    for (let k = 0; k < 14; k++) {
      const t = k / 14;
      out.push([curvePoint(p0[0], p1[0], p2[0], p3[0], t), curvePoint(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function ease(e0, e1, x) {
  const t = constrain((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ---- 描く ---------------------------------------------------------
function extend(to) {
  ink.noFill();
  ink.strokeWeight(max(1.1, LINE_W * (W / 1000)));
  ink.strokeCap(ROUND);
  ink.strokeJoin(ROUND);
  let i = drawn;
  while (i < to) {
    // 同じ色が続くあいだは、ひと続きで引く
    const col = route[i + 1].col;
    ink.stroke(col);
    ink.beginShape();
    ink.vertex(route[i].x, route[i].y);
    while (i < to && route[i + 1].col === col) {
      i++;
      ink.vertex(route[i].x, route[i].y);
    }
    ink.endShape();
  }
  drawn = to;
}

function draw() {
  clock += min(deltaTime, 100) / 1000;
  let to = drawn;
  while (to < route.length - 1 && times[to + 1] <= clock) to++;
  if (to > drawn) extend(to);

  const k = 1 - ease(DRAW_SEC + HOLD_SEC, DRAW_SEC + HOLD_SEC + FADE_SEC, clock);
  background(PAPER);
  drawingContext.globalAlpha = k;
  image(ink, 0, 0);
  // 筆の先
  if (drawn < route.length - 1) {
    const p = route[drawn];
    noStroke();
    fill(p.col);
    circle(p.x, p.y, max(4, W * 0.007));
  }
  drawingContext.globalAlpha = 1;
  if (clock > DRAW_SEC + HOLD_SEC + FADE_SEC) start();
}

function keyPressed() {
  if (key === "c") saveCanvas("one-line-whale", "png");
}

function mousePressed() {
  start();
}
