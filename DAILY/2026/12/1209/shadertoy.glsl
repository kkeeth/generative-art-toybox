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
const vec3 VANE_IN  = vec3(0.780, 0.820, 0.890);  // inner vane of a feather (light silver)
const vec3 VANE_OUT = vec3(0.420, 0.490, 0.610);  // outer vane of the wingtip feathers (steel)
const vec3 TIP      = vec3(0.110, 0.140, 0.210);  // dark band at the feather tips
const vec3 LINE     = vec3(0.420, 0.460, 0.540);  // soft grey lines between feathers
const vec3 BOLT     = vec3(0.780, 0.830, 1.000);

float uTime, aspect, px;
float uFlash;      // lightning brightness, 0..1
float uBoltX;      // x of the current bolt
float uBoltSeed;
float uBoltOn;     // 1 while the bolt itself is visible
vec2  uPos;        // the warden's position (screen units)
float uS;          // the warden's size
float uPitch;
vec2  gWingA[34];  // wing feathers (far 0-16, near 17-33): base ...
vec2  gWingB[34];  // ... and tip, in body units
vec2  gSpan[2];    // each wing's projected span direction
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
// Wing feathers: (u along the wing, v back toward the tail) base, tip; width.
// Drawn from the outermost primary inward, then the coverts and the leading edge on top.
void wingPart(int i, out vec4 ab, out float wd) {
  if (i < 6) {                        // secondaries hang back along the arm
    float fi = float(i);
    float u = 0.05 + fi * 0.072;
    ab = vec4(u, 0.02, u + 0.03 + fi * 0.025, 0.30 + fi * 0.03);   // shorter toward the body
    wd = 0.040;
  } else if (i < 12) {                // primaries fan out from the hand
    float k = float(i - 6);
    float th = radians(62.0 - k * 12.0);
    float len = 0.56 + k * 0.035;
    vec2 b = vec2(0.42 + k * 0.016, 0.03 - k * 0.005);
    ab = vec4(b, b + len * vec2(cos(th), sin(th)));
    wd = 0.034;
  } else if (i < 16) {                // coverts: a short row over the arm
    float k = float(i - 12);
    float u = 0.06 + k * 0.11;
    ab = vec4(u, 0.0, u + 0.05, 0.19);
    wd = 0.046;
  } else {                            // leading edge
    ab = vec4(0.0, 0.0, 0.50, 0.02);
    wd = 0.040;
  }
}

// A long feather blade from a to b: narrow at the base, full in the middle,
// rounded at the tip. h = how far along (0..1)
float sdFeather(vec2 p, vec2 a, vec2 b, float wd, out float h) {
  vec2 pa = p - a, ba = b - a;
  h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  float r = wd * (0.45 + 0.55 * smoothstep(0.0, 0.35, h)) * (1.0 - 0.35 * smoothstep(0.8, 1.0, h));
  return length(pa - ba * h) - r;
}

