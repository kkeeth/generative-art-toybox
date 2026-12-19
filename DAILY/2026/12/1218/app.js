// ---------------------------------------------------------------
//  afterglow concourse（残光の通路）
//  灰色の流れは、長時間露光の筋になって奥へ吸い込まれていく。
//  観測点から数秒おきに、ほとんど見えない波が広がる。
//  波に共鳴したごく一部の粒子だけが光を得て、流れから半歩ずれて歩く。
//  光はその粒子にとどまり、通った道にかすかな温度を残す。
//  後から通る粒子が、そこで小さな光を受け継ぐことがある。
//  （哲学は philosophy.md）
//
//  操作
//    クリック / r : 別の朝（シードを変える）
//    スライダー  : 人の数 / 大きな光の出にくさ
//    h     : 表示の切り替え
//    s     : GIF 保存（5 秒）
//    c     : 画像保存
// ---------------------------------------------------------------

// ---- 調整つまみ（スライダーで動かすもの） -----------------------
let CROWD     = 4500; // 流れをつくる粒子の数
let RESONANCE = 3;    // 共鳴の強さのべき指数（大きいほど大きな光が稀）

// ---- シードごとに決まるもの -------------------------------------
let seed = 12345;
let LIT_RATIO;   // 灯っている粒子の割合（0.7〜1%）
let EXPOSURE;    // 長時間露光の残り方
let WAVE_EVERY;  // 波の間隔（3 秒か 4 秒）

// ---- 固定 -------------------------------------------------------
const MEMORY = 0.4;  // 通った道に残る温度（次の世代が灯る確率）
const Z_NEAR = 1.0;
const Z_FAR = 26.0;
const HALL = 1.0;
const MEM_COLS = 48;
const MEM_ROWS = 64;
const BG = [104, 106, 110]; // 灰色の朝
const PALETTE = ['#ffb070', '#ff7a9c', '#7fd4ff', '#c4f27a', '#b79cff', '#ffe08a'];
const RGB = PALETTE.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
// ----------------------------------------------------------------

let particles = [];
let gates = [];
let film;
let memory, memoryHue;
let wave = { z: -1, born: 0 };
let simTime = 0;
let litCount = 0;
let showHud = true;
let ui = {};

// 動画（H.264）に変換するとき縦横が偶数でないと失敗するので、偶数に切り捨てる
const even = (v) => floor(v / 2) * 2;

function canvasSize() {
  const s = even(min(windowWidth, windowHeight));
  return [s, s];
}

function setup() {
  const [w, h] = canvasSize();
  createCanvas(w, h);
  pixelDensity(1);

  ui.crowd = createSlider(1500, 8000, CROWD, 250);
  ui.resonance = createSlider(1, 6, RESONANCE, 0.5);
  ui.crowd.input(() => setCrowd(ui.crowd.value()));
  ui.resonance.input(() => (RESONANCE = ui.resonance.value()));
  placeUi();

  initializeSystem();
}

function placeUi() {
  const x = (windowWidth - width) / 2 + 16;
  const y = (windowHeight - height) / 2 + height - 56;
  ui.crowd.position(x, y);
  ui.resonance.position(x, y + 24);
}

function initializeSystem() {
  randomSeed(seed);
  noiseSeed(seed);

  LIT_RATIO = random(0.7, 1.0) / 100;
  EXPOSURE = random(0.82, 0.97);
  WAVE_EVERY = random() < 0.5 ? 3 : 4;

  simTime = 0;
  wave = { z: -1, born: 0 };

  gates = [];
  const n = floor(random(2, 5));
  for (let i = 0; i < n; i++) gates.push(map(i + random(0.2, 0.8), 0, n, -0.8, 0.8));

  memory = new Float32Array(MEM_COLS * MEM_ROWS);
  memoryHue = new Uint8Array(MEM_COLS * MEM_ROWS);

  particles = [];
  for (let i = 0; i < CROWD; i++) particles.push(new Particle(true));

  if (film) film.remove();
  film = createGraphics(width, height);
  film.pixelDensity(1);
  film.background(BG[0], BG[1], BG[2]);
  // はじめの露光を少し進めておく（最初の一枚から時間の厚みがあるように）
  for (let i = 0; i < 90; i++) step(1 / 60);
}

function setCrowd(n) {
  CROWD = n;
  while (particles.length < CROWD) particles.push(new Particle(true));
  if (particles.length > CROWD) particles.length = CROWD;
}

// 世界座標 → 画面座標（観測点は画面下の中央）
function project(x, z) {
  const t = constrain((z - Z_NEAR) / (Z_FAR - Z_NEAR), -0.2, 1.2);
  const depthCurve = 1 - pow(max(t, 0), 0.62);
  const narrow = lerp(1, 0.38, t);
  const k = lerp(1, 0.32, constrain(t, 0, 1));
  const horizonY = height * 0.1;
  return {
    x: width / 2 + x * width * 0.5 * narrow,
    y: horizonY + (height * 1.02 - horizonY) * depthCurve,
    k,
  };
}

