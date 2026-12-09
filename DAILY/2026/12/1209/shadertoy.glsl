// ---------------------------------------------------------------
//  storm warden
//
//  An original guardian of the sea, half bird, half dragon, beating its
//  great wings over a stormy night ocean. Moonlight only catches its
//  outline; when lightning strikes, its silver body flashes into view.
//  Flat, posterized layers give a paper-cut look.
//
//  Drag vertically to set how high it flies.
// ---------------------------------------------------------------

// ---- Settings -------------------------------------------------
#define BEAT_SECONDS    3.2   // one slow wingbeat
#define FLAP_ANGLE      0.95  // how far the wings swing up / down (radians)
#define VIEW_TILT       0.42  // we see it slightly from above (radians)
#define FLASH_EVERY     5.5   // average seconds between lightning strikes
#define FLY_SPEED       1.0   // how fast it rushes along (the sea and clouds stream past)
#define RAIN            1.0   // rain amount (0 = none)
// ----------------------------------------------------------------

#define HORIZON 0.34
// Loops start at ZERO (always 0, but unknown to the compiler) so they are not
// unrolled, and every drawing function has a single call site: short compile time.
#define ZERO min(iFrame, 0)

// palette
const vec3 SKY_TOP  = vec3(0.025, 0.035, 0.070);
const vec3 SKY_LOW  = vec3(0.120, 0.150, 0.215);
const vec3 MOON     = vec3(0.930, 0.950, 0.880);
const vec3 SEA_DEEP = vec3(0.015, 0.030, 0.050);
const vec3 SEA_MID  = vec3(0.045, 0.085, 0.115);
const vec3 SEA_HI   = vec3(0.110, 0.170, 0.210);
const vec3 FOAM     = vec3(0.720, 0.800, 0.830);
const vec3 BODY     = vec3(0.360, 0.410, 0.500);  // the warden by moonlight (pale silver-blue)
const vec3 SILVER   = vec3(0.820, 0.860, 0.920);  // the warden lit by lightning
const vec3 RIM      = vec3(0.780, 0.840, 0.900);  // moonlit outline
const vec3 EYE      = vec3(1.000, 0.780, 0.350);
const vec3 BOLT     = vec3(0.780, 0.830, 1.000);

float uTime, aspect, px;
float uFlash;      // lightning brightness, 0..1
float uBoltX;      // x of the current bolt
float uBoltSeed;
float uBoltOn;     // 1 while the bolt itself is visible
vec2  uPos;        // the warden's position (screen units)
float uS;          // the warden's size
float uPitch;
vec2  gWingA[16];  // wing feathers (far 0-7, near 8-15): base ...
vec2  gWingB[16];  // ... and tip, in body units
vec2  gWingP[32];  // wing outlines (far 0-15, near 16-31)
vec2  gTail[24];   // three tail streamers, 8 points each
vec2  gCrest[6];   // two crest plumes, 3 points each

// ---- noise ----------------------------------------------------
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise2(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}

const mat2 ROT2 = mat2(0.80, 0.60, -0.60, 0.80);

float fbm(vec2 p, int oct) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = ZERO; i < oct; i++) {
    s += a * noise2(p);
    w += a;
    p = ROT2 * p * 2.03;
    a *= 0.5;
  }
  return s / w;
}

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}

