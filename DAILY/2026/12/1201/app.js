// ---------------------------------------------------------------
//  field and strays  ――  構造と粒子のあいだ
//
//  画面には二種類の領域がある。
//  流れる領域では粒子は柔らかい軌跡を引き、
//  構造の領域では進行方向が直角に固定され、硬い断片を置いていく。
//  境界は滑らかにつながらない。そこで粒子は折れる。
// ---------------------------------------------------------------

let STRAY_RATIO   = 0.15;   // 場から外れる個体の割合
let STRUCT_LEVEL  = 0.63;   // 構造領域の広さ（小さいほど構造が増える）
let FIELD_SCALE   = 0.0016;
let FIELD_DRIFT   = 0.00012;
let CYCLE_FRAMES  = 2400;
let MAX_PARTICLES = 2400;

const BG    = [8, 9, 20];
const INK   = [198, 214, 255];
const SHARD = [126, 164, 170];   // 断片。わずかに冷たい
const HEAT  = [255, 138, 72];

let trail, residue, frag;
let particles = [];
let phase = 0, showHud = true;

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  makeLayers();
  background(BG);
}

function makeLayers() {
  trail   = createGraphics(width, height);
  residue = createGraphics(width, height);
  frag    = createGraphics(width, height);
  [trail, residue, frag].forEach(g => { g.pixelDensity(1); g.clear(); });
}

// 領域判定。境界は補間しない。ここが硬さの出どころ。
// 縦横に細長い帯になるようノイズを歪め、塊にならないようにする
function isStructured(x, y, t) {
  const n = noise(x * 0.0045, y * 0.0013, t * 0.35 + 900);
  const m = noise(x * 0.0011, y * 0.0052, t * 0.28 + 310);
  return max(n, m) > STRUCT_LEVEL;
}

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
  vx += ax + bx; vy += ay + by;

  const cx = width * 0.5 + p.ox, cy = height * 0.47 + p.oy;
  vx += (cx - x) * p.pull;
  vy += (cy - y) * p.pull;

  const m = Math.hypot(vx, vy) || 1;
  vx /= m; vy /= m;

  // 構造領域：方向を直角に丸める。曲線が消え、横棒と縦棒だけになる
  if (p.inStruct) {
    if (Math.abs(vx) > Math.abs(vy)) { vx = Math.sign(vx); vy = 0; }
    else                             { vy = Math.sign(vy); vx = 0; }
  }
  return [vx, vy];
}

function spawn(intensity) {
  const a = random(TWO_PI);
  const r = random(1) ** 2 * min(width, height) * 0.22;
  const isStray = random() < STRAY_RATIO;
  particles.push({
    x: width * 0.5 + cos(a) * r,
    y: height * 0.40 + sin(a) * r * 0.75,
    vx: 0, vy: 0,
    ob: isStray ? random(0.02, 0.22) : random(0.80, 0.99),
    stray: isStray,
    sp: isStray ? random(1.3, 2.6) : random(0.7, 1.5),
    life: 1,
    decay: random(0.0018, 0.005) / (0.5 + intensity),
    w: isStray ? random(0.5, 1.4) : random(0.3, 0.9),
    heat: random(),
    ox: random(-1, 1) * width * 0.16,
    oy: random(-1, 1) * height * 0.13,
    pull: random(0.0002, 0.0016),
    gust: random(1000),
    gustRate: random(0.012, 0.045),
    flick: 0,
    inStruct: false,
    dropped: 0
  });
}

