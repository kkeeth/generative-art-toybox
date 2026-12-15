// ---------------------------------------------------------------
//  lit by passing
//  画面の座標ごとに色が決まっている（＝隠された絵）。
//  粒子は見えない流れ場に沿って漂い、通った場所をその色で光らせる。
//  光の軌跡が重なるほど、絵が浮かび上がり、やがてほどけて消える。
//
//  操作
//    画像をドラッグ＆ドロップ / o : 自分の絵や写真を読み込む（複数可）
//    n     : 次の絵へ
//    x     : 消してやり直す
//    h     : 表示の切り替え
//    s     : GIF 保存（5 秒）
//    c     : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
let FIELD_SCALE   = 0.0018;  // 流れ場の粗さ。小さいほど大きなうねり
let FIELD_DRIFT   = 0.00015; // 流れ場そのものが変わっていく速さ
let EDGE_FOLLOW   = 2.2;     // 絵の輪郭に沿って流れる強さ（0 = 流れ場だけ）
let CYCLE_FRAMES  = 2700;    // 1 サイクル = 浮かび上がって消えるまで（約 45 秒）
let MAX_PARTICLES = 3200;
let REVEAL        = 3.0;      // 1 回の通過で絵の色に近づく量（大きいほど早く浮かぶ）
let GLOW          = 1.0;     // 通過する光の明るさ
let WHITE_GREY    = 100;     // 背景が白い絵のとき、白をこの灰色まで落とす（0-255）
// ----------------------------------------------------------------

const BG = [6, 7, 14];

let maps = [];        // 色の地図（読み込んだ絵）。空ならデモの絵
let mapIndex = 0;
let colorMap;         // いまの地図を画面サイズに収めたもの
let mapPx;            // その画素
let fit;              // 絵の置き場所 {x, y, w, h}
let trail;            // 通過する光：すぐ褪せる層（加算で重ねる）
let residue;          // 浮かび上がる絵：ゆっくり溜まる層
let particles = [];
let cycleFrame = 0;   // サイクル内の経過フレーム（frameCount は saveGif が巻き戻すので使わない）
let showHud = true;
let fileInput;

function setup() {
  const cnv = createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  cnv.drop(onDrop);
  fileInput = createFileInput(onDrop, true);
  fileInput.attribute('accept', 'image/*');
  fileInput.hide();
  makeLayers();
  buildMap();
}

function makeLayers() {
  trail = createGraphics(width, height);
  residue = createGraphics(width, height);
  trail.pixelDensity(1);
  residue.pixelDensity(1);
  trail.background(0);
  residue.background(BG);
}

// ---- 色の地図 ---------------------------------------------------
// 読み込んだ絵を、縦横比を保って画面に収める（余白は地図の外）
function buildMap() {
  colorMap = createGraphics(width, height);
  colorMap.pixelDensity(1);
  colorMap.background(0);
  if (maps.length > 0) {
    const img = maps[mapIndex % maps.length];
    const s = min(width * 0.92 / img.width, height * 0.92 / img.height);
    fit = { w: img.width * s, h: img.height * s };
  } else {
    const s = min(width, height) * 0.86;
    fit = { w: s, h: s };
  }
  fit.x = (width - fit.w) / 2;
  fit.y = (height - fit.h) / 2;
  if (maps.length > 0) {
    colorMap.image(maps[mapIndex % maps.length], fit.x, fit.y, fit.w, fit.h);
  } else {
    demoMap(colorMap, fit);
  }
  colorMap.loadPixels();
  mapPx = colorMap.pixels;
  if (maps.length > 0) tameWhite();
}

