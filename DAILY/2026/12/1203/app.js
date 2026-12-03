// ---------------------------------------------------------------
//  unseen funnel（仮題）
//
//  どの一コマにも形はない。点は画面に一様に散らばっているだけ。
//  動きを見てはじめて、入れ子になった漏斗が立ち上がる。
//
//  漏斗は描かない。点の動き方だけが場を持つ。
//  場に従う点は漏斗の面に沿って軸のまわりを回り、従わない点はただ漂う。
//  どちらも画面の上で一様に生まれるので、止めた一枚では見分けがつかない。
//  はじめは全部が漂い、従う点が少しずつ増えて漏斗が満ち、回りは速まっていく。
//  やがて場が手を離すと、点は接線の向きへ放たれてほどけ、散らばりに戻る。
//  点の通った跡だけが薄く残り、時間を一枚に畳んだ形として現れて、消える。
// ---------------------------------------------------------------

let CYCLE_FRAMES  = 1800;        // 30 秒で一周
const DOT_DENSITY = 0.0021;      // 満ちたときの点の数（画面 1px² あたり）
const DOT_R    = 1.45;           // 点の半径（奥行きの真ん中で）
const LIFE     = [110, 260];     // 点の寿命（フレーム）。短いほど一枚の絵に形が溜まらない
const FADE_IN  = 14, FADE_OUT = 22;
const WANDER   = 0.3;            // 漂う点の向きの揺らぎ
// 色：場に従う点は高さの帯ごとの色、漂う点は勝手な色。ピンクは入れない
const PALETTE = [[234, 67, 72], [250, 153, 32], [242, 214, 75], [139, 173, 73],
                 [27, 156, 147], [118, 164, 226], [123, 81, 165]];
const CSS = PALETTE.map(c => `rgb(${c[0]},${c[1]},${c[2]})`);
const BANDS = 9;                 // 高さを何段の色帯に分けるか
// 痕跡：点の通った跡。場に従う点ほど濃く残す
const TRACE_A     = 0.26;        // 痕跡の明るさ（点の色に対して）。上げるほど形が一枚に残る
const TRACE_DRIFT = 0.3;         // 漂う点の痕跡の濃さ（場に従う点を 1 として）
const TRACE_HALF  = 6;           // 痕跡の半減期（秒）
const TRACE_KEEP  = Math.pow(0.5, 1 / (TRACE_HALF * 60));
// 見る位置：少し上から見下ろす
const CAM_D = 6, TILT = -0.2;
const Y0 = -1.8, Y1 = 1.8;       // 漏斗の下端と上端（画面より少し外まで）
const QUALITY = 2;               // 描画の細かさの上限（2 で Retina の画面に合わせる。重いときは 1）

let dots = [];
let SHELLS = [];                 // 入れ子の漏斗：半径 = alpha + beta * y、回る速さ w
let BAND_COL = [];               // 高さの帯ごとの色（パレットの番号）
let F = 1, SCX = 0, SCY = 0;     // 投影：焦点距離と画面の中心
let phase = 0, cyc = 0, clock = 0, formNo = 1, showHud = true;
let TR, trW, trH, trS = 1, trCv, trCtx, trImg;   // 痕跡（色を浮動小数のまま溜める）
let textCv, textCtx, DPR = 1;

const NUMBER = '1203';
const TYPE   = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const HEAT   = [255, 138, 72];   // 書き出し中の表示
const GIF_SIZE = 720;            // GIF の長辺（px）
const GIF_STEP = 3;              // 何フレームごとに一コマ刻むか（3 で 20fps）
let rec = null;

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(density());
  layout();
  makeTrace();
  makeOverlay();
  makeForm();
}

function density() {
  return min(QUALITY, window.devicePixelRatio || 1);
}

// 奥行き 0 の所で、高さ ±1.2 が画面の上下の縁に来るように（縦長の画面では幅 ±1.0 に合わせる）
function layout() {
  SCX = width / 2; SCY = height / 2;
  F = min(height / 2 * CAM_D / 1.2, width / 2 * CAM_D / 1.0);
}