function draw() {
  phase = (frameCount % CYCLE_FRAMES) / CYCLE_FRAMES;

  let intensity;
  if (phase < 0.35)      intensity = pow(phase / 0.35, 1.7);
  else if (phase < 0.55) intensity = 1;
  else if (phase < 0.80) intensity = pow(1 - (phase - 0.55) / 0.25, 2.2);
  else                   intensity = 0;

  const emit = floor(intensity * 24);
  for (let i = 0; i < emit; i++) {
    if (particles.length < MAX_PARTICLES) spawn(intensity);
  }

  trail.noStroke();
  trail.fill(BG[0], BG[1], BG[2], 11);
  trail.rect(0, 0, width, height);

  const t = frameCount * FIELD_DRIFT;
  trail.strokeCap(ROUND);

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];

    // 領域の出入りを検出。またいだ瞬間に進路が折れる
    const nowStruct = isStructured(p.x, p.y, t);
    if (nowStruct !== p.inStruct) {
      p.inStruct = nowStruct;
      p.flick = floor(random(4, 14));
      const k = random(0.6, 1.8);
      p.vx *= k; p.vy *= k;
    }

    const [fx, fy] = fieldAt(p.x, p.y, t, p);

    p.gust += p.gustRate;
    const g = pow(noise(p.gust), 1.8) * 2.6 + 0.25;

    if (p.flick > 0) {
      p.flick--;
    } else if (random() < (p.stray ? 0.010 : 0.0035)) {
      const a = random(PI * 0.55, PI * 1.45) * (random() < 0.5 ? 1 : -1);
      const nx = p.vx * cos(a) - p.vy * sin(a);
      const ny = p.vx * sin(a) + p.vy * cos(a);
      p.vx = nx * 1.9; p.vy = ny * 1.9;
      p.flick = floor(random(6, 20));
    }

    // 構造の中では場に強く吸着する。ぶれずに直進する硬さが出る。
    // 同時に速く通り抜けさせ、一箇所に溜まらないようにする
    const grip = p.flick > 0 ? 0.004
               : p.inStruct ? 0.34
               : (0.02 + p.ob * 0.16);
    const boost = p.inStruct ? 2.1 : 1;
    const tx = fx * p.sp * g * boost, ty = fy * p.sp * g * boost;
    p.vx = lerp(p.vx, tx, grip);
    p.vy = lerp(p.vy, ty, grip);

    if (p.stray && !p.inStruct) {
      p.vx += (noise(p.x * 0.004, p.y * 0.004, t + 50) - 0.5) * 0.55;
      p.vy += (noise(p.x * 0.004, p.y * 0.004, t + 90) - 0.5) * 0.55;
    }

    const px = p.x, py = p.y;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;

    const dc = dist(p.x, p.y, width * 0.5, height * 0.47);
    const hot = constrain(1 - dc / (min(width, height) * 0.16), 0, 1)
              * constrain(intensity * 1.4 - 0.5, 0, 1) * p.heat;

    const c = [
      lerp(INK[0], HEAT[0], hot),
      lerp(INK[1], HEAT[1], hot),
      lerp(INK[2], HEAT[2], hot)
    ];

    const fade = pow(p.life, 1.6);

    if (p.inStruct) {
      // 構造領域：線ではなく、硬いエッジの平板を落としていく
      if (p.dropped-- <= 0) {
        p.dropped = floor(random(10, 34));
        const horiz = Math.abs(p.vx) > Math.abs(p.vy);
        const L = random(5, 46) * (0.4 + fade);
        const T = random(1, 4.5);
        frag.noStroke();
        frag.fill(
          lerp(SHARD[0], c[0], hot * 0.9 + 0.18),
          lerp(SHARD[1], c[1], hot * 0.9 + 0.18),
          lerp(SHARD[2], c[2], hot * 0.9 + 0.18),
          random(9, 30) * fade
        );
        frag.rect(
          p.x - (horiz ? L : T) / 2,
          p.y - (horiz ? T : L) / 2,
          horiz ? L : T,
          horiz ? T : L
        );
      }
      // 平板のあいだをつなぐ細い直線
      trail.stroke(c[0], c[1], c[2], 90 * fade);
      trail.strokeWeight(0.6);
      trail.line(px, py, p.x, p.y);

    } else {
      // 流れる領域：速いところは細く薄く、淀むところは太く濃く
      const spd = Math.hypot(p.vx, p.vy);
      const press = constrain(map(spd, 0.3, 3.2, 1.5, 0.35), 0.3, 1.6);
      trail.stroke(c[0], c[1], c[2], 190 * fade * (0.55 + press * 0.45));
      trail.strokeWeight(p.w * (0.35 + fade) * press);
      trail.line(px, py, p.x, p.y);

      if (frameCount % 2 === 0) {
        residue.noStroke();
        residue.fill(c[0], c[1], c[2], 3.0 * fade);
        residue.ellipse(p.x, p.y, 2.2 + p.w * 2.4);
      }
    }

    if (p.life <= 0 || p.x < -60 || p.x > width + 60 || p.y < -60 || p.y > height + 60) {
      particles.splice(i, 1);
    }
  }

  // 痕跡と断片は長く留まり、サイクルの終わりに消えきる
  if (frameCount % 12 === 0) {
    let f = 0.35;
    if (phase > 0.55) f += pow((phase - 0.55) / 0.45, 2.0) * 7.5;
    residue.noStroke();
    residue.fill(BG[0], BG[1], BG[2], f);
    residue.rect(0, 0, width, height);

    let ff = 1.6;
    if (phase > 0.60) ff += pow((phase - 0.60) / 0.40, 2.2) * 7.0;
    frag.noStroke();
    frag.fill(BG[0], BG[1], BG[2], ff);
    frag.rect(0, 0, width, height);
  }

  background(BG);
  blendMode(ADD);
  image(residue, 0, 0);
  image(trail, 0, 0);
  blendMode(BLEND);
  image(frag, 0, 0);     // 断片は加算しない。硬さを保つため

  if (showHud) hud();
}

function hud() {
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
    `strays ${nf(STRAY_RATIO * 100, 2, 0)}%   ` +
    `structure ${nf((1 - STRUCT_LEVEL) * 100, 2, 0)}   ` +
    `particles ${particles.length}\n` +
    `[ / ]  strays      - / =  structure\n` +
    `c clear    h hide    s save`,
    14, 14
  );
}

function keyPressed() {
  if (key === '[') STRAY_RATIO = max(0, STRAY_RATIO - 0.02);
  if (key === ']') STRAY_RATIO = min(1, STRAY_RATIO + 0.02);
  if (key === '-') STRUCT_LEVEL = min(0.95, STRUCT_LEVEL + 0.03);
  if (key === '=') STRUCT_LEVEL = max(0.15, STRUCT_LEVEL - 0.03);
  if (key === 'c' || key === 'C') { makeLayers(); particles = []; }
  if (key === 'h' || key === 'H') showHud = !showHud;
  if (key === 's' || key === 'S') saveCanvas('field_and_strays', 'png');
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  makeLayers();
}
