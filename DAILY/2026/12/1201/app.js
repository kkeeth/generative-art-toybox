// ---------------------------------------------------------------
//  yggdrasil
//
//  画面全体にベクトル場があり、粒子はそれに流されるだけ。
//  はじめ場は中央の渦ひとつで、粒子はそこを回っている。
//  やがて渦から上へ幹が、下へ根が開いていく。
//  枝は樹冠に散らばった目印を探して伸び、根は大地の目印を探して這う
//  （space colonization）。太さは先端の数が集まるほど増す（パイプモデル）。
//  流れは中央の円から湧き、上へは幹を昇って葉へ、下へは根の先へと伸びていく。
//  場がほどけると木は散り、痕跡も闇に溶けて跡形なく消え、また渦から始まる。
//  一部の粒子は最後まで場を読まない。
//  核は白く、幹は茶、根は焦げ茶、葉は緑。粒はいる場所の色へ少しずつ染まる。
//  画面はポスターの枠組みを持つ。細い罫線・隅の小さな文字・等間隔の点の面は
//  動かずに残り、木だけがその窓の中で満ちて、消える。
// ---------------------------------------------------------------

let STRAY_RATIO   = 0.14;   // 場を読まない個体の割合
let CYCLE_FRAMES  = 2400;   // 約40秒で一周
const GROW_STEPS  = 9;      // 何段に分けて伸びるか
let MAX_PARTICLES = 5000;
const CELL = 5;             // 場を焼き込む格子の粗さ
const FALL = 12;            // 枝のまわりに場が及ぶ距離
const PIPE = 2.0;           // 太さの合成則（ダ・ヴィンチ則）
const AGE  = 0.025;         // 一節ごとの肥大。長い枝ほど根元が太る

const BG   = [0, 0, 0];
const INK  = [196, 212, 255];   // 場の外を漂う粒・逸脱する粒・枠の文字
const HEAT = [255, 138, 72];
// 木の色。核は白、幹は茶、根へ下るほど焦げ茶、枝先へ上るほど緑に寄せる。
// 粒は場の色へゆっくり染まるので、境目は流れに沿ったグラデーションになる
// 茶は暗い橙なので、黒の上で明るく重なると橙に見える。彩度を抑えて置く
const CORE      = [236, 240, 252];
const BARK_HI   = [168, 130, 94];   // 主枝の付け根
const BARK      = [156, 116, 82];   // 幹
const ROOT      = [ 92,  60, 42];   // 根の付け根
const ROOT_DEEP = [ 54,  36, 27];   // 根の先（焦げ茶）
const TWIG      = [124, 130, 74];   // 枝から葉への移り目
const LEAF_DEEP = [ 54, 120, 62];   // 樹冠の下側
const LEAF_LIT  = [120, 170, 80];   // 樹冠の上側
const CORE_K    = 0.68;             // 白い核の大きさ（渦の半径に対して）。渦の外側は幹の色で巻く

let trail;
// 痕跡：画面の半分の解像度で、色を浮動小数のまま溜める。
// 8bit の層に薄く重ねると弱い色成分ほど丸めで消え、茶は赤へ、緑は蛍光の緑へ転ぶため
const RES_S    = 2;        // 痕跡の粗さ（画面の 1/2）
const RES_GAIN = 2.0;      // 一度に残す濃さ
const RES_KEEP = 0.9975;   // 一フレームで残る割合（半減に約 4.5 秒）
let RES, resW, resH, resCv, resCtx, resImg;
let particles = [];
// 場：向き / 強さ / 生える順 / 葉か / 帯の半幅 / 中心線からのずれ / 色
let GW, GH, FX, FY, FS, FG, FT, FH, FO, CR, CG, CB;
let CX, CY, VR, CORE_R, WHITE_R;
let SPOTS = [];             // 木の上の格子。粒子の一部はここに生まれる
let LEAVES = [];            // 葉叢の格子。粒子の一部はここに生まれ、巻きながら溜まる
const LEAF_SPAWN = 0.2;    // 葉叢に生まれる粒の割合
const LEAF_DAB   = 0.8;     // 葉叢でタッチを太くする度合い
const LEAF_SOFT  = 0.6;     // そのぶん淡くする度合い
const LEAF_GLOW  = 4.0;     // 葉叢で痕跡（やわらかい光）を濃く残す度合い
let SRC_RX = 1, SRC_RY = 1; // 湧き出し口（中央の円）の広がり
let GROUND = 0;             // 地表の高さ（幹と根の境目）
let HWREF = 1;              // 幹の太さの目安。太い所ほど粒子を多く撒く
let FRONT_SOFT = 0.03;      // 伸びる先端のぼかし幅（生える順の単位）
let phase = 0, showHud = true;

// ---- ポスターの枠組み：木は窓の中だけで起こり、枠と文字は残り続ける ----
const TITLE  = 'yggdrasil';
const NUMBER = '1201';
const DATE   = '2026.12.01';
const TYPE   = '"Helvetica Neue", Helvetica, Arial, sans-serif';
let FRAME = { m: 0, band: 0, ts: 10, x0: 0, y0: 0, x1: 0, y1: 0 };
let showFrame = true;
let treeNo = 1;             // 通し番号：この画面で何本目の木か
let cyc = 0, clock = 0;     // 一周の中のフレーム / 通算のフレーム

// ---- 書き出し：c で一枚、s で一周（渦が現れてから闇に消えるまで）を GIF に ----
const GIF_SIZE = 720;       // GIF の長辺（px）。大きくするほど重くなる
const GIF_STEP = 3;         // 何フレームごとに一コマ刻むか（3 で 20fps、一周 800 コマ）
let rec = null;             // 書き出し中の GIF

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  layout();
  makeLayers();
  makeOverlay();
  bakeField();
  background(BG);
}

// 余白・帯・文字の大きさ。木はこの窓（x0..x1, y0..y1）の中に収める
function layout() {
  const base = min(width, height);
  const m = round(max(16, base * 0.035));
  const band = round(max(22, base * 0.03));
  FRAME = { m, band, ts: max(10, round(base * 0.0115)),
            x0: m, y0: m + band, x1: width - m, y1: height - m - band };
}

function makeLayers() {
  trail = createGraphics(width, height);
  trail.pixelDensity(1); trail.clear();
  resW = ceil(width / RES_S); resH = ceil(height / RES_S);
  RES = new Float32Array(resW * resH * 3);
  if (!resCv) resCv = document.createElement('canvas');
  resCv.width = resW; resCv.height = resH;
  resCtx = resCv.getContext('2d');
  resImg = resCtx.createImageData(resW, resH);
  for (let q = 3; q < resImg.data.length; q += 4) resImg.data[q] = 255;
}

// -----------------------------------------------------------------
//  重ね描き：罫線・点・文字は、粒子の画面（1 倍）とは別の高精細なキャンバスに描く。
//  本体を 2 倍にすると描画が半分の速さになり、動きまで遅くなるため
// -----------------------------------------------------------------
let frameCv, textCv, textCtx, DPR = 1;

function makeOverlay() {
  DPR = min(2, window.devicePixelRatio || 1);
  if (!frameCv) { frameCv = overlayCanvas(); textCv = overlayCanvas(); }
  drawSheet(sizeOverlay(frameCv));
  textCtx = sizeOverlay(textCv);
  frameCv.style.display = showFrame ? 'block' : 'none';
}

function overlayCanvas() {
  const c = document.createElement('canvas');
  c.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;';
  document.body.appendChild(c);
  return c;
}

function sizeOverlay(c) {
  c.width = round(width * DPR); c.height = round(height * DPR);
  c.style.width = width + 'px'; c.style.height = height + 'px';
  const ctx = c.getContext('2d');
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  return ctx;
}

// =================================================================
//  場を焼く
// =================================================================
function bakeField() {
  GW = ceil(width / CELL) + 1;
  GH = ceil(height / CELL) + 1;
  const n = GW * GH;
  FX = new Float32Array(n); FY = new Float32Array(n);
  FS = new Float32Array(n); FG = new Float32Array(n);
  FT = new Float32Array(n); FH = new Float32Array(n);
  FO = new Float32Array(n);
  CR = new Float32Array(n); CG = new Float32Array(n); CB = new Float32Array(n);

  CX = width * 0.5;
  CY = height * 0.58;                  // 核の円：画面の真ん中より少し下、幹の真ん中
  const base = min(width, height);
  VR = base * 0.085;
  GROUND = CY + VR * 1.25 * 1.5;       // 地表：幹の根元

  HWREF = base * 0.10;
  SRC_RX = base * 0.12; SRC_RY = VR;
  CORE_R = VR * 1.25;                  // 核の渦の半径
  WHITE_R = CORE_R * CORE_K;           // そのうち白く光る範囲
  const { segs, eddies, fan, foliage } = growTree(base);
  segs.sort((a, b) => max(b.hw1, b.hw2) - max(a.hw1, a.hw2));   // 太い順に焼く
  for (const s of segs) stampSeg(s);
  stampFan(fan);
  for (const f of foliage) stampFoliage(f);
  for (const e of eddies) stampEddy(e);
  blurFG(3, 2);
  blurCrownDir(2);

  let mx = 0;
  for (let i = 0; i < n; i++) if (FS[i] > 0) mx = max(mx, FG[i]);
  for (let i = 0; i < n; i++) FG[i] /= (mx || 1);
  FRONT_SOFT = base * 0.03 / (mx || 1);   // 先端の向こう、約 base*0.03 ずつ薄れていく

  SPOTS = []; LEAVES = [];
  for (let i = 0; i < n; i++) {
    if (FS[i] > 0.55) SPOTS.push(i);
    if (FT[i] >= 1 && FS[i] > 0.3) LEAVES.push(i);
  }
}