function makeTrace() {
  trS = max(1, ceil(Math.sqrt(width * height / 1.4e6)));   // 大きな画面では痕跡を粗くして軽くする
  trW = ceil(width / trS); trH = ceil(height / trS);
  TR = new Float32Array(trW * trH * 3);
  if (!trCv) trCv = document.createElement('canvas');
  trCv.width = trW; trCv.height = trH;
  trCtx = trCv.getContext('2d');
  trImg = trCtx.createImageData(trW, trH);
  for (let q = 3; q < trImg.data.length; q += 4) trImg.data[q] = 255;
}

function makeOverlay() {
  DPR = density();
  if (!textCv) {
    textCv = document.createElement('canvas');
    textCv.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;';
    document.body.appendChild(textCv);
  }
  textCv.width = round(width * DPR); textCv.height = round(height * DPR);
  textCv.style.width = width + 'px'; textCv.style.height = height + 'px';
  textCtx = textCv.getContext('2d');
  textCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

// -----------------------------------------------------------------
//  見えない場：軸を共有する入れ子の漏斗。内ほど細く速く、外ほど広くゆっくり回る。
//  隣り合う面は互い違いに回る（面どうしがすれ違うと、層が分かれて奥行きがはっきりする）
// -----------------------------------------------------------------
function makeForm() {
  const K = floor(random(5, 7));
  const SPIN_DIR = random() < 0.5 ? 1 : -1;
  SHELLS = [];
  for (let k = 0; k < K; k++) {
    const t = k / (K - 1);
    const rBot = lerp(0.03, 0.55, pow(t, 1.2)) * random(0.85, 1.15);
    const rTop = max(rBot + 0.2, lerp(0.30, 1.9, pow(t, 0.9)) * random(0.9, 1.1));
    const period = lerp(4.0, 12.0, t) * random(0.9, 1.12) * 60;   // 一回りのフレーム数
    const dir = (k % 2 ? -1 : 1) * SPIN_DIR;
    const beta = (rTop - rBot) / (Y1 - Y0);
    SHELLS.push({ alpha: rBot - beta * Y0, beta, w: dir * TWO_PI / period });
  }
  // 色帯の並び：隣どうしが近い色（赤・橙・黄…）だと夕焼けのグラデーションになるので、ばらして並べる
  BAND_COL = [];
  let pool = [];
  for (let b = 0; b < BANDS; b++) {
    if (!pool.length) pool = shuffle([...PALETTE.keys()]);
    let i = pool.findIndex(c => c !== BAND_COL[b - 1] && Math.abs(c - BAND_COL[b - 1]) !== 1);
    if (i < 0) i = 0;
    BAND_COL.push(pool.splice(i, 1)[0]);
  }
}

// 画面の一点を通る視線（世界の座標で）
function rayAt(sx, sy) {
  const c = Math.cos(TILT), s = Math.sin(TILT);
  const dx = (sx - SCX) / F, dy = -(sy - SCY) / F, dz = 1;
  return { O: [0, -CAM_D * s, -CAM_D * c], d: [dx, dy * c + dz * s, -dy * s + dz * c] };
}

// 視線が漏斗の面と交わる所を集める（面の番号と視線上の距離の組）
const HITS = [];
function hitsOnRay(O, d) {
  HITS.length = 0;
  for (let k = 0; k < SHELLS.length; k++) {
    const { alpha: al, beta: be } = SHELLS[k];
    const q = al + be * O[1], qd = be * d[1];
    const A = d[0] * d[0] + d[2] * d[2] - qd * qd;
    const B = 2 * (O[0] * d[0] + O[2] * d[2] - q * qd);
    const C = O[0] * O[0] + O[2] * O[2] - q * q;
    const disc = B * B - 4 * A * C;
    if (disc < 0 || Math.abs(A) < 1e-9) continue;
    const sq = Math.sqrt(disc);
    for (const t of [(-B - sq) / (2 * A), (-B + sq) / (2 * A)]) {
      if (t <= 0) continue;
      const y = O[1] + t * d[1];
      if (y < Y0 || y > Y1 || al + be * y <= 0) continue;
      HITS.push(k, t);
    }
  }
}

// 点は画面の上で一様に生まれる。場に従う点は、その画素の奥にある漏斗の面のどれかに置かれ、
// 従わない点も同じ奥行きに置かれる。だから止めた一枚では、どちらも同じ散らばりに見える
function birth(followP) {
  const { O, d } = rayAt(random(width), random(height));
  hitsOnRay(O, d);
  const n = HITS.length / 2;
  let k = -1, t = CAM_D + random(-2, 2);
  if (n > 0) {
    // 同じ画素の奥に面がいくつも重なるときは内側の面を選びやすくする（細い芯が埋もれないように）。
    // 生まれる場所は画面の上で一様のままなので、止めた一枚の散らばり方は変わらない
    let sum = 0;
    for (let j = 0; j < n; j++) sum += 1 / sq(HITS[2 * j] + 1);
    let u = random(sum), j = 0;
    while (j < n - 1 && (u -= 1 / sq(HITS[2 * j] + 1)) > 0) j++;
    k = HITS[2 * j]; t = HITS[2 * j + 1];
  }
  const p = { x: O[0] + t * d[0], y: O[1] + t * d[1], z: O[2] + t * d[2],
              age: 0, life: floor(random(LIFE[0], LIFE[1])), rel: random(),
              sz: random(0.6, 1.4), turn: 1 };
  const sh = k >= 0 ? SHELLS[k] : random(SHELLS);
  const r = k >= 0 ? Math.hypot(p.x, p.z) : sh.alpha + sh.beta * constrain(p.y, Y0, Y1);
  if (k >= 0 && random() < followP) {
    p.mode = 0; p.k = k; p.r = r; p.th = Math.atan2(p.z, p.x);
    const band = floor((p.y - Y0) / (Y1 - Y0) * BANDS);
    p.ci = BAND_COL[constrain(band, 0, BANDS - 1)];
  } else {
    // 漂う点も、その場所で回っていたはずの速さで動く（速さでは見分けがつかないように）
    p.mode = 1; p.sp = Math.abs(sh.w) * max(0.05, r);
    const z = random(-1, 1), a = random(TWO_PI), q = Math.sqrt(1 - z * z);
    p.vx = q * Math.cos(a) * p.sp; p.vy = z * p.sp; p.vz = q * Math.sin(a) * p.sp;
    p.ci = floor(random(PALETTE.length));
  }
  return p;
}

function move(p, release, spin) {
  if (p.mode === 0) {
    const sh = SHELLS[p.k], w = sh.w * spin;
    if (release <= p.rel) {
      p.th += w;
      p.x = p.r * Math.cos(p.th); p.z = p.r * Math.sin(p.th);
      return;
    }
    // 場が手を離す：今の向きのまま接線の方へ放たれ、しばらくまっすぐ飛んでから漂いはじめる
    p.mode = 1; p.turn = 0; p.sp = Math.abs(w) * p.r;
    p.vx = -Math.sin(p.th) * w * p.r; p.vy = 0; p.vz = Math.cos(p.th) * w * p.r;
  }
  p.turn = min(1, p.turn + 1 / 150);
  const j = WANDER * p.turn * p.sp;
  p.vx += (random() - 0.5) * j; p.vy += (random() - 0.5) * j; p.vz += (random() - 0.5) * j;
  const k = p.sp / (Math.hypot(p.vx, p.vy, p.vz) || 1);
  p.vx *= k; p.vy *= k; p.vz *= k;
  p.x += p.vx; p.y += p.vy; p.z += p.vz;
}

// 一周の時間割
//  0.00–0.08 散らばり：全部が漂うだけ
//  0.08–0.42 満ちる：新しく生まれる点のうち場に従うものが 0 → 全部へ
//  0.42–0.64 保たれる：回りは少しずつ速まる
//  0.64–0.82 ほどける：従っていた点が順に放たれる
//  0.82–1.00 痕跡：点が消え、跡だけが残って闇へ
function schedule(ph) {
  const amount  = ph < 0.05 ? ease(ph / 0.05) : ph < 0.82 ? 1 : max(0, 1 - ease((ph - 0.82) / 0.1));
  const follow  = ph < 0.08 ? 0 : ph < 0.42 ? ease((ph - 0.08) / 0.34)
                : ph < 0.64 ? 1 : max(0, 1 - (ph - 0.64) / 0.04);
  const release = ph < 0.64 ? 0 : min(1, ease((ph - 0.64) / 0.16));
  const spin    = 1 + 0.6 * ease(constrain((ph - 0.3) / 0.34, 0, 1));
  return { amount, follow, release, spin };
}

function draw() {
  if (!rec) { stepFrame(); return; }
  // GIF の書き出し中は画面の速さに縛られず、一コマずつ進めては刻む
  const t0 = performance.now();
  do { stepFrame(); recordFrame(); } while (rec && performance.now() - t0 < 30);
}

function stepFrame() {
  if (cyc >= CYCLE_FRAMES) {                  // 次の形へ：何も持ち越さない
    cyc = 0; dots = []; TR.fill(0);
    makeForm(); formNo++;
  }
  phase = cyc / CYCLE_FRAMES;
  const { amount, follow, release, spin } = schedule(phase);

  const target = floor(DOT_DENSITY * width * height * amount);
  for (let n = 0; dots.length < target && n < 120; n++) dots.push(birth(follow));

  // 終わりぎわは全体を闇へ落とす
  const fadeOut = 1 - ease(constrain((phase - 0.9) / 0.08, 0, 1));
  background(0);
  const ctx = drawingContext;
  if (fadeOut > 0) {
    ctx.globalAlpha = fadeOut;
    ctx.drawImage(trCv, 0, 0, width, height);
  }

  const c = Math.cos(TILT), s = Math.sin(TILT);
  for (let i = dots.length - 1; i >= 0; i--) {
    const p = dots[i];
    if (++p.age >= p.life) { dots[i] = dots[dots.length - 1]; dots.pop(); continue; }
    move(p, release, spin);
    const yc = p.y * c - p.z * s, zc = p.y * s + p.z * c + CAM_D;
    if (zc < 0.5) continue;
    const sx = SCX + F * p.x / zc, sy = SCY - F * yc / zc;
    const f = min(1, p.age / FADE_IN, (p.life - p.age) / FADE_OUT);
    const near = constrain((CAM_D + 2.6 - zc) / 5.2, 0, 1);   // 手前ほど明るい
    const a = f * (0.4 + 0.6 * near);
    if (fadeOut > 0 && sx > -10 && sx < width + 10 && sy > -10 && sy < height + 10) {
      ctx.globalAlpha = a * fadeOut;
      ctx.fillStyle = CSS[p.ci];
      ctx.beginPath(); ctx.arc(sx, sy, DOT_R * p.sz * CAM_D / zc, 0, TWO_PI); ctx.fill();
    }
    // 痕跡。場に従う点ほど濃く、放たれた点はしばらく濃いまま、漂いはじめると薄くなる
    const tw = p.mode === 0 ? 1 : lerp(1, TRACE_DRIFT, p.turn);
    deposit(sx, sy, PALETTE[p.ci], TRACE_A * a * tw);
  }
  ctx.globalAlpha = 1;

  // 痕跡はゆっくり褪せる。点が消えはじめると褪せ方を速める
  if (clock % 2 === 0) {
    const extra = phase > 0.8 ? pow((phase - 0.8) / 0.2, 2) * 0.08 : 0;
    fadeTrace(TRACE_KEEP * TRACE_KEEP * (1 - extra));
  }

  textCtx.clearRect(0, 0, width, height);
  if (showHud) drawHud(textCtx);
  if (rec) recLabel(textCtx);
  cyc++; clock++;
}

// 点のいる所に、その色の暗い写しを置く。重なった所は混ぜずに明るい方を残す
// （混ぜると違う色どうしが平均され、濁ったもやになるため）。一フレームに一点なので、
// 速く動く点は間のあいた点線に、ゆっくり動く所（面の縁）は詰まった線になる
function deposit(x, y, col, a) {
  const tx = (x / trS) | 0, ty = (y / trS) | 0;
  if (tx < 0 || ty < 0 || tx >= trW || ty >= trH) return;
  const k = (ty * trW + tx) * 3;
  const r = col[0] * a, g = col[1] * a, b = col[2] * a;
  if (TR[k]     < r) TR[k]     = r;
  if (TR[k + 1] < g) TR[k + 1] = g;
  if (TR[k + 2] < b) TR[k + 2] = b;
}

function fadeTrace(k) {
  const d = trImg.data;
  for (let i = 0, j = 0; i < TR.length; i += 3, j += 4) {
    d[j]     = (TR[i]     *= k);
    d[j + 1] = (TR[i + 1] *= k);
    d[j + 2] = (TR[i + 2] *= k);
  }
  trCtx.putImageData(trImg, 0, 0);
}

function ease(x) { return x * x * (3 - 2 * x); }

function stageName() {
  return phase < 0.08 ? 'scattered'
       : phase < 0.42 ? 'gathering'
       : phase < 0.64 ? 'held'
       : phase < 0.82 ? 'released'
       : 'trace';
}

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// 操作の案内（h で隠す）。作品の画面には描かないので、保存した画像には入らない
function drawHud(ctx) {
  let held = 0;
  for (const p of dots) if (p.mode === 0) held++;
  const lines = [`${stageName()}   ${nf(phase * 100, 2, 0)}%`,
                 `dots ${dots.length}   following ${dots.length ? round(held / dots.length * 100) : 0}%`,
                 `t new form    x clear trace    h hide    c capture    s gif`];
  ctx.save();
  ctx.font = `${max(10, round(min(width, height) * 0.0115))}px ${TYPE}`;
  ctx.fillStyle = 'rgba(140,155,190,0.45)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((t, i) => ctx.fillText(t, 14, 20 + i * 15));
  ctx.restore();
}

// 一枚：作品の画面だけをそのまま保存する（操作の案内は入れない）
function saveFrame() {
  drawingContext.canvas.toBlob(b => download(b, `funnel-${NUMBER}-${nf(formNo, 3)}.png`));
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// -----------------------------------------------------------------
//  一周の GIF：今の形をはじめの散らばりからやり直し、闇に消えるまでを刻む。
//  書き出し中の画面は早送りのように進み、終わると保存して、そのまま次の形へ続く
// -----------------------------------------------------------------
function startGif() {
  const k = min(1, GIF_SIZE / max(width, height));
  const gw = round(width * k), gh = round(height * k);
  const cv = document.createElement('canvas');
  cv.width = gw; cv.height = gh;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  rec = { gif: new GifWriter(gw, gh), cv, ctx, form: formNo };
  cyc = 0; dots = []; TR.fill(0);
}

function recordFrame() {
  const f = cyc - 1;                                   // いま描き終えたフレーム
  if (f % GIF_STEP === 0) {
    const { ctx, cv } = rec;
    ctx.drawImage(drawingContext.canvas, 0, 0, cv.width, cv.height);
    rec.gif.frame(ctx.getImageData(0, 0, cv.width, cv.height).data, round(GIF_STEP * 100 / 60));
  }
  if (cyc >= CYCLE_FRAMES) {                           // 一周を終えた（最後のコマは闇）
    download(rec.gif.finish(), `funnel-${NUMBER}-${nf(rec.form, 3)}.gif`);
    rec = null;
  }
}

function recLabel(ctx) {
  ctx.save();
  ctx.font = `${max(10, round(min(width, height) * 0.0115))}px ${TYPE}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = rgba(HEAT, 0.9);
  ctx.fillText(`● rec gif  ${floor(cyc / CYCLE_FRAMES * 100)}%    esc cancel`, width - 14, 20);
  ctx.restore();
}

function keyPressed() {
  if (rec) {                                           // 書き出し中は esc での中止だけ受け付ける
    if (keyCode === ESCAPE) rec = null;
    return;
  }
  if (key === 't' || key === 'T') { makeForm(); formNo++; cyc = 0; dots = []; TR.fill(0); }
  if (key === 'x' || key === 'X') TR.fill(0);
  if (key === 'h' || key === 'H') showHud = !showHud;
  if (key === 'c' || key === 'C') saveFrame();
  if (key === 's' || key === 'S') startGif();
}

function windowResized() {
  rec = null;                                          // 大きさが変わると GIF のコマがそろわない
  resizeCanvas(windowWidth, windowHeight);
  if (pixelDensity() !== density()) pixelDensity(density());
  layout();
  makeTrace();
  makeOverlay();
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