// 層流のベクトル場：奥へ向かう流れ＋改札へ寄っていく力＋ゆるやかな編み目
function flowAt(x, z, t) {
  const depth = constrain((z - Z_NEAR) / (Z_FAR - Z_NEAR), 0, 1);
  let gx = gates[0];
  let best = 1e9;
  for (const g of gates) {
    const d = abs(g - x);
    if (d < best) {
      best = d;
      gx = g;
    }
  }
  const pull = (gx - x) * pow(depth, 1.6) * 0.9;
  const braid = (noise(x * 2.2 + 11, z * 0.09, t * 0.05) - 0.5) * 0.55;
  return pull + braid;
}

function memIndex(x, z) {
  const c = floor(map(x, -HALL, HALL, 0, MEM_COLS));
  const r = floor(map(z, Z_NEAR, Z_FAR, 0, MEM_ROWS));
  if (c < 0 || c >= MEM_COLS || r < 0 || r >= MEM_ROWS) return -1;
  return r * MEM_COLS + c;
}

function draw() {
  step(min(deltaTime, 50) / 1000);
  image(film, 0, 0);

  blendMode(ADD);
  noStroke();
  for (const p of particles) if (p.lit) p.glow();
  blendMode(BLEND);

  drawWave();
  if (showHud) drawHud();
}

function step(dt) {
  simTime += dt;

  // 露光：フィルムをゆっくり灰色へ戻す
  film.noStroke();
  film.fill(BG[0], BG[1], BG[2], map(EXPOSURE, 0.5, 0.99, 40, 6));
  film.rect(0, 0, width, height);

  // 波：観測点から一定の間隔で広がる
  if (simTime - wave.born > WAVE_EVERY) wave = { z: Z_NEAR * 0.6, born: simTime };
  const prevWave = wave.z;
  if (wave.z > 0) wave.z += dt * 5.5;
  if (wave.z > Z_FAR) wave.z = -1;

  // 記憶の場は少しずつ冷える
  const cool = pow(0.5, dt / lerp(2, 30, MEMORY));
  for (let i = 0; i < memory.length; i++) memory[i] *= cool;

  litCount = 0;
  for (const p of particles) if (p.lit) litCount++;
  const target = CROWD * LIT_RATIO;

  film.strokeCap(ROUND);
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    // 波面が通り過ぎた瞬間に、ごく一部だけ共鳴する
    if (!p.lit && prevWave > 0 && p.z > prevWave && p.z <= wave.z && litCount < target) {
      if (random() < ((target - litCount) / max(1, target)) * 0.08) {
        p.ignite(1);
        litCount++;
      }
    }
    p.update(dt);
    p.expose();
    if (p.gone()) {
      if (p.lit) litCount--;
      particles[i] = new Particle(false);
    }
  }
}

function drawWave() {
  if (wave.z <= 0) return;
  // ほとんど見えない波面。気づく人だけが気づく
  const age = simTime - wave.born;
  const a = 14 * (1 - constrain(wave.z / Z_FAR, 0, 1)) * constrain(age * 2, 0, 1);
  noFill();
  stroke(235, 238, 245, a);
  strokeWeight(1);
  beginShape();
  for (let x = -HALL * 1.4; x <= HALL * 1.4; x += 0.05) {
    const zz = sqrt(max(0.01, wave.z * wave.z - x * x * 0.3));
    const s = project(x, max(zz, Z_NEAR));
    vertex(s.x, s.y);
  }
  endShape();
}

function drawHud() {
  noStroke();
  fill(255, 170);
  textSize(11);
  textAlign(LEFT, BOTTOM);
  text(`人の数 ${CROWD}`, 160, height - 38);
  text(`大きな光の出にくさ ${RESONANCE}`, 160, height - 14);
  textAlign(RIGHT, BOTTOM);
  text(`seed ${seed}　クリックで別の朝`, width - 14, height - 14);
}

class Particle {
  constructor(anywhere) {
    // 朝の流れ：ほとんどは奥へ、少しだけ手前へ
    this.dir = random() < 0.14 ? -1 : 1;
    this.z = anywhere
      ? random(Z_NEAR, Z_FAR)
      : this.dir > 0
        ? Z_NEAR * random(0.55, 0.95)
        : Z_FAR * random(1.0, 1.05);
    this.x = (random() < 0.6 ? random(-1, 1) : randomGaussian(0, 0.45)) * HALL * 1.15;
    this.speed = random(1.05, 1.6) * (this.dir > 0 ? 1 : 0.9);
    this.tone = random(-42, 38) + (this.dir > 0 ? -6 : 16); // 灰色の濃淡
    this.lit = null;
    const s = project(this.x, this.z);
    this.px = s.x;
    this.py = s.y;
  }