// ---- Shapes ---------------------------------------------------
float sdCap(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

// The same, also giving how far along a -> b the nearest point is (0..1)
float sdCapH(vec2 p, vec2 a, vec2 b, float ra, float rb, out float h) {
  vec2 pa = p - a, ba = b - a;
  h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

// ---- Sky ------------------------------------------------------
vec2 moonPos() { return vec2(0.80 * aspect, 0.80); }

// x of the jagged bolt at height y
float boltX(float y) {
  return uBoltX + (noise2(vec2(y * 5.0, uBoltSeed)) - 0.5) * 0.28
                + (noise2(vec2(y * 22.0, uBoltSeed + 3.0)) - 0.5) * 0.07
                + (noise2(vec2(y * 90.0, uBoltSeed + 7.0)) - 0.5) * 0.015;
}

// A soft wedge of moonlight falling from the cloud gap onto the sea
vec3 moonShaft(vec2 p) {
  vec2 mp = moonPos();
  float y = mp.y - p.y;
  if (y < 0.0) return vec3(0.0);
  float w = 0.05 + y * 0.35;
  float wedge = exp(-pow((p.x - mp.x + y * 0.08) / w, 2.0));
  float streaks = 0.75 + 0.25 * noise2(vec2((p.x - mp.x) / w * 6.0, 0.0) + uTime * 0.05);
  return MOON * 0.07 * wedge * streaks * smoothstep(0.0, 0.15, y);
}

vec3 sky(vec2 p) {
  float h = clamp((p.y - HORIZON) / (1.0 - HORIZON), 0.0, 1.0);
  vec3 col = mix(SKY_LOW, SKY_TOP, pow(h, 0.7));

  // moon with a halo
  vec2 mp = moonPos();
  float md = length(p - mp);
  col += MOON * 0.18 * exp(-md * 7.0);
  col = mix(col, MOON, smoothstep(0.062 + px, 0.062 - px, md));

  // storm clouds: three posterized layers, far (light, hazy) to near (dark).
  // They thin out around the moon, and light up from inside when lightning strikes.
  float gap = exp(-pow(md / 0.22, 2.0));
  for (int i = ZERO; i < 3; i++) {
    float fi = float(i);
    float sc = 0.8 + fi * 0.6;
    vec2 c = vec2(p.x * sc + uTime * (0.03 + fi * 0.05) * FLY_SPEED * sc + fi * 7.3, p.y * sc * 2.0 + fi * 3.1);
    float n = fbm(c, 4);
    float dens = n + 0.06 - fi * 0.05 + (1.0 - h) * 0.12 - gap * (0.45 - fi * 0.08);
    float m = smoothstep(0.50, 0.505 + px * 4.0, dens);
    vec3 tone = mix(vec3(0.20, 0.24, 0.32), vec3(0.055, 0.07, 0.11), fi / 2.0);
    // moonlit fringe on the cloud edges near the moon
    float fringe = (1.0 - smoothstep(0.50, 0.56, dens)) * exp(-md * 3.0);
    tone = mix(tone, mix(tone, MOON, 0.55), fringe);
    // lightning lights the clouds, most strongly around the bolt
    float near = exp(-abs(p.x - uBoltX) * 3.0);
    tone += BOLT * uFlash * (0.10 + 0.35 * near) * (1.0 - fi * 0.25) * (0.6 + 0.8 * (n - 0.45));
    col = mix(col, tone, m);
  }

  // the bolt
  if (uBoltOn > 0.0 && p.y > HORIZON) {
    float d = abs(p.x - boltX(p.y));
    float fork = abs(p.x - (boltX(p.y) + (0.9 - p.y) * 0.35)) + step(0.75, p.y) * 9.0
               + step(p.y, 0.52) * 9.0;   // a short side fork
    d = min(d, fork * 1.4);
    col += BOLT * uBoltOn * (smoothstep(0.0035, 0.0, d) + 0.35 * exp(-d / 0.03));
  }
  col += BOLT * uFlash * 0.12;
  col += moonShaft(p);
  return col;
}

// ---- Sea ------------------------------------------------------
// The open sea toward the horizon: perspective ridged waves, moon glitter
vec3 farSea(vec2 p) {
  float dz = HORIZON - p.y;
  float z = 0.05 / max(dz, 0.002);
  vec2 u = vec2((p.x - 0.5 * aspect) * z, z);
  float n = fbm(vec2((u.x + uTime * 0.25 * FLY_SPEED) * 1.6, u.y * 1.1 - uTime * 0.08), 4);
  float ridge = 1.0 - abs(n * 2.0 - 1.0);
  vec3 col = SEA_DEEP;
  col = mix(col, SEA_MID, step(0.55, ridge));
  col = mix(col, SEA_HI, step(0.80, ridge) * smoothstep(0.0, 0.1, dz));
  col = mix(col, FOAM * 0.8, step(0.95, ridge) * smoothstep(0.02, 0.15, dz) * 0.7);
  // moonlight glitter on the water below the moon
  vec2 mp = moonPos();
  float w = 0.04 + dz * 0.6;
  float column = exp(-pow((p.x - mp.x + dz * 0.1) / w, 2.0)) * smoothstep(0.004, 0.04, dz);
  float glit = step(0.74, noise2(vec2(p.x / (0.004 + dz * 0.06), p.y / (0.0015 + dz * 0.012) - uTime * 3.0)));
  col = mix(col, MOON * 0.85, glit * column * 0.75);
  col += moonShaft(p) * 0.8;
  // haze at the horizon, and the flash on the water
  col = mix(col, SKY_LOW, exp(-dz * 40.0) * 0.8);
  col += BOLT * uFlash * (0.08 + 0.25 * exp(-abs(p.x - uBoltX) * 4.0) * exp(-dz * 6.0));
  return col;
}

// A swell line: rolling waves with pointed crests. The whole pattern streams
// to the left at flow (screen units per second): faster for nearer swells.
float swellTop(float xs, float base, float amp, float freq, float seed) {
  float ph = xs * freq + seed + uTime * 0.7;   // the waves also roll on their own a little
  float w = 1.0 - pow(abs(sin(ph * 0.5 + 0.35 * sin(ph * 0.31 + seed))), 0.6);
  float var = 0.55 + 0.45 * noise2(vec2(xs * freq * 0.15, seed));
  return base + amp * w * var + (fbm(vec2(xs * freq * 2.0, seed), 3) - 0.5) * amp * 0.25;
}

void swell(inout vec3 col, vec2 p, float base, float amp, float freq, float flow, float seed, float near) {
  float xs = p.x + uTime * flow * FLY_SPEED;   // position on the moving water
  float top = swellTop(xs, base, amp, freq, seed);
  float d = top - p.y;
  float crest = smoothstep(0.55, 0.95, (top - base) / amp);
  // spray: droplets torn off the crests, streaking back
  if (d < 0.0 && d > -amp * 0.8) {
    vec2 g = vec2((xs + uTime * 0.3) * 90.0, (p.y + uTime * 0.05) * 160.0);
    float h = hash12(floor(g) + seed);
    vec2 f = fract(g) - 0.5;
    float drop = step(0.92, h) * smoothstep(0.12, 0.0, abs(f.y)) * smoothstep(0.5, 0.2, abs(f.x));
    col = mix(col, FOAM, drop * smoothstep(0.75, 1.0, (top - base) / amp) * smoothstep(-amp * 0.8, 0.0, d) * 0.8);
  }
  if (d < -px) return;
  float a = smoothstep(-px, px, d);
  // one solid body of water: lighter toward the top, in two flat tones split at a
  // wobbly height (not following the crest outline, so nothing seems to show through)
  float hgt = (p.y - base) / amp + (noise2(vec2(xs * 6.0, p.y * 3.0 + seed)) - 0.5) * 0.35;
  vec3 c = near > 0.5 ? mix(SEA_DEEP * 0.8, SEA_MID * 0.7, step(0.2, hgt))
                      : mix(SEA_MID * 0.75, SEA_MID * 1.15, step(0.25, hgt));
  // foam cap along the crest, and foam streaks on the upper face
  float streak = fbm(vec2(xs * 9.0, p.y * 40.0) + seed, 3);
  float foam = step(d, amp * (0.05 + 0.10 * crest)) + step(0.68, streak) * step(0.3, hgt) * crest;
  c = mix(c, FOAM * mix(0.7, 1.0, near), clamp(foam, 0.0, 1.0) * 0.9);
  // the moon path continues on the swell faces
  vec2 mp = moonPos();
  float column = exp(-pow((p.x - mp.x + 0.03) / (0.10 + near * 0.08), 2.0));
  float glit = step(0.74, noise2(vec2(xs * 45.0, p.y * 160.0 + seed)));
  c = mix(c, MOON * 0.8, glit * column * step(amp * 0.12, d) * 0.6);
  c += BOLT * uFlash * 0.15;
  col = mix(col, c, a);
}

// ---- The warden -----------------------------------------------
// Body units: about 1 = tail base to snout, facing right.
// Wing parts: (u along the wing, v back toward the tail) base, tip; radii.
void wingPart(int i, out vec4 ab, out vec2 r) {
  // leading edge: shoulder -> wrist, then the outermost primary to the tip
  if      (i == 0) { ab = vec4(0.00, 0.00, 0.42, 0.00); r = vec2(0.065, 0.048); }
  else if (i == 1) { ab = vec4(0.40, 0.00, 0.92, 0.08); r = vec2(0.050, 0.030); }
  // primaries spread from the wrist
  else if (i == 2) { ab = vec4(0.42, 0.03, 0.87, 0.18); r = vec2(0.048, 0.030); }
  else if (i == 3) { ab = vec4(0.41, 0.05, 0.78, 0.28); r = vec2(0.050, 0.030); }
  else if (i == 4) { ab = vec4(0.39, 0.06, 0.65, 0.35); r = vec2(0.052, 0.030); }
  // secondaries hang back along the arm
  else if (i == 5) { ab = vec4(0.31, 0.03, 0.42, 0.38); r = vec2(0.054, 0.030); }
  else if (i == 6) { ab = vec4(0.19, 0.03, 0.25, 0.40); r = vec2(0.056, 0.032); }
  else             { ab = vec4(0.07, 0.03, 0.08, 0.38); r = vec2(0.058, 0.034); }
}

// Outline of the wing (u, v) for vertex j (0..15): shoulder, wrist, then the
// feather tips from the wingtip inward with a notch between each pair, then
// the trailing edge back at the body
vec2 wingOutline(int j) {
  if (j == 0) return vec2(0.0, 0.0);
  if (j == 1) return vec2(0.42, 0.0);
  if (j == 15) return vec2(0.0, 0.33);
  int k = j - 2;             // 0..12
  int f = k / 2 + 1;         // feather 1..7
  vec4 ab; vec2 r;
  wingPart(f, ab, r);
  if (k % 2 == 0) return ab.zw;
  vec4 nb; vec2 nr;
  wingPart(f + 1, nb, nr);
  // notch: between the two tips, pulled a little toward their bases
  return mix((ab.zw + nb.zw) * 0.5, (ab.xy + nb.xy) * 0.5, 0.16);
}

// Body, neck and head as capsules: a, b, radii
void bodyPart(int i, out vec4 ab, out vec2 r) {
  if      (i == 0) { ab = vec4(-0.30, 0.00, 0.12, 0.04); r = vec2(0.105, 0.085); }  // body
  else if (i == 1) { ab = vec4(0.10, 0.05, 0.22, 0.11);  r = vec2(0.075, 0.060); }  // neck
  else if (i == 2) { ab = vec4(0.22, 0.11, 0.30, 0.20);  r = vec2(0.060, 0.050); }
  else if (i == 3) { ab = vec4(0.30, 0.20, 0.37, 0.26);  r = vec2(0.050, 0.044); }
  else if (i == 4) { ab = vec4(0.36, 0.27, 0.50, 0.245); r = vec2(0.048, 0.017); }  // head, snout
  else             { ab = vec4(0.50, 0.245, 0.535, 0.228); r = vec2(0.017, 0.007); }
}

// Distance to one group of parts: 0 = far wing, 1 = everything else.
// edge = distance to the nearest part outline (for the feather lines).
float wardenSDF(vec2 q, int group, out float edge) {
  float d = 1e9;
  edge = 1e9;
  // wing(s): backing polygon (shoulder, feather tips with notches between)
  for (int w = ZERO; w < 2; w++) {
    if ((group == 0) != (w == 0)) continue;
    int o = w * 8;
    float bd = 1e9, bs = 1.0;
    vec2 prev = gWingP[w * 16 + 15];
    for (int j = 0; j < 16; j++) {
      vec2 v = gWingP[w * 16 + j];
      vec2 e = prev - v, wv = q - v;
      vec2 b = wv - e * clamp(dot(wv, e) / dot(e, e), 0.0, 1.0);
      bd = min(bd, dot(b, b));
      bvec3 c = bvec3(q.y >= v.y, q.y < prev.y, e.x * wv.y > e.y * wv.x);
      if (all(c) || all(not(c))) bs = -bs;
      prev = v;
    }
    d = min(d, bs * sqrt(bd));
    for (int i = 0; i < 8; i++) {
      vec4 ab; vec2 r;
      wingPart(i, ab, r);
      float h;
      float di = sdCapH(q, gWingA[o + i], gWingB[o + i], r.x, r.y, h);
      d = min(d, di);
      if (i > 0) edge = min(edge, abs(di) + (1.0 - smoothstep(0.5, 0.7, h)) * 0.05);
    }
  }
  if (group == 1) {
    for (int i = ZERO; i < 6; i++) {
      vec4 ab; vec2 r;
      bodyPart(i, ab, r);
      float di = sdCap(q, ab.xy, ab.zw, r.x, r.y);
      d = min(d, di);
    }
    // crest plumes
    for (int k = ZERO; k < 2; k++) {
      d = min(d, sdCap(q, gCrest[k * 3], gCrest[k * 3 + 1], 0.022 - float(k) * 0.004, 0.011));
      d = min(d, sdCap(q, gCrest[k * 3 + 1], gCrest[k * 3 + 2], 0.011, 0.002));
    }
    // tail streamers
    for (int k = ZERO; k < 3; k++) {
      for (int i = 0; i < 7; i++) {
        float s0 = float(i) / 7.0, s1 = float(i + 1) / 7.0;
        float di = sdCap(q, gTail[k * 8 + i], gTail[k * 8 + i + 1],
                         mix(0.060, 0.004, s0), mix(0.060, 0.004, s1));
        d = min(d, di);
      }
    }
  }
  return d;
}

void drawWarden(inout vec3 col, vec2 p) {
  vec2 q = rot(-uPitch) * ((p - uPos) / uS);
  if (length(q - vec2(-0.1, 0.1)) > 1.6) return;
  float aa = px / uS;
  vec2 L = rot(-uPitch) * normalize(moonPos() - uPos);
  for (int g = ZERO; g < 2; g++) {
    // j = 0: the shape; j = 1: nudged toward the moon, for the moonlit rim
    float d = 0.0, edge = 0.0, rimD = 0.0;
    for (int j = 0; j < 2; j++) {
      float e;
      float dj = wardenSDF(q + L * (j == 0 ? 0.0 : 0.014), g, e);
      if (j == 0) {
        d = dj; edge = e;
        if (d > aa * 2.0) break;
      } else rimD = dj;
    }
    if (d > aa * 2.0) continue;
    float a = smoothstep(aa, -aa, d);
    // in silhouette it is dark (the far wing a little hazier); lightning shows its silver body
    // pale silver-blue by moonlight (the far wing in shadow), white silver in the flash;
    // brighter toward the moon, darker away from it
    vec3 base = g == 0 ? BODY * 0.55 : BODY;
    float side = clamp(dot(q - vec2(0.0, 0.05), L) * 1.2 + 0.5, 0.0, 1.0);
    vec3 c = base * (0.7 + 0.45 * side);
    c = mix(c, (g == 0 ? SILVER * 0.7 : SILVER) * (0.85 + 0.15 * side), uFlash);
    // feather lines along the trailing part of each feather
    float line = smoothstep(aa * 1.5, 0.0, edge) * step(d, -aa);
    c = mix(c, c * 0.62, line * 0.8);
    // moonlit rim on the edges facing the moon
    float rim = step(0.0, rimD) * step(d, 0.0);
    c = mix(c, RIM, rim * (g == 0 ? 0.3 : 0.6) * (1.0 - 0.6 * uFlash));
    col = mix(col, c, a);
  }
  // glowing eye
  float ed = length(q - vec2(0.43, 0.268));
  col = mix(col, EYE, smoothstep(0.016 + aa, 0.016 - aa, ed));
  col += EYE * 0.45 * exp(-ed / 0.04) * (1.0 - 0.5 * uFlash);
}

// ---- Rain -----------------------------------------------------
void rain(inout vec3 col, vec2 p) {
  for (int i = ZERO; i < 2; i++) {
    float fi = float(i);
    float sc = 26.0 + fi * 22.0;
    vec2 r = p * sc;
    r.x += r.y * 0.55;                     // slanted by the head wind
    r.x += uTime * sc * 0.9 * FLY_SPEED;
    r.y += uTime * (26.0 + fi * 18.0);
    float cx = floor(r.x);
    float h = hash12(vec2(cx, fi * 13.0));
    float y = fract(r.y * 0.045 + h);
    float drop = step(y, 0.12) * smoothstep(0.08, 0.0, abs(fract(r.x) - 0.5) - 0.02);
    col = mix(col, mix(SKY_LOW * 2.2, BOLT, uFlash * 0.6), drop * (0.18 + fi * 0.08) * RAIN);
  }
}

// ---- Setup (time only) ----------------------------------------
bool dragged() { return length(iMouse.xy - abs(iMouse.zw)) > 4.0; }

void setScene(float t) {
  // lightning: one strike per period at a random moment, flickering twice
  float k = floor(t / FLASH_EVERY);
  float lt = t - k * FLASH_EVERY - hash12(vec2(k, 5.0)) * (FLASH_EVERY - 1.0);
  uFlash = 0.0;
  uBoltOn = 0.0;
  if (lt > 0.0 && lt < 1.2) {
    uFlash = exp(-lt * 9.0) + 0.7 * step(0.16, lt) * exp(-(lt - 0.16) * 6.0);
    uBoltOn = step(lt, 0.10) + step(0.16, lt) * step(lt, 0.28);
  }
  uFlash = clamp(uFlash, 0.0, 1.0);
  uBoltX = (0.15 + 0.7 * hash12(vec2(k, 1.0))) * aspect;
  uBoltSeed = k * 3.7;

  // where it flies
  uS = min(0.31, 0.52 * aspect);
  float ph = t / BEAT_SECONDS * 6.2831853;
  float y = dragged() ? mix(0.48, 0.72, clamp(iMouse.y / iResolution.y, 0.0, 1.0))
                      : 0.58 + 0.035 * sin(t * 0.17) + 0.015 * sin(t * 0.41);
  uPos = vec2((0.40 + 0.02 * sin(t * 0.13)) * aspect, y - 0.04 * uS * cos(ph));  // rises on each downstroke
  uPitch = 0.05 * sin(ph - 0.8) + 0.04 * cos(t * 0.17);

  // wings: each swings about the body's long axis; seen a little from above.
  // On the upstroke the wing folds a little and the hand sweeps back; the
  // tip bends behind the beat, like a flexible wing.
  float ang = 0.25 + FLAP_ANGLE * sin(ph + 0.45 * sin(ph));   // quicker downstroke
  float up = max(cos(ph), 0.0);                                // 1 at mid upstroke
  float fold = 1.0 - 0.15 * up;
  float sweep = 0.22 * up;
  float bend = -0.10 * sin(ph);                                // tip lags the beat
  float cv = cos(VIEW_TILT), sv = sin(VIEW_TILT);
  for (int w = ZERO; w < 2; w++) {
    float side = w == 0 ? -1.0 : 1.0;
    vec2 shoulder = vec2(0.02, 0.07 - sv * 0.07 * side);
    vec2 span = vec2(-0.08, cv * sin(ang) - sv * side * cos(ang)) * fold;
    for (int j = 0; j < 24; j++) {
      // j < 8: feather bases, < 16: feather tips, else: outline points
      vec2 uv;
      if (j < 16) {
        vec4 ab; vec2 r;
        wingPart(j % 8, ab, r);
        uv = j < 8 ? ab.xy : ab.zw;
      }
      vec2 o = j < 16 ? uv : vec2(0.0);
      if (j >= 16) {
        // two outline points per step (16 in all)
        vec2 a0 = wingOutline((j - 16) * 2), a1 = wingOutline((j - 16) * 2 + 1);
        vec2 P0 = shoulder + span * a0.x - vec2(a0.y + sweep * smoothstep(0.4, 1.0, a0.x), 0.0)
                + vec2(0.0, bend * a0.x * a0.x);
        vec2 P1 = shoulder + span * a1.x - vec2(a1.y + sweep * smoothstep(0.4, 1.0, a1.x), 0.0)
                + vec2(0.0, bend * a1.x * a1.x);
        gWingP[w * 16 + (j - 16) * 2] = P0;
        gWingP[w * 16 + (j - 16) * 2 + 1] = P1;
        continue;
      }
      vec2 P = shoulder + span * o.x - vec2(o.y + sweep * smoothstep(0.4, 1.0, o.x), 0.0)
             + vec2(0.0, bend * o.x * o.x);
      if (j < 8) gWingA[w * 8 + j] = P; else gWingB[w * 8 + j - 8] = P;
    }
  }

  // crest plumes stream back in the wind
  for (int c = ZERO; c < 2; c++) {
    float fc = float(c);
    float wv = sin(t * 3.1 + fc * 1.3) * 0.015;
    gCrest[c * 3]     = vec2(0.37 - fc * 0.01, 0.29 - fc * 0.02);
    gCrest[c * 3 + 1] = vec2(0.24, 0.37 - fc * 0.05 + wv);
    gCrest[c * 3 + 2] = vec2(0.09, 0.41 - fc * 0.08 + wv * 2.5);
  }

  // tail streamers: a wave runs down them
  for (int s = ZERO; s < 3; s++) {
    float fs = float(s);
    for (int i = 0; i < 8; i++) {
      float u = float(i) / 7.0;
      float yy = 0.02 - fs * 0.035 - 0.05 * u
               + 0.07 * pow(u, 1.2) * sin(t * 1.9 - u * 4.2 + fs * 1.1);
      gTail[s * 8 + i] = vec2(-0.28 - (0.95 - fs * 0.15) * u, yy);
    }
  }
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  uTime = iTime;
  aspect = iResolution.x / iResolution.y;
  px = 1.0 / iResolution.y;
  vec2 p = fragCoord / iResolution.y;
  setScene(uTime);

  vec3 col = p.y > HORIZON ? sky(p) : farSea(p);

  // a mid swell, the warden, then the near swell in front of its lower wing
  for (int i = ZERO; i < 2; i++) {
    if (i == 1) drawWarden(col, p);
    swell(col, p, i == 0 ? 0.21 : 0.00, i == 0 ? 0.09 : 0.20, i == 0 ? 7.0 : 3.6,
          i == 0 ? 0.55 : 1.4, i == 0 ? 3.0 : 11.0, float(i));
  }
  rain(col, p);

  // grain and vignette
  col *= 0.97 + 0.03 * hash12(fragCoord);
  col += (hash12(fragCoord + 7.0) - 0.5) / 255.0;
  vec2 uv = fragCoord / iResolution.xy;
  col *= 0.75 + 0.25 * pow(16.0 * uv.x * uv.y * (1.0 - uv.x) * (1.0 - uv.y), 0.3);
  fragColor = vec4(col, 1.0);
}