// 背景が白い絵はそのままだと眩しすぎるので、白っぽい所を灰色に落とす。
// 絵の縁の半分以上が白なら「背景が白」とみなす
function tameWhite() {
  const x0 = Math.ceil(fit.x) + 1, y0 = Math.ceil(fit.y) + 1;
  const x1 = Math.floor(fit.x + fit.w) - 2, y1 = Math.floor(fit.y + fit.h) - 2;
  const lo = (k) => Math.min(mapPx[k], mapPx[k + 1], mapPx[k + 2]);
  let n = 0, white = 0;
  for (let x = x0; x <= x1; x += 4) {
    for (const y of [y0, y1]) { n++; if (lo((y * width + x) * 4) > 215) white++; }
  }
  for (let y = y0; y <= y1; y += 4) {
    for (const x of [x0, x1]) { n++; if (lo((y * width + x) * 4) > 215) white++; }
  }
  if (n === 0 || white / n < 0.5) return;

  for (let y = y0 - 1; y <= y1 + 1; y++) {
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      const k = (y * width + x) * 4;
      const mn = lo(k), mx = Math.max(mapPx[k], mapPx[k + 1], mapPx[k + 2]);
      // 明るくて色味の薄いところほど強く灰色へ
      const t = constrain((mn - 170) / 60, 0, 1) * constrain(1 - (mx - mn) / 70, 0, 1);
      if (t <= 0) continue;
      for (let i = 0; i < 3; i++) mapPx[k + i] = mapPx[k + i] + (WHITE_GREY - mapPx[k + i]) * t;
    }
  }
}

// デモの絵：月の夜の海（画像を読み込む前に使う）
function demoMap(g, f) {
  const { x, y, w, h } = f;
  g.noStroke();
  // 夜空のグラデーション
  for (let i = 0; i < h * 0.62; i++) {
    const t = i / (h * 0.62);
    g.fill(lerp(20, 70, t), lerp(30, 60, t), lerp(90, 130, t));
    g.rect(x, y + i, w, 1);
  }
  // 星
  randomSeed(7);
  for (let i = 0; i < 70; i++) {
    g.fill(255, 245, 220);
    g.circle(x + random(w), y + random(h * 0.55), random(2, 5));
  }
  // 月と光の輪
  const mx = x + w * 0.66, my = y + h * 0.28, mr = w * 0.12;
  for (let r = mr * 2.2; r > mr; r -= 2) {
    const t = (r - mr) / (mr * 1.2);
    g.fill(255, 220, 150, 26 * (1 - t));
    g.circle(mx, my, r * 2);
  }
  g.fill(255, 236, 190);
  g.circle(mx, my, mr * 2);
  g.fill(232, 206, 160);
  g.circle(mx - mr * 0.35, my - mr * 0.2, mr * 0.45);
  g.circle(mx + mr * 0.3, my + mr * 0.35, mr * 0.3);
  // 遠い山
  g.fill(40, 40, 80);
  g.beginShape();
  g.vertex(x, y + h * 0.62);
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    g.vertex(x + w * t, y + h * (0.56 - 0.07 * noise(t * 3, 9) - 0.04 * sin(t * 5)));
  }
  g.vertex(x + w, y + h * 0.62);
  g.endShape(CLOSE);
  // 海（横縞）と月の道
  for (let i = 0; i < h * 0.38; i++) {
    const t = i / (h * 0.38);
    const yy = y + h * 0.62 + i;
    g.fill(lerp(25, 10, t), lerp(45, 30, t), lerp(110, 70, t));
    g.rect(x, yy, w, 1);
    if (i % 6 < 3) {
      const half = w * (0.03 + t * 0.12) * (0.6 + 0.4 * noise(i * 0.2));
      g.fill(255, 214, 140, 200 * (1 - t * 0.6));
      g.rect(mx - half, yy, half * 2, 1);
    }
  }
}

function mapColor(x, y) {
  const ix = constrain(x | 0, 0, width - 1), iy = constrain(y | 0, 0, height - 1);
  const k = (iy * width + ix) * 4;
  return [mapPx[k], mapPx[k + 1], mapPx[k + 2]];
}

function lum(x, y) {
  const c = mapColor(x, y);
  return (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) / 255;
}

function inFit(x, y) {
  return x >= fit.x && x < fit.x + fit.w && y >= fit.y && y < fit.y + fit.h;
}