  ignite(generation, hue) {
    const i = hue ?? floor(random(PALETTE.length));
    const [cr, cg, cb] = RGB[i];
    // 共鳴の強さはべき分布：ほとんど小さく、ごく稀に大きい
    const power = (0.1 + 0.9 * pow(random(), RESONANCE)) / generation;
    this.lit = {
      hue: i,
      r: cr,
      g: cg,
      b: cb,
      power,
      born: simTime,
      // 流れからのずれ：向きも大きさも光ごとにばらばら
      lean: (random() < 0.5 ? -1 : 1) * random(0.08, 0.6),
    };
  }

  update(dt) {
    const drift = flowAt(this.x, this.z, simTime);
    let vx = drift;
    if (this.lit) vx = drift * 0.4 + this.lit.lean * 0.55; // 灯った粒子は斜めに歩く
    this.x += vx * dt * this.speed * 0.25;
    this.z += this.dir * this.speed * dt * (0.6 + 0.12 * this.z);

    // 通った道に温度を残す／残った温度を受け取る
    const mi = memIndex(this.x, this.z);
    if (mi < 0) return;
    if (this.lit) {
      memory[mi] = min(1, memory[mi] + this.lit.power * dt * 3 * MEMORY);
      memoryHue[mi] = this.lit.hue;
    } else if (memory[mi] > 0.35 && random() < memory[mi] * MEMORY * dt * 0.02) {
      this.ignite(2, memoryHue[mi]); // 次の世代：前より小さく、淡い光
    }
  }

  expose() {
    const s = project(this.x, this.z);
    const w = max(0.35, 2.6 * s.k);
    if (this.lit) {
      const a = this.fadeIn();
      film.blendMode(ADD);
      film.stroke(this.lit.r * 0.8, this.lit.g * 0.8, this.lit.b * 0.8, 150 * a);
      film.strokeWeight(w * (1.5 + this.lit.power * 4));
      film.line(this.px, this.py, s.x, s.y);
      film.blendMode(BLEND);
    } else {
      // 灰色の筋。わずかに残った温度があれば、ほんの少しだけ色づく
      let g = BG[0] + this.tone;
      let r = g;
      let b = g + 3;
      const mi = memIndex(this.x, this.z);
      if (mi >= 0 && memory[mi] > 0.05) {
        const [cr, cg, cb] = RGB[memoryHue[mi]];
        const m = memory[mi] * 0.18;
        r = lerp(r, cr, m);
        g = lerp(g, cg, m);
        b = lerp(b, cb, m);
      }
      film.stroke(r, g, b, 46);
      film.strokeWeight(w);
      film.line(this.px, this.py, s.x, s.y);
    }
    this.px = s.x;
    this.py = s.y;
  }

  fadeIn() {
    return this.lit ? constrain((simTime - this.lit.born) / 1.6, 0, 1) : 0;
  }

  glow() {
    const s = project(this.x, this.z);
    const a = this.fadeIn() * (0.85 + 0.15 * sin(simTime * 1.7 + this.speed * 9));
    const rad = max(4, (20 + this.lit.power * 120) * s.k * (width / 1200));
    const { r, g: gg, b } = this.lit;
    const ctx = drawingContext;
    const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, rad);
    grad.addColorStop(0, `rgba(${r | 0},${gg | 0},${b | 0},${0.9 * a})`);
    grad.addColorStop(0.15, `rgba(${r | 0},${gg | 0},${b | 0},${0.45 * a})`);
    grad.addColorStop(1, `rgba(${r | 0},${gg | 0},${b | 0},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(s.x, s.y, rad, 0, TWO_PI);
    ctx.fill();
  }

  gone() {
    return (
      (this.dir > 0 && this.z > Z_FAR) ||
      (this.dir < 0 && this.z < Z_NEAR * 0.5) ||
      abs(this.x) > HALL * 2.2
    );
  }
}

function newMorning() {
  seed = Math.floor(Math.random() * 999999) + 1;
  initializeSystem();
}

function mousePressed() {
  // スライダーの上でのクリックは数えない
  if (mouseY > height - 64 && mouseX < 160) return;
  if (mouseX < 0 || mouseX > width || mouseY < 0 || mouseY > height) return;
  newMorning();
}

function keyPressed() {
  if (key === 'r') newMorning();
  if (key === 'h') {
    showHud = !showHud;
    for (const s of [ui.crowd, ui.resonance]) showHud ? s.show() : s.hide();
  }
  if (key === 's') saveGif(`mySketch-${round(new Date().getTime() / 100000)}`, 5);
  if (key === 'c') saveCanvas(`mySketch-${round(new Date().getTime() / 100000)}`, 'jpg');
}

function windowResized() {
  const [w, h] = canvasSize();
  resizeCanvas(w, h);
  placeUi();
  initializeSystem();
}
