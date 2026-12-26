// ---------------------------------------------------------------
//  one line whale
//
//  はじめから終わりまで、一度も途切れない一本の線で、
//  太陽と海と鯨たちの情景を描く。描き終わったらパッと消えて、
//  構図の違う次の絵を、また一本の線で描き始める。
//
//  筆は一度も紙から離れない。動いているあいだは、必ず線を引いている。
//  鯨は、口を輪郭の折り返しとして描く。
//  （鼻先 → 上くちびる → 目をくるり → 下くちびる → あご → お腹 → 尾 → 背中）
//  一周して元の場所に戻るので、体の中を横切らずに、外から次の絵へつながる。
//
//  操作
//    クリック : 次の絵へ
//    c     : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
const SPEED = 0.48;       // 筆の速さ（1 秒に画面の幅の何倍進むか）
const WHALE_SLOW = 0.85;  // 鯨を描くときの筆の速さ（波を 1 として）
const HOLD_SEC = 1.6;     // 描き終わってから消えるまで
const FADE_SEC = 0.25;    // パッと消える速さ
const LINE_W = 2.2;       // 線の太さ（画面幅 1000px のとき）
const WAVE = 0.034;       // 波の高さ（画面の高さに対する割合）
const WAVE_LEN = 0.125;   // 波の長さ（画面の幅に対する割合）
// ----------------------------------------------------------------

const PAPER = "#fafafa";
const SEA_INK = "#3f8496";
const SUN_INK = "#e2583e";
const WHALE_INKS = ["#A459D1", "#E96479", "#7B3F8C", "#C2457A"];

// ---- 構図 ---------------------------------------------------------
// hy: 水平線の高さ、rows: 波の段、sun: 太陽 [x, 半径, 空に浮かぶなら高さ]、
// leaps: 跳ねる鯨 [x, 体長]、swims: 泳ぐ鯨 [x, y, 体長]（どれも画面に対する割合）
// この型をもとに、位置や大きさを毎回ずらし、左右や描く順もひっくり返す
const SCENES = [
  // 跳ねる鯨と、水の中の二頭
  () => ({ hy: 0.37, rows: 3, sun: [random(0.62, 0.84), random(0.07, 0.1)], leaps: [[random(0.2, 0.34), 0.33]], swims: [[0.29, 0.79, 0.36], [0.76, 0.79, 0.27]] }),
  // 大きな鯨と、小さな鯨
  () => ({ hy: 0.19, rows: 2, sun: [random(0.2, 0.8), random(0.05, 0.075)], leaps: [], swims: [[random(0.38, 0.45), random(0.6, 0.66), 0.62], [0.85, random(0.5, 0.86), 0.19]] }),
  // 深い海の三頭
  () => ({ hy: 0.17, rows: round(random(1, 2)), sun: [random(0.15, 0.85), 0.05], leaps: [], swims: [[0.24, random(0.48, 0.55), 0.32], [0.72, random(0.48, 0.56), 0.36], [random(0.4, 0.6), 0.84, 0.28]] }),
  // 空いっぱいに跳ぶ鯨
  () => ({ hy: 0.7, rows: 3, sun: [random(0.78, 0.87), random(0.07, 0.1)], leaps: [[random(0.32, 0.42), 0.56]], swims: [] }),
  // 親子で跳ねる
  () => ({ hy: 0.62, rows: 4, sun: [0.6, 0.06], leaps: [[0.27, 0.44], [0.83, 0.22]], swims: [] }),
  // 太陽をはさんで跳ねる二頭と、下を泳ぐ一頭
  () => ({ hy: 0.45, rows: 2, sun: [0.5, random(0.07, 0.09)], leaps: [[0.19, 0.3], [0.81, 0.28]], swims: [[random(0.35, 0.65), 0.79, 0.44]] }),
  // 高い太陽と、静かに泳ぐ二頭
  () => ({ hy: 0.42, rows: round(random(2, 3)), sun: [random(0.25, 0.75), random(0.06, 0.085), 0.19], leaps: [], swims: [[0.28, 0.8, 0.38], [0.75, 0.79, 0.34]] }),
  // 高い太陽と、跳ねる一頭、泳ぐ一頭
  () => ({ hy: 0.5, rows: 2, sun: [random(0.68, 0.84), random(0.06, 0.08), 0.18], leaps: [[random(0.26, 0.4), 0.4]], swims: [[random(0.35, 0.65), 0.82, 0.4]] }),
];

