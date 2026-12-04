// ---------------------------------------------------------------
//  field and strays
//  見えない場に従う粒子の群れと、そこから外れていく少数。
//  満ちて、ほどけて、痕跡だけが残る。
// ---------------------------------------------------------------

// ---- 調整つまみ -------------------------------------------------
let STRAY_RATIO   = 0.15;   // 逸脱する個体の割合（ここが指紋）
let FIELD_SCALE   = 0.0016; // 場の粗さ。小さいほど大きなうねり
let FIELD_DRIFT   = 0.00012;// 場そのものがゆっくり変質する速さ
let CYCLE_FRAMES  = 2400;   // 1サイクル = 満ちて消えるまで（約40秒）
let MAX_PARTICLES = 2600;
// ----------------------------------------------------------------

const BG      = [8, 9, 20];       // 深い藍
const INK     = [198, 214, 255];  // 粒子の基調
const HEAT    = [255, 138, 72];   // 熱の合図、一色だけ

let trail;     // 軌跡：ゆっくり褪せる層
let residue;   // 痕跡：ほとんど消えない層
let particles = [];
let phase = 0;
let showHud = true;

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  trail   = createGraphics(width, height);
  residue = createGraphics(width, height);
  trail.pixelDensity(1);
  residue.pixelDensity(1);
  trail.clear();
  residue.clear();
  background(BG);
}

// 場：ノイズの curl を 3 オクターブ重ねる。
// 大きなうねりの上に細かい乱れが乗るので、きれいな弧にならない
function curl(x, y, t, s, amp) {
  const e = 1.0;
  const n1 = noise(x * s, (y + e) * s, t);
  const n2 = noise(x * s, (y - e) * s, t);
  const n3 = noise((x + e) * s, y * s, t);
  const n4 = noise((x - e) * s, y * s, t);
  return [(n1 - n2) * amp, -(n3 - n4) * amp];
}

function fieldAt(x, y, t, p) {
  let [vx, vy] = curl(x, y, t, FIELD_SCALE, 120);
  const [ax, ay] = curl(x + 311, y - 77, t * 1.7, FIELD_SCALE * 2.9, 70);
  const [bx, by] = curl(x - 190, y + 420, t * 2.6, FIELD_SCALE * 7.3, 34);
  vx += ax + bx;
  vy += ay + by;

  // 求心力。粒子ごとに中心も強さもずらすので、同心円にならない
  const cx = width * 0.5 + p.ox, cy = height * 0.47 + p.oy;
  vx += (cx - x) * p.pull;
  vy += (cy - y) * p.pull;

  const m = Math.hypot(vx, vy) || 1;
  return [vx / m, vy / m];
}

function spawn(intensity) {
  const a = random(TWO_PI);
  const r = random(1) ** 2 * min(width, height) * 0.22;
  const isStray = random() < STRAY_RATIO;
  particles.push({
    x: width * 0.5 + cos(a) * r,
    y: height * 0.40 + sin(a) * r * 0.75,
    vx: 0, vy: 0,
    // 従順度。多数はほぼ従い、少数はほとんど従わない
    ob: isStray ? random(0.02, 0.22) : random(0.80, 0.99),
    stray: isStray,
    sp: isStray ? random(1.3, 2.6) : random(0.7, 1.5),
    life: 1,
    decay: random(0.0018, 0.005) / (0.5 + intensity),
    w: isStray ? random(0.5, 1.4) : random(0.3, 0.9),
    heat: random(),
    // 求心の中心と強さを個体ごとにずらす（同心円を壊す）
    ox: random(-1, 1) * width * 0.16,
    oy: random(-1, 1) * height * 0.13,
    pull: random(0.0002, 0.0016),
    // 速度のむら。息継ぎのように速くなったり淀んだりする
    gust: random(1000),
    gustRate: random(0.012, 0.045),
    flick: 0          // 反転の残り時間
  });
}