// -----------------------------------------------------------------
//  木を育てる：幹は直接描き、枝と根は目印へ向かって伸ばす
// -----------------------------------------------------------------
function growTree(base) {
  const H = height;
  const top = FRAME.y0 + max(12, H * 0.02);   // 樹冠の天井：枠の上罫線より下に収める
  const span = CY - top;
  const R0 = VR * 1.25;                  // 核の円の見かけの半径
  const Ty = CY - R0 * 2.1;              // 幹の頂（主枝の分かれ目）
  const D = max(6, base * 0.012);        // 一節の長さ
  const MARGIN = FRAME.x0 + max(18, width * 0.025);

  const hwFlare = base * 0.18;           // 根張り
  const hwCore  = base * 0.15;           // 核のまわり。核の円よりひと回り太い
  const hwTop   = base * 0.13;

  const nodes = [];
  const add = (x, y, parent, kind) => {
    const id = nodes.length;
    const p = parent >= 0 ? nodes[parent] : null;
    nodes.push({ x, y, parent, kind, kids: [], R: 1, h: 0, hw: 0,
                 g: p ? p.g + Math.hypot(x - p.x, y - p.y) : 0 });
    if (p) p.kids.push(id);
    return id;
  };

  // --- 幹：核の円を真ん中に抱える。核から上は樹冠へ、下は地表へ伸び、流れも上下に分かれる
  const trunkLen = GROUND - Ty;
  const sway = random(1000), lean = random(-0.04, 0.04);
  const xAt = y => {
    const t = (CY - y) / trunkLen;
    return CX + (noise(sway + t * 1.4) - noise(sway)) * hwCore * 0.9 + lean * trunkLen * t * abs(t);
  };
  const hwAt = y => y >= CY ? lerp(hwCore, hwFlare, pow(min(1, (y - CY) / (GROUND - CY)), 2.2))
                            : lerp(hwCore, hwTop, (CY - y) / (CY - Ty));
  const coreId = add(CX, CY, -1, 'trunk');
  const trunk = [coreId], lower = [coreId];
  const steps = max(6, round((CY - Ty) / D));
  for (let i = 1; i <= steps; i++) {
    const y = CY - (CY - Ty) * i / steps;
    trunk.push(add(xAt(y), y, trunk[i - 1], 'trunk'));
  }
  const lowEnd = GROUND + VR * 0.35;               // 地表のうねりの分だけ深く
  const nLow = max(4, round((lowEnd - CY) / D));
  for (let i = 1; i <= nLow; i++) {
    const y = CY + (lowEnd - CY) * i / nLow;
    lower.push(add(xAt(y), y, lower[i - 1], 'trunk'));
  }
  for (const id of trunk.concat(lower)) nodes[id].hw = hwAt(min(nodes[id].y, GROUND));
  const T = nodes[trunk[steps]];
  const B = nodes[lower[nLow]];

  // うねる二次曲線に沿って節を並べる（主枝と太い根に使う）
  const curve = (prev, sx, sy, qx, qy, ex, ey, amp, kind, onNode) => {
    const L = Math.hypot(ex - sx, ey - sy);
    const n = max(3, round(L / D)), seed = random(1000);
    for (let i = 1; i <= n; i++) {
      const u = i / n, v = 1 - u;
      let x = v * v * sx + 2 * v * u * qx + u * u * ex;
      let y = v * v * sy + 2 * v * u * qy + u * u * ey;
      const tx = 2 * v * (qx - sx) + 2 * u * (ex - qx);
      const ty = 2 * v * (qy - sy) + 2 * u * (ey - qy);
      const tm = Math.hypot(tx, ty) || 1;
      const wob = (noise(seed + u * 2.2) - 0.5) * 2 * amp * sin(u * PI);
      x += -ty / tm * wob; y += tx / tm * wob;
      prev = add(x, y, prev, kind);
      onNode(prev, i, u);
    }
    return prev;
  };

  // --- 樹冠の目印：天井の下に収まるドーム。葉叢は上寄りに置き、真横には張り出させない
  const RX = min(width * 0.5 - MARGIN - 8, span * 1.5);
  const yD = T.y + H * 0.03;
  const RY = yD - top - 16;
  const clumps = [];
  const K = floor(random(6, 9));
  for (let k = 0; k < K; k++) {
    const th = map(k, 0, K - 1, -PI + 0.45, -0.45) + random(-0.07, 0.07);
    clumps.push({ x: CX + cos(th) * RX * 0.68, y: yD + sin(th) * RY * 0.72,
                  rx: RX * random(0.20, 0.28), ry: RY * random(0.24, 0.34) });
  }
  for (let k = 0; k < 3; k++) {
    clumps.push({ x: CX + random(-0.35, 0.35) * RX, y: yD - RY * random(0.45, 0.72),
                  rx: RX * random(0.16, 0.24), ry: RY * random(0.18, 0.26) });
  }
  const crownPts = [];
  for (let guard = 0; crownPts.length < 620 && guard < 40000; guard++) {
    const c = random(clumps);
    const a = random(TWO_PI), r = sqrt(random());
    const x = c.x + cos(a) * r * c.rx, y = c.y + sin(a) * r * c.ry;
    if (y < top + 12 || x < MARGIN || x > width - MARGIN) continue;
    if (y < yD && sq((x - CX) / RX) + sq((y - yD) / RY) > 1) continue;
    if (y > T.y - H * 0.02 && abs(x - CX) < RX * 0.30) continue;   // 幹のまわりは空ける
    if (Math.hypot(x - T.x, y - T.y) < RY * 0.3) continue;         // 幹の頂から箒が出ないように
    crownPts.push([x, y]);
  }

  // --- 主枝：幹の縁から斜め上へ。まず立ち上がってから開き、急に真横へは折れない
  const nLimbs = floor(random(3, 6));
  const limbNodes = [];
  for (let k = 0; k < nLimbs; k++) {
    const side = map(k, 0, nLimbs - 1, -1, 1);
    const a = side * 0.9 + random(-0.1, 0.1);                       // 真上からの角度（外側でも±50°ほど）
    const sId = trunk[steps - 1 - floor(abs(side) * 3 + random(2))];   // 外側の枝ほど低く出る
    const src = nodes[sId];
    // 幹の中心からではなく、幹の幅に割り振った位置から出す（頂がくびれないように）
    const first = add(src.x + side * src.hw * 0.75, src.y - src.hw * 0.25, sId, 'crown');
    const s = nodes[first];
    // ドームの縁の手前まで。内側の主枝は短く止め、そこから先は小枝と葉に散らす
    // （真ん中の主枝が天辺まで太く昇ると、葉ではなく二本目の幹に見える）
    const reach = lerp(0.5, 0.8, abs(side)) / Math.hypot(sin(a) / RX, cos(a) / RY);
    const ex = constrain(s.x + sin(a) * reach, MARGIN, width - MARGIN);
    const ey = max(top + 24, s.y - cos(a) * reach);
    curve(first, s.x, s.y, lerp(s.x, ex, 0.25), lerp(s.y, ey, 0.6), ex, ey,
          reach * random(0.06, 0.12), 'crown',
          (id, i, u) => { if (i % 5 === 0 && u > 0.3) limbNodes.push(id); });   // 小枝はまばらな節からだけ出す
  }

  const crownStarts = trunk.filter((id, i) => i / steps > 0.75).concat(limbNodes);
  colonize(nodes, add, crownStarts, crownPts, {
    D, di: base * 0.13, dk: D * 1.7, tx: 0, ty: -0.03, jit: 0.30,
    kind: 'crown', lead: trunk[steps]
  });

  // --- 根：太い根を5〜7本、根張りの縁から斜め下へ。真横には這わせない。画面の下へははみ出してよい
  const RXr = min(width * 0.42, RX * 0.8);
  const bottom = H * 1.25;
  const nRoots = floor(random(5, 8));
  const firstRoots = [], rootNodes = [];
  for (let k = 0; k < nRoots; k++) {
    const side = map(k, 0, nRoots - 1, -1, 1);
    const a = side * 0.95 + random(-0.1, 0.1);                      // 真下からの角度（外側は±55°ほど）
    const sx = B.x + side * hwFlare * 0.75, sy = GROUND + hwFlare * 0.05;
    const L = (bottom - sy) / max(0.5, cos(a)) * random(0.85, 1.05);
    const ex = sx + sin(a) * L, ey = sy + cos(a) * L;
    // 少し外へ張ってから潜る（大地をつかむ）
    curve(lower[nLow], sx, sy, sx + sin(a) * L * 0.5, sy + cos(a) * L * 0.45, ex, ey,
          L * random(0.04, 0.08), 'root',
          (id, i, u) => {
            if (i === 1) firstRoots.push(id);
            if (i % 4 === 0 && u > 0.12) rootNodes.push(id);   // 細い根はまばらな節からだけ出す
          });
  }
  const rootPts = [];
  for (let guard = 0; rootPts.length < 160 && guard < 30000; guard++) {
    const v = pow(random(), 1.2);
    const y = GROUND + H * 0.05 + v * (bottom - GROUND);
    const half = min(RXr, hwFlare * 0.7 + (y - GROUND) * 1.3);    // 下へ開く扇
    const x = B.x + random(-1, 1) * half;
    if (abs(x - B.x) < hwFlare * 0.8 && y < GROUND + hwFlare * 0.8) continue;
    rootPts.push([x, y]);
  }
  colonize(nodes, add, rootNodes, rootPts, {
    D, di: base * 0.12, dk: D * 2.2, tx: 0, ty: 0.06, jit: 0.28,
    kind: 'root', lead: firstRoots[0],
    angMin: PI / 6, angMax: PI * 5 / 6                // 伸びる向きは真下から±60°まで
  });

  // --- 太さ：先端から幹へ向かって合流させる
  for (let i = nodes.length - 1; i >= 0; i--) {
    const nd = nodes[i];
    if (!nd.kids.length) continue;
    let s = 0, h = 0;
    for (const k of nd.kids) { s += pow(nodes[k].R, PIPE); h = max(h, nodes[k].h + 1); }
    nd.R = pow(s, 1 / PIPE) + AGE;
    nd.h = h;
  }
  const sumR = ids => pow(ids.reduce((s, k) => s + pow(nodes[k].R, PIPE), 0), 1 / PIPE) || 1;
  const crownRoots = [];
  for (const t of trunk) for (const k of nodes[t].kids) if (nodes[k].kind === 'crown') crownRoots.push(k);
  const sc = hwTop * 1.1 / sumR(crownRoots);
  const sr = hwFlare * 0.7 / sumR(firstRoots);
  for (const nd of nodes) {
    const taper = 0.4 + 0.6 * min(1, nd.h / 6);   // 先端は細く抜く
    if (nd.kind === 'crown') nd.hw = min(nd.R * sc, hwTop * 0.6) * taper;
    if (nd.kind === 'root')  nd.hw = min(nd.R * sr, hwFlare * 0.3) * taper;
  }

  // --- 色：幹は茶、地表へ下るほど根の色。根は深いほど焦げ茶。
  // 枝は細くなるほど緑へ移り、葉は上ほど明るい黄緑、下ほど深い緑
  const litAt = y => constrain((T.y - y) / (T.y - top), 0, 1);
  const leafAt = (y, j) => mix(LEAF_DEEP, LEAF_LIT, constrain(litAt(y) + j, 0, 1));
  const colOf = nd => {
    if (nd.kind === 'trunk') {
      return nd.y < CY ? mix(BARK, BARK_HI, (CY - nd.y) / (CY - Ty))
                       : mix(BARK, ROOT, constrain((nd.y - CY) / (GROUND - CY), 0, 1));
    }
    if (nd.kind === 'root') {                      // 見えている範囲（下の罫線まで）で焦げ茶に落としきる
      return mix(ROOT, ROOT_DEEP, pow(constrain((nd.y - GROUND) / (FRAME.y1 - GROUND), 0, 1), 0.8));
    }
    const m = constrain(map(nd.hw, hwTop * 0.42, hwTop * 0.10, 0, 1), 0, 1);   // 0：太い主枝 … 1：小枝
    return m < 0.5 ? mix(BARK_HI, TWIG, m / 0.5) : mix(TWIG, leafAt(nd.y, 0), (m - 0.5) / 0.5);
  };

  // --- 帯にする
  const segs = [];
  for (const nd of nodes) {
    if (nd.parent < 0) continue;
    const p = nodes[nd.parent];
    const c1 = colOf(p), c2 = colOf(nd);
    if (nd.kind === 'trunk') {
      // 核より上は上向き、下は下向き。上下の帯は核の高さで重ならない
      segs.push({ x1: p.x, y1: p.y, x2: nd.x, y2: nd.y, hw1: p.hw, hw2: nd.hw,
                  g0: p.g, g1: nd.g, tip: 0, c1, c2,
                  ground: true,                             // 地表より下は根張りの扇に任せる
                  noCap0: nd.parent === coreId,
                  noCap1: nd === T });                      // 頂は丸めず主枝へ渡す
    } else if (nd.kind === 'crown') {
      // 幹の中心から主枝の付け根へのつなぎは焼かない。ほぼ真横を向いた幅広い帯になり、
      // 幹を真っすぐ昇ってきた流れを左右へ押し出して、樹冠の真ん中を痩せさせるため
      if (p.kind === 'trunk') continue;
      segs.push({ x1: p.x, y1: p.y, x2: nd.x, y2: nd.y,
                  hw1: min(p.hw, nd.hw * 1.15), hw2: nd.hw,
                  g0: p.g, g1: nd.g, tip: 0.85 * pow(1 - constrain(nd.hw / hwTop, 0, 1), 1.6),
                  c1, c2 });
    } else if (p.kind === 'root') {
      // 根の流れは円から先端へ。根張りの中は扇に任せる
      segs.push({ x1: p.x, y1: p.y, x2: nd.x, y2: nd.y,
                  hw1: min(p.hw, nd.hw * 1.15), hw2: nd.hw,
                  g0: p.g, g1: nd.g, tip: 0, c1, c2,
                  clip: hwFlare * 1.2 });                          // 幹の根元には食い込まない
    }
  }

  // --- 葉：枝先の小さな渦。入った粒子はここで巻いて溜まる
  const eddies = [];
  for (const nd of nodes) {
    if (nd.kind !== 'crown') continue;
    const chance = nd.kids.length === 0 ? 0.95 : (nd.h <= 5 ? 0.4 : 0);
    if (random() > chance) continue;
    const r = max(10, base * random(0.018, 0.034));
    const x = constrain(nd.x + random(-8, 8), FRAME.x0 + r + 4, FRAME.x1 - r - 4);
    const y = max(nd.y + random(-8, 8), FRAME.y0 + r + 4);
    eddies.push({ x, y, r, dir: random() < 0.5 ? 1 : -1, g: nd.g + random(20),
                  c: leafAt(y, random(-0.25, 0.25)) });          // 葉叢ごとに少しずつ色が違う
  }

  // --- 葉叢：細い枝のまわりのやわらかい雲。中では粒がゆっくり縮れながら漂い、葉の重なりになる。
  // 縁はなだらかに弱まり、輪郭は持たない
  const foliage = [];
  // 葉が覆ってよい枝の太さ。分かれ目の近くでは小枝だけ、上へ行くほど主枝の先まで葉で覆う
  const thinAt = y => hwTop * lerp(0.22, 0.9, pow(litAt(y), 1.3));
  for (const nd of nodes) {
    if (nd.kind !== 'crown' || nd.h > 7) continue;
    const chance = nd.kids.length === 0 ? 1 : nd.h <= 3 ? 0.6 : 0.3;
    if (random() > chance) continue;
    const r = base * random(0.05, 0.09);
    const x = constrain(nd.x + random(-10, 10), FRAME.x0 + r * 0.7, FRAME.x1 - r * 0.7);
    const y = max(nd.y + random(-10, 6), FRAME.y0 + r * 0.7);
    foliage.push({ x, y, r, g: nd.g + random(30), c: leafAt(y, random(-0.3, 0.3)), thin: thinAt(y) });
  }
  // ドームの内側にも葉叢を置き、樹冠を縁だけの輪にしない。
  // 枝の近くにだけ置く（宙に浮いた葉にしない）。分かれ目のまわりは幹と主枝が見えるよう空ける
  const crownNodes = nodes.filter(nd => nd.kind === 'crown');
  for (let k = 0, placed = 0; k < 400 && placed < 46; k++) {
    const x = CX + random(-1, 1) * RX * 0.92, y = yD - random() * RY * 0.95;
    if (sq((x - CX) / RX) + sq((y - yD) / RY) > 0.85) continue;
    if (y > T.y - RY * 0.22) continue;
    let best = null, bd = base * 0.09;
    for (const nd of crownNodes) {
      const d = Math.hypot(nd.x - x, nd.y - y);
      if (d < bd) { bd = d; best = nd; }
    }
    if (!best) continue;
    const r = base * random(0.05, 0.085);
    foliage.push({ x: constrain(x, FRAME.x0 + r * 0.7, FRAME.x1 - r * 0.7), y: max(y, FRAME.y0 + r * 0.7),
                   r, g: best.g + random(40), c: leafAt(y, random(-0.3, 0.3)), thin: thinAt(y) });
    placed++;
  }
  return { segs, eddies, foliage, fan: { x: B.x, r: hwFlare * 1.05, c1: colOf(B), c2: ROOT } };
}