// ---- 流れ場 -----------------------------------------------------
function curl(x, y, t, s, amp) {
  const e = 1.0;
  const n1 = noise(x * s, (y + e) * s, t);
  const n2 = noise(x * s, (y - e) * s, t);
  const n3 = noise((x + e) * s, y * s, t);
  const n4 = noise((x - e) * s, y * s, t);
  return [(n1 - n2) * amp, -(n3 - n4) * amp];
}

// 流れ場（カールノイズ 3 段）＋ 絵の輪郭に沿う向き。
// 明るさの勾配に直交する向きに流すと、筆が輪郭をなぞるように進む
function fieldAt(x, y, t, p) {
  let [vx, vy] = curl(x, y, t, FIELD_SCALE, 120);
  const [ax, ay] = curl(x + 311, y - 77, t * 1.7, FIELD_SCALE * 2.9, 60);
  const [bx, by] = curl(x - 190, y + 420, t * 2.6, FIELD_SCALE * 7.3, 26);
  vx += ax + bx;
  vy += ay + by;
  let m = Math.hypot(vx, vy) || 1;
  vx /= m; vy /= m;

  const d = 3;
  const gx = lum(x + d, y) - lum(x - d, y);
  const gy = lum(x, y + d) - lum(x, y - d);
  const gm = Math.hypot(gx, gy);
  if (gm > 0.01) {
    // 輪郭の接線。粒子ごとに向きを決めて、行き来がばらけるようにする
    let tx = -gy / gm * p.dir, ty = gx / gm * p.dir;
    // いまの進行方向に近い向きを選ぶ（急な折り返しを防ぐ）
    if (tx * p.vx + ty * p.vy < 0) { tx = -tx; ty = -ty; }
    const k = min(gm * 8, 1) * EDGE_FOLLOW;
    vx += tx * k; vy += ty * k;
  }
  m = Math.hypot(vx, vy) || 1;
  return [vx / m, vy / m];
}

// 生まれる場所は絵の中心付近から始まり、時間とともに外へ広がる
function spawn(spread) {
  const a = random(TWO_PI);
  const r = pow(random(), 1.5) * spread;
  particles.push({
    x: constrain(fit.x + fit.w * (0.5 + cos(a) * r), fit.x, fit.x + fit.w - 1),
    y: constrain(fit.y + fit.h * (0.5 + sin(a) * r), fit.y, fit.y + fit.h - 1),
    vx: 0, vy: 0,
    sp: random(0.9, 2.2),
    life: 1,
    decay: random(0.0018, 0.005),
    w: random(0.6, 1.8),
    dir: random() < 0.5 ? 1 : -1,
    gust: random(1000),
    gustRate: random(0.01, 0.04)
  });
}