// Fill with a soft outline: a grey a little darker than the fill
void paint(inout vec3 col, float d, vec3 fill, float lw, float aa) {
  col = mix(col, mix(fill, LINE, 0.55) * 0.85, smoothstep(aa, -aa, d));
  col = mix(col, fill, smoothstep(aa, -aa, d + lw));
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// One wing. w = 0: the far wing (in shadow), 1: the near wing.
// The wingtip feathers are separate blades (fanned, with gaps); the rest of
// the wing is one solid piece laid over their bases.
void drawWing(inout vec3 col, vec2 q, int w, float aa, float lw, float lightSide) {
  float shade = (w == 0 ? 0.62 : 1.0) * (0.8 + 0.3 * lightSide);
  for (int pass = ZERO; pass < 7; pass++) {
    float d = 1e9;
    vec3 c;
    if (pass < 6) {
      // a wingtip feather, outermost first
      int i = 11 - pass;
      vec4 ab; float wd;
      wingPart(i, ab, wd);
      vec2 a = gWingA[w * 17 + i], b = gWingB[w * 17 + i];
      float h;
      d = sdFeather(q, a, b, wd, h);
      if (d > aa * 2.0) continue;
      // the leading vane a little darker, and a soft dark tip
      vec2 D = ab.zw - ab.xy;
      vec2 n = vec2(-D.y, D.x);
      vec2 N = gSpan[w] * n.x - vec2(n.y, 0.0);
      float inner = step(-0.25 * wd, -dot(q - a, normalize(N)));
      c = mix(VANE_OUT, VANE_IN, inner);
      c = mix(c, TIP, smoothstep(0.80, 0.86, h) * 0.7);
    } else {
      // the solid part: secondaries, coverts, leading edge and the primaries' bases
      for (int i = 0; i < 17; i++) {
        vec4 ab; float wd;
        wingPart(i, ab, wd);
        vec2 a = gWingA[w * 17 + i], b = gWingB[w * 17 + i];
        bool primary = i >= 6 && i < 12;
        float h;
        float di = sdFeather(q, a, primary ? mix(a, b, 0.40) : b, primary ? wd * 1.3 : wd, h);
        d = smin(d, di, 0.05);
      }
      if (d > aa * 2.0) continue;
      c = VANE_IN;
    }
    c *= shade;
    c = mix(c, SILVER * (w == 0 ? 0.75 : 1.0), uFlash * 0.85);
    paint(col, d, c, lw, aa);
  }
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

// Body, head, crest and tail streamers
float bodySDF(vec2 q) {
  float d = 1e9;
  for (int i = ZERO; i < 6; i++) {
    vec4 ab; vec2 r;
    bodyPart(i, ab, r);
    d = min(d, sdCap(q, ab.xy, ab.zw, r.x, r.y));
  }
  for (int k = ZERO; k < 2; k++) {
    d = min(d, sdCap(q, gCrest[k * 3], gCrest[k * 3 + 1], 0.022 - float(k) * 0.004, 0.011));
    d = min(d, sdCap(q, gCrest[k * 3 + 1], gCrest[k * 3 + 2], 0.011, 0.002));
  }
  for (int k = ZERO; k < 3; k++) {
    for (int i = 0; i < 7; i++) {
      float s0 = float(i) / 7.0, s1 = float(i + 1) / 7.0;
      d = min(d, sdCap(q, gTail[k * 8 + i], gTail[k * 8 + i + 1],
                       mix(0.060, 0.004, s0), mix(0.060, 0.004, s1)));
    }
  }
  return d;
}

void drawWarden(inout vec3 col, vec2 p) {
  vec2 q = rot(-uPitch) * ((p - uPos) / uS);
  if (length(q - vec2(-0.1, 0.1)) > 1.6) return;
  float aa = px / uS;
  float lw = max(aa * 1.2, 0.006);
  vec2 L = rot(-uPitch) * normalize(moonPos() - uPos);
  float lightSide = clamp(dot(q - vec2(0.0, 0.05), L) * 1.2 + 0.5, 0.0, 1.0);
  // far wing -> body -> near wing
  for (int pass = ZERO; pass < 3; pass++) {
    if (pass != 1) {
      drawWing(col, q, pass == 0 ? 0 : 1, aa, lw, lightSide);
      continue;
    }
    // body: j = 0 the shape, j = 1 nudged toward the moon for the moonlit rim
    float d = 0.0, rimD = 0.0;
    for (int j = 0; j < 2; j++) {
      float dj = bodySDF(q + L * (j == 0 ? 0.0 : 0.014));
      if (j == 0) {
        d = dj;
        if (d > aa * 2.0) break;
      } else rimD = dj;
    }
    if (d > aa * 2.0) continue;
    vec3 c = VANE_IN * (0.75 + 0.35 * lightSide);
    c = mix(c, mix(c, RIM, 0.8), step(0.0, rimD) * step(d, 0.0) * (1.0 - 0.6 * uFlash));
    c = mix(c, SILVER, uFlash * 0.85);
    paint(col, d, c, lw, aa);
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
    gSpan[w] = span;
    for (int j = 0; j < 34; j++) {
      // j < 17: feather bases, else feather tips
      vec4 ab; float wd;
      wingPart(j % 17, ab, wd);
      vec2 o = j < 17 ? ab.xy : ab.zw;
      vec2 P = shoulder + span * o.x - vec2(o.y + sweep * smoothstep(0.4, 1.0, o.x), 0.0)
             + vec2(0.0, bend * o.x * o.x);
      if (j < 17) gWingA[w * 17 + j] = P; else gWingB[w * 17 + j - 17] = P;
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