// 目印（attractor）に一番近い節が、その方向へ一節ずつ伸びる
function colonize(nodes, add, starts, pts, o) {
  const A = pts.map(([x, y]) => ({ x, y, best: -1, bd: o.di, alive: true }));
  const consider = id => {
    const nd = nodes[id];
    for (const a of A) {
      if (!a.alive) continue;
      const d = Math.hypot(a.x - nd.x, a.y - nd.y);
      if (d < o.dk) a.alive = false;
      else if (d < a.bd) { a.bd = d; a.best = id; }
    }
  };
  starts.forEach(consider);

  let lead = o.lead, grown = false;
  for (let it = 0; it < 600; it++) {
    const acc = new Map();
    for (const a of A) {
      if (!a.alive || a.best < 0) continue;
      const nd = nodes[a.best];
      const dx = a.x - nd.x, dy = a.y - nd.y, m = Math.hypot(dx, dy) || 1;
      let e = acc.get(a.best);
      if (!e) acc.set(a.best, e = [0, 0, 0]);
      e[0] += dx / m; e[1] += dy / m; e[2]++;
    }

    // まだ目印が届かないうちは、目印の重心へ向かって一本だけ伸ばす
    if (!acc.size) {
      if (grown) break;
      let mx = 0, my = 0, c = 0;
      for (const a of A) if (a.alive) { mx += a.x; my += a.y; c++; }
      if (!c) break;
      const L = nodes[lead], ang = atan2(my / c - L.y, mx / c - L.x);
      lead = add(L.x + cos(ang) * o.D, L.y + sin(ang) * o.D, lead, o.kind);
      consider(lead);
      continue;
    }

    const fresh = [];
    for (const [id, e] of acc) {
      const vx = e[0] / e[2] + o.tx, vy = e[1] / e[2] + o.ty;
      if (Math.hypot(vx, vy) < 1e-3) continue;
      let ang = atan2(vy, vx) + random(-o.jit, o.jit);
      if (o.angMin !== undefined) {                     // 伸びる向きを制限する（根は斜め下まで）
        if (ang < -HALF_PI) ang += TWO_PI;
        ang = constrain(ang, o.angMin, o.angMax);
      }
      const p = nodes[id];
      const nx = p.x + cos(ang) * o.D, ny = p.y + sin(ang) * o.D;
      if (p.kids.some(k => Math.hypot(nodes[k].x - nx, nodes[k].y - ny) < o.D * 0.4)) continue;
      fresh.push(add(nx, ny, id, o.kind));
    }
    if (!fresh.length) break;
    grown = true;
    fresh.forEach(consider);
  }
}