function draw() {
  phase = (frameCount % CYCLE_FRAMES) / CYCLE_FRAMES;

  // サイクル：立ち上がり → 最高潮 → ほどける → 無
  // 0.00-0.35 満ちる / 0.35-0.55 頂点 / 0.55-0.80 ほどける / 0.80-1.00 痕跡だけ
  let intensity;
  if (phase < 0.35)      intensity = pow(phase / 0.35, 1.7);
  else if (phase < 0.55) intensity = 1;
  else if (phase < 0.80) intensity = pow(1 - (phase - 0.55) / 0.25, 2.2);
  else                   intensity = 0;

  const emit = floor(intensity * 26);
  for (let i = 0; i < emit; i++) {
    if (particles.length < MAX_PARTICLES) spawn(intensity);
  }

  // 軌跡層をゆっくり褪せさせる。ここが余韻の長さを決める
  trail.noStroke();
  trail.fill(BG[0], BG[1], BG[2], 9);
  trail.rect(0, 0, width, height);

  const t = frameCount * FIELD_DRIFT;

  trail.strokeCap(ROUND);
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    const [fx, fy] = fieldAt(p.x, p.y, t, p);

    // 速度のむら。0.25倍まで淀み、2.4倍まで走る
    p.gust += p.gustRate;
    const g = pow(noise(p.gust), 1.8) * 2.6 + 0.25;

    // ごく稀に進行方向が折れる。一瞬だけ、ほぼ逆を向く
    if (p.flick > 0) {
      p.flick--;
    } else if (random() < (p.stray ? 0.010 : 0.0035)) {
      const a = random(PI * 0.55, PI * 1.45) * (random() < 0.5 ? 1 : -1);
      const nx = p.vx * cos(a) - p.vy * sin(a);
      const ny = p.vx * sin(a) + p.vy * cos(a);
      p.vx = nx * 1.9; p.vy = ny * 1.9;
      p.flick = floor(random(6, 20));   // この間は場に抗う
    }

    // 場に従う分と、自前の慣性で進む分を従順度で混ぜる
    const grip = p.flick > 0 ? 0.004 : (0.02 + p.ob * 0.16);
    const tx = fx * p.sp * g, ty = fy * p.sp * g;
    p.vx = lerp(p.vx, tx, grip);
    p.vy = lerp(p.vy, ty, grip);

    // 逸脱個体はさらに自分の方へそれていく
    if (p.stray) {
      p.vx += (noise(p.x * 0.004, p.y * 0.004, t + 50) - 0.5) * 0.55;
      p.vy += (noise(p.x * 0.004, p.y * 0.004, t + 90) - 0.5) * 0.55;
    }

    const px = p.x, py = p.y;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;

    // 熱：最も密度が高い時間帯の、中心付近にだけ橙が差す
    const dc = dist(p.x, p.y, width * 0.5, height * 0.47);
    const hot = constrain(1 - dc / (min(width, height) * 0.16), 0, 1)
              * constrain(intensity * 1.4 - 0.5, 0, 1) * p.heat;

    const c = [
      lerp(INK[0], HEAT[0], hot),
      lerp(INK[1], HEAT[1], hot),
      lerp(INK[2], HEAT[2], hot)
    ];

    // 描線は端ほどかすれる。刷毛の絵の具が尽きるように
    // 速いところは細く薄く、淀むところは太く濃く。刷毛の圧に近い
    const spd = Math.hypot(p.vx, p.vy);
    const press = constrain(map(spd, 0.3, 3.2, 1.5, 0.35), 0.3, 1.6);
    const fade = pow(p.life, 1.6);
    trail.stroke(c[0], c[1], c[2], 190 * fade * (0.55 + press * 0.45));
    trail.strokeWeight(p.w * (0.35 + fade) * press);
    trail.line(px, py, p.x, p.y);

    // 痕跡層：通った跡をごく薄く焼きつける。消えた後に残る本体
    if (frameCount % 2 === 0) {
      residue.noStroke();
      residue.fill(c[0], c[1], c[2], 3.2 * fade);
      residue.ellipse(p.x, p.y, 2.2 + p.w * 2.4);
    }

    if (p.life <= 0 || p.x < -60 || p.x > width + 60 || p.y < -60 || p.y > height + 60) {
      particles.splice(i, 1);
    }
  }

  // 痕跡は長く留まるが、やがて消える。
  // ほどけ始めてから徐々に褪せ、サイクルの終わりには何も残らない
  if (frameCount % 12 === 0) {
    let f = 0.35;                                   // 満ちている間はほぼ残る
    if (phase > 0.55) f += pow((phase - 0.55) / 0.45, 2.0) * 7.5;
    residue.noStroke();
    residue.fill(BG[0], BG[1], BG[2], f);
    residue.rect(0, 0, width, height);
  }

  background(BG);
  blendMode(ADD);
  image(residue, 0, 0);
  image(trail, 0, 0);
  blendMode(BLEND);

  if (showHud) hud(intensity);
}

function hud(intensity) {
  noStroke();
  fill(150, 165, 200, 130);
  textSize(11);
  textAlign(LEFT, TOP);
  const stage = phase < 0.35 ? 'rising'
              : phase < 0.55 ? 'full'
              : phase < 0.80 ? 'unraveling'
              : 'residue';
  text(
    `${stage}   ${nf(phase * 100, 2, 0)}%\n` +
    `strays ${nf(STRAY_RATIO * 100, 2, 0)}%   particles ${particles.length}\n` +
    `[ / ]  strays -/+      c  clear residue\n` +
    `h  hide this      s  save frame`,
    14, 14
  );
}

function keyPressed() {
  if (key === '[') STRAY_RATIO = max(0, STRAY_RATIO - 0.02);
  if (key === ']') STRAY_RATIO = min(1, STRAY_RATIO + 0.02);
  if (key === 'c' || key === 'C') { residue.clear(); trail.clear(); particles = []; }
  if (key === 'h' || key === 'H') showHud = !showHud;
  if (key === 's' || key === 'S') saveGif(`mySketch-${new Date().getTime()}`, 15);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  trail   = createGraphics(width, height);
  residue = createGraphics(width, height);
  trail.pixelDensity(1);
  residue.pixelDensity(1);
}