// ---- 鯨の形 -------------------------------------------------------
// 局所座標（鼻先が左、体長およそ 1）。区間の中はなめらかで、区間の継ぎ目は角になる。
//   under : あご → のど → 胸びれ → お腹 → 尾びれ → 尾びれの上の先
//   over  : 尾びれの上の先 → 背中 → 頭 → 鼻先
//   mouth : 鼻先 → 口の端
//   joints: 線が出入りできる角 [x, y, 外への向き x, y]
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
  chin: [-0.52, 0.03],
  joints: [[0.51, 0, 1, 0], [0.575, -0.112, 0.8, -0.6], [0.585, 0.085, 0.8, 0.6], [-0.55, 0, -1, 0], [0.01, 0.27, 0.5, 0.85], [0.232, -0.112, 0.1, -1]],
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
  chin: [-0.47, 0.055],
  joints: [[0.52, 0, 1, 0], [0.6, -0.125, 0.8, -0.6], [0.6, 0.115, 0.8, 0.6], [-0.575, -0.03, -1, 0], [-0.065, 0.2, 0.3, 0.95]],
};

// 表情：口の端の上がり下がり（マイナスで笑う）、口の開き、目の描き方
const FACES = [
  { name: "にっこり", mouth: -0.046, open: 0.004, eye: "happy" },
  { name: "ごきげん", mouth: -0.036, open: 0.006, eye: "round" },
  { name: "ねむい", mouth: 0.0, open: 0.0, eye: "sleep" },
  { name: "びっくり", mouth: 0.0, open: 0.009, eye: "wide" },
  { name: "すまし顔", mouth: -0.004, open: 0.0, eye: "half" },
];

const ASPECT = 1.62;
let W, H;
let ink;         // 描いた線がたまっていく紙
let route = [];  // 一本の線 { x, y, col: 色, v: 筆の速さ }。となり合う点は、すべて線で結ぶ
let times = [];  // それぞれの点に着く時刻（秒）
let total = 0;   // 描き上がるまでの時間（秒）
let drawn = 0;   // どこまで描いたか（点の番号）
let clock = 0;   // 描き始めてからの時間（秒）
let bag = [];    // まだ使っていない構図（ひと回りするまで同じ型は出ない）
let lastScene = -1;

function setup() {
  W = floor(min(windowWidth - 24, (windowHeight - 24) * ASPECT) / 2) * 2;
  H = floor(W / ASPECT / 2) * 2;
  createCanvas(W, H);
  ink = createGraphics(W, H);
  start();
}

function start() {
  ink.clear();
  drawn = 0;
  clock = 0;
  if (bag.length === 0) {
    bag = shuffle(SCENES.map((_, i) => i));
    if (bag[bag.length - 1] === lastScene) bag.reverse();
  }
  lastScene = bag.pop();
  // 線が鯨の体を横切らない置き方が見つかるまで、置き直す
  let best = null;
  for (let i = 0; i < 40 && (!best || best.cost > 0); i++) {
    route = [];
    const cost = compose(SCENES[lastScene]());
    if (!best || cost < best.cost) best = { cost, route };
  }
  route = best.route;
  start.cost = best.cost;
  if (random() < 0.5) for (const p of route) p.x = W - p.x; // 左右をひっくり返す
  if (random() < 0.35) route.reverse(); // 描く順をひっくり返す（海の底から始まる）
  densify();
  times = [0];
  for (let i = 1; i < route.length; i++) {
    times.push(times[i - 1] + dist(route[i].x, route[i].y, route[i - 1].x, route[i - 1].y) / (route[i].v * SPEED * W));
  }
  total = times[times.length - 1];
}

// ---- 線をつないでいく道具 -----------------------------------------
function put(x, y, col, v = 1) {
  route.push({ x, y, col, v });
}

const pen = () => route[route.length - 1];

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