// 帯の内側は一様に強く、縁の外側だけがなだらかに弱まる
function stampSeg(s) {
  const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) || 1;
  const ux = (s.x2 - s.x1) / L, uy = (s.y2 - s.y1) / L;
  const pad = max(s.hw1, s.hw2) + FALL;
  const i0 = max(0, floor((min(s.x1, s.x2) - pad) / CELL));
  const i1 = min(GW - 1, ceil((max(s.x1, s.x2) + pad) / CELL));
  const j0 = max(0, floor((min(s.y1, s.y2) - pad) / CELL));
  const j1 = min(GH - 1, ceil((max(s.y1, s.y2) + pad) / CELL));

  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const px = i * CELL, py = j * CELL;
      if (s.clip && abs(px - CX) < s.clip && py < groundY(px)) continue;
      let t = ((px - s.x1) * ux + (py - s.y1) * uy) / L;
      if (t < 0 && s.noCap0) continue;
      // 頂は丸めず主枝へ渡す。ただし平らに断ち切らず、上へ短く弱く抜けさせる
      // （主枝が伸びるまでの間、幹の頂が横一線に切れて見えないように）
      let cap = 1;
      if (t > 1 && s.noCap1) {
        const over = (t - 1) * L, reach = FALL * 2.5;
        if (over > reach) continue;
        cap = 0.7 * sq(1 - over / reach);
      }
      if (s.ground && py > groundY(px)) continue;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = s.x1 + (s.x2 - s.x1) * t;
      const qy = s.y1 + (s.y2 - s.y1) * t;
      const dd = cap < 1 ? abs((px - qx) * -uy + (py - qy) * ux) : Math.hypot(px - qx, py - qy);
      const hw = s.hw1 + (s.hw2 - s.hw1) * t;
      let str;
      if (dd <= hw) {
        const u = hw > 0 ? dd / hw : 0;
        str = 1 - 0.22 * u * u;
      } else if (dd < hw + FALL) {
        const u = 1 - (dd - hw) / FALL;
        str = 0.78 * u * u;
      } else continue;
      str *= cap;
      const idx = j * GW + i;
      if (str > FS[idx]) {
        FS[idx] = str;
        FX[idx] = ux; FY[idx] = uy;
        FO[idx] = (px - qx) * (-uy) + (py - qy) * ux;   // 中心線からのずれ
        // 生える順：中心線が先に伸び、縁は少し遅れて追う（先端が丸く、不揃いになる）
        FG[idx] = s.g0 + (s.g1 - s.g0) * t + abs(FO[idx]) * 0.6
                + noise(px * 0.02, py * 0.02) * 30;
        FT[idx] = s.tip;
        FH[idx] = hw;
        setCol(idx, s.c1, s.c2, t);
      }
    }
  }
}

// 生える順をならす（場のあるセルどうしだけで平均する）。
// 帯どうしの境目で順が跳ぶと、伸びる先端がその境目に沿って一直線に切れて見えるため
function blurFG(r, passes) {
  const tmp = new Float32Array(GW * GH);
  const along = (src, dst, horiz) => {
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const idx = j * GW + i;
      if (FS[idx] <= 0) { dst[idx] = src[idx]; continue; }
      let sum = 0, c = 0;
      for (let d = -r; d <= r; d++) {
        const ii = horiz ? i + d : i, jj = horiz ? j : j + d;
        if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const q = jj * GW + ii;
        if (FS[q] > 0) { sum += src[q]; c++; }
      }
      dst[idx] = sum / c;
    }
  };
  for (let k = 0; k < passes; k++) { along(FG, tmp, true); along(tmp, FG, false); }
}

// 樹冠の中（枝と葉叢）だけ、流れの向きをならす。枝の流れと葉叢の渦の境目で向きが急に返ると、
// 粒がそこで小さな輪を描き続けて明るい玉になるため
function blurCrownDir(r) {
  const n = GW * GH, ax = new Float32Array(n), ay = new Float32Array(n);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const idx = j * GW + i;
    ax[idx] = FX[idx]; ay[idx] = FY[idx];
    if (!(FT[idx] > 0) || FS[idx] <= 0) continue;
    let sx = 0, sy = 0;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
      const q = jj * GW + ii;
      if (!(FT[q] > 0) || FS[q] <= 0) continue;
      sx += FX[q] * FS[q]; sy += FY[q] * FS[q];
    }
    const m = Math.hypot(sx, sy);
    if (m > 1e-4) { ax[idx] = sx / m; ay[idx] = sy / m; }
  }
  FX = ax; FY = ay;
}

// 地表：幹と根の境目。円の中心の高さを、ゆるくうねらせる
function groundY(x) {
  return GROUND + (noise(x * 0.011 + 3.3) - 0.5) * VR * 0.6;
}

// 根張り：地表より下で、幹から斜め下の根へ扇状に流れ出す
function stampFan({ x: fx, r: R, c1, c2 }) {
  const ox = fx, oy = GROUND - R;            // 上に要を置く。扇の縁でも真下から45°まで
  const i0 = max(0, floor((fx - R) / CELL)),           i1 = min(GW - 1, ceil((fx + R) / CELL));
  const j0 = max(0, floor((GROUND - VR * 0.4) / CELL)), j1 = min(GH - 1, ceil((GROUND + R) / CELL));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const px = i * CELL, py = j * CELL;
      const d = Math.hypot(px - fx, py - GROUND);
      if (d > R || py < groundY(px)) continue;
      const u = d / R;
      const str = 0.92 * (1 - u * u * u);
      const idx = j * GW + i;
      if (str > FS[idx]) {
        const vx = px - ox, vy = py - oy, m = Math.hypot(vx, vy) || 1;
        FS[idx] = str; FX[idx] = vx / m; FY[idx] = vy / m;
        // 生える順は幹と同じ数え方（核からの高さ＋中心線からのずれ）にして、地表で段差を作らない
        FG[idx] = (py - CY) + abs(px - fx) * 0.6 + noise(px * 0.02, py * 0.02) * 30;
        FT[idx] = 0; FH[idx] = 0; FO[idx] = 0;
        setCol(idx, c1, c2, u);
      }
    }
  }
}