// ---- 描画 -------------------------------------------------------
function draw() {
  if (cycleFrame >= CYCLE_FRAMES) nextCycle(true);
  const phase = cycleFrame++ / CYCLE_FRAMES;

  // サイクル：浮かび上がる → 満ちる → ほどける → 無
  // 0.00-0.45 浮かぶ / 0.45-0.65 満ちる / 0.65-0.88 ほどける / 0.88-1.00 無
  // はじめは数本の光だけ。じわじわ増えて、絵がゆっくり現れる
  let intensity;
  if (phase < 0.45)      intensity = 0.03 + 0.97 * pow(phase / 0.45, 1.7);
  else if (phase < 0.65) intensity = 1;
  else if (phase < 0.88) intensity = pow(1 - (phase - 0.65) / 0.23, 2.0);
  else                   intensity = 0;

  const emit = intensity * 34;
  const spread = 0.12 + 0.6 * min(phase / 0.4, 1);   // 中心から外へ広がる
  const n = floor(emit) + (random() < emit % 1 ? 1 : 0);
  for (let i = 0; i < n && particles.length < MAX_PARTICLES; i++) spawn(spread);

  // 光の層はすぐ褪せる
  trail.noStroke();
  trail.fill(0, 0, 0, 12);
  trail.rect(0, 0, width, height);

  const t = frameCount * FIELD_DRIFT;
  trail.strokeCap(ROUND);
  residue.noStroke();

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    const [fx, fy] = fieldAt(p.x, p.y, t, p);
    p.gust += p.gustRate;
    const g = pow(noise(p.gust), 1.6) * 2.4 + 0.3;
    p.vx = lerp(p.vx, fx * p.sp * g, 0.12);
    p.vy = lerp(p.vy, fy * p.sp * g, 0.12);
    const px = p.x, py = p.y;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;

    if (!inFit(p.x, p.y) || p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }

    // その座標の色で光る
    const c = mapColor(p.x, p.y);
    const fade = pow(p.life, 1.3) * min(1, (1 - p.life) * 12);   // 生まれてすぐと消える前は淡く
    // 光はその色のまま明るく（白く飛ばさない）。暗い色ほど持ち上げる
    const l = (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) / 255;
    const boost = 1.1 + 0.9 * (1 - l);
    trail.stroke(min(255, c[0] * boost), min(255, c[1] * boost), min(255, c[2] * boost), 170 * fade * GLOW);
    trail.strokeWeight(p.w * 1.4);
    trail.line(px, py, p.x, p.y);

    // 通った跡に絵の色を少しずつ置く。重なるほど元の色に近づく
    residue.fill(c[0], c[1], c[2], REVEAL * fade);
    residue.circle(p.x, p.y, 3 + p.w * 3);
  }

  // ほどける時間帯は、浮かんだ絵を少しずつ闇に戻す
  if (phase > 0.65 && frameCount % 3 === 0) {
    const k = constrain((phase - 0.65) / 0.25, 0, 1);
    residue.noStroke();
    residue.fill(BG[0], BG[1], BG[2], 2 + k * 14);
    residue.rect(0, 0, width, height);
  }

  background(BG);
  image(residue, 0, 0);
  blendMode(ADD);
  image(trail, 0, 0);
  blendMode(BLEND);

  if (showHud) hud(phase);
}

function nextCycle(advance) {
  cycleFrame = 0;
  particles = [];
  if (advance && maps.length > 1) {
    mapIndex = (mapIndex + 1) % maps.length;
    buildMap();
  }
  makeLayers();
}

function hud(phase) {
  noStroke();
  fill(150, 165, 200, 140);
  textSize(11);
  textAlign(LEFT, TOP);
  const stage = phase < 0.45 ? 'emerging'
              : phase < 0.65 ? 'full'
              : phase < 0.88 ? 'unraveling'
              : 'dark';
  const src = maps.length ? `image ${mapIndex % maps.length + 1}/${maps.length}` : 'demo (drop your image)';
  text(
    `${stage}   ${nf(phase * 100, 2, 0)}%   ${src}\n` +
    `particles ${particles.length}\n` +
    `drop image / o  load     n  next     x  restart\n` +
    `h  hide this      s  save gif      c  save image`,
    14, 14
  );
}

// ---- 入力 -------------------------------------------------------
function onDrop(file) {
  if (!file || file.type !== 'image') return;
  // loadImage は内部で fetch を使い、埋め込み先によっては拒否されるため <img> で直接読む
  const el = new Image();
  el.onload = () => {
    const img = createImage(el.naturalWidth, el.naturalHeight);
    img.drawingContext.drawImage(el, 0, 0);
    maps.push(img);
    mapIndex = maps.length - 1;   // 読み込んだ絵をすぐ映す
    buildMap();
    nextCycle(false);
  };
  el.src = file.data;
}

function keyPressed() {
  if (key === 'o' || key === 'O') fileInput.elt.click();
  if (key === 'n' || key === 'N') {
    if (maps.length > 1) mapIndex = (mapIndex + 1) % maps.length;
    buildMap();
    nextCycle(false);
  }
  if (key === 'x' || key === 'X') nextCycle(false);
  if (key === 'h' || key === 'H') showHud = !showHud;
  if (key === 's' || key === 'S') saveGif(`mySketch-${new Date().getTime()}`, 5);
  if (key === 'c' || key === 'C') saveCanvas(`mySketch-${new Date().getTime()}`, 'jpg');
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  buildMap();
  nextCycle(false);
}