// p から q へ、向き a0 で出て a1 で着くなめらかな曲線。sway は、途中で潮に揺られる大きさ
function curveTo(p, q, a0, a1, h0, h1, sway = 0) {
  const x1 = p.x + cos(a0) * h0;
  const y1 = p.y + sin(a0) * h0;
  const x2 = q.x - cos(a1) * h1;
  const y2 = q.y - sin(a1) * h1;
  const out = [];
  const d = dist(p.x, p.y, q.x, q.y);
  const nx = -(q.y - p.y) / (d || 1);
  const ny = (q.x - p.x) / (d || 1);
  for (let i = 1; i <= 90; i++) {
    const t = i / 90;
    const s = sway * d * sin(TWO_PI * 1.5 * t) * sin(PI * t);
    out.push({ x: bezierPoint(p.x, x1, x2, q.x, t) + nx * s, y: bezierPoint(p.y, y1, y2, q.y, t) + ny * s });
  }
  return out;
}

// 色を少しずつ移しながら、いまの筆の先からつなぐ
function follow(pts, col) {
  const from = pen().col;
  pts.forEach((p, i) => put(p.x, p.y, lerpColor(from, col, (i + 1) / pts.length)));
}

// ---- 情景 ---------------------------------------------------------
// 描いた線を route に入れ、まずいところ（体を横切る、はみ出す、重なる）の多さを返す
function compose(sc) {
  const sea = color(SEA_INK);
  const inks = shuffle(WHALE_INKS).map((c) => color(c));
  const faces = shuffle(FACES);
  const n = sc.leaps.length + sc.swims.length;
  const kinds = shuffle([HUMPBACK, SPERM, random([HUMPBACK, SPERM])]);
  const ways = shuffle([1, -1, random([1, -1])]); // 右向き 1、左向き -1。同じ向きにはそろわない
  const hy = H * sc.hy;
  const swell = makeSwell();
  let k = 0;
  const next = (cx, cy, len, tilt, bend, box) => {
    const w = makeWhale(kinds[k], faces[k], cx * W, cy * H, len * W, ways[k], tilt, bend, inks[k], box);
    k++;
    return w;
  };

  const seaBottom = sc.hy + sc.rows * 0.062 + 0.045;
  const leaps = sc.leaps.map(([x, len]) =>
    next(x, sc.hy / 2, len, -random(0.35, 0.75), random(-0.1, 0.35), [x - len * 0.62, 0.035, x + len * 0.62, sc.hy - 0.035]));
  const swims = sc.swims.map(([x, y, len]) =>
    next(x + random(-0.03, 0.03), y, len * random(0.9, 1.08), random(-0.5, 0.5) * min(1, 0.25 / len), random(-0.3, 0.3), [0.075, seaBottom + 0.02, 0.925, 0.95]));
  const all = [...leaps, ...swims];
  let cost = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) cost += overlap(all[i], all[j]);

  // 水平線：左の端から、太陽と跳ねる鯨を順につないでいく
  const stops = leaps.map((w) => ({ x: lowest(w).x, w }));
  stops.push({ x: sc.sun[0] * W });
  stops.sort((a, b) => a.x - b.x);
  put(-14, hy, sea);
  for (const st of stops) {
    if (st.w) {
      const j = lowest(st.w);
      const g = W * 0.035;
      waveTo(max(pen().x + 2, j.x - g), hy, 0.5, 0, swell, sea);
      const h = max(8, hy - j.y);
      follow(curveTo(pen(), j, 0, -HALF_PI + 0.5, g * 0.8, h * 0.4), st.w.col);
      whale(st.w, j);
      const land = { x: j.x + g, y: hy };
      const down = curveTo(pen(), land, HALF_PI - 0.5, 0, h * 0.4, g * 0.8);
      cost += crossing(down, all, 0);
      follow(down, sea);
    } else {
      const [, r, high] = sc.sun;
      const R = W * r;
      if (stops.some((o) => o.w && abs(o.x - st.x) < R + W * 0.05)) cost += 30;
      const probe = [];
      for (let a = 0; a < TWO_PI; a += 0.3) probe.push({ x: st.x + R * 1.15 * cos(a), y: (high ? high * H : hy) + R * 1.15 * sin(a) });
      cost += crossing(probe, all, 0) * 3;
      if (high) highSun(st.x, high * H, R, hy, swell, sea, all);
      else halfSun(st.x, hy, R, swell, sea);
    }
  }

  // うねる波を、折り返しながら下りてくる
  const last = sc.rows;
  let right = W * random(0.93, 0.965);
  let left = W * random(0.035, 0.07);
  waveTo(right, hy, 0.5, 0, swell, sea);
  let y = hy;
  for (let j = 1; j <= last; j++) {
    const gap = H * lerp(0.056, 0.066, j / last);
    y += gap;
    const toLeft = j % 2 === 1;
    const a = toLeft ? 0 : PI;
    follow(curveTo(pen(), { x: pen().x, y }, a, a + PI, gap * 0.65, gap * 0.65), sea);
    let to = toLeft ? left : right;
    if (j === last && swims.length === 0) to = toLeft ? -14 : W + 14; // 泳ぐ鯨がいなければ、そのまま画面の外へ
    waveTo(to, y, lerp(0.8, 1.15, j / last), j, swell, sea);
  }
  if (swims.length === 0) return cost;

  // 水の中：体を横切らない順と道を探しながら、鯨から鯨へ
  let away = last % 2 === 1 ? PI : 0;
  const rest = swims.slice();
  const top = y + H * WAVE * 1.6;
  while (rest.length) {
    let best = null;
    for (const w of rest) {
      for (let i = 0; i < 90; i++) {
        const j = random(w.joints);
        const pts = curveTo(pen(), j, away + random(-0.35, 0.35), j.a + PI + random(-0.7, 0.7), W * random(0.06, 0.2), W * random(0.05, 0.18), random(-0.07, 0.07));
        const c = crossing(pts, all, top) * 10 + pathLength(pts) / W;
        if (!best || c < best.c) best = { c, pts, w, j };
      }
    }
    cost += floor(best.c / 10);
    follow(best.pts, best.w.col);
    whale(best.w, best.j);
    away = best.j.a;
    rest.splice(rest.indexOf(best.w), 1);
  }
  // 画面の外へ抜けていく
  let best = null;
  for (let i = 0; i < 120; i++) {
    const side = random([-1, 1]);
    const q = { x: side > 0 ? W + 14 : -14, y: H * random(seaBottom + 0.06, 0.95) };
    const pts = curveTo(pen(), q, away + random(-0.7, 0.7), side > 0 ? 0 : PI, W * random(0.05, 0.2), W * random(0.05, 0.16), random(-0.08, 0.08));
    const c = crossing(pts, all, top, true) * 10 + (pathLength(pts) / W) * 0.6;
    if (!best || c < best.c) best = { c, pts };
  }
  cost += floor(best.c / 10);
  follow(best.pts, sea);
  return cost;
}