// 葉叢：静かなノイズの流れ（湧き出しも吸い込みもない渦の重なり）。粒は流線に沿って巡り、
// 雲の中に広く散らばる。縁の近くでだけ内へ引き戻す。上側は光を受けた黄緑、下側は深い緑
function stampFoliage(f) {
  const i0 = max(0, floor((f.x - f.r) / CELL)), i1 = min(GW - 1, ceil((f.x + f.r) / CELL));
  const j0 = max(0, floor((f.y - f.r) / CELL)), j1 = min(GH - 1, ceil((f.y + f.r) / CELL));
  const s = 0.017, e = 1.5;
  const psi = (x, y) => noise(x * s + 71.3, y * s + 19.7);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const px = i * CELL, py = j * CELL;
      const dx = px - f.x, dy = py - f.y, dd = Math.hypot(dx, dy);
      if (dd > f.r) continue;
      const u = dd / f.r;
      const str = 0.82 * pow(1 - u * u, 1.2);
      const idx = j * GW + i;
      // 細い枝の帯より葉を優先する（葉が小枝を覆う）。太い主枝は葉の間から見えるように残す
      const twig = FT[idx] > 0 && FT[idx] < 1 && FH[idx] < f.thin && str > 0.25;
      if (str > FS[idx] || twig) {
        let vx =  (psi(px, py + e) - psi(px, py - e));
        let vy = -(psi(px + e, py) - psi(px - e, py));
        const vm = Math.hypot(vx, vy) || 1, m = dd || 1;
        const pull = 0.9 * ease(constrain((u - 0.6) / 0.4, 0, 1));
        vx = vx / vm - (dx / m) * pull;
        vy = vy / vm - (dy / m) * pull;
        const wm = Math.hypot(vx, vy) || 1;
        FS[idx] = str; FX[idx] = vx / wm; FY[idx] = vy / wm;
        FG[idx] = f.g + dd * 0.4; FT[idx] = 1; FH[idx] = 0; FO[idx] = 0;
        const lit = mix(f.c, dy < 0 ? LEAF_LIT : LEAF_DEEP, min(1, abs(dy) / f.r) * 0.6);
        setCol(idx, lit, lit, 0);
      }
    }
  }
}

function stampEddy(e) {
  const i0 = max(0, floor((e.x - e.r) / CELL)), i1 = min(GW - 1, ceil((e.x + e.r) / CELL));
  const j0 = max(0, floor((e.y - e.r) / CELL)), j1 = min(GH - 1, ceil((e.y + e.r) / CELL));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const px = i * CELL, py = j * CELL;
      const dx = px - e.x, dy = py - e.y, dd = Math.hypot(dx, dy);
      if (dd > e.r) continue;
      const str = (1 - dd / e.r) * 0.95;
      const idx = j * GW + i;
      if (str > FS[idx]) {
        const m = dd || 1;
        FS[idx] = str;
        FX[idx] = (-dy / m) * e.dir - (dx / m) * 0.10;   // 吸い込みは弱く（明るい玉にしない）
        FY[idx] = ( dx / m) * e.dir - (dy / m) * 0.10;
        FG[idx] = e.g; FT[idx] = 1; FH[idx] = 0; FO[idx] = 0;
        setCol(idx, e.c, e.c, 0);
      }
    }
  }
}

// 痕跡を k 倍に褪せさせ、表示用の画像へ書き出す
function fadeResidue(k) {
  const d = resImg.data;
  for (let i = 0, j = 0, n = resW * resH; i < n; i++, j += 3) {
    const q = i * 4;
    d[q]     = RES[j]     *= k;
    d[q + 1] = RES[j + 1] *= k;
    d[q + 2] = RES[j + 2] *= k;
  }
  resCtx.putImageData(resImg, 0, 0);
}

function setCol(idx, a, b, t) {
  CR[idx] = a[0] + (b[0] - a[0]) * t;
  CG[idx] = a[1] + (b[1] - a[1]) * t;
  CB[idx] = a[2] + (b[2] - a[2]) * t;
}

const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function sampleField(x, y) {
  const i = (x / CELL) | 0, j = (y / CELL) | 0;
  if (x < 0 || y < 0 || i >= GW || j >= GH) return -1;
  return j * GW + i;
}

// 場の外はゆるいノイズの流れ
function ambient(x, y, t) {
  const e = 1, s = 0.0018;
  let vx =  (noise(x * s, (y + e) * s, t) - noise(x * s, (y - e) * s, t)) * 90;
  let vy = -(noise((x + e) * s, y * s, t) - noise((x - e) * s, y * s, t)) * 90;
  const m = Math.hypot(vx, vy) || 1;
  return [vx / m, vy / m];
}

function spawn(growFront) {
  let x = random(width), y = random(height);
  const r = random();
  const fromCore = growFront > 0 ? 0.28 : 0.12;
  if (r < fromCore) {
    // 中央の円が湧き出し口。ここから幹と根へ流れ出す
    // 上下の分かれ目（核の中心の高さ）ほど密に生む。分かれ目が暗い筋にならないように
    const u = random(-1, 1);
    x = CX + u * SRC_RX;
    y = CY + (random() < 0.5 ? -1 : 1) * pow(random(), 2.2) * SRC_RY * sqrt(1 - u * u);
  } else if (LEAVES.length && r > 1 - LEAF_SPAWN) {
    // 一部は、もう開いた葉叢の中に生まれる
    for (let k = 0; k < 4; k++) {
      const idx = LEAVES[floor(random(LEAVES.length))];
      if ((FG[idx] - growFront) / FRONT_SOFT > -random(2)) continue;
      x = (idx % GW) * CELL + random(-CELL, CELL);
      y = floor(idx / GW) * CELL + random(-CELL, CELL);
      break;
    }
  } else if (SPOTS.length && r < fromCore + 0.4) {
    // 一部は、もう開いた木の上に生まれる（太い所ほど多く）
    for (let k = 0; k < 4; k++) {
      const idx = SPOTS[floor(random(SPOTS.length))];
      // 先端に近いほど生まれにくくする。生まれる範囲を格子で切ると、先端が階段状に見えるため
      if ((FG[idx] - growFront) / FRONT_SOFT > -random(2)) continue;
      if (random() > 0.25 + 0.75 * min(1, FH[idx] / HWREF)) continue;
      x = (idx % GW) * CELL + random(-CELL, CELL);
      y = floor(idx / GW) * CELL + random(-CELL, CELL);
      break;
    }
  }
  // 生まれた場所の色から始める（場の外は淡い青白、核の中は白）
  const idx = sampleField(x, y);
  let col = INK;
  if (idx >= 0 && FS[idx] > 0 && FG[idx] < growFront) col = [CR[idx], CG[idx], CB[idx]];
  if (Math.hypot(x - CX, y - CY) < WHITE_R) col = CORE;
  return {
    x, y,
    cr: col[0], cg: col[1], cb: col[2],
    vx: random(-1, 1), vy: random(-1, 1),
    stray: random() < STRAY_RATIO,
    sp: random(0.9, 2.1),
    life: 1,
    decay: random(0.0020, 0.0060),
    w: random(0.3, 1.0),
    lane: random(-1, 1),          // 帯の中でどの位置を通るか
    banded: false, bx: 0, by: 0,   // いま乗っている帯とその向き
    escape: false,                 // 核の渦から抜け出したか
    reach: random(1.5),            // 伸びる先端をどこまで越えて光るか
    gust: random(1000),
    gustRate: random(0.012, 0.045),
    ax: 0, ay: 0, tick: -1,        // 場の外の流れ（間引いて測り直す）
    flick: 0
  };
}

function draw() {
  if (!rec) { step(); return; }
  // GIF の書き出し中は画面の速さに縛られず、一コマずつ進めては刻む
  const t0 = performance.now();
  do { step(); recordFrame(); } while (rec && performance.now() - t0 < 30);
}