function pathLength(pts) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i].x, pts[i].y, pts[i - 1].x, pts[i - 1].y);
  return l;
}

// 線が鯨の体の中を通るところと、水面や画面の外にはみ出すところを数える
function crossing(pts, whales, top, leaving = false) {
  let c = 0;
  pts.forEach((p, i) => {
    if (i < 3 || i > pts.length - 4) return;
    if (p.y > H * 0.985 || p.y < top && i > 24 || (!leaving && (p.x < W * 0.012 || p.x > W * 0.988))) c++;
    for (const w of whales) if (inside(p, w.body)) c++;
  });
  return c;
}

function inside(p, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

// 鯨どうしが近すぎるところを数える
function overlap(a, b) {
  let c = 0;
  for (const p of a.body) for (const q of b.body) if (abs(p.x - q.x) < W * 0.022 && abs(p.y - q.y) < W * 0.022) c++;
  return c;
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

// 波：高い波ほど、頂が尖る。両端では、つなぎやすいように波をしずめる
function waves(x0, x1, y, amp, j, swell, col) {
  const n = max(2, floor(abs(x1 - x0) / min(3, W / 350)));
  const k = TWO_PI / (W * WAVE_LEN);
  for (let i = 1; i <= n; i++) {
    const x = lerp(x0, x1, i / n);
    const calm = ease(0, W * 0.05, abs(x - x0)) * ease(0, W * 0.05, abs(x1 - x));
    const h = swell.height(x, j) * calm;
    const th = swell.phase(x, j);
    const lean = min(0.95, 0.2 + 0.5 * h) * calm;
    put(x - (lean * sin(th)) / k, y - H * WAVE * amp * h * cos(th), col);
  }
}

function waveTo(x, y, amp, j, swell, col) {
  waves(pen().x, x, y, amp, j, swell, col);
}

// 水平線に沈む太陽：弧を内側へ折り返しながら描く
function halfSun(sx, hy, R, swell, sea) {
  waveTo(max(pen().x + 2, sx - R), hy, 0.5, 0, swell, sea);
  const col = color(SUN_INK);
  const arcs = R > W * 0.065 ? 7 : 5;
  let side = -1;
  for (let i = 0; i < arcs; i++) {
    const r = R * (1 - i / (arcs + 0.4));
    const n = max(24, floor((PI * r) / 3));
    for (let q = 0; q <= n; q++) {
      const a = PI * (q / n);
      put(sx + side * r * cos(a), hy - r * sin(a), i === 0 ? lerpColor(sea, col, constrain((q / n) * 6, 0, 1)) : col);
    }
    side = -side;
  }
  const x = pen().x;
  for (let q = 1; q <= 20; q++) put(lerp(x, sx + R, q / 20), hy, lerpColor(col, sea, ease(0.6, 1, q / 20)));
}

// 空に浮かぶ太陽：海から糸のようにのぼり、渦を巻いて中心へ、折り返して外へ、また海へ
function highSun(sx, sy, R, hy, swell, sea) {
  const g = W * 0.03;
  waveTo(max(pen().x + 2, sx - g), hy, 0.5, 0, swell, sea);
  const col = color(SUN_INK);
  const turns = 3;
  const n = 200;
  const spiral = (t) => {
    const a = HALF_PI + TWO_PI * turns * t;
    return { x: R * (1 - t) * cos(a), y: R * (1 - t) * sin(a) };
  };
  const h = hy - sy - R;
  follow(curveTo(pen(), { x: sx, y: sy + R }, 0, PI, g * 1.5, g * 1.5), col);
  for (let i = 1; i <= n; i++) put(sx + spiral(i / n).x, sy + spiral(i / n).y, col);
  for (let i = n - 1; i >= 0; i--) put(sx - spiral(i / n).x, sy - spiral(i / n).y, col);
  for (let i = 1; i <= 60; i++) put(sx + R * cos(-HALF_PI - PI * (i / 60)), sy + R * sin(-HALF_PI - PI * (i / 60)), col);
  follow(curveTo(pen(), { x: sx + g, y: hy }, 0, 0, g * 0.6, g), sea);
}

// ---- 鯨 -----------------------------------------------------------
// way: 1 = 右向き、-1 = 左向き。tilt: 頭が下がる角度（マイナスで頭が上がる）。bend: 体のしなり
// box: この中に収まるように、大きすぎれば縮め、はみ出せばずらす [左, 上, 右, 下]
function makeWhale(kind, face, cx, cy, len, way, tilt, bend, col, box) {
  const a = tilt * way;
  const turn = (x, y) => ({ x: x * cos(a) - y * sin(a), y: x * sin(a) + y * cos(a) });
  const shape = ([x, y]) => turn(-x * way, y + bend * (x * x - 0.12));
  const join = (segs) => segs.flatMap((seg) => smoothLine(seg));
  const outline = [...join(kind.under), ...join(kind.over)];
  const ringLocal = [...outline, ...join(faceSegments(kind, face))]; // あごから始まり、あごに戻る
  const o = outline.map(shape);
  const x0 = min(o.map((p) => p.x));
  const x1 = max(o.map((p) => p.x));
  const y0 = min(o.map((p) => p.y));
  const y1 = max(o.map((p) => p.y));
  const L = min(len, ((box[2] - box[0]) * W) / (x1 - x0), ((box[3] - box[1]) * H) / (y1 - y0));
  const px = constrain(cx, box[0] * W - x0 * L, box[2] * W - x1 * L);
  const py = constrain(cy, box[1] * H - y0 * L, box[3] * H - y1 * L);
  const place = (p) => ({ x: px + p.x * L, y: py + p.y * L });
  const ring = ringLocal.map((p) => place(shape(p)));
  const joints = kind.joints.map(([jx, jy, dx, dy]) => {
    let at = 0;
    outline.forEach((p, i) => {
      if (dist(p[0], p[1], jx, jy) < dist(outline[at][0], outline[at][1], jx, jy)) at = i;
    });
    const d = turn(-dx * way, dy);
    return { ...ring[at], at, a: atan2(d.y, d.x) };
  });
  return { ring, joints, col, body: o.filter((_, i) => i % 3 === 0).map(place) };
}

// 水面にいちばん近い尾びれの角
function lowest(w) {
  return w.joints.slice(0, 3).reduce((m, j) => (j.y > m.y ? j : m));
}

// 角 j から輪郭をぐるりと一周して、同じ角に戻る
function whale(w, j) {
  const loop = [...w.ring.slice(j.at), ...w.ring.slice(0, j.at + 1)];
  if (random() < 0.5) loop.reverse();
  for (const p of loop) put(p.x, p.y, w.col, WHALE_SLOW);
}

// 鼻先 → 上くちびる → 口の端 → 目 → 口の端 → 下くちびる → あご
function faceSegments(kind, face) {
  const m = kind.mouth;
  const x0 = m[0][0];
  const x1 = m[m.length - 1][0];
  const at = (x) => (x - x0) / (x1 - x0);
  const upper = m.map(([x, y]) => [x, y + face.mouth * pow(at(x), 3)]);
  const lower = upper.slice(1).reverse().map(([x, y]) => [x, y + 0.004 + (0.009 + face.open) * sin(PI * pow(1 - at(x), 0.6) * 0.62)]);
  lower.push(kind.chin);
  const corner = upper[upper.length - 1];
  const ex = kind.eye[0];
  const ey = kind.eye[1] - 0.006 + min(0, face.mouth) * 0.6; // 笑うと目も上がる
  const eye = [];
  if (face.eye === "happy" || face.eye === "sleep") {
    // 閉じた目：にっこりは山なり、ねむい目は谷なり。細い三日月にして戻る
    const up = face.eye === "happy" ? -1 : 1;
    const y = up < 0 ? ey + 0.006 : ey;
    for (let i = 0; i <= 14; i++) eye.push([ex + 0.027 * cos((PI * i) / 14), y + up * 0.021 * sin((PI * i) / 14)]);
    for (let i = 13; i >= 0; i--) eye.push([ex + 0.027 * cos((PI * i) / 14), y + up * 0.015 * sin((PI * i) / 14)]);
  } else {
    // 丸い目：下から入って、くるりと回り、右から下りてくる。びっくり目は、中にもうひとつ丸
    const wide = face.eye === "wide";
    const r = wide ? 0.028 : 0.019;
    const n = wide ? 55 : 35;
    for (let i = 0; i <= n; i++) {
      const a = HALF_PI + (TWO_PI * i) / 20;
      const small = wide ? ease(18, 26, i) * (1 - ease(46, 54, i)) : 0;
      if (face.eye === "half" && i > 25) break;
      eye.push([ex + r * (1 - 0.62 * small) * cos(a), ey + r * (1 - 0.62 * small) * sin(a)]);
    }
    if (face.eye === "half") eye.push([ex + r * 1.25, ey - r * 0.05]); // 半分とじたまぶた：目をまっすぐ横切る
  }
  const s0 = eye[0];
  const s1 = eye[eye.length - 1];
  const up = [corner, [corner[0] - 0.004, lerp(corner[1], s0[1], 0.55)], s0];
  const down = [s1, [max(s1[0], corner[0]) + 0.012, lerp(s1[1], lower[0][1], 0.6)], lower[0]];
  return [upper, up, eye, down, lower];
}

// Catmull-Rom で、制御点のあいだをなめらかにつなぐ
// （p5.js 2.x では curvePoint がなくなり、spline は別の関数の名前になったので、どちらも使わない）
function smoothLine(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[min(pts.length - 1, i + 2)];
    for (let k = 0; k < 14; k++) {
      const t = k / 14;
      out.push([catmullRom(p0[0], p1[0], p2[0], p3[0], t), catmullRom(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// b から c へ向かう曲線の、t（0〜1）のところの値。a と d は、その手前と次の点
function catmullRom(a, b, c, d, t) {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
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

  background(PAPER);
  drawingContext.globalAlpha = 1 - constrain((clock - total - HOLD_SEC) / FADE_SEC, 0, 1);
  image(ink, 0, 0);
  // 筆の先
  if (drawn < route.length - 1) {
    const p = route[drawn];
    noStroke();
    fill(p.col);
    circle(p.x, p.y, max(4, W * 0.007));
  }
  drawingContext.globalAlpha = 1;
  if (clock > total + HOLD_SEC + FADE_SEC) start();
}

function keyPressed() {
  if (key === "c") saveCanvas("one-line-whale", "png");
}

function mousePressed() {
  start();
}