// 一周の中を一フレーム進める
function step() {
  if (cyc >= CYCLE_FRAMES) {
    // 次の木へ：残像も粒子も持ち越さず、まっさらな闇から始める
    cyc = 0;
    trail.clear(); RES.fill(0); particles = [];
    bakeField();
    treeNo++;
  }
  phase = cyc / CYCLE_FRAMES;

  let intensity;
  if (phase < 0.05)      intensity = pow(phase / 0.05, 1.2);
  else if (phase < 0.78) intensity = 1;
  else if (phase < 0.92) intensity = pow(1 - (phase - 0.78) / 0.14, 2.0);
  else                   intensity = 0;

  let blend;
  if (phase < 0.02)      blend = phase / 0.02;
  else if (phase < 0.74) blend = 1;
  else if (phase < 0.90) blend = pow(1 - (phase - 0.74) / 0.16, 1.4);
  else                   blend = 0;

  // 成長：約17秒かけて、ニョキ、ニョキと段階的に伸びる
  const gt = constrain((phase - 0.07) / 0.43, 0, 1);
  const gk = min(floor(gt * GROW_STEPS), GROW_STEPS - 1);
  const stepped = (gk + ease(ease(gt * GROW_STEPS - gk))) / GROW_STEPS;
  const growFront = lerp(gt, stepped, 0.8) * 1.04;
  const open = constrain(growFront * 3, 0, 1);    // 渦が湧き出し口としても働きはじめる度合い
  const R0 = CORE_R;

  const emit = floor(intensity * 45);
  for (let i = 0; i < emit; i++) {
    if (particles.length < MAX_PARTICLES) particles.push(spawn(growFront));
  }

  trail.noStroke();
  trail.fill(BG[0], BG[1], BG[2], lerp(18, 5, blend));
  trail.rect(0, 0, width, height);
  // 粒の線はキャンバスへ直接描く（p5 の stroke() は粒ごとに色を作り直すため重い）
  const tctx = trail.drawingContext;
  tctx.lineCap = 'round';

  const t = clock * 0.00014;

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];

    const idx = sampleField(p.x, p.y);
    let w = 0, tx = 0, ty = 0, tip = 0, hw = 0;
    if (idx >= 0 && !p.stray && FS[idx] > 0) {
      // 伸びる先端は一本の線で切らない。粒ごとに届く先が少しずつ違い、
      // その先へは場に沿ったまま薄れて抜けていく（先端がほつれた繊維になる）
      const ahead = (FG[idx] - growFront) / FRONT_SOFT - p.reach;
      if (ahead < 1) {
        const reveal = ahead <= 0 ? 1 : sq(1 - ahead);
        w = FS[idx] * blend * reveal; tx = FX[idx]; ty = FY[idx]; tip = FT[idx]; hw = FH[idx];
      }
    }

    // 核の円：ずっと回り続ける渦。はじめは吸い込みながら回り、木が開いてからは、
    // 回っている粒がときどき一粒ずつ縁から抜けて、上半分は樹冠へ、下半分は根へ向かう
    if (!p.stray) {
      const dx0 = p.x - CX, dy0 = p.y - CY;
      const dd0 = Math.hypot(dx0, dy0) || 1;
      if (dd0 < R0 * 1.15) {
        const u = dd0 / R0;
        if (!p.escape && random() < 0.0065 * open) p.escape = true;
        const esc = p.escape;
        const ex = -dy0 / dd0, ey = dx0 / dd0;                          // 接線
        const rx =  dx0 / dd0, ry = dy0 / dd0;                          // 放射
        const tang = pow(min(u, 1), 0.75);
        const rad  = lerp(-0.40 * u, esc ? 0.45 + 0.3 * u : 0.04, open);   // 抜ける粒だけが外へ
        const jet  = esc ? open * ease(constrain((u - 0.5) / 0.5, 0, 1)) * 1.6
                         * constrain(dy0 / (R0 * 0.3), -1, 1) : 0;     // 縁から上は樹冠へ、下は根へ
        const vx = ex * tang + rx * rad;
        const vy = ey * tang + ry * rad + jet;
        const vm = Math.hypot(vx, vy) || 1;
        const before = (u < 1 ? (1 - u) * 0.40 + 0.38 : 0) * (1 - open);
        const hold = esc ? 1 - ease(constrain((u - 0.8) / 0.35, 0, 1))
                         : 1 - ease(constrain((u - 0.95) / 0.2, 0, 1));
        const after = (esc ? 2.5 : 4.0) * hold * open;
        const vw = (before + after) * blend;
        const k = vw / (vw + w + 1e-6);
        tx = lerp(tx, vx / vm, k); ty = lerp(ty, vy / vm, k);
        const tm = Math.hypot(tx, ty) || 1;
        tx /= tm; ty /= tm;
        tip *= 1 - k;
        if (k > 0.5) hw = 0;
        w = max(w, min(1, vw));
      }
    }

    // 場の外のゆるい流れは変化が遅いので、粒ごとに 3 フレームに一度だけ測り直す（ノイズ計算が重いため）
    if (p.tick < 0 || (clock + p.tick) % 3 === 0) {
      const a = ambient(p.x, p.y, t);
      p.ax = a[0]; p.ay = a[1];
      if (p.tick < 0) p.tick = i % 3;
    }
    const ax = p.ax, ay = p.ay;
    let dx = lerp(ax, tx, w), dy = lerp(ay, ty, w);

    // 帯の中では自分のレーンへ寄る（幹に太さが出る）。
    // 新しい帯に入ったら、いまの位置をレーンにする。レーンはゆっくり撚れて木目になる
    if (w > 0 && hw > 2) {
      if (!p.banded || tx * p.bx + ty * p.by < 0.6) {
        const rel = constrain(FO[idx] / hw, -1, 1);
        p.lane = constrain(rel + random(-0.15, 0.15), -1, 1);
        p.banded = true; p.bx = tx; p.by = ty;
      } else {
        p.bx = lerp(p.bx, tx, 0.1); p.by = lerp(p.by, ty, 0.1);
      }
      const lane = constrain(p.lane + 0.16 * sin(FG[idx] * 55 + p.lane * 5), -1, 1);
      const err = (lane * hw * 0.92 - FO[idx]) / hw;
      const e2 = constrain(err * 0.9, -1, 1) * 0.8;
      dx += -ty * e2; dy += tx * e2;
    } else if (w === 0) p.banded = false;
    const m = Math.hypot(dx, dy) || 1;
    dx /= m; dy /= m;

    p.gust += p.gustRate;
    const g = pow(noise(p.gust), 1.8) * 2.2 + 0.35;

    if (p.flick > 0) p.flick--;
    else if (random() < (p.stray ? 0.012 : 0.0028) * (1 - w * 0.85)) {
      const a = random(PI * 0.55, PI * 1.45) * (random() < 0.5 ? 1 : -1);
      const nx = p.vx * cos(a) - p.vy * sin(a);
      const ny = p.vx * sin(a) + p.vy * cos(a);
      p.vx = nx * 1.7; p.vy = ny * 1.7;
      p.flick = floor(random(6, 18));
    }

    // 葉叢では、深く入るほど少しずつ遅くなり、流れにゆるく従う（入口で急に止まって溜まらない）
    const spd  = p.sp * g * lerp(1, tip > 0.9 ? 0.45 : 1.5, w);
    const grip = p.flick > 0 ? 0.006 : lerp(0.05, tip > 0.9 ? 0.30 : 0.30, w);

    p.vx = lerp(p.vx, dx * spd, grip);
    p.vy = lerp(p.vy, dy * spd, grip);

    const px = p.x, py = p.y;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay * (w > 0 ? 1 - w * (tip > 0.9 ? 0.45 : 0.82)   // 葉に溜まりすぎない
                                : p.stray ? 1 : 2.5);                   // 場の外を漂うだけの粒は早く消える

    // 色：いまいる場所の色へ少しずつ染まる。核から抜けた粒は白から茶へ、
    // 枝から葉へ入った粒は茶から緑へ、流れに沿って移っていく
    let tr = INK[0], tg = INK[1], tb = INK[2];
    if (w > 0 && idx >= 0 && FS[idx] > 0) { tr = CR[idx]; tg = CG[idx]; tb = CB[idx]; }
    if (!p.stray) {
      const cw = 1 - ease(constrain((Math.hypot(p.x - CX, p.y - CY) / WHITE_R - 0.75) / 0.4, 0, 1));
      tr = lerp(tr, CORE[0], cw); tg = lerp(tg, CORE[1], cw); tb = lerp(tb, CORE[2], cw);
    }
    p.cr += (tr - p.cr) * 0.07; p.cg += (tg - p.cg) * 0.07; p.cb += (tb - p.cb) * 0.07;
    const c = [p.cr, p.cg, p.cb];

    const fade = pow(max(0, p.life), 1.4);
    const v = Math.hypot(p.vx, p.vy);
    const press = constrain(map(v, 0.25, 3.2, 1.6, 0.35), 0.3, 1.7);

    // 場の外はほとんど見えない。木だけが光る。
    // 葉叢の中では太く淡い短いタッチになる（細い線ではなく、葉の重なりに見えるように）
    // 葉叢でほとんど止まった粒は淡く（同じ所に塗り重なって明るい玉にならないように）
    const leafK = tip >= 1 ? min(1, w * 1.4) : 0;
    const still = leafK > 0 ? lerp(1, constrain(v / 0.6, 0.15, 1), leafK) : 1;
    const ta = min(255, (8 + 200 * pow(w, 0.8)) * fade * (1 - LEAF_SOFT * leafK) * still) / 255;
    tctx.strokeStyle = `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${Math.round(ta * 1000) / 1000})`;
    tctx.lineWidth = max(0.0001, p.w * (0.35 + fade) * press * (1 + w * 0.7) * (1 + LEAF_DAB * leafK));
    tctx.beginPath(); tctx.moveTo(px, py); tctx.lineTo(p.x, p.y); tctx.stroke();

    if (clock % 2 === 0) {
      // 痕跡。葉叢では広く濃く残し、葉の塊のやわらかい光にする
      const rx = (p.x / RES_S) | 0, ry = (p.y / RES_S) | 0, R = leafK > 0.2 ? 1 : 0;
      if (rx >= R && ry >= R && rx < resW - R && ry < resH - R) {
        const a = (0.3 + 4.2 * w) * fade * RES_GAIN * (1 + LEAF_GLOW * leafK) * still * still / 255;
        for (let oy = -R; oy <= R; oy++) for (let ox = -R; ox <= R; ox++) {
          const k = ((ry + oy) * resW + rx + ox) * 3, aa = min(1, (ox || oy) ? a * 0.5 : a);
          RES[k]     += (c[0] - RES[k])     * aa;
          RES[k + 1] += (c[1] - RES[k + 1]) * aa;
          RES[k + 2] += (c[2] - RES[k + 2]) * aa;
        }
      }
    }

    if (p.life <= 0 || p.x < -80 || p.x > width + 80 ||
        p.y < -80 || p.y > height + 80) {
      particles.splice(i, 1);
    }
  }

  // 痕跡はゆっくり褪せる。場がほどけはじめると褪せ方を速める
  if (clock % 2 === 0) {
    const f = phase > 0.74 ? pow((phase - 0.74) / 0.26, 2.0) * 9.0 : 0;
    fadeResidue(RES_KEEP * RES_KEEP * pow(1 - f / 255, 2 / 12));
  }

  // 終わりぎわは全体を闇へ落とす。薄い黒を重ねるだけでは 8bit の丸めで影が残るため
  const fadeOut = 1 - ease(constrain((phase - 0.86) / 0.11, 0, 1));
  background(BG);
  if (fadeOut > 0) {
    const ctx = drawingContext;
    ctx.save();
    if (showFrame) {                       // 木は窓の中だけ。根は下の罫線で断ち切られる
      ctx.beginPath();
      ctx.rect(FRAME.x0, FRAME.y0, FRAME.x1 - FRAME.x0, FRAME.y1 - FRAME.y0);
      ctx.clip();
    }
    blendMode(ADD);
    ctx.globalAlpha = fadeOut;
    ctx.drawImage(resCv, 0, 0, width, height);
    image(trail, 0, 0);
    ctx.globalAlpha = 1;
    blendMode(BLEND);
    ctx.restore();
  }

  textCtx.clearRect(0, 0, width, height);
  drawText(textCtx, showHud);
  if (rec) recLabel(textCtx);
  cyc++; clock++;
}

function ease(x) { return x * x * (3 - 2 * x); }

function stageName() {
  return phase < 0.07 ? 'the vortex'
       : phase < 0.50 ? 'rising'
       : phase < 0.74 ? 'yggdrasil'
       : phase < 0.92 ? 'releasing'
       : 'fading';
}

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

function label(ctx, str, x, y, align, a, track) {
  ctx.font = `${FRAME.ts}px ${TYPE}`;
  ctx.letterSpacing = track || '0px';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = rgba(INK, a);
  ctx.fillText(str, x, y);
}

// 動かない部分：枠、上下の罫線、等間隔の点の面、題と日付。木が消えてもこれは残る
// px は描き先の一画素の大きさ（画面なら 1/DPR、縮めた GIF なら 1 より大きい）
function drawSheet(ctx, px = 1 / DPR) {
  const { m, band, ts, x0, y0, x1, y1 } = FRAME;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = rgba(INK, 0.34);
  ctx.lineWidth = px;                               // いちばん細い線
  ctx.strokeRect(m, m, width - 2 * m, height - 2 * m);
  ctx.beginPath();
  ctx.moveTo(m, y0); ctx.lineTo(x1, y0);
  ctx.moveTo(m, y1); ctx.lineTo(x1, y1);
  ctx.stroke();

  const gap = round(ts * 1.8), d = max(1, px);       // 縮めても点が消えないよう、一画素は保つ
  ctx.fillStyle = rgba(INK, 0.24);
  const ox = x0 + ((x1 - x0) % gap) / 2 + gap / 2;
  for (let y = y1 - gap; y > y0 + gap * 0.4; y -= gap)
    for (let x = ox; x < x1 - gap * 0.4; x += gap)
      ctx.fillRect(x - d / 2, y - d / 2, d, d);

  const pad = round(ts * 1.1);
  label(ctx, TITLE, x0 + pad, m + band / 2, 'left', 0.78, `${ts * 0.28}px`);
  label(ctx, DATE, x0 + pad, y1 + band / 2, 'left', 0.55);
}

// 毎フレーム変わる部分：通し番号、逸脱率と段階、一周を一秒ごとに刻む目盛り、操作の案内
function drawText(ctx, withHud, px = 1 / DPR) {
  const { m, band, ts, x0, y1, x1 } = FRAME;
  ctx.save();
  if (showFrame) {
    const pad = round(ts * 1.1);
    label(ctx, `№ ${NUMBER} — ${nf(treeNo, 3)}`, x1 - pad, m + band / 2, 'right', 0.55);
    label(ctx, `strays ${nf(STRAY_RATIO * 100, 2, 0)}%      ${stageName()}`,
          x1 - pad, y1 + band / 2, 'right', 0.55);

    // 過ぎた目盛りは少し明るく、いまの位置にだけ色を差す
    const N = round(CYCLE_FRAMES / 60);
    const sw = min((x1 - x0) * 0.34, N * 9);
    const sx = (width - sw) / 2;
    const by = y1 + band / 2 + ts * 0.45;
    ctx.lineWidth = px;
    for (let i = 0; i <= N; i++) {
      const x = round(sx + sw * i / N);
      const tall = i % 10 === 0 ? ts * 0.9 : i % 5 === 0 ? ts * 0.6 : ts * 0.35;
      ctx.strokeStyle = rgba(INK, i / N <= phase ? 0.62 : 0.22);
      ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x, by - tall); ctx.stroke();
    }
    ctx.fillStyle = rgba(HEAT, 0.9);
    ctx.fillRect(sx + sw * phase - 1, by - ts * 1.1, 2, ts * 1.1);
  }

  if (withHud) {
    const help = `[ / ] strays    t new tree    x clear    f frame    h hide    c capture    s gif`;
    ctx.font = `${max(9, FRAME.ts - 1)}px ${TYPE}`;
    ctx.letterSpacing = '0px';
    ctx.fillStyle = 'rgba(140,155,190,0.45)';
    ctx.textBaseline = 'middle';
    if (showFrame) {                                // 枠の外の余白に、操作だけを小さく
      ctx.textAlign = 'center';
      ctx.fillText(`${help}    particles ${particles.length}`, width / 2, m / 2);
    } else {
      ctx.textAlign = 'left';
      const lines = [`${stageName()}   ${nf(phase * 100, 2, 0)}%`,
                     `strays ${nf(STRAY_RATIO * 100, 2, 0)}%   particles ${particles.length}`, help];
      lines.forEach((t, i) => ctx.fillText(t, 14, 20 + i * 15));
    }
  }
  ctx.restore();
}

// 一枚：粒子の画面を高精細の大きさへ引き伸ばし、その上に枠と文字を重ねる（操作の案内は入れない）
function savePoster() {
  const c = document.createElement('canvas');
  c.width = round(width * DPR); c.height = round(height * DPR);
  const ctx = c.getContext('2d');
  ctx.drawImage(drawingContext.canvas, 0, 0, c.width, c.height);
  if (showFrame) {
    ctx.drawImage(frameCv, 0, 0);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawText(ctx, false);
  }
  c.toBlob(b => download(b, `yggdrasil-${NUMBER}-${nf(treeNo, 3)}.png`));
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// -----------------------------------------------------------------
//  一周の GIF：今の木を渦のはじめからやり直し、闇に消えるまでを刻む。
//  書き出し中の画面は早送りのように進み、終わると保存して、そのまま次の木へ続く
// -----------------------------------------------------------------
function startGif() {
  const k = min(1, GIF_SIZE / max(width, height));
  const gw = round(width * k), gh = round(height * k);
  const cv = document.createElement('canvas');
  cv.width = gw; cv.height = gh;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  // 枠は動かないので GIF の大きさで一度だけ描く。縮めても罫線と点が一画素は残るように
  const sheet = document.createElement('canvas');
  sheet.width = gw; sheet.height = gh;
  const sctx = sheet.getContext('2d');
  sctx.setTransform(k, 0, 0, k, 0, 0);
  drawSheet(sctx, 1 / k);
  rec = { gif: new GifWriter(gw, gh), cv, ctx, sheet, k, tree: treeNo, frame: showFrame };
  cyc = 0;
  trail.clear(); RES.fill(0); particles = [];
}

function recordFrame() {
  const f = cyc - 1;                                   // いま描き終えたフレーム
  if (f % GIF_STEP === 0) {
    const { ctx, cv, sheet, k } = rec;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawingContext.canvas, 0, 0, cv.width, cv.height);
    if (rec.frame) {
      ctx.drawImage(sheet, 0, 0);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      drawText(ctx, false, 1 / k);
    }
    rec.gif.frame(ctx.getImageData(0, 0, cv.width, cv.height).data, round(GIF_STEP * 100 / 60));
  }
  if (cyc >= CYCLE_FRAMES) {                           // 一周を終えた（最後のコマは闇）
    download(rec.gif.finish(), `yggdrasil-${NUMBER}-${nf(rec.tree, 3)}.gif`);
    rec = null;
  }
}

function recLabel(ctx) {
  ctx.save();
  ctx.font = `${max(9, FRAME.ts - 1)}px ${TYPE}`;
  ctx.letterSpacing = '0px';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = rgba(HEAT, 0.9);
  ctx.fillText(`● rec gif  ${floor(cyc / CYCLE_FRAMES * 100)}%    esc cancel`,
               showFrame ? FRAME.x1 : width - 14, showFrame ? FRAME.m / 2 : 20);
  ctx.restore();
}

function keyPressed() {
  if (rec) {                                           // 書き出し中は esc での中止だけ受け付ける
    if (keyCode === ESCAPE) rec = null;
    return;
  }
  if (key === '[') STRAY_RATIO = max(0, STRAY_RATIO - 0.02);
  if (key === ']') STRAY_RATIO = min(1, STRAY_RATIO + 0.02);
  if (key === 't' || key === 'T') { bakeField(); treeNo++; }
  if (key === 'x' || key === 'X') { makeLayers(); particles = []; }
  if (key === 'f' || key === 'F') {
    showFrame = !showFrame;
    frameCv.style.display = showFrame ? 'block' : 'none';
  }
  if (key === 'h' || key === 'H') showHud = !showHud;
  if (key === 'c' || key === 'C') savePoster();
  if (key === 's' || key === 'S') startGif();
}

function windowResized() {
  rec = null;                                          // 大きさが変わると GIF のコマがそろわない
  resizeCanvas(windowWidth, windowHeight);
  layout();
  makeLayers();
  makeOverlay();
  bakeField();
}

// =================================================================
//  GIF の符号化（外部の道具を使わずにここで書く）
//  一コマごとに 256 色へ減らし（中央値分割）、GIF 標準の LZW で圧縮する
// =================================================================
class GifWriter {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.parts = [];
    const o = this.out = new ByteOut(1 << 20);
    o.str('GIF89a');
    o.u16(w); o.u16(h);
    o.byte(0); o.byte(0); o.byte(0);                   // 共通の色表は持たず、コマごとに持つ
    o.byte(0x21); o.byte(0xff); o.byte(11); o.str('NETSCAPE2.0');
    o.byte(3); o.byte(1); o.u16(0); o.byte(0);         // くり返し再生
  }
  frame(rgba, delay) {
    const { palette, index } = quantize256(rgba);
    const o = this.out;
    o.byte(0x21); o.byte(0xf9); o.byte(4); o.byte(4); o.u16(delay); o.byte(0); o.byte(0);
    o.byte(0x2c); o.u16(0); o.u16(0); o.u16(this.w); o.u16(this.h); o.byte(0x87);
    o.bytes(palette, 768);
    lzw(index, o);
    this.parts.push(o.take());
  }
  finish() {
    this.out.byte(0x3b);
    this.parts.push(this.out.take());
    return new Blob(this.parts, { type: 'image/gif' });
  }
}

class ByteOut {
  constructor(cap) { this.a = new Uint8Array(cap); this.n = 0; }
  room(k) {
    if (this.n + k <= this.a.length) return;
    const b = new Uint8Array(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a.subarray(0, this.n)); this.a = b;
  }
  byte(v) { this.room(1); this.a[this.n++] = v; }
  u16(v) { this.byte(v & 255); this.byte((v >> 8) & 255); }
  str(s) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  bytes(src, len) { this.room(len); this.a.set(src.subarray(0, len), this.n); this.n += len; }
  take() { const r = this.a.slice(0, this.n); this.n = 0; return r; }
}

// 減色：色を各 5bit の箱に数え、画素の多い・幅の広い箱から順に重み付きの中央で割る
const QH = new Uint32Array(32768), QR = new Uint32Array(32768),
      QG = new Uint32Array(32768), QB = new Uint32Array(32768);
const QBIN = new Int32Array(32768), QMAP = new Uint8Array(32768);
let QKEY = null, QIDX = null;

function quantize256(rgba) {
  const n = rgba.length >> 2;
  if (!QKEY || QKEY.length !== n) { QKEY = new Uint16Array(n); QIDX = new Uint8Array(n); }
  QH.fill(0); QR.fill(0); QG.fill(0); QB.fill(0);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    QKEY[i] = k; QH[k]++; QR[k] += r; QG[k] += g; QB[k] += b;
  }
  let nb = 0;
  for (let k = 0; k < 32768; k++) if (QH[k]) QBIN[nb++] = k;

  const boxes = [qBox(0, nb)];
  while (boxes.length < 256) {
    let bi = -1, best = 0;
    for (let i = 0; i < boxes.length; i++) if (boxes[i].score > best) { best = boxes[i].score; bi = i; }
    if (bi < 0) break;                                 // もう割れない（色が 256 より少ない）
    const { s, e, axis, cnt } = boxes[bi];
    const sh = axis === 0 ? 10 : axis === 1 ? 5 : 0;
    QBIN.subarray(s, e).sort((x, y) => ((x >> sh) & 31) - ((y >> sh) & 31));
    let m = s, acc = 0;
    for (; m < e - 1; m++) { acc += QH[QBIN[m]]; if (acc * 2 >= cnt) break; }
    m = constrain(m + 1, s + 1, e - 1);
    boxes[bi] = qBox(s, m);
    boxes.push(qBox(m, e));
  }

  const palette = new Uint8Array(768);
  boxes.forEach((bx, i) => {
    let c = 0, r = 0, g = 0, b = 0;
    for (let j = bx.s; j < bx.e; j++) {
      const k = QBIN[j];
      c += QH[k]; r += QR[k]; g += QG[k]; b += QB[k]; QMAP[k] = i;
    }
    palette[i * 3] = Math.round(r / c); palette[i * 3 + 1] = Math.round(g / c); palette[i * 3 + 2] = Math.round(b / c);
  });
  for (let i = 0; i < n; i++) QIDX[i] = QMAP[QKEY[i]];
  return { palette, index: QIDX };
}

function qBox(s, e) {
  let r0 = 31, r1 = 0, g0 = 31, g1 = 0, b0 = 31, b1 = 0, cnt = 0;
  for (let i = s; i < e; i++) {
    const k = QBIN[i], r = k >> 10, g = (k >> 5) & 31, b = k & 31;
    if (r < r0) r0 = r; if (r > r1) r1 = r;
    if (g < g0) g0 = g; if (g > g1) g1 = g;
    if (b < b0) b0 = b; if (b > b1) b1 = b;
    cnt += QH[k];
  }
  // 目は緑の違いに敏く、青に鈍い
  const dr = (r1 - r0) * 1.0, dg = (g1 - g0) * 1.2, db = (b1 - b0) * 0.8;
  const axis = dr >= dg && dr >= db ? 0 : dg >= db ? 1 : 2;
  const range = Math.max(dr, dg, db);
  return { s, e, cnt, axis, score: e - s > 1 ? cnt * range : 0 };
}

// 圧縮：LZW（符号長 9〜12bit、表が満ちたら初期化）。表は世代番号つきで、初期化のたびに消さない
const LZW_TAB = new Int32Array(1 << 20);
const LZW_BLK = new Uint8Array(256);
let lzwGen = 0;

function lzw(index, o) {
  const n = index.length, blk = LZW_BLK;
  let acc = 0, nbit = 0, bl = 0, size = 9, maxc = 511, next = 258;
  const put = code => {
    acc |= code << nbit; nbit += size;
    while (nbit >= 8) {
      blk[bl++] = acc & 255; acc >>>= 8; nbit -= 8;
      if (bl === 255) { o.byte(255); o.bytes(blk, 255); bl = 0; }
    }
  };
  const emit = code => {
    put(code);
    if (next > maxc && size < 12) { size++; maxc = size === 12 ? 4096 : (1 << size) - 1; }
  };
  const clear = () => {
    next = 258; put(256); size = 9; maxc = 511;
    if (++lzwGen >= (1 << 19)) { LZW_TAB.fill(0); lzwGen = 1; }
  };

  o.byte(8);                                           // 最小の符号長（256 色）
  clear();
  let prefix = index[0];
  for (let i = 1; i < n; i++) {
    const k = index[i], key = (prefix << 8) | k, v = LZW_TAB[key];
    if ((v >>> 12) === lzwGen) { prefix = v & 4095; continue; }
    emit(prefix);
    if (next < 4096) LZW_TAB[key] = (lzwGen << 12) | next++;
    else clear();
    prefix = k;
  }
  emit(prefix);
  emit(257);
  if (nbit > 0) { blk[bl++] = acc & 255; }
  if (bl) { o.byte(bl); o.bytes(blk, bl); }
  o.byte(0);
}
